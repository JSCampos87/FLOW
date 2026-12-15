' Lê da SAP (XD03, só visualização) o nome e a localidade de cada cliente da lista, numa sessão nova que fecha no fim.
' Uso: cscript //nologo ler_clientes.vbs lista.txt saida.txt   (lista: um n.º de cliente por linha; saída UTF-16: n.º<TAB>nome<TAB>localidade<TAB>mensagem)
' Chamado por atualizar_sap.ps1 -SAP para os números novos. Sem autorização para SE16N/VD03/FD03: a XD03 é a que funciona (15/12/2026).
Option Explicit
Dim app, con, ses, n, k, fso, fin, fout, c, nome, ort, w
On Error Resume Next
Set app = GetObject("SAPGUI").GetScriptingEngine
Set con = app.Children(0)
n = con.Children.Count
con.Children(0).CreateSession
For k = 1 To 80
  WScript.Sleep 250
  If con.Children.Count > n Then Exit For
Next
If con.Children.Count <= n Then WScript.Echo "sem sessao nova" : WScript.Quit 1
Set ses = con.Children(con.Children.Count - 1)
WScript.Sleep 800
Set fso = CreateObject("Scripting.FileSystemObject")
Set fin = fso.OpenTextFile(WScript.Arguments(0), 1)
Set fout = fso.CreateTextFile(WScript.Arguments(1), True, True)
Sub Espera()
  Dim j : For j = 1 To 100 : If Not ses.Busy Then Exit For
  WScript.Sleep 100 : Next
End Sub
Do While Not fin.AtEndOfStream
  c = Trim(fin.ReadLine)
  If c <> "" Then
    nome = "" : ort = ""
    ses.FindById("wnd[0]/tbar[0]/okcd").Text = "/nXD03"
    ses.FindById("wnd[0]").SendVKey 0 : Espera
    ses.FindById("wnd[1]/usr/ctxtRF02D-KUNNR").Text = c
    ses.FindById("wnd[1]/usr/ctxtRF02D-BUKRS").Text = ""
    ses.FindById("wnd[1]").SendVKey 0 : Espera
    If ses.ActiveWindow.Name = "wnd[0]" Then
      nome = ses.FindById("wnd[0]/usr/subSUBKOPF:SAPMF02D:7001/txtINT_KNA1-NAME1").Text
      ort = ses.FindById("wnd[0]/usr/subSUBKOPF:SAPMF02D:7001/txtINT_KNA1-ORT01").Text
    Else
      nome = "" : ses.ActiveWindow.Close : Espera
    End If
    fout.WriteLine c & vbTab & nome & vbTab & ort & vbTab & ses.FindById("wnd[0]/sbar").Text
    Err.Clear
  End If
Loop
fout.Close
con.CloseSession ses.Id
WScript.Echo "OK"
