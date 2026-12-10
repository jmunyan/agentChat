#!/bin/bash
# Builds build/AgentChat-<version>.pkg: installs "Agent Chat.app" in /Applications. Run on macOS, from anywhere: bash installer/mac/build.sh
# The app carries its own Node (Apple silicon and Intel), so the Mac needs nothing but git and the agents' own tools.
# Unsigned: macOS makes the user approve the installer once (see README).
set -euo pipefail
cd "$(dirname "$0")/../.."
version=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' package.json)
app="build/root/Applications/Agent Chat.app/Contents"
rm -rf build && mkdir -p "$app/MacOS" "$app/Resources"

# Node, straight from nodejs.org, each download checked against the published checksums.
base=https://nodejs.org/dist/latest-v22.x
curl -fsSL -o build/SHASUMS256.txt "$base/SHASUMS256.txt"
for arch in arm64 x64; do
  tgz=$(grep -o "node-v[0-9.]*-darwin-$arch\.tar\.gz" build/SHASUMS256.txt)
  curl -fsSL -o "build/$tgz" "$base/$tgz"
  (cd build && grep " $tgz\$" SHASUMS256.txt | shasum -a 256 -c -)
  tar -xzf "build/$tgz" -C build "${tgz%.tar.gz}/bin/node"
  mv "build/${tgz%.tar.gz}/bin/node" "$app/Resources/node-$arch"
done

cp agent-chat.mjs codex.md installer/mac/run.command installer/mac/icon.icns "$app/Resources/"
# The app itself only opens run.command in Terminal, where the server's window can be seen and closed.
cat > "$app/MacOS/AgentChat" <<'SH'
#!/bin/bash
exec open -a Terminal "$(dirname "$0")/../Resources/run.command"
SH
chmod +x "$app/MacOS/AgentChat" "$app/Resources/run.command"
cat > "$app/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Agent Chat</string>
<key>CFBundleIdentifier</key><string>com.github.jmunyan.agentchat</string>
<key>CFBundleExecutable</key><string>AgentChat</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$version</string>
<key>LSUIElement</key><true/>
</dict></plist>
PLIST

# Not relocatable: always /Applications, even if another copy of the app sits elsewhere on the disk.
pkgbuild --analyze --root build/root build/components.plist
/usr/libexec/PlistBuddy -c "Set :0:BundleIsRelocatable false" build/components.plist || true
pkgbuild --root build/root --component-plist build/components.plist --identifier com.github.jmunyan.agentchat \
  --version "$version" --install-location / "build/AgentChat-$version.pkg"
echo "Built build/AgentChat-$version.pkg"
