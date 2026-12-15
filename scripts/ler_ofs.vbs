' Lê da SAP (CO03, só visualização) os dados de cada OF para a preparação da Oficina Técnica (prepress).
' Uso: cscript //nologo ler_ofs.vbs "<lista.txt>" "<saida.txt>"
'   lista.txt: um número de OF por linha.
'   saida.txt (UTF-16): linhas separadas por tabuladores
'     OF <of>                          início de uma OF
'     H  <campo> <valor>               cabeçalho (material, descricao, qtd, um, inicio, fim, estado)
'     E  <material> <descricao> <exemplares>   Nº exemplares por produto (separador "Nº Exemplares/Produto")
'     O  <op> <posto> <descricao> <qtd> <um> <inicio>
'     C  <item> <material> <descricao> <qtd> <um> <op> <deposito>
'     R  <ordem> <ordem mae> <material> <qtd> <um> <eu>   rede de ordens (ordem agrupada: mae = folhas, uma filha por modelo)
'     ERR <mensagem>
' Abre uma sessão nova da SAP já iniciada e fecha-a no fim: o ecrã do utilizador não é tocado.
Option Explicit
Dim app, con, ses, n, k, fso, fin, fout, of, linha
If WScript.Arguments.Count < 2 Then WScript.Echo "Uso: ler_ofs.vbs lista.txt saida.txt" : WScript.Quit 2
On Error Resume Next
Set app = GetObject("SAPGUI").GetScriptingEngine
If Err.Number <> 0 Then WScript.Echo "ERRO: a SAP não está aberta." : WScript.Quit 3
Set con = app.Children(0)
If Err.Number <> 0 Then WScript.Echo "ERRO: sem ligação à SAP." : WScript.Quit 3
n = con.Children.Count
con.Children(0).CreateSession
For k = 1 To 40
  WScript.Sleep 250
  If con.Children.Count > n Then Exit For
Next
Set ses = con.Children(con.Children.Count - 1)
WScript.Sleep 800
On Error GoTo 0

Set fso = CreateObject("Scripting.FileSystemObject")
Set fin = fso.OpenTextFile(WScript.Arguments(0), 1)
Set fout = fso.CreateTextFile(WScript.Arguments(1), True, True)

Function Limpa(s)
  Limpa = Trim(Replace(Replace(Replace(CStr(s), vbTab, " "), vbCr, " "), vbLf, " "))
End Function
Sub Escreve(a)
  Dim i, s : s = ""
  For i = 0 To UBound(a)
    If i > 0 Then s = s & vbTab
    s = s & Limpa(a(i))
  Next
  fout.WriteLine s
End Sub
Function Txt(id)
  On Error Resume Next
  Txt = "" : Txt = ses.FindById(id).Text
End Function

' índice das colunas de um table control pelo nome do campo (ex.: "RESBD-MATNR")
Function Colunas(tbl)
  Dim d, i, nm
  Set d = CreateObject("Scripting.Dictionary")
  On Error Resume Next
  For i = 0 To tbl.Columns.Count - 1
    nm = "" : nm = tbl.GetCell(0, i).Name
    If nm <> "" And Not d.Exists(nm) Then d.Add nm, i
  Next
  Set Colunas = d
End Function
Function Cel(tbl, cols, nome, r)
  On Error Resume Next
  Cel = ""
  If cols.Exists(nome) Then Cel = tbl.GetCell(r, cols(nome)).Text
End Function

' percorre um table control inteiro (com deslocação) e escreve uma linha por registo
Sub Tabela(idTbl, idTotal, tipo)
  Dim tbl, cols, total, vis, pos, topo, r, chave
  On Error Resume Next
  Set tbl = ses.FindById(idTbl)
  If tbl Is Nothing Then Exit Sub
  Set cols = Colunas(tbl)
  total = 0 : total = CLng(Replace(Replace(Txt(idTotal), ".", ""), " ", ""))
  If total = 0 Then total = tbl.RowCount
  vis = tbl.VisibleRowCount : If vis < 1 Then vis = 1
  pos = 0
  Do While pos < total
    topo = 0
    If pos > 0 Then
      tbl.VerticalScrollbar.Position = pos
      WScript.Sleep 300
      Set tbl = ses.FindById(idTbl)
      topo = tbl.VerticalScrollbar.Position
    End If
    ' a SAP pode deslocar menos do que se pediu (fim da tabela): saltar as linhas já lidas
    For r = 0 To vis - 1
      If topo + r >= total Then Exit For
      If topo + r >= pos Then
        If tipo = "C" Then
          chave = Cel(tbl, cols, "RESBD-MATNR", r)
          If chave <> "" Then Escreve Array("C", Cel(tbl, cols, "RESBD-POSNR", r), chave, Cel(tbl, cols, "RESBD-MATXT", r), Cel(tbl, cols, "RESBD-MENGE", r), Cel(tbl, cols, "RESBD-EINHEIT", r), Cel(tbl, cols, "RESBD-VORNR", r), Cel(tbl, cols, "RESBD-LGORT", r))
        Else
          chave = Cel(tbl, cols, "AFVGD-VORNR", r)
          If chave <> "" Then Escreve Array("O", chave, Cel(tbl, cols, "AFVGD-ARBPL", r), Cel(tbl, cols, "AFVGD-LTXA1", r), Cel(tbl, cols, "AFVGD-MGVRG", r), Cel(tbl, cols, "AFVGD-MEINH", r), Cel(tbl, cols, "AFVGD-SSAVD", r))
        End If
      End If
    Next
    pos = pos + vis
  Loop
End Sub

Sub Abrir(of)
  ses.StartTransaction "CO03"
  WScript.Sleep 300
  ses.FindById("wnd[0]/usr/ctxtCAUFVD-AUFNR").Text = of
  ses.FindById("wnd[0]/usr/radR62CLORD-FLG_KNOT").Select
End Sub

Sub LerOF(of)
  Dim P, g, r, msg
  On Error Resume Next
  fout.WriteLine "OF" & vbTab & of
  Err.Clear
  Abrir of
  ses.FindById("wnd[0]/tbar[1]/btn[18]").Press
  WScript.Sleep 600
  If InStr(ses.FindById("wnd[0]").Text, "1ª tela") > 0 Or Err.Number <> 0 Then
    msg = ses.FindById("wnd[0]/sbar").Text
    If msg = "" Then msg = "OF não encontrada na SAP."
    Escreve Array("ERR", msg)
    Exit Sub
  End If
  Escreve Array("H", "material", Txt("wnd[0]/usr/ctxtCAUFVD-MATNR"))
  Escreve Array("H", "descricao", Txt("wnd[0]/usr/txtCAUFVD-MATXT"))
  Escreve Array("H", "estado", Txt("wnd[0]/usr/txtCAUFVD-STTXT"))
  P = "wnd[0]/usr/tabsTABSTRIP_0115/tabpKOZE/ssubSUBSCR_0115:SAPLCOKO1:0120/"
  Escreve Array("H", "qtd", Txt(P & "txtCAUFVD-GAMNG"))
  Escreve Array("H", "um", Txt(P & "ctxtCAUFVD-GMEIN"))
  Escreve Array("H", "inicio", Txt(P & "ctxtCAUFVD-GSTRP"))
  Escreve Array("H", "fim", Txt(P & "ctxtCAUFVD-GLTRP"))
  ' Nº exemplares por produto (folha combinada: um produto por linha)
  Err.Clear
  ses.FindById("wnd[0]/usr/tabsTABSTRIP_0115/tabp+COI").Select
  WScript.Sleep 400
  Set g = Nothing
  Set g = ses.FindById("wnd[0]/usr/tabsTABSTRIP_0115/tabp+COI/ssubSUBSCR_0115:SAPLCOKO1:0900/subSSCR115:SAPLXCO1:0100/cntlCONTAINER/shellcont/shell")
  If Not g Is Nothing Then
    For r = 0 To g.RowCount - 1
      Escreve Array("E", g.GetCellValue(r, "MATNR"), g.GetCellValue(r, "MAKTX"), g.GetCellValue(r, "QUANT"))
    Next
  End If
  ' operações
  Err.Clear
  Abrir of
  ses.FindById("wnd[0]/tbar[1]/btn[5]").Press
  WScript.Sleep 500
  Tabela "wnd[0]/usr/tblSAPLCOVGTCTRL_0100", "wnd[0]/usr/txtRC27X-ENTRIES", "O"
  ' componentes
  Err.Clear
  Abrir of
  ses.FindById("wnd[0]/tbar[1]/btn[6]").Press
  WScript.Sleep 600
  Tabela "wnd[0]/usr/tblSAPLCOMKTCTRL_0120", "wnd[0]/usr/txtRC27X-ENTRIES", "C"
  Rede of
End Sub

' Ir para > Rede de ordens: na ordem agrupada a OF mae tem as folhas e cada OF filha um modelo (exemplares = qtd filha / folhas)
Function SemZeros(x)
  SemZeros = x
  If IsNumeric(x) And x <> "" Then SemZeros = CStr(CDbl(x))
End Function
Function IIf(c, a, b)
  If c Then IIf = a Else IIf = b
End Function
Sub Rede(of)
  Dim t, keys, i, k
  On Error Resume Next
  Err.Clear
  Abrir of
  ses.FindById("wnd[0]/tbar[1]/btn[18]").Press
  WScript.Sleep 600
  ses.FindById("wnd[0]/mbar/menu[3]/menu[1]").Select
  WScript.Sleep 1200
  If ses.Children.Count > 1 Then ses.FindById("wnd[1]").Close : Exit Sub
  Set t = Nothing
  Set t = ses.FindById("wnd[0]/usr/cntlTREE_CONTAINER/shell")
  If t Is Nothing Then Exit Sub
  t.ExpandNode t.TopNode
  WScript.Sleep 300
  Set keys = t.GetAllNodeKeys()
  If keys.Count < 2 Then Exit Sub
  For i = 0 To keys.Count - 1
    k = keys(i)
    Escreve Array("R", SemZeros(t.GetItemText(k, "caufvd-aufnr")), SemZeros(t.GetParent(k)), SemZeros(t.GetItemText(k, "matnr")), t.GetItemText(k, "caufvd-gamng"), t.GetItemText(k, "caufvd-gmein"), IIf(SemZeros(k) = SemZeros(of), "1", ""))
  Next
End Sub

Dim lidas : lidas = 0
Do Until fin.AtEndOfStream
  of = Trim(fin.ReadLine)
  If of <> "" Then
    LerOF of
    lidas = lidas + 1
  End If
Loop
fin.Close
fout.Close
On Error Resume Next
con.CloseSession ses.Id
WScript.Echo "OK " & lidas & " OF lidas."
WScript.Quit 0
