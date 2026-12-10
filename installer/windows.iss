; Windows installer (Inno Setup 6). Build: ISCC /DVersion=0.1.0 installer\windows.iss, with node.exe already in build\.
; Installs for the current user only, so it never asks for an administrator. Unsigned: Windows shows "unknown publisher".
[Setup]
AppId={{6E0B5C1A-6F4B-4B0E-9C55-2B7C6C1D8A41}
AppName=Agent Chat
AppVersion={#Version}
DefaultDirName={localappdata}\Programs\Agent Chat
PrivilegesRequired=lowest
DisableProgramGroupPage=yes
DisableDirPage=yes
OutputDir=..\build
OutputBaseFilename=AgentChat-Setup-{#Version}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName=Agent Chat
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\icon.ico

[Tasks]
Name: desktopicon; Description: "Put a shortcut on the desktop"

[Files]
Source: "..\build\node.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\agent-chat.mjs"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\codex.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "Agent Chat.cmd"; DestDir: "{app}"; Flags: ignoreversion
Source: "icon.ico"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\Agent Chat"; Filename: "{app}\Agent Chat.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\icon.ico"
Name: "{autodesktop}\Agent Chat"; Filename: "{app}\Agent Chat.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\icon.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\Agent Chat.cmd"; Description: "Start Agent Chat"; Flags: postinstall nowait skipifsilent
