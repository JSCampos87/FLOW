# Oficina Técnica › Preparação do plano (prepress): lê da SAP as OF que o FLOW pediu e envia os dados para o FLOW.
#
# Como funciona
#   1. No FLOW (#prepress) importa-se o plano de produção: as OF ficam na fila  flow_prep/_fila  {ofs:[...]}.
#   2. Este script (tarefa do Windows, de 10 em 10 minutos, com a SAP aberta) lê a fila, abre cada OF na CO03
#      (ler_ofs.vbs: só visualização, numa sessão nova que fecha no fim) e grava  flow_prep/of_<OF>  {of, sapJson, lidoEm}.
#      Só mexe nesses campos: o visto "já preparado" e as notas da oficina ficam como estão.
#   3. Tira da fila as OF lidas e grava  flow_prep/_leitor  {visto, estado} para o FLOW mostrar quando correu.
#
# Uso
#   .\prepress_sap.ps1                  lê a fila uma vez (é o que a tarefa faz)
#   .\prepress_sap.ps1 -OFs 1216066,1217056 -Teste     lê estas OF e mostra o resultado, sem enviar
#   .\prepress_sap.ps1 -Agendar         cria a tarefa do Windows (de 10 em 10 minutos, só com a sessão aberta)
# A conta do FLOW é a guardada (cifrada) por agendar_sap.ps1 / flow_login.ps1.
param([string[]]$OFs, [switch]$Teste, [switch]$Agendar, [int]$Lote = 10)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'flow_login.ps1')
New-Item -ItemType Directory -Force $FlowDir | Out-Null
$LOG = Join-Path $FlowDir 'prepress.log'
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
  $quando = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddHours(6) -RepetitionInterval (New-TimeSpan -Minutes 10)
  $quem = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive
  $opcoes = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 50) -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName 'FLOW - prepress SAP' -Action $acao -Trigger $quando -Principal $quem -Settings $opcoes -Force `
    -Description 'De 10 em 10 minutos: lê da SAP (CO03) as OF do plano importado na Preparação do plano do FLOW.' | Select-Object TaskName, State
  Write-Host "Tarefa marcada. Registo em $LOG"
  return
}

# ---------- Firestore (REST) ----------
$script:C = $null; $script:H = $null; $script:URL = $null
function Ligar {
  if ($script:H) { return }
  $script:C = Get-FlowCfg; $tok = Get-FlowToken $script:C
  if (-not $tok) { throw 'Sem conta do FLOW guardada: corra agendar_sap.ps1 ou prepress_sap.ps1 -Agendar.' }
  $script:H = @{ Authorization = "Bearer $tok" }
  $script:URL = "https://firestore.googleapis.com/v1/projects/$($script:C.PROJ)/databases/(default)/documents/$($script:C.PRE)prep/"
}
function Patch([string]$id, [hashtable]$campos) {
  $f = @{}; $mask = @()
  foreach ($k in $campos.Keys) {
    $v = $campos[$k]; $mask += 'updateMask.fieldPaths=' + $k
    if ($v -is [array]) { $f[$k] = @{ arrayValue = @{ values = @($v | ForEach-Object { @{ stringValue = [string]$_ } }) } } }
    else { $f[$k] = @{ stringValue = [string]$v } }
  }
  $body = @{ fields = $f } | ConvertTo-Json -Depth 8 -Compress
  Invoke-RestMethod -Method Patch -Uri ($script:URL + $id + '?' + ($mask -join '&')) -Headers $script:H -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body)) | Out-Null
}
function Fila {
  # 404 = ainda não há fila; outro erro (ex.: 429 quota de leituras esgotada) tem de aparecer, não passar por "sem pedidos"
  try { $d = Invoke-RestMethod -Method Get -Uri ($script:URL + '_fila') -Headers $script:H }
  catch {
    if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 404) { return @() }
    $m = $_.Exception.Message; if ($_.ErrorDetails.Message -match '"message":\s*"([^"]+)"') { $m = $Matches[1] }
    throw ('Não consegui ler a fila do FLOW: ' + $m)
  }
  $v = $d.fields.ofs.arrayValue.values
  if (-not $v) { return @() }
  @($v | ForEach-Object { [string]$_.stringValue } | Where-Object { $_ -match '^\d{6,8}$' } | Select-Object -Unique)
}

# ---------- JSON ----------
function Q([string]$t) { '"' + $t.Replace('\', '\\').Replace('"', '\"').Replace("`r", ' ').Replace("`n", ' ').Replace("`t", ' ') + '"' }
function Obj([System.Collections.IDictionary]$d) { '{' + (($d.Keys | ForEach-Object { (Q $_) + ':' + $d[$_] }) -join ',') + '}' }

# saída do ler_ofs.vbs -> { "<OF>": "<json>" }
function Interpretar([string]$ficheiro) {
  $res = [ordered]@{}; $of = $null; $h = $null; $ex = $null; $ops = $null; $comp = $null; $rede = $null; $erro = $null
  $fecha = {
    if ($of) {
      $d = [ordered]@{}
      foreach ($k in $h.Keys) { $d[$k] = Q $h[$k] }
      $d['ex'] = '[' + ($ex -join ',') + ']'; $d['ops'] = '[' + ($ops -join ',') + ']'; $d['comp'] = '[' + ($comp -join ',') + ']'; $d['rede'] = '[' + ($rede -join ',') + ']'
      if (-not $erro -and -not $h['material']) { $erro = 'Leitura incompleta (sem material): volta a ler-se.' }   # sessão SAP baralhada devolve tudo vazio
      if ($erro) { $d['erro'] = Q $erro }
      $res[$of] = Obj $d
    }
  }
  foreach ($l in [IO.File]::ReadAllLines($ficheiro, [Text.Encoding]::Unicode)) {
    $c = $l.Split("`t")
    switch ($c[0]) {
      'OF' { & $fecha; $of = $c[1]; $h = [ordered]@{}; $ex = @(); $ops = @(); $comp = @(); $rede = @(); $erro = $null }
      'H' { $h[$c[1]] = $c[2] }
      'E' { $ex += Obj ([ordered]@{ mm = Q $c[1]; d = Q $c[2]; n = Q $c[3] }) }
      'O' { $ops += Obj ([ordered]@{ op = Q $c[1]; posto = Q $c[2]; d = Q $c[3]; qtd = Q $c[4]; um = Q $c[5]; ini = Q $c[6] }) }
      'C' { $comp += Obj ([ordered]@{ it = Q $c[1]; mm = Q $c[2]; d = Q $c[3]; qtd = Q $c[4]; um = Q $c[5]; op = Q $c[6]; dep = Q $c[7] }) }
      'R' { $rede += Obj ([ordered]@{ of = Q $c[1]; pai = Q $c[2]; mm = Q $c[3]; q = Q $c[4]; um = Q $c[5]; eu = Q $c[6] }) }
      'ERR' { $erro = $c[1] }
    }
  }
  & $fecha
  $res
}

function LerSAP([string[]]$lista) {
  $tmp = Join-Path $FlowDir 'prep_lista.txt'; $out = Join-Path $FlowDir 'prep_saida.txt'
  [IO.File]::WriteAllLines($tmp, $lista)
  if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out -Force }
  $r = ComSap { & cscript.exe //nologo (Join-Path $PSScriptRoot 'ler_ofs.vbs') $tmp $out 2>&1 | Out-String }
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $out)) { throw ('SAP: ' + $r.Trim()) }
  Interpretar $out
}

try {
  if ($OFs) {
    $lista = @($OFs | ForEach-Object { $_ -split '[,; ]+' } | Where-Object { $_ -match '^\d{6,8}$' })
    if (-not $Teste) { Ligar }
  } else {
    Ligar; $lista = Fila
    $sapAberta = [bool](Get-Process saplogon -ErrorAction SilentlyContinue)
    # fila vazia: grava o estado no máximo 1 vez por hora (poupa escritas; o FLOW só avisa se houver OF à espera)
    $marca = Join-Path $FlowDir 'prep_visto.txt'
    $gravar = $lista.Count -or -not (Test-Path -LiteralPath $marca) -or ((Get-Date) - (Get-Item -LiteralPath $marca).LastWriteTime).TotalMinutes -ge 60
    if ($gravar) { Set-Content -LiteralPath $marca -Value (Get-Date -Format o) }
    if (-not $Teste -and $gravar) { Patch '_leitor' @{ visto = (Get-Date).ToUniversalTime().ToString('o'); estado = $(if (-not $lista.Count) { 'sem pedidos' } elseif ($sapAberta) { 'a ler ' + $lista.Count + ' OF' } else { 'SAP fechada' }); pc = $env:COMPUTERNAME } }
    if (-not $lista.Count) { return }
    if (-not $sapAberta) { Log ("{0} OF à espera, mas a SAP não está aberta." -f $lista.Count); return }
  }
  Log ("A ler {0} OF da SAP..." -f $lista.Count)
  $feitas = 0
  for ($i = 0; $i -lt $lista.Count; $i += $Lote) {
    $parte = @($lista[$i..([math]::Min($i + $Lote, $lista.Count) - 1)])
    $res = LerSAP $parte
    if ($Teste) { $tj = Join-Path $FlowDir 'prep_teste.json'; [IO.File]::WriteAllText($tj, '{' + (($res.Keys | ForEach-Object { (Q $_) + ':' + $res[$_] }) -join ',') + '}', (New-Object Text.UTF8Encoding($false))); Log "TESTE  resultado em $tj"; $feitas += $res.Count; continue }
    $agora = (Get-Date).ToUniversalTime().ToString('o')
    $nErr = @($res.Keys | Where-Object { $res[$_] -match '"erro":' }).Count
    if ($nErr -ge 3 -and $nErr -ge $res.Count / 2) { Log ("AVISO  {0} de {1} OF sem resposta da CO03 (sessão SAP ocupada?): ficam na fila para a próxima leitura." -f $nErr, $res.Count); continue }
    foreach ($k in $res.Keys) { Patch ('of_' + $k) @{ of = $k; sapJson = $res[$k]; lidoEm = $agora }; $feitas++ }
    # tira da fila as OF lidas (a fila pode ter crescido entretanto)
    $resto = @(Fila | Where-Object { -not $res.Contains($_) })
    Patch '_fila' @{ ofs = $resto; lidoEm = $agora }
    Patch '_leitor' @{ visto = $agora; estado = $(if ($resto.Count) { 'a ler ' + $resto.Count + ' OF' } else { 'em dia' }); pc = $env:COMPUTERNAME }
  }
  Log ("OK  {0} OF lidas{1}." -f $feitas, $(if ($Teste) { '' } else { ' e enviadas para o FLOW' }))
} catch {
  Log ('ERRO  ' + $_.Exception.Message)
  try { if ($script:H -and -not $Teste) { Patch '_leitor' @{ visto = (Get-Date).ToUniversalTime().ToString('o'); estado = 'erro: ' + $_.Exception.Message; pc = $env:COMPUTERNAME } } } catch {}
  exit 1
}
