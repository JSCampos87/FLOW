# Preparação › MM novo: lê as bases de dados anuais de produção (BD!_AAAA.xlsx) e junta no FLOW os MM já produzidos.
# Corre-se uma vez (e quando houver uma BD nova); as semanas seguintes de 2026 entram sozinhas pelo kpi_fiori.mjs.
# Uso: .\mm_produzidos.ps1 "…\BD!2024Final.xlsx" "…\BD!_2025.xlsx" "…\BD!_2026.xlsx"
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'flow_login.ps1')
if (-not (Test-Path -LiteralPath $FlowConta)) { throw 'Sem conta do FLOW guardada neste PC: corra . .\flow_login.ps1; Set-FlowConta' }
$c = Import-Clixml -LiteralPath $FlowConta
$b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR(($c.pass | ConvertTo-SecureString))
try {
  $env:FLOW_EMAIL = $c.email; $env:FLOW_PASS = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)
  & node --max-old-space-size=8000 (Join-Path $PSScriptRoot 'mm_produzidos.mjs') @args --enviar
} finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b); $env:FLOW_PASS = $null }
