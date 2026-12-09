$ErrorActionPreference = "Stop"

$NodeVersion = node -p "Number(process.versions.node.split('.')[0])"
if ([int]$NodeVersion -lt 26) {
  throw "SCIMEM requires Node.js 26 or newer. Current major version: $NodeVersion"
}
$Package = Get-ChildItem -Path $PSScriptRoot -Filter "scimem-local-mcp-*.tgz" -File | Select-Object -First 1
if (-not $Package) { throw "SCIMEM npm package tarball is missing beside this installer." }

$Prefix = if ($env:SCIMEM_INSTALL_DIR) { $env:SCIMEM_INSTALL_DIR } else { Join-Path $env:LOCALAPPDATA "SCIMEM" }
New-Item -ItemType Directory -Force -Path $Prefix | Out-Null
Write-Host "Installing SCIMEM into the user-owned directory: $Prefix"
npm install --prefix $Prefix $Package.FullName --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw "npm installation failed with exit code $LASTEXITCODE" }

$Bin = Join-Path $Prefix "node_modules\.bin\scimem-mcp.cmd"
if (-not (Test-Path $Bin)) { throw "SCIMEM MCP executable was not created: $Bin" }
Write-Host ""
Write-Host "SCIMEM MCP installed. No Administrator or global npm prefix was used."
$Registered = $false
if (Get-Command opencode -ErrorAction SilentlyContinue) {
  Write-Host "Registering SCIMEM globally in OpenCode..."
  & opencode mcp add --global scimem -- $Bin
  $Registered = ($LASTEXITCODE -eq 0)
}
if ($Registered) {
  Write-Host "OpenCode configuration updated. Existing MCP servers were preserved."
} else {
  Write-Host "Merge this V2 entry into your OpenCode config under mcp.servers:"
  @{ mcp = @{ servers = @{ scimem = @{ type = "local"; command = @($Bin) } } } } | ConvertTo-Json -Depth 8
}
Write-Host "Restart OpenCode, then verify with: opencode mcp list"
