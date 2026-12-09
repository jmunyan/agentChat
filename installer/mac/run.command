#!/bin/bash
# Runs Agent Chat in this Terminal window; the page opens in your browser. Closing the window quits it.
# What you save (setup, chats, working copies) goes in ~/.agent-chat, not inside the app.
cd "$(dirname "$0")" || exit 1
# Terminal gives your usual PATH; these are the usual homes of claude, codex and git in case it doesn't.
export PATH="$PATH:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin"
export AGENT_CHAT_DATA="$HOME/.agent-chat"
printf '\033]0;Agent Chat\007'
echo "Agent Chat is running. Close this window to quit."
[ "$(uname -m)" = arm64 ] && node=./node-arm64 || node=./node-x64
exec "$node" agent-chat.mjs
