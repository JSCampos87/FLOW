' FLOW - Logística: lê da SAP (só visualização) as ordens pendentes (ZSD_002) e as remessas com transporte (ZSD_REMESSAS).
' Usa a sessão SAP já aberta neste PC (não guarda nem usa passwords); abre uma sessão nova e fecha-a no fim.
' Uso: cscript //nologo ler_logistica.vbs saida.txt DE_PEND ATE_PEND DE_REM ATE_REM   (datas dd.mm.aaaa)
' Saída UTF-16: "T<TAB>transação", depois "H<TAB>campo=título..." e uma linha "L<TAB>..." por linha da lista.
Option Explicit
Dim app, con, ses, n, k, fso, out, g
Set fso = CreateObject("Scripting.FileSystemObject")
Sub Espera()
  Dim t : t = 0
  Do While ses.Busy And t < 2400
    WScript.Sleep 250 : t = t + 1
  Loop
  WScript.Sleep 300
End Sub
Sub Fim(msg, cod)
  On Error Resume Next
  WScript.Echo msg
  If IsObject(out) Then out.Close
  If IsObject(ses) Then con.CloseSession ses.Id
  WScript.Quit cod
End Sub
Function Achar(o)
  Dim x, r, m
  On Error Resume Next
  Set Achar = Nothing
  If o.Type = "GuiShell" Then
    If o.SubType = "GridView" Then Set Achar = o
    Exit Function
  End If
  m = -1 : m = o.Children.Count
  If m > 0 Then
    For Each x In o.Children
      Set r = Achar(x)
      If Not r Is Nothing Then Set Achar = r : Exit Function
    Next
  End If
End Function
' corre uma transação com um intervalo de datas e escreve a grelha
Function Lista(tr, campo, de, ate, radio)
  Dim cols, r, i, lin
  On Error Resume Next
  Err.Clear
  Lista = ""
  ses.StartTransaction tr : Espera
  ses.FindById("wnd[0]/usr/ctxt" & campo & "-LOW").Text = de
  ses.FindById("wnd[0]/usr/ctxt" & campo & "-HIGH").Text = ate
  If radio <> "" Then ses.FindById("wnd[0]/usr/rad" & radio).Select
  If Err.Number <> 0 Then Lista = tr & ": ecrã de seleção diferente (" & Err.Description & ")" : Exit Function
  ses.FindById("wnd[0]/tbar[1]/btn[8]").Press : Espera
  Err.Clear
  Set g = Achar(ses.FindById("wnd[0]"))
  out.WriteLine "T" & vbTab & tr
  If g Is Nothing Then
    out.WriteLine "M" & vbTab & ses.FindById("wnd[0]/sbar").Text
    Exit Function
  End If
  Set cols = g.ColumnOrder
  lin = "H"
  For i = 0 To cols.Count - 1
    lin = lin & vbTab & cols(i) & "=" & g.GetDisplayedColumnTitle(cols(i))
  Next
  out.WriteLine lin
  For r = 0 To g.RowCount - 1
    If r Mod 20 = 0 Then g.FirstVisibleRow = r : Espera
    lin = "L"
    For i = 0 To cols.Count - 1
      lin = lin & vbTab & Replace(Replace(g.GetCellValue(r, cols(i)), vbTab, " "), vbCrLf, " ")
    Next
    out.WriteLine lin
  Next
  WScript.Echo tr & ": " & g.RowCount & " linhas"
End Function

' ZSD_REMESSAS dia a dia (data planeada de saída), só as guias 0080& (entregas a clientes; as 0085& não contam). Cada dia lê-se duas vezes: sem e com "Exibir remessas completas".
' As linhas que só aparecem com as completas são remessas faturadas (estado C): saem com ESTADO=C; as outras (A em construção, B fechada) com ESTADO=AB.
Function ListaDias(de, ate)
  Dim d0, d1, d, cols, r, i, lin, cab, nl, x, ab, kk, est
  On Error Resume Next
  ListaDias = ""
  d0 = DateSerial(CInt(Mid(de,7,4)), CInt(Mid(de,4,2)), CInt(Left(de,2)))
  d1 = DateSerial(CInt(Mid(ate,7,4)), CInt(Mid(ate,4,2)), CInt(Left(ate,2)))
  out.WriteLine "T" & vbTab & "ZSD_REMESSAS"
  cab = False : nl = 0
  For d = d0 To d1
    If Weekday(d) <> 1 Then
      x = Right("0" & Day(d), 2) & "." & Right("0" & Month(d), 2) & "." & Year(d)
      Set ab = CreateObject("Scripting.Dictionary")
      Err.Clear
      ses.StartTransaction "ZSD_REMESSAS" : Espera
      ses.FindById("wnd[0]/usr/ctxtS_WADAT-LOW").Text = x
      ses.FindById("wnd[0]/usr/ctxtS_WADAT-HIGH").Text = x
      ses.FindById("wnd[0]/usr/ctxtS_VBELN-LOW").Text = "0080000000"
      ses.FindById("wnd[0]/usr/ctxtS_VBELN-HIGH").Text = "0080999999"
      ses.FindById("wnd[0]/usr/chkP_COMP").Selected = False
      If Err.Number <> 0 Then ListaDias = "ZSD_REMESSAS: ecrã de seleção diferente (" & Err.Description & ")" : Exit Function
      ses.FindById("wnd[0]/tbar[1]/btn[8]").Press : Espera
      Err.Clear
      Set g = Achar(ses.FindById("wnd[0]"))
      If Not g Is Nothing Then
        For r = 0 To g.RowCount - 1
          If r Mod 20 = 0 Then g.FirstVisibleRow = r : Espera
          kk = g.GetCellValue(r, "KUNNR") & "|" & g.GetCellValue(r, "BOLNR")
          ab(kk) = ab(kk) + 1
        Next
      End If
      Err.Clear
      ses.StartTransaction "ZSD_REMESSAS" : Espera
      ses.FindById("wnd[0]/usr/ctxtS_WADAT-LOW").Text = x
      ses.FindById("wnd[0]/usr/ctxtS_WADAT-HIGH").Text = x
      ses.FindById("wnd[0]/usr/ctxtS_VBELN-LOW").Text = "0080000000"
      ses.FindById("wnd[0]/usr/ctxtS_VBELN-HIGH").Text = "0080999999"
      ses.FindById("wnd[0]/usr/chkP_COMP").Selected = True
      If Err.Number <> 0 Then ListaDias = "ZSD_REMESSAS: ecrã de seleção diferente (" & Err.Description & ")" : Exit Function
      ses.FindById("wnd[0]/tbar[1]/btn[8]").Press : Espera
      Err.Clear
      Set g = Achar(ses.FindById("wnd[0]"))
      If Not g Is Nothing Then
        Set cols = g.ColumnOrder
        If Not cab Then
          lin = "H" & vbTab & "WADAT=Dt.plan.mov.mercadoria"
          For i = 0 To cols.Count - 1
            lin = lin & vbTab & cols(i) & "=" & g.GetDisplayedColumnTitle(cols(i))
          Next
          out.WriteLine lin & vbTab & "ESTADO=Estado" : cab = True
        End If
        For r = 0 To g.RowCount - 1
          If r Mod 20 = 0 Then g.FirstVisibleRow = r : Espera
          lin = "L" & vbTab & x
          For i = 0 To cols.Count - 1
            lin = lin & vbTab & Replace(Replace(g.GetCellValue(r, cols(i)), vbTab, " "), vbCrLf, " ")
          Next
          kk = g.GetCellValue(r, "KUNNR") & "|" & g.GetCellValue(r, "BOLNR")
          If ab(kk) > 0 Then ab(kk) = ab(kk) - 1 : est = "AB" Else est = "C"
          out.WriteLine lin & vbTab & est : nl = nl + 1
        Next
      End If
    End If
  Next
  WScript.Echo "ZSD_REMESSAS: " & nl & " linhas"
End Function


On Error Resume Next
If WScript.Arguments.Count < 5 Then WScript.Echo "Uso: ler_logistica.vbs saida de_pend ate_pend de_rem ate_rem" : WScript.Quit 1
Set app = GetObject("SAPGUI").GetScriptingEngine
If Err.Number <> 0 Then WScript.Echo "ERRO: o SAP Logon não está aberto (ou o scripting está desligado)." : WScript.Quit 1
If app.Children.Count = 0 Then WScript.Echo "ERRO: sem ligação à SAP aberta." : WScript.Quit 1
Set con = app.Children(0)
If con.Children.Count = 0 Then WScript.Echo "ERRO: a ligação à SAP não tem sessão iniciada." : WScript.Quit 1
n = con.Children.Count
con.Children(0).CreateSession
For k = 1 To 240
  WScript.Sleep 250
  If con.Children.Count > n Then Exit For
Next
If con.Children.Count <= n Then WScript.Echo "ERRO: a sessão nova não abriu." : WScript.Quit 1
Set ses = con.Children(con.Children.Count - 1)
WScript.Sleep 800
Err.Clear
Set out = fso.CreateTextFile(WScript.Arguments(0), True, True)
Dim e1, e2
e1 = Lista("ZSD_002", "S_EDATU", WScript.Arguments(1), WScript.Arguments(2), "RB_PEN")
e2 = ListaDias(WScript.Arguments(3), WScript.Arguments(4))
If e1 <> "" Then Fim "ERRO: " & e1, 1
If e2 <> "" Then WScript.Echo "AVISO: " & e2
Fim "OK", 0
