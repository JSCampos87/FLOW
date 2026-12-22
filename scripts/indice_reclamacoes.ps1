# Corre os dois índices das pastas de reclamações (fornecedores e clientes). Agendado de hora a hora em "FLOW - índice reclamações".
$s = Join-Path $PSScriptRoot 'indice_rf.ps1'
try { & $s } catch { Write-Warning "RF: $_" }
try { & $s -Tipo FIQ } catch { Write-Warning "FIQ: $_" }
