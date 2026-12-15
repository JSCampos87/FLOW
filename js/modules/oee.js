/* OEE por máquina (Indicadores · Produção): #kpi-oee
   OEE = Disponibilidade × Performance × Qualidade, por máquina e TOTAL por setor, para o ano, um mês ou uma semana.
   - Disponibilidade D = horas trabalhadas ÷ horas disponíveis (Registo de horas, kpi_horas + horário padrão: window.KPI.horasDisp).
   - Performance P = uptime ÷ objetivo = (tiragem ÷ horas trabalhadas) ÷ objetivo da máquina (config/kpi.obj), no máximo 100%.
   - Qualidade Q = 1 − não conformes ÷ tiragem. Não conformes = FII e FIQ da máquina no período (Qualidade.incList), só as que contam
     para os indicadores (Qualidade.contaInd: tira as FIQ não procedentes e as FII marcadas "Não"). Quantidade rejeitada (ou, sem ela,
     a afetada), passada para a unidade da tiragem: folhas (FLS tal e qual; CXS/UN ÷ exemplares do MM, ou as folhas que a FII já traz)
     e, na colagem (BMASTER, BVISION), caixas (a tiragem da colagem vem em unidades). Sem unidade = CXS (unidade por omissão do formulário).
     KG, paletes e MM sem exemplares não têm conversão: contam-se à parte ("N incidências sem conversão").
   Os mesmos factos do painel de produção (KPICore + kpi.js: window.KPI.carregarAno), já com as correções validadas.
   window.OEE expõe as funções de cálculo (também usadas por kpiqual.js). */
(function(){
var A=window.App, K=window.KPICore; if(!A || !K) return;
var S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, C='var(--c-ind)';
var MESES=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
var COR_SETOR={'Cortadora':'--c-pas','Impressão':'--c-imp','Corte e Vinco':'--c-cv','Colagem':'--c-col','Contracolagem':'--c-iob'};
var BOM=0.65, ATENCAO=0.45;
var O={ano:null, per:'mes', mes:null, sem:null};
var A_CARREGAR=null;
function KP(){ return window.KPI }
function pad(n){ return ('0'+n).slice(-2) }
function pct(v, d){ return v==null || !isFinite(v)? '–' : fmt(v*100, d==null? 1 : d)+'%' }
function milhar(v){ return v==null || !isFinite(v)? '–' : String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g,' ') }

/* ---------- cálculo (sem interface) ---------- */
function num(v){ if(v==null || v==='') return null; var n=typeof v==='number'? v : parseFloat(String(v).replace(/\s/g,'').replace(',','.')); return isFinite(n)? n : null }
function nrm(s){ return String(s==null?'':s).toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^A-Z0-9]/g,'') }
/* unidade da tiragem no SAP: a colagem regista caixas (UN), as outras máquinas folhas (FL) */
function unSaida(maq){ return K.maqInfo(maq).setor==='Colagem'? 'UN' : 'FL' }
function unidadeDe(i){ var u=nrm(i && i.unidade); if(!u) return 'CXS';
  if(/^(FLS?|FOLHAS?)$/.test(u)) return 'FLS'; if(/^(CXS?|CAIXAS?)$/.test(u)) return 'CXS'; if(/^(UN|UNI|UNID|UNIDADES?|UDS?)$/.test(u)) return 'UN'; return u }
/* exemplares (caixas por folha) do MM, das specs de embalamento */
function exDe(mm){ try{ var s=window.Embalamento && Embalamento.specs? Embalamento.specs()[String(mm||'').trim()] : null; return s && +s.exemplares>0? +s.exemplares : null }catch(e){ return null } }
/* quantidade não conforme de uma incidência, na unidade da tiragem da máquina: {q, via} ou {q:null, motivo} */
function ncDe(i, maq, ex){ ex=ex||exDe;
  var rej=num(i.qtdRejeitada), base=rej!=null? rej : num(i.qtdAfetada), u=unidadeDe(i), un=unSaida(maq), e;
  if(base==null) return {q:null, motivo:'sem quantidade'};
  if(base===0) return {q:0, via:'0'};
  if(un==='FL'){
    if(u==='FLS') return {q:base, via:'folhas'};
    if(u==='CXS' || u==='UN'){ var fr=rej!=null? num(i.folhasRej) : null; if(fr!=null) return {q:fr, via:'folhas da FII'};
      e=ex(i.mm); return e? {q:base/e, via:'÷ '+e+' exemplares'} : {q:null, motivo:'MM sem exemplares'} }
    return {q:null, motivo:'unidade '+u} }
  if(u==='CXS' || u==='UN') return {q:base, via:'caixas'};
  if(u==='FLS'){ e=ex(i.mm); return e? {q:base*e, via:'× '+e+' exemplares'} : {q:null, motivo:'MM sem exemplares'} }
  return {q:null, motivo:'unidade '+u} }
/* máquina da incidência (nome canónico dos dados mestre) → id dos indicadores (KPICore.MAQ); '' se não for uma delas */
var _MK=null;
function maqKpi(v){ if(!v) return ''; var k=A.canonKey? A.canonKey() : '';
  if(!_MK || _MK.k!==k){ var m={}; K.MAQ.forEach(function(x){ [x.id, x.nome, A.canon? A.canon('maquina', x.id) : ''].forEach(function(n){ if(n && !m[nrm(n)]) m[nrm(n)]=x.id }) }); _MK={k:k, m:m} }
  return _MK.m[nrm(A.canon? A.canon('maquina', v) : v)] || _MK.m[nrm(v)] || '' }
/* período de um dia (aaaa-mm-dd), com as mesmas regras dos factos (semana = WEEKNUM do Excel) */
function perDe(d){ d=String(d||'').slice(0,10); if(!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null; return K.periodo(K.segDe(d, 0)) }
/* o = {ano, per:'ano'|'mes'|'sem', mes, sem}; f = facto, período de uma data ou das horas disponíveis */
function noPer(o, f){ return !!f && (o.per==='ano'? f.ano===o.ano : o.per==='mes'? f.ano===o.ano && f.mes===o.mes : f.anoSem===o.ano && f.sem===o.sem) }
function contaQ(i){ var Q=window.Qualidade; return Q && Q.contaInd? Q.contaInd(i) : !(Q && Q.fiqRejeitada && Q.fiqRejeitada(i)) }
/* incidências do período que contam: [{i, maq (id KPI ou ''), r:{q|null}}] */
function incidentes(o, lista, ex){ var Q=window.Qualidade; lista=lista || (Q? Q.incList() : []);
  return lista.filter(function(i){ return i && !i._del && contaQ(i) && noPer(o, perDe(Q && Q.incDate? Q.incDate(i) : (i.dataIncidencia||i.dataReclamacao))) })
    .map(function(i){ var m=maqKpi(i.maqOrigem); return {i:i, maq:m, r:m? ncDe(i, m, ex) : {q:null, motivo:'máquina fora dos indicadores'}} }) }
/* uma linha da tabela: fs = factos da máquina (ou do setor), hDisp = horas disponíveis (null = desconhecidas), ncs = [{q, n, sem}] */
function linha(fs, hDisp, ob, ncs){
  var t=K.somar(fs, ob), ind=K.indicadores(t, hDisp), nc={q:0, n:0, sem:0};
  (ncs||[]).forEach(function(x){ if(x){ nc.q+=x.q; nc.n+=x.n; nc.sem+=x.sem } });
  var Draw=hDisp>0? ind.ht/hDisp : null, D=Draw==null? null : Math.min(1, Draw);
  var Praw=ind.uptime!=null && ind.obj? ind.uptime/ind.obj : null, P=Praw==null? null : Math.min(1, Praw);
  var Q=ind.tiragem>0? Math.max(0, 1-nc.q/ind.tiragem) : null;
  return {hDisp:hDisp, ht:ind.ht, tiragem:ind.tiragem, obj:ind.obj, uptime:ind.uptime, nc:nc, D:D, Draw:Draw, P:P, Praw:Praw, Q:Q, oee:D!=null && P!=null && Q!=null? D*P*Q : null} }
/* tabela: uma linha por máquina (pela ordem do relatório) e TOTAL por setor com mais de uma máquina.
   F = factos do ano, ob = objetivos {maq}, hd = horas disponíveis {maq} do período (ou null), L = incidentes(o) */
function calcular(F, o, ob, hd, L){
  var por={}, NC={}; F.forEach(function(f){ if(noPer(o, f)) (por[f.maq]=por[f.maq]||[]).push(f) });
  (L||[]).forEach(function(x){ if(!x.maq) return; var n=NC[x.maq]=NC[x.maq]||{q:0, n:0, sem:0}; n.n++; if(x.r.q==null) n.sem++; else n.q+=x.r.q });
  var rows=[];
  K.SETORES.forEach(function(st){ var ms=K.MAQ.filter(function(m){ return m.setor===st }), vis=[];
    ms.forEach(function(m){ var fs=por[m.id]||[], x=linha(fs, hd? (hd[m.id]||0) : null, ob, [NC[m.id]]);
      if(!(x.ht>0 || x.tiragem>0 || x.hDisp>0 || x.nc.n)) return; vis.push(m); rows.push(Object.assign(x, {id:m.id, nome:m.nome, setor:st})) });
    if(vis.length>1){ var fs=[], h=hd? 0 : null; vis.forEach(function(m){ fs=fs.concat(por[m.id]||[]); if(hd) h+=hd[m.id]||0 });
      rows.push(Object.assign(linha(fs, h, ob, vis.map(function(m){ return NC[m.id] })), {id:'TOTAL '+st, nome:'TOTAL '+st, setor:st, total:true})) } });
  var semMaq=(L||[]).filter(function(x){ return !x.maq }).length, semConv=(L||[]).filter(function(x){ return x.maq && x.r.q==null }).length;
  return {rows:rows, semMaq:semMaq, semConv:semConv, nInc:(L||[]).length} }
function estado(v){ return v==null? '' : v>=BOM? 'good' : v>=ATENCAO? 'warn' : 'crit' }

/* ---------- dados ---------- */
function factos(){ var c=KP() && KP().carr(); return c && c.ok && c.a===O.ano ? c.F : null }
function carregar(){ var c=KP() && KP().carr(); if((c && c.a===O.ano) || A_CARREGAR===O.ano || !KP()) return;
  A_CARREGAR=O.ano; KP().carregarAno(O.ano).then(function(){ A_CARREGAR=null }).catch(function(){ A_CARREGAR=null; A.toast('Não foi possível carregar os indicadores de '+O.ano+'.') }) }
/* horas disponíveis do período por máquina: a mesma função do relatório de produção (kpi.js) */
function horasDisp(o){ var h=KP() && KP().horasDisp; return typeof h==='function'? h(function(f){ return noPer(o, f) }) : null }
function nomePer(o){ return o.per==='sem'? 'semana '+o.sem+' de '+o.ano : o.per==='mes'? MESES[o.mes-1]+' de '+o.ano : 'ano '+o.ano }
/* filtros de período (Ano · Período · Mês/Semana), partilhados com kpiqual.js */
function filtrosHtml(o, F, pre, extra){
  var ws={}, ms={}; F.forEach(function(f){ if(f.anoSem===o.ano && (f.ht>0 || f.qOut>0)) ws[f.sem]=1; if(f.ano===o.ano && (f.ht>0 || f.qOut>0)) ms[f.mes]=1 });
  ws=Object.keys(ws).map(Number).sort(function(a,b){ return a-b }); ms=Object.keys(ms).map(Number).sort(function(a,b){ return a-b });
  if(ws.indexOf(o.sem)<0) o.sem=ws[ws.length-1]||1; if(ms.indexOf(o.mes)<0) o.mes=ms[ms.length-1]||1;
  var anos=(KP() && KP().anosDisp())||[];
  var sel=function(id, l, v){ return '<label class="small" style="display:flex;gap:6px;align-items:center">'+l+'<select id="'+pre+id+'">'+v+'</select></label>' };
  return '<div class="filters">'+sel('Ano','Ano',anos.map(function(a){ return '<option'+(a===o.ano?' selected':'')+'>'+a+'</option>' }).join(''))+
    sel('Per','Período',[['ano','Ano (acumulado)'],['mes','Mês'],['sem','Semana']].map(function(t){ return '<option value="'+t[0]+'"'+(t[0]===o.per?' selected':'')+'>'+t[1]+'</option>' }).join(''))+
    (o.per==='mes'? sel('Mes','Mês',ms.slice().reverse().map(function(m){ return '<option value="'+m+'"'+(m===o.mes?' selected':'')+'>'+MESES[m-1]+'</option>' }).join('')) : '')+
    (o.per==='sem'? sel('Sem','Semana',ws.slice().reverse().map(function(w){ return '<option value="'+w+'"'+(w===o.sem?' selected':'')+'>S'+pad(w)+'</option>' }).join('')) : '')+(extra||'')+'</div>' }
function filtrosBind(o, pre, aoMudarAno){
  var muda=function(id, k, n){ var el=$(pre+id); if(el) el.onchange=function(){ o[k]=n? +el.value : el.value; if(k==='ano' && aoMudarAno) aoMudarAno(); A.render() } };
  muda('Ano','ano',1); muda('Per','per'); muda('Mes','mes',1); muda('Sem','sem',1) }

/* ---------- ecrã ---------- */
function celEst(v){ var e=estado(v); return v==null? '<span class="mono muted">–</span>' : '<span class="oee-st '+e+'" title="'+(e==='good'?'Bom (≥ 65%)':e==='warn'?'Atenção (45–65%)':'Crítico (< 45%)')+'">'+pct(v)+'</span>' }
function tabela(R){
  var un=function(x){ return x.setor==='Colagem'? 'cx' : 'fl' };
  return '<div class="tw"><table class="t oee-t"><thead><tr><th>Máquina</th><th class="n">Horas disp.</th><th class="n">Horas trab.</th><th class="n">Tiragem</th><th class="n">Objetivo /h</th><th class="n">Uptime /h</th>'+
    '<th class="n">Não conformes</th><th class="n">D</th><th class="n">P</th><th class="n">Q</th><th class="n">OEE</th></tr></thead><tbody>'+
    R.rows.map(function(x){ var c=COR_SETOR[x.setor]||'--c-ind';
      return '<tr class="'+(x.total?'oee-tot':'')+'" style="--c:var('+c+')"><td class="oee-m">'+(x.total? '<b>'+esc(x.nome)+'</b>' : '<b>'+esc(x.nome)+'</b> <span class="small muted">'+esc(x.setor)+'</span>')+'</td>'+
        '<td class="n mono">'+(x.hDisp==null? '–' : fmt(x.hDisp,1))+'</td><td class="n mono">'+fmt(x.ht,1)+'</td><td class="n mono">'+milhar(x.tiragem)+' <small class="muted">'+un(x)+'</small></td>'+
        '<td class="n mono">'+(x.obj? milhar(x.obj) : '<span class="muted" title="Sem objetivo para esta máquina">–</span>')+'</td><td class="n mono">'+milhar(x.uptime)+'</td>'+
        '<td class="n mono" title="'+x.nc.n+' incidência(s)'+(x.nc.sem? ', '+x.nc.sem+' sem conversão' : '')+'">'+milhar(x.nc.q)+(x.nc.n? ' <small class="muted">('+x.nc.n+(x.nc.sem? ', '+x.nc.sem+' s/ conv.' : '')+')</small>' : '')+'</td>'+
        '<td class="n mono"'+(x.Draw>1? ' title="Horas trabalhadas acima das disponíveis ('+pct(x.Draw)+'): conta 100%"' : '')+'>'+pct(x.D)+'</td>'+
        '<td class="n mono"'+(x.Praw>1? ' title="Uptime acima do objetivo ('+pct(x.Praw)+'): conta 100%"' : '')+'>'+pct(x.P)+'</td>'+
        '<td class="n mono">'+pct(x.Q, 2)+'</td><td class="n">'+celEst(x.oee)+'</td></tr>' }).join('')+
    '</tbody></table></div>' }
function comoSeCalcula(R){
  var x=R.rows.filter(function(r){ return !r.total && r.oee!=null }).sort(function(a,b){ return b.ht-a.ht })[0];
  var ex=x? ' Exemplo, <b>'+esc(x.nome)+'</b>: D = '+fmt(x.ht,1)+' h ÷ '+fmt(x.hDisp,1)+' h = '+pct(x.D)+' · P = '+milhar(x.uptime)+' ÷ '+milhar(x.obj)+' = '+pct(x.P)+
    ' · Q = 1 − '+milhar(x.nc.q)+' ÷ '+milhar(x.tiragem)+' = '+pct(x.Q,2)+' → OEE = '+pct(x.D)+' × '+pct(x.P)+' × '+pct(x.Q,2)+' = <b>'+pct(x.oee)+'</b>.' : '';
  return '<div class="panel oee-como"><h2>Como se calcula</h2><p class="small" style="margin:0">'+
    '<b>OEE = Disponibilidade × Performance × Qualidade.</b> '+
    '<b>D</b> = horas trabalhadas ÷ horas disponíveis (Registo de horas). '+
    '<b>P</b> = uptime ÷ objetivo da máquina, com uptime = tiragem ÷ horas trabalhadas (no máximo 100%). '+
    '<b>Q</b> = 1 − não conformes ÷ tiragem: quantidade rejeitada das FII e FIQ da máquina no período que contam para os indicadores, em folhas (caixas na colagem); CXS passam a folhas pelos exemplares do MM. '+
    'TOTAL do setor: as mesmas contas com as somas das máquinas. Semáforo: <span class="oee-st good">≥ 65% bom</span> <span class="oee-st warn">45–65% atenção</span> <span class="oee-st crit">&lt; 45% crítico</span>.'+ex+'</p></div>' }
function html(){
  var anos=(KP() && KP().anosDisp())||[];
  if(!O.ano || anos.indexOf(O.ano)<0) O.ano=anos.length? anos[anos.length-1] : new Date().getFullYear();
  var head=A.head({c:C, mod:'Indicadores · Produção', title:'OEE', p:'Disponibilidade × Performance × Qualidade de cada máquina e de cada setor, com todas as parcelas à vista. Os mesmos dados e correções do painel de produção e as FII / FIQ da Qualidade.',
    acts:'<a class="btn ghost" href="#kpi">Indicadores de produção</a>'});
  if(!KP()) return head+'<div class="panel empty">O módulo dos indicadores de produção não está carregado.</div>';
  if(!anos.length) return head+'<div class="panel empty">Ainda sem semanas importadas do SAP. Use “Importar SAP e validar”.</div>';
  var F=factos(); if(!F){ carregar(); return head+'<div class="panel empty">A carregar os indicadores de '+O.ano+'…</div>' }
  var fil=filtrosHtml(O, F, 'oe'), hd=horasDisp(O), L=incidentes(O), R=calcular(F, O, KP().objMap(O.ano), hd, L);
  var temObj=Object.keys(KP().objMap(O.ano)).some(function(k){ return KP().objMap(O.ano)[k]>0 });
  var avisos=(hd? '' : '<div class="banner">Horas disponíveis indisponíveis neste painel: a Disponibilidade e o OEE ficam vazios.</div>')+
    (temObj? '' : '<div class="banner">Ainda sem objetivos por máquina para '+O.ano+': a Performance e o OEE ficam vazios. Defina-os em Indicadores de produção › Objetivos.</div>');
  var notas=[];
  if(R.semConv) notas.push(R.semConv+' incidência'+(R.semConv>1?'s':'')+' sem conversão (sem quantidade, KG, paletes ou MM sem exemplares): não entram nas não conformes.');
  if(R.semMaq) notas.push(R.semMaq+' incidência'+(R.semMaq>1?'s':'')+' de máquinas fora dos indicadores (ou sem máquina).');
  return head+fil+avisos+comoSeCalcula(R)+
    '<div class="panel" style="margin-top:14px"><div class="ph"><h2>OEE · '+esc(nomePer(O))+'</h2><span class="small muted">'+R.nInc+' FII / FIQ no período</span></div>'+
    (R.rows.length? tabela(R) : '<div class="empty">Sem produção neste período.</div>')+
    (notas.length? '<p class="small muted" style="margin:8px 0 0">'+notas.join(' ')+'</p>' : '')+'</div>';
}
function bind(){ filtrosBind(O, 'oe', function(){ A_CARREGAR=null }) }
A.register('kpi-oee', {html:html, bind:bind});

window.OEE={num:num, unSaida:unSaida, unidadeDe:unidadeDe, exDe:exDe, ncDe:ncDe, maqKpi:maqKpi, perDe:perDe, noPer:noPer, incidentes:incidentes, linha:linha, calcular:calcular, estado:estado,
  filtrosHtml:filtrosHtml, filtrosBind:filtrosBind, nomePer:nomePer, BOM:BOM, ATENCAO:ATENCAO, O:O};
})();
