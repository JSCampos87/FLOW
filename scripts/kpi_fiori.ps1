# Indicadores: todas as semanas, exporta do Fiori (Reporting Operacional, ZKPI-opreport) os eventos de produção
# da semana anterior (segunda a domingo) e importa-os no FLOW (Indicadores › Importar SAP e validar). Faz o kpi_fiori.mjs.
#
# Corre à segunda-feira; se o PC estiver desligado ou a segunda não for dia útil, corre no primeiro dia útil seguinte
# (a tarefa volta de hora a hora das 9h às 18h, de segunda a sexta, e só trabalha se a semana ainda não estiver feita).
# O Excel fica em KPIs\Indicadores crus semanais\SAP_export_KPIs_Produção_Wss AAAA.xlsx (pasta fora do Git).
#
# Uso
#   .\kpi_fiori.ps1                  faz a semana anterior, se ainda não estiver feita (é o que a tarefa corre)
#   .\kpi_fiori.ps1 -Semana 2026-W51 faz essa semana já (mesmo que já esteja feita)
#   .\kpi_fiori.ps1 -Ensaio          exporta e mostra o que a importação faria, sem gravar no FLOW
#   .\kpi_fiori.ps1 -Conta           guarda (cifrado só para este utilizador do Windows) o utilizador e a palavra-passe do Fiori
#   .\kpi_fiori.ps1 -Agendar         cria a tarefa do Windows «FLOW - indicadores Fiori»
param([string]$Semana, [switch]$Ensaio, [switch]$Conta, [switch]$Agendar, [switch]$SoImportar)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'flow_login.ps1')
New-Item -ItemType Directory -Force $FlowDir | Out-Null
$LOG = Join-Path $FlowDir 'kpi_fiori.log'
$FioriConta = Join-Path $FlowDir 'fiori.xml'
$FEITO = Join-Path $FlowDir 'kpi_fiori_feitas.txt'
$PASTA = Join-Path (Split-Path $PSScriptRoot -Parent) 'KPIs\Indicadores crus semanais'
function Log($m) { $l = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $m; Add-Content -LiteralPath $LOG -Value $l -Encoding UTF8; Write-Host $l }

if ($Conta) {
  $u = Read-Host 'Utilizador SAP do Fiori'; $p = Read-Host 'Palavra-passe do Fiori' -AsSecureString
  [pscustomobject]@{ user = $u.Trim(); pass = ($p | ConvertFrom-SecureString) } | Export-Clixml -LiteralPath $FioriConta
  Write-Host "Guardado (cifrado) em $FioriConta"; return
}
if ($Agendar) {
  $acao = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSCommandPath`"" -WorkingDirectory $PSScriptRoot
  $gat = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday, Tuesday, Wednesday, Thursday, Friday -At '09:00'
  $gat.Repetition = (New-ScheduledTaskTrigger -Once -At '09:00' -RepetitionInterval (New-TimeSpan -Hours 1) -RepetitionDuration (New-TimeSpan -Hours 9)).Repetition
  $quem = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive
  $opc = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 2) -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName 'FLOW - indicadores Fiori' -Action $acao -Trigger $gat -Principal $quem -Settings $opc -Force `
    -Description 'Exporta do Fiori (ZKPI-opreport) os eventos de produção da semana anterior e importa-os nos Indicadores do FLOW. Uma vez por semana, no primeiro dia útil em que o PC estiver ligado.' | Select-Object TaskName, State
  Write-Host "Tarefa marcada. Registo em $LOG"; return
}

# semana ISO: segunda e domingo
function SegundaDe([string]$wk) { $a = [int]$wk.Substring(0, 4); $s = [int]$wk.Substring(6); $j4 = Get-Date -Year $a -Month 1 -Day 4
  $seg1 = $j4.Date.AddDays(-(([int]$j4.DayOfWeek + 6) % 7)); $seg1.AddDays(7 * ($s - 1)) }
if ($Semana) { $wk = $Semana.ToUpper() } else {
  $d = (Get-Date).Date.AddDays(-7); $qui = $d.AddDays(3 - (([int]$d.DayOfWeek + 6) % 7))   # a quinta-feira define o ano e a semana ISO
  $wk = '{0}-W{1:00}' -f $qui.Year, ([math]::Floor(($qui.DayOfYear - 1) / 7) + 1) }
if ($wk -notmatch '^\d{4}-W\d{2}$') { throw "Semana inválida: $wk (ex.: 2026-W51)" }
$feitas = if (Test-Path -LiteralPath $FEITO) { @(Get-Content -LiteralPath $FEITO) } else { @() }
if (-not $Semana -and -not $Ensaio -and $feitas -contains $wk) { return }

$seg = SegundaDe $wk; $dom = $seg.AddDays(6)
$saida = Join-Path $PASTA ('SAP_export_KPIs_Produção_W{0} {1}.xlsx' -f $wk.Substring(6), $wk.Substring(0, 4))
try {
  if (-not (Test-Path -LiteralPath $FioriConta)) { throw 'Sem utilizador do Fiori guardado: corra kpi_fiori.ps1 -Conta.' }
  if (-not (Test-Path -LiteralPath $FlowConta)) { throw 'Sem conta do FLOW guardada: corra logistica_sap.ps1 -Agendar.' }
  $sec = { param($s) $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR(($s | ConvertTo-SecureString)); try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) } }
  $f = Import-Clixml -LiteralPath $FioriConta; $c = Import-Clixml -LiteralPath $FlowConta
  $env:FIORI_USER = $f.user; $env:FIORI_PASS = & $sec $f.pass; $env:FLOW_EMAIL = $c.email; $env:FLOW_PASS = & $sec $c.pass
  Log ("{0}: {1:dd.MM.yyyy} a {2:dd.MM.yyyy}{3}" -f $wk, $seg, $dom, $(if ($Ensaio) { ' (ensaio, sem gravar no FLOW)' } else { '' }))
  $a = @((Join-Path $PSScriptRoot 'kpi_fiori.mjs'), '--de', $seg.ToString('yyyy-MM-dd'), '--ate', $dom.ToString('yyyy-MM-dd'), '--saida', $saida)
  if ($Ensaio) { $a += '--ensaio' }; if ($SoImportar) { $a += '--so-importar' }
  $out = & node @a 2>&1 | Out-String
  $out.Trim().Split("`n") | ForEach-Object { if ($_.Trim()) { Log ('  ' + $_.Trim()) } }
  if ($LASTEXITCODE -ne 0) { throw 'kpi_fiori.mjs falhou.' }
  if (-not $Ensaio -and $feitas -notcontains $wk) { Add-Content -LiteralPath $FEITO -Value $wk -Encoding UTF8 }
  Log "OK $wk"
} catch { Log ('ERRO  ' + $_.Exception.Message); exit 1 }
finally { $env:FIORI_PASS = $null; $env:FLOW_PASS = $null }
