/* Indicadores › Consumo de chapas (#kpi-chapas, pedido do João, 22/12/2026).
   A lista técnica de cada OF traz as chapas previstas, mas a pré-impressão decide o que faz de facto: converter para heptacromia
   (7 cores), seguir em pantones… conforme a máquina. O consumo real de chapas fica registado no Fiori «Pré-impressão»
   (ZSO_SHOPFLOOR-preimp, centro CTP › Componentes da operação 0010).
   scripts/chapas_fiori.mjs lê esse consumo 3 vezes por semana (só leitura, serviço ZUI5_SF_PRE_SRV) e grava-o aqui com gravar().
   Dados: flow_chapas/<AAAA-MM> {ofs:{<OF>:{maq, mm, d, data, st, qt, un, real, lt, tipo, lido}}, em}
     maq = máquina de impressão (ArbplImp); data = início programado na CTP; real = chapas consumidas (Componentes, operação 0010);
     lt = chapas da lista técnica (operação 0010); st = estado na CTP (02 em curso, 03 parada, 04 aguarda consumos, 09 finalizada).
   Só contam as OF já começadas na CTP (antes disso o consumo é só a reserva = lista técnica). */
(function(){
var A=window.App, K=window.KPICore; if(!A) return;
var S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, C='var(--c-ind)', COL='chapas';
var EST={'02':'Em curso','03':'Parada','04':'Aguarda consumos','09':'Finalizada'};
var L={ano:new Date().getFullYear(), col:'sem', ult:13, maq:[], cmp:true};
var M={}, A_LER={};   /* meses lidos: M['2026-12']={ofs} */
function pad(n){ return ('0'+n).slice(-2) }
function milhar(v){ return v==null || !isFinite(v)? '–' : String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g,' ') }
function semDe(d){ if(K && K.semanaExcel) return K.semanaExcel(d); var t=new Date(d+'T00:00:00Z'), j=new Date(Date.UTC(t.getUTCFullYear(),0,1)), off=(j.getUTCDay()+6)%7; return Math.floor(((t-j)/864e5+off)/7)+1 }
function chaveDe(r, col){ return col==='mes'? r.data.slice(0,7) : r.data.slice(0,4)+'-W'+pad(semDe(r.data)) }
function nomePer(k){ return /W/.test(k)? 'S'+(+k.slice(6)) : ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'][+k.slice(5,7)-1] }
function conta(r){ return !!EST[r.st] && r.real>0 }

/* ---------- dados ---------- */
function lerAno(ano){ var falta=false;
  for(var m=1;m<=12;m++){ var id=ano+'-'+pad(m); if(M[id]!==undefined) continue; falta=true; if(A_LER[id] || !S.db) continue; A_LER[id]=1;
    (function(id){ S.db.doc(COL+'/'+id).get().then(function(d){ M[id]=d||null; A_LER[id]=0; if(location.hash==='#kpi-chapas') A.render() }).catch(function(){ M[id]=null; A_LER[id]=0 }) })(id) }
  if(falta) return null;
  var out=[]; for(var m2=1;m2<=12;m2++){ var d=M[ano+'-'+pad(m2)]; if(d && d.ofs) Object.keys(d.ofs).forEach(function(of){ out.push(Object.assign({of:of}, d.ofs[of])) }) }
  return out.filter(function(r){ return r.data && conta(r) }) }
/* grava o que o script leu do Fiori: junta por mês ao que já lá está (uma OF lida outra vez fica com os valores novos) */
async function gravar(lista){ var g={}, n=0;
  (lista||[]).forEach(function(r){ if(!r || !r.of || !r.data) return; var id=r.data.slice(0,7); (g[id]=g[id]||{})[r.of]={maq:r.maq||'', mm:r.mm||'', d:String(r.d||'').slice(0,60), data:r.data, st:r.st||'', qt:+r.qt||0, un:r.un||'', real:+r.real||0, lt:+r.lt||0, tipo:String(r.tipo||'').slice(0,40), lido:r.lido||A.today()} });
  for(var id in g){ var ant=await S.db.doc(COL+'/'+id).get(), ofs=Object.assign({}, (ant&&ant.ofs)||{}, g[id]); n+=Object.keys(g[id]).length;
    await A.put(COL, id, Object.assign({}, ant? A.clean(ant) : {}, {ofs:ofs, em:new Date().toISOString()})); M[id]=Object.assign({}, ant||{}, {ofs:ofs}) }
  return {ofs:n, meses:Object.keys(g).length} }

/* ---------- contas ---------- */
function agrega(F, per, col){ var R={}, T={of:0, real:0, lt:0, alt:0, porPer:{}};
  F.forEach(function(r){ var p=chaveDe(r, col); if(per.indexOf(p)<0) return; var m=R[r.maq]=R[r.maq]||{maq:r.maq, of:0, real:0, lt:0, alt:0, porPer:{}, ofs:[]};
    [m, T].forEach(function(x){ x.of++; x.real+=r.real; x.lt+=r.lt; if(r.lt && r.real!==r.lt) x.alt++; var y=x.porPer[p]=x.porPer[p]||{of:0, real:0}; y.of++; y.real+=r.real }); m.ofs.push(r) });
  return {rows:Object.keys(R).sort().map(function(k){ return R[k] }), tot:T} }
function periodos(F, col, ult){ var P={}; F.forEach(function(r){ P[chaveDe(r, col)]=1 }); var l=Object.keys(P).sort(); return ult>0? l.slice(-ult) : l }
function delta(a, b, inv){ if(b==null || !isFinite(b) || !b || a==null) return ''; var d=(a-b)/b*100, bom=inv? d<0 : d>0;
  return '<span class="'+(Math.abs(d)<0.5? 'muted' : bom? 'lm-melhor' : 'lm-pior')+'">'+(d>0?'+':'')+fmt(d,0)+'% vs '+(L.ano-1)+'</span>' }

/* ---------- ecrã ---------- */
function html(){
  var head=A.head({c:C, mod:'Indicadores · Pré-impressão', title:'Consumo de chapas', p:'Chapas consumidas de facto por máquina, registadas na CTP do Fiori (Pré-impressão), comparadas com a lista técnica e com o mesmo período do ano anterior. A lista técnica prevê as chapas, mas a pré-impressão pode converter para heptacromia ou seguir em pantones conforme a máquina.',
    acts:'<button class="btn" id="kcCsv">Exportar CSV</button>'});
  if(!S.db) return head+'<div class="panel empty">Sem ligação à base de dados.</div>';
  var F=lerAno(L.ano), F0=L.cmp? lerAno(L.ano-1) : [];
  if(!F || (L.cmp && !F0)) return head+'<div class="panel empty">A carregar o consumo de chapas…</div>';
  var maqs={}; F.forEach(function(r){ maqs[r.maq]=1 }); var Fm=F.filter(function(r){ return !L.maq.length || L.maq.indexOf(r.maq)>=0 });
  var per=periodos(Fm, L.col, L.ult), R=agrega(Fm, per, L.col); S._kcR={R:R, per:per};
  var per0=per.map(function(k){ return (L.ano-1)+k.slice(4) }), R0=F0 && F0.length? agrega(F0.filter(function(r){ return !L.maq.length || L.maq.indexOf(r.maq)>=0 }), per0, L.col) : null;
  var t=R.tot, t0=R0 && R0.tot.of? R0.tot : null, mp0={}; if(R0) R0.rows.forEach(function(x){ mp0[x.maq]=x });
  var anos=[]; for(var y=new Date().getFullYear(); y>=2025; y--) anos.push(y);
  if(!F.length) return head+filtros(anos, maqs)+'<div class="panel empty">Ainda sem consumos de chapas lidos do Fiori em '+L.ano+'. O script <span class="mono">scripts/chapas_fiori.ps1</span> lê-os 3 vezes por semana.</div>';
  return head+filtros(anos, maqs)+
    A.kpis([{v:milhar(t.real), l:'Chapas consumidas', s:(t0? delta(t.real, t0.real, true)+' · ' : '')+per.length+(L.col==='mes'?' meses':' semanas')},
      {v:milhar(t.of), l:'OF com chapas', s:t0? delta(t.of, t0.of) : 'OF começadas na CTP'},
      {v:t.of? fmt(t.real/t.of,1) : '–', l:'Chapas por OF', s:t0 && t0.of? delta(t.real/t.of, t0.real/t0.of, true) : 'média'},
      {v:(t.real-t.lt>0?'+':'')+milhar(t.real-t.lt), l:'Face à lista técnica', s:t.lt? fmt((t.real-t.lt)/t.lt*100,1)+'% ('+milhar(t.lt)+' previstas)' : '', cls:t.real>t.lt? 'warn' : ''},
      {v:t.of? fmt(t.alt/t.of*100,0)+'%' : '–', l:'OF com chapas mudadas', s:t.alt+' OF diferentes da lista técnica'}])+
    '<div class="panel"><div class="ph"><h2>Por máquina</h2><span class="small muted">Clique numa máquina para ver as OF</span></div><div class="tw"><table class="t kc-t"><thead><tr><th>Máquina</th><th class="n">OF</th><th class="n">Chapas</th><th class="n">Chapas / OF</th>'+(R0? '<th class="n">Chapas / OF '+(L.ano-1)+'</th>' : '')+'<th class="n">Lista técnica</th><th class="n">Diferença</th><th class="n">OF mudadas</th>'+
      per.map(function(p){ return '<th class="n">'+esc(nomePer(p))+'</th>' }).join('')+'</tr></thead><tbody>'+
      R.rows.map(function(m){ var c0=mp0[m.maq];
        return '<tr class="row" data-kcm="'+esc(m.maq)+'" tabindex="0"><td><b>'+esc(m.maq||'—')+'</b></td><td class="n mono">'+m.of+'</td><td class="n mono"><b>'+milhar(m.real)+'</b></td><td class="n mono">'+fmt(m.real/m.of,1)+'</td>'+
          (R0? '<td class="n mono">'+(c0&&c0.of? fmt(c0.real/c0.of,1) : '–')+'</td>' : '')+'<td class="n mono">'+milhar(m.lt)+'</td><td class="n mono'+(m.real>m.lt?' lm-pior':m.real<m.lt?' lm-melhor':'')+'">'+(m.real-m.lt>0?'+':'')+milhar(m.real-m.lt)+'</td><td class="n mono">'+fmt(m.alt/m.of*100,0)+'%</td>'+
          per.map(function(p){ var x=m.porPer[p]; return '<td class="n mono" title="'+(x? x.of+' OF' : '')+'">'+(x? milhar(x.real) : '')+'</td>' }).join('')+'</tr>' }).join('')+
      '</tbody><tfoot><tr><td><b>Total</b></td><td class="n mono"><b>'+t.of+'</b></td><td class="n mono"><b>'+milhar(t.real)+'</b></td><td class="n mono"><b>'+fmt(t.real/t.of,1)+'</b></td>'+(R0? '<td class="n mono">'+(t0? fmt(t0.real/t0.of,1) : '–')+'</td>' : '')+'<td class="n mono">'+milhar(t.lt)+'</td><td class="n mono">'+(t.real-t.lt>0?'+':'')+milhar(t.real-t.lt)+'</td><td class="n mono">'+fmt(t.alt/t.of*100,0)+'%</td>'+
      per.map(function(p){ var x=t.porPer[p]; return '<td class="n mono">'+(x? milhar(x.real) : '')+'</td>' }).join('')+'</tr></tfoot></table></div></div>'+
    '<p class="small muted">Conta as OF começadas na CTP (em curso, parada, à espera de consumos ou finalizada), pela data de início programada. Chapas = componente «Chapa» da operação 0010 registado no Fiori; lista técnica = chapas previstas na mesma operação. Lido do Fiori 3 vezes por semana.'+(L.cmp && !(R0 && R0.tot.of)? ' Ainda não há consumos de '+(L.ano-1)+' para comparar.' : '')+'</p>' }
function filtros(anos, maqs){
  return '<div class="filters kp-bar"><select id="kcAno" aria-label="Ano">'+anos.map(function(a){ return '<option'+(a===L.ano?' selected':'')+'>'+a+'</option>' }).join('')+'</select>'+
    '<div class="kp-seg">'+[['sem','Semanas'],['mes','Meses']].map(function(x){ return '<button type="button" class="'+(L.col===x[0]?'on':'')+'" data-kccol="'+x[0]+'">'+x[1]+'</button>' }).join('')+'</div>'+
    '<select id="kcUlt" aria-label="Período">'+(L.col==='mes'? [[3,'Últimos 3 meses'],[6,'Últimos 6 meses'],[0,'Ano todo']] : [[4,'Últimas 4 semanas'],[8,'Últimas 8 semanas'],[13,'Últimas 13 semanas'],[0,'Ano todo']]).map(function(x){ return '<option value="'+x[0]+'"'+(x[0]===L.ult?' selected':'')+'>'+x[1]+'</option>' }).join('')+'</select>'+
    '<label class="small" style="display:inline-flex;gap:6px;align-items:center"><input type="checkbox" id="kcCmp"'+(L.cmp?' checked':'')+'> Comparar com '+(L.ano-1)+'</label></div>'+
    '<div class="chips" style="margin:-4px 0 12px"><span class="small muted">Máquinas</span>'+Object.keys(maqs).sort().map(function(m){ var on=L.maq.indexOf(m)>=0; return '<button type="button" class="chip'+(on?' on':'')+'" data-kcmq="'+esc(m)+'" aria-pressed="'+on+'">'+esc(m)+'</button>' }).join('')+
    (L.maq.length? '<button type="button" class="btn sm ghost" id="kcMx">Todas</button>' : '')+'</div>' }
function detalhe(maq){ var X=S._kcR, m=X && X.R.rows.filter(function(x){ return x.maq===maq })[0]; if(!m) return;
  var l=m.ofs.slice().sort(function(a,b){ return a.data<b.data? 1 : -1 });
  A.showModal('<h2>'+esc(maq)+' · chapas por OF</h2><p class="muted" style="margin:0 0 10px">'+m.of+' OF · '+milhar(m.real)+' chapas ('+fmt(m.real/m.of,1)+' por OF) · lista técnica '+milhar(m.lt)+'</p>'+
    A.table(l.map(function(r, i){ return Object.assign({id:'k'+i}, r) }), [{l:'Data', v:function(r){ return esc(A.fdate? A.fdate(r.data) : r.data) }}, {l:'OF', v:function(r){ return '<a href="#of-'+esc(r.of)+'">'+esc(r.of)+'</a>' }},
      {l:'Material', v:function(r){ return esc(r.d)+'<div class="small muted mono">'+esc(r.mm)+'</div>' }}, {l:'Chapa', v:function(r){ return '<small>'+esc(r.tipo)+'</small>' }},
      {l:'Lista técnica', n:1, v:function(r){ return '<span class="mono">'+milhar(r.lt)+'</span>' }}, {l:'Consumidas', n:1, v:function(r){ return '<b class="mono">'+milhar(r.real)+'</b>' }},
      {l:'Dif.', n:1, v:function(r){ var d=r.real-r.lt; return d? '<span class="mono '+(d>0?'lm-pior':'lm-melhor')+'">'+(d>0?'+':'')+d+'</span>' : '' }}, {l:'Estado', v:function(r){ return '<span class="small">'+esc(EST[r.st]||r.st)+'</span>' }}], {max:800})+
    '<div class="foot"><button class="btn" id="kcX">Fechar</button></div>', function(){ $('kcX').onclick=A.closeModal }) }
function csv(){ var X=S._kcR; if(!X) return; var linhas=[['Maquina','Data','OF','MM','Material','Chapa','Lista tecnica','Consumidas','Estado']];
  X.R.rows.forEach(function(m){ m.ofs.forEach(function(r){ linhas.push([r.maq, r.data, r.of, r.mm, r.d, r.tipo, r.lt, r.real, EST[r.st]||r.st]) }) });
  var txt='﻿'+linhas.map(function(l){ return l.map(function(v){ v=String(v==null?'':v); return /[;"\n]/.test(v)? '"'+v.replace(/"/g,'""')+'"' : v }).join(';') }).join('\r\n');
  var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([txt],{type:'text/csv;charset=utf-8'})); a.download='consumo_chapas_'+L.ano+'.csv'; a.click() }
function bind(r){ var re=function(){ A.render() };
  if($('kcAno')) $('kcAno').onchange=function(){ L.ano=+this.value; re() };
  if($('kcUlt')) $('kcUlt').onchange=function(){ L.ult=+this.value; re() };
  if($('kcCmp')) $('kcCmp').onchange=function(){ L.cmp=this.checked; re() };
  if($('kcCsv')) $('kcCsv').onclick=csv;
  if($('kcMx')) $('kcMx').onclick=function(){ L.maq=[]; re() };
  r.querySelectorAll('[data-kccol]').forEach(function(b){ b.onclick=function(){ L.col=b.dataset.kccol; L.ult=L.col==='mes'? 6 : 13; re() } });
  r.querySelectorAll('[data-kcmq]').forEach(function(b){ b.onclick=function(){ var m=b.dataset.kcmq, i=L.maq.indexOf(m); if(i>=0) L.maq.splice(i,1); else L.maq.push(m); re() } });
  r.querySelectorAll('[data-kcm]').forEach(function(t){ t.onclick=function(){ detalhe(t.dataset.kcm) }; t.onkeydown=function(e){ if(e.key==='Enter') detalhe(t.dataset.kcm) } }) }
A.register('kpi-chapas', {html:html, bind:bind});
window.KPIChapas={gravar:gravar};
})();
