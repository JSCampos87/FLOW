# Publica o site do FLOW no Firebase Hosting (projeto pcv-ferramentas): https://pcv-ferramentas.web.app
#
# Segurança: a pasta do FLOW tem dados da empresa fora do Git (data/, Segurança/, PDCA/, Excel...). Por isso NÃO se publica a pasta:
# copiam-se só os ficheiros do site que estão no Git (index.html, sw.js, manifest, css/, js/, img/, assets/) para
# %LOCALAPPDATA%\FLOW\site e publica-se essa cópia. Nada de data/, docs/ ou scripts/.
#
# Uso:  .\publicar_firebase.ps1            (precisa de "firebase login" feito uma vez neste PC)
# Também corre sozinho no fim de cada resposta do Claude (hook auto-push.ps1), depois do push para o GitHub.
param([string]$Projeto = 'pcv-ferramentas')
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$site = Join-Path $env:LOCALAPPDATA 'FLOW\site'

$permitidos = '^(index\.html|sw\.js|manifest\.webmanifest|(css|js|img|assets)/.+)$'
$ficheiros = @(git -C $repo -c core.quotepath=false ls-files | Where-Object { $_ -match $permitidos })
if (-not $ficheiros.Count) { throw 'Não encontrei os ficheiros do site no Git.' }

if (Test-Path -LiteralPath $site) { Remove-Item -LiteralPath $site -Recurse -Force }
New-Item -ItemType Directory -Force (Join-Path $site 'public') | Out-Null
foreach ($f in $ficheiros) {
  $dest = Join-Path $site ('public/' + $f)
  New-Item -ItemType Directory -Force (Split-Path -Parent $dest) | Out-Null
  Copy-Item -LiteralPath (Join-Path $repo $f) -Destination $dest
}

# index.html e sw.js sem cache longa (abre sempre a versão nova); o resto com cache curta
@'
{
  "hosting": {
    "public": "public",
    "cleanUrls": false,
    "headers": [
      { "source": "**/*.@(js|css|html|webmanifest)", "headers": [{ "key": "Cache-Control", "value": "no-cache" }] },
      { "source": "**/*.@(png|jpg|jpeg|svg|webp|ico)", "headers": [{ "key": "Cache-Control", "value": "public, max-age=86400" }] }
    ]
  }
}
'@ | Set-Content -LiteralPath (Join-Path $site 'firebase.json') -Encoding UTF8

Push-Location $site
try {
  $out = & firebase deploy --only hosting --project $Projeto --non-interactive 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) { throw ('firebase deploy falhou: ' + $out.Trim()) }
  Write-Host ("Publicado no Firebase: {0} ficheiros · https://{1}.web.app" -f $ficheiros.Count, $Projeto)
} finally { Pop-Location }
