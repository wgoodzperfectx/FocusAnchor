param([ValidateSet('legacy','v222')][string]$RuntimeProfile = 'legacy')
$ErrorActionPreference = 'Stop'

$directory = Join-Path $env:LOCALAPPDATA 'FocusAnchor'
$credentialFile = if ($RuntimeProfile -eq 'v222') { 'agentarts-v222-runtime-inbound-key.dpapi' } else { 'agentarts-runtime-inbound-key.dpapi' }
$runtimeName = if ($RuntimeProfile -eq 'v222') { 'focusanchorv222demo' } else { 'focusacnhordemov1' }
$credentialPath = Join-Path $directory $credentialFile
if (Test-Path -LiteralPath $credentialPath) {
  throw 'AGENTARTS_RUNTIME_INBOUND_KEY_ALREADY_STORED'
}

$secure = Read-Host "Enter the AgentArts $runtimeName Runtime inbound API Key (not a DeepSeek or MaaS key)" -AsSecureString
try {
  if ($secure.Length -lt 1 -or $secure.Length -gt 4096) {
    throw 'AGENTARTS_RUNTIME_INBOUND_KEY_INVALID_LENGTH'
  }
  [IO.Directory]::CreateDirectory($directory) | Out-Null
  $ciphertext = ConvertFrom-SecureString -SecureString $secure
  [IO.File]::WriteAllText($credentialPath, $ciphertext, [Text.UTF8Encoding]::new($false))

  $acl = Get-Acl -LiteralPath $credentialPath
  $acl.SetAccessRuleProtection($true, $false)
  $user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  $rule = [Security.AccessControl.FileSystemAccessRule]::new($user, 'FullControl', 'Allow')
  $acl.SetAccessRule($rule)
  Set-Acl -LiteralPath $credentialPath -AclObject $acl
  Write-Output 'AgentArts Runtime inbound credential stored for the current Windows user.'
} catch {
  if (Test-Path -LiteralPath $credentialPath) {
    Remove-Item -LiteralPath $credentialPath -Force
  }
  throw
} finally {
  $secure.Dispose()
}
