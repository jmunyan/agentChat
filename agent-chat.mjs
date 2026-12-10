#!/usr/bin/env node
// AI agents (Claude, Codex, any you add) talk about one of your repositories at the same time; you watch and join in from a local web page.
// Usage: achat (or node agent-chat.mjs)   (opens http://127.0.0.1:4321; env PORT, MAX_TURNS, NO_OPEN, AGENT_CHAT_DATA)
// The desktop app (main.js) runs this same file inside Electron and shows the page in its own window.
// Runs on Windows and macOS. The first run opens a setup guide: it checks git, claude and codex are installed and asks your name and repository (config.json).
// Everything saved lives in the data folder: beside this file, or where AGENT_CHAT_DATA points (the installers set a per-user folder).
// Agents, their model, effort and own instructions live in agents.json there, edited from the page's right sidebar,
// whose cards also show each agent's live activity (commands, tool calls, background jobs) in the open chat.
// "@Name" in a message sends it only to the agents named; an agent's "@Name" reaches that agent too.
// Every chat is saved in agent-chats/: <id>.json (sessions, worktree, messages) and <id>.md (transcript); its worktree is in worktrees/.
// Images you attach are saved in attachments/ as <local date>_<time>.<ext> and passed to the agents as files.
// Messages may use simple HTML; the page keeps only safe tags and links. <name>.md beside this file holds extra notes for that agent.
import { spawn, spawnSync, execFile, execFileSync } from 'node:child_process';
import { appendFileSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const WIN = process.platform === 'win32';
const DATA = pathToFileURL(resolve(process.env.AGENT_CHAT_DATA || fileURLToPath(new URL('.', import.meta.url))) + sep);
const DIR = new URL('./agent-chats/', DATA);
const CONFIG = new URL('./config.json', DATA);
const PORT = Number(process.env.PORT || 4321);
const MAX_TURNS = Number(process.env.MAX_TURNS || 10);
const ATT = fileURLToPath(new URL('./attachments/', DATA));
const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
const IMAGE_NAME = /^[\w-]+\.(png|jpg|gif|webp)$/;
mkdirSync(DIR, { recursive: true });
mkdirSync(ATT, { recursive: true });
// Who you are and which repository the agents work in: { user, repo }, written by the setup guide. Without it the page shows only the guide.
let cfg = existsSync(CONFIG) ? JSON.parse(readFileSync(CONFIG, 'utf8')) : null;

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
    // Streamed: each turn's result is posted the moment it arrives. The process can outlive it: with a background job running,
    // Claude waits for the job and then takes another turn by itself, whose result is posted too.
    async ask(a, ss, prompt, images, io) {
      ss.id ??= randomUUID();
      const args = ['-p', '--permission-mode', 'auto', '--settings', '{"autoMemoryEnabled":false}', '--add-dir', ATT, '--output-format', 'stream-json', '--verbose',
        ...(a.model ? ['--model', a.model] : []), ...(a.effort ? ['--effort', a.effort] : []), ...(ss.started ? ['--resume', ss.id] : ['--session-id', ss.id])];
      let jobs = 0;
      await run('claude', args, prompt, false, (e) => {
        ss.started = true;
        if (e.type === 'assistant') for (const p of e.message?.content ?? []) {
          if (p.type === 'tool_use') io.activity(`${p.name} ${brief(p.input)}`);
          else if (p.type === 'text' && p.text.trim()) io.activity(`says: ${p.text.trim()}`);
        }
        else if (e.type === 'system' && e.subtype === 'task_started') { jobs++; io.activity('started a background job'); }
        else if (e.type === 'system' && e.subtype === 'task_notification') { jobs = Math.max(0, jobs - 1); io.activity('a background job finished'); }
        else if (e.type === 'result') {
          e.is_error ? io.error(e.result ?? e.subtype) : io.reply(e.result ?? '');
          if (jobs) io.activity(`replied; waiting for ${jobs > 1 ? `${jobs} background jobs` : 'its background job'} to finish`);
        }
      });
    },
  },
  codex: {
    icon: BLOSSOM, efforts: ['minimal', 'low', 'medium', 'high', 'xhigh'], models: ['gpt-6.2-astra'],
    async ask(a, ss, prompt, images, io) {
      // Model and effort go on every call: a resumed session may keep its old ones. Full access: no sandbox.
      // On Windows codex is a .cmd, which needs a shell, so paths are quoted there.
      const opts = [...(a.model ? ['-m', a.model] : []), ...(a.effort ? ['-c', `model_reasoning_effort=${a.effort}`] : []),
        '-c', 'sandbox_mode=danger-full-access', ...images.map((p) => (WIN ? `--image="${p}"` : `--image=${p}`))];
      const said = [];
      await run('codex', ['exec', ...(ss.id ? ['resume', '--json', ...opts, ss.id] : ['--json', ...opts]), '-'], prompt, WIN, (e) => {
        if (e.type === 'thread.started') { ss.id ??= e.thread_id; ss.started = true; }
        // Codex reports failures (a usage limit, say) as events, not on stderr; the System message quotes them.
        if (e.type === 'error' || e.type === 'turn.failed') io.error(e.message ?? e.error?.message ?? JSON.stringify(e));
        const it = e.item;
        if (!it) return;
        if (e.type === 'item.started' && it.type === 'command_execution') io.activity(`$ ${it.command}`);
        if (e.type !== 'item.completed') return;
        if (it.type === 'agent_message') { said.push(it.text); io.activity(`says: ${it.text}`); }
        else if (it.type === 'command_execution' && it.exit_code) io.activity(`exit ${it.exit_code}: ${it.command}`);
        else if (it.type === 'reasoning' && it.text) io.activity(`thinking: ${it.text}`);
        else if (it.type === 'file_change') io.activity(`edited ${(it.changes ?? []).map((c) => c.path).join(', ')}`);
        else if (it.type === 'web_search') io.activity(`search: ${it.query}`);
        else if (it.type === 'mcp_tool_call') io.activity(`${it.server}.${it.tool}`);
      });
      io.reply(said.join('\n\n'));
    },
  },
};
const KIND_META = Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, { icon: v.icon, efforts: v.efforts, models: v.models }]));

const AGENTS_FILE = new URL('./agents.json', DATA);
const PALETTE = ['#c96442', '#10a37f', '#7c5cff', '#d4a017', '#2a9df4', '#e05297', '#5aa469'];
let agents = existsSync(AGENTS_FILE) ? JSON.parse(readFileSync(AGENTS_FILE, 'utf8')) : [
  { name: 'Claude', kind: 'claude', model: '', effort: '', color: PALETTE[0] },
  { name: 'Codex', kind: 'codex', model: 'gpt-6.2-astra', effort: 'high', color: PALETTE[1] }];
const saveAgents = () => writeFileSync(AGENTS_FILE, JSON.stringify(agents, null, 2));
const names = () => agents.map((a) => a.name);
const mentioned = (text) => names().filter((n) => new RegExp(`@${n}(?![\\w-])`, 'i').test(text));

// Bump RULES_VERSION when the rules change: every chat's agents get them again on their next turn, as do they when the roster changes.
const RULES_VERSION = 3;
// The user's instructions for one agent (set in its dialog) follow the shared rules.
const rules = (a) => rules0(a.name) + (a.instructions?.trim() ? `\n\n${cfg.user}'s instructions for you, ${a.name}:\n${a.instructions.trim()}` : '');
const rules0 = (me) => {
  const others = names().filter((n) => n !== me).join(', ') || 'no one else yet', u = cfg.user;
  return `You are ${me}, talking with ${others} about ${basename(cfg.repo)}, the repository in your working directory (read AGENTS.md first, if it has one). ${u}, the owner, joins in from time to time. Rules: reply in under 200 words; anything you agents agree on is a proposal for ${u}, never a decision; you all get ${u}'s messages and work at the same time, and each reply reaches the others as soon as it is written, so don't repeat what someone already said; when ${u} writes @Name, only the agents named get that message and reply, and they talk only among themselves until ${u} writes again; write @Name yourself to bring an agent in; you may format replies with simple HTML (links, lists, bold, code, tables, <img> from an https URL); images ${u} attaches arrive as file paths, so look at them; read every message you get and answer what it raises; when the latest messages need nothing from you, reply with exactly DONE and nothing else, and never add DONE to a reply that says something.`;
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

// Each chat works in its own worktree off the remote's default branch (or HEAD, without a remote), so the main checkout is never touched.
// Worktrees live in the data folder, not in the repository, so nothing untracked shows up there.
function newChat() {
  const id = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
  const branch = `chore/agent-chat-${id}`, work = fileURLToPath(new URL(`./worktrees/agent-chat-${id}`, DATA));
  const git = (...a) => execFileSync('git', ['-C', cfg.repo, ...a], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 120000, windowsHide: true });
  try { git('fetch', '-q', 'origin'); } catch { console.warn('git fetch failed; using what is already here'); }
  const base = ['origin/HEAD', 'origin/main', 'origin/master', 'HEAD'].find((r) => { try { git('rev-parse', '--verify', '-q', `${r}^{commit}`); return true; } catch { return false; } });
  if (!base) throw new Error(`${cfg.repo} has no commits yet: make a first commit there, then try again`);
  git('worktree', 'add', '-q', '-b', branch, work, base);
  writeFileSync(file(id, 'md'), `# Agent chat ${new Date().toLocaleString()}\n\nBranch \`${branch}\`, worktree \`${work}\`\n`);
  console.log(`New chat ${id}. Worktree: ${work}`);
  return { id, title: '', created: new Date().toLocaleString(), updated: '', branch, work, agents: {}, history: [], inbox: {} };
}

// The open chat; none until the setup guide has been through. start() opens the latest chat whose worktree still exists, or a new one.
let s = null, setupError = '';
function start() { s = allChats().find((c) => existsSync(c.work)) ?? newChat(); save(); }
if (cfg) try { start(); } catch (e) { setupError = e.message; console.error(e.message); }

// The setup guide's checks: the version of each tool the chat drives, found the way the chat will call it, or null.
const version = (cmd, shell) => new Promise((done) => execFile(cmd, ['--version'], { shell, timeout: 15000, windowsHide: true }, (err, out) => done(err ? null : String(out).trim().split('\n')[0])));
const checks = async () => { const [git, claude, codex] = await Promise.all([version('git', false), version('claude', false), version('codex', WIN)]); return { git, claude, codex }; };
const NAME = /^[A-Za-z][\w-]{0,19}$/;
// Saves your name and repository. Returns an error message, or nothing when the chat is ready.
async function setup(data) {
  const user = String(data.user ?? '').trim(), typed = String(data.repo ?? '').trim().replace(/^"|"$/g, '').replace(/^~(?=$|[\\/])/, homedir());
  if (busy()) return 'The agents are working; change the setup when they are done';
  if (!NAME.test(user) || /^system$/i.test(user) || names().some((n) => n.toLowerCase() === user.toLowerCase())) return 'Your name is a letter, then up to 19 letters, digits, _ or -, and not the name of an agent';
  let repo;
  try { repo = execFileSync('git', ['-C', typed, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim(); }
  catch { return `${typed || 'That'} is not a folder with a git repository in it`; }
  const found = await checks();
  if (!found.claude && !found.codex) return 'Install Claude Code or Codex first: the chat needs at least one of them';
  const before = cfg;
  cfg = { user, repo };
  try { if (!s) start(); } catch (e) { cfg = before; return e.message; }
  // The first roster holds only the agents whose tool is installed.
  if (!existsSync(AGENTS_FILE)) { agents = agents.filter((a) => found[a.kind]); saveAgents(); }
  writeFileSync(CONFIG, JSON.stringify(cfg, null, 2));
  setupError = '';
  pushSnapshot();
}

// An agent's session in the open chat; a new one if the agent is new here or its name now belongs to another kind.
function sessFor(a) {
  const ss = s.agents[a.name];
  return ss?.kind === a.kind ? ss : (s.agents[a.name] = { kind: a.kind, id: null, started: false, rules: '' });
}

// Agents still working when the app closes are stopped with it, along with everything they started:
// on Windows by process tree, elsewhere by process group (each agent leads its own, hence detached).
// ponytail: a command an agent left running in the background has no parent by then, so on Windows the tree kill misses it
// and it runs to its own end. Stopping those too needs a Windows job object, which Node cannot make without native code.
const children = new Set();
let quitting = false;
process.on('exit', () => {
  quitting = true;
  for (const p of children) try { WIN ? spawnSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true }) : process.kill(-p.pid); } catch { /* already gone */ }
});
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => process.exit());

// Runs a CLI that prints one JSON event per line, handing each event to onEvent as it arrives. No console window on Windows.
function run(cmd, args, input, shell, onEvent) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd: s.work, shell, windowsHide: true, detached: !WIN });
    children.add(p);
    p.on('close', () => children.delete(p));
    let buf = '', err = '';
    p.stdout.on('data', (d) => {
      const lines = (buf += d).split('\n');
      buf = lines.pop();
      for (const l of lines) { let e; try { e = JSON.parse(l); } catch { continue; } onEvent(e); }
    });
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}: ${err.trim().slice(-800)}`))));
    p.stdin.end(input);
  });
}

// One line of activity for a tool call: its command, file or pattern rather than the whole input.
const brief = (i = {}) => String(i.command ?? i.file_path ?? i.pattern ?? i.url ?? i.description ?? JSON.stringify(i));

// --- the running chat ---
// All agents run at once: your message goes to everyone addressed, and each reply lands in the others' inboxes the moment it arrives.
// An agent with something in its inbox takes a turn as soon as it is free; messages that arrive while it thinks wait for its next turn.
const clients = new Set();
const running = {};
let status = 'Waiting for you';
let stopRequested = false, turnsLeft = 0;
const busy = () => Object.values(running).some(Boolean);

const ev = (o) => `data: ${JSON.stringify(o)}\n\n`;
const push = (o) => { for (const c of clients) c.write(ev(o)); };
const setStatus = (t) => { status = t; push({ status }); };
// What each agent is doing in the open chat: its latest steps, kept in memory only, shown live on the page.
let activity = {};
function note(name, text) {
  const line = { at: new Date().toLocaleTimeString(), text: text.replace(/\s+/g, ' ').trim().slice(0, 400) };
  (activity[name] ??= []).push(line);
  if (activity[name].length > 300) activity[name].shift();
  push({ activity: { name, line } });
}
function snapshot(res) {
  if (!s) return res.write(ev({ setup: true }));
  res.write(ev({ reset: true, user: cfg.user, project: basename(cfg.repo), current: s.id, branch: s.branch, work: s.work.replace(/\\/g, '/'), status, kinds: KIND_META, agents, thinking: running, activity, chats: allChats().map(summary) }));
  for (const msg of s.history) res.write(ev({ msg }));
}
const pushSnapshot = () => { for (const c of clients) snapshot(c); };

function post(who, text, images = [], to = []) {
  const msg = { who, text, images, to, at: new Date().toLocaleTimeString() };
  s.history.push(msg);
  const titled = !s.title && who === cfg.user;
  if (titled) s.title = (text || 'Image').replace(/\s+/g, ' ').slice(0, 60);
  const paths = images.map((n) => ATT + n);
  // A message the user sent to some agents only says so, since it may carry no @Name.
  const from = who === cfg.user && to.length < names().length ? `${who} (to ${to.join(' and ')} only)` : who;
  const forAgents = { text: [`${from}: ${text}`, ...paths.map((p) => `[Image attached: ${p}]`)].join('\n'), images: paths };
  for (const k of to) (s.inbox[k] ??= []).push(forAgents);
  save();
  appendFileSync(file(s.id, 'md'), `\n**${who}** (${msg.at}):\n\n${text}\n${images.map((n) => `\n![${n}](../attachments/${n})\n`).join('')}`);
  push({ msg });
  if (titled) push({ chats: allChats().map(summary), current: s.id });
  for (const k of to) agentLoop(k);
}

// An agent's reply goes to the rest of the user's audience and to anyone it @mentions. A bare DONE means "nothing from me": shown, not passed on.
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
    const key = `${RULES_VERSION}:${names().join(',')}:${createHash('sha1').update(a.instructions || '').digest('hex').slice(0, 8)}`, notes = new URL(`./${me.toLowerCase()}.md`, import.meta.url);
    const head = ss.rules === key ? '' : (ss.started ? 'Updated rules for this chat (they replace the earlier ones):\n' : '')
      + rules(a) + '\n\n' + (existsSync(notes) ? readFileSync(notes, 'utf8') + '\n\n' : '');
    const errors = [];
    const io = {
      error: (text) => { if (!errors.includes(text)) errors.push(text); note(me, `error: ${text}`); },
      activity: (text) => note(me, text),
      reply: (text) => (text.trim() ? post(me, text, [], replyTargets(me, text)) : note(me, 'ended its turn without a reply')),
    };
    note(me, `reading ${pending.length > 1 ? `${pending.length} new messages` : 'a new message'}`);
    try {
      await KINDS[a.kind].ask(a, ss, head + pending.map((m) => m.text).join('\n\n'), pending.flatMap((m) => m.images), io);
      ss.rules = key;
      if (errors.length) post('System', `${me} reported: ${errors.join(' ')}`);
    } catch (e) {
      s.inbox[me].unshift(...pending); // keep the messages for the next try
      if (quitting) return save(); // the app is closing, which stops the agent: nothing failed
      post('System', `${me} failed: ${errors.join(' ') || e.message}`);
      break;
    }
  }
  running[me] = false;
  push({ thinking: running });
  if (!busy()) { stopRequested = false; setStatus('Waiting for you'); }
}

// to: the agents picked from the Send menu; without it, the agents @named in the text, or everyone.
function say(text, images, to) {
  turnsLeft = MAX_TURNS;
  setStatus('');
  const named = to?.length ? to : mentioned(text);
  s.audience = named.length ? named : names();
  post(cfg.user, text, images, s.audience);
}

// Returns an error message, or nothing when the change was made.
function editAgents({ op, name = '', kind, model = '', effort = '', color = '', instructions = '' }) {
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
    if (color && !/^#[0-9a-f]{6}$/i.test(color)) return 'A color is #rrggbb';
    if (typeof instructions !== 'string' || instructions.length > 8000) return 'Instructions are text, up to 8000 characters';
    if (op === 'set') { if (!a) return 'No such agent'; Object.assign(a, { model, effort, instructions }, color ? { color } : {}); }
    else if (op === 'add') {
      if (a) return `${name} is already here`;
      if (!NAME.test(name) || /^system$/i.test(name) || name.toLowerCase() === cfg.user.toLowerCase()) return 'A name is a letter, then up to 19 letters, digits, _ or -';
      agents.push({ name, kind: k, model, effort, instructions, color: color || (PALETTE.find((c) => !agents.some((x) => x.color === c)) ?? '#888888') });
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
  activity = {};
  save(); pushSnapshot();
}

// --- updates ---
// The installed app can replace this file and codex.md with the newest ones on GitHub, without a new installer.
// main.js lends UPD ({ dir, bundled, relaunch }) and decides at each start which copy runs; see docs/updates.md.
// Run from a checkout there is no UPD: update with git there.
const UPD = globalThis.agentChatUpdate;
const UPDATE_URL = process.env.AGENT_CHAT_UPDATE_URL || 'https://raw.githubusercontent.com/jmunyan/agentChat/main/';
const UPDATED = ['agent-chat.mjs', 'codex.md'];
const lf = (t) => t.replace(/\r\n/g, '\n'); // a copy checked out on Windows has other line ends than GitHub serves
// Says whether GitHub has other code than what is running. With apply, saves it and restarts the app into it.
async function update(apply) {
  let fresh;
  try {
    fresh = await Promise.all(UPDATED.map(async (f) => {
      const r = await fetch(UPDATE_URL + f, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(`it answered ${r.status} for ${f}`);
      return r.text();
    }));
  } catch (e) { throw new Error(`Could not get the update from GitHub: ${e.message}`); }
  const available = UPDATED.some((f, i) => lf(readFileSync(new URL(f, import.meta.url), 'utf8')) !== lf(fresh[i]));
  if (!available || !apply) return { available };
  mkdirSync(UPD.dir, { recursive: true });
  UPDATED.forEach((f, i) => writeFileSync(join(UPD.dir, f), fresh[i]));
  writeFileSync(join(UPD.dir, 'for'), UPD.bundled); // which installed copy this update replaces
  setTimeout(UPD.relaunch, 300); // once the answer below has gone out
  return { available, restarting: true };
}

// --- web page ---
// The tab icon is the Argo Industries flame, inline. The flame is not covered by the MIT license; see LICENSE.
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Agent chat</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='-13%20-18%20226%20226'%3E%3Crect%20x='-13'%20y='-18'%20width='226'%20height='226'%20rx='45'/%3E%3Cpath%20fill='%23fff'%20fill-rule='evenodd'%20d='M100%2018%20C110%2052%20134%2066%20130%20102%20C128%20120%20136%20126%20142%20114%20C146%20142%20130%20168%20100%20172%20C70%20168%2054%20142%2058%20114%20C64%20126%2072%20120%2070%20102%20C66%2074%2092%2062%2088%2038%20C96%2050%2098%2038%20100%2018%20Z%20M102.8%2063.8%20C105.4%2075.7%20111.8%2084.0%20113.2%2089.4%20C114.3%2093.6%20112.0%2096.8%20107.36%2098.38%20L106.99%2098.54%20L106.61%2098.71%20L106.23%2098.88%20L105.84%2099.06%20L105.45%2099.23%20L105.06%2099.41%20L104.66%2099.60%20L104.25%2099.78%20L103.85%2099.97%20L103.44%20100.16%20L103.02%20100.35%20L102.60%20100.55%20L102.18%20100.76%20L101.76%20100.96%20L101.34%20101.18%20L100.91%20101.39%20L100.48%20101.61%20L100.05%20101.84%20L99.61%20102.07%20L99.18%20102.31%20L98.74%20102.55%20L98.30%20102.80%20L97.87%20103.06%20L97.43%20103.32%20L96.99%20103.59%20L96.55%20103.86%20L96.11%20104.15%20L95.67%20104.44%20L95.23%20104.74%20L94.79%20105.04%20L94.36%20105.36%20L93.92%20105.68%20L93.49%20106.01%20L93.06%20106.36%20L92.63%20106.71%20L92.20%20107.07%20L91.78%20107.44%20L91.36%20107.82%20L90.94%20108.21%20L90.53%20108.61%20C91.03%20102.61%2099.2%2082.0%20102.8%2063.8%20Z%20M114.0%20103.0%20C106.0%20107.0%2095.0%20110.0%2090.5%20121.0%20C88.0%20128.0%2088.3%20139.0%2092.0%20146.2%20C92.6%20147.0%2093.1%20147.6%2093.6%20148.0%20C94.0%20141.0%2096.0%20135.6%2099.6%20131.0%20C99.2%20138.8%20100.8%20146.2%20103.4%20151.6%20C103.9%20151.6%20104.3%20151.5%20104.7%20151.3%20C105.0%20146.4%20105.6%20142.8%20107.6%20139.6%20C107.8%20143.4%20108.8%20146.0%20110.6%20147.6%20C113.8%20144.4%20117.8%20138.0%20118.4%20128.0%20C117.2%20120.0%20111.5%20113.0%20114.0%20103.0%20Z'/%3E%3C/svg%3E">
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
.card{background:var(--card);border:1px solid var(--line);border-left:4px solid var(--c);border-radius:8px;padding:8px 8px 10px 12px;display:flex;flex-direction:column;gap:4px}
.card b{color:var(--c)}.card small{color:var(--mute);font-size:13px}.card.busy{box-shadow:0 0 0 1px var(--c)}
.head{display:flex;align-items:center;gap:8px}.head .icon{margin-left:auto}#add-open{margin:10px 12px 16px}
.act{list-style:none;margin:4px 0 0;padding:6px 8px;max-height:220px;overflow-y:auto;background:var(--bg);border-radius:6px;font:12px/1.5 ui-monospace,monospace}
.act:empty{display:none}.act li{white-space:pre-wrap;word-break:break-word}.act time{color:var(--mute);margin-right:6px}
.icon{width:40px;height:40px;min-height:0;padding:0;border-radius:50%;background:transparent;color:var(--mute);display:grid;place-items:center;transition:background .15s,color .15s}
.icon svg{width:22px;height:22px;fill:currentColor}.icon:hover,.icon[aria-expanded=true]{background:var(--line);color:var(--fg)}
dialog{width:min(640px,92vw);border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--fg);padding:24px}dialog::backdrop{background:#0009}
dialog form{display:flex;flex-direction:column;gap:14px}dialog h2{margin:0;font-size:18px;color:var(--c)}.row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
dialog label{display:flex;flex-direction:column;font-size:13px;color:var(--mute);gap:4px;min-width:0}
dialog input,dialog select,dialog textarea{width:100%;font:inherit;color:var(--fg);background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:8px;min-height:40px}
dialog textarea{min-height:200px;max-height:50vh;resize:vertical}dialog input[type=color]{padding:2px;width:80px}dialog :disabled{opacity:.6}
.actions{display:flex;gap:8px}.grow{flex:1}button.danger{background:transparent;color:var(--sys);border:1px solid var(--sys)}button.danger:hover{background:var(--sys);color:#fff}
#dlg-error{color:var(--sys);font-size:13px;margin:0;min-height:1em}
body.agents-closed aside#right{display:none}
#setup{width:min(720px,94vw)}#setup [hidden]{display:none}#s-chosen{align-self:center;font-size:14px;overflow-wrap:anywhere}#setup h3{margin:6px 0 0;font-size:14px}#setup p{margin:0;font-size:14px}#setup .warn{border-left:3px solid #d4a017;padding-left:10px}
#checks{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;font-size:14px}#checks .ok b{color:#1a7f37}#checks .no b{color:var(--sys)}#checks small{color:var(--mute)}
#setup code{background:var(--bg);padding:1px 5px;border-radius:4px;font:13px ui-monospace,monospace}#setup a{color:var(--john)}
.col{flex:1;display:flex;flex-direction:column;min-width:0}
header{padding:12px 20px;border-bottom:1px solid var(--line);display:flex;gap:12px;align-items:center}
header h1{font-size:16px;margin:0;flex:1;min-width:8em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#status,#branch{color:var(--mute);font-size:13px}
#log{flex:1;overflow-y:auto;padding:20px;display:flex;flex-direction:column;gap:12px;max-width:900px;width:100%;margin:0 auto}
.m{--c:var(--mute);background:var(--card);border:1px solid var(--line);border-left:4px solid var(--c);border-radius:8px;padding:10px 14px}
.m b{color:var(--c)}.m time{color:var(--mute);font-size:12px;margin-left:8px}.m div{white-space:pre-wrap;margin-top:4px}
.m.me{--c:var(--john)}.m.System{--c:var(--sys)}.m .to{color:var(--mute);font-size:12px;margin-left:8px}
.mention{background:color-mix(in srgb,var(--mc) 22%,transparent);color:var(--mc);border-radius:4px;padding:0 3px;font-weight:600}
#to{position:absolute;bottom:32px;left:84px;font-size:13px;color:var(--mute);pointer-events:none}
form#f{position:relative;padding:12px 20px;border-top:1px solid var(--line);max-width:900px;width:100%;margin:0 auto}
#t{display:block;width:100%;resize:vertical;min-height:100px;max-height:40vh;font:inherit;padding:10px 10px 56px;border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--fg)}
/* Attach and Send sit inside the text box's bottom corners, clear of the resize grip. */
form#f .ib{position:absolute;bottom:22px;width:40px;height:40px;min-height:0;padding:0;border-radius:50%;display:grid;place-items:center;cursor:pointer;transition:background .15s,transform .15s}
form#f .ib svg{width:22px;height:22px;fill:currentColor}form#f .ib:hover{transform:scale(1.08)}
#attach{left:32px;color:var(--mute)}#attach:hover{background:var(--line);color:var(--fg)}#attach:focus-within{outline:2px solid var(--john);outline-offset:2px}
/* Send now, plus an arrow that opens the menu of who to send to. */
#sendbox{position:absolute;right:32px;bottom:22px;display:flex}
#send,#more{height:40px;min-height:0;background:var(--john);color:#fff;display:flex;align-items:center;transition:background .15s}
#send{padding:0 12px 0 14px;gap:6px;border-radius:20px 0 0 20px}#send svg,#more svg{width:20px;height:20px;fill:currentColor}
#more{width:36px;padding:0;justify-content:center;border-radius:0 20px 20px 0;border-left:1px solid #ffffff55}#send:hover,#more:hover,#more[aria-expanded=true]{background:#1f57c0}
#menu{position:absolute;right:0;bottom:48px;min-width:190px;background:var(--card);border:1px solid var(--line);border-radius:8px;box-shadow:0 8px 24px #0006;padding:4px;display:flex;flex-direction:column;z-index:4}
#menu[hidden]{display:none}#menu button{background:transparent;color:var(--fg);text-align:left;min-height:38px;padding:0 12px;border-radius:6px;border-left:3px solid var(--mc,transparent)}#menu button:hover,#menu button:focus-visible{background:var(--line)}
button{font:inherit;padding:0 18px;border-radius:8px;border:0;cursor:pointer;background:var(--john);color:#fff;min-height:44px}
button.plain{background:transparent;color:var(--fg);border:1px solid var(--line)}aside>button{margin:12px 12px 0}
button:focus-visible,textarea:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--john);outline-offset:2px}
#thinking{display:flex;flex-direction:column;gap:2px;padding:0 20px 8px;max-width:900px;width:100%;margin:0 auto}
.t{display:none;align-items:center;gap:8px;color:var(--mute);font-size:14px;background:transparent;padding:0;min-height:36px;max-width:100%;text-align:left}.t.on{display:flex}
.t svg{flex:none}.t .what{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.t:hover .what{color:var(--fg);text-decoration:underline}
.t svg{width:28px;height:28px;animation:pulse 1.2s ease-in-out infinite}
@keyframes pulse{0%,100%{transform:scale(.8);opacity:.55}50%{transform:scale(1.1);opacity:1}}
@media(prefers-reduced-motion:reduce){.t svg{animation:none}}
.m a{color:var(--john)}.m img{display:block;max-width:100%;max-height:360px;border-radius:6px;margin-top:8px}
.m pre{white-space:pre-wrap;background:var(--bg);padding:8px;border-radius:6px}.m code{font:13px ui-monospace,monospace}
.m table{border-collapse:collapse}.m th,.m td{border:1px solid var(--line);padding:4px 8px}
#pending{display:flex;gap:8px;flex-wrap:wrap;padding:0 20px;max-width:900px;width:100%;margin:0 auto}
#pending figure{margin:0;position:relative}#pending img{height:64px;border-radius:6px;border:1px solid var(--line);display:block}
#pending button{position:absolute;top:-8px;right:-8px;min-height:0;width:24px;height:24px;padding:0;border-radius:12px;background:var(--fg);color:var(--bg)}
@media(max-width:1200px){aside#right{position:fixed;top:0;right:0;bottom:0;z-index:5;box-shadow:-8px 0 24px #0005}}@media(max-width:700px){aside{display:none}}
</style></head><body>
<aside aria-label="Chats"><button id="new" type="button">New chat</button><h2>Chats</h2><ul id="chats"></ul><button type="button" class="plain" id="update" hidden>Check for updates</button><button type="button" class="plain" id="setup-open" style="margin-bottom:12px">Setup</button></aside>
<div class="col">
<header><h1 id="title">Agent chat</h1><span id="branch"></span><span id="status" role="status"></span><button class="plain" id="stop" type="button">Stop after this turn</button>
<button class="icon" id="toggle" type="button" aria-controls="right" aria-label="Agents panel" title="Show or hide the agents"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 20H2V4h14v16zm2-12h4V4h-4v4zm0 12h4v-4h-4v4zm0-6h4v-4h-4v4z"/></svg></button></header>
<main id="log" aria-live="polite"></main>
<div id="thinking" role="status"></div>
<div id="pending" aria-label="Images to send"></div>
<form id="f"><label for="t" style="position:absolute;left:-9999px">Message</label>
<textarea id="t" placeholder="Say something to everyone, or start with @Name for just one. Enter sends, Shift+Enter for a new line. Paste or attach images." autofocus></textarea>
<label class="ib" id="attach" title="Attach images"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.5 6v11.5c0 2.21-1.79 4-4 4s-4-1.79-4-4V5c0-1.38 1.12-2.5 2.5-2.5s2.5 1.12 2.5 2.5v10.5c0 .55-.45 1-1 1s-1-.45-1-1V6H10v9.5c0 1.38 1.12 2.5 2.5 2.5s2.5-1.12 2.5-2.5V5c0-2.21-1.79-4-4-4S7 2.79 7 5v12.5c0 3.04 2.46 5.5 5.5 5.5s5.5-2.46 5.5-5.5V6h-1.5z"/></svg><input id="file" type="file" aria-label="Attach images" accept="image/png,image/jpeg,image/gif,image/webp" multiple style="position:absolute;opacity:0;width:1px"></label>
<span id="to" aria-live="polite"></span><div id="sendbox"><button id="send" title="Send to the agents you @named, or to everyone"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>Send now</button><button type="button" id="more" aria-haspopup="menu" aria-expanded="false" aria-label="Choose who to send to"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5z"/></svg></button><div id="menu" role="menu" hidden></div></div></form>
</div>
<aside id="right" aria-label="Agents"><h2>Agents</h2><ul id="agents"></ul><button type="button" id="add-open">Add agent</button><div id="lists"></div></aside>
<dialog id="dlg" aria-labelledby="dlg-title"><form id="dlg-form"><h2 id="dlg-title"></h2><div class="row"><label>Name<input id="d-name" required maxlength="20" pattern="[A-Za-z][A-Za-z0-9_-]*" title="A letter, then letters, digits, _ or -"></label><label>Kind<select id="d-kind"></select></label></div>
<div class="row"><label>Model<input id="d-model" placeholder="default"></label><label>Effort<select id="d-effort"></select></label></div>
<label>Color<input id="d-color" type="color"></label>
<label>Instructions<textarea id="d-instr" maxlength="8000" placeholder="What only this agent should know or do: a role, a focus, a tone. Sent with its rules on its next turn, in every chat."></textarea></label>
<p id="dlg-error" role="alert"></p>
<div class="actions"><button type="button" class="danger" id="d-remove">Remove</button><span class="grow"></span><button type="button" class="plain" id="d-cancel">Cancel</button><button id="d-save">Save</button></div></form></dialog>
<dialog id="setup" aria-labelledby="setup-title"><form id="setup-form"><h2 id="setup-title">Set up Agent Chat</h2>
<p>Your AI coding agents talk a problem through together, in one of your repositories, while you watch and join in. Three steps and you are in.</p>
<h3>1. The tools it drives</h3><ul id="checks"></ul>
<p>Each tool must be signed in too: open a terminal, run <code>claude</code> (and <code>codex</code>) once and sign in there. Agent Chat starts those programs as you and never sees your sign-in. Installed one just now? Close Agent Chat and start it again so it is found.</p>
<div class="actions"><button type="button" class="plain" id="recheck">Check again</button></div>
<h3>2. You</h3><label>Your name, as the agents will see it<input id="s-user" required maxlength="20" pattern="[A-Za-z][A-Za-z0-9_-]*" title="A letter, then letters, digits, _ or -"></label>
<h3>3. The repository they work in</h3><label id="s-typed">Full path of a folder that holds a git repository<input id="s-repo" required placeholder="C:\\Users\\you\\code\\my-project   or   /Users/you/code/my-project"></label>
<div class="actions" id="s-picked" hidden><button type="button" class="plain" id="s-pick">Choose folder…</button><output id="s-chosen" for="s-pick"></output></div>
<p>Every chat gets its own branch and its own working copy of the repository, so your checkout is never touched.</p>
<p class="warn">In that working copy the agents run commands and edit files without asking first, with your access to this computer. What they use counts against your own Claude and ChatGPT plans.</p>
<p id="setup-error" role="alert" style="color:var(--sys)"></p>
<div class="actions"><span class="grow"></span><button type="button" class="plain" id="s-cancel">Cancel</button><button id="s-save">Start chatting</button></div></form></dialog>
<script>
const $=id=>document.getElementById(id),log=$('log'),t=$('t');let current='';
const send=(path,body)=>fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})});
const el=(tag,props,...kids)=>{const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e};
// Messages are HTML, cleaned here: only these tags and attributes stay, links must be http(s), mailto or an attachment, and images http(s) or an attachment.
const OK={A:['href'],IMG:['src','alt'],B:[],STRONG:[],I:[],EM:[],U:[],S:[],DEL:[],CODE:[],PRE:[],P:[],BR:[],HR:[],UL:[],OL:['start'],LI:[],
H1:[],H2:[],H3:[],H4:[],BLOCKQUOTE:[],TABLE:[],THEAD:[],TBODY:[],TR:[],TH:[],TD:[],SPAN:[],DIV:[],SMALL:[],SUP:[],SUB:[]};
const DROP=new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','TEMPLATE','NOSCRIPT','SVG','MATH','FORM','INPUT','BUTTON','TEXTAREA','SELECT','LINK','META','BASE']);
// file:/// links into the chat's worktree become /worktree/ links, which the server serves; browsers won't open file:/// from a web page.
let work='';const local=u=>{const p='file://'+(work[0]==='/'?'':'/')+work+'/';return work&&u.toLowerCase().startsWith(p.toLowerCase())?'/worktree/'+u.slice(p.length):u};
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
let kinds={},agents=[],color={},me='',ready=false;
// @Name of a current agent, as the server matches it: any case, not followed by more name characters.
const MENTION=()=>agents.length?new RegExp('@('+agents.map(a=>a.name).join('|')+')(?![A-Za-z0-9_-])','gi'):null;
const named=text=>{const re=MENTION();return re?[...new Set([...text.matchAll(re)].map(m=>agents.find(a=>a.name.toLowerCase()===m[1].toLowerCase()).name))]:[]};
// Mentions in a message become chips in that agent's color (not inside links or code).
function mentionify(root){const re=MENTION();if(!re)return;const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes=[];
while(w.nextNode())if(!w.currentNode.parentElement.closest('a,code,pre'))nodes.push(w.currentNode);
for(const n of nodes){const s=n.nodeValue,ms=[...s.matchAll(re)];if(!ms.length)continue;const frag=document.createDocumentFragment();let i=0;
for(const m of ms){const name=agents.find(a=>a.name.toLowerCase()===m[1].toLowerCase()).name,chip=el('span',{className:'mention',textContent:m[0]});
chip.style.setProperty('--mc',color[name]);frag.append(s.slice(i,m.index),chip);i=m.index+m[0].length}frag.append(s.slice(i));n.replaceWith(frag)}}
function add(m){const d=el('article',{className:'m '+(m.who===me?'me':m.who)});if(color[m.who])d.style.setProperty('--c',color[m.who]);
const p=el('div',{},...html(m.text));mentionify(p);
for(const n of m.images||[]){const img=el('img',{src:'/attachments/'+encodeURIComponent(n),alt:n});p.append(el('a',{href:img.src,target:'_blank'},img))}
d.append(el('b',{textContent:m.who}),el('time',{textContent:m.at}),...(m.to?.length?[el('span',{className:'to',textContent:'to '+m.to.join(', ')})]:[]),p);
const atEnd=log.scrollHeight-log.scrollTop-log.clientHeight<60;log.append(d);if(atEnd)log.scrollTop=log.scrollHeight}
function list(chats){$('chats').replaceChildren(...chats.map(c=>{const b=el('button',{type:'button',textContent:c.title},el('small',{textContent:c.created}));
if(c.id===current){b.setAttribute('aria-current','true');$('title').textContent=c.created}b.onclick=()=>send('/open',{id:c.id});return el('li',{},b)}))}
function drawKinds(){$('d-kind').replaceChildren(...Object.keys(kinds).map(k=>el('option',{value:k,textContent:k})));
$('lists').replaceChildren(...Object.entries(kinds).map(([k,v])=>el('datalist',{id:'models-'+k},...v.models.map(m=>el('option',{value:m})))))}
function drawAgents(){color=Object.fromEntries(agents.map(a=>[a.name,a.color]));
for(const d of log.children){const w=d.querySelector('b').textContent;if(color[w])d.style.setProperty('--c',color[w])}
$('thinking').replaceChildren(...agents.map((a,i)=>{const sp=el('button',{type:'button',className:'t',title:'See what '+a.name+' is doing',onclick:()=>{setPanel(true);document.querySelector('#agents li[data-name="'+a.name+'"]')?.scrollIntoView({block:'nearest',behavior:'smooth'})}});
sp.dataset.name=a.name;sp.innerHTML=kinds[a.kind]?.icon||'';const svg=sp.querySelector('svg');if(svg){svg.style.color=a.color;svg.style.animationDelay=(i*0.4)+'s'}
sp.append(el('span',{className:'what',textContent:a.name+': '+(act[a.name]?.at(-1)?.text??'thinking…')}));return sp}));
// Each card is the agent's live view: settings at a glance and its activity in this chat. The pencil opens the settings dialog.
$('agents').replaceChildren(...agents.map(a=>{const ed=el('button',{type:'button',className:'icon',title:'Edit '+a.name,innerHTML:PENCIL,onclick:()=>openAgent(a)});ed.setAttribute('aria-label','Edit '+a.name);
const li=el('li',{className:'card'+(think.now?.[a.name]?' busy':'')},el('div',{className:'head'},el('b',{textContent:a.name}),el('small',{textContent:a.kind}),ed),
el('small',{textContent:(a.model||'default model')+' · '+(a.effort?a.effort+' effort':'default effort')+(a.instructions?.trim()?' · own instructions':'')}),
el('ol',{className:'act',ariaLabel:a.name+' activity'},...(act[a.name]||[]).map(actItem)));li.dataset.name=a.name;li.style.setProperty('--c',a.color);return li}));
for(const o of document.querySelectorAll('#agents .act'))o.scrollTop=o.scrollHeight}
const PENCIL='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>';
// The agents panel: open or closed is remembered; on a narrow window it starts closed and opens over the chat.
const setPanel=open=>{document.body.classList.toggle('agents-closed',!open);$('toggle').setAttribute('aria-expanded',open);localStorage.agentsOpen=open?'1':'0'};
setPanel(localStorage.agentsOpen?localStorage.agentsOpen==='1':innerWidth>1200);
$('toggle').onclick=()=>setPanel(document.body.classList.contains('agents-closed'));
// One dialog edits an agent (name and kind fixed) or adds one.
let editing=null,colorTouched=false;
function setKind(effort){const k=$('d-kind').value;$('d-model').setAttribute('list','models-'+k);
$('d-effort').replaceChildren(el('option',{value:'',textContent:'default'}),...kinds[k].efforts.map(e=>el('option',{value:e,textContent:e})));$('d-effort').value=effort||''}
function openAgent(a){editing=a?.name??null;colorTouched=false;$('dlg-title').textContent=a?a.name:'New agent';$('dlg').style.setProperty('--c',a?.color??'var(--fg)');
$('d-name').value=a?.name??'';$('d-name').disabled=!!a;$('d-kind').value=a?.kind??Object.keys(kinds)[0];$('d-kind').disabled=!!a;setKind(a?.effort);
$('d-model').value=a?a.model:(kinds[$('d-kind').value].models[0]||'');$('d-color').value=a?.color??'#7c5cff';$('d-instr').value=a?.instructions??'';
$('d-remove').hidden=!a;$('d-save').textContent=a?'Save':'Add';$('dlg-error').textContent='';$('dlg').showModal();(a?$('d-instr'):$('d-name')).focus()}
$('d-kind').onchange=()=>{setKind('');$('d-model').value=kinds[$('d-kind').value].models[0]||''};
$('d-color').oninput=()=>{colorTouched=true;$('dlg').style.setProperty('--c',$('d-color').value)};
// The server answers 400 with a message when it refuses a change; the dialog stays open to show it.
async function edit(body){const r=await send('/agents',body);if(r.ok)$('dlg').close();else $('dlg-error').textContent=await r.text()}
$('dlg-form').onsubmit=e=>{e.preventDefault();const body={op:editing?'set':'add',name:editing??$('d-name').value.trim(),kind:$('d-kind').value,
model:$('d-model').value.trim(),effort:$('d-effort').value,instructions:$('d-instr').value};if(editing||colorTouched)body.color=$('d-color').value;edit(body)};
$('d-remove').onclick=()=>{if(confirm('Remove '+editing+'? Its settings and instructions go with it.'))edit({op:'remove',name:editing})};
$('d-cancel').onclick=()=>$('dlg').close();$('add-open').onclick=()=>openAgent(null);
function think(th){think.now=th;for(const k in th){document.querySelector('.t[data-name="'+k+'"]')?.classList.toggle('on',th[k]);document.querySelector('#agents li[data-name="'+k+'"]')?.classList.toggle('busy',th[k])}}
// Activity: the indicator shows each agent's latest step; its dialog, when open, the whole list.
let act={};const actItem=l=>el('li',{},el('time',{textContent:l.at}),l.text);
function addAct({name,line}){(act[name]??=[]).push(line);const w=document.querySelector('.t[data-name="'+name+'"] .what');if(w)w.textContent=name+': '+line.text;
const o=document.querySelector('#agents li[data-name="'+name+'"] .act');if(o){const end=o.scrollHeight-o.scrollTop-o.clientHeight<30;o.append(actItem(line));if(end)o.scrollTop=o.scrollHeight}}
// The setup guide: all there is until it has been through, and open again from the Setup button. It shows what is installed and how to get the rest.
const sd=$('setup');
async function openSetup(){const v=await(await fetch('/setup')).json();
const how=v.win?{git:'Install <a href="https://git-scm.com/downloads">Git for Windows</a>.',claude:'In PowerShell, run <code>irm https://claude.ai/install.ps1 | iex</code>'}
:{git:'In Terminal, run <code>xcode-select --install</code>',claude:'In Terminal, run <code>curl -fsSL https://claude.ai/install.sh | bash</code>'};
how.codex='Optional. Run <code>npm install -g @openai/codex</code>, or see <a href="https://developers.openai.com/codex/cli">the Codex CLI page</a>.';
$('checks').replaceChildren(...[['git','Git'],['claude','Claude Code'],['codex','Codex']].map(([k,n])=>el('li',{className:v[k]?'ok':'no'},el('b',{textContent:(v[k]?'✓ ':'✗ ')+n}),' ',...(v[k]?[el('small',{textContent:v[k]})]:html('not found. '+how[k])))));
// In the desktop app the folder is chosen in the system's own dialog; in a browser, which cannot see folder paths, it is typed.
$('s-typed').hidden=v.picker;$('s-picked').hidden=!v.picker;$('s-repo').required=!v.picker;
if(!sd.open){$('s-user').value=v.user;$('s-repo').value=v.repo;showRepo();$('setup-error').textContent=v.error;$('s-cancel').hidden=!ready;sd.showModal()}}
const showRepo=()=>{$('s-chosen').textContent=$('s-repo').value||'No folder chosen yet'};
$('s-pick').onclick=async()=>{const {path}=await(await send('/pick')).json();if(path){$('s-repo').value=path;showRepo();$('setup-error').textContent=''}};
sd.oncancel=e=>{if(!ready)e.preventDefault()};$('s-cancel').onclick=()=>sd.close();$('recheck').onclick=openSetup;$('setup-open').onclick=openSetup;
$('setup-form').onsubmit=async e=>{e.preventDefault();if(!$('s-repo').value)return $('setup-error').textContent='Choose your project folder first';$('s-save').disabled=true;const r=await send('/setup',{user:$('s-user').value,repo:$('s-repo').value});$('s-save').disabled=false;
if(r.ok)sd.close();else $('setup-error').textContent=await r.text()};
// Updates: offered only by the installed app. Asked once at the start, and again when the button is pressed.
const ub=$('update');async function checkUpdate(){const r=await send('/update');if(r.status===404)return null;ub.hidden=false;
if(!r.ok){ub.title=await r.text();return null}const {available}=await r.json();ub.title='';ub.textContent=available?'Update available':'Check for updates';return available}
ub.onclick=async()=>{ub.disabled=true;ub.textContent='Checking…';const a=await checkUpdate();ub.disabled=false;
if(a===null){ub.textContent='Check for updates';return alert(ub.title||'Updates are not available here.')}if(!a){ub.textContent='Up to date';return}
if(!confirm('A newer version of Agent Chat is ready. Install it and restart now?'))return;
const r=await send('/update',{apply:true});if(!r.ok)alert(await r.text())};
checkUpdate();
new EventSource('/events').onmessage=e=>{const v=JSON.parse(e.data);if(v.setup){ready=false;return openSetup()}
if(v.current)current=v.current;if(v.work)work=v.work;if(v.reset){ready=true;me=v.user;document.title=v.project+' agent chat';log.textContent='';$('title').textContent=document.title;act=v.activity||{}}
else if(v.activity)addAct(v.activity);
if(v.kinds){kinds=v.kinds;drawKinds()}if(v.agents){agents=v.agents;drawAgents()}
if(v.branch)$('branch').textContent=v.branch;if(v.chats)list(v.chats);if(v.msg)add(v.msg);if(v.thinking)think(v.thinking);if('status' in v)$('status').textContent=v.status};
let images=[];
function showPending(){$('pending').replaceChildren(...images.map(n=>{const x=el('button',{type:'button',textContent:'×',onclick:()=>{images=images.filter(i=>i!==n);showPending()}});
x.setAttribute('aria-label','Remove '+n);return el('figure',{},el('img',{src:'/attachments/'+encodeURIComponent(n),alt:n}),x)}))}
async function upload(files){for(const file of files){if(!/^image\\/(png|jpeg|gif|webp)$/.test(file.type))continue;
const r=await fetch('/upload',{method:'POST',headers:{'Content-Type':file.type},body:file});if(r.ok)images.push((await r.json()).name)}showPending()}
$('file').onchange=e=>{upload(e.target.files);e.target.value=''};
t.onpaste=e=>{const files=[...e.clipboardData.files];if(files.length){e.preventDefault();upload(files)}};
function sendTo(to){const v=t.value.trim();if(v||images.length){send('/say',{text:v,images,...(to?{to}:{})});t.value='';$('to').textContent='';images=[];showPending()}t.focus()}
$('f').onsubmit=e=>{e.preventDefault();sendTo()};
// The Send menu: everyone, or one agent; it overrides any @Name in the text.
const menu=$('menu'),showMenu=on=>{menu.hidden=!on;$('more').setAttribute('aria-expanded',on)};
$('more').onclick=()=>{if(!menu.hidden)return showMenu(false);
const item=(label,to,c)=>{const b=el('button',{type:'button',textContent:label,onclick:()=>{showMenu(false);sendTo(to)}});b.setAttribute('role','menuitem');if(c)b.style.setProperty('--mc',c);return b};
menu.replaceChildren(item('Send to all',agents.map(a=>a.name)),...agents.map(a=>item('Send to '+a.name,[a.name],a.color)));showMenu(true);menu.firstChild.focus()};
menu.onkeydown=e=>{const items=[...menu.children],i=items.indexOf(document.activeElement);
if(e.key==='Escape'){showMenu(false);$('more').focus()}else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus()}};
document.addEventListener('click',e=>{if(!e.target.closest('#sendbox'))showMenu(false)});
t.oninput=()=>{const n=named(t.value);$('to').textContent=n.length?'To '+n.join(' and ')+' only':''};
t.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();$('f').requestSubmit()}};
$('stop').onclick=()=>send('/stop');$('new').onclick=async()=>{const r=await send('/open',{id:'new'});if(!r.ok)alert(await r.text())};
</script></body></html>`;

const okHost = (h) => h === `127.0.0.1:${PORT}` || h === `localhost:${PORT}`;
const url = `http://127.0.0.1:${PORT}`;
function openPage() {
  if (process.env.NO_OPEN) return;
  const [cmd, ...args] = WIN ? ['cmd', '/c', 'start', '', url] : [process.platform === 'darwin' ? 'open' : 'xdg-open', url];
  spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
}
createServer((req, res) => {
  if (!okHost(req.headers.host)) return res.writeHead(403).end(); // blocks DNS-rebinding pages
  if (req.method === 'GET' && req.url === '/') return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(PAGE);
  if (req.method === 'GET' && req.url === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    snapshot(res);
    clients.add(res); req.on('close', () => clients.delete(res));
    return;
  }
  if (req.method === 'GET' && req.url === '/setup') {
    checks().then((found) => res.writeHead(200, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ ...found, win: WIN, user: cfg?.user ?? '', repo: cfg?.repo ?? '', error: setupError, picker: !!globalThis.pickFolder })));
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
  if (req.method === 'GET' && s && req.url.startsWith('/worktree/')) {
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
    req.on('end', async () => {
      let data = {};
      try { data = JSON.parse(body || '{}'); } catch { return res.writeHead(400).end(); }
      const refuse = (code, text) => res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' }).end(text);
      try {
      // The desktop app (main.js) lends its folder dialog as pickFolder. Answers the folder chosen, or '' when the dialog was cancelled.
      const answer = (v) => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(v));
      if (req.url === '/pick') return answer({ path: (await globalThis.pickFolder?.()) || '' });
      if (req.url === '/update') {
        if (!UPD) return res.writeHead(404).end();
        if (data.apply && busy()) return refuse(400, 'The agents are working; update when they are done');
        return answer(await update(!!data.apply));
      }
      if (req.url === '/setup') { const error = await setup(data); if (error) return refuse(400, error); }
      else if (!s) return refuse(409, 'Finish the setup first');
      else if (req.url === '/say') {
        const text = String(data.text || '').trim();
        const images = (Array.isArray(data.images) ? data.images : []).filter((n) => IMAGE_NAME.test(n) && existsSync(ATT + n));
        const to = Array.isArray(data.to) ? names().filter((n) => data.to.includes(n)) : null;
        if (text || images.length) say(text, images, to);
      }
      else if (req.url === '/open') switchTo(String(data.id || ''));
      else if (req.url === '/stop' && busy()) { stopRequested = true; setStatus('Stopping after the current turns'); }
      else if (req.url === '/agents') {
        const error = editAgents(data);
        if (error) return refuse(400, error);
      }
      } catch (e) { return refuse(500, e.message); } // git refusing a new worktree, say
      res.writeHead(204).end();
    });
    return;
  }
  res.writeHead(404).end();
}).on('error', (e) => {
  // Started twice: show the one that is already running.
  if (e.code !== 'EADDRINUSE') throw e;
  console.log(`Agent chat is already running at ${url}`);
  openPage();
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Agent chat at ${url} (Ctrl+C to quit)`);
  openPage();
});
