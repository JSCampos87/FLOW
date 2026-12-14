' FLOW - exportar da SAP a classificação de todos os MM (classe Z_PRODUTOACABADO) para um ficheiro de texto.
' Usa o SAP GUI Scripting na sessão SAP já aberta neste PC (não guarda nem usa passwords).
' Caminho na SAP: IH09 > Classes > Z_PRODUTOACABADO > Pesquisa (F8) > Modificar layout (todas as características) > Exportar > Ficheiro local (texto com tabuladores, UTF-8).
' Só consulta: não altera nada na SAP. Abre uma sessão nova e fecha-a no fim, para não mexer no ecrã de quem está a trabalhar.
' Uso: cscript //nologo exportar_sap.vbs "<pasta>" "<ficheiro.txt>"
' Saída: código 0 = ok; 1 = erro (a mensagem vai para o ecrã / log).
Option Explicit
Dim pasta, nome, app, con, ses, n, k, g, f, fso
If WScript.Arguments.Count < 2 Then Falha "Uso: exportar_sap.vbs <pasta> <ficheiro.txt>"
pasta = WScript.Arguments(0) : nome = WScript.Arguments(1)
Set fso = CreateObject("Scripting.FileSystemObject")
If Not fso.FolderExists(pasta) Then fso.CreateFolder pasta
If fso.FileExists(fso.BuildPath(pasta, nome)) Then fso.DeleteFile fso.BuildPath(pasta, nome)

Sub Falha(msg)
  WScript.Echo "ERRO: " & msg
  On Error Resume Next
  If IsObject(ses) Then If Not ses Is Nothing Then con.CloseSession ses.Id
  WScript.Quit 1
End Sub
Sub Espera()
  Dim t : t = 0
  Do While ses.Busy And t < 600
    WScript.Sleep 500 : t = t + 1
  Loop
  WScript.Sleep 300
End Sub

On Error Resume Next
Set app = GetObject("SAPGUI").GetScriptingEngine
If Err.Number <> 0 Then Falha "o SAP Logon não está aberto (ou o scripting está desligado)."
If app.Children.Count = 0 Then Falha "não há ligação à SAP aberta: inicie sessão no SAP Logon."
Set con = app.Children(0)
If con.Children.Count = 0 Then Falha "a ligação à SAP não tem sessão iniciada."
Err.Clear

' sessão nova (até 6 por ligação)
n = con.Children.Count
con.Children(0).CreateSession
If Err.Number <> 0 Then Falha "não foi possível abrir uma sessão nova (já há 6 abertas?)."
For k = 1 To 60
  WScript.Sleep 250
  If con.Children.Count > n Then Exit For
Next
If con.Children.Count <= n Then Falha "a sessão nova não abriu."
Set ses = con.Children(con.Children.Count - 1)
WScript.Sleep 800
Err.Clear

' IH09 > Classes > Z_PRODUTOACABADO > F8
ses.StartTransaction "IH09" : Espera
ses.FindById("wnd[0]/usr/btn%PF03015_1000").Press : Espera
ses.FindById("wnd[0]/usr/subCLASS_AND_ECM:SAPLCLSD:0210/ctxtCLSELINPUT-CLASS").Text = "Z_PRODUTOACABADO"
ses.FindById("wnd[0]/usr/subCLASS_AND_ECM:SAPLCLSD:0210/ctxtCLSELINPUT-KLART").Text = "001"
ses.FindById("wnd[0]").SendVKey 0 : Espera
ses.FindById("wnd[0]/tbar[1]/btn[8]").Press : Espera
If Err.Number <> 0 Then Falha "pesquisa na classe: " & Err.Description & " | " & ses.FindById("wnd[0]/sbar").Text
Set g = ses.FindById("wnd[0]/shellcont[1]/shell")
If Err.Number <> 0 Then Falha "a lista de materiais não apareceu: " & ses.FindById("wnd[0]/sbar").Text
If g.RowCount < 1000 Then Falha "só " & g.RowCount & " materiais na lista."

' todas as características como colunas
g.PressToolbarButton "SEL_CHARAC" : Espera
Set f = ses.FindById("wnd[1]/usr/tabsG_TS_ALV/tabpALV_M_R1/ssubSUB_DYN0510:SAPLSKBH:0620/cntlCONTAINER1_LAYO/shellcont/shell")
If Err.Number = 0 Then
  If f.RowCount > 0 Then
    f.SelectedRows = "0-" & (f.RowCount - 1)
    ses.FindById("wnd[1]/usr/tabsG_TS_ALV/tabpALV_M_R1/ssubSUB_DYN0510:SAPLSKBH:0620/btnAPP_WL_SING").Press : Espera
  End If
End If
Err.Clear
ses.FindById("wnd[1]/tbar[0]/btn[0]").Press : Espera
If Err.Number <> 0 Then Falha "modificar layout: " & Err.Description

' exportar: ficheiro local, texto com tabuladores, UTF-8 (4110)
Set g = ses.FindById("wnd[0]/shellcont[1]/shell")
g.PressToolbarContextButton "&MB_EXPORT"
g.SelectContextMenuItem "&PC" : Espera
ses.FindById("wnd[1]/usr/subSUBSCREEN_STEPLOOP:SAPLSPO5:0150/sub:SAPLSPO5:0150/radSPOPLI-SELFLAG[1,0]").Select
ses.FindById("wnd[1]/tbar[0]/btn[0]").Press : Espera
ses.FindById("wnd[1]/usr/ctxtDY_PATH").Text = pasta
ses.FindById("wnd[1]/usr/ctxtDY_FILENAME").Text = nome
ses.FindById("wnd[1]/usr/ctxtDY_FILE_ENCODING").Text = "4110"
ses.FindById("wnd[1]/tbar[0]/btn[0]").Press : Espera
If Err.Number <> 0 Then Falha "exportar: " & Err.Description
For k = 1 To 120
  If fso.FileExists(fso.BuildPath(pasta, nome)) Then Exit For
  WScript.Sleep 500
Next
If Not fso.FileExists(fso.BuildPath(pasta, nome)) Then Falha "o ficheiro não foi gravado: " & ses.FindById("wnd[0]/sbar").Text
WScript.Echo "OK " & g.RowCount & " materiais | " & ses.FindById("wnd[0]/sbar").Text
con.CloseSession ses.Id
WScript.Quit 0
