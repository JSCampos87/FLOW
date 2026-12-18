# Logística › Planeamento de transportes: lê da SAP as ordens pendentes (ZSD_002) e as remessas com transporte (ZSD_REMESSAS)
# e envia-as para o FLOW (coleção flow_log_sap). Só leitura na SAP, numa sessão nova que fecha no fim (ler_logistica.vbs).
#
# Documentos no FLOW
#   flow_log_sap/pend_0, pend_1…  {json:{cols:[...], rows:[[...]]}, parte, lidoEm}   linhas da ZSD_002 (pendentes)
#   flow_log_sap/rem_0…           idem, ZSD_REMESSAS (data de saída WADAT, recebedor, nome, transporte): é o Mapa de entregas
#   flow_log_sap/mor_0…           idem, moradas da SAP (XD03) dos recebedores da mercadoria: cols code,nome,rua,cp,cidade,pais,clientes
#   flow_log_sap/_leitor       {visto, estado, pc, partesPend, partesRem, de, ate}
#   flow_log_sap/_pedido          {em}  o FLOW pede uma leitura já ("Ler agora"); este script lê-o de 10 em 10 minutos
#
# Uso
#   .\logistica_sap.ps1              lê se houver pedido («Ler a SAP agora») ou às 10h, 15h e 17h (-Horas); é o que a tarefa faz
#   .\logistica_sap.ps1 -Ja          lê já
#   .\logistica_sap.ps1 -Teste       lê da SAP e mostra o resumo, sem enviar
#   .\logistica_sap.ps1 -Moradas     lê de novo na XD03 as moradas de todos os clientes e dos seus recebedores da mercadoria (demora ~1 h)
#   .\logistica_sap.ps1 -EnviarMoradas  só envia para o FLOW as moradas já guardadas (sem abrir a SAP)
#   .\logistica_sap.ps1 -Agendar    cria a tarefa do Windows (de 10 em 10 minutos, das 6h às 21h, só com a sessão aberta)
param([switch]$Ja, [switch]$Moradas, [switch]$EnviarMoradas,[int]$NovosPorVez = 40,[switch]$Teste, [switch]$Agendar, [int]$Minutos = 60, [int[]]$Horas = @(10, 15, 17), [int]$DiasAtras = 60, [int]$DiasFrente = 45)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'flow_login.ps1')
New-Item -ItemType Directory -Force $FlowDir | Out-Null
$LOG = Join-Path $FlowDir 'logistica.log'
# uma só leitura SAP de cada vez neste PC: os leitores do FLOW (logística, pré-impressão, materiais) abrem cada um uma sessão nova
# e usam a última aberta; se correrem ao mesmo tempo, um apanha a sessão do outro (ex.: CO03 a dar «OF não encontrada»)
function ComSap([scriptblock]$Bloco) {
  $mx = New-Object System.Threading.Mutex($false, 'Global\FLOW_SAP'); $tem = $false
  try { $tem = $mx.WaitOne([TimeSpan]::FromMinutes(25)) } catch [System.Threading.AbandonedMutexException] { $tem = $true }
  if (-not $tem) { $mx.Dispose(); throw 'SAP ocupada por outro leitor do FLOW há mais de 25 min.' }
  try { & $Bloco } finally { $mx.ReleaseMutex(); $mx.Dispose() }
}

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

# ---------- pedido de transporte PTG na ME21N (pedido do FLOW em _pedme21) ----------
# O FLOW escreve flow_log_sap/_pedme21 {estado:'pedido', modo:'ensaio'|'gravar', d, linhas:'[{mat,txt,data}]'}; aqui corre o pedido_me21n.vbs
# e devolve {estado:'feito'|'erro', resultado:'{itens,verif,numero,erro}', feitoEm}.
# «ensaio» preenche e verifica sem gravar. «gravar» só grava se existir neste PC o ficheiro %LOCALAPPDATA%FLOWme21n_gravar.ok
# (autorização dada à mão no PC, nunca a partir do site); sem ele, faz ensaio.
function PedidoMe21 {
  try { $d = Invoke-RestMethod -Method Get -Uri ($script:URL + '_pedme21') -Headers $script:H } catch { return }
  $f = $d.fields; if (-not $f -or [string]$f.estado.stringValue -ne 'pedido') { return }
  $modo = [string]$f.modo.stringValue; $pode = Test-Path -LiteralPath (Join-Path $FlowDir 'me21n_gravar.ok')
  if ($modo -eq 'gravar' -and -not $pode) { $modo = 'ensaio' }
  if ($modo -ne 'gravar') { $modo = 'ensaio' }
  Patch '_pedme21' @{ estado = 'a correr'; modoReal = $modo; pc = $env:COMPUTERNAME }
  $res = @{ itens = @(); verif = $null; numero = ''; erro = ''; modo = $modo }
  try {
    if (-not (Get-Process saplogon -ErrorAction SilentlyContinue)) { throw 'SAP fechada neste PC.' }
    $lin = @([string]$f.linhas.stringValue | ConvertFrom-Json)
    if (-not $lin.Count) { throw 'Pedido sem linhas.' }
    $ent = Join-Path $FlowDir 'me21n_entrada.txt'; $sai = Join-Path $FlowDir 'me21n_saida.txt'
    [IO.File]::WriteAllLines($ent, [string[]]($lin | ForEach-Object { (([string]$_.mat) -replace '\D', '') + "`t" + (([string]$_.txt) -replace '[\t\r\n]', ' ') + "`t" + [string]$_.data }), [Text.Encoding]::Unicode)
    if (Test-Path -LiteralPath $sai) { Remove-Item -LiteralPath $sai -Force }
    $r = ComSap { & cscript.exe //nologo (Join-Path $PSScriptRoot 'pedido_me21n.vbs') $ent $sai $modo 2>&1 | Out-String }
    if (-not (Test-Path -LiteralPath $sai)) { throw ('ME21N: ' + $r.Trim()) }
    foreach ($l in [IO.File]::ReadAllLines($sai, [Text.Encoding]::Unicode)) { $c = $l.Split("`t")
      switch ($c[0]) { 'I' { $res.itens += @{ n = [int]$c[1]; mat = $c[2]; txt = $c[3]; preco = $c[4] } } 'V' { $res.verif = @{ tipo = $c[1]; msg = $c[2] } }
        'N' { $res.numero = $c[1] } 'E' { $res.erro = $c[1] } } }
  } catch { $res.erro = $_.Exception.Message }
  $est = if ($res.erro) { 'erro' } else { 'feito' }
  Patch '_pedme21' @{ estado = $est; resultado = ($res | ConvertTo-Json -Depth 5 -Compress); feitoEm = (Get-Date).ToUniversalTime().ToString('o') }
  Log ("ME21N {0}: {1} linhas · {2}{3}" -f $modo, $res.itens.Count, $est, $(if ($res.numero) { ' · pedido ' + $res.numero } elseif ($res.erro) { ' · ' + $res.erro } else { '' }))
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

# ---------- moradas (XD03): recebedores da mercadoria de cada cliente ----------
# Cache local %LOCALAPPDATA%\FLOW\moradas.txt (saída acumulada do ler_moradas.vbs): cada leitura normal só lê os clientes
# ainda não lidos (no máximo $NovosPorVez); -Moradas lê todos de novo.
function LerMoradas($kunnrs, [switch]$tudo, [switch]$soEnviar) {
  $cache = Join-Path $FlowDir 'moradas.txt'; $fc = Join-Path $FlowDir 'sap\clientes.txt'
  $todos = [ordered]@{}
  if (Test-Path -LiteralPath $fc) { foreach ($l in [IO.File]::ReadAllLines($fc)) { $k = ($l.Split("`t")[0]).Trim().TrimStart([char]0xFEFF).TrimStart('0'); if ($k -match '^\d+$') { $todos[$k] = 1 } } }
  foreach ($k in $kunnrs) { $k = ([string]$k).Trim().TrimStart('0'); if ($k -match '^\d+$') { $todos[$k] = 1 } }
  $lidos = @{}; $linhas = New-Object System.Collections.ArrayList
  if ((Test-Path -LiteralPath $cache) -and (-not $tudo -or $soEnviar)) {
    foreach ($l in [IO.File]::ReadAllLines($cache, [Text.Encoding]::Unicode)) { [void]$linhas.Add($l); $c = $l.Split("`t"); if ($c[0] -eq 'C' -or $c[0] -eq 'E') { $lidos[$c[1]] = 1 } } }
  $faltam = @($todos.Keys | Where-Object { -not $lidos.ContainsKey($_) })
  if (-not $tudo) { $faltam = @($faltam | Select-Object -First $NovosPorVez) }
  if ($soEnviar) { $faltam = @(); $tudo = $true }
  if ($faltam.Count) {
    $li = Join-Path $FlowDir 'moradas_lista.txt'; $so = Join-Path $FlowDir 'moradas_saida.txt'
    [IO.File]::WriteAllLines($li, [string[]]$faltam); if (Test-Path -LiteralPath $so) { Remove-Item -LiteralPath $so -Force }
    $r = ComSap { & cscript.exe //nologo (Join-Path $PSScriptRoot 'ler_moradas.vbs') $li $so 2>&1 | Out-String }
    if (-not (Test-Path -LiteralPath $so)) { Log ('Moradas: XD03 falhou: ' + $r.Trim()); return }
    foreach ($l in [IO.File]::ReadAllLines($so, [Text.Encoding]::Unicode)) { if ($l.Trim()) { [void]$linhas.Add($l) } }
    [IO.File]::WriteAllLines($cache, [string[]]$linhas, [Text.Encoding]::Unicode)
    Log ("Moradas: {0} clientes lidos na XD03." -f $faltam.Count)
  } elseif (-not $tudo) { return }
  # recebedor -> clientes que o têm como recebedor da mercadoria; uma linha por morada
  $cli = @{}; $mor = [ordered]@{}
  foreach ($l in $linhas) { $c = $l.Split("`t")
    if ($c[0] -eq 'P') { if (-not $cli.ContainsKey($c[2])) { $cli[$c[2]] = New-Object System.Collections.ArrayList }; if (-not $cli[$c[2]].Contains($c[1])) { [void]$cli[$c[2]].Add($c[1]) } }
    elseif ($c[0] -eq 'C' -and $c.Count -ge 7) { $mor[$c[1]] = $c } }
  $rows = New-Object System.Collections.ArrayList
  foreach ($k in $mor.Keys) { $c = $mor[$k]; $cl = if ($cli.ContainsKey($k)) { ($cli[$k] -join ',') } else { '' }
    [void]$rows.Add(@($k, $c[2], $c[3], $c[4], $c[5], $c[6], $cl)) }
  # a leitura na XD03 pode demorar mais que a validade do token (1 h): pedir um novo antes de enviar
  $script:H = $null; Ligar
  $n = Enviar 'mor' @{ cols = @('code', 'nome', 'rua', 'cp', 'cidade', 'pais', 'clientes'); rows = $rows } ((Get-Date).ToUniversalTime().ToString('o'))
  Patch '_leitor' @{ partesMor = [int]$n }
  Log ("Moradas: {0} moradas enviadas para o FLOW." -f $rows.Count)
}

try {
  if ($EnviarMoradas) { Ligar; LerMoradas @() -soEnviar; return }
  if ($Moradas) {
    Ligar; $kr = @(); $fo = Join-Path $FlowDir 'logistica_saida.txt'
    if (Test-Path -LiteralPath $fo) { $rx = Interpretar $fo; if ($rx['ZSD_REMESSAS']) { $ki = [array]::IndexOf($rx['ZSD_REMESSAS'].cols, 'KUNNR'); if ($ki -ge 0) { $kr = @($rx['ZSD_REMESSAS'].rows | ForEach-Object { $_[$ki] }) } } }
    LerMoradas $kr -tudo; return
  }
  $sapAberta = [bool](Get-Process saplogon -ErrorAction SilentlyContinue)
  if (-not $Teste) {
    Ligar
    PedidoMe21
    if (-not $Ja) {
      $visto = Campo '_leitor' 'lidoEm'; $pedido = Campo '_pedido' 'em'
      # leituras a horas certas (pedido do João, 18/12/2026: 10h, 15h e 17h; às 7h ainda não está no PC). Fora disso só com «Ler a SAP agora».
      # Se o PC estiver desligado à hora certa, lê na primeira volta da tarefa depois disso.
      $hora = @($Horas | Where-Object { (Get-Date).Hour -ge $_ } | Sort-Object | Select-Object -Last 1)
      $marco = if ($hora.Count) { (Get-Date).Date.AddHours($hora[0]) } else { $null }
      $velho = [bool]$marco -and (-not $visto -or ([datetime]$visto).ToLocalTime() -lt $marco)
      $pedeJa = $pedido -and (-not $visto -or [datetime]$pedido -gt [datetime]$visto)
      if (-not ($velho -or $pedeJa)) { return }
    }
    if (-not $sapAberta) { Patch '_leitor' @{ visto = (Get-Date).ToUniversalTime().ToString('o'); estado = 'SAP fechada'; pc = $env:COMPUTERNAME }; Log 'SAP fechada: sem leitura.'; return }
  }
  $de = (Get-Date).AddDays(-$DiasAtras).ToString('dd.MM.yyyy'); $ate = (Get-Date).AddDays($DiasFrente).ToString('dd.MM.yyyy')
  $deR = (Get-Date).ToString('dd.MM.yyyy'); $ateR = (Get-Date).AddDays(7).ToString('dd.MM.yyyy')  # ZSD_REMESSAS lida dia a dia (WADAT), com remessas completas
  $out = Join-Path $FlowDir 'logistica_saida.txt'
  if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out -Force }
  $r = ComSap { & cscript.exe //nologo (Join-Path $PSScriptRoot 'ler_logistica.vbs') $out $de $ate $deR $ateR 2>&1 | Out-String }
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $out)) { throw ('SAP: ' + $r.Trim()) }
  $res = Interpretar $out
  $np = $res['ZSD_002'].rows.Count; $nr = if ($res['ZSD_REMESSAS']) { $res['ZSD_REMESSAS'].rows.Count } else { 0 }
  if ($Teste) { Log ("TESTE  ZSD_002: {0} linhas · ZSD_REMESSAS: {1} linhas (não enviado)" -f $np, $nr); return }
  $agora = (Get-Date).ToUniversalTime().ToString('o')
  $pp = Enviar 'pend' $res['ZSD_002'] $agora
  # ZSD_REMESSAS vazia (leitura falhou a meio, ecrã diferente…): mantém a do FLOW em vez de a apagar
  $lt = @{ visto = $agora; lidoEm = $agora; estado = 'em dia'; pc = $env:COMPUTERNAME; partesPend = [int]$pp; de = $de; ate = $ate }
  if ($nr -gt 0) { $lt.partesRem = [int](Enviar 'rem' $res['ZSD_REMESSAS'] $agora) } else { Log ('AVISO  ZSD_REMESSAS sem linhas: mantém-se a leitura anterior. ' + $r.Trim()) }
  Patch '_leitor' $lt
  Log ("OK  ZSD_002: {0} linhas · ZSD_REMESSAS: {1} linhas enviadas para o FLOW." -f $np, $nr)
  # moradas dos clientes novos (recebedores da mercadoria), aos poucos para não prender a SAP
  try { $kr = @(); if ($res['ZSD_REMESSAS']) { $ki = [array]::IndexOf($res['ZSD_REMESSAS'].cols, 'KUNNR'); if ($ki -ge 0) { $kr = @($res['ZSD_REMESSAS'].rows | ForEach-Object { $_[$ki] }) } }
    LerMoradas $kr } catch { Log ('Moradas: ' + $_.Exception.Message) }
} catch {
  Log ('ERRO  ' + $_.Exception.Message)
  try { if ($script:H -and -not $Teste) { Patch '_leitor' @{ visto = (Get-Date).ToUniversalTime().ToString('o'); estado = 'erro: ' + $_.Exception.Message; pc = $env:COMPUTERNAME } } } catch {}
  exit 1
}
