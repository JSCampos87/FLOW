# Segurança › Documentação externa: resumo MENSAL por email (tarefa do Windows; João, 16/12/2026).
#
# Faz o mesmo que o FLOW (js/modules/segext.js › enviarResumo): uma vez por mês, a partir do dia flow_config/segext.diaMes (1 por omissão),
#   um só email com os documentos em vigor (flow_seg_fdoc, "validado") já expirados ou a expirar nos próximos N dias (segext.janela, 60),
#   por fornecedor e data, para flow_config/segext.dest. O mês fica marcado em flow_seg_alert/mes_<aaaa-mm>: nunca repete.
#   A tarefa corre todos os dias; se o PC estiver desligado no dia 1, envia no primeiro dia em que estiver ligado.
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
  $janela = if ($null -ne $cfg.janela) { [int]$cfg.janela } else { 60 }
  $diaMes = if ($cfg.diaMes) { [int]$cfg.diaMes } else { 1 }
  $dest = @($cfg.dest | Where-Object { $_ })
  $hoje = (Get-Date).Date; $mes = $hoje.ToString('yyyy-MM'); $pt = [Globalization.CultureInfo]::GetCultureInfo('pt-PT')
  $nomeMes = $hoje.ToString('MMMM', $pt) + ' de ' + $hoje.Year
  if ($hoje.Day -lt $diaMes -and -not $Teste) { Log "Resumo de $mes só a partir do dia $diaMes."; return }
  if ((Um ('seg_alert/mes_' + $mes)) -and -not $Teste) { Log "Resumo de $mes já enviado."; return }
  if (-not $dest.Count) { Log 'Resumo mensal sem destinatários (FLOW › Documentação externa › Configuração).'; return }
  $mail = Um 'config/email'
  if (-not $mail -or -not $mail.scriptUrl -or -not $mail.token) { Log 'Envio de emails não configurado no FLOW (Configuração › Email).'; return }
  $forn = @{}; Todos 'seg_forn' | ForEach-Object { $forn[$_.id] = $_ }
  $L = @(foreach ($d in (Todos 'seg_fdoc')) {
    if ($d.estado -ne 'validado' -or $d.validadeFonte -eq 'sem' -or -not $d.validade) { continue }
    $dias = [int](([datetime]::ParseExact($d.validade, 'yyyy-MM-dd', $null)) - $hoje).TotalDays
    if ($dias -gt $janela) { continue }
    $fn = if ($forn[$d.forn]) { $forn[$d.forn].nome } elseif ($d.fornNome) { $d.fornNome } else { '?' }
    [pscustomobject]@{ d = $d; dias = $dias; fn = $fn; v = $d.validade }
  })
  $L = @($L | Sort-Object fn, v)
  $txtD = { param($x) if ($x.dias -lt 0) { "expirou há $(-$x.dias) dias" } elseif ($x.dias -eq 0) { 'expira hoje' } else { "faltam $($x.dias) dias" } }
  $nExp = @($L | Where-Object { $_.dias -lt 0 }).Count
  $link = 'https://pcv-ferramentas.web.app/#seg-externos'
  $td = 'padding:4px 10px;border-bottom:1px solid #ddd'
  $assunto = "[FLOW] Documentação externa · resumo de $nomeMes" + $(if ($L.Count) { " ($nExp expirado$(if ($nExp -ne 1) { 's' }), $($L.Count - $nExp) a expirar)" } else { ' (nada a expirar)' })
  $linhas = if ($L.Count) { ($L | ForEach-Object { '• ' + $_.fn + ' — ' + $_.d.tipoNome + $(if ($_.d.trabalhador) { ' (' + $_.d.trabalhador + ')' }) + ': validade ' + (Fd $_.v) + ' — ' + (& $txtD $_) }) -join "`n" } else { 'Nenhum documento expirado ou a expirar.' }
  $msg = "Documentação externa · resumo de $nomeMes`nDocumentos já expirados ou a expirar nos próximos $janela dias.`n`n$linhas`n`nAbrir no FLOW: $link"
  $tab = if ($L.Count) {
    '<table style="border-collapse:collapse;font:14px Arial"><tr><th style="' + $td + ';text-align:left">Fornecedor</th><th style="' + $td + ';text-align:left">Documento</th><th style="' + $td + ';text-align:left">Validade</th><th style="' + $td + ';text-align:left">Situação</th></tr>' +
    (($L | ForEach-Object {
      $cor = if ($_.dias -lt 0) { '#c62828' } else { '#b26a00' }
      '<tr><td style="' + $td + '"><a href="https://pcv-ferramentas.web.app/#segforn-' + $_.d.forn + '">' + (Esc $_.fn) + '</a></td><td style="' + $td + '">' + (Esc $_.d.tipoNome) + $(if ($_.d.trabalhador) { ' <i>(' + (Esc $_.d.trabalhador) + ')</i>' }) + '</td><td style="' + $td + '"><b>' + (Fd $_.v) + '</b></td><td style="' + $td + ';color:' + $cor + '">' + (& $txtD $_) + '</td></tr>'
    }) -join '') + '</table>'
  } else { '<p>Nenhum documento expirado ou a expirar.</p>' }
  $html = '<p><b>Documentação externa · resumo de ' + (Esc $nomeMes) + '</b><br>Documentos já expirados ou a expirar nos próximos ' + $janela + ' dias.</p>' + $tab + '<p><a href="' + $link + '">Abrir a documentação externa no FLOW</a></p>'
  if ($Teste) { Log "TESTE  enviaria a $($dest -join ', '): $assunto`n$msg"; return }
  $body = @{ token = $mail.token; to = $dest; cc = @(); subject = $assunto; message = $msg; html = $html; attachments = @() } | ConvertTo-Json -Depth 5 -Compress
  $r = Invoke-RestMethod -Method Post -Uri $mail.scriptUrl -ContentType 'text/plain; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body))
  if (-not $r.ok) { throw ('Apps Script: ' + $r.err) }
  Gravar 'seg_alert' ('mes_' + $mes) @{ tipo = 'mensal'; mes = $mes; n = [int]$L.Count; expirados = [int]$nExp; para = ($dest -join ', '); em = (Get-Date).ToUniversalTime().ToString('o'); por = 'tarefa' }
  Log "OK  resumo de $mes enviado a $($dest -join ', ') ($($L.Count) documento(s))."
} catch {
  Log ('ERRO  ' + $_.Exception.Message); exit 1
}
