# Segurança › Documentação externa: alertas de validade por email (tarefa do Windows, uma vez por dia).
#
# Faz o mesmo que o FLOW faz ao abrir a lista (js/modules/segext.js › verificarAlertas):
#   para cada documento em vigor (flow_seg_fdoc, estado "validado") com validade, quando faltam <= N dias (N = cada antecedência de
#   flow_config/segext.aviso; por omissão 30, 15 e 0) e ainda não há registo em flow_seg_alert para <documento>_<validade>_<N>,
#   envia um email por fornecedor (lista flow_config/segext.dest) pelo Apps Script do FLOW e grava o registo (sem duplicados).
#
# Uso
#   .\seg_alertas.ps1              verifica e envia (é o que a tarefa faz)
#   .\seg_alertas.ps1 -Teste       mostra o que enviaria, sem enviar nem gravar
#   .\seg_alertas.ps1 -Agendar     cria a tarefa "FLOW - alertas documentos externos" (todos os dias às 09:45, com a sessão aberta)
# A conta do FLOW é a guardada (cifrada) por agendar_sap.ps1 / flow_login.ps1.
param([switch]$Teste, [switch]$Agendar, [string]$Hora = '09:45')

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'flow_login.ps1')
New-Item -ItemType Directory -Force $FlowDir | Out-Null
$LOG = Join-Path $FlowDir 'seg_alertas.log'
function Log($m) { $l = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $m; Add-Content -LiteralPath $LOG -Value $l -Encoding UTF8; Write-Host $l }

if ($Agendar) {
  if (-not (Test-Path -LiteralPath $FlowConta)) { Set-FlowConta }
  $acao = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSCommandPath`"" -WorkingDirectory $PSScriptRoot
  $quando = New-ScheduledTaskTrigger -Daily -At $Hora
  $quem = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive
  $opcoes = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 15) -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName 'FLOW - alertas documentos externos' -Action $acao -Trigger $quando -Principal $quem -Settings $opcoes -Force `
    -Description 'Todos os dias: avisa por email os documentos de empresas externas a expirar (Segurança › Documentação externa do FLOW).' | Select-Object TaskName, State
  Write-Host "Tarefa marcada para as $Hora. Registo em $LOG"
  return
}

# ---------- Firestore (REST) ----------
$C = Get-FlowCfg; $tok = Get-FlowToken $C
if (-not $tok) { throw 'Sem conta do FLOW guardada: corra agendar_sap.ps1.' }
$H = @{ Authorization = "Bearer $tok" }
$BASE = "https://firestore.googleapis.com/v1/projects/$($C.PROJ)/databases/(default)/documents/$($C.PRE)"
function Val($v) {
  if ($null -eq $v) { return $null }
  if ($v.PSObject.Properties['stringValue']) { return [string]$v.stringValue }
  if ($v.PSObject.Properties['integerValue']) { return [long]$v.integerValue }
  if ($v.PSObject.Properties['doubleValue']) { return [double]$v.doubleValue }
  if ($v.PSObject.Properties['booleanValue']) { return [bool]$v.booleanValue }
  if ($v.PSObject.Properties['nullValue']) { return $null }
  if ($v.PSObject.Properties['arrayValue']) { return @($v.arrayValue.values | ForEach-Object { Val $_ }) }
  if ($v.PSObject.Properties['mapValue']) { $o = @{}; if ($v.mapValue.fields) { $v.mapValue.fields.PSObject.Properties | ForEach-Object { $o[$_.Name] = Val $_.Value } }; return $o }
  return $null
}
function Doc($d) { $o = @{ id = $d.name.Split('/')[-1] }; if ($d.fields) { $d.fields.PSObject.Properties | ForEach-Object { $o[$_.Name] = Val $_.Value } }; $o }
function Todos([string]$col) {
  $out = @(); $tk = $null
  do { $u = $BASE + $col + '?pageSize=300' + $(if ($tk) { '&pageToken=' + $tk } else { '' })
    try { $r = Invoke-RestMethod -Uri $u -Headers $H } catch { if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 404) { return @() }; throw }
    if ($r.documents) { $out += @($r.documents | ForEach-Object { Doc $_ }) }; $tk = $r.nextPageToken } while ($tk)
  $out
}
function Um([string]$caminho) { try { Doc (Invoke-RestMethod -Uri ($BASE + $caminho) -Headers $H) } catch { $null } }
function FsV($x) {
  if ($null -eq $x) { return @{ nullValue = $null } }
  if ($x -is [bool]) { return @{ booleanValue = $x } }
  if ($x -is [int] -or $x -is [long]) { return @{ integerValue = [string]$x } }
  return @{ stringValue = [string]$x }
}
function Gravar([string]$col, [string]$id, [hashtable]$campos) {
  $f = @{}; foreach ($k in $campos.Keys) { $f[$k] = FsV $campos[$k] }
  $body = @{ fields = $f } | ConvertTo-Json -Depth 6 -Compress
  Invoke-RestMethod -Method Patch -Uri ($BASE + $col + '/' + $id) -Headers $H -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body)) | Out-Null
}
function IdKey([string]$s) { $k = ($s.Trim() -replace '[\/\s.#$\[\]]+', '_'); if ($k.Length -gt 120) { $k = $k.Substring(0, 120) }; if (-not $k) { 'x' } else { $k } }
function Esc([string]$s) { [System.Net.WebUtility]::HtmlEncode($s) }
function Fd([string]$d) { if ($d -match '^(\d{4})-(\d{2})-(\d{2})') { "$($Matches[3])/$($Matches[2])/$($Matches[1])" } else { $d } }

try {
  $cfg = Um 'config/segext'; if (-not $cfg) { $cfg = @{} }
  $aviso = @(if ($cfg.aviso) { $cfg.aviso | ForEach-Object { [int]$_ } } else { 30, 15, 0 }) | Sort-Object
  $dest = @($cfg.dest | Where-Object { $_ })
  $mail = Um 'config/email'
  $forn = @{}; Todos 'seg_forn' | ForEach-Object { $forn[$_.id] = $_ }
  $feitos = @{}; Todos 'seg_alert' | ForEach-Object { $feitos[$_.id] = 1 }
  $hoje = (Get-Date).Date
  $pend = @()
  foreach ($d in (Todos 'seg_fdoc')) {
    if ($d.estado -ne 'validado' -or $d.validadeFonte -eq 'sem' -or -not $d.validade) { continue }
    $dias = [int](([datetime]::ParseExact($d.validade, 'yyyy-MM-dd', $null)) - $hoje).TotalDays
    $novos = @($aviso | Where-Object { $dias -le $_ } | Where-Object { -not $feitos.ContainsKey((IdKey ($d.id + '_' + $d.validade + '_' + $_))) })
    if ($novos.Count) { $pend += [pscustomobject]@{ d = $d; dias = $dias; ants = $novos } }
  }
  if (-not $pend.Count) { Log 'Sem alertas por enviar.'; return }
  if (-not $dest.Count) { Log ("{0} alertas por enviar, mas sem destinatários (FLOW › Documentação externa › Configuração)." -f $pend.Count); return }
  if (-not $mail -or -not $mail.scriptUrl -or -not $mail.token) { Log 'Envio de emails não configurado no FLOW (Configuração › Email).'; return }
  $n = 0
  foreach ($g in ($pend | Group-Object { $_.d.forn })) {
    $f = $forn[$g.Name]; $nome = if ($f) { $f.nome } else { $g.Group[0].d.fornNome }
    $link = 'https://pcv-ferramentas.web.app/#segforn-' + $g.Name
    $txtD = { param($x) if ($x.dias -lt 0) { "expirou há $(-$x.dias) dias" } elseif ($x.dias -eq 0) { 'expira hoje' } else { "faltam $($x.dias) dias" } }
    $linhas = $g.Group | ForEach-Object { '• ' + $_.d.tipoNome + $(if ($_.d.trabalhador) { ' (' + $_.d.trabalhador + ')' }) + ': validade ' + (Fd $_.d.validade) + ' — ' + (& $txtD $_) }
    $msg = "Documentação externa · $nome`n`n" + ($linhas -join "`n") + "`n`nFicha do fornecedor: $link`n`nEste aviso é enviado uma vez por documento e antecedência."
    $html = '<p><b>Documentação externa · ' + (Esc $nome) + '</b></p><table style="border-collapse:collapse;font:14px Arial">' +
      (($g.Group | ForEach-Object { '<tr><td style="padding:4px 10px;border-bottom:1px solid #ddd">' + (Esc $_.d.tipoNome) + $(if ($_.d.trabalhador) { ' <i>(' + (Esc $_.d.trabalhador) + ')</i>' }) + '</td><td style="padding:4px 10px;border-bottom:1px solid #ddd"><b>' + (Fd $_.d.validade) + '</b></td><td style="padding:4px 10px;border-bottom:1px solid #ddd">' + (& $txtD $_) + '</td></tr>' }) -join '') +
      '</table><p><a href="' + $link + '">Abrir a ficha do fornecedor no FLOW</a></p>'
    $exp = @($g.Group | Where-Object { $_.dias -lt 0 }).Count
    $assunto = '[FLOW] Documentação externa ' + $(if ($exp) { 'expirada' } else { 'a expirar' }) + ' · ' + $nome
    if ($Teste) { Log "TESTE  enviaria a $($dest -join ', '): $assunto`n$msg"; continue }
    $body = @{ token = $mail.token; to = $dest; cc = @(); subject = $assunto; message = $msg; html = $html; attachments = @() } | ConvertTo-Json -Depth 5 -Compress
    $r = Invoke-RestMethod -Method Post -Uri $mail.scriptUrl -ContentType 'text/plain; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body))
    if (-not $r.ok) { throw ('Apps Script: ' + $r.err) }
    $agora = (Get-Date).ToUniversalTime().ToString('o')
    foreach ($x in $g.Group) { foreach ($a in $x.ants) {
      Gravar 'seg_alert' (IdKey ($x.d.id + '_' + $x.d.validade + '_' + $a)) @{ doc = $x.d.id; forn = $g.Name; tipo = $x.d.tipo; validade = $x.d.validade; ant = [int]$a; dias = [int]$x.dias; para = ($dest -join ', '); em = $agora; por = 'tarefa' } } }
    $n++; Log "Enviado: $assunto ($($g.Group.Count) documento(s))"
  }
  Log ("OK  {0} email(s) de alerta." -f $n)
} catch {
  Log ('ERRO  ' + $_.Exception.Message); exit 1
}
