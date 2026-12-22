/* Qualidade por operador (Indicadores · Produção): #kpi-qual
   Para cada operador no período (ano, mês ou semana): tiragem (factos do SAP, como o Uptime por operador), não conformes das FII / FIQ
   em que está em "Onde foi cometido o erro › Operador(es)" (lista separada por vírgulas; cada nome passa pelos dados mestre),
   n.º de incidências e taxa de qualidade = 1 − não conformes ÷ tiragem.
   Não conformes: as regras do OEE (window.OEE.ncDe, js/modules/oee.js): só as incidências que contam para os indicadores, na unidade
   da tiragem da máquina (folhas; caixas na colagem). Uma incidência com dois operadores conta inteira para cada um.
   Pódio "Melhores em qualidade": maior taxa; empate (ex.: 100%) desempata pela tiragem. Só entra quem tem a tiragem mínima (no ecrã).
   Top 3 a melhorar (pedido do João, 22/12/2026): menor taxa entre quem tem a tiragem mínima e não conformes; empate pelos mais não conformes; sem repetir o pódio. */
(function(){
var A=window.App, K=window.KPICore; if(!A || !K) return;
var S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, C='var(--c-ind)';
var O={ano:null, per:'mes', mes:null, sem:null, min:20000};
var A_CARREGAR=null;
function KP(){ return window.KPI }
function OE(){ return window.OEE }
function milhar(v){ return v==null || !isFinite(v)? '–' : String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g,' ') }
function pct(v, d){ return v==null || !isFinite(v)? '–' : fmt(v*100, d==null? 2 : d)+'%' }
function nomeOp(v, num){ return A.opNome? A.opNome(v, num) : v||'' }
function nomeMaq(id){ return K.maqInfo(id).nome }

/* ---------- cálculo (sem interface) ---------- */
/* nas FII / FIQ o operador vem pelo nome curto; na produção pelo nome do SAP. Se o nome dos dados mestre não bater com nenhum
   operador com tiragem, procura o operador cujo nome tem o mesmo primeiro nome e todos os outros (só se houver um), como em operador.js */
var NAO_OP=/^(nao aplicavel|n\/?a|na|-|desconhecido|varios|outros?)$/;
function semAc(s){ return String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'') }
function palavras(s){ return semAc(String(s||'').replace(/\s*\(\d+\)\s*$/,'')).split(/[^a-z0-9]+/).filter(function(w){ return w.length>1 && ['da','de','do','das','dos','e'].indexOf(w)<0 }) }
function resolvedor(P){ var cand=[], memo={};
  Object.keys(P).forEach(function(op){ var r=A.opRec? A.opRec(op) : null; [op].concat(Object.keys(P[op].nomes||{}), r && r.nomeCompleto? [r.nomeCompleto] : [], (r && r.aliases)||[]).forEach(function(n){ var w=palavras(n); if(w.length) cand.push({op:op, w:w}) }) });
  return function(x){ if(x in memo) return memo[x]; var n=nomeOp(x), r=n;
    if(NAO_OP.test(semAc(x).trim())) r='';
    else if(!P[n]){ var w=palavras(x), ops={}; if(w.length>=2) cand.forEach(function(c){ if(c.w[0]===w[0] && w.every(function(p){ return c.w.indexOf(p)>=0 })) ops[c.op]=1 });
      var k=Object.keys(ops); if(k.length===1) r=k[0] }
    return memo[x]=r } }
/* FII detetada pelo próprio operador: os não conformes contam só autoDetFII % para ele (Critérios da performance; pedido do João, 15/12/2026) */
function fatorProprio(){ var v=(A.cfg('perfOp')||{}).autoDetFII; v=v==null? 50 : +v; return isFinite(v)? Math.max(0, Math.min(100, v))/100 : 0.5 }
function proprio(i, op, res){ if(!i || i.tipo!=='FII') return false; if(/^s/i.test(String(i.autoDetecao||''))) return true; return !!i.opDetetou && res(String(i.opDetetou).trim())===op }
function opsDe(i, res){ var v={}; String(i.opOrigem||'').split(/[,;\/]/).forEach(function(x){ x=x.trim(); if(x){ var n=res(x); if(n) v[n]=1 } }); return Object.keys(v) }
/* F = factos do ano, o = período, L = OEE.incidentes(o). Devolve {ops:[…], maqs:[{id, ops}], semTir:[…], nInc} */
function calcular(F, o, L){
  var P={};
  F.forEach(function(f){ if(!OE().noPer(o, f) || !(f.ht>0 || f.qOut>0)) return; var op=nomeOp(f.op, f.opNum); if(!op) return;
    var x=P[op]=P[op]||{op:op, q:0, ht:0, nc:0, n:0, sem:0, L:[], maq:{}, nomes:{}}; x.nomes[f.op]=1; x.q+=f.qOut||0; x.ht+=f.ht||0;
    var m=x.maq[f.maq]=x.maq[f.maq]||{q:0, ht:0, nc:0, n:0, sem:0}; m.q+=f.qOut||0; m.ht+=f.ht||0 });
  var res=resolvedor(P), semTir={};
  (L||[]).forEach(function(y){ opsDe(y.i, res).forEach(function(op){ var x=P[op];
    if(!x){ (semTir[op]=semTir[op]||{op:op, n:0}).n++; return }
    var fp=proprio(y.i, op, res)? fatorProprio() : 1, nc=y.r.q==null? null : y.r.q*fp; if(fp<1) x.proprias=(x.proprias||0)+1;
    x.n++; x.L.push(y); if(nc==null) x.sem++; else x.nc+=nc;
    if(y.maq){ var m=x.maq[y.maq]=x.maq[y.maq]||{q:0, ht:0, nc:0, n:0, sem:0}; m.n++; if(nc==null) m.sem++; else m.nc+=nc } }) });
  var taxa=function(q, nc){ return q>0? Math.max(0, 1-nc/q) : null };
  var ops=Object.keys(P).map(function(k){ var x=P[k]; x.taxa=taxa(x.q, x.nc);
    x.principal=Object.keys(x.maq).sort(function(a,b){ return x.maq[b].q-x.maq[a].q })[0]||''; return x });
  var ordem=function(a,b){ return (b.taxa==null? -1 : b.taxa)-(a.taxa==null? -1 : a.taxa) || b.q-a.q };
  var top=ops.filter(function(x){ return x.taxa!=null && x.q>=o.min }).sort(ordem);
  var maqs=K.MAQ.map(function(m){ var L2=ops.filter(function(x){ var y=x.maq[m.id]; return y && (y.q>0 || y.n) }).map(function(x){ var y=x.maq[m.id];
      return {op:x.op, q:y.q, ht:y.ht, nc:y.nc, n:y.n, sem:y.sem, taxa:taxa(y.q, y.nc)} }).sort(ordem);
    return {id:m.id, setor:m.setor, ops:L2} }).filter(function(m){ return m.ops.length });
  var pior=top.filter(function(x){ return x.nc>0 && x.taxa<1 }).sort(function(a,b){ return a.taxa-b.taxa || b.nc-a.nc }).filter(function(x){ return top.slice(0,3).indexOf(x)<0 });
  return {ops:ops.sort(ordem), top:top, pior:pior, maqs:maqs, semTir:Object.keys(semTir).map(function(k){ return semTir[k] }), nInc:(L||[]).length} }

/* ---------- dados ---------- */
function factos(){ var c=KP() && KP().carr(); return c && c.ok && c.a===O.ano ? c.F : null }
function carregar(){ var c=KP() && KP().carr(); if((c && c.a===O.ano) || A_CARREGAR===O.ano || !KP()) return;
  A_CARREGAR=O.ano; KP().carregarAno(O.ano).then(function(){ A_CARREGAR=null }).catch(function(){ A_CARREGAR=null; A.toast('Não foi possível carregar os indicadores de '+O.ano+'.') }) }

/* ---------- ecrã ---------- */
function nv(op){ var r=A.opRec && A.opRec(op); return r? r.nome : ((A.curtoFotoOp && A.curtoFotoOp(op))||op) }
function un(maq){ return OE().unSaida(maq)==='UN'? 'cx' : 'fl' }
function celTaxa(v){ var e=v==null? '' : v>=0.999? 'good' : v>=0.995? 'warn' : 'crit';
  return v==null? '<span class="mono muted">–</span>' : '<span class="oee-st '+e+'">'+pct(v)+'</span>' }
function cartao(x, i, pior){ if(!x) return '<div class="kop-c vazio">—</div>'; var f=A.fotoOp && A.fotoOp(x.op);
  return '<div class="kop-c"><span class="kop-ph">'+(f? '<img src="'+f+'" alt="">' : '')+'</span><div>'+(pior? '<div class="kop-m kq-pior">'+(i+1)+'º a melhorar</div>' : '<div class="kop-m m'+(i+1)+'">'+(i+1)+'º</div>')+'<b title="'+esc(x.op)+'">'+esc(nv(x.op))+'</b>'+
    '<div class="small" style="color:var(--info)">'+esc(x.principal? nomeMaq(x.principal)+' · '+K.maqInfo(x.principal).setor : '')+'</div>'+
    '<div class="kop-pc">'+pct(x.taxa)+'</div><div class="small muted">Tiragem '+milhar(x.q)+' · '+milhar(x.nc)+' não conformes · '+x.n+' incidência'+(x.n===1?'':'s')+'</div></div></div>' }
function tabelaMaq(m){ var c={'Cortadora':'--c-pas','Impressão':'--c-imp','Corte e Vinco':'--c-cv','Colagem':'--c-col','Contracolagem':'--c-iob'}[m.setor]||'--c-ind';
  return '<div class="panel kq-maq" style="margin-bottom:14px;--c:var('+c+')"><div class="ph"><h2>'+esc(nomeMaq(m.id))+'</h2><span class="small muted">'+esc(m.setor)+' · tiragem em '+(un(m.id)==='cx'? 'caixas' : 'folhas')+'</span></div>'+
    A.table(m.ops.map(function(x, i){ return Object.assign({id:m.id+'|'+x.op, pos:i+1}, x) }), [
      {l:'#', n:1, v:function(r){ return '<span class="mono muted">'+r.pos+'</span>' }},
      {l:'Operador', v:function(r){ return '<b title="'+esc(r.op)+'">'+esc(nv(r.op))+'</b>' }},
      {l:'Horas', n:1, v:function(r){ return '<span class="mono">'+fmt(r.ht,1)+'</span>' }},
      {l:'Tiragem', n:1, v:function(r){ return '<span class="mono">'+milhar(r.q)+'</span>' }},
      {l:'Não conformes', n:1, v:function(r){ return '<span class="mono">'+milhar(r.nc)+'</span>' }},
      {l:'Incidências', n:1, v:function(r){ return r.n? '<span class="mono">'+r.n+'</span>'+(r.sem? ' <small class="muted">('+r.sem+' s/ conv.)</small>' : '') : '' }},
      {l:'Taxa de qualidade', n:1, v:function(r){ return celTaxa(r.taxa) }}])+'</div>' }
function html(){
  var anos=(KP() && KP().anosDisp())||[];
  if(!O.ano || anos.indexOf(O.ano)<0) O.ano=anos.length? anos[anos.length-1] : new Date().getFullYear();
  var head=A.head({c:C, mod:'Indicadores · Produção', title:'Qualidade por operador', p:'A tiragem de cada operador e as folhas não conformes das FII / FIQ em que está como origem do erro: taxa de qualidade = 1 − não conformes ÷ tiragem. Pódio dos melhores, e a tabela de cada máquina.',
    acts:'<a class="btn ghost" href="#kpi-op">Uptime por operador</a>'});
  if(!KP() || !OE()) return head+'<div class="panel empty">Os módulos dos indicadores de produção e do OEE não estão carregados.</div>';
  if(!anos.length) return head+'<div class="panel empty">Ainda sem semanas importadas do SAP. Use “Importar SAP e validar”.</div>';
  var F=factos(); if(!F){ carregar(); return head+'<div class="panel empty">A carregar os indicadores de '+O.ano+'…</div>' }
  var extra='<label class="small" style="display:flex;gap:6px;align-items:center" title="Tiragem mínima no período para entrar no pódio: amostras pequenas não ganham">Pódio: tiragem mín.<input id="kqMin" type="number" min="0" step="1000" value="'+O.min+'" style="width:96px"></label>';
  var fil=OE().filtrosHtml(O, F, 'kq', extra), L=OE().incidentes(O), R=calcular(F, O, L);
  var podio=[0,1,2].map(function(i){ return R.top[i] });
  if(A.lerFotosOp) A.lerFotosOp(R.top.slice(0,3).concat(R.pior.slice(0,3)).map(function(x){ return x.op })).then(function(n){ if(n && location.hash==='#kpi-qual') A.render() });
  var tNc=R.ops.reduce(function(s,x){ return s+x.nc },0), tQ=R.ops.reduce(function(s,x){ return s+x.q },0), comInc=R.ops.filter(function(x){ return x.n }).length;
  return head+fil+
    A.kpis([{v:R.ops.length, l:'Operadores com tiragem', s:OE().nomePer(O)}, {v:R.nInc, l:'FII / FIQ no período', s:'só as que contam para os indicadores'},
      {v:comInc, l:'Operadores com incidências', cls:comInc? 'warn' : ''}, {v:pct(tQ>0? 1-tNc/tQ : null), l:'Taxa de qualidade global', s:milhar(tNc)+' não conformes em '+milhar(tQ)}])+
    '<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>Melhores em qualidade</h2><span class="small muted">Maior taxa de qualidade; empate pela maior tiragem · só com tiragem ≥ '+milhar(O.min)+' no período ('+R.top.length+' operador'+(R.top.length===1?'':'es')+')</span></div>'+
      (R.top.length? '<div class="kop-pod">'+podio.map(cartao).join('')+'</div>' : '<div class="empty">Ninguém com a tiragem mínima neste período. Baixe a tiragem mínima.</div>')+'</div>'+
    '<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>Top 3 a melhorar</h2><span class="small muted">Menor taxa de qualidade; empate pelos mais não conformes · só com tiragem ≥ '+milhar(O.min)+' e não conformes no período</span></div>'+
      (R.pior.length? '<div class="kop-pod">'+[0,1,2].map(function(i){ return cartao(R.pior[i], i, true) }).join('')+'</div>' : '<div class="empty">Ninguém com não conformes neste período, além do pódio.</div>')+'</div>'+
    '<div class="panel" style="margin-bottom:14px"><p class="small" style="margin:0"><b>Taxa de qualidade = 1 − não conformes ÷ tiragem.</b> Tiragem: a do SAP no período (folhas; caixas na colagem). '+
      'Não conformes: quantidade rejeitada (ou, sem ela, a afetada) das FII e FIQ que contam para os indicadores, em que o operador está como origem do erro; CXS passam a folhas pelos exemplares do MM. '+
      'Uma incidência com vários operadores conta para cada um. Cor: <span class="oee-st good">≥ 99,9%</span> <span class="oee-st warn">99,5–99,9%</span> <span class="oee-st crit">&lt; 99,5%</span>.</p></div>'+
    R.maqs.map(tabelaMaq).join('')+
    (R.semTir.length? '<p class="small muted">Com FII / FIQ mas sem tiragem no período: '+R.semTir.map(function(x){ return esc(x.op)+' ('+x.n+')' }).join(', ')+'.</p>' : '');
}
function bind(){ OE().filtrosBind(O, 'kq', function(){ A_CARREGAR=null });
  var m=$('kqMin'); if(m) m.onchange=function(){ var v=+m.value; O.min=isFinite(v) && v>=0? v : 0; A.render() } }
A.register('kpi-qual', {html:html, bind:bind});

window.KPIQual={calcular:calcular, opsDe:opsDe, resolvedor:resolvedor, O:O};
})();
