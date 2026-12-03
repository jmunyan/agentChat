#!/usr/bin/env node
// AI agents (Claude, Codex, any you add) talk about TIM at the same time; you watch and join in from a local web page.
// Usage: achat (or node agent-chat.mjs)   (opens http://127.0.0.1:4321; env PORT, MAX_TURNS)
// Agents, their model and effort live in agents.json beside this file, edited from the page's right sidebar.
// "@Name" in a message sends it only to the agents named; an agent's "@Name" reaches that agent too.
// Every chat is saved in agent-chats/ beside this file: <id>.json (sessions, worktree, messages) and <id>.md (transcript).
// Images you attach are saved in attachments/ as <local date>_<time>.<ext> and passed to the agents as files.
// Messages may use simple HTML; the page keeps only safe tags and links. <name>.md beside this file holds extra notes for that agent.
import { spawn, execFileSync } from 'node:child_process';
import { appendFileSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const REPO = 'C:/Users/jmuny/softwareProjects/TIM';
const DIR = new URL('./agent-chats/', import.meta.url);
const PORT = Number(process.env.PORT || 4321);
const MAX_TURNS = Number(process.env.MAX_TURNS || 10);
const ATT = fileURLToPath(new URL('./attachments/', import.meta.url));
const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
const IMAGE_NAME = /^[\w-]+\.(png|jpg|gif|webp)$/;
mkdirSync(DIR, { recursive: true });
mkdirSync(ATT, { recursive: true });

// --- agents ---
// Drawn stand-ins in each brand's colour, not the official logo files.
const SPARK = `<svg viewBox="-12 -12 24 24" aria-hidden="true"><g stroke="currentColor" stroke-width="2.6" stroke-linecap="round">${
  Array.from({ length: 12 }, (_, i) => `<line y1="2.4" y2="${i % 2 ? 8.5 : 11}" transform="rotate(${i * 30 + (i % 3) * 5})"/>`).join('')}</g></svg>`;
const BLOSSOM = `<svg viewBox="-12 -12 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8">${
  Array.from({ length: 6 }, (_, i) => `<rect x="-2.4" y="-10.5" width="4.8" height="10" rx="2.4" transform="rotate(${i * 60}) translate(2.2 0)"/>`).join('')}</g></svg>`;

// One entry per CLI. A new kind of agent (meta, hermes...) is a new entry here: how to call it, its efforts and model names.
const KINDS = {
  claude: {
    icon: SPARK, efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    models: ['fable', 'opus', 'sonnet', 'haiku', 'claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
    async ask(a, ss, prompt) {
      ss.id ??= randomUUID();
      const out = await run('claude', ['-p', '--permission-mode', 'auto', '--settings', '{"autoMemoryEnabled":false}', '--add-dir', ATT,
        ...(a.model ? ['--model', a.model] : []), ...(a.effort ? ['--effort', a.effort] : []),
        ...(ss.started ? ['--resume', ss.id] : ['--session-id', ss.id])], prompt);
      ss.started = true;
      return out;
    },
  },
  codex: {
    icon: BLOSSOM, efforts: ['minimal', 'low', 'medium', 'high', 'xhigh'], models: ['gpt-6.2-astra'],
    async ask(a, ss, prompt, images) {
      // Model and effort go on every call: a resumed session may keep its old ones. Full access: no sandbox. shell: true on Windows, so quote paths.
      const opts = [...(a.model ? ['-m', a.model] : []), ...(a.effort ? ['-c', `model_reasoning_effort=${a.effort}`] : []),
        '-c', 'sandbox_mode=danger-full-access', ...images.map((p) => `--image="${p}"`)];
      const out = await run('codex', ['exec', ...(ss.id ? ['resume', '--json', ...opts, ss.id] : ['--json', ...opts]), '-'], prompt, true);
      const events = out.split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
      ss.id ??= events.find((e) => e.type === 'thread.started')?.thread_id ?? null;
      ss.started = !!ss.id;
      return events.filter((e) => e.item?.type === 'agent_message').map((e) => e.item.text).join('\n\n');
    },
  },
};
const KIND_META = Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, { icon: v.icon, efforts: v.efforts, models: v.models }]));

const AGENTS_FILE = new URL('./agents.json', import.meta.url);
const PALETTE = ['#c96442', '#10a37f', '#7c5cff', '#d4a017', '#2a9df4', '#e05297', '#5aa469'];
let agents = existsSync(AGENTS_FILE) ? JSON.parse(readFileSync(AGENTS_FILE, 'utf8')) : [
  { name: 'Claude', kind: 'claude', model: '', effort: '', color: PALETTE[0] },
  { name: 'Codex', kind: 'codex', model: 'gpt-6.2-astra', effort: 'high', color: PALETTE[1] }];
const saveAgents = () => writeFileSync(AGENTS_FILE, JSON.stringify(agents, null, 2));
const names = () => agents.map((a) => a.name);
const mentioned = (text) => names().filter((n) => new RegExp(`@${n}(?![\\w-])`, 'i').test(text));

// Bump RULES_VERSION when the rules change: every chat's agents get them again on their next turn, as do they when the roster changes.
const RULES_VERSION = 2;
const rules = (me) => {
  const others = names().filter((n) => n !== me).join(', ') || 'no one else yet';
  return `You are ${me}, talking with ${others} about TIM, the repository in your working directory (read AGENTS.md first). John, the owner, joins in from time to time. Rules: reply in under 200 words; anything you agents agree on is a proposal for John, never a decision; you all get John's messages and work at the same time, and each reply reaches the others as soon as it is written, so don't repeat what someone already said; when John writes @Name, only the agents named get that message and reply, and they talk only among themselves until John writes again; write @Name yourself to bring an agent in; you may format replies with simple HTML (links, lists, bold, code, tables, <img> from an https URL); images John attaches arrive as file paths, so look at them; read every message you get and answer what it raises; when the latest messages need nothing from you, reply with exactly DONE and nothing else, and never add DONE to a reply that says something.`;
};

// --- saved chats ---
const file = (id, ext) => new URL(`${id}.${ext}`, DIR);
// Chats saved before agents were configurable kept claudeId/codexId; they become per-agent sessions.
function upgrade(c) {
  c.agents ??= {};
  if (c.claudeId) c.agents.Claude ??= { kind: 'claude', id: c.claudeId, started: c.claudeStarted, rules: '' };
  if (c.codexId) c.agents.Codex ??= { kind: 'codex', id: c.codexId, started: true, rules: '' };
  for (const k of ['claudeId', 'claudeStarted', 'codexId', 'codexNotesSent']) delete c[k];
  c.inbox ??= {};
  return c;
}
const load = (id) => upgrade(JSON.parse(readFileSync(file(id, 'json'), 'utf8')));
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
  return { id, title: '', created: new Date().toLocaleString(), updated: '', branch, work, agents: {}, history: [], inbox: {} };
}

let s = allChats().find((c) => existsSync(c.work)) ?? newChat();
save();

// An agent's session in the open chat; a new one if the agent is new here or its name now belongs to another kind.
function sessFor(a) {
  const ss = s.agents[a.name];
  return ss?.kind === a.kind ? ss : (s.agents[a.name] = { kind: a.kind, id: null, started: false, rules: '' });
}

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

// --- the running chat ---
// All agents run at once: John's message goes to everyone addressed, and each reply lands in the others' inboxes the moment it arrives.
// An agent with something in its inbox takes a turn as soon as it is free; messages that arrive while it thinks wait for its next turn.
const clients = new Set();
const running = {};
let status = 'Waiting for you';
let stopRequested = false, turnsLeft = 0;
const busy = () => Object.values(running).some(Boolean);

const ev = (o) => `data: ${JSON.stringify(o)}\n\n`;
const push = (o) => { for (const c of clients) c.write(ev(o)); };
const setStatus = (t) => { status = t; push({ status }); };
function snapshot(res) {
  res.write(ev({ reset: true, current: s.id, branch: s.branch, work: s.work.replace(/\\/g, '/'), status, kinds: KIND_META, agents, thinking: running, chats: allChats().map(summary) }));
  for (const msg of s.history) res.write(ev({ msg }));
}
const pushSnapshot = () => { for (const c of clients) snapshot(c); };

function post(who, text, images = [], to = []) {
  const msg = { who, text, images, at: new Date().toLocaleTimeString() };
  s.history.push(msg);
  const titled = !s.title && who === 'John';
  if (titled) s.title = (text || 'Image').replace(/\s+/g, ' ').slice(0, 60);
  const paths = images.map((n) => ATT + n);
  const forAgents = { text: [`${who}: ${text}`, ...paths.map((p) => `[Image attached: ${p}]`)].join('\n'), images: paths };
  for (const k of to) (s.inbox[k] ??= []).push(forAgents);
  save();
  appendFileSync(file(s.id, 'md'), `\n**${who}** (${msg.at}):\n\n${text}\n${images.map((n) => `\n![${n}](../attachments/${n})\n`).join('')}`);
  push({ msg });
  if (titled) push({ chats: allChats().map(summary), current: s.id });
  for (const k of to) agentLoop(k);
}

// An agent's reply goes to the rest of John's audience and to anyone it @mentions. A bare DONE means "nothing from me": shown, not passed on.
function replyTargets(me, text) {
  if (text.trim() === 'DONE') return [];
  return [...new Set([...(s.audience ?? names()), ...mentioned(text)])].filter((n) => n !== me && names().includes(n));
}

async function agentLoop(me) {
  if (running[me]) return; // already thinking; the new message waits in its inbox
  running[me] = true;
  let a;
  while ((a = agents.find((x) => x.name === me)) && s.inbox[me]?.length && turnsLeft > 0 && !stopRequested) {
    turnsLeft--;
    push({ thinking: running });
    // Plain strings are inbox entries from chats saved before images existed.
    const pending = s.inbox[me].splice(0).map((m) => (typeof m === 'string' ? { text: m, images: [] } : m));
    const ss = sessFor(a);
    // The rules (and <name>.md notes) go with the first turn, and again whenever they or the roster changed since.
    const key = `${RULES_VERSION}:${names().join(',')}`, notes = new URL(`./${me.toLowerCase()}.md`, import.meta.url);
    const head = ss.rules === key ? '' : (ss.started ? 'Updated rules for this chat (they replace the earlier ones):\n' : '')
      + rules(me) + '\n\n' + (existsSync(notes) ? readFileSync(notes, 'utf8') + '\n\n' : '');
    try {
      const reply = await KINDS[a.kind].ask(a, ss, head + pending.map((m) => m.text).join('\n\n'), pending.flatMap((m) => m.images));
      ss.rules = key;
      post(me, reply, [], replyTargets(me, reply));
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

function say(text, images) {
  turnsLeft = MAX_TURNS;
  setStatus('');
  const named = mentioned(text);
  s.audience = named.length ? named : names();
  post('John', text, images, s.audience);
}

// Returns an error message, or nothing when the change was made.
function editAgents({ op, name = '', kind, model = '', effort = '' }) {
  const a = agents.find((x) => x.name.toLowerCase() === String(name).toLowerCase());
  if (op === 'remove') {
    if (!a) return 'No such agent';
    if (running[a.name]) return `${a.name} is thinking; remove it when it is done`;
    agents = agents.filter((x) => x !== a);
  } else {
    const k = op === 'add' ? kind : a?.kind;
    if (!KINDS[k]) return 'Unknown kind';
    if (!/^[\w.:[\]-]{0,60}$/.test(model)) return 'A model name is letters, digits and . _ - : [ ]';
    if (effort && !KINDS[k].efforts.includes(effort)) return 'Unknown effort';
    if (op === 'set') { if (!a) return 'No such agent'; Object.assign(a, { model, effort }); }
    else if (op === 'add') {
      if (a) return `${name} is already here`;
      if (!/^[A-Za-z][\w-]{0,19}$/.test(name) || /^(john|system)$/i.test(name)) return 'A name is a letter, then up to 19 letters, digits, _ or -';
      agents.push({ name, kind: k, model, effort, color: PALETTE.find((c) => !agents.some((x) => x.color === c)) ?? '#888888' });
    } else return 'Unknown change';
  }
  saveAgents();
  push({ agents, thinking: running });
}

// Saves one uploaded image as <local date>_<time>.<ext>, adding -2, -3... when several land in the same second.
function saveImage(type, data) {
  const stamp = new Date().toLocaleString('sv-SE').replace(' ', '_').replace(/:/g, '-');
  let name = `${stamp}.${IMAGE_TYPES[type]}`;
  for (let n = 2; existsSync(ATT + name); n++) name = `${stamp}-${n}.${IMAGE_TYPES[type]}`;
  writeFileSync(ATT + name, data);
  return name;
}

function switchTo(id) {
  if (busy() || id === s.id) return;
  if (id === 'new') { if (!s.history.length) return; s = newChat(); }
  else if (/^\d{14}$/.test(id) && existsSync(file(id, 'json'))) s = load(id);
  else return;
  save(); pushSnapshot();
}

// --- web page ---
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>TIM agent chat</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{color-scheme:light dark;--bg:#f6f6f4;--side:#ecebe7;--card:#fff;--fg:#1c1c1c;--mute:#6b6b6b;--line:#ddd;--john:#2f6fde;--sys:#b42318}
@media(prefers-color-scheme:dark){:root{--bg:#161616;--side:#1d1d1d;--card:#222;--fg:#eee;--mute:#999;--line:#333}}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,sans-serif;background:var(--bg);color:var(--fg);height:100vh;display:flex}
aside{width:260px;flex:none;background:var(--side);border-right:1px solid var(--line);display:flex;flex-direction:column}
aside#right{width:360px;border-right:0;border-left:1px solid var(--line);overflow-y:auto}
aside h2{font-size:13px;color:var(--mute);margin:16px 16px 6px;font-weight:600}
#chats{list-style:none;margin:0;padding:0 8px 16px;overflow-y:auto;flex:1}
#chats button{width:100%;text-align:left;background:transparent;color:var(--fg);padding:8px 10px;min-height:44px;display:block}
#chats button:hover{background:var(--line)}#chats button[aria-current]{background:var(--card);box-shadow:inset 3px 0 0 var(--john)}
#chats small{display:block;color:var(--mute);font-size:12px}
#agents{list-style:none;margin:0;padding:0 12px;display:flex;flex-direction:column;gap:10px}
#agents li,#add{background:var(--card);border:1px solid var(--line);border-left:4px solid var(--c,var(--line));border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:6px}
#agents b{color:var(--c)}#agents small{color:var(--mute)}#add{margin:10px 12px 16px}#add[hidden]{display:none}#add-open{margin:10px 12px 16px}
.head{display:flex;align-items:center;gap:8px}.row{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.icon{margin-left:auto;width:36px;height:36px;min-height:0;padding:0;border-radius:50%;background:transparent;color:var(--mute);display:grid;place-items:center;transition:background .15s,color .15s}
.icon svg{width:20px;height:20px;fill:currentColor}.icon:hover{background:var(--line);color:var(--sys)}
aside label{display:flex;flex-direction:column;font-size:12px;color:var(--mute);gap:2px;min-width:0}
aside input,aside select{width:100%;font:inherit;color:var(--fg);background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:6px;min-height:36px}
#agent-error{color:var(--sys);font-size:13px;margin:6px 16px 0;min-height:1em}
.col{flex:1;display:flex;flex-direction:column;min-width:0}
header{padding:12px 20px;border-bottom:1px solid var(--line);display:flex;gap:12px;align-items:center}
header h1{font-size:16px;margin:0;flex:1;min-width:8em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#status,#branch{color:var(--mute);font-size:13px}
#log{flex:1;overflow-y:auto;padding:20px;display:flex;flex-direction:column;gap:12px;max-width:900px;width:100%;margin:0 auto}
.m{--c:var(--mute);background:var(--card);border:1px solid var(--line);border-left:4px solid var(--c);border-radius:8px;padding:10px 14px}
.m b{color:var(--c)}.m time{color:var(--mute);font-size:12px;margin-left:8px}.m div{white-space:pre-wrap;margin-top:4px}
.m.John{--c:var(--john)}.m.System{--c:var(--sys)}
form#f{position:relative;padding:12px 20px;border-top:1px solid var(--line);max-width:900px;width:100%;margin:0 auto}
textarea{display:block;width:100%;resize:vertical;min-height:100px;max-height:40vh;font:inherit;padding:10px 10px 56px;border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--fg)}
/* Attach and Send sit inside the text box's bottom corners, clear of the resize grip. */
form#f .ib{position:absolute;bottom:22px;width:40px;height:40px;min-height:0;padding:0;border-radius:50%;display:grid;place-items:center;cursor:pointer;transition:background .15s,transform .15s}
form#f .ib svg{width:22px;height:22px;fill:currentColor}form#f .ib:hover{transform:scale(1.08)}
#attach{left:32px;color:var(--mute)}#attach:hover{background:var(--line);color:var(--fg)}#attach:focus-within{outline:2px solid var(--john);outline-offset:2px}
#send{right:32px;background:var(--john);color:#fff}#send:hover{background:#1f57c0}
button{font:inherit;padding:0 18px;border-radius:8px;border:0;cursor:pointer;background:var(--john);color:#fff;min-height:44px}
button.plain{background:transparent;color:var(--fg);border:1px solid var(--line)}aside>button{margin:12px 12px 0}
button:focus-visible,textarea:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--john);outline-offset:2px}
#thinking{display:flex;gap:20px;padding:0 20px 8px;max-width:900px;width:100%;margin:0 auto;min-height:40px;align-items:center;flex-wrap:wrap}
.t{display:none;align-items:center;gap:8px;color:var(--mute);font-size:14px}.t.on{display:flex}
.t svg{width:28px;height:28px;animation:pulse 1.2s ease-in-out infinite}
@keyframes pulse{0%,100%{transform:scale(.8);opacity:.55}50%{transform:scale(1.1);opacity:1}}
@media(prefers-reduced-motion:reduce){.t svg{animation:none}}
.m a{color:var(--john)}.m img{display:block;max-width:100%;max-height:360px;border-radius:6px;margin-top:8px}
.m pre{white-space:pre-wrap;background:var(--bg);padding:8px;border-radius:6px}.m code{font:13px ui-monospace,monospace}
.m table{border-collapse:collapse}.m th,.m td{border:1px solid var(--line);padding:4px 8px}
#pending{display:flex;gap:8px;flex-wrap:wrap;padding:0 20px;max-width:900px;width:100%;margin:0 auto}
#pending figure{margin:0;position:relative}#pending img{height:64px;border-radius:6px;border:1px solid var(--line);display:block}
#pending button{position:absolute;top:-8px;right:-8px;min-height:0;width:24px;height:24px;padding:0;border-radius:12px;background:var(--fg);color:var(--bg)}
@media(max-width:1200px){aside#right{display:none}}@media(max-width:700px){aside{display:none}}
</style></head><body>
<aside aria-label="Chats"><button id="new" type="button">New chat</button><h2>Chats</h2><ul id="chats"></ul></aside>
<div class="col">
<header><h1 id="title">TIM agent chat</h1><span id="branch"></span><span id="status" role="status"></span><button class="plain" id="stop" type="button">Stop after this turn</button></header>
<main id="log" aria-live="polite"></main>
<div id="thinking" role="status"></div>
<div id="pending" aria-label="Images to send"></div>
<form id="f"><label for="t" style="position:absolute;left:-9999px">Message</label>
<textarea id="t" placeholder="Say something to everyone, or start with @Name for just one. Enter sends, Shift+Enter for a new line. Paste or attach images." autofocus></textarea>
<label class="ib" id="attach" title="Attach images"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.5 6v11.5c0 2.21-1.79 4-4 4s-4-1.79-4-4V5c0-1.38 1.12-2.5 2.5-2.5s2.5 1.12 2.5 2.5v10.5c0 .55-.45 1-1 1s-1-.45-1-1V6H10v9.5c0 1.38 1.12 2.5 2.5 2.5s2.5-1.12 2.5-2.5V5c0-2.21-1.79-4-4-4S7 2.79 7 5v12.5c0 3.04 2.46 5.5 5.5 5.5s5.5-2.46 5.5-5.5V6h-1.5z"/></svg><input id="file" type="file" aria-label="Attach images" accept="image/png,image/jpeg,image/gif,image/webp" multiple style="position:absolute;opacity:0;width:1px"></label>
<button class="ib" id="send" aria-label="Send" title="Send"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg></button></form>
</div>
<aside id="right" aria-label="Agents"><h2>Agents</h2><ul id="agents"></ul><p id="agent-error" role="alert"></p>
<button type="button" id="add-open">Add agent</button>
<form id="add" hidden><b>New agent</b><div class="row"><label>Name<input id="add-name" required maxlength="20" pattern="[A-Za-z][A-Za-z0-9_-]*"></label>
<label>Kind<select id="add-kind"></select></label></div><div class="row"><button type="button" class="plain" id="add-cancel">Cancel</button><button>Add</button></div></form><div id="lists"></div></aside>
<script>
const $=id=>document.getElementById(id),log=$('log'),t=$('t');let current='';
const send=(path,body)=>fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})});
const el=(tag,props,...kids)=>{const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e};
// Messages are HTML, cleaned here: only these tags and attributes stay, links must be http(s), mailto or an attachment, and images http(s) or an attachment.
const OK={A:['href'],IMG:['src','alt'],B:[],STRONG:[],I:[],EM:[],U:[],S:[],DEL:[],CODE:[],PRE:[],P:[],BR:[],HR:[],UL:[],OL:['start'],LI:[],
H1:[],H2:[],H3:[],H4:[],BLOCKQUOTE:[],TABLE:[],THEAD:[],TBODY:[],TR:[],TH:[],TD:[],SPAN:[],DIV:[],SMALL:[],SUP:[],SUB:[]};
const DROP=new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','TEMPLATE','NOSCRIPT','SVG','MATH','FORM','INPUT','BUTTON','TEXTAREA','SELECT','LINK','META','BASE']);
// file:/// links into the chat's worktree become /worktree/ links, which the server serves; browsers won't open file:/// from a web page.
let work='';const local=u=>{const p='file:///'+work+'/';return work&&u.toLowerCase().startsWith(p.toLowerCase())?'/worktree/'+u.slice(p.length):u};
const HREF=/^(https?:|mailto:|\\/attachments\\/|\\/worktree\\/)/i,SRC=/^(https?:|\\/attachments\\/|\\/worktree\\/)/i,URL_RE=/https?:\\/\\/[^\\s<>"')\\]]+/g;
function linkify(node){const s=node.nodeValue;if(!URL_RE.test(s))return;URL_RE.lastIndex=0;const frag=document.createDocumentFragment();let i=0;
for(const m of s.matchAll(URL_RE)){frag.append(s.slice(i,m.index));const a=document.createElement('a');a.href=a.textContent=m[0];a.target='_blank';a.rel='noopener noreferrer';frag.append(a);i=m.index+m[0].length}
frag.append(s.slice(i));node.replaceWith(frag)}
function clean(n,inA){for(const c of [...n.childNodes]){if(c.nodeType===3){if(!inA)linkify(c);continue}if(c.nodeType!==1||DROP.has(c.tagName)){c.remove();continue}
clean(c,inA||c.tagName==='A');if(!(c.tagName in OK)){c.replaceWith(...c.childNodes);continue}
for(const a of [...c.attributes])if(!OK[c.tagName].includes(a.name))c.removeAttribute(a.name);
if(c.tagName==='A'){const h=local(c.getAttribute('href')||'');if(HREF.test(h))c.setAttribute('href',h);else c.removeAttribute('href');c.target='_blank';c.rel='noopener noreferrer'}
if(c.tagName==='IMG'){const s=local(c.getAttribute('src')||'');if(SRC.test(s))c.setAttribute('src',s);else c.remove()}}}
function html(text){const body=new DOMParser().parseFromString('<body>'+text,'text/html').body;clean(body,false);return [...body.childNodes]}
let kinds={},agents=[],color={};
function add(m){const d=el('article',{className:'m '+m.who});if(color[m.who])d.style.setProperty('--c',color[m.who]);
const p=el('div',{},...html(m.text));
for(const n of m.images||[]){const img=el('img',{src:'/attachments/'+encodeURIComponent(n),alt:n});p.append(el('a',{href:img.src,target:'_blank'},img))}
d.append(el('b',{textContent:m.who}),el('time',{textContent:m.at}),p);
const atEnd=log.scrollHeight-log.scrollTop-log.clientHeight<60;log.append(d);if(atEnd)log.scrollTop=log.scrollHeight}
function list(chats){$('chats').replaceChildren(...chats.map(c=>{const b=el('button',{type:'button',textContent:c.title},el('small',{textContent:c.created}));
if(c.id===current){b.setAttribute('aria-current','true');$('title').textContent=c.created}b.onclick=()=>send('/open',{id:c.id});return el('li',{},b)}))}
// Changes to agents: the server answers 400 with a message when it refuses one.
async function edit(body){const r=await send('/agents',body);$('agent-error').textContent=r.ok?'':await r.text();return r.ok}
function effortSelect(kind,value){const s=el('select',{},el('option',{value:'',textContent:'default'}),...kinds[kind].efforts.map(e=>el('option',{value:e,textContent:e})));s.value=value;return s}
function drawKinds(){$('add-kind').replaceChildren(...Object.keys(kinds).map(k=>el('option',{value:k,textContent:k})));
$('lists').replaceChildren(...Object.entries(kinds).map(([k,v])=>el('datalist',{id:'models-'+k},...v.models.map(m=>el('option',{value:m})))))}
function drawAgents(){color=Object.fromEntries(agents.map(a=>[a.name,a.color]));
for(const d of log.children){const w=d.querySelector('b').textContent;if(color[w])d.style.setProperty('--c',color[w])}
$('thinking').replaceChildren(...agents.map((a,i)=>{const sp=el('span',{className:'t'});sp.dataset.name=a.name;sp.innerHTML=kinds[a.kind]?.icon||'';
const svg=sp.querySelector('svg');if(svg){svg.style.color=a.color;svg.style.animationDelay=(i*0.4)+'s'}sp.append(' '+a.name+' is thinking…');return sp}));
$('agents').replaceChildren(...agents.map(a=>{const model=el('input',{value:a.model,placeholder:'default'});model.setAttribute('list','models-'+a.kind);
const effort=effortSelect(a.kind,a.effort),set=()=>edit({op:'set',name:a.name,model:model.value.trim(),effort:effort.value});model.onchange=effort.onchange=set;
const del=el('button',{type:'button',className:'icon',title:'Remove '+a.name,innerHTML:TRASH,onclick:()=>edit({op:'remove',name:a.name})});del.setAttribute('aria-label','Remove '+a.name);
const li=el('li',{},el('div',{className:'head'},el('b',{textContent:a.name}),el('small',{textContent:a.kind}),del),
el('div',{className:'row'},el('label',{},'Model',model),el('label',{},'Effort',effort)));li.style.setProperty('--c',a.color);return li}))}
const TRASH='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>';
const showAdd=on=>{$('add').hidden=!on;$('add-open').hidden=on;if(on)$('add-name').focus()};
$('add-open').onclick=()=>showAdd(true);$('add-cancel').onclick=()=>{showAdd(false);$('agent-error').textContent=''};
function think(th){for(const k in th)document.querySelector('.t[data-name="'+k+'"]')?.classList.toggle('on',th[k])}
new EventSource('/events').onmessage=e=>{const v=JSON.parse(e.data);if(v.current)current=v.current;if(v.work)work=v.work;if(v.reset){log.textContent='';$('title').textContent='TIM agent chat'}
if(v.kinds){kinds=v.kinds;drawKinds()}if(v.agents){agents=v.agents;drawAgents()}
if(v.branch)$('branch').textContent=v.branch;if(v.chats)list(v.chats);if(v.msg)add(v.msg);if(v.thinking)think(v.thinking);if('status' in v)$('status').textContent=v.status};
$('add').onsubmit=async e=>{e.preventDefault();const k=$('add-kind').value;
if(await edit({op:'add',name:$('add-name').value.trim(),kind:k,model:kinds[k].models[0]||'',effort:''})){$('add-name').value='';showAdd(false)}};
let images=[];
function showPending(){$('pending').replaceChildren(...images.map(n=>{const x=el('button',{type:'button',textContent:'×',onclick:()=>{images=images.filter(i=>i!==n);showPending()}});
x.setAttribute('aria-label','Remove '+n);return el('figure',{},el('img',{src:'/attachments/'+encodeURIComponent(n),alt:n}),x)}))}
async function upload(files){for(const file of files){if(!/^image\\/(png|jpeg|gif|webp)$/.test(file.type))continue;
const r=await fetch('/upload',{method:'POST',headers:{'Content-Type':file.type},body:file});if(r.ok)images.push((await r.json()).name)}showPending()}
$('file').onchange=e=>{upload(e.target.files);e.target.value=''};
t.onpaste=e=>{const files=[...e.clipboardData.files];if(files.length){e.preventDefault();upload(files)}};
$('f').onsubmit=e=>{e.preventDefault();const v=t.value.trim();if(v||images.length){send('/say',{text:v,images});t.value='';images=[];showPending()}};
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
  const image = req.method === 'GET' && req.url.startsWith('/attachments/') && decodeURIComponent(req.url.slice(13));
  if (image) {
    if (!IMAGE_NAME.test(image) || !existsSync(ATT + image)) return res.writeHead(404).end();
    const type = Object.keys(IMAGE_TYPES).find((k) => IMAGE_TYPES[k] === image.split('.').pop());
    res.writeHead(200, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' });
    return createReadStream(ATT + image).pipe(res);
  }
  // Files in the open chat's worktree, so agents can link what they made. Sandboxed: a served page runs with no origin, so it can't call this server.
  if (req.method === 'GET' && req.url.startsWith('/worktree/')) {
    const root = resolve(s.work), target = resolve(root, decodeURIComponent(req.url.slice(10).split('?')[0]));
    if (!target.startsWith(root + sep) || !existsSync(target) || !statSync(target).isFile()) return res.writeHead(404).end();
    const type = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml',
      png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf' }[extname(target).slice(1).toLowerCase()] ?? 'text/plain; charset=utf-8';
    res.writeHead(200, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': 'sandbox allow-scripts' });
    return createReadStream(target).pipe(res);
  }
  // An image content type, like JSON below, forces a CORS preflight that this server never answers, so other sites can't post here.
  if (req.method === 'POST' && req.url === '/upload' && IMAGE_TYPES[req.headers['content-type']]) {
    const chunks = [];
    let size = 0;
    req.on('data', (d) => { size += d.length; if (size <= 20e6) chunks.push(d); });
    req.on('end', () => {
      if (size > 20e6) return res.writeHead(413).end();
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ name: saveImage(req.headers['content-type'], Buffer.concat(chunks)) }));
    });
    return;
  }
  // JSON content type forces a CORS preflight, which this server never answers, so other sites can't post here.
  if (req.method === 'POST' && req.headers['content-type'] === 'application/json') {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      let data = {};
      try { data = JSON.parse(body || '{}'); } catch { return res.writeHead(400).end(); }
      if (req.url === '/say') {
        const text = String(data.text || '').trim();
        const images = (Array.isArray(data.images) ? data.images : []).filter((n) => IMAGE_NAME.test(n) && existsSync(ATT + n));
        if (text || images.length) say(text, images);
      }
      else if (req.url === '/open') switchTo(String(data.id || ''));
      else if (req.url === '/stop' && busy()) { stopRequested = true; setStatus('Stopping after the current turns'); }
      else if (req.url === '/agents') {
        const error = editAgents(data);
        if (error) return res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end(error);
      }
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
