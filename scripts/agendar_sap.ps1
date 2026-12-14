# Cria (ou substitui) a tarefa do Windows que leva os dados dos MM da SAP para o FLOW (atualizar_sap.ps1 -SAP, na mesma pasta).
# Duas vezes por semana (segunda e quinta, João 14/12/2026): exporta da SAP a classificação de todos os MM (exportar_sap.vbs, IH09 > classe Z_PRODUTOACABADO),
# lê o ficheiro e envia para o FLOW só se os dados mudaram. Demora ~5 minutos.
# Precisa, à hora marcada: PC ligado, sessão do Windows aberta, SAP Logon aberto e com sessão iniciada (o script abre e fecha uma sessão SAP própria).
# Se a SAP não estiver aberta, a tarefa falha (fica no log) e volta a tentar na vez seguinte; pode correr-se à mão:
#   powershell -ExecutionPolicy Bypass -File atualizar_sap.ps1 -SAP
# Correr uma vez, com a conta do Windows de quem fica com a tarefa:
#   powershell -ExecutionPolicy Bypass -File agendar_sap.ps1 [-Dia Monday,Thursday] [-Hora 08:00] [-Pasta "<pasta do ficheiro exportado>"]
# Pede a conta do FLOW (master) uma vez e guarda-a cifrada (ver flow_login.ps1). Registo em %LOCALAPPDATA%\FLOW\sap.log.
# Para remover:  Unregister-ScheduledTask -TaskName 'FLOW - dados SAP' -Confirm:$false
param(
  [string]$Pasta = (Join-Path $env:LOCALAPPDATA 'FLOW\sap'),
  [ValidateSet('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday')][string[]]$Dia = @('Monday', 'Thursday'),
  [string]$Hora = '08:00'
)
$script = Join-Path $PSScriptRoot 'atualizar_sap.ps1'
if (-not (Test-Path $script)) { Write-Error "Falta $script" }
New-Item -ItemType Directory -Force $Pasta | Out-Null
. (Join-Path $PSScriptRoot 'flow_login.ps1')
if (-not (Test-Path -LiteralPath $FlowConta) -or (Read-Host 'Já há uma conta do FLOW guardada. Substituir? (s/N)') -match '^s') { Set-FlowConta }
$c = Get-FlowCfg; try { if (Get-FlowToken $c) { Write-Host 'Sessão no FLOW: OK' } } catch { Write-Error ('A conta do FLOW não entrou: ' + $_.Exception.Message) }
$acao = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`" -SAP -Pasta `"$Pasta`"" -WorkingDirectory $PSScriptRoot
$quando = New-ScheduledTaskTrigger -Weekly -DaysOfWeek $Dia -At $Hora
# só com a sessão do Windows aberta (o SAP GUI precisa do ambiente de trabalho); se o PC estava desligado, corre quando puder
$quem = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive
$opcoes = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'FLOW - dados SAP' -Action $acao -Trigger $quando -Principal $quem -Settings $opcoes -Force `
  -Description 'Segunda e quinta: exporta da SAP a classificação dos MM (IH09) e envia para o FLOW se mudou.' | Select-Object TaskName, State
Write-Host "Tarefa marcada: $Dia às $Hora. Ficheiro em $Pasta. Registo em $FlowDir\sap.log"
