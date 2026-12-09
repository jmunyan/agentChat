@echo off
rem Starts Agent Chat in this window; the page opens in your browser. Closing the window quits it.
rem What you save (setup, chats, working copies) goes in a folder of your own, not beside the program.
title Agent Chat - close this window to quit
set "AGENT_CHAT_DATA=%LOCALAPPDATA%\AgentChat"
"%~dp0node.exe" "%~dp0agent-chat.mjs"
if errorlevel 1 pause
