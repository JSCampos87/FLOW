' FLOW - Pedido de transporte PTG na ME21N (C. Centro de Custo, fornecedor 10001420 Portugalenses).
' Uso: cscript //nologo pedido_me21n.vbs <entrada> <saida> <modo>
'   entrada (UTF-16): uma linha por item: material <TAB> texto breve (vazio = texto do material) <TAB> data de entrega dd.mm.aaaa
'   modo "ensaio": preenche, Enter, Verificar e fecha a sessao SEM gravar (nada fica criado na SAP)
'   modo "gravar": igual e no fim grava (so quando o FLOW o pede com a gravacao autorizada)
'   saida (UTF-16): I <TAB> n <TAB> material <TAB> texto <TAB> preco | V <TAB> tipo <TAB> mensagem | N <TAB> numero | E <TAB> erro
' A conta (6253010000 / EDIST01 / ZT_PT_001), o texto e o preco vem da SAP pelo material. Nunca usa "Memorizar".
Option Explicit
Dim fso, app, con, ses, n, k, i, r, linhas, L(), nL, modo, outF, t, tipo, msg, tot
Set fso = CreateObject("Scripting.FileSystemObject")
modo = LCase(WScript.Arguments(2))
Set outF = fso.CreateTextFile(WScript.Arguments(1), True, True)
Sub Sai(s) : outF.WriteLine s : End Sub
Sub Falha(s)
  Sai "E" & vbTab & s
  On Error Resume Next
  If Not ses Is Nothing Then con.CloseSession ses.Id
  outF.Close : WScript.Quit 1
End Sub
Dim fin : Set fin = fso.OpenTextFile(WScript.Arguments(0), 1, False, -1)
nL = 0 : ReDim L(200, 2)
Do While Not fin.AtEndOfStream
  linhas = Split(fin.ReadLine, vbTab)
  If UBound(linhas) >= 2 Then
    If Trim(linhas(0)) <> "" Then L(nL, 0) = Trim(linhas(0)) : L(nL, 1) = Trim(linhas(1)) : L(nL, 2) = Trim(linhas(2)) : nL = nL + 1
  End If
Loop
fin.Close
If nL = 0 Then Falha "Sem linhas para o pedido."

Set ses = Nothing
On Error Resume Next
Set app = GetObject("SAPGUI").GetScriptingEngine
Set con = app.Children(0)
If con Is Nothing Then Falha "SAP fechada."
n = con.Children.Count
con.Children(0).CreateSession
For k = 1 To 240
  WScript.Sleep 250
  If con.Children.Count > n Then Exit For
Next
If con.Children.Count <= n Then Falha "Nao foi possivel abrir uma sessao nova na SAP."
Set ses = con.Children(con.Children.Count - 1)
WScript.Sleep 800
Err.Clear

Sub Espera()
  Dim q : q = 0
  Do While ses.Busy And q < 2400
    WScript.Sleep 250 : q = q + 1
  Loop
  WScript.Sleep 400
End Sub
Function Sbar(ByRef tp)
  tp = ses.FindById("wnd[0]/sbar").MessageType : Sbar = ses.FindById("wnd[0]/sbar").Text
End Function
' Enter; avisos (W) aceitam-se com novo Enter, como a mao
Sub Enter()
  Dim v, tp
  For v = 1 To 4
    ses.FindById("wnd[0]").SendVKey 0 : Espera
    Sbar tp
    If tp <> "W" Then Exit Sub
  Next
End Sub
Function Tabela()
  Set Tabela = ses.FindById("wnd[0]/usr").FindByName("SAPLMEGUITC_1211", "GuiTableControl")
End Function
' linha visivel do item i (0, 1, ...); faz scroll so quando o item ja nao cabe no ecra
Function Linha(i)
  Dim p
  Set t = Tabela() : p = t.VerticalScrollbar.Position
  If i < p Or i - p >= t.VisibleRowCount - 1 Then
    t.VerticalScrollbar.Position = i : Espera
    Set t = Tabela() : p = t.VerticalScrollbar.Position
  End If
  Linha = i - p
End Function
' classificacao contabil do item em detalhe (a SAP so a propoe em alguns materiais): como nos pedidos do Manuel
Sub Conta()
  Dim c, v
  Err.Clear
  ses.FindById("wnd[0]/usr").FindByName("TABIDT13", "GuiTab").Select : Espera
  Err.Clear
  v = Array("MEACCT1100-SAKTO", "6253010000", "COBL-KOSTL", "EDIST01", "COBL-AUFNR", "ZT_PT_001")
  For c = 0 To 4 Step 2
    If Trim(Campo(v(c), "GuiCTextField").Text) = "" Then Campo(v(c), "GuiCTextField").Text = v(c + 1)
    Err.Clear
  Next
  Enter
End Sub
Function Campo(nome, tipo)
  Set Campo = ses.FindById("wnd[0]/usr").FindByName(nome, tipo)
End Function

ses.StartTransaction "ME21N" : Espera
If Campo("MEPO_TOPLINE-BSART", "GuiComboBox").Key <> "Z2" Then
  Campo("MEPO_TOPLINE-BSART", "GuiComboBox").Key = "Z2" : Espera
End If
Campo("MEPO_TOPLINE-SUPERFIELD", "GuiCTextField").Text = "10001420"
If Err.Number Then Falha "ME21N com ecra diferente do esperado (" & Err.Description & ")."
Enter

For i = 0 To nL - 1
  r = Linha(i)
  t.GetCell(r, 2).Text = "V"
  t.GetCell(r, 4).Text = L(i, 0)
  If L(i, 1) <> "" Then t.GetCell(r, 5).Text = Left(L(i, 1), 40)
  t.GetCell(r, 6).Text = "1"
  t.GetCell(r, 9).Text = L(i, 2)
  If Err.Number Then Falha "Item " & (i + 1) & ": " & Err.Description
  Enter
  msg = Sbar(tipo)
  If tipo = "E" Then Conta : msg = Sbar(tipo)
  If tipo = "E" Or tipo = "A" Then Falha "Item " & (i + 1) & " (" & L(i, 0) & "): " & msg
Next

' o que a SAP propos em cada item (texto e preco)
tot = 0
For i = 0 To nL - 1
  r = Linha(i)
  Sai "I" & vbTab & (i + 1) & vbTab & t.GetCell(r, 4).Text & vbTab & t.GetCell(r, 5).Text & vbTab & t.GetCell(r, 10).Text
Next
Err.Clear

' Verificar (Ctrl+Shift+F3)
ses.FindById("wnd[0]").SendVKey 39 : Espera
msg = Sbar(tipo)
Sai "V" & vbTab & tipo & vbTab & msg
If Err.Number Then Falha "Verificar: " & Err.Description

If modo = "gravar" And tipo <> "E" And tipo <> "A" Then
  ses.FindById("wnd[0]/tbar[0]/btn[11]").Press : Espera
  If Not ses.FindById("wnd[1]", False) Is Nothing Then
    ses.FindById("wnd[1]/usr/btnSPOP-OPTION1").Press : Espera
  End If
  Err.Clear
  msg = Sbar(tipo)
  Dim rx, m : Set rx = New RegExp : rx.Pattern = "(\d{10})"
  Set m = rx.Execute(msg)
  If m.Count > 0 And InStr(LCase(msg), "criado") > 0 Then
    Sai "N" & vbTab & m(0).SubMatches(0)
  Else
    Sai "E" & vbTab & "Gravar: " & msg
  End If
End If

' fecha a sessao: no ensaio descarta tudo (nada fica gravado)
con.CloseSession ses.Id
outF.Close
