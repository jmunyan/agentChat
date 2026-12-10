// The desktop app (Electron): the chat server runs inside this process and its page shows in a window of its own.
// Closing the window quits the app, which stops the server and any agents still working. No terminal, no browser.
// Run from source with: npm start. The installers are built from this by electron-builder (see "build" in package.json).
import { app, BrowserWindow, shell } from 'electron';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WIN = process.platform === 'win32';
const url = `http://127.0.0.1:${process.env.PORT || 4321}`;
const mine = (u) => u.startsWith(`${url}/`);

// Started a second time: the first copy shows its window and this one leaves.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  process.env.NO_OPEN = '1';
  // What you save goes in a folder of your own with no spaces in its path, since the agents' working copies live there.
  process.env.AGENT_CHAT_DATA ||= WIN ? join(process.env.LOCALAPPDATA, 'AgentChat') : join(homedir(), '.agent-chat');
  if (process.platform === 'darwin') {
    // An app started from Finder gets a bare PATH. Ask the login shell for the real one, so claude, codex and git are found.
    try {
      const out = execFileSync(process.env.SHELL || '/bin/zsh', ['-ilc', 'printf "\\n__PATH__%s" "$PATH"'],
        { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] });
      process.env.PATH = out.split('__PATH__').pop().trim() || process.env.PATH;
    } catch { /* keep the bare one; the usual places below still apply */ }
    process.env.PATH += `:${homedir()}/.local/bin:/opt/homebrew/bin:/usr/local/bin`;
  }
  await import('./agent-chat.mjs');
  // Not awaited here: Electron holds its ready event until this file has finished loading.
  app.whenReady().then(open);
}

function open() {
  // Links: the chat's own files and images open in a window of the app; anything else on the web opens in your browser.
  app.on('web-contents-created', (_e, contents) => contents.setWindowOpenHandler(({ url: u }) => {
    if (mine(u)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true } };
    if (/^(https?|mailto):/i.test(u)) shell.openExternal(u);
    return { action: 'deny' };
  }));

  const win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 720, minHeight: 520, title: 'Agent Chat', autoHideMenuBar: true,
    ...(WIN ? { icon: fileURLToPath(new URL('./installer/icon.ico', import.meta.url)) } : {}),
  });
  win.webContents.on('will-navigate', (e, u) => { if (!mine(u)) e.preventDefault(); });
  win.webContents.on('did-fail-load', () => setTimeout(() => win.isDestroyed() || win.loadURL(url), 300)); // the server is a moment from listening
  win.on('closed', () => app.quit());
  app.on('second-instance', () => { if (win.isMinimized()) win.restore(); win.focus(); });
  win.loadURL(url);
}
