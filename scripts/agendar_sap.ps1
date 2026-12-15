# Cria (ou substitui) a tarefa do Windows que leva os dados dos MM da SAP para o FLOW (atualizar_sap.ps1 -SAP, na mesma pasta).
# Todos os dias às 9h30 e às 18h30 (João 15/12/2026; o PC fica ligado ao fim do dia): exporta da SAP a classificação de todos os MM (exportar_sap.vbs, IH09 > classes),
# lê o ficheiro e envia para o FLOW só se os dados mudaram. Demora ~5 minutos.
# Precisa, à hora marcada: PC ligado, sessão do Windows aberta, SAP Logon aberto e com sessão iniciada (o script abre e fecha uma sessão SAP própria).
# Se a SAP não estiver aberta, a tarefa falha (fica no log) e volta a tentar na vez seguinte; pode correr-se à mão:
#   powershell -ExecutionPolicy Bypass -File atualizar_sap.ps1 -SAP
# Correr uma vez, com a conta do Windows de quem fica com a tarefa:
#   powershell -ExecutionPolicy Bypass -File agendar_sap.ps1 [-Hora 09:30,18:30] [-Pasta "<pasta do ficheiro exportado>"] [-NovaConta]
# Pede a conta do FLOW (master) só se ainda não houver (ou com -NovaConta) e guarda-a cifrada (ver flow_login.ps1). Registo em %LOCALAPPDATA%\FLOW\sap.log.
# Para remover:  Unregister-ScheduledTask -TaskName 'FLOW - dados SAP' -Confirm:$false
param(
  [string]$Pasta = (Join-Path $env:LOCALAPPDATA 'FLOW\sap'),
  [string[]]$Hora = @('09:30', '18:30'),
  [switch]$NovaConta
)
$script = Join-Path $PSScriptRoot 'atualizar_sap.ps1'
if (-not (Test-Path $script)) { Write-Error "Falta $script" }
New-Item -ItemType Directory -Force $Pasta | Out-Null
. (Join-Path $PSScriptRoot 'flow_login.ps1')
if ($NovaConta -or -not (Test-Path -LiteralPath $FlowConta)) { Set-FlowConta }
$c = Get-FlowCfg; try { if (Get-FlowToken $c) { Write-Host 'Sessão no FLOW: OK' } } catch { Write-Error ('A conta do FLOW não entrou: ' + $_.Exception.Message) }
$acao = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`" -SAP -Pasta `"$Pasta`"" -WorkingDirectory $PSScriptRoot
$quando = @($Hora | ForEach-Object { New-ScheduledTaskTrigger -Daily -At $_ })
# só com a sessão do Windows aberta (o SAP GUI precisa do ambiente de trabalho); se o PC estava desligado, corre quando puder
$quem = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive
$opcoes = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 45) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'FLOW - dados SAP' -Action $acao -Trigger $quando -Principal $quem -Settings $opcoes -Force `
  -Description ('Todos os dias às ' + ($Hora -join ' e ') + ': exporta da SAP a classificação dos MM (IH09) e envia para o FLOW se mudou.') | Select-Object TaskName, State
Write-Host "Tarefa marcada: todos os dias às $($Hora -join ' e '). Ficheiro em $Pasta. Registo em $FlowDir\sap.log"
