# Dados dos materiais da SAP -> FLOW, sem Node nem cópia do FLOW.
# Com -SAP exporta primeiro da SAP (exportar_sap.vbs, sessão SAP aberta neste PC): IH09 > Classes > <classe> > lista com todas as
# características > ficheiro <Pasta>\mm_<CLASSE>.txt (texto com tabuladores). Sem -SAP lê os ficheiros que já estiverem na pasta
# (mm_*.txt, ou o .xlsx/.txt mais recente, tratado como produto acabado).
# Envia para o Firebase como o scripts/upload_hist.mjs (gzip+base64 em partes + a chave em flow_hist/meta):
#   sap   = produto acabado (Z_PRODUTOACABADO, e o .xlsx antigo): specs Z09 de embalamento e classificação; "atual" manda sobre data/mm.json.
#   sapmp = matérias-primas e outros (cartolinas, tintas, colas, cortantes…): {mm, classe, descricao, car:{característica: valor}}.
# Cada um só é enviado quando os dados mudaram (hash do resultado). Registo em %LOCALAPPDATA%\FLOW\sap.log.
# Uso:  powershell -ExecutionPolicy Bypass -File atualizar_sap.ps1 [-SAP] [-Pasta "<pasta>"] [-Classes "Z_...,Z_..."] [-Forcar] [-Teste]
param(
  [string]$Pasta = (Join-Path $env:LOCALAPPDATA 'FLOW\sap'),
  [string]$Classes = 'Z_PRODUTOACABADO,Z_CARTOLINAS,Z_EMB_CARTAO_CANEL,Z_TINTAS,Z_COLA,Z_PELICULAS_JANELA,Z_CONS_EMBALAMENTO,Z_MAT_APOIO_PROD,Z_MERCADORIAS',
  [switch]$SAP,      # exportar primeiro da SAP (SAP Logon aberto e com sessão iniciada)
  [switch]$Forcar,   # enviar mesmo sem alterações
  [switch]$Teste     # só lê e grava %LOCALAPPDATA%\FLOW\sap_teste.json e sapmp_teste.json; não envia
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'flow_login.ps1')
New-Item -ItemType Directory -Force $FlowDir | Out-Null
$LOG = Join-Path $FlowDir 'sap.log'
# uma só leitura SAP de cada vez neste PC: os leitores do FLOW (logística, pré-impressão, materiais) abrem cada um uma sessão nova
# e usam a última aberta; se correrem ao mesmo tempo, um apanha a sessão do outro (ex.: CO03 a dar «OF não encontrada»)
function ComSap([scriptblock]$Bloco) {
  $mx = New-Object System.Threading.Mutex($false, 'Global\FLOW_SAP'); $tem = $false
  try { $tem = $mx.WaitOne([TimeSpan]::FromMinutes(25)) } catch [System.Threading.AbandonedMutexException] { $tem = $true }
  if (-not $tem) { $mx.Dispose(); throw 'SAP ocupada por outro leitor do FLOW há mais de 25 min.' }
  try { & $Bloco } finally { $mx.ReleaseMutex(); $mx.Dispose() }
}

function Log($m) { $l = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $m; Add-Content -LiteralPath $LOG -Value $l -Encoding UTF8; Write-Host $l }
$inv = [Globalization.CultureInfo]::InvariantCulture
function Q([string]$t) { '"' + $t.Replace('\', '\\').Replace('"', '\"').Replace("`r", ' ').Replace("`n", ' ').Replace("`t", ' ') + '"' }

# ---------- ler um ficheiro: lista de hashtables {coluna: valor}; a primeira é o cabeçalho ----------
function Linha([string]$l, [hashtable]$d, [int]$o) { $c = $l.Split("`t"); for ($j = 0; $j -lt $c.Length; $j++) { $v = $c[$j].Trim(); if ($v) { $d[$o + $j] = $v } } }
function LerTxt($f) {
  # Lista SAP em texto: quando é larga, cada material ocupa uma linha e as últimas colunas seguem numa linha de continuação (índices a partir de 100).
  $T = [IO.File]::ReadAllLines($f.FullName, [Text.Encoding]::UTF8)
  $h = -1; for ($i = 0; $i -lt [math]::Min(40, $T.Count); $i++) { if ($T[$i] -match "\tObjeto\t") { $h = $i; break } }
  if ($h -lt 0) { throw "$($f.Name): sem a linha de cabeçalho (Objeto)." }
  $cab = @{}; Linha $T[$h] $cab 0
  $cont = ($h + 1 -lt $T.Count) -and $T[$h + 1].Trim() -and ($T[$h + 1].Split("`t").Length -lt 2 -or $T[$h + 1].Split("`t")[1].Trim() -eq '')
  if ($cont) { Linha $T[$h + 1] $cab 100 }
  $L = New-Object System.Collections.Generic.List[object]; $L.Add($cab)
  for ($i = $h + 1; $i -lt $T.Count; $i++) { $c = $T[$i].Split("`t")
    if ($c.Length -gt 1 -and $c[1].Trim() -match '^[0-9]{6,}$') { $d = @{}; Linha $T[$i] $d 0
      if ($cont -and $i + 1 -lt $T.Count) { $n2 = $T[$i + 1].Split("`t"); if ($n2.Length -lt 2 -or $n2[1].Trim() -eq '') { Linha $T[$i + 1] $d 100; $i++ } }
      $L.Add($d) } }
  return , $L
}
function LerXlsx($f) {
  Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
  $tmp = Join-Path $env:TEMP ('flow_sap_' + [guid]::NewGuid() + '.xlsx'); Copy-Item -LiteralPath $f.FullName $tmp   # pode estar aberto no Excel
  $z = [IO.Compression.ZipFile]::OpenRead($tmp)
  function Entrada($n) { $z.Entries | Where-Object { $_.FullName -eq $n } | Select-Object -First 1 }
  function Texto($n) { $e = Entrada $n; if (-not $e) { return $null }; $s = New-Object IO.StreamReader($e.Open()); try { $s.ReadToEnd() } finally { $s.Close() } }
  function ColIdx([string]$ref) { $n = 0; foreach ($ch in $ref.ToCharArray()) { if ($ch -lt 'A' -or $ch -gt 'Z') { break }; $n = $n * 26 + ([int]$ch - 64) }; $n - 1 }
  try {
    $ss = New-Object System.Collections.Generic.List[string]
    $e = Entrada 'xl/sharedStrings.xml'
    if ($e) { $rd = [Xml.XmlReader]::Create($e.Open()); $buf = $null; $ok = $rd.Read()
      while ($ok) { $avanca = $true
        if ($rd.NodeType -eq 'Element' -and $rd.LocalName -eq 'si') { $buf = '' }
        elseif ($rd.NodeType -eq 'Element' -and $rd.LocalName -eq 't') { $buf += $rd.ReadElementContentAsString(); $avanca = $false }
        elseif ($rd.NodeType -eq 'EndElement' -and $rd.LocalName -eq 'si') { $ss.Add($buf) }
        if ($avanca) { $ok = $rd.Read() } else { $ok = -not $rd.EOF } }
      $rd.Close() }
    [xml]$wb = Texto 'xl/workbook.xml'; [xml]$rels = Texto 'xl/_rels/workbook.xml.rels'
    $rid = ($wb.workbook.sheets.sheet | Select-Object -First 1).GetAttribute('id', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships')
    $alvo = ($rels.Relationships.Relationship | Where-Object { $_.Id -eq $rid }).Target -replace '^/xl/', '' -replace '^/', ''
    $e = Entrada ('xl/' + $alvo); if (-not $e) { throw "Folha não encontrada no ficheiro: $alvo" }
    $L = New-Object System.Collections.Generic.List[object]; $cur = $null; $col = 0; $tipo = ''
    $rd = [Xml.XmlReader]::Create($e.Open()); $ok = $rd.Read()
    while ($ok) { $avanca = $true
      if ($rd.NodeType -eq 'Element') {
        switch ($rd.LocalName) {
          'row' { $cur = @{}; $L.Add($cur) }
          'c' { $col = ColIdx $rd.GetAttribute('r'); $tipo = $rd.GetAttribute('t') }
          'v' { $v = $rd.ReadElementContentAsString(); $avanca = $false; $cur[$col] = if ($tipo -eq 's') { $ss[[int]$v] } else { $v } }
          't' { if ($tipo -eq 'inlineStr') { $cur[$col] = $rd.ReadElementContentAsString(); $avanca = $false } }
        } }
      if ($avanca) { $ok = $rd.Read() } else { $ok = -not $rd.EOF } }
    $rd.Close()
  } finally { $z.Dispose(); Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
  return , $L
}

# ---------- produto acabado: specs Z09 e classificação, colunas pelo nome ----------
function ProdutoAcabado($linhas, $sb, [ref]$n, [ref]$usadas) {
  $cab = $linhas[0]; $max = ($cab.Keys | Measure-Object -Maximum).Maximum
  function Ix($re) { for ($i = 0; $i -le $max; $i++) { if ([string]$cab[$i] -match $re) { return $i } }; return -1 }
  $C = [ordered]@{ mm = (Ix '^(Objeto|Material)\b'); descricao = (Ix 'Denomina|Descri'); protecao = (Ix '^(?!Tipo de prote).*Prote[cç][aã]o'); separacao = (Ix 'Separa[cç][aã]o');
    altura = (Ix 'Alt_MAX|Altura.*Palete'); cantoneiras = (Ix 'Cantoneira'); retratil = (Ix 'Retr[aá]til'); base = (Ix 'Ma.o Base|Ma.os.*Base'); camadas = (Ix 'Ma.o Altura|Camadas');
    brick = (Ix 'Brick'); filme = (Ix 'Filme'); cintaL = (Ix 'Cinta Longitudinal'); cintaT = (Ix 'Cinta Transversal');
    cortante = (Ix '^Cortante'); unMaco = (Ix 'Unid.*Ma[cç]o|Uni.*por.*Ma[cç]o'); unPalete = (Ix 'Unid.*Palete|Uni.*por.*Palete'); exemplares = (Ix 'Exemplares|Poses')
    cliente = (Ix '^(Nome.*Cliente|Cliente)$'); nCliente = (Ix 'N.{0,3}\s*de Cliente|^N.*Cliente$'); mercado = (Ix '^Mercado'); desenho = (Ix 'Desenho T'); codCliente = (Ix 'Material do Cli');
    comprimento = (Ix '^Comprimento'); largura = (Ix '^Largura'); nCores = (Ix 'N[uú]mero de Cores'); tipoCor = (Ix '^Tipo de Cor'); hepta = (Ix 'Hepta');
    verniz = (Ix '^Tipo de Verniz$'); vernizVerso = (Ix 'Verniz Verso'); embalagem = (Ix '^Tipo de Embalagem'); colagem = (Ix '^Tipo de Colagem'); utilizacao = (Ix 'Utiliza[cç][aã]o Prevista');
    cartolinaBase = (Ix 'Cartolina Base'); tipoArtigo = (Ix '^Tipo de Artigo'); processoImp = (Ix 'Processo de impress'); tipoCV = (Ix 'Tipo corte e vinco'); tipoEstampagem = (Ix '^Tipo de estampagem');
    plastificacao = (Ix 'pl[aá]sti(fica|ciza)'); braille = (Ix '^Braille'); relevo = (Ix '^Relevo'); estampagem = (Ix '^Estampagem'); reservaVerniz = (Ix '^Reserva Verniz');
    gramagem = (Ix '^Gramagem'); espessura = (Ix '^Espessura'); etp = (Ix '^ETP$'); tipoCartao = (Ix '^Tipo de Cart[aã]o'); certificacao = (Ix 'Certifica[cç][aã]o Florestal');
    alturaCaixa = (Ix '^Altura \(mm\)'); padraoCor = (Ix '^Padr[aã]o de Cor'); contracolagem = (Ix '^Contra colagem'); aplicacoes = (Ix '^Aplica[cç][oõ]es'); codBobst = (Ix 'C[oó]digo Bobst'); area = (Ix '^[AÁ]rea') }
  if ($C.mm -lt 0) { throw 'Falta a coluna do material (Objeto / Material).' }
  $usadas.Value = ($C.Keys | Where-Object { $C[$_] -ge 0 }) -join ', '
  # rápido: índices das colunas em variáveis e JSON escrito à mão (o ConvertTo-Json do PowerShell 5 demora minutos com 39 000 MM)
  $TXT = @(@('descricao', $C.descricao), @('protecao', $C.protecao), @('separacao', $C.separacao), @('brick', $C.brick), @('filme', $C.filme), @('codCortante', $C.cortante),
    @('cliente', $C.cliente), @('nCliente', $C.nCliente), @('mercado', $C.mercado), @('desenho', $C.desenho), @('codCliente', $C.codCliente), @('tipoCor', $C.tipoCor), @('hepta', $C.hepta),
    @('verniz', $C.verniz), @('vernizVerso', $C.vernizVerso), @('embalagem', $C.embalagem), @('colagem', $C.colagem), @('utilizacao', $C.utilizacao), @('cartolinaBase', $C.cartolinaBase),
    @('tipoArtigo', $C.tipoArtigo), @('processoImp', $C.processoImp), @('tipoCV', $C.tipoCV), @('tipoEstampagem', $C.tipoEstampagem), @('plastificacao', $C.plastificacao),
    @('braille', $C.braille), @('relevo', $C.relevo), @('estampagem', $C.estampagem), @('reservaVerniz', $C.reservaVerniz), @('etp', $C.etp), @('tipoCartao', $C.tipoCartao), @('certificacao', $C.certificacao),
    @('padraoCor', $C.padraoCor), @('contracolagem', $C.contracolagem), @('aplicacoes', $C.aplicacoes), @('codBobst', $C.codBobst)) | Where-Object { $_[1] -ge 0 }
  $NUM = @(@('macosBase', $C.base), @('camadas', $C.camadas), @('cintaL', $C.cintaL), @('cintaT', $C.cintaT), @('unMaco', $C.unMaco), @('unPalete', $C.unPalete), @('exemplares', $C.exemplares),
    @('comprimento', $C.comprimento), @('largura', $C.largura), @('nCores', $C.nCores), @('gramagem', $C.gramagem), @('espessura', $C.espessura), @('alturaCaixa', $C.alturaCaixa), @('area', $C.area)) | Where-Object { $_[1] -ge 0 }
  $YNC = @(@('cantoneiras', $C.cantoneiras), @('retratil', $C.retratil)) | Where-Object { $_[1] -ge 0 }
  $iMM = $C.mm; $iAlt = $C.altura; $iPro = $C.protecao
  # nome do cliente: a IH09 só traz o n.º; os nomes vêm de clientes.txt (n.º<TAB>nome), lido da XD03 (ler_clientes.vbs, só consulta)
  $CLI = @{}; $fc = Join-Path $Pasta 'clientes.txt'
  if (Test-Path -LiteralPath $fc) { foreach ($l in [IO.File]::ReadAllLines($fc, [Text.Encoding]::Unicode)) { $c2 = $l.Split("`t"); if ($c2.Count -ge 2 -and $c2[1].Trim()) { $CLI[$c2[0].Trim()] = $c2[1].Trim() } } }
  $iCli = $C.cliente; $iNCli = $C.nCliente
  for ($i = 1; $i -lt $linhas.Count; $i++) { $r = $linhas[$i]
    $mm = ([string]$r[$iMM]).Trim() -replace '\.0$', ''; if (-not $mm) { continue }
    $p = New-Object Collections.Generic.List[string]; $p.Add('"mm":' + (Q $mm))
    foreach ($c in $TXT) { $v = ([string]$r[$c[1]]).Trim(); if ($v) { $p.Add('"' + $c[0] + '":' + (Q $v)) } }
    if ($iNCli -ge 0 -and $CLI.Count -and ($iCli -lt 0 -or -not ([string]$r[$iCli]).Trim())) { $nc = ([string]$r[$iNCli]).Trim(); if ($CLI.ContainsKey($nc)) { $p.Add('"cliente":' + (Q $CLI[$nc])) } }
    if ($iAlt -ge 0) { $t = (([string]$r[$iAlt]).Trim() -replace '\s*cm$', '').Replace(',', '.'); $x = 0.0
      if ($t -and [double]::TryParse($t, [Globalization.NumberStyles]::Float, $inv, [ref]$x)) { $p.Add('"alturaPalete":' + [math]::Round($x * 10).ToString($inv)) } }   # cm -> mm
    foreach ($c in $NUM) { $t = ([string]$r[$c[1]]).Trim().Replace(' ', '').Replace(',', '.'); if ($t -match '^-?[0-9]+(\.[0-9]+)?') { $t = $Matches[0] }; $x = 0.0
      if ($t -and [double]::TryParse($t, [Globalization.NumberStyles]::Float, $inv, [ref]$x)) { $p.Add('"' + $c[0] + '":' + $x.ToString($inv)) } }
    foreach ($c in $YNC) { $t = ([string]$r[$c[1]]).Trim().ToUpper(); if ($t -match '^(SIM|S|X|1)\b') { $p.Add('"' + $c[0] + '":true') } elseif ($t -match '^(NAO|NÃO|N|0)\b') { $p.Add('"' + $c[0] + '":false') } }
    if ($iPro -ge 0 -and ([string]$r[$iPro]) -match 'madeira') { $p.Add('"tampo":true') }
    $p.Add('"fonte":"SAP","atual":true')
    if ($n.Value) { [void]$sb.Append(',') }; [void]$sb.Append('{' + ($p -join ',') + '}'); $n.Value++ }
}

# ---------- outras classes: todas as características, pelo nome da coluna ----------
$FIXAS = '^(Objeto|Tipo de objeto|Classe|Status|Denomina.*)$'
function Generico($linhas, $classe, $sb, [ref]$n) {
  $cab = $linhas[0]; $iMM = -1; $iDes = -1; $cols = New-Object System.Collections.Generic.List[int]
  foreach ($k in ($cab.Keys | Sort-Object)) { $t = [string]$cab[$k]
    if ($t -match '^Objeto$' -and $iMM -lt 0) { $iMM = $k } elseif ($t -match '^Denomina' -and $iDes -lt 0) { $iDes = $k } elseif ($t -notmatch $FIXAS) { $cols.Add($k) } }
  if ($iMM -lt 0) { throw "$classe : falta a coluna Objeto." }
  for ($i = 1; $i -lt $linhas.Count; $i++) { $r = $linhas[$i]
    $mm = ([string]$r[$iMM]).Trim(); if (-not $mm) { continue }
    $car = New-Object Collections.Generic.List[string]; $vistos = @{}
    foreach ($k in $cols) { $v = ([string]$r[$k]).Trim(); $nm = ([string]$cab[$k]).Trim(); if ($v -and -not $vistos[$nm]) { $vistos[$nm] = 1; $car.Add((Q $nm) + ':' + (Q $v)) } }
    $o = '{"mm":' + (Q $mm) + ',"classe":' + (Q $classe) + ',"descricao":' + (Q ([string]$r[$iDes]).Trim()) + $(if ($car.Count) { ',"car":{' + ($car -join ',') + '}' } else { '' }) + '}'
    if ($n.Value) { [void]$sb.Append(',') }; [void]$sb.Append($o); $n.Value++ }
}

# ---------- enviar um conjunto (gzip + base64, partes < 900 KB), só se mudou ----------
function Enviar([string]$nome, [string]$json, [int]$n, [string]$info) {
  if ($Teste) { $tj = Join-Path $FlowDir ($nome + '_teste.json'); [IO.File]::WriteAllText($tj, $json, (New-Object Text.UTF8Encoding($false))); Log ("TESTE  {0}: {1} materiais -> {2}. {3}" -f $nome, $n, $tj, $info); return }
  $hash = [BitConverter]::ToString((New-Object Security.Cryptography.SHA256Managed).ComputeHash([Text.Encoding]::UTF8.GetBytes($json))).Replace('-', '')
  $EHS = Join-Path $FlowDir ($nome + '_hash.txt')
  if (-not $Forcar -and (Test-Path -LiteralPath $EHS) -and ((Get-Content -LiteralPath $EHS -Raw).Trim() -eq $hash)) { Log "$nome : sem alterações nos $n materiais, nada enviado."; return }
  $raw = [Text.Encoding]::UTF8.GetBytes($json); $ms = New-Object IO.MemoryStream
  $gz = New-Object IO.Compression.GZipStream($ms, [IO.Compression.CompressionLevel]::Optimal); $gz.Write($raw, 0, $raw.Length); $gz.Close()
  $b64 = [Convert]::ToBase64String($ms.ToArray()); $PARTE = 900000; $partes = [math]::Ceiling($b64.Length / $PARTE); $ver = (Get-Date).ToUniversalTime().ToString('o')
  $c = Get-FlowCfg; $tok = Get-FlowToken $c; if (-not $tok) { throw 'Sem conta do FLOW guardada: corra agendar_sap.ps1.' }
  $H = @{ Authorization = "Bearer $tok" }; $URL = "https://firestore.googleapis.com/v1/projects/$($c.PROJ)/databases/(default)/documents/$($c.PRE)hist/"
  for ($i = 0; $i -lt $partes; $i++) {
    $body = @{ fields = @{ nome = @{ stringValue = $nome }; parte = @{ integerValue = "$i" }; v = @{ stringValue = $ver }; gz = @{ stringValue = $b64.Substring($i * $PARTE, [math]::Min($PARTE, $b64.Length - $i * $PARTE)) } } } | ConvertTo-Json -Depth 5 -Compress
    Invoke-RestMethod -Method Patch -Uri ($URL + $nome + '_p' + $i) -Headers $H -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body)) | Out-Null }
  $meta = @{ fields = @{ $nome = @{ mapValue = @{ fields = @{ v = @{ stringValue = $ver }; partes = @{ integerValue = "$partes" }; bytes = @{ integerValue = "$($raw.Length)" }; ficheiro = @{ stringValue = 'SAP' } } } } } } | ConvertTo-Json -Depth 8 -Compress
  Invoke-RestMethod -Method Patch -Uri ($URL + 'meta?updateMask.fieldPaths=' + $nome) -Headers $H -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($meta)) | Out-Null
  Set-Content -LiteralPath $EHS -Value $hash -NoNewline -Encoding UTF8
  Log ("OK  {0}: {1} materiais, {2:N1} MB -> {3} parte(s). {4}" -f $nome, $n, ($raw.Length / 1MB), $partes, $info)
}

try {
  New-Item -ItemType Directory -Force $Pasta | Out-Null
  if ($SAP) {
    $vbs = Join-Path $PSScriptRoot 'exportar_sap.vbs'
    $out = ComSap { & cscript.exe //nologo $vbs $Pasta $Classes 2>&1 | Out-String }
    if ($LASTEXITCODE -ne 0) { throw ('Exportação da SAP falhou: ' + $out.Trim()) }
    Log ('SAP: ' + ($out.Trim() -replace '\s*\r?\n\s*', ' | '))
    # clientes novos: os n.º das specs que ainda não estão em clientes.txt são lidos na XD03 (só consulta) e acrescentados
    $fpa = Join-Path $Pasta 'mm_Z_PRODUTOACABADO.txt'; $fc = Join-Path $Pasta 'clientes.txt'
    if (Test-Path -LiteralPath $fpa) { try {
      $L = [IO.File]::ReadAllLines($fpa); $hi = -1; for ($i = 0; $i -lt [math]::Min(20, $L.Count); $i++) { if ($L[$i] -match 'de Cliente') { $hi = $i; break } }
      if ($hi -ge 0) { $H = $L[$hi].Split("`t"); $ci = -1; for ($j = 0; $j -lt $H.Count; $j++) { if ($H[$j] -match 'de Cliente') { $ci = $j; break } }
        $ja = @{}; if (Test-Path -LiteralPath $fc) { foreach ($l in [IO.File]::ReadAllLines($fc, [Text.Encoding]::Unicode)) { $ja[$l.Split("`t")[0].Trim()] = 1 } }
        $novos = @{}; for ($i = $hi + 1; $i -lt $L.Count; $i++) { $v = ($L[$i].Split("`t")[$ci] + '').Trim(); if ($v -match '^\d{5,10}$' -and -not $ja.ContainsKey($v)) { $novos[$v] = 1 } }
        if ($novos.Count) { $tl = Join-Path $Pasta 'clientes_novos.txt'; $ts = Join-Path $Pasta 'clientes_lidos.txt'
          [IO.File]::WriteAllLines($tl, [string[]]$novos.Keys)
          $o2 = ComSap { & cscript.exe //nologo (Join-Path $PSScriptRoot 'ler_clientes.vbs') $tl $ts 2>&1 | Out-String }
          if (Test-Path -LiteralPath $ts) { $add = @([IO.File]::ReadAllLines($ts, [Text.Encoding]::Unicode) | Where-Object { $_.Split("`t").Count -ge 2 -and $_.Split("`t")[1].Trim() })
            if ($add.Count) { [IO.File]::AppendAllLines($fc, [string[]]$add, [Text.Encoding]::Unicode) }
            Log ("Clientes: {0} novos, {1} com nome (XD03)." -f $novos.Count, $add.Count) } else { Log ('Clientes: XD03 falhou: ' + $o2.Trim()) } } } } catch { Log ('Clientes: ' + $_.Exception.Message) } }
  }
  # ficheiros: mm_<CLASSE>.txt das classes pedidas; sem eles, o .xlsx/.txt mais recente (produto acabado)
  $fs = @($Classes.Split(',') | ForEach-Object { Get-Item -LiteralPath (Join-Path $Pasta ('mm_' + $_.Trim() + '.txt')) -ErrorAction SilentlyContinue } | Where-Object { $_ })
  # sapmp leva sempre todas as classes: se só se pediram algumas, juntam-se as outras que já estão nesta pasta (da última exportação).
  # Assim um envio parcial nunca apaga do FLOW as classes que não foram pedidas (problema de 15/12/2026).
  if (@($fs | Where-Object { $_.Name -ne 'mm_Z_PRODUTOACABADO.txt' }).Count) {
    $ja = @($fs | ForEach-Object { $_.Name })
    $fs += @(Get-ChildItem -LiteralPath $Pasta -File -Filter 'mm_Z_*.txt' | Where-Object { $_.Name -ne 'mm_Z_PRODUTOACABADO.txt' -and $ja -notcontains $_.Name })
  }
  if (-not $fs.Count) { $fs = @(Get-ChildItem -LiteralPath $Pasta -File | Where-Object { $_.Name -notmatch '^~\$' -and $_.Extension -match '^\.(xlsx|txt)$' } | Sort-Object LastWriteTime -Descending | Select-Object -First 1) }
  if (-not $fs.Count) { throw "Nenhum ficheiro da SAP em $Pasta" }
  $sbA = New-Object Text.StringBuilder; $nA = 0; $usadas = ''
  $sbM = New-Object Text.StringBuilder; $nM = 0; $resumo = @()
  foreach ($f in $fs) {
    $cl = if ($f.Name -match '^mm_(Z_[A-Z0-9_]+)\.txt$') { $Matches[1] } else { 'Z_PRODUTOACABADO' }
    $linhas = if ($f.Extension -eq '.txt') { LerTxt $f } else { LerXlsx $f }
    if ($linhas.Count -lt 2) { Log "AVISO $($f.Name): sem linhas."; continue }
    if ($cl -eq 'Z_PRODUTOACABADO') { $a = $nA; ProdutoAcabado $linhas $sbA ([ref]$nA) ([ref]$usadas); $resumo += "$cl $($nA - $a)" }
    else { $a = $nM; Generico $linhas $cl $sbM ([ref]$nM); $resumo += "$cl $($nM - $a)" }
  }
  if ($nA -ge 100) { Enviar 'sap' ('[' + $sbA.ToString() + ']') $nA ('Colunas: ' + $usadas) }
  elseif ($nA) { Log "AVISO produto acabado: só $nA MM, não envio (ficheiro errado ou incompleto?)." }
  if ($nM -ge 10) { Enviar 'sapmp' ('[' + $sbM.ToString() + ']') $nM ($resumo -join ', ') }
  if (-not $Teste) { Log ('Classes: ' + ($resumo -join ', ')) }
} catch { Log ('ERRO  ' + $_.Exception.Message); exit 1 }
