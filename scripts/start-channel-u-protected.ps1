param([switch]$Preflight, [switch]$AllowLiveOnce, [ValidateSet('legacy','v222')][string]$RuntimeProfile = 'legacy')
$ErrorActionPreference = 'Stop'
if ($Preflight -and $AllowLiveOnce) { throw 'CONFLICTING_MODES' }
$credentialFile = if ($RuntimeProfile -eq 'v222') { 'agentarts-v222-runtime-inbound-key.dpapi' } else { 'agentarts-runtime-inbound-key.dpapi' }
$credentialPath = Join-Path (Join-Path $env:LOCALAPPDATA 'FocusAnchor') $credentialFile
if (-not (Test-Path -LiteralPath $credentialPath -PathType Leaf)) { throw 'RUNTIME_CREDENTIAL_UNAVAILABLE' }
$secure = Get-Content -LiteralPath $credentialPath -Raw | ConvertTo-SecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
$previousProfile = $env:FOCUSANCHOR_RUNTIME_PROFILE
try {
  $env:FOCUSANCHOR_RUNTIME_PROFILE = $RuntimeProfile
  $env:FOCUSANCHOR_AGENTARTS_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  if ($Preflight) {
    & node --input-type=module -e "import {preflightAgentArtsApiKey} from './scripts/agentarts-apikey-task-planner.mjs'; console.log(JSON.stringify(preflightAgentArtsApiKey({runtimeProfile:process.env.FOCUSANCHOR_RUNTIME_PROFILE})));"
  } elseif ($AllowLiveOnce) {
    & node (Join-Path $PSScriptRoot 'focusanchor-demo-server.mjs') --allow-live-once
  } else {
    & node (Join-Path $PSScriptRoot 'focusanchor-demo-server.mjs')
  }
  if ($LASTEXITCODE -ne 0) { throw 'CHANNEL_U_PROCESS_FAILED' }
} finally {
  $env:FOCUSANCHOR_RUNTIME_PROFILE = $previousProfile
  Remove-Item Env:FOCUSANCHOR_AGENTARTS_API_KEY -ErrorAction SilentlyContinue
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
}
