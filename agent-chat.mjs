#!/usr/bin/env node
// Claude and Codex talk about TIM at the same time; you watch and join in from a local web page.
// Usage: achat (or node agent-chat.mjs)   (opens http://127.0.0.1:4321; PORT and MAX_TURNS env vars change the defaults)
// Every chat is saved in agent-chats/ beside this file: <id>.json (sessions, worktree, messages) and <id>.md (transcript).
// The sidebar lists them; clicking one reopens it, with both agents' sessions and its worktree. Restarting reopens the last one used.
import { spawn, execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const REPO = 'C:/Users/jmuny/softwareProjects/TIM';
const DIR = new URL('./agent-chats/', import.meta.url);
const PORT = Number(process.env.PORT || 4321);
const MAX_TURNS = Number(process.env.MAX_TURNS || 10);
mkdirSync(DIR, { recursive: true });

const rules = (me, other) => `You are ${me}, talking with ${other} about TIM, the repository in your working directory (read AGENTS.md first). John, the owner, joins in from time to time. Rules: reply in under 200 words; anything you and ${other} agree on is a proposal for John, never a decision; you and ${other} both get John's messages and work at the same time, and each reply reaches the other as soon as it is written, so don't repeat what ${other} already said; when you have nothing more to add, end your reply with a line that is exactly DONE.`;

// --- saved chats ---
const file = (id, ext) => new URL(`${id}.${ext}`, DIR);
const load = (id) => JSON.parse(readFileSync(file(id, 'json'), 'utf8'));
const allChats = () => readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => load(f.slice(0, -5)))
  .sort((a, b) => b.updated.localeCompare(a.updated));
const summary = (c) => ({ id: c.id, title: c.title || 'New chat', created: c.created, branch: c.branch });
const save = () => { s.updated = new Date().toISOString(); writeFileSync(file(s.id, 'json'), JSON.stringify(s, null, 2)); };

// Each chat works in its own worktree off origin/main, so the main checkout is never touched.
function newChat() {
  const id = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
  const branch = `chore/agent-chat-${id}`, work = `${REPO}/.claude/worktrees/agent-chat-${id}`;
  try { execFileSync('git', ['-C', REPO, 'fetch', '-q', 'origin', 'main']); } catch { console.warn('git fetch failed; using the last fetched origin/main'); }
  execFileSync('git', ['-C', REPO, 'worktree', 'add', '-q', '-b', branch, work, 'origin/main']);
  writeFileSync(file(id, 'md'), `# Agent chat ${new Date().toLocaleString()}\n\nBranch \`${branch}\`, worktree \`${work}\`\n`);
  console.log(`New chat ${id}. Worktree: ${work}`);
  return { id, title: '', created: new Date().toLocaleString(), updated: '', branch, work,
    claudeId: randomUUID(), claudeStarted: false, codexId: null, history: [], inbox: { Claude: [], Codex: [] } };
}

let s = allChats().find((c) => existsSync(c.work)) ?? newChat();
save();

function run(cmd, args, input, shell = false) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd: s.work, shell });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(`${cmd} exited ${code}: ${err.trim().slice(-800)}`))));
    p.stdin.end(input);
  });
}

const ask = {
  async Claude(prompt) {
    const out = await run('claude', ['-p', '--permission-mode', 'auto', '--settings', '{"autoMemoryEnabled":false}',
      ...(s.claudeStarted ? ['--resume', s.claudeId] : ['--session-id', s.claudeId])], prompt);
    s.claudeStarted = true;
    return out;
  },
  async Codex(prompt) {
    const out = await run('codex', ['exec', ...(s.codexId ? ['resume', '--json', s.codexId] : ['--json']), '-'], prompt, true);
    const events = out.split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
    s.codexId ??= events.find((e) => e.type === 'thread.started')?.thread_id ?? null;
    return events.filter((e) => e.item?.type === 'agent_message').map((e) => e.item.text).join('\n\n');
  },
};

// --- the running chat ---
// Both agents run at once: John's message goes to both, and each reply lands in the other's inbox the moment it arrives.
// An agent with something in its inbox takes a turn as soon as it is free; messages that arrive while it thinks wait for its next turn.
const clients = new Set();
const running = { Claude: false, Codex: false };
const lastDone = { Claude: false, Codex: false };
let status = 'Waiting for you';
let stopRequested = false, turnsLeft = 0;
const busy = () => running.Claude || running.Codex;

const ev = (o) => `data: ${JSON.stringify(o)}\n\n`;
const push = (o) => { for (const c of clients) c.write(ev(o)); };
const setStatus = (t) => { status = t; push({ status }); };
const started = (who) => (who === 'Claude' ? s.claudeStarted : !!s.codexId);
function snapshot(res) {
  res.write(ev({ reset: true, current: s.id, branch: s.branch, status, thinking: running, chats: allChats().map(summary) }));
  for (const msg of s.history) res.write(ev({ msg }));
}
const pushSnapshot = () => { for (const c of clients) snapshot(c); };

function post(who, text) {
  const msg = { who, text, at: new Date().toLocaleTimeString() };
  s.history.push(msg);
  const titled = !s.title && who === 'John';
  if (titled) s.title = text.replace(/\s+/g, ' ').slice(0, 60);
  for (const k in s.inbox) if (k !== who && who !== 'System') s.inbox[k].push(`${who}: ${text}`);
  save();
  appendFileSync(file(s.id, 'md'), `\n**${who}** (${msg.at}):\n\n${text}\n`);
  push({ msg });
  if (titled) push({ chats: allChats().map(summary), current: s.id });
  for (const k in s.inbox) if (k !== who && who !== 'System') agentLoop(k);
}

async function agentLoop(me) {
  if (running[me]) return; // already thinking; the new message waits in its inbox
  const other = me === 'Claude' ? 'Codex' : 'Claude';
  running[me] = true;
  while (s.inbox[me].length && turnsLeft > 0 && !stopRequested && !(lastDone.Claude && lastDone.Codex)) {
    turnsLeft--;
    push({ thinking: running });
    const pending = s.inbox[me].splice(0);
    const prompt = (started(me) ? '' : rules(me, other) + '\n\n') + pending.join('\n\n');
    try {
      const reply = await ask[me](prompt);
      lastDone[me] = /^DONE\s*$/m.test(reply);
      post(me, reply);
    } catch (e) {
      s.inbox[me].unshift(...pending); // keep the messages for the next try
      post('System', `${me} failed: ${e.message}`);
      break;
    }
  }
  running[me] = false;
  push({ thinking: running });
  if (!busy()) { stopRequested = false; setStatus('Waiting for you'); }
}

function say(text) {
  turnsLeft = MAX_TURNS; lastDone.Claude = lastDone.Codex = false;
  setStatus('');
  post('John', text);
}

function switchTo(id) {
  if (busy() || id === s.id) return;
  if (id === 'new') { if (!s.history.length) return; s = newChat(); }
  else if (/^\d{14}$/.test(id) && existsSync(file(id, 'json'))) s = load(id);
  else return;
  save(); pushSnapshot();
}

// --- web page ---
// Drawn stand-ins in each brand's colour, not the official logo files.
const SPARK = `<svg viewBox="-12 -12 24 24" aria-hidden="true"><g stroke="var(--claude)" stroke-width="2.6" stroke-linecap="round">${
  Array.from({ length: 12 }, (_, i) => `<line y1="2.4" y2="${i % 2 ? 8.5 : 11}" transform="rotate(${i * 30 + (i % 3) * 5})"/>`).join('')}</g></svg>`;
const BLOSSOM = `<svg viewBox="-12 -12 24 24" aria-hidden="true"><g fill="none" stroke="var(--codex)" stroke-width="1.8">${
  Array.from({ length: 6 }, (_, i) => `<rect x="-2.4" y="-10.5" width="4.8" height="10" rx="2.4" transform="rotate(${i * 60}) translate(2.2 0)"/>`).join('')}</g></svg>`;
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>TIM agent chat</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{color-scheme:light dark;--bg:#f6f6f4;--side:#ecebe7;--card:#fff;--fg:#1c1c1c;--mute:#6b6b6b;--line:#ddd;--john:#2f6fde;--claude:#c96442;--codex:#10a37f;--sys:#b42318}
@media(prefers-color-scheme:dark){:root{--bg:#161616;--side:#1d1d1d;--card:#222;--fg:#eee;--mute:#999;--line:#333}}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,sans-serif;background:var(--bg);color:var(--fg);height:100vh;display:flex}
aside{width:260px;flex:none;background:var(--side);border-right:1px solid var(--line);display:flex;flex-direction:column}
aside h2{font-size:13px;color:var(--mute);margin:16px 16px 6px;font-weight:600}
#chats{list-style:none;margin:0;padding:0 8px 16px;overflow-y:auto;flex:1}
#chats button{width:100%;text-align:left;background:transparent;color:var(--fg);padding:8px 10px;min-height:44px;display:block}
#chats button:hover{background:var(--line)}#chats button[aria-current]{background:var(--card);box-shadow:inset 3px 0 0 var(--john)}
#chats small{display:block;color:var(--mute);font-size:12px}
.col{flex:1;display:flex;flex-direction:column;min-width:0}
header{padding:12px 20px;border-bottom:1px solid var(--line);display:flex;gap:12px;align-items:center}
header h1{font-size:16px;margin:0;flex:1;min-width:8em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#status,#branch{color:var(--mute);font-size:13px}
#log{flex:1;overflow-y:auto;padding:20px;display:flex;flex-direction:column;gap:12px;max-width:900px;width:100%;margin:0 auto}
.m{background:var(--card);border:1px solid var(--line);border-left:4px solid var(--c);border-radius:8px;padding:10px 14px}
.m b{color:var(--c)}.m time{color:var(--mute);font-size:12px;margin-left:8px}.m div{white-space:pre-wrap;margin-top:4px}
.John{--c:var(--john)}.Claude{--c:var(--claude)}.Codex{--c:var(--codex)}.System{--c:var(--sys)}
form{display:flex;gap:8px;padding:12px 20px;border-top:1px solid var(--line);max-width:900px;width:100%;margin:0 auto}
textarea{flex:1;resize:vertical;min-height:48px;max-height:40vh;font:inherit;padding:10px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--fg)}
button{font:inherit;padding:0 18px;border-radius:8px;border:0;cursor:pointer;background:var(--john);color:#fff;min-height:44px}
button.plain{background:transparent;color:var(--fg);border:1px solid var(--line)}aside>button{margin:12px 12px 0}
button:focus-visible,textarea:focus-visible{outline:2px solid var(--john);outline-offset:2px}
#thinking{display:flex;gap:20px;padding:0 20px 8px;max-width:900px;width:100%;margin:0 auto;min-height:40px;align-items:center}
.t{display:none;align-items:center;gap:8px;color:var(--mute);font-size:14px}.t.on{display:flex}
.t svg{width:28px;height:28px;animation:pulse 1.2s ease-in-out infinite}.t.Codex svg{animation-delay:.6s}
@keyframes pulse{0%,100%{transform:scale(.8);opacity:.55}50%{transform:scale(1.1);opacity:1}}
@media(prefers-reduced-motion:reduce){.t svg{animation:none}}
@media(max-width:700px){aside{display:none}}
</style></head><body>
<aside aria-label="Chats"><button id="new" type="button">New chat</button><h2>Chats</h2><ul id="chats"></ul></aside>
<div class="col">
<header><h1 id="title">TIM: Claude and Codex</h1><span id="branch"></span><span id="status" role="status"></span><button class="plain" id="stop" type="button">Stop after this turn</button></header>
<main id="log" aria-live="polite"></main>
<div id="thinking" role="status"><span class="t Claude">${SPARK} Claude is thinking…</span><span class="t Codex">${BLOSSOM} Codex is thinking…</span></div>
<form id="f"><label for="t" style="position:absolute;left:-9999px">Message</label>
<textarea id="t" placeholder="Say something to both of them. Enter sends, Shift+Enter for a new line." autofocus></textarea><button>Send</button></form>
</div>
<script>
const $=id=>document.getElementById(id),log=$('log'),t=$('t');let current='';
const send=(path,body)=>fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})});
function add(m){const d=document.createElement('article');d.className='m '+m.who;const h=document.createElement('b');h.textContent=m.who;
const ti=document.createElement('time');ti.textContent=m.at;const p=document.createElement('div');p.textContent=m.text;d.append(h,ti,p);
const atEnd=log.scrollHeight-log.scrollTop-log.clientHeight<60;log.append(d);if(atEnd)log.scrollTop=log.scrollHeight}
function list(chats){$('chats').replaceChildren(...chats.map(c=>{const li=document.createElement('li'),b=document.createElement('button');
b.type='button';b.textContent=c.title;const sm=document.createElement('small');sm.textContent=c.created;b.append(sm);
if(c.id===current){b.setAttribute('aria-current','true');$('title').textContent=c.created}b.onclick=()=>send('/open',{id:c.id});li.append(b);return li}))}
new EventSource('/events').onmessage=e=>{const v=JSON.parse(e.data);if(v.current)current=v.current;if(v.reset){log.textContent='';$('title').textContent='TIM: Claude and Codex'}
if(v.branch)$('branch').textContent=v.branch;if(v.chats)list(v.chats);if(v.msg)add(v.msg);if(v.thinking)for(const k in v.thinking)document.querySelector('.t.'+k).classList.toggle('on',v.thinking[k]);if(v.status)$('status').textContent=v.status};
$('f').onsubmit=e=>{e.preventDefault();const v=t.value.trim();if(v){send('/say',{text:v});t.value=''}};
t.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();$('f').requestSubmit()}};
$('stop').onclick=()=>send('/stop');$('new').onclick=()=>send('/open',{id:'new'});
</script></body></html>`;

const okHost = (h) => h === `127.0.0.1:${PORT}` || h === `localhost:${PORT}`;
createServer((req, res) => {
  if (!okHost(req.headers.host)) return res.writeHead(403).end(); // blocks DNS-rebinding pages
  if (req.method === 'GET' && req.url === '/') return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(PAGE);
  if (req.method === 'GET' && req.url === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    snapshot(res);
    clients.add(res); req.on('close', () => clients.delete(res));
    return;
  }
  // JSON content type forces a CORS preflight, which this server never answers, so other sites can't post here.
  if (req.method === 'POST' && req.headers['content-type'] === 'application/json') {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      let data = {};
      try { data = JSON.parse(body || '{}'); } catch { return res.writeHead(400).end(); }
      if (req.url === '/say') { const text = String(data.text || '').trim(); if (text) say(text); }
      else if (req.url === '/open') switchTo(String(data.id || ''));
      else if (req.url === '/stop' && busy()) { stopRequested = true; setStatus('Stopping after the current turns'); }
      res.writeHead(204).end();
    });
    return;
  }
  res.writeHead(404).end();
}).listen(PORT, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${PORT}`;
  console.log(`Agent chat at ${url} (Ctrl+C to quit)`);
  if (!process.env.NO_OPEN) spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
});
