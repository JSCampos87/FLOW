' FLOW - exportar da SAP a classificação dos materiais (uma classe de cada vez) para ficheiros de texto.
' Usa o SAP GUI Scripting na sessão SAP já aberta neste PC (não guarda nem usa passwords).
' Caminho na SAP: IH09 > Classes > <classe> > Pesquisa (F8) > Modificar layout (todas as características) > Exportar > Ficheiro local (texto com tabuladores, UTF-8).
' Só consulta: não altera nada na SAP. Abre uma sessão nova e fecha-a no fim, para não mexer no ecrã de quem está a trabalhar.
' Uso: cscript //nologo exportar_sap.vbs "<pasta>" "Z_PRODUTOACABADO,Z_CARTOLINAS,..."
' Grava <pasta>\mm_<CLASSE>.txt por classe. Saída: 0 = pelo menos uma classe exportada; 1 = erro.
Option Explicit
Dim pasta, classes, app, con, ses, n, k, fso, cl, ok, nok
If WScript.Arguments.Count < 2 Then Falha "Uso: exportar_sap.vbs <pasta> <classe1,classe2,...>"
pasta = WScript.Arguments(0) : classes = Split(WScript.Arguments(1), ",")
Set fso = CreateObject("Scripting.FileSystemObject")
If Not fso.FolderExists(pasta) Then fso.CreateFolder pasta

Sub Falha(msg)
  WScript.Echo "ERRO: " & msg
  On Error Resume Next
  If IsObject(ses) Then con.CloseSession ses.Id
  WScript.Quit 1
End Sub
Sub Espera()
  Dim t : t = 0
  Do While ses.Busy And t < 1200
    WScript.Sleep 500 : t = t + 1
  Loop
  WScript.Sleep 300
End Sub
Function Barra()
  On Error Resume Next
  Barra = "" : Barra = ses.FindById("wnd[0]/sbar").Text
End Function

' exporta uma classe; devolve "" se correu bem, senão a mensagem de erro
Function Exportar(classe)
  Dim g, f, nome, cf
  On Error Resume Next
  Err.Clear
  nome = "mm_" & classe & ".txt"
  If fso.FileExists(fso.BuildPath(pasta, nome)) Then fso.DeleteFile fso.BuildPath(pasta, nome)
  ses.StartTransaction "IH09" : Espera
  ses.FindById("wnd[0]/usr/btn%PF03015_1000").Press : Espera
  ' a área da classe pode vir comprimida (lembra-se da última pesquisa): expandir
  Set cf = Nothing : Set cf = ses.FindById("wnd[0]/usr/subCLASS_AND_ECM:SAPLCLSD:0210/ctxtCLSELINPUT-CLASS", False)
  If cf Is Nothing Then
    Err.Clear
    ses.FindById("wnd[0]/usr/subCLASS_AND_ECM:SAPLCLSD:0210/btnCLSELINPUT-COMPRESS_CLASS").Press : Espera
    Set cf = ses.FindById("wnd[0]/usr/subCLASS_AND_ECM:SAPLCLSD:0210/ctxtCLSELINPUT-CLASS", False)
  End If
  If cf Is Nothing Then Exportar = "campo da classe não encontrado" : Exit Function
  cf.Text = classe
  ses.FindById("wnd[0]/usr/subCLASS_AND_ECM:SAPLCLSD:0210/ctxtCLSELINPUT-KLART").Text = "001"
  ses.FindById("wnd[0]").SendVKey 0 : Espera
  ses.FindById("wnd[0]/tbar[1]/btn[8]").Press : Espera
  Err.Clear
  Set g = Nothing : Set g = ses.FindById("wnd[0]/shellcont[1]/shell", False)
  If g Is Nothing Then Exportar = "sem lista (" & Barra() & ")" : Exit Function
  ' todas as características como colunas
  g.PressToolbarButton "SEL_CHARAC" : Espera
  Set f = Nothing : Set f = ses.FindById("wnd[1]/usr/tabsG_TS_ALV/tabpALV_M_R1/ssubSUB_DYN0510:SAPLSKBH:0620/cntlCONTAINER1_LAYO/shellcont/shell", False)
  If Not f Is Nothing Then
    If f.RowCount > 0 Then
      f.SelectedRows = "0-" & (f.RowCount - 1)
      ses.FindById("wnd[1]/usr/tabsG_TS_ALV/tabpALV_M_R1/ssubSUB_DYN0510:SAPLSKBH:0620/btnAPP_WL_SING").Press : Espera
    End If
  End If
  Err.Clear
  ses.FindById("wnd[1]/tbar[0]/btn[0]").Press : Espera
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
  If Err.Number <> 0 Then Exportar = "exportar: " & Err.Description : Exit Function
  For k = 1 To 120
    If fso.FileExists(fso.BuildPath(pasta, nome)) Then Exit For
    WScript.Sleep 500
  Next
  If Not fso.FileExists(fso.BuildPath(pasta, nome)) Then Exportar = "ficheiro não gravado (" & Barra() & ")" : Exit Function
  WScript.Echo "OK " & classe & ": " & g.RowCount & " materiais"
  Exportar = ""
End Function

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
For k = 1 To 240
  WScript.Sleep 250
  If con.Children.Count > n Then Exit For
Next
If con.Children.Count <= n Then Falha "a sessão nova não abriu."
Set ses = con.Children(con.Children.Count - 1)
WScript.Sleep 800
Err.Clear

nok = 0
For Each cl In classes
  cl = Trim(cl)
  If cl <> "" Then
    ok = Exportar(cl)
    If ok = "" Then
      nok = nok + 1
    Else
      WScript.Echo "AVISO " & cl & ": " & ok
    End If
  End If
Next
con.CloseSession ses.Id
If nok = 0 Then WScript.Echo "ERRO: nenhuma classe exportada." : WScript.Quit 1
WScript.Quit 0
