/* Indicadores › Lote médio e entradas (#kpi-lote, pedido do João, 22/12/2026).
   Aba à parte dos Indicadores de produção (o painel #kpi fica como está): por cliente (ou cortante, ou cliente › cortante),
   as entradas em máquina e o lote médio, semana a semana ou mês a mês, para garantir que nenhum cliente faz setups a mais
   do que o orçamentado / estipulado no contrato.
   Regras (iguais às do painel, js/kpi-core.js):
   - entrada = setup = uma OF diferente numa máquina no período (máquina|OF); uma OF que passa de uma semana para a outra conta nas duas;
   - lote médio = folhas produzidas ÷ entradas (folhas reais; na R908 cada folha S6 = 2 folhas 3B só no total 3B do relatório);
   - por omissão só a Impressão (o planeamento faz-se à impressão).
   Os factos vêm de window.KPI.carregarAno (os mesmos do painel). window.KPILote.calcular serve o relatório semanal (planeamento.js).
   Anos anteriores (2024, 2025…): a BD!_AAAA.xlsx é grande demais para o browser; scripts/kpi_historico.mjs resume-a com o mesmo kpi-core.js
   e o ficheiro kpi_hist_AAAA.json.gz importa-se em "Histórico" (flow_kpi_hist/AAAA, gzip em partes; índice em flow_kpi_hist/_idx).
   "Comparar com" põe ao lado, por cliente, as entradas e o lote médio do mesmo período (mesmas semanas ou meses) desse ano. */
(function(){
var A=window.App, K=window.KPICore; if(!A || !K) return;
var S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, C='var(--c-ind)';
var L={ano:null, col:'sem', ult:13, setor:'Impressão', maq:[], ver:'cli', q:'', ord:'ent', dir:-1, cmp:0};
var H={idx:null, F:{}, a:{}};
var A_CARREGAR=null;
function KP(){ return window.KPI }
function pad(n){ return ('0'+n).slice(-2) }
var MES=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
function milhar(v){ return v==null || !isFinite(v)? '–' : String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g,' ') }
function nomeCli(v){ return v? (A.canon? A.canon('cliente', v) : v) : '' }
/* ---------- histórico (anos anteriores) ---------- */
function histAnos(){ return ((H.idx||{}).anos||[]).map(Number) }
function carregarIdx(){ if(H.idx || H.aIdx || !S.db) return; H.aIdx=1; S.db.doc('kpi_hist/_idx').get().then(function(d){ H.idx=d||{anos:[]}; H.aIdx=0; if(location.hash==='#kpi-lote') A.render() }).catch(function(){ H.idx={anos:[]}; H.aIdx=0 }) }
async function unGz(bytes){ return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text() }
function b64Bytes(b64){ var bin=atob(b64), u=new Uint8Array(bin.length); for(var i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i); return u }
function bytesB64(u){ var s='', i; for(i=0;i<u.length;i+=0x8000) s+=String.fromCharCode.apply(null, u.subarray(i,i+0x8000)); return btoa(s) }
function factosHist(j){ return (j.rows||[]).map(function(r){ return {anoSem:r[0], sem:r[1], ano:r[2], mes:r[3], maq:r[4], of:r[5], cli:r[6], cort:r[7], mat:r[8], matNome:r[8], qOut:r[9], ht:r[10], setup:r[11]} }) }
function histFactos(ano){ if(H.F[ano]) return H.F[ano]; if(H.a[ano] || !S.db) return null; H.a[ano]=1;
  (async function(){ var d=await S.db.doc('kpi_hist/'+ano).get(); if(!d) throw new Error('sem histórico'); var b=d.gz||'';
    for(var i=1;i<(d.partes||1);i++){ var p=await S.db.doc('kpi_hist/'+ano+'_p'+i).get(); b+=p? p.gz : '' }
    H.F[ano]=factosHist(JSON.parse(await unGz(b64Bytes(b)))) })().then(function(){ H.a[ano]=0; if(location.hash==='#kpi-lote') A.render() }).catch(function(){ H.a[ano]=0; H.F[ano]=[]; A.toast('Não foi possível ler o histórico de '+ano+'.') });
  return null }
/* comparação com o período homólogo: valor do outro ano e variação (verde = melhor; inv = menos é melhor, ex.: entradas) */
function hom(a, b, inv){ if(b==null || !isFinite(b)) return ''; var d=b? (a-b)/b*100 : null, bom=d!=null && (inv? d<0 : d>0);
  return L.cmp+': '+(Math.abs(b)>=1000? milhar(b) : fmt(b,0))+(d==null? '' : ' <span class="'+(Math.abs(d)<0.5? 'muted' : bom? 'lm-melhor' : 'lm-pior')+'">('+(d>0?'+':'')+fmt(d,0)+'%)</span>') }
/* para o relatório semanal (planeamento.js): factos de um ano do histórico, sem depender do ecrã */
async function histAsync(ano){ if(H.F[ano]) return H.F[ano]; if(!S.db) return null;
  if(!H.idx){ try{ H.idx=(await S.db.doc('kpi_hist/_idx').get())||{anos:[]} }catch(e){ return null } }
  if(histAnos().indexOf(ano)<0) return null; var d=await S.db.doc('kpi_hist/'+ano).get(); if(!d) return null; var b=d.gz||'';
  for(var i=1;i<(d.partes||1);i++){ var p=await S.db.doc('kpi_hist/'+ano+'_p'+i).get(); b+=p? p.gz : '' }
  H.F[ano]=factosHist(JSON.parse(await unGz(b64Bytes(b)))); return H.F[ano] }
/* o ano em ecrã: o histórico (ano completo) se existir; senão os factos dos Indicadores */
function factosDe(ano){ if(histAnos().indexOf(ano)>=0) return histFactos(ano); var c=KP() && KP().carr(); if(c && c.ok && c.a===ano) return c.F; if(ano===L.ano) carregar(); return null }
function factos(){ return factosDe(L.ano) }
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
/* ordenar: dir 1 = do menor para o maior, -1 = do maior para o menor; o mesmo cabeçalho outra vez inverte */
function valOrd(r, k){ if(k==='nome') return r.nome; if(k==='cEnt') return r.c? r.c.ent : null; if(k==='cLote') return r.c? r.c.lote : null; if(k==='dLote') return r.c && r.c.lote && r.lote? r.lote/r.c.lote-1 : null; return r[k] }
function ordenar(rows, ord, dir){ dir=dir||(ord==='nome'? 1 : -1);
  return rows.sort(function(a,b){ var x=valOrd(a, ord), y=valOrd(b, ord);
    if(x==null && y==null) return b.ent-a.ent; if(x==null) return 1; if(y==null) return -1;
    if(ord==='nome') return dir*String(x).localeCompare(String(y), 'pt'); return dir*(x-y) || b.ent-a.ent }) }
/* períodos do ecrã: os últimos N com dados (0 = todos) */
function periodosDe(F, o, ult){ var P={}; F.forEach(function(f){ if(passa(f, o)) P[chaveDe(f, o.col)]=1 }); var l=Object.keys(P).sort(); return ult>0? l.slice(-ult) : l }

/* ---------- ecrã ---------- */
function maqsSetor(){ return K.MAQ.filter(function(m){ return !L.setor || m.setor===L.setor }) }
function cel(x){ if(!x || !x.ent) return '<td class="lm-c vaz"></td>';
  var nv=x.ent>=4? 'n4' : x.ent>=3? 'n3' : x.ent>=2? 'n2' : 'n1';
  return '<td class="lm-c '+nv+'" title="'+x.ent+' entrada'+(x.ent===1?'':'s')+' · '+milhar(x.fl)+' folhas · lote médio '+milhar(x.lote)+'"><b>'+x.ent+'</b><small>'+(x.lote!=null? fmt(x.lote/1000, x.lote<10000? 1 : 0)+'k' : '')+'</small></td>' }
function grelha(R){
  var rows=ordenar(R.rows.slice(), L.ord, L.dir), q=A.norm? A.norm(L.q) : L.q.toLowerCase(), C2=R.cmp;
  if(q) rows=rows.filter(function(r){ return (A.norm? A.norm(r.nome) : r.nome.toLowerCase()).indexOf(q)>=0 });
  if(!rows.length) return '<div class="panel empty">Sem entradas neste período com estes filtros.</div>';
  var seta=function(k){ return L.ord===k? (L.dir>0? ' ▲' : ' ▼') : '' }, th=function(k, l, t){ return '<th class="n'+(L.ord===k?' on':'')+'" aria-sort="'+(L.ord===k? (L.dir>0?'ascending':'descending') : 'none')+'"><button type="button" class="lk" data-lmo="'+k+'" title="'+esc(t||'Ordenar')+' (clique outra vez para inverter)">'+l+seta(k)+'</button></th>' };
  return '<div class="tw lm-tw"><table class="t lm-t"><thead><tr><th class="lm-n"><button type="button" class="lk" data-lmo="nome" title="Ordenar pelo nome (clique outra vez para inverter)">'+({cli:'Cliente', cort:'Cortante', clicort:'Cliente › Cortante'}[L.ver])+seta('nome')+'</button></th>'+
    th('ent','Entradas')+th('fl','Folhas')+th('lote','Lote médio')+
    th('nPer', (L.col==='mes'?'Meses':'Semanas')+' c/ entrada', (L.col==='mes'?'Meses':'Semanas')+' em que entrou em máquina')+th('mediaPer', 'Média / '+(L.col==='mes'?'mês':'sem.'), 'Entradas ÷ '+(L.col==='mes'?'meses':'semanas')+' do período')+
    (C2? th('cEnt','Entradas '+C2.ano, 'Mesmo período de '+C2.ano)+th('cLote','Lote '+C2.ano, 'Lote médio no mesmo período de '+C2.ano)+th('dLote','Δ lote', 'Lote médio deste período face a '+C2.ano) : '')+
    R.per.map(function(p){ return '<th class="lm-p">'+esc(p.l)+'</th>' }).join('')+'</tr></thead><tbody>'+
    rows.slice(0,400).map(function(r){ return '<tr data-lmr="'+esc(r.k)+'" tabindex="0"><td class="lm-n"><b>'+esc(r.nome)+'</b></td><td class="n mono">'+r.ent+'</td><td class="n mono">'+milhar(r.fl)+'</td><td class="n mono">'+milhar(r.lote)+'</td>'+
      '<td class="n mono">'+r.nPer+' <small class="muted">/ '+R.per.length+'</small></td><td class="n mono">'+fmt(r.mediaPer||0, 1)+'</td>'+(C2? celCmp(r) : '')+R.per.map(function(p){ return cel(r.porPer[p.k]) }).join('')+'</tr>' }).join('')+
    '<tr class="lm-tot"><td class="lm-n"><b>Total</b></td><td class="n mono"><b>'+R.tot.ent+'</b></td><td class="n mono"><b>'+milhar(R.tot.fl)+'</b></td><td class="n mono"><b>'+milhar(R.tot.lote)+'</b></td><td></td><td class="n mono"><b>'+fmt(R.tot.mediaPer||0,1)+'</b></td>'+(C2? celCmp({ent:R.tot.ent, lote:R.tot.lote, c:C2.tot}, 1) : '')+
      R.per.map(function(p){ var x=R.tot.porPer[p.k]; return '<td class="lm-c tot" title="'+(x? milhar(x.fl)+' folhas · lote médio '+milhar(x.lote) : '')+'"><b>'+(x? x.ent : '')+'</b><small>'+(x && x.lote? fmt(x.lote/1000,0)+'k' : '')+'</small></td>' }).join('')+'</tr>'+
    '</tbody></table></div>'+(rows.length>400? '<p class="small muted">A mostrar 400 de '+rows.length+'. Procure para ver os outros.</p>' : '') }
function celCmp(r, b){ var c=r.c, d=c && c.lote && r.lote? r.lote/c.lote-1 : null, w=function(t){ return b? '<b>'+t+'</b>' : t };
  return '<td class="n mono lm-cmp">'+(c? w(c.ent) : '–')+'</td><td class="n mono lm-cmp">'+(c? w(milhar(c.lote)) : '–')+'</td>'+
    '<td class="n mono lm-cmp">'+(d==null? '' : '<span class="'+(d<-0.1? 'lm-pior' : d>0.1? 'lm-melhor' : 'muted')+'">'+(d>0?'+':'')+fmt(d*100,0)+'%</span>')+'</td>' }
function detalhe(r){
  A.showModal('<h2>'+esc(r.nome)+'</h2><p class="muted" style="margin:0 0 10px">'+r.ent+' entradas · '+milhar(r.fl)+' folhas · lote médio '+milhar(r.lote)+'</p>'+
    A.table(r.det.map(function(d, i){ return Object.assign({id:'d'+i}, d) }), [
      {l:L.col==='mes'?'Mês':'Semana', v:function(d){ return esc(nomePer(d.per)) }}, {l:'Máquina', v:function(d){ return esc(K.maqInfo(d.maq).nome) }},
      {l:'OF', v:function(d){ return d.of? '<a href="#of-'+esc(d.of)+'">'+esc(d.of)+'</a>' : '–' }}, {l:'Material', v:function(d){ return esc(d.mat) }},
      {l:L.ver==='cort'?'Cliente':'Cortante', v:function(d){ return esc(L.ver==='cort'? d.cli : d.cort) }},
      {l:'Folhas', n:1, v:function(d){ return '<span class="mono">'+milhar(d.fl)+'</span>' }}, {l:'Horas', n:1, v:function(d){ return '<span class="mono">'+fmt(d.ht,1)+'</span>' }}], {max:600})+
    '<div class="foot"><button class="btn" id="lmX">Fechar</button></div>', function(){ $('lmX').onclick=A.closeModal }) }
function html(){
  carregarIdx(); var anos=((KP() && KP().anosDisp())||[]).concat(histAnos()).filter(function(a, i, l){ return l.indexOf(a)===i }).sort();
  if(!L.ano || anos.indexOf(L.ano)<0) L.ano=anos.length? anos[anos.length-1] : new Date().getFullYear();
  var head=A.head({c:C, mod:'Indicadores · Produção', title:'Lote médio e entradas', p:'Quantas vezes cada cliente entrou em máquina e com que lote médio, semana a semana ou mês a mês. Um setup custa muito dinheiro: cada cliente deve entrar conforme o orçamentado e o contrato. Clique numa linha para ver as OF.',
    acts:'<a class="btn ghost" href="#kpi">Indicadores de produção</a>'+(A.toolOk && A.toolOk('planeamento')? '<a class="btn ghost" href="#planeamento">Planeamento</a>' : '')+'<button class="btn" id="lmHist">Histórico</button><button class="btn" id="lmCsv">Exportar CSV</button>'});
  if(!KP()) return head+'<div class="panel empty">Os indicadores de produção não estão carregados.</div>';
  if(!anos.length && H.idx) return head+'<div class="panel empty">Ainda sem semanas importadas do SAP. Use “Importar SAP e validar”.</div>';
  var F=factos(); if(!F) return head+'<div class="panel empty">A carregar os indicadores de '+L.ano+'…</div>';
  var o={ano:L.ano, col:L.col, setor:L.setor, maq:L.maq, ver:L.ver}; o.per=periodosDe(F, o, L.ult);
  var R=calcular(F, o); S._lmR=R;
  var anosCmp=histAnos().concat(anos).filter(function(a, i, l){ return a!==L.ano && l.indexOf(a)===i }).sort(function(a,b){ return b-a });
  if(L.cmp && anosCmp.indexOf(L.cmp)<0) L.cmp=0;
  /* período homólogo por omissão (João, 22/12/2026: como nas FII/FIQ): o ano anterior, se houver histórico */
  if(!L.cmpTocado && !L.cmp && anosCmp.indexOf(L.ano-1)>=0) L.cmp=L.ano-1;
  var F2=L.cmp? factosDe(L.cmp) : null, carregaCmp=L.cmp && !F2;
  if(F2){ var o2=Object.assign({}, o, {ano:L.cmp, per:o.per.map(function(k){ return L.cmp+k.slice(4) })}), R2=calcular(F2, o2), mp={};
    R2.rows.forEach(function(x){ mp[x.k]=x }); R.rows.forEach(function(x){ x.c=mp[x.k]||null }); R.cmp={ano:L.cmp, tot:R2.tot, rows:R2.rows, so:R2.rows.filter(function(x){ return !R.rows.some(function(y){ return y.k===x.k }) })} }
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
      (anosCmp.length? '<select id="lmCmp" aria-label="Comparar com"><option value="0">Sem comparação</option>'+anosCmp.map(function(a){ return '<option value="'+a+'"'+(a===L.cmp?' selected':'')+'>Comparar com '+a+'</option>' }).join('')+'</select>' : '')+
    '</div>'+(carregaCmp? '<div class="banner">A carregar '+L.cmp+'…</div>' : '')+
    '<div class="chips" style="margin:-4px 0 12px"><span class="small muted">Máquinas</span>'+maqsSetor().map(function(m){ var on=L.maq.indexOf(m.id)>=0; return '<button type="button" class="chip'+(on?' on':'')+'" data-lmm="'+esc(m.id)+'" aria-pressed="'+on+'">'+esc(m.nome)+'</button>' }).join('')+
      (L.maq.length? '<button type="button" class="btn sm ghost" id="lmMx">Todas</button>' : '')+'</div>'+
    A.kpis([{v:R.tot.ent, l:'Entradas (setups)', s:(R.cmp? hom(R.tot.ent, R.cmp.tot.ent, true)+'<br>' : '')+R.per.length+' '+(L.col==='mes'? 'meses' : 'semanas')+' · média '+fmt(R.tot.mediaPer||0,1)+' por '+(L.col==='mes'?'mês':'semana')},
      {v:milhar(R.tot.lote), l:'Lote médio', s:(R.cmp && R.cmp.tot.lote? hom(R.tot.lote, R.cmp.tot.lote)+'<br>' : '')+milhar(R.tot.fl)+' folhas', cls:R.cmp && R.cmp.tot.lote? (R.tot.lote>=R.cmp.tot.lote? 'ok' : 'warn') : ''},
      {v:nCli, l:{cli:'Clientes', cort:'Cortantes', clicort:'Cliente › cortante'}[L.ver]+' com entradas', s:R.cmp? hom(nCli, R.cmp.rows.length, true) : ''},
      {v:milhar(R.tot.fl), l:'Folhas', s:R.cmp && R.cmp.tot.fl? hom(R.tot.fl, R.cmp.tot.fl) : ''},
      {v:top? esc(top.nome.slice(0,26)) : '–', l:'Mais entradas', s:top? top.ent+' entradas · lote '+milhar(top.lote) : ''}])+
    grelha(R)+(R.cmp && R.cmp.so.length? '<p class="small muted"><b>Só em '+R.cmp.ano+'</b> (no mesmo período, sem entradas agora): '+esc(R.cmp.so.sort(function(a,b){ return b.ent-a.ent }).slice(0,25).map(function(x){ return x.nome+' ('+x.ent+')' }).join(', '))+'.</p>' : '')+
    '<p class="small muted">Em cada célula: <b>n.º de entradas</b> e, por baixo, o lote médio em milhares de folhas. Entrada = uma OF numa máquina no período (como o N.º entradas do painel); uma OF que passa de uma semana para a outra conta nas duas. '+
      'Lote médio = folhas produzidas ÷ entradas. Mais escuro = mais entradas no mesmo período.</p>' }
function podeHist(){ return !!S.admin || S.nivel==='master' || A.can('producao') || (S.nivel!=='diretor' && (A.NIVEL_R[S.nivel]||0)>=2) }
function historico(){ var I=H.idx||{anos:[]}, info=I.info||{};
  A.showModal('<h2>Histórico de anos anteriores</h2><p class="muted" style="margin:0 0 8px">Para comparar o lote médio e as entradas com 2024, 2025…: a base de dados anual (BD!_AAAA.xlsx) é grande demais para o browser. '+
    'No PC, corra <code>node --max-old-space-size=8000 scripts/kpi_historico.mjs "…\\BD!_AAAA.xlsx"</code>: faz as mesmas contas dos Indicadores e grava <b>kpi_hist_AAAA.json.gz</b> em %LOCALAPPDATA%\\FLOW\\historico. Escolha aqui esse ficheiro.</p>'+
    (histAnos().length? '<ul>'+histAnos().map(function(a){ var x=info[a]||{}; return '<li><b>'+a+'</b>: '+esc(x.fonte||'')+(x.linhas? ' · '+milhar(x.linhas)+' linhas' : '')+(x.em? ' · importado em '+esc(String(x.em).slice(0,10))+(x.por? ' por '+esc(x.por) : '') : '')+'</li>' }).join('')+'</ul>' : '<p class="small">Ainda sem anos anteriores.</p>')+
    (podeHist()? '<div class="filters"><label class="btn">Escolher kpi_hist_AAAA.json.gz<input type="file" id="lmHf" accept=".gz,.json" hidden></label><span class="small" id="lmHs"></span></div>' : '<p class="small muted">Só os supervisores dos indicadores importam o histórico.</p>')+
    '<div class="foot"><button class="btn" id="lmHx">Fechar</button></div>', function(){ $('lmHx').onclick=A.closeModal; var f=$('lmHf'); if(!f) return;
      f.onchange=async function(){ var fi=f.files[0]; if(!fi) return; var st=$('lmHs'); st.textContent='A ler…';
        try{ var u=new Uint8Array(await fi.arrayBuffer()), gz=u[0]===0x1f && u[1]===0x8b, txt=gz? await unGz(u) : new TextDecoder().decode(u), j=JSON.parse(txt);
          if(!(j.ano>2000) || !Array.isArray(j.rows) || !j.rows.length) throw new Error('não é um ficheiro kpi_hist');
          if(!gz) u=new Uint8Array(await new Response(new Blob([txt]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
          var b64=bytesB64(u), PARTE=900000, n=Math.max(1, Math.ceil(b64.length/PARTE)), ano=j.ano;
          for(var i=1;i<n;i++){ st.textContent='A gravar '+(i+1)+'/'+n+'…'; await A.put('kpi_hist', ano+'_p'+i, {parte:i, gz:b64.slice(i*PARTE,(i+1)*PARTE)}) }
          await A.put('kpi_hist', String(ano), {ano:ano, fonte:j.fonte||fi.name, gerado:j.gerado||'', linhas:j.rows.length, partes:n, gz:b64.slice(0,PARTE)});
          var anos2=histAnos().filter(function(a){ return a!==ano }).concat([ano]).sort(), inf=Object.assign({}, info); inf[ano]={fonte:j.fonte||fi.name, linhas:j.rows.length, em:A.nowIso(), por:S.names[S.uid]||''};
          await A.put('kpi_hist', '_idx', {anos:anos2, info:inf}); H.idx={anos:anos2, info:inf}; H.F[ano]=factosHist(j);
          A.closeModal(); A.toast('Histórico de '+ano+' importado ('+milhar(j.rows.length)+' linhas).'); if(!L.cmp && ano!==L.ano) L.cmp=ano; A.render() }
        catch(e){ st.textContent='Não foi possível importar: '+(e.message||e) } } }) }
function csv(){ var R=S._lmR; if(!R) return;
  var h=['Nome','Entradas','Folhas','Lote medio','Periodos com entrada','Media por periodo'].concat(R.per.map(function(p){ return p.l+' entradas' }), R.per.map(function(p){ return p.l+' lote' }));
  if(R.cmp) h=h.concat(['Entradas '+R.cmp.ano, 'Lote medio '+R.cmp.ano]);
  var linhas=[h].concat(ordenar(R.rows.slice(), L.ord, L.dir).map(function(r){ return [r.nome, r.ent, Math.round(r.fl), Math.round(r.lote||0), r.nPer, (r.mediaPer||0).toFixed(2).replace('.',',')]
    .concat(R.per.map(function(p){ var x=r.porPer[p.k]; return x? x.ent : '' }), R.per.map(function(p){ var x=r.porPer[p.k]; return x && x.lote? Math.round(x.lote) : '' }), R.cmp? [r.c? r.c.ent : '', r.c && r.c.lote? Math.round(r.c.lote) : ''] : []) }));
  var txt='﻿'+linhas.map(function(l){ return l.map(function(v){ v=String(v==null?'':v); return /[;"\n]/.test(v)? '"'+v.replace(/"/g,'""')+'"' : v }).join(';') }).join('\r\n');
  var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([txt],{type:'text/csv;charset=utf-8'})); a.download='lote_medio_entradas_'+L.ano+'.csv'; a.click() }
function bind(r){
  var re=function(){ A.render() };
  if($('lmAno')) $('lmAno').onchange=function(){ L.ano=+this.value; if(L.cmp===L.ano) L.cmp=0; re() };
  r.querySelectorAll('[data-lmcol]').forEach(function(b){ b.onclick=function(){ L.col=b.dataset.lmcol; L.ult=L.col==='mes'? 0 : 13; re() } });
  r.querySelectorAll('[data-lmver]').forEach(function(b){ b.onclick=function(){ L.ver=b.dataset.lmver; re() } });
  r.querySelectorAll('[data-lmo]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); var k=b.dataset.lmo; if(L.ord===k) L.dir=-L.dir; else { L.ord=k; L.dir=k==='nome'? 1 : -1 } re() } });
  if($('lmCmp')) $('lmCmp').onchange=function(){ L.cmp=+this.value; L.cmpTocado=1; re() };
  if($('lmHist')) $('lmHist').onclick=historico;
  r.querySelectorAll('[data-lmm]').forEach(function(b){ b.onclick=function(){ var k=b.dataset.lmm; L.maq=L.maq.indexOf(k)>=0? L.maq.filter(function(x){ return x!==k }) : L.maq.concat([k]); re() } });
  if($('lmMx')) $('lmMx').onclick=function(){ L.maq=[]; re() };
  if($('lmUlt')) $('lmUlt').onchange=function(){ L.ult=+this.value; re() };
  if($('lmSet')) $('lmSet').onchange=function(){ L.setor=this.value; L.maq=[]; re() };
  var q=$('lmQ'); if(q){ q.oninput=function(){ L.q=q.value; clearTimeout(q._t); q._t=setTimeout(function(){ re(); var n=$('lmQ'); if(n){ n.focus(); n.setSelectionRange(n.value.length, n.value.length) } }, 250) } }
  if($('lmCsv')) $('lmCsv').onclick=csv;
  r.querySelectorAll('tr[data-lmr]').forEach(function(tr){ var ab=function(){ var R=S._lmR, x=R && R.rows.filter(function(y){ return y.k===tr.dataset.lmr })[0]; if(x) detalhe(x) };
    tr.onclick=ab; tr.onkeydown=function(e){ if(e.key==='Enter') ab() } }) }
A.register('kpi-lote', {html:html, bind:bind});

window.KPILote={histAsync:histAsync, histSync:function(a){ return H.F[a]||null }, calcular:calcular, periodosDe:periodosDe, chaveDe:chaveDe, nomePer:nomePer, milhar:milhar, L:L};
})();
