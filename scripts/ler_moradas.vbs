' Lê da SAP (XD03, só visualização) a morada de cada cliente e os seus recebedores de mercadoria (funções do parceiro RM/WE),
' e depois a morada de cada recebedor. Numa sessão nova que fecha no fim. Não lê telefones nem e-mails.
' Uso: cscript //nologo ler_moradas.vbs lista.txt saida.txt
'   lista: um n.º de cliente por linha
'   saída (UTF-16): C<TAB>n.º<TAB>nome<TAB>rua<TAB>cp<TAB>cidade<TAB>país   (morada)
'                   P<TAB>cliente<TAB>recebedor                              (local de entrega do cliente)
'                   E<TAB>n.º<TAB>mensagem                                   (não lido)
Option Explicit
Dim app, con, ses, n, k, fso, fin, fout, fila, feitos, c, i, so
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
Set fila = CreateObject("Scripting.Dictionary")   ' n.º -> 1 = cliente (lê parceiros), 0 = só morada
Set feitos = CreateObject("Scripting.Dictionary")
Do While Not fin.AtEndOfStream
  c = Trim(fin.ReadLine)
  If c <> "" And Not fila.Exists(c) Then fila.Add c, 1
Loop
fin.Close

Sub Espera()
  Dim j : For j = 1 To 150 : If Not ses.Busy Then Exit For
  WScript.Sleep 100 : Next
End Sub
' procura um campo pelo nome em todo o ecrã (o caminho muda com o país e o ecrã)
Function Acha(o, nome)
  Dim x, r
  Set Acha = Nothing
  On Error Resume Next
  If o.Name = nome And o.Type <> "GuiLabel" Then Set Acha = o : Exit Function
  If o.ContainerType Then
    For Each x In o.Children
      Set r = Acha(x, nome)
      If Not r Is Nothing Then Set Acha = r : Exit Function
    Next
  End If
End Function
Function Txt(nome)
  Dim o : Txt = ""
  On Error Resume Next
  Set o = Acha(ses.FindById("wnd[0]/usr"), nome)
  If Not o Is Nothing Then Txt = Replace(Replace(Trim(o.Text), vbTab, " "), vbCr, " ")
End Function
Sub Fecha()
  On Error Resume Next
  Do While ses.ActiveWindow.Name <> "wnd[0]"
    ses.ActiveWindow.Close : Espera
  Loop
End Sub
' abre a XD03 (área de vendas vazia = só dados gerais); devolve True se chegou ao ecrã do cliente
Function Abre(cod, vk, vt, sp)
  On Error Resume Next
  Abre = False
  ses.FindById("wnd[0]/tbar[0]/okcd").Text = "/nXD03"
  ses.FindById("wnd[0]").SendVKey 0 : Espera
  ses.FindById("wnd[1]/usr/ctxtRF02D-KUNNR").Text = cod
  ses.FindById("wnd[1]/usr/ctxtRF02D-BUKRS").Text = ""
  ses.FindById("wnd[1]/usr/ctxtRF02D-VKORG").Text = vk
  ses.FindById("wnd[1]/usr/ctxtRF02D-VTWEG").Text = vt
  ses.FindById("wnd[1]/usr/ctxtRF02D-SPART").Text = sp
  ses.FindById("wnd[1]").SendVKey 0 : Espera
  If ses.ActiveWindow.Name = "wnd[0]" Then Abre = (Txt("RF02D-KUNNR") <> "") Else Fecha
  Err.Clear
End Function
' áreas de vendas do cliente: "1000|00|00" …
Function Areas(cod)
  Dim r, t, a, s
  On Error Resume Next
  a = ""
  ses.FindById("wnd[0]/tbar[0]/okcd").Text = "/nXD03"
  ses.FindById("wnd[0]").SendVKey 0 : Espera
  ses.FindById("wnd[1]/usr/ctxtRF02D-KUNNR").Text = cod
  ses.FindById("wnd[1]/usr/btnBUTTON2").Press : Espera
  If ses.ActiveWindow.Name = "wnd[2]" Then
    Set t = ses.FindById("wnd[2]/usr/tblSAPMF02DTCTRL_KUNDENVERTRIEB")
    For r = 0 To t.VisibleRowCount - 1
      Err.Clear
      s = t.GetCell(r, 0).Text
      If Err.Number <> 0 Or Trim(s) = "" Then Exit For
      a = a & s & "|" & t.GetCell(r, 2).Text & "|" & t.GetCell(r, 4).Text & ";"
    Next
  End If
  Fecha
  Err.Clear
  Areas = a
End Function
Sub Parceiros(cod)
  Dim t, r, pv, nr, pos, pag, vis
  On Error Resume Next
  ses.FindById("wnd[0]/tbar[1]/btn[27]").Press : Espera
  Acha(ses.FindById("wnd[0]/usr"), "tabpTAB05").Select : Espera
  For pag = 0 To 9
    Set t = Acha(ses.FindById("wnd[0]/usr"), "SAPMF02DTCTRL_PARTNERROLLEN")
    If t Is Nothing Then Exit Sub
    vis = t.VisibleRowCount
    For r = 0 To vis - 1
      Err.Clear
      pv = UCase(Trim(t.GetCell(r, 0).Text)) : nr = Trim(t.GetCell(r, 2).Text)
      If Err.Number <> 0 Or pv = "" Then Exit Sub
      If (pv = "RM" Or pv = "WE") And nr <> "" Then
        nr = CStr(nr)
        fout.WriteLine "P" & vbTab & cod & vbTab & nr
        If Not fila.Exists(nr) Then fila.Add nr, 0
      End If
    Next
    pos = t.VerticalScrollbar.Position
    If pos + vis > t.VerticalScrollbar.Maximum Then Exit Sub
    t.VerticalScrollbar.Position = pos + vis : Espera
  Next
End Sub

i = 0
Do While i < fila.Count
  c = fila.Keys()(i) : so = (fila(c) = 0)
  i = i + 1
  If Not feitos.Exists(c) Then
    feitos.Add c, 1
    Dim ar, a, p
    ar = "" : If Not so Then ar = Areas(c)
    ' morada do recebedor da mercadoria (o próprio cliente também pode ser recebedor)
    If Abre(c, "", "", "") Then
      fout.WriteLine "C" & vbTab & c & vbTab & Txt("ADDR1_DATA-NAME1") & vbTab & Trim(Txt("ADDR1_DATA-STREET") & " " & Txt("ADDR1_DATA-HOUSE_NUM1")) & vbTab & Txt("ADDR1_DATA-POST_CODE1") & vbTab & Txt("ADDR1_DATA-CITY1") & vbTab & Txt("ADDR1_DATA-COUNTRY")
    Else
      fout.WriteLine "E" & vbTab & c & vbTab & ses.FindById("wnd[0]/sbar").Text
    End If
    ' recebedores da mercadoria (RM) de cada área de vendas
    For Each a In Split(ar, ";")
      If a <> "" Then
        p = Split(a, "|")
        If Abre(c, p(0), p(1), p(2)) Then Parceiros c
      End If
    Next
  End If
Loop
fout.Close
ses.FindById("wnd[0]/tbar[0]/okcd").Text = "/n"
ses.FindById("wnd[0]").SendVKey 0
con.CloseSession ses.Id
WScript.Echo "OK " & feitos.Count
