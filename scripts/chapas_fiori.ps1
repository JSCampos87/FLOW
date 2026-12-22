# Indicadores › Consumo de chapas: lê do Fiori «Pré-impressão» (CTP) as chapas consumidas por OF e grava-as no FLOW (chapas_fiori.mjs).
# Só leitura no SAP. Corre 3 vezes por semana (segunda, quarta e sexta) e lê sempre os últimos 21 dias (apanha as OF que mudam depois).
# Uso
#   .\chapas_fiori.ps1                             últimos 21 dias (é o que a tarefa corre)
#   .\chapas_fiori.ps1 -De 2026-01-01 -Ate 2026-12-31   um período à escolha (ex.: carregar o ano)
#   .\chapas_fiori.ps1 -Ensaio                     lê do Fiori sem gravar no FLOW
#   .\chapas_fiori.ps1 -Agendar                    cria a tarefa do Windows «FLOW - chapas Fiori»
# Usa o utilizador do Fiori e a conta do FLOW guardados (cifrados) por kpi_fiori.ps1 -Conta e flow_login.ps1.
param([string]$De, [string]$Ate, [switch]$Ensaio, [switch]$Agendar)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'flow_login.ps1')
New-Item -ItemType Directory -Force $FlowDir | Out-Null
$LOG = Join-Path $FlowDir 'chapas_fiori.log'
$FioriConta = Join-Path $FlowDir 'fiori.xml'
function Log($m) { $l = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $m; Add-Content -LiteralPath $LOG -Value $l -Encoding UTF8; Write-Host $l }
if ($Agendar) {
  $acao = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSCommandPath`"" -WorkingDirectory $PSScriptRoot
  $gat = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday, Wednesday, Friday -At '13:00'
  $quem = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive
  $opc = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 1) -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName 'FLOW - chapas Fiori' -Action $acao -Trigger $gat -Principal $quem -Settings $opc -Force `
    -Description 'Lê do Fiori (Pré-impressão, CTP) o consumo de chapas por OF dos últimos 21 dias e grava-o nos Indicadores do FLOW. Segunda, quarta e sexta.' | Select-Object TaskName, State
  Write-Host "Tarefa marcada. Registo em $LOG"; return
}
try {
  if (-not (Test-Path -LiteralPath $FioriConta)) { throw 'Sem utilizador do Fiori guardado: corra kpi_fiori.ps1 -Conta.' }
  if (-not (Test-Path -LiteralPath $FlowConta)) { throw 'Sem conta do FLOW guardada: corra . .\flow_login.ps1; Set-FlowConta' }
  $sec = { param($s) $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR(($s | ConvertTo-SecureString)); try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) } }
  $f = Import-Clixml -LiteralPath $FioriConta; $c = Import-Clixml -LiteralPath $FlowConta
  $env:FIORI_USER = $f.user; $env:FIORI_PASS = & $sec $f.pass; $env:FLOW_EMAIL = $c.email; $env:FLOW_PASS = & $sec $c.pass
  $a = @((Join-Path $PSScriptRoot 'chapas_fiori.mjs'))
  if ($De) { $a += @('--de', $De) }; if ($Ate) { $a += @('--ate', $Ate) }; if ($Ensaio) { $a += '--ensaio' }
  $out = & node @a 2>&1 | Out-String
  $out.Trim().Split("`n") | ForEach-Object { Log $_.TrimEnd() }
  if ($LASTEXITCODE -ne 0) { throw 'chapas_fiori.mjs terminou com erro.' }
}
catch { Log ('ERRO ' + $_.Exception.Message); exit 1 }
finally { $env:FIORI_PASS = $null; $env:FLOW_PASS = $null }
