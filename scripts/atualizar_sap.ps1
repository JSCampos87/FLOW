# Dados do SAP (classificação Z09: altura de palete, maços de base × altura, proteção, cantoneiras, filme, cintas…
# e, se vierem no ficheiro, cortante, unidades por maço e por palete) -> FLOW, sem Node nem cópia do FLOW.
# Corre na tarefa agendada (agendar_sap.ps1): procura o Excel mais recente na pasta onde o SAP (ou alguém) o deixa,
# e só envia quando o ficheiro mudou. Lê o .xlsx diretamente (não precisa do Excel instalado).
# Envia para o Firebase como o scripts/upload_hist.mjs: flow_hist/sap_p<i> (gzip+base64) e a chave "sap" de flow_hist/meta.
# Os registos ficam marcados "atual": no FLOW mandam sobre o ficheiro antigo de MM (data/mm.json).
# Com -SAP exporta primeiro da SAP (exportar_sap.vbs: IH09 > classe Z_PRODUTOACABADO, todas as características) para <Pasta>\mm_sap.txt,
# usando a sessão SAP aberta neste PC. Lê .xlsx (exportação Excel) ou .txt (lista SAP "texto com tabuladores").
# Só envia quando os dados mudaram (compara o resultado com o último envio).
# Uso:  powershell -ExecutionPolicy Bypass -File atualizar_sap.ps1 [-SAP] [-Pasta "<pasta>"] [-Padrao "*.xlsx"] [-Forcar] [-Teste]
param(
  [string]$Pasta = (Join-Path $env:USERPROFILE 'Hinojosa Packaging Group\FLOW - SAP'),
  [string]$Padrao = '*',
  [switch]$SAP,      # exportar primeiro da SAP (SAP Logon aberto e com sessão iniciada)
  [switch]$Forcar,
  [switch]$Teste   # só lê e mostra o resultado (grava %LOCALAPPDATA%\FLOW\sap_teste.json); não envia
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'flow_login.ps1')
New-Item -ItemType Directory -Force $FlowDir | Out-Null
$LOG = Join-Path $FlowDir 'sap.log'; $EST = Join-Path $FlowDir 'sap_estado.json'
function Log($m) { $l = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $m; Add-Content -LiteralPath $LOG -Value $l -Encoding UTF8; Write-Host $l }

try {
  if ($SAP) {
    New-Item -ItemType Directory -Force $Pasta | Out-Null
    $vbs = Join-Path $PSScriptRoot 'exportar_sap.vbs'
    $out = & cscript.exe //nologo $vbs $Pasta 'mm_sap.txt' 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0) { throw ('Exportação da SAP falhou: ' + $out.Trim()) }
    Log ('SAP: ' + $out.Trim())
  }
  if (-not (Test-Path -LiteralPath $Pasta)) { throw "Pasta não encontrada: $Pasta" }
  $f = Get-ChildItem -LiteralPath $Pasta -File -Filter $Padrao | Where-Object { $_.Name -notmatch '^~\$' -and $_.Extension -match '^\.(xlsx|txt)$' } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $f) { throw "Nenhum ficheiro $Padrao em $Pasta" }
  $marca = $f.Name + '|' + $f.Length + '|' + $f.LastWriteTimeUtc.ToString('o')
  if (-not $SAP -and -not $Forcar -and (Test-Path -LiteralPath $EST) -and ((Get-Content -LiteralPath $EST -Raw) -eq $marca)) { exit 0 }   # nada de novo

  if ($f.Extension -eq '.txt') {
  # ---------- ler a lista da SAP em texto com tabuladores ----------
  # A lista é larga: cada MM ocupa uma linha e as últimas colunas (espessura, ETP, tipo de cartão…) seguem numa linha de continuação.
  # As colunas da continuação ficam a partir do índice 100.
    $T = [IO.File]::ReadAllLines($f.FullName, [Text.Encoding]::UTF8)
    $h = -1; for ($i = 0; $i -lt [math]::Min(40, $T.Count); $i++) { if ($T[$i] -match "\tObjeto\t") { $h = $i; break } }
    if ($h -lt 0) { throw 'Lista SAP sem a linha de cabeçalho (Objeto).' }
    function Linha([string]$l, [hashtable]$d, [int]$o) { $c = $l.Split("`t"); for ($j = 0; $j -lt $c.Length; $j++) { $v = $c[$j].Trim(); if ($v) { $d[$o + $j] = $v } } }
    $cab = @{}; Linha $T[$h] $cab 0
    $cont = ($h + 1 -lt $T.Count) -and ($T[$h + 1].Split("`t")[1].Trim() -eq '') -and $T[$h + 1].Trim()
    if ($cont) { Linha $T[$h + 1] $cab 100 }
    $linhas = New-Object System.Collections.Generic.List[object]; $linhas.Add($cab)
    for ($i = $h + 1; $i -lt $T.Count; $i++) { $c = $T[$i].Split("`t")
      if ($c.Length -gt 1 -and $c[1].Trim() -match '^[0-9]{6,}$') { $d = @{}; Linha $T[$i] $d 0
        if ($cont -and $i + 1 -lt $T.Count) { $n2 = $T[$i + 1].Split("`t"); if ($n2.Length -lt 2 -or $n2[1].Trim() -eq '') { Linha $T[$i + 1] $d 100; $i++ } }
        $linhas.Add($d) } }
  } else {
  # ---------- ler o .xlsx (zip com XML), em streaming ----------
  Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
  $tmp = Join-Path $env:TEMP ('flow_sap_' + [guid]::NewGuid() + '.xlsx'); Copy-Item -LiteralPath $f.FullName $tmp   # pode estar aberto no Excel
  $z = [IO.Compression.ZipFile]::OpenRead($tmp)
  function Entrada($n) { $z.Entries | Where-Object { $_.FullName -eq $n } | Select-Object -First 1 }
  function Texto($n) { $e = Entrada $n; if (-not $e) { return $null }; $s = New-Object IO.StreamReader($e.Open()); try { $s.ReadToEnd() } finally { $s.Close() } }
  function ColIdx([string]$ref) { $n = 0; foreach ($ch in $ref.ToCharArray()) { if ($ch -lt 'A' -or $ch -gt 'Z') { break }; $n = $n * 26 + ([int]$ch - 64) }; $n - 1 }
  try {
    # textos partilhados
    $ss = New-Object System.Collections.Generic.List[string]
    $e = Entrada 'xl/sharedStrings.xml'
    if ($e) { $rd = [Xml.XmlReader]::Create($e.Open()); $buf = $null; $ok = $rd.Read()
      while ($ok) { $avanca = $true
        if ($rd.NodeType -eq 'Element' -and $rd.LocalName -eq 'si') { $buf = '' }
        elseif ($rd.NodeType -eq 'Element' -and $rd.LocalName -eq 't') { $buf += $rd.ReadElementContentAsString(); $avanca = $false }
        elseif ($rd.NodeType -eq 'EndElement' -and $rd.LocalName -eq 'si') { $ss.Add($buf) }
        if ($avanca) { $ok = $rd.Read() } else { $ok = -not $rd.EOF } }
      $rd.Close() }
    # primeira folha
    [xml]$wb = Texto 'xl/workbook.xml'; [xml]$rels = Texto 'xl/_rels/workbook.xml.rels'
    $rid = ($wb.workbook.sheets.sheet | Select-Object -First 1).GetAttribute('id', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships')
    $alvo = ($rels.Relationships.Relationship | Where-Object { $_.Id -eq $rid }).Target -replace '^/xl/', '' -replace '^/', ''
    $e = Entrada ('xl/' + $alvo); if (-not $e) { throw "Folha não encontrada no ficheiro: $alvo" }
    $linhas = New-Object System.Collections.Generic.List[object]; $cur = $null; $col = 0; $tipo = ''
    $rd = [Xml.XmlReader]::Create($e.Open()); $ok = $rd.Read()
    while ($ok) { $avanca = $true
      if ($rd.NodeType -eq 'Element') {
        switch ($rd.LocalName) {
          'row' { $cur = @{}; $linhas.Add($cur) }
          'c' { $col = ColIdx $rd.GetAttribute('r'); $tipo = $rd.GetAttribute('t') }
          'v' { $v = $rd.ReadElementContentAsString(); $avanca = $false; $cur[$col] = if ($tipo -eq 's') { $ss[[int]$v] } else { $v } }
          't' { if ($tipo -eq 'inlineStr') { $cur[$col] = $rd.ReadElementContentAsString(); $avanca = $false } }
        } }
      if ($avanca) { $ok = $rd.Read() } else { $ok = -not $rd.EOF } }
    $rd.Close()
  } finally { $z.Dispose(); Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
  }
  if ($linhas.Count -lt 2) { throw 'O ficheiro não tem linhas.' }

  # ---------- colunas (pelo nome, como scripts/build_specs.mjs) ----------
  $cab = $linhas[0]; $max = ($cab.Keys | Measure-Object -Maximum).Maximum
  function Ix($re) { for ($i = 0; $i -le $max; $i++) { if ([string]$cab[$i] -match $re) { return $i } }; return -1 }
  $C = [ordered]@{ mm = (Ix '^(Objeto|Material)\b'); descricao = (Ix 'Denomina|Descri'); protecao = (Ix 'Prote[cç][aã]o'); separacao = (Ix 'Separa[cç][aã]o');
    altura = (Ix 'Alt_MAX|Altura.*Palete'); cantoneiras = (Ix 'Cantoneira'); retratil = (Ix 'Retr[aá]til'); base = (Ix 'Ma.o Base|Ma.os.*Base'); camadas = (Ix 'Ma.o Altura|Camadas');
    brick = (Ix 'Brick'); filme = (Ix 'Filme'); cintaL = (Ix 'Cinta Longitudinal'); cintaT = (Ix 'Cinta Transversal');
    cortante = (Ix '^Cortante'); unMaco = (Ix 'Unid.*Ma[cç]o|Uni.*por.*Ma[cç]o'); unPalete = (Ix 'Unid.*Palete|Uni.*por.*Palete'); exemplares = (Ix 'Exemplares|Poses')
    # classificação Z_PRODUTOACABADO (CL20N): dados gerais do MM, para preencher FII, FIQ, embalamento…
    cliente = (Ix '^(Nome.*Cliente|Cliente)$'); nCliente = (Ix 'N.{0,3}\s*de Cliente|^N.*Cliente$'); mercado = (Ix '^Mercado'); desenho = (Ix 'Desenho T'); codCliente = (Ix 'Material do Cli');
    comprimento = (Ix '^Comprimento'); largura = (Ix '^Largura'); nCores = (Ix 'N[uú]mero de Cores'); tipoCor = (Ix '^Tipo de Cor'); hepta = (Ix 'Hepta');
    verniz = (Ix '^Tipo de Verniz$'); vernizVerso = (Ix 'Verniz Verso'); embalagem = (Ix '^Tipo de Embalagem'); colagem = (Ix '^Tipo de Colagem'); utilizacao = (Ix 'Utiliza[cç][aã]o Prevista');
    cartolinaBase = (Ix 'Cartolina Base'); tipoArtigo = (Ix '^Tipo de Artigo'); processoImp = (Ix 'Processo de impress'); tipoCV = (Ix 'Tipo corte e vinco'); tipoEstampagem = (Ix '^Tipo de estampagem');
    plastificacao = (Ix 'pl[aá]sti(fica|ciza)'); braille = (Ix '^Braille'); relevo = (Ix '^Relevo'); estampagem = (Ix '^Estampagem'); reservaVerniz = (Ix '^Reserva Verniz');
    gramagem = (Ix '^Gramagem'); espessura = (Ix '^Espessura'); etp = (Ix '^ETP$'); tipoCartao = (Ix '^Tipo de Cart[aã]o'); certificacao = (Ix 'Certifica[cç][aã]o Florestal');
    alturaCaixa = (Ix '^Altura \(mm\)'); padraoCor = (Ix '^Padr[aã]o de Cor'); contracolagem = (Ix '^Contra colagem'); aplicacoes = (Ix '^Aplica[cç][oõ]es'); codBobst = (Ix 'C[oó]digo Bobst'); area = (Ix '^[AÁ]rea') }
  if ($C.mm -lt 0) { throw 'Falta a coluna do material (Objeto / Material) na primeira linha.' }
  $usadas = ($C.Keys | Where-Object { $C[$_] -ge 0 }) -join ', '
  # rápido: índices das colunas em variáveis e JSON escrito à mão (o ConvertTo-Json do PowerShell 5 demora minutos com 39 000 MM)
  $inv = [Globalization.CultureInfo]::InvariantCulture
  function Q([string]$t) { '"' + $t.Replace('\', '\\').Replace('"', '\"').Replace("`r", ' ').Replace("`n", ' ').Replace("`t", ' ') + '"' }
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
  $sb = New-Object Text.StringBuilder; [void]$sb.Append('['); $n = 0
  for ($i = 1; $i -lt $linhas.Count; $i++) { $r = $linhas[$i]
    $mm = ([string]$r[$iMM]).Trim() -replace '\.0$', ''; if (-not $mm) { continue }
    $p = New-Object Collections.Generic.List[string]; $p.Add('"mm":' + (Q $mm))
    foreach ($c in $TXT) { $v = ([string]$r[$c[1]]).Trim(); if ($v) { $p.Add('"' + $c[0] + '":' + (Q $v)) } }
    if ($iAlt -ge 0) { $t = (([string]$r[$iAlt]).Trim() -replace '\s*cm$', '').Replace(',', '.'); $x = 0.0
      if ($t -and [double]::TryParse($t, [Globalization.NumberStyles]::Float, $inv, [ref]$x)) { $p.Add('"alturaPalete":' + [math]::Round($x * 10).ToString($inv)) } }   # cm -> mm
    foreach ($c in $NUM) { $t = ([string]$r[$c[1]]).Trim().Replace(',', '.'); if ($t -match '^-?[0-9]+(\.[0-9]+)?') { $t = $Matches[0] }; $x = 0.0
      if ($t -and [double]::TryParse($t, [Globalization.NumberStyles]::Float, $inv, [ref]$x)) { $p.Add('"' + $c[0] + '":' + $x.ToString($inv)) } }
    foreach ($c in $YNC) { $t = ([string]$r[$c[1]]).Trim().ToUpper(); if ($t -match '^(SIM|S|X|1)\b') { $p.Add('"' + $c[0] + '":true') } elseif ($t -match '^(NAO|NÃO|N|0)\b') { $p.Add('"' + $c[0] + '":false') } }
    if ($iPro -ge 0 -and ([string]$r[$iPro]) -match 'madeira') { $p.Add('"tampo":true') }
    $p.Add('"fonte":"SAP","atual":true')
    if ($n) { [void]$sb.Append(',') }; [void]$sb.Append('{' + ($p -join ',') + '}'); $n++ }
  [void]$sb.Append(']')
  if ($n -lt 100) { throw "Só $n MM no ficheiro: não envio (ficheiro errado ou incompleto?)." }
  $json = $sb.ToString()
  # dados iguais ao último envio (a exportação semanal da SAP tem sempre data nova): não envia
  $hash = [BitConverter]::ToString((New-Object Security.Cryptography.SHA256Managed).ComputeHash([Text.Encoding]::UTF8.GetBytes($json))).Replace('-', '')
  $EHS = Join-Path $FlowDir 'sap_hash.txt'
  if (-not $Teste -and -not $Forcar -and (Test-Path -LiteralPath $EHS) -and ((Get-Content -LiteralPath $EHS -Raw).Trim() -eq $hash)) { Set-Content -LiteralPath $EST -Value $marca -NoNewline -Encoding UTF8; Log "Sem alterações nos $n MM: nada enviado."; exit 0 }

  # ---------- enviar (gzip + base64, partes < 900 KB) ----------
  if ($Teste) { $tj = Join-Path $FlowDir 'sap_teste.json'; [IO.File]::WriteAllText($tj, $json, (New-Object Text.UTF8Encoding($false))); Write-Host ("TESTE  {0} MM. Colunas: {1}. Resultado em {2}" -f $n, $usadas, $tj); exit 0 }
  $raw = [Text.Encoding]::UTF8.GetBytes($json); $ms = New-Object IO.MemoryStream
  $gz = New-Object IO.Compression.GZipStream($ms, [IO.Compression.CompressionLevel]::Optimal); $gz.Write($raw, 0, $raw.Length); $gz.Close()
  $b64 = [Convert]::ToBase64String($ms.ToArray()); $PARTE = 900000; $partes = [math]::Ceiling($b64.Length / $PARTE); $ver = (Get-Date).ToUniversalTime().ToString('o')
  $c = Get-FlowCfg; $tok = Get-FlowToken $c; if (-not $tok) { throw 'Sem conta do FLOW guardada: corra agendar_sap.ps1.' }
  $H = @{ Authorization = "Bearer $tok" }; $URL = "https://firestore.googleapis.com/v1/projects/$($c.PROJ)/databases/(default)/documents/$($c.PRE)hist/"
  for ($i = 0; $i -lt $partes; $i++) {
    $body = @{ fields = @{ nome = @{ stringValue = 'sap' }; parte = @{ integerValue = "$i" }; v = @{ stringValue = $ver }; gz = @{ stringValue = $b64.Substring($i * $PARTE, [math]::Min($PARTE, $b64.Length - $i * $PARTE)) } } } | ConvertTo-Json -Depth 5 -Compress
    Invoke-RestMethod -Method Patch -Uri ($URL + 'sap_p' + $i) -Headers $H -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body)) | Out-Null }
  $meta = @{ fields = @{ sap = @{ mapValue = @{ fields = @{ v = @{ stringValue = $ver }; partes = @{ integerValue = "$partes" }; bytes = @{ integerValue = "$($raw.Length)" }; ficheiro = @{ stringValue = $f.Name } } } } } } | ConvertTo-Json -Depth 8 -Compress
  Invoke-RestMethod -Method Patch -Uri ($URL + 'meta?updateMask.fieldPaths=sap') -Headers $H -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($meta)) | Out-Null
  Set-Content -LiteralPath $EST -Value $marca -NoNewline -Encoding UTF8
  Set-Content -LiteralPath $EHS -Value $hash -NoNewline -Encoding UTF8
  Log ("OK  {0}: {1} MM, {2:N1} MB -> {3} parte(s). Colunas: {4}" -f $f.Name, $n, ($raw.Length / 1MB), $partes, $usadas)
} catch { Log ('ERRO  ' + $_.Exception.Message); exit 1 }
