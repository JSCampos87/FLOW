# Publica o FLOW e as apps embutidas no Firebase Hosting (projeto pcv-ferramentas), tudo no mesmo site:
#   https://flow-graphicsleader.web.app/              FLOW
#   https://flow-graphicsleader.web.app/pcv/          PCV Gestão de Ferramentas  (github.com/JSCampos87/PCV-GESTAO-DE-FERRAMENTAS)
#   https://flow-graphicsleader.web.app/auditorias/   Auditorias PCM             (github.com/JSCampos87/auditorias-pcm)
#   https://flow-graphicsleader.web.app/contador/     Contador de Folhas         (github.com/jscampos87/Contador-de-Folhas)
# O site antigo do projeto (https://pcv-ferramentas.web.app) redireciona para o novo.
#
# Segurança: a pasta do FLOW tem dados da empresa fora do Git (data/, Segurança/, PDCA/, Excel...). Por isso NÃO se publica a pasta:
# copiam-se só os ficheiros do site que estão no Git (index.html, sw.js, manifest, css/, js/, img/, assets/) para
# %LOCALAPPDATA%\FLOW\site e publica-se essa cópia. As apps vêm do GitHub (o que já está publicado e é público), sem documentação nem scripts.
#
# Uso:  .\publicar_firebase.ps1            (precisa de "firebase login" feito uma vez neste PC)
# Também corre sozinho no fim de cada resposta do Claude (hook auto-push.ps1), depois do push para o GitHub.
param([string]$Projeto = 'pcv-ferramentas', [string]$Site = 'flow-graphicsleader')
# comandos externos (git, firebase) verificam-se pelo código de saída: o stderr deles não deve parar o script
$ErrorActionPreference = 'Continue'
$repo = Split-Path -Parent $PSScriptRoot
$base = Join-Path $env:LOCALAPPDATA 'FLOW\site'
$pub = Join-Path $base 'public'

function Copiar([string]$origem, [string[]]$lista, [string]$destino) {
  foreach ($f in $lista) {
    $d = Join-Path $destino $f
    New-Item -ItemType Directory -Force (Split-Path -Parent $d) | Out-Null
    Copy-Item -LiteralPath (Join-Path $origem $f) -Destination $d -ErrorAction Stop
  }
}

if (Test-Path -LiteralPath $base) { Remove-Item -LiteralPath $base -Recurse -Force }
New-Item -ItemType Directory -Force $pub | Out-Null

# 1. FLOW (raiz)
$flow = @(git -C $repo -c core.quotepath=false ls-files | Where-Object { $_ -match '^(index\.html|sw\.js|manifest\.webmanifest|(css|js|img|assets)/.+)$' })
if (-not $flow.Count) { throw 'Não encontrei os ficheiros do site no Git.' }
Copiar $repo $flow $pub

# 2. apps embutidas: a versão que está no GitHub (clone rápido de cada vez), sem documentação, regras nem scripts
$APPS = [ordered]@{
  pcv        = 'https://github.com/JSCampos87/PCV-GESTAO-DE-FERRAMENTAS.git'
  auditorias = 'https://github.com/JSCampos87/auditorias-pcm.git'
  contador   = 'https://github.com/jscampos87/Contador-de-Folhas.git'
}
$src = Join-Path $base 'src'
$nApps = 0
foreach ($id in $APPS.Keys) {
  $dir = Join-Path $src $id
  git clone -q --depth 1 $APPS[$id] $dir 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Não consegui descarregar $id do GitHub." }
  $L = @(git -C $dir -c core.quotepath=false ls-files | Where-Object { $_ -notmatch '(^|/)(README|LEIA-ME)[^/]*$|\.(md|gs|ps1|py|mjs)$|^firestore\.rules$|^\.github/' })
  Copiar $dir $L (Join-Path $pub $id)
  $nApps += $L.Count
}

# 3. site antigo do projeto: leva ao novo
$red = Join-Path $base 'redir'
New-Item -ItemType Directory -Force $red | Out-Null
"<!DOCTYPE html><meta charset=`"utf-8`"><script>location.replace('https://$Site.web.app/'+location.search+location.hash)</script><a href=`"https://$Site.web.app/`">FLOW</a>" |
  Set-Content -LiteralPath (Join-Path $red 'index.html') -Encoding UTF8

# index.html e sw.js sem cache longa (abre sempre a versão nova); imagens com cache de 1 dia
@"
{
  "hosting": [
    {
      "site": "$Site",
      "public": "public",
      "headers": [
        { "source": "**/*.@(js|css|html|json|webmanifest)", "headers": [{ "key": "Cache-Control", "value": "no-cache" }] },
        { "source": "**/*.@(png|jpg|jpeg|svg|webp|ico)", "headers": [{ "key": "Cache-Control", "value": "public, max-age=86400" }] }
      ]
    },
    {
      "site": "$Projeto",
      "public": "redir",
      "rewrites": [{ "source": "**", "destination": "/index.html" }]
    }
  ]
}
"@ | Set-Content -LiteralPath (Join-Path $base 'firebase.json') -Encoding UTF8
Remove-Item -LiteralPath $src -Recurse -Force

Push-Location $base
try {
  $out = & firebase deploy --only hosting --project $Projeto --non-interactive 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) { throw ('firebase deploy falhou: ' + $out.Trim()) }
  Write-Host ("Publicado no Firebase: FLOW ({0} ficheiros) + apps ({1} ficheiros) · https://{2}.web.app" -f $flow.Count, $nApps, $Site)
} finally { Pop-Location }
