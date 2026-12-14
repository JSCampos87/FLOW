# Cria (ou substitui) a tarefa do Windows que leva os dados do SAP para o FLOW (atualizar_sap.ps1, na mesma pasta).
# Corre de hora a hora, mas só envia quando aparece um Excel novo na pasta (é rápido quando não há nada).
# Correr uma vez, no PC que tem a pasta sincronizada no OneDrive, com a conta do Windows de quem vai ficar com a tarefa:
#   powershell -ExecutionPolicy Bypass -File agendar_sap.ps1 [-Pasta "<pasta onde fica o Excel do SAP>"]
# Pede a conta do FLOW (master) uma vez e guarda-a cifrada (ver flow_login.ps1). Registo em %LOCALAPPDATA%\FLOW\sap.log.
# Para remover:  Unregister-ScheduledTask -TaskName 'FLOW - dados SAP' -Confirm:$false
param([string]$Pasta = (Join-Path $env:USERPROFILE 'Hinojosa Packaging Group\FLOW - SAP'))
$script = Join-Path $PSScriptRoot 'atualizar_sap.ps1'
if (-not (Test-Path $script)) { Write-Error "Falta $script" }
if (-not (Test-Path -LiteralPath $Pasta)) { Write-Warning "A pasta ainda não existe: $Pasta (crie-a ou indique outra com -Pasta)" }
. (Join-Path $PSScriptRoot 'flow_login.ps1')
if (-not (Test-Path -LiteralPath $FlowConta) -or (Read-Host 'Já há uma conta do FLOW guardada. Substituir? (s/N)') -match '^s') { Set-FlowConta }
$c = Get-FlowCfg; try { if (Get-FlowToken $c) { Write-Host 'Sessão no FLOW: OK' } } catch { Write-Error ('A conta do FLOW não entrou: ' + $_.Exception.Message) }
$acao = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`" -Pasta `"$Pasta`"" -WorkingDirectory $PSScriptRoot
$quando = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Hours 1)
$opcoes = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 20) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'FLOW - dados SAP' -Action $acao -Trigger $quando -Settings $opcoes -Force `
  -Description 'Leva o Excel mais recente do SAP (classificação: paletes, maços, cortante…) para o FLOW quando muda.' | Select-Object TaskName, State
