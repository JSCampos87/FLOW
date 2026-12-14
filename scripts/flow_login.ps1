# Sessão no FLOW para as tarefas agendadas do Windows (atualizar_sap.ps1, indice_rf.ps1).
# A conta do FLOW (e-mail + palavra-passe) fica guardada CIFRADA com o DPAPI do Windows em %LOCALAPPDATA%\FLOW\conta.xml:
# só este utilizador do Windows, neste PC, a consegue ler. Nada fica no código, no Git nem no site.
# Uso (dot-source):  . (Join-Path $PSScriptRoot 'flow_login.ps1')
#   Set-FlowConta              pede o e-mail e a palavra-passe e guarda-os cifrados
#   $c = Get-FlowCfg           chave pública do Firebase, projeto e prefixo (lidos do site publicado)
#   $tok = Get-FlowToken $c    inicia sessão e devolve o token (ou $null se não houver conta guardada)

$FlowDir = Join-Path $env:LOCALAPPDATA 'FLOW'
$FlowConta = Join-Path $FlowDir 'conta.xml'

function Get-FlowCfg {
  $cfg = (Invoke-WebRequest -UseBasicParsing 'https://jscampos87.github.io/FLOW/js/config.js').Content
  $pre = [regex]::Match($cfg, 'prefixo:\s*"([^"]+)"').Groups[1].Value; if (-not $pre) { $pre = 'flow_' }
  @{ KEY = [regex]::Match($cfg, 'apiKey:\s*"([^"]+)"').Groups[1].Value; PROJ = [regex]::Match($cfg, 'projectId:\s*"([^"]+)"').Groups[1].Value; PRE = $pre }
}

function Set-FlowConta {
  New-Item -ItemType Directory -Force $FlowDir | Out-Null
  $e = Read-Host 'E-mail da conta do FLOW (master)'
  $p = Read-Host 'Palavra-passe do FLOW' -AsSecureString
  [pscustomobject]@{ email = $e.Trim(); pass = ($p | ConvertFrom-SecureString) } | Export-Clixml -LiteralPath $FlowConta
  Write-Host "Conta guardada (cifrada) em $FlowConta"
}

function Get-FlowToken($c) {
  if (-not (Test-Path -LiteralPath $FlowConta)) { return $null }
  $x = Import-Clixml -LiteralPath $FlowConta
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR(($x.pass | ConvertTo-SecureString))
  try { $pw = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
  $body = @{ email = $x.email; password = $pw; returnSecureToken = $true } | ConvertTo-Json
  $r = Invoke-RestMethod -Method Post -Uri "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=$($c.KEY)" -ContentType 'application/json' -Body $body
  return $r.idToken
}
