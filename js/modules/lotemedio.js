/* Indicadores › Lote médio e entradas (#kpi-lote, pedido do João, 22/12/2026).
   Aba à parte dos Indicadores de produção (o painel #kpi fica como está): por cliente (ou cortante, ou cliente › cortante),
   as entradas em máquina e o lote médio, semana a semana ou mês a mês, para garantir que nenhum cliente faz setups a mais
   do que o orçamentado / estipulado no contrato.
   Regras (iguais às do painel, js/kpi-core.js):
   - entrada = setup = uma OF diferente numa máquina no período (máquina|OF); uma OF que passa de uma semana para a outra conta nas duas;
   - lote médio = folhas produzidas ÷ entradas (folhas reais; na R908 cada folha S6 = 2 folhas 3B só no total 3B do relatório);
   - por omissão só a Impressão (o planeamento faz-se à impressão).
   Os factos vêm de window.KPI.carregarAno (os mesmos do painel). window.KPILote.calcular serve o relatório semanal (planeamento.js). */
(function(){
var A=window.App, K=window.KPICore; if(!A || !K) return;
var S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, C='var(--c-ind)';
var L={ano:null, col:'sem', ult:13, setor:'Impressão', maq:[], ver:'cli', q:'', ord:'ent'};
var A_CARREGAR=null;
function KP(){ return window.KPI }
function pad(n){ return ('0'+n).slice(-2) }
var MES=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
function milhar(v){ return v==null || !isFinite(v)? '–' : String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g,' ') }
function nomeCli(v){ return v? (A.canon? A.canon('cliente', v) : v) : '' }
function factos(){ var c=KP() && KP().carr(); return c && c.ok && c.a===L.ano ? c.F : null }
function carregar(){ var c=KP() && KP().carr(); if((c && c.a===L.ano) || A_CARREGAR===L.ano || !KP()) return;
  A_CARREGAR=L.ano; KP().carregarAno(L.ano).then(function(){ A_CARREGAR=null; if(location.hash==='#kpi-lote') A.render() }).catch(function(){ A_CARREGAR=null; A.toast('Não foi possível carregar os indicadores de '+L.ano+'.') }) }

/* ---------- cálculo (sem interface) ----------
   F = factos; o = {ano, col:'sem'|'mes', setor, maq:[], ver, per:[chaves de período a incluir] (opcional)}.
   Devolve {per:[{k, l}], rows:[{k, nome, ent, fl, lote, nPer, porPer:{k:{ent, fl, ofs}}, ofs:[…]}], tot} */
function chaveDe(f, col){ return col==='mes'? f.ano+'-'+pad(f.mes) : f.anoSem+'-W'+pad(f.sem) }
function nomePer(k){ return /W/.test(k)? 'S'+(+k.slice(6)) : MES[+k.slice(5)-1] }
function rotulo(f, ver){ var c=nomeCli(f.cli)||'(sem cliente)', t=f.cort||'(sem cortante)'; return ver==='cort'? t : ver==='clicort'? c+' › '+t : c }
function passa(f, o){ var m=K.maqInfo(f.maq); if(o.setor && m.setor!==o.setor) return false; if(o.maq && o.maq.length && o.maq.indexOf(f.maq)<0) return false;
  return o.col==='mes'? f.ano===o.ano : f.anoSem===o.ano }
function calcular(F, o){
  var P={}, R={}, T={ofs:{}, fl:0, porPer:{}};
  F.forEach(function(f){ if(!passa(f, o) || !(f.qOut>0 || f.ht>0 || f.of)) return; var p=chaveDe(f, o.col); if(o.per && o.per.indexOf(p)<0) return; P[p]=1;
    var k=rotulo(f, o.ver), r=R[k]=R[k]||{k:k, nome:k, ofs:{}, fl:0, porPer:{}, cli:nomeCli(f.cli)||'', det:{}};
    var x=r.porPer[p]=r.porPer[p]||{ofs:{}, fl:0}, t=T.porPer[p]=T.porPer[p]||{ofs:{}, fl:0}, q=+f.qOut||0, e=f.maq+'|'+(f.of||'?');
    r.fl+=q; x.fl+=q; T.fl+=q; t.fl+=q;
    if(f.of){ r.ofs[p+'|'+e]=1; x.ofs[e]=1; T.ofs[p+'|'+e]=1; t.ofs[e]=1 }
    var d=r.det[p+'|'+e]=r.det[p+'|'+e]||{per:p, maq:f.maq, of:f.of||'', mat:f.matNome||f.mat||'', cort:f.cort||'', cli:nomeCli(f.cli)||'', fl:0, ht:0}; d.fl+=q; d.ht+=f.ht||0 });
  var per=Object.keys(P).sort(), n=function(o2){ return Object.keys(o2).length };
  var rows=Object.keys(R).map(function(k){ var r=R[k], ent=n(r.ofs), pp={};
    Object.keys(r.porPer).forEach(function(p){ var x=r.porPer[p], e=n(x.ofs); pp[p]={ent:e, fl:x.fl, lote:e? x.fl/e : null} });
    var nPer=Object.keys(pp).filter(function(p){ return pp[p].ent }).length;
    return {k:k, nome:r.nome, cli:r.cli, ent:ent, fl:r.fl, lote:ent? r.fl/ent : null, nPer:nPer, entPer:nPer? ent/nPer : null, mediaPer:per.length? ent/per.length : null, porPer:pp,
      det:Object.keys(r.det).map(function(z){ return r.det[z] }).sort(function(a,b){ return a.per<b.per? -1 : a.per>b.per? 1 : b.fl-a.fl })} });
  var tp={}; Object.keys(T.porPer).forEach(function(p){ var x=T.porPer[p], e=n(x.ofs); tp[p]={ent:e, fl:x.fl, lote:e? x.fl/e : null} });
  var te=n(T.ofs);
  return {per:per.map(function(k){ return {k:k, l:nomePer(k)} }), rows:rows, tot:{ent:te, fl:T.fl, lote:te? T.fl/te : null, porPer:tp, mediaPer:per.length? te/per.length : null}} }
function ordenar(rows, ord){ var f={ent:function(a,b){ return b.ent-a.ent || b.fl-a.fl }, fl:function(a,b){ return b.fl-a.fl }, lote:function(a,b){ return (a.lote||0)-(b.lote||0) }, nome:function(a,b){ return a.nome<b.nome? -1 : 1 }}[ord]||null;
  return f? rows.sort(f) : rows }
/* períodos do ecrã: os últimos N com dados (0 = todos) */
function periodosDe(F, o, ult){ var P={}; F.forEach(function(f){ if(passa(f, o)) P[chaveDe(f, o.col)]=1 }); var l=Object.keys(P).sort(); return ult>0? l.slice(-ult) : l }

/* ---------- ecrã ---------- */
function maqsSetor(){ return K.MAQ.filter(function(m){ return !L.setor || m.setor===L.setor }) }
function cel(x){ if(!x || !x.ent) return '<td class="lm-c vaz"></td>';
  var nv=x.ent>=4? 'n4' : x.ent>=3? 'n3' : x.ent>=2? 'n2' : 'n1';
  return '<td class="lm-c '+nv+'" title="'+x.ent+' entrada'+(x.ent===1?'':'s')+' · '+milhar(x.fl)+' folhas · lote médio '+milhar(x.lote)+'"><b>'+x.ent+'</b><small>'+(x.lote!=null? fmt(x.lote/1000, x.lote<10000? 1 : 0)+'k' : '')+'</small></td>' }
function grelha(R){
  var rows=ordenar(R.rows.slice(), L.ord), q=A.norm? A.norm(L.q) : L.q.toLowerCase();
  if(q) rows=rows.filter(function(r){ return (A.norm? A.norm(r.nome) : r.nome.toLowerCase()).indexOf(q)>=0 });
  if(!rows.length) return '<div class="panel empty">Sem entradas neste período com estes filtros.</div>';
  var th=function(k, l, t){ return '<th class="n'+(L.ord===k?' on':'')+'"><button type="button" class="lk" data-lmo="'+k+'" title="'+esc(t||'Ordenar')+'">'+l+'</button></th>' };
  return '<div class="tw lm-tw"><table class="t lm-t"><thead><tr><th class="lm-n"><button type="button" class="lk" data-lmo="nome">'+({cli:'Cliente', cort:'Cortante', clicort:'Cliente › Cortante'}[L.ver])+'</button></th>'+
    th('ent','Entradas','Mais entradas primeiro')+th('fl','Folhas','Mais folhas primeiro')+th('lote','Lote médio','Lote mais pequeno primeiro')+
    '<th class="n" title="'+(L.col==='mes'?'Meses':'Semanas')+' em que entrou em máquina">'+(L.col==='mes'?'Meses':'Semanas')+' c/ entrada</th><th class="n" title="Entradas ÷ '+(L.col==='mes'?'meses':'semanas')+' do período">Média / '+(L.col==='mes'?'mês':'sem.')+'</th>'+
    R.per.map(function(p){ return '<th class="lm-p">'+esc(p.l)+'</th>' }).join('')+'</tr></thead><tbody>'+
    rows.slice(0,400).map(function(r){ return '<tr data-lmr="'+esc(r.k)+'" tabindex="0"><td class="lm-n"><b>'+esc(r.nome)+'</b></td><td class="n mono">'+r.ent+'</td><td class="n mono">'+milhar(r.fl)+'</td><td class="n mono">'+milhar(r.lote)+'</td>'+
      '<td class="n mono">'+r.nPer+' <small class="muted">/ '+R.per.length+'</small></td><td class="n mono">'+fmt(r.mediaPer||0, 1)+'</td>'+R.per.map(function(p){ return cel(r.porPer[p.k]) }).join('')+'</tr>' }).join('')+
    '<tr class="lm-tot"><td class="lm-n"><b>Total</b></td><td class="n mono"><b>'+R.tot.ent+'</b></td><td class="n mono"><b>'+milhar(R.tot.fl)+'</b></td><td class="n mono"><b>'+milhar(R.tot.lote)+'</b></td><td></td><td class="n mono"><b>'+fmt(R.tot.mediaPer||0,1)+'</b></td>'+
      R.per.map(function(p){ var x=R.tot.porPer[p.k]; return '<td class="lm-c tot" title="'+(x? milhar(x.fl)+' folhas · lote médio '+milhar(x.lote) : '')+'"><b>'+(x? x.ent : '')+'</b><small>'+(x && x.lote? fmt(x.lote/1000,0)+'k' : '')+'</small></td>' }).join('')+'</tr>'+
    '</tbody></table></div>'+(rows.length>400? '<p class="small muted">A mostrar 400 de '+rows.length+'. Procure para ver os outros.</p>' : '') }
function detalhe(r){
  A.showModal('<h2>'+esc(r.nome)+'</h2><p class="muted" style="margin:0 0 10px">'+r.ent+' entradas · '+milhar(r.fl)+' folhas · lote médio '+milhar(r.lote)+'</p>'+
    A.table(r.det.map(function(d, i){ return Object.assign({id:'d'+i}, d) }), [
      {l:L.col==='mes'?'Mês':'Semana', v:function(d){ return esc(nomePer(d.per)) }}, {l:'Máquina', v:function(d){ return esc(K.maqInfo(d.maq).nome) }},
      {l:'OF', v:function(d){ return d.of? '<a href="#of-'+esc(d.of)+'">'+esc(d.of)+'</a>' : '–' }}, {l:'Material', v:function(d){ return esc(d.mat) }},
      {l:L.ver==='cort'?'Cliente':'Cortante', v:function(d){ return esc(L.ver==='cort'? d.cli : d.cort) }},
      {l:'Folhas', n:1, v:function(d){ return '<span class="mono">'+milhar(d.fl)+'</span>' }}, {l:'Horas', n:1, v:function(d){ return '<span class="mono">'+fmt(d.ht,1)+'</span>' }}], {max:600})+
    '<div class="foot"><button class="btn" id="lmX">Fechar</button></div>', function(){ $('lmX').onclick=A.closeModal }) }
function html(){
  var anos=(KP() && KP().anosDisp())||[];
  if(!L.ano || anos.indexOf(L.ano)<0) L.ano=anos.length? anos[anos.length-1] : new Date().getFullYear();
  var head=A.head({c:C, mod:'Indicadores · Produção', title:'Lote médio e entradas', p:'Quantas vezes cada cliente entrou em máquina e com que lote médio, semana a semana ou mês a mês. Um setup custa muito dinheiro: cada cliente deve entrar conforme o orçamentado e o contrato. Clique numa linha para ver as OF.',
    acts:'<a class="btn ghost" href="#kpi">Indicadores de produção</a>'+(A.toolOk && A.toolOk('planeamento')? '<a class="btn ghost" href="#planeamento">Planeamento</a>' : '')+'<button class="btn" id="lmCsv">Exportar CSV</button>'});
  if(!KP()) return head+'<div class="panel empty">Os indicadores de produção não estão carregados.</div>';
  if(!anos.length) return head+'<div class="panel empty">Ainda sem semanas importadas do SAP. Use “Importar SAP e validar”.</div>';
  var F=factos(); if(!F){ carregar(); return head+'<div class="panel empty">A carregar os indicadores de '+L.ano+'…</div>' }
  var o={ano:L.ano, col:L.col, setor:L.setor, maq:L.maq, ver:L.ver}; o.per=periodosDe(F, o, L.ult);
  var R=calcular(F, o); S._lmR=R;
  var setores={}; K.MAQ.forEach(function(m){ setores[m.setor]=1 });
  var nCli=R.rows.length, top=R.rows.slice().sort(function(a,b){ return b.ent-a.ent })[0];
  return head+
    '<div class="filters kp-bar">'+
      '<select id="lmAno" aria-label="Ano">'+anos.map(function(a){ return '<option'+(a===L.ano?' selected':'')+'>'+a+'</option>' }).join('')+'</select>'+
      '<div class="kp-seg">'+[['sem','Semanas'],['mes','Meses']].map(function(x){ return '<button type="button" class="'+(L.col===x[0]?'on':'')+'" data-lmcol="'+x[0]+'">'+x[1]+'</button>' }).join('')+'</div>'+
      '<select id="lmUlt" aria-label="Período">'+(L.col==='mes'? [[3,'Últimos 3 meses'],[6,'Últimos 6 meses'],[0,'Ano todo']] : [[4,'Últimas 4 semanas'],[8,'Últimas 8 semanas'],[13,'Últimas 13 semanas'],[26,'Últimas 26 semanas'],[0,'Ano todo']]).map(function(x){ return '<option value="'+x[0]+'"'+(x[0]===L.ult?' selected':'')+'>'+x[1]+'</option>' }).join('')+'</select>'+
      '<select id="lmSet" aria-label="Setor"><option value="">Todos os setores</option>'+Object.keys(setores).map(function(s){ return '<option'+(s===L.setor?' selected':'')+'>'+esc(s)+'</option>' }).join('')+'</select>'+
      '<div class="kp-seg">'+[['cli','Cliente'],['cort','Cortante'],['clicort','Cliente › Cortante']].map(function(x){ return '<button type="button" class="'+(L.ver===x[0]?'on':'')+'" data-lmver="'+x[0]+'">'+x[1]+'</button>' }).join('')+'</div>'+
      '<input type="search" id="lmQ" placeholder="Procurar…" value="'+esc(L.q)+'">'+
    '</div>'+
    '<div class="chips" style="margin:-4px 0 12px"><span class="small muted">Máquinas</span>'+maqsSetor().map(function(m){ var on=L.maq.indexOf(m.id)>=0; return '<button type="button" class="chip'+(on?' on':'')+'" data-lmm="'+esc(m.id)+'" aria-pressed="'+on+'">'+esc(m.nome)+'</button>' }).join('')+
      (L.maq.length? '<button type="button" class="btn sm ghost" id="lmMx">Todas</button>' : '')+'</div>'+
    A.kpis([{v:R.tot.ent, l:'Entradas (setups)', s:R.per.length+' '+(L.col==='mes'? 'meses' : 'semanas')+' · média '+fmt(R.tot.mediaPer||0,1)+' por '+(L.col==='mes'?'mês':'semana')},
      {v:milhar(R.tot.lote), l:'Lote médio', s:milhar(R.tot.fl)+' folhas'},
      {v:nCli, l:{cli:'Clientes', cort:'Cortantes', clicort:'Cliente › cortante'}[L.ver]+' com entradas'},
      {v:top? esc(top.nome.slice(0,26)) : '–', l:'Mais entradas', s:top? top.ent+' entradas · lote '+milhar(top.lote) : ''}])+
    grelha(R)+
    '<p class="small muted">Em cada célula: <b>n.º de entradas</b> e, por baixo, o lote médio em milhares de folhas. Entrada = uma OF numa máquina no período (como o N.º entradas do painel); uma OF que passa de uma semana para a outra conta nas duas. '+
      'Lote médio = folhas produzidas ÷ entradas. Mais escuro = mais entradas no mesmo período.</p>' }
function csv(){ var R=S._lmR; if(!R) return;
  var h=['Nome','Entradas','Folhas','Lote medio','Periodos com entrada','Media por periodo'].concat(R.per.map(function(p){ return p.l+' entradas' }), R.per.map(function(p){ return p.l+' lote' }));
  var linhas=[h].concat(ordenar(R.rows.slice(), L.ord).map(function(r){ return [r.nome, r.ent, Math.round(r.fl), Math.round(r.lote||0), r.nPer, (r.mediaPer||0).toFixed(2).replace('.',',')]
    .concat(R.per.map(function(p){ var x=r.porPer[p.k]; return x? x.ent : '' }), R.per.map(function(p){ var x=r.porPer[p.k]; return x && x.lote? Math.round(x.lote) : '' })) }));
  var txt='﻿'+linhas.map(function(l){ return l.map(function(v){ v=String(v==null?'':v); return /[;"\n]/.test(v)? '"'+v.replace(/"/g,'""')+'"' : v }).join(';') }).join('\r\n');
  var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([txt],{type:'text/csv;charset=utf-8'})); a.download='lote_medio_entradas_'+L.ano+'.csv'; a.click() }
function bind(r){
  var re=function(){ A.render() };
  if($('lmAno')) $('lmAno').onchange=function(){ L.ano=+this.value; re() };
  r.querySelectorAll('[data-lmcol]').forEach(function(b){ b.onclick=function(){ L.col=b.dataset.lmcol; L.ult=L.col==='mes'? 0 : 13; re() } });
  r.querySelectorAll('[data-lmver]').forEach(function(b){ b.onclick=function(){ L.ver=b.dataset.lmver; re() } });
  r.querySelectorAll('[data-lmo]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); L.ord=b.dataset.lmo; re() } });
  r.querySelectorAll('[data-lmm]').forEach(function(b){ b.onclick=function(){ var k=b.dataset.lmm; L.maq=L.maq.indexOf(k)>=0? L.maq.filter(function(x){ return x!==k }) : L.maq.concat([k]); re() } });
  if($('lmMx')) $('lmMx').onclick=function(){ L.maq=[]; re() };
  if($('lmUlt')) $('lmUlt').onchange=function(){ L.ult=+this.value; re() };
  if($('lmSet')) $('lmSet').onchange=function(){ L.setor=this.value; L.maq=[]; re() };
  var q=$('lmQ'); if(q){ q.oninput=function(){ L.q=q.value; clearTimeout(q._t); q._t=setTimeout(function(){ re(); var n=$('lmQ'); if(n){ n.focus(); n.setSelectionRange(n.value.length, n.value.length) } }, 250) } }
  if($('lmCsv')) $('lmCsv').onclick=csv;
  r.querySelectorAll('tr[data-lmr]').forEach(function(tr){ var ab=function(){ var R=S._lmR, x=R && R.rows.filter(function(y){ return y.k===tr.dataset.lmr })[0]; if(x) detalhe(x) };
    tr.onclick=ab; tr.onkeydown=function(e){ if(e.key==='Enter') ab() } }) }
A.register('kpi-lote', {html:html, bind:bind});

window.KPILote={calcular:calcular, periodosDe:periodosDe, chaveDe:chaveDe, nomePer:nomePer, milhar:milhar, L:L};
})();
