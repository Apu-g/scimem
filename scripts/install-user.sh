#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
NODE_MAJOR="$(node -p 'Number(process.versions.node.split(".")[0])' 2>/dev/null || true)"
if [[ -z "$NODE_MAJOR" || "$NODE_MAJOR" -lt 26 ]]; then
  echo "SCIMEM requires Node.js 26 or newer. Current: ${NODE_MAJOR:-not installed}" >&2
  exit 1
fi
if ! command -v npm >/dev/null 2>&1; then
  echo "npm was not found. Install Node.js 26+ with npm, then retry." >&2
  exit 1
fi

PACKAGE="$(find "$SCRIPT_DIR" -maxdepth 1 -type f -name 'scimem-local-mcp-*.tgz' -print -quit)"
if [[ -z "$PACKAGE" ]]; then
  echo "The SCIMEM npm package tarball is missing beside this installer." >&2
  exit 1
fi

PREFIX="${SCIMEM_INSTALL_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/scimem}"
mkdir -p "$PREFIX"
chmod 700 "$PREFIX" 2>/dev/null || true

echo "Installing SCIMEM into the user-owned directory: $PREFIX"
npm install --prefix "$PREFIX" "$PACKAGE" --no-audit --no-fund

BIN="$PREFIX/node_modules/.bin/scimem-mcp"
if [[ ! -x "$BIN" ]]; then
  echo "Installation finished but the MCP executable was not created: $BIN" >&2
  exit 1
fi

echo
echo "SCIMEM MCP installed. No sudo or global npm prefix was used."
print_opencode_config() {
  node - "$BIN" <<'NODE'
const command = process.argv[2];
console.log(JSON.stringify({
  mcp: {
    servers: {
      scimem: { type: 'local', command: [command] }
    }
  }
}, null, 2));
NODE
}

if command -v opencode >/dev/null 2>&1; then
  echo "Registering SCIMEM globally in OpenCode..."
  if opencode mcp add --global scimem -- "$BIN"; then
    echo "OpenCode configuration updated. Existing MCP servers were preserved."
  else
    echo "Automatic registration failed. Merge this V2 entry into ~/.config/opencode/opencode.json under mcp.servers:"
    print_opencode_config
  fi
else
  echo "OpenCode CLI was not found. Merge this V2 entry into ~/.config/opencode/opencode.json under mcp.servers:"
  print_opencode_config
fi

echo "Restart OpenCode, then verify with: opencode mcp list"
