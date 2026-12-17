# Logística › Planeamento de transportes: lê da SAP as ordens pendentes (ZSD_002) e as remessas com transporte (ZSD_REMESSAS)
# e envia-as para o FLOW (coleção flow_log_sap). Só leitura na SAP, numa sessão nova que fecha no fim (ler_logistica.vbs).
#
# Documentos no FLOW
#   flow_log_sap/pend_0, pend_1…  {json:{cols:[...], rows:[[...]]}, parte, lidoEm}   linhas da ZSD_002 (pendentes)
#   flow_log_sap/rem_0…           idem, ZSD_REMESSAS (cliente, nome, transporte)
#   flow_log_sap/_leitor          {visto, estado, pc, partesPend, partesRem, de, ate}
#   flow_log_sap/_pedido          {em}  o FLOW pede uma leitura já ("Ler agora"); este script lê-o de 10 em 10 minutos
#
# Uso
#   .\logistica_sap.ps1              lê se houver pedido ou se a última leitura tem mais de 60 minutos (é o que a tarefa faz)
#   .\logistica_sap.ps1 -Ja          lê já
#   .\logistica_sap.ps1 -Teste       lê da SAP e mostra o resumo, sem enviar
#   .\logistica_sap.ps1 -Agendar     cria a tarefa do Windows (de 10 em 10 minutos, das 6h às 21h, só com a sessão aberta)
param([switch]$Ja, [switch]$Teste, [switch]$Agendar, [int]$Minutos = 60, [int]$DiasAtras = 60, [int]$DiasFrente = 45)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'flow_login.ps1')
New-Item -ItemType Directory -Force $FlowDir | Out-Null
$LOG = Join-Path $FlowDir 'logistica.log'
function Log($m) { $l = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $m; Add-Content -LiteralPath $LOG -Value $l -Encoding UTF8; Write-Host $l }

if ($Agendar) {
  if (-not (Test-Path -LiteralPath $FlowConta)) { Set-FlowConta }
  $acao = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSCommandPath`"" -WorkingDirectory $PSScriptRoot
  $diario = New-ScheduledTaskTrigger -Daily -At '06:00'
  $diario.Repetition = (New-ScheduledTaskTrigger -Once -At '06:00' -RepetitionInterval (New-TimeSpan -Minutes 10) -RepetitionDuration (New-TimeSpan -Hours 15)).Repetition
  $quem = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive
  $opcoes = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName 'FLOW - logistica SAP' -Action $acao -Trigger $diario -Principal $quem -Settings $opcoes -Force `
    -Description 'Das 6h às 21h: lê da SAP (ZSD_002 e ZSD_REMESSAS, só visualização) as ordens pendentes e os transportes para o Planeamento de transportes do FLOW.' | Select-Object TaskName, State
  Write-Host "Tarefa marcada. Registo em $LOG"
  return
}

# ---------- Firestore (REST) ----------
$script:H = $null; $script:URL = $null
function Ligar {
  if ($script:H) { return }
  $c = Get-FlowCfg; $tok = Get-FlowToken $c
  if (-not $tok) { throw 'Sem conta do FLOW guardada: corra logistica_sap.ps1 -Agendar.' }
  $script:H = @{ Authorization = "Bearer $tok" }
  $script:URL = "https://firestore.googleapis.com/v1/projects/$($c.PROJ)/databases/(default)/documents/$($c.PRE)log_sap/"
}
function Patch([string]$id, [hashtable]$campos) {
  $f = @{}; $mask = @()
  foreach ($k in $campos.Keys) { $mask += 'updateMask.fieldPaths=' + $k; $v = $campos[$k]
    if ($v -is [int]) { $f[$k] = @{ integerValue = [string]$v } } else { $f[$k] = @{ stringValue = [string]$v } } }
  $body = @{ fields = $f } | ConvertTo-Json -Depth 6 -Compress
  Invoke-RestMethod -Method Patch -Uri ($script:URL + $id + '?' + ($mask -join '&')) -Headers $script:H -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body)) | Out-Null
}
function Campo([string]$id, [string]$k) {
  try { $d = Invoke-RestMethod -Method Get -Uri ($script:URL + $id) -Headers $script:H } catch {
    if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 404) { return $null }; throw }
  $v = $d.fields.$k; if ($v) { return [string]$v.stringValue } else { return $null }
}

# ---------- JSON ----------
function Q([string]$t) { '"' + $t.Replace('\', '\\').Replace('"', '\"').Replace("`r", ' ').Replace("`n", ' ') + '"' }

# saída do ler_logistica.vbs -> @{ ZSD_002 = @{ cols=@(...); rows=@(@(...)) }; ZSD_REMESSAS = ... }
function Interpretar([string]$ficheiro) {
  $res = @{}; $t = $null
  foreach ($l in [IO.File]::ReadAllLines($ficheiro, [Text.Encoding]::Unicode)) {
    $c = $l.Split("`t")
    switch ($c[0]) {
      'T' { $t = $c[1]; $res[$t] = @{ cols = @(); rows = New-Object System.Collections.ArrayList } }
      'H' { $res[$t].cols = @($c[1..($c.Count - 1)] | ForEach-Object { ($_ -split '=', 2)[0] }) }
      'L' { [void]$res[$t].rows.Add(@($c[1..($c.Count - 1)] | ForEach-Object { $_.Trim() })) }
    }
  }
  $res
}
# grava a lista em partes de até 1200 linhas (cada documento do Firestore tem de ficar abaixo de 1 MB)
function Enviar([string]$pref, $lista, [string]$agora) {
  $n = $lista.rows.Count; $partes = [math]::Max(1, [math]::Ceiling($n / 1200))
  $cols = '[' + (($lista.cols | ForEach-Object { Q $_ }) -join ',') + ']'
  for ($p = 0; $p -lt $partes; $p++) {
    $ini = $p * 1200; $fim = [math]::Min($n, $ini + 1200) - 1
    $rows = if ($n) { @($lista.rows[$ini..$fim] | ForEach-Object { '[' + (($_ | ForEach-Object { Q $_ }) -join ',') + ']' }) -join ',' } else { '' }
    Patch ($pref + '_' + $p) @{ json = '{"cols":' + $cols + ',"rows":[' + $rows + ']}'; parte = $p; lidoEm = $agora }
  }
  $partes
}

try {
  $sapAberta = [bool](Get-Process saplogon -ErrorAction SilentlyContinue)
  if (-not $Teste) {
    Ligar
    if (-not $Ja) {
      $visto = Campo '_leitor' 'lidoEm'; $pedido = Campo '_pedido' 'em'
      $velho = -not $visto -or ((Get-Date) - [datetime]$visto).TotalMinutes -ge $Minutos
      $pedeJa = $pedido -and (-not $visto -or [datetime]$pedido -gt [datetime]$visto)
      if (-not ($velho -or $pedeJa)) { return }
    }
    if (-not $sapAberta) { Patch '_leitor' @{ visto = (Get-Date).ToUniversalTime().ToString('o'); estado = 'SAP fechada'; pc = $env:COMPUTERNAME }; Log 'SAP fechada: sem leitura.'; return }
  }
  $de = (Get-Date).AddDays(-$DiasAtras).ToString('dd.MM.yyyy'); $ate = (Get-Date).AddDays($DiasFrente).ToString('dd.MM.yyyy')
  $deR = (Get-Date).AddDays(-2).ToString('dd.MM.yyyy'); $ateR = (Get-Date).AddDays(14).ToString('dd.MM.yyyy')
  $out = Join-Path $FlowDir 'logistica_saida.txt'
  if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out -Force }
  $r = & cscript.exe //nologo (Join-Path $PSScriptRoot 'ler_logistica.vbs') $out $de $ate $deR $ateR 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $out)) { throw ('SAP: ' + $r.Trim()) }
  $res = Interpretar $out
  $np = $res['ZSD_002'].rows.Count; $nr = if ($res['ZSD_REMESSAS']) { $res['ZSD_REMESSAS'].rows.Count } else { 0 }
  if ($Teste) { Log ("TESTE  ZSD_002: {0} linhas · ZSD_REMESSAS: {1} linhas (não enviado)" -f $np, $nr); return }
  $agora = (Get-Date).ToUniversalTime().ToString('o')
  $pp = Enviar 'pend' $res['ZSD_002'] $agora
  $pr = if ($res['ZSD_REMESSAS']) { Enviar 'rem' $res['ZSD_REMESSAS'] $agora } else { 0 }
  Patch '_leitor' @{ visto = $agora; lidoEm = $agora; estado = 'em dia'; pc = $env:COMPUTERNAME; partesPend = [int]$pp; partesRem = [int]$pr; de = $de; ate = $ate }
  Log ("OK  ZSD_002: {0} linhas · ZSD_REMESSAS: {1} linhas enviadas para o FLOW." -f $np, $nr)
} catch {
  Log ('ERRO  ' + $_.Exception.Message)
  try { if ($script:H -and -not $Teste) { Patch '_leitor' @{ visto = (Get-Date).ToUniversalTime().ToString('o'); estado = 'erro: ' + $_.Exception.Message; pc = $env:COMPUTERNAME } } } catch {}
  exit 1
}
