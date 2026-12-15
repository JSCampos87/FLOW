/* Portal do operador + performance do operador (Indicadores).
   Arquitetura: o operador é a ficha dos dados mestre (coleção operadores, A.opNome / A.opRec). A performance é o produto de FATORES:
     pontos = 100 × uptime vs objetivo × fator de qualidade [× pontualidade × assiduidade …, quando existirem].
   Cada fator regista-se com Operador.fator({id, nome, calc(ctx) → {<operador>: {v, …}}, vazio(c)}), por isso a pontualidade e a
   assiduidade (sistema de RH) entram depois sem mexer no cálculo nem nos ecrãs. As secções futuras do portal (férias, faltas,
   contratos) registam-se com Operador.secao({id, titulo, html(op, R), bind?}).
   - Uptime: os mesmos factos do painel de produção (window.KPI.carregarAno, com as correções), rácio = Σ(tiragem ÷ objetivo da máquina) ÷ Σ horas.
     Com várias máquinas, cada uma pesa pelas horas. Só contam máquinas com objetivo.
   - Qualidade: FII e FIQ em que o operador está em "Onde foi cometido o erro › Operador(es)". FIQ tira logo penFIQ %;
     FII até tolFII % de rejeição (rejeitada ÷ encomenda) não penaliza, acima tira penFIIpp % por ponto percentual (máx. penFIImax %);
     FII sem quantidades tira penFIIsem %. FII marcada "Conta para indicadores: Não" fica de fora. Fator = 1 − Σ penalizações ÷ exposição (mín. 0).
     Exposição E = horas em tiragem e folhas tiradas face à mediana do período (pesoHoras), entre 1 e maxExp: quem trabalha mais erra mais vezes.
   - Níveis (jogo): config/perfOp.niveis [{nome, min}] — por omissão Raro (0), Épico (90), Lendário (110).
   Critérios em config/perfOp (editores). Rotas: #kpi-perf (tabela de todos) e #operador-<nome> (portal de um operador). */
(function(){
var A=App, S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, C='var(--c-ind)';
var MESES=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
var DEF={horasMin:16, tolFII:0.5, penFIIpp:5, penFIImax:30, penFIIsem:5, penFIQ:30, autoDetFII:50, exposicao:true, pesoHoras:50, maxExp:5, volBonus:25, volMin:50, volMax:125, excluir:['Vitor Moreira'],
  niveis:[{nome:'Raro', min:0}, {nome:'Super-raro', min:80}, {nome:'Épico', min:95}, {nome:'Mítico', min:105}, {nome:'Lendário', min:115}]};
var P={ano:null, tipo:'ano', mes:null, sem:null};
var A_CARREGAR=null;

/* acesso: supervisor ou acima (João, 10/12/2026). Sem login por e-mail: só editores. */
function acesso(){ return S.nivel? (A.NIVEL_R[S.nivel]||0)>=2 : !!S.admin }
A.TOOLOK['kpi-perf']=acesso;
var SEM_ACESSO='<div class="panel empty">A performance dos operadores é só para supervisores ou acima.</div>';
/* fora da avaliação: quem não trabalha numa máquina — Função da ficha com supervisor / chefe / responsável / técnico,
   ou nome na lista "excluir" dos Critérios (ex.: Vitor Moreira, supervisor) */
var FUNC_FORA=/supervis|chefe|respons|t[eé]cnic|gestor|diretor|director/i;
function fora(op, c){ var r=A.opRec(op), n=A.norm? A.norm(op) : String(op).toLowerCase();
  if(r && FUNC_FORA.test(String(r.funcao||''))) return true;
  return (c.excluir||[]).some(function(x){ var k=A.opNome(x); return k===op || (A.norm? A.norm(k)===n : String(k).toLowerCase()===n) }) }

function cfg(){ var c=A.cfg('perfOp')||{}, o=Object.assign({}, DEF);
  ['horasMin','tolFII','penFIIpp','penFIImax','penFIIsem','penFIQ','autoDetFII','pesoHoras','maxExp','volBonus','volMin','volMax'].forEach(function(k){ if(c[k]!=null && c[k]!=='' && isFinite(+c[k])) o[k]=+c[k] });
  if(c.exposicao!=null) o.exposicao=c.exposicao===true || c.exposicao==='sim';
  o.excluir=Array.isArray(c.excluir)? c.excluir : DEF.excluir.slice();
  o.niveis=(Array.isArray(c.niveis) && c.niveis.length? c.niveis : DEF.niveis).filter(function(n){ return n && n.nome }).slice().sort(function(a,b){ return a.min-b.min });
  return o }
function KP(){ return window.KPI }
function pad(n){ return ('0'+n).slice(-2) }
function pct(v, d){ return v==null || !isFinite(v)? '–' : fmt(v*100, d==null?0:d)+'%' }
function isoSem(s){ var d=new Date(Date.UTC(+s.slice(0,4), +s.slice(5,7)-1, +s.slice(8,10))), dia=d.getUTCDay()||7; d.setUTCDate(d.getUTCDate()+4-dia);
  var a=d.getUTCFullYear(); return [a, Math.ceil(((d-Date.UTC(a,0,1))/864e5+1)/7)] }

/* ---------- dados de produção (os do painel) ---------- */
function factos(ano){ var c=KP()&&KP().carr(); return c && c.ok && c.a===ano ? c.F : null }
function carregar(ano){ var c=KP()&&KP().carr(); if((c && c.a===ano && c.ok) || A_CARREGAR===ano || !KP()) return; A_CARREGAR=ano;
  KP().carregarAno(ano).then(function(){ A_CARREGAR=null; A.render() }).catch(function(){ A_CARREGAR=null; A.toast('Não foi possível carregar os indicadores de '+ano+'.') }) }

/* período: {ano, tipo:'ano'|'mes'|'sem', mes, sem}. Ano = acumulado do ano. */
function noPer(p, f){ return p.tipo==='sem'? f.anoSem===p.ano && f.sem===p.sem : f.ano===p.ano && (p.tipo!=='mes' || f.mes===p.mes) }
function dataNoPer(p, d){ if(!d || d.length<10) return false; if(p.tipo==='sem'){ var w=isoSem(d); return w[0]===p.ano && w[1]===p.sem }
  return +d.slice(0,4)===p.ano && (p.tipo!=='mes' || +d.slice(5,7)===p.mes) }
function nomePer(p){ return p.tipo==='sem'? 'semana '+pad(p.sem)+' de '+p.ano : p.tipo==='mes'? MESES[p.mes-1]+' de '+p.ano : p.ano+' (acumulado)' }

/* ---------- fatores ---------- */
var FATORES=[], SECOES=[];
function fator(f){ FATORES=FATORES.filter(function(x){ return x.id!==f.id }).concat([f]) }
function secao(s){ SECOES=SECOES.filter(function(x){ return x.id!==s.id }).concat([s]) }

fator({id:'uptime', nome:'Uptime vs objetivo', base:1,
  calc:function(ctx){ var ob=KP().objMap(ctx.p.ano), o={};
    ctx.F.forEach(function(f){ if(!(f.ht>0 || f.qOut>0)) return; var op=A.opNome(f.op, f.opNum); if(!op) return; var obj=+ob[f.maq]||0;
      var x=o[op]=o[op]||{ht:0, q:0, ini:0, eq:0, htObj:0, maq:{}, nomes:{}}; x.nomes[f.op]=1; x.ht+=f.ht||0; x.q+=f.qOut||0; x.ini+=f.iniciar||0;
      if(obj>0){ x.htObj+=f.ht||0; x.eq+=(f.qOut||0)/obj } var m=x.maq[f.maq]=x.maq[f.maq]||{ht:0, q:0, obj:obj}; m.ht+=f.ht||0; m.q+=f.qOut||0 });
    Object.keys(o).forEach(function(k){ var x=o[k]; x.v=x.htObj>0.01? x.eq/x.htObj : null; x.up=x.ht>0.01? x.q/x.ht : null });
    return o }});

fator({id:'volume', nome:'Volume de trabalho', base:1,
  calc:function(ctx){ var o={}; Object.keys(ctx.raw||{}).forEach(function(op){ o[op]={v:volumeDe(ctx.raw[op], ctx.c), e:ctx.raw[op]} }); return o }});

/* penalização de uma incidência (em %), segundo os critérios */
function penInc(i, c){
  if(i.tipo==='FIQ') return {pen:c.penFIQ, r:null, motivo:'Reclamação de cliente'};
  var rej=i.qtdRejeitada, enc=i.qtdPedido, r=null;
  if(rej===0 || rej==='0') r=0; else if(+enc>0 && rej!=null && rej!=='' && isFinite(+rej)) r=+rej/+enc*100;
  if(r==null) return {pen:c.penFIIsem, r:null, motivo:'Sem quantidade rejeitada / encomenda'};
  if(r<=c.tolFII) return {pen:0, r:r, motivo:'Dentro da tolerância ('+fmt(c.tolFII,1)+'%)'};
  return {pen:Math.min(c.penFIImax, (r-c.tolFII)*c.penFIIpp), r:r, motivo:fmt(r,2)+'% rejeitado'} }
/* Nas FII/FIQ o operador vem pelo nome curto ("Gisela Oliveira"); na produção vem o nome completo do SAP com o n.º
   ("Gisela Filipa Bacelar Pimenta de Oliveira (00000450)"). Se o nome dos dados mestre não bater com nenhum operador com horas,
   procura o operador cujo nome completo tem o mesmo primeiro nome e todos os outros nomes (só se houver um). */
var NAO_OP=/^(nao aplicavel|n\/?a|na|-|desconhecido|varios|outros?)$/;
function palavras(s){ return String(s||'').replace(/\s*\(\d+\)\s*$/,'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').split(/[^a-z0-9]+/).filter(function(w){ return w.length>1 && ['da','de','do','das','dos','e'].indexOf(w)<0 }) }
function resolver(ctx){ if(ctx._res) return ctx._res; var up=ctx.up||{}, cand=[];
  Object.keys(up).forEach(function(op){ var r=A.opRec? A.opRec(op) : null, nomes=[op].concat(Object.keys(up[op].nomes||{}), r&&r.nomeCompleto? [r.nomeCompleto] : [], (r&&r.aliases)||[]);
    nomes.forEach(function(n){ var w=palavras(n); if(w.length) cand.push({op:op, w:w}) }) });
  var memo={};
  return ctx._res=function(x){ if(x in memo) return memo[x]; var n=A.opNome(x), r=n;
    if(NAO_OP.test(String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim())) r='';
    else if(!up[n]){ var w=palavras(x), ops={};
      if(w.length>=2) cand.forEach(function(c){ if(c.w[0]===w[0] && w.every(function(p){ return c.w.indexOf(p)>=0 })) ops[c.op]=1 });
      var k=Object.keys(ops); if(k.length===1) r=k[0] }
    return memo[x]=r } }
/* FII em que quem cometeu o erro foi quem o detetou: «Detetado pelo próprio operador» = Sim, ou «Detetado por › Operador» é ele */
function proprio(i, op, ctx){ if(!i || i.tipo!=='FII') return false; if(/^s/i.test(String(i.autoDetecao||''))) return true; if(!i.opDetetou) return false; var res=ctx? resolver(ctx) : A.opNome; return res(String(i.opDetetou).trim())===op }
function opsDe(i, ctx){ var v={}, res=ctx? resolver(ctx) : A.opNome; String(i.opOrigem||'').split(/[,;]/).forEach(function(x){ x=x.trim(); if(x){ var n=res(x); if(n) v[n]=1 } }); return Object.keys(v) }

fator({id:'qualidade', nome:'Qualidade (FII / FIQ)', base:1,
  vazio:function(){ return {v:1, pen:0, L:[]} },
  calc:function(ctx){ var o={};
    ctx.inc.forEach(function(i){ if(i.tipo==='FII' && (i.contaInd==='nao' || i.contaInd===false)) return;
      var p=penInc(i, ctx.c); opsDe(i, ctx).forEach(function(op){ var x=o[op]=o[op]||{pen:0, L:[]}, pen=p.pen, mot=p.motivo;
        /* FII detetada e assinalada pelo próprio operador: conta só autoDetFII % (pedido do João, 15/12/2026) */
        if(pen && proprio(i, op, ctx)){ var f=Math.max(0, Math.min(100, ctx.c.autoDetFII))/100; pen=pen*f; mot+=' · detetada pelo próprio (conta '+fmt(f*100,0)+'%)' }
        x.pen+=pen; x.L.push({i:i, pen:pen, r:p.r, motivo:mot}) }) });
    /* ponderação pela exposição: quem tirou muito mais folhas / horas do que o operador típico do período tem mais ocasiões de errar,
       por isso cada penalização vale menos (÷ E). Ver exposicao() */
    Object.keys(o).forEach(function(k){ var x=o[k]; x.E=(ctx.exp && ctx.exp[k])||1; x.penEf=x.pen/x.E; x.v=Math.max(0, 1-x.penEf/100) });
    return o }});

/* exposição de cada operador avaliado: E = pesoHoras × (horas em tiragem ÷ mediana) + (1 − pesoHoras) × (folhas ÷ mediana),
   entre 1 e maxExp. As medianas são as dos operadores avaliados no mesmo período (ano, mês ou semana), por isso a escala acompanha o período. */
function mediana(L){ L=L.filter(function(v){ return v>0 }).sort(function(a,b){ return a-b }); if(!L.length) return 0; var m=L.length>>1; return L.length%2? L[m] : (L[m-1]+L[m])/2 }
function exposicao(up, ops, c){ var ref={ini:mediana(ops.map(function(o){ return up[o].ini })), q:mediana(ops.map(function(o){ return up[o].q }))}, E={}, raw={};
  var ph=Math.max(0, Math.min(100, c.pesoHoras))/100;
  ops.forEach(function(o){ var u=up[o], h=ref.ini>0? u.ini/ref.ini : null, q=ref.q>0? u.q/ref.q : null;
    var e=h!=null && q!=null? ph*h+(1-ph)*q : (h!=null? h : q!=null? q : 1);
    raw[o]=e; if(c.exposicao) E[o]=Math.max(1, Math.min(Math.max(1, c.maxExp), e)) });
  return {ref:ref, E:E, raw:raw} }
/* fator de volume: quem trabalha mais e tira mais vale mais (João, 10/12/2026). Cada vez que a exposição duplica face ao operador típico
   ganha volBonus %; metade perde volBonus %. V = 1 + volBonus × log2(exposição), entre volMin e volMax. Ex. (25%, 50–125%):
   ¼ do típico → 50% · metade → 75% · típico → 100% · o dobro → 125%. Assim poucas horas, mesmo com uptime alto, não chegam aos níveis de topo. */
function volumeDe(raw, c){ if(!(c.volBonus>0) || !(raw>0)) return 1; return Math.max(c.volMin/100, Math.min(c.volMax/100, 1+c.volBonus/100*Math.log2(raw))) }

/* ---------- avaliação ---------- */
function nivelDe(pts, c){ var N=c.niveis, i=0; N.forEach(function(n, k){ if(pts>=n.min) i=k });
  var prox=N[i+1]||null, ini=N[i].min, prog=prox? Math.max(0, Math.min(1, (pts-ini)/(prox.min-ini))) : 1;
  return {i:i, nome:N[i].nome, prox:prox, falta:prox? Math.max(0, prox.min-pts) : 0, prog:prog} }
/* devolve {p, c, linhas:[{op, ht, f:{<fator>:x}, pts, nivel}], semHoras:[op…]} ou null se os dados de produção ainda não estão carregados */
function avaliar(p){
  var F=factos(p.ano); if(!F) return null; var c=cfg(), Q=window.Qualidade;
  var ctx={p:p, c:c, F:F.filter(function(f){ return noPer(p, f) }), inc:Q? Q.incList().filter(function(i){ return dataNoPer(p, Q.incDate(i)) }) : []};
  var R={}; FATORES.forEach(function(f){ R[f.id]=f.calc(ctx)||{};
    /* logo a seguir ao uptime: quem entra na avaliação e a exposição de cada um (usada pela qualidade e por fatores futuros) */
    if(f.id==='uptime'){ var u=R.uptime, ops=Object.keys(u).filter(function(op){ return u[op].v!=null && u[op].ht>=c.horasMin && !fora(op, c) }), x=exposicao(u, ops, c); ctx.exp=x.E; ctx.ref=x.ref; ctx.raw=x.raw; ctx.up=u } });
  var up=R.uptime, linhas=[], semHoras=[];
  Object.keys(up).forEach(function(op){ var u=up[op]; if(u.v==null || fora(op, c)) return; if(u.ht<c.horasMin){ semHoras.push(op); return }
    var fs={}, prod=1; FATORES.forEach(function(f){ var x=R[f.id][op] || (f.vazio? f.vazio(c) : null); if(!x) return; fs[f.id]=x; if(x.v!=null) prod*=x.v });
    var pts=100*prod; linhas.push({op:op, ht:u.ht, f:fs, pts:pts, nivel:nivelDe(pts, c)}) });
  linhas.sort(function(a,b){ return b.pts-a.pts });
  /* com incidência mas sem horas suficientes: aparecem à parte para não se perderem */
  var semUp=Object.keys(R.qualidade||{}).filter(function(op){ return (!up[op] || up[op].ht<c.horasMin) && !fora(op, c) });
  return {p:p, c:c, linhas:linhas, semHoras:semHoras, semUp:semUp, R:R, ref:ctx.ref||{}, exp:ctx.exp||{}, raw:ctx.raw||{}};
}

/* ---------- peças visuais ---------- */
function ci(i){ return i%5 }
function badge(n, grande){ return '<span class="lvl lvl-'+ci(n.i)+(grande?' big':'')+'">'+esc(n.nome)+'</span>' }
function barra(n){ return '<span class="lvl-bar" title="'+(n.prox? 'Faltam '+fmt(n.falta,0)+' pontos para '+esc(n.prox.nome) : 'Nível máximo')+'"><i class="lvl-'+ci(n.i)+'" style="width:'+Math.round(n.prog*100)+'%"></i></span>' }
/* boneco do nível (desenho próprio do FLOW): uma criatura-caixa de cartão, com fita-cola em cima e o escudo "H" da Hinojosa no peito.
   Evolui a cada nível: 0 caixinha com rebento · 1 óculos de proteção e antena · 2 chifres, sobrancelhas e dentes · 3 crista de fogo, asas e aura ·
   4 coroa, capa e brilhos. Cor da caixa = --lv do nível. Estilo de jogo (contorno grosso, olhos grandes), sem personagens de terceiros. */
function boneco(i, px){ var k=ci(i), lv='var(--lv)', fg='var(--fg)', w='var(--surface)', cl='color-mix(in srgb,var(--lv) 45%,var(--surface))', es='color-mix(in srgb,var(--lv) 65%,var(--fg))',
    st=' stroke="'+fg+'" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"', s='';
  if(k>=3) s+='<circle cx="38" cy="46" r="35" fill="'+(k===4? 'color-mix(in srgb,var(--st-warn) 40%,var(--surface))' : cl)+'" opacity=".6"/>';
  s+='<ellipse cx="38" cy="77" rx="22" ry="2.6" fill="'+fg+'" opacity=".15"/>';
  if(k===4) s+='<path d="M15 34 Q3 62 9 75 H67 Q73 62 61 34z" fill="var(--s8)"'+st+'/>';
  if(k===3) s+='<path d="M14 48 Q-1 40 2 24 Q8 36 15 38z M62 48 Q77 40 74 24 Q68 36 61 38z" fill="'+w+'"'+st+'/><path d="M6 31q4 3 8 5M70 31q-4 3-8 5"'+st+' fill="none"/>';
  /* pernas e braços (no ar a partir do Épico) */
  s+='<path d="M25 72v4h-3M47 72v4h3" stroke="'+fg+'" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>';
  s+=k>=2? '<path d="M14 52l-7-11M62 52l7-11" stroke="'+fg+'" stroke-width="3.2" stroke-linecap="round"/><circle cx="6.5" cy="40" r="3" fill="'+lv+'"'+st+'/><circle cx="69.5" cy="40" r="3" fill="'+lv+'"'+st+'/>'
         : '<path d="M14 54l-6 7M62 54l6 7" stroke="'+fg+'" stroke-width="3.2" stroke-linecap="round"/><circle cx="7.5" cy="62" r="3" fill="'+lv+'"'+st+'/><circle cx="68.5" cy="62" r="3" fill="'+lv+'"'+st+'/>';
  /* caixa: lado, frente, tampa e fita-cola */
  s+='<path d="M58 28l8-8v44l-8 8z" fill="'+es+'"'+st+'/><rect x="14" y="28" width="44" height="44" rx="3" fill="'+lv+'"'+st+'/><path d="M14 28l8-8h44l-8 8z" fill="'+cl+'"'+st+'/>';
  s+='<path d="M36 28l8-8" stroke="'+w+'" stroke-width="5" opacity=".8"/><path d="M36 28v6" stroke="'+w+'" stroke-width="5" opacity=".8"/>';
  /* chifres / crista por trás do topo */
  if(k===2) s+='<path d="M20 24Q12 14 16 6Q20 15 27 20z M56 22Q64 12 60 4Q56 13 49 18z" fill="'+w+'"'+st+'/>';
  if(k===3) s+='<path d="M24 22Q22 12 30 6Q29 13 34 14Q34 5 42 1Q40 10 46 13Q49 8 54 8Q50 15 52 21z" fill="var(--st-warn)"'+st+'/><path d="M31 19Q32 13 37 11Q37 16 41 17Q42 12 46 11Q44 16 46 19z" fill="var(--s8)"/>';
  /* olhos grandes */
  var olho=function(x, cor){ return '<ellipse cx="'+x+'" cy="40" rx="6.2" ry="6.8" fill="'+(cor||w)+'"'+st+'/><circle cx="'+(x+1)+'" cy="41" r="3" fill="'+fg+'"/><circle cx="'+(x+2.2)+'" cy="39.4" r="1.1" fill="'+w+'"/>' };
  s+=olho(27, k===3? 'var(--st-warn)' : null)+olho(45, k===3? 'var(--st-warn)' : null);
  if(k===2) s+='<path d="M20 31l12 4M52 31l-12 4" stroke="'+fg+'" stroke-width="3" stroke-linecap="round"/>';
  if(k===1) s+='<path d="M14 33h44" stroke="'+fg+'" stroke-width="3"/><circle cx="27" cy="33" r="5" fill="'+cl+'"'+st+'/><circle cx="45" cy="33" r="5" fill="'+cl+'"'+st+'/>'+
    '<path d="M50 20l4-12" '+st.replace('2.2','2')+' fill="none"/><circle cx="54.5" cy="7" r="2.6" fill="var(--s8)"'+st+'/>';
  /* boca */
  if(k===2) s+='<path d="M28 49h16q-2 6-8 6t-8-6z" fill="'+fg+'"/><path d="M30 49l2 3 2-3M38 49l2 3 2-3" fill="'+w+'"/>';
  else if(k>=3) s+='<path d="M28 49q8 9 16 0z" fill="'+fg+'"/><path d="M32 52q4 2.5 8 0" stroke="var(--s8)" stroke-width="2" stroke-linecap="round" fill="none"/>';
  else s+='<path d="M30 49q6 5 12 0"'+st+' fill="none"/>';
  /* escudo H/J da Hinojosa no peito */
  s+='<g transform="translate(26.9 52.5) scale(.38)"><path d="M14 22H62V60Q62 70 52 70H14z" fill="var(--brand)" stroke="'+w+'" stroke-width="4"/><path d="M20 27H29V40H47V27H56V57Q56 65 48 65H36V58H47V49H29V65H20z" fill="'+w+'"/></g>';
  if(k===0) s+='<path d="M30 20V12" stroke="'+fg+'" stroke-width="2" stroke-linecap="round"/><path d="M30 14Q22 13 21 6Q29 6 30 14zM30 12Q37 9 40 3Q32 3 30 12z" fill="var(--s3)"'+st+'/>';
  if(k===4) s+='<path d="M20 22l3-13 8 7 5-11 5 11 8-7 3 13z" fill="var(--st-warn)"'+st+'/><circle cx="36" cy="15" r="2.2" fill="var(--s8)"/><circle cx="26" cy="18" r="1.6" fill="var(--s1)"/><circle cx="46" cy="18" r="1.6" fill="var(--s1)"/>'+
    '<g class="bon-sp" fill="var(--st-warn)"><path d="M7 14l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M71 4l1.5 3.5 3.5 1.5-3.5 1.5-1.5 3.5-1.5-3.5-3.5-1.5 3.5-1.5z"/><path d="M73 52l1.2 2.8 2.8 1.2-2.8 1.2-1.2 2.8-1.2-2.8-2.8-1.2 2.8-1.2z"/></g>';
  return '<svg class="bon lvl-'+k+'" viewBox="0 0 80 80" width="'+px+'" height="'+px+'" aria-hidden="true">'+s+'</svg>' }
/* Top 5 do período, logo no topo da página: fotografia da pessoa (ficha dos dados mestre) e o boneco do nível no canto superior direito */
function iniciais(op){ return String(op||'').split(/\s+/).filter(Boolean).map(function(p){ return p[0] }).filter(function(c, i, a){ return i===0 || i===a.length-1 }).join('').toUpperCase() }
function top5(L, per){ if(!L.length) return '';
  return '<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>Top 5</h2><span class="small muted">'+esc(per)+'</span></div><div class="top5">'+L.slice(0,5).map(function(r, i){
    var f=A.fotoOp && A.fotoOp(r.op);
    return '<a class="t5 lvl-'+ci(r.nivel.i)+(i===0?' p1':'')+'" href="'+linkOp(r.op)+'"><span class="t5-pos">'+(i+1)+'º</span>'+boneco(r.nivel.i, i===0? 64 : 54)+
      (f? '<img class="t5-foto" src="'+f+'" alt="">' : '<span class="t5-foto t5-ini">'+esc(iniciais(r.op))+'</span>')+
      '<b>'+esc(r.op)+'</b><span class="t5-pts">'+fmt(r.pts,0)+' <small>pts</small></span>'+badge(r.nivel)+'</a>' }).join('')+'</div></div>' }
/* a escada de níveis, com o boneco de cada um */
function escada(c){ return '<div class="escada">'+c.niveis.map(function(n, i){ return '<div class="esc-n lvl-'+ci(i)+'">'+boneco(i, 44)+'<div><b>'+esc(n.nome)+'</b><div class="small muted">'+(i? '≥ '+fmt(n.min,0)+' pts' : 'início')+'</div></div></div>' }).join('')+'</div>' }
function linkOp(op){ return '#operador-'+encodeURIComponent(op) }
function filtros(anos){
  var sel=function(id, l, v){ return '<label class="small" style="display:flex;gap:6px;align-items:center">'+l+'<select id="'+id+'">'+v+'</select></label>' };
  var F=factos(P.ano)||[], ws={}, ms={}; F.forEach(function(f){ if(f.anoSem===P.ano && f.ht>0) ws[f.sem]=1; if(f.ano===P.ano && f.ht>0) ms[f.mes]=1 });
  ws=Object.keys(ws).map(Number).sort(function(a,b){ return a-b }); ms=Object.keys(ms).map(Number).sort(function(a,b){ return a-b });
  if(P.tipo==='sem' && ws.indexOf(P.sem)<0) P.sem=ws[ws.length-1]||1;
  if(P.tipo==='mes' && ms.indexOf(P.mes)<0) P.mes=ms[ms.length-1]||1;
  return '<div class="filters">'+sel('pfAno','Ano',anos.map(function(a){ return '<option'+(a===P.ano?' selected':'')+'>'+a+'</option>' }).join(''))+
    sel('pfTipo','Período',[['ano','Ano (acumulado)'],['mes','Mês'],['sem','Semana']].map(function(t){ return '<option value="'+t[0]+'"'+(t[0]===P.tipo?' selected':'')+'>'+t[1]+'</option>' }).join(''))+
    (P.tipo==='mes'? sel('pfMes','Mês',ms.slice().reverse().map(function(m){ return '<option value="'+m+'"'+(m===P.mes?' selected':'')+'>'+MESES[m-1]+'</option>' }).join('')) : '')+
    (P.tipo==='sem'? sel('pfSem','Semana',ws.slice().reverse().map(function(w){ return '<option value="'+w+'"'+(w===P.sem?' selected':'')+'>S'+pad(w)+'</option>' }).join('')) : '')+'</div>' }
function bindFiltros(){
  var muda=function(id, k, n){ var el=$(id); if(el) el.onchange=function(){ P[k]=n? +el.value : el.value; A.render() } };
  muda('pfAno','ano',1); muda('pfTipo','tipo'); muda('pfMes','mes',1); muda('pfSem','sem',1) }
function preparar(){ var anos=(KP()&&KP().anosDisp())||[]; if(!P.ano) P.ano=anos.length? anos[anos.length-1] : new Date().getFullYear(); return anos }
function formula(c, ref){ ref=ref||{};
  return '<b>Pontos = 100 × uptime vs objetivo'+(c.volBonus>0? ' × volume de trabalho' : '')+' × fator de qualidade.</b> '+
    (c.volBonus>0? 'Volume: horas em tiragem e folhas tiradas face ao operador típico do período — o típico vale 100%, cada vez que duplica +'+fmt(c.volBonus,0)+'%, metade −'+fmt(c.volBonus,0)+'% (entre '+fmt(c.volMin,0)+'% e '+fmt(c.volMax,0)+'%). Quem trabalha mais e tira mais vale mais. ' : '')+
    'Uptime vs objetivo: tiragem ÷ horas trabalhadas ÷ objetivo da máquina (100% = no objetivo). '+
    'Fator de qualidade = 100% − penalizações'+(c.exposicao? ' ÷ exposição' : '')+': cada FIQ −'+fmt(c.penFIQ,0)+'%; cada FII até '+fmt(c.tolFII,1)+'% de rejeição não penaliza, acima −'+fmt(c.penFIIpp,1)+'% por cada ponto percentual a mais (máx. −'+fmt(c.penFIImax,0)+'% por FII); FII sem quantidades −'+fmt(c.penFIIsem,0)+'%. '+
    (c.exposicao? 'Exposição: quem tira mais folhas e passa mais horas em tiragem tem mais ocasiões de errar, por isso cada penalização pesa menos — '+
      fmt(c.pesoHoras,0)+'% horas em tiragem + '+fmt(100-c.pesoHoras,0)+'% folhas, face ao operador típico do período (mediana'+(ref.ini? ': '+fmt(ref.ini,0)+' h, '+fmt(ref.q,0)+' folhas' : '')+'); entre ×1 e ×'+fmt(c.maxExp,0)+'. ' : '')+
    'Níveis: '+c.niveis.map(function(n){ return esc(n.nome)+' ≥ '+fmt(n.min,0) }).join(' · ')+'. Mínimo '+fmt(c.horasMin,0)+' h no período.' }

/* ---------- Indicadores › Performance dos operadores ---------- */
function perfHtml(){
  var anos=preparar();
  var head=A.head({c:C, mod:'Indicadores · Operadores', title:'Performance dos operadores',
    p:'Uptime e qualidade juntos numa pontuação, com níveis para cada operador subir. Clique num operador para abrir o portal dele.',
    acts:S.admin && acesso()? '<button class="btn" id="pfCfg">Critérios</button>' : ''});
  if(!acesso()) return head+SEM_ACESSO;
  if(!anos.length) return head+'<div class="panel empty">Ainda sem semanas importadas do SAP. Use “Importar SAP e validar”.</div>';
  if(!factos(P.ano)){ carregar(P.ano); return head+'<div class="panel empty">A carregar os indicadores de '+P.ano+'…</div>' }
  var R=avaliar(P), c=R.c, L=R.linhas;
  var porNivel=c.niveis.map(function(n, i){ return {v:L.filter(function(x){ return x.nivel.i===i }).length, l:n.nome} }).reverse();
  var nFiq=0, nFii=0, nPen=0; Object.keys(R.R.qualidade||{}).forEach(function(op){ R.R.qualidade[op].L.forEach(function(x){ if(x.i.tipo==='FIQ') nFiq++; else { nFii++; if(x.pen>0) nPen++ } }) });
  var cols=[
    {l:'#', n:1, v:function(r){ return '<span class="mono muted">'+r.pos+'</span>' }},
    {l:'Operador', v:function(r){ return '<b>'+esc(r.op)+'</b>' }},
    {l:'Nível', v:function(r){ return boneco(r.nivel.i, 28)+' '+badge(r.nivel)+' '+barra(r.nivel) }},
    {l:'Pontos', n:1, v:function(r){ return '<b>'+fmt(r.pts,0)+'</b>' }},
    {l:'Uptime vs obj.', n:1, v:function(r){ var u=r.f.uptime; return '<span style="color:var(--'+(u.v>=1?'ok':'bad')+')">'+pct(u.v,1)+'</span>' }},
    {l:'Horas', n:1, v:function(r){ return fmt(r.ht,0) }},
    {l:'Exposição', n:1, v:function(r){ var e=r.f.qualidade.E||R.exp[r.op]||1; return '<span title="'+fmt(r.f.uptime.ini,0)+' h em tiragem · '+fmt(r.f.uptime.q,0)+' folhas">×'+fmt(e,1)+'</span>' }},
    {l:'FII (penaliz.)', n:1, v:function(r){ var q=r.f.qualidade, t=q.L.filter(function(x){ return x.i.tipo==='FII' }); return t.length? t.length+' ('+t.filter(function(x){ return x.pen>0 }).length+')' : '' }},
    {l:'FIQ', n:1, v:function(r){ var t=r.f.qualidade.L.filter(function(x){ return x.i.tipo==='FIQ' }).length; return t? '<b style="color:var(--bad)">'+t+'</b>' : '' }},
    {l:'Qualidade', n:1, v:function(r){ var v=r.f.qualidade.v; return '<span style="color:var(--'+(v>=1?'ok':v>=0.8?'warn':'bad')+')">'+pct(v)+'</span>' }}];
  FATORES.filter(function(f){ return f.id!=='uptime' && f.id!=='qualidade' }).forEach(function(f){ cols.push({l:f.nome, n:1, v:function(r){ return r.f[f.id]? pct(r.f[f.id].v) : '' }}) });
  S._perfRows=L;
  if(A.lerFotosOp && L.length) A.lerFotosOp(L.slice(0,5).map(function(r){ return r.op })).then(function(n){ if(n && location.hash==='#kpi-perf') A.render() });
  return head+top5(L, nomePer(P))+filtros(anos)+
    A.kpis([{v:L.length, l:'Operadores avaliados', s:nomePer(P)}].concat(porNivel.map(function(x){ return {v:x.v, l:'Nível '+x.l} }))
      .concat([{v:nFiq, l:'FIQ com operador', cls:nFiq?'bad':''}, {v:nPen+' / '+nFii, l:'FII que penalizam', cls:nPen?'warn':''}]))+
    '<div class="panel" style="margin-bottom:14px"><p class="small" style="margin:0">'+formula(c, R.ref)+'</p>'+escada(c)+'</div>'+
    A.table(L.map(function(r, i){ return Object.assign({id:r.op, pos:i+1}, r) }), cols, {click:1, empty:'Ninguém com '+fmt(c.horasMin,0)+' h ou mais neste período.'})+
    (R.semUp.length? '<p class="small muted" style="margin-top:10px">Com FII / FIQ mas sem horas suficientes no período: '+R.semUp.map(function(o){ return '<a href="'+linkOp(o)+'">'+esc(o)+'</a>' }).join(', ')+'.</p>' : '');
}
function perfBind(r){ bindFiltros(); A.bindRows(r, function(id){ location.hash=linkOp(id) }); if($('pfCfg')) $('pfCfg').onclick=cfgForm }
function cfgForm(){ var c=cfg(), raw=A.cfg('perfOp')||{}, v={horasMin:c.horasMin, tolFII:c.tolFII, penFIIpp:c.penFIIpp, penFIImax:c.penFIImax, penFIIsem:c.penFIIsem, penFIQ:c.penFIQ, autoDetFII:c.autoDetFII, exposicao:c.exposicao?'sim':'nao', pesoHoras:c.pesoHoras, maxExp:c.maxExp, volBonus:c.volBonus, volMin:c.volMin, volMax:c.volMax, excluir:c.excluir.join(', ')};
  c.niveis.slice(0,5).forEach(function(n, i){ v['n'+i]=n.nome; v['m'+i]=n.min });
  var F=[{t:'sep', l:'Qualidade'},
    {k:'tolFII', l:'Tolerância de rejeição da FII (%)', t:'number', help:'Até esta % (rejeitada ÷ encomenda) a FII não penaliza'},
    {k:'penFIIpp', l:'FII: penalização por ponto % acima da tolerância', t:'number', help:'Ex.: 5 → uma FII com 2,5% rejeitado tira (2,5 − 0,5) × 5 = 10%'},
    {k:'penFIImax', l:'FII: penalização máxima por FII (%)', t:'number'},
    {k:'penFIIsem', l:'FII sem quantidades: penalização (%)', t:'number'},
    {k:'penFIQ', l:'FIQ: penalização por reclamação (%)', t:'number'},
    {k:'autoDetFII', l:'FII detetada pelo próprio operador: penalização que conta (%)', t:'number', help:'Quem comete o defeito, deteta e assinala não deixa seguir NOK para o cliente. Ex.: 50 → conta metade. 100 = sem desconto'},
    {t:'sep', l:'Exposição (ponderar as penalizações pelo volume de trabalho)'},
    {k:'exposicao', l:'Ponderar pela exposição', t:'select', o:[['sim','Sim'],['nao','Não']], help:'Quem tira mais folhas e passa mais horas em tiragem tem mais ocasiões de errar: cada penalização é dividida pela exposição'},
    {k:'pesoHoras', l:'Peso das horas em tiragem (%)', t:'number', help:'O resto é o peso das folhas tiradas. Referência: a mediana dos operadores avaliados no período'},
    {k:'maxExp', l:'Exposição máxima (×)', t:'number', help:'Ex.: 5 → as penalizações nunca ficam a menos de 1/5'},
    {t:'sep', l:'Volume de trabalho (quem trabalha mais e tira mais vale mais)'},
    {k:'volBonus', l:'Bónus por cada vez que duplica (%)', t:'number', help:'Face ao operador típico do período (mediana). 0 = desligado. Ex.: 25 → o dobro vale 125%, metade 75%'},
    {k:'volMin', l:'Volume mínimo (%)', t:'number'},
    {k:'volMax', l:'Volume máximo (%)', t:'number'},
    {t:'sep', l:'Uptime'},
    {k:'horasMin', l:'Horas mínimas no período', t:'number', help:'Quem trabalhou menos não entra na tabela'},
    {k:'excluir', l:'Fora da avaliação (não trabalham numa máquina)', t:'textarea', full:1, help:'Nomes separados por vírgulas (ex.: supervisores). Quem tem na ficha a Função de supervisor, chefe, responsável ou técnico já fica de fora.'},
    {t:'sep', l:'Níveis (pontos mínimos; 100 = no objetivo e sem penalizações)'}];
  for(var i=0;i<5;i++) F.push({k:'n'+i, l:'Nível '+(i+1)+': nome'}, {k:'m'+i, l:'Nível '+(i+1)+': pontos mínimos', t:'number'});
  A.openForm({title:'Critérios da performance', intro:'Valem para todos os operadores e para o portal. Ficam no registo de alterações.', values:v, fields:F,
    submit:function(x){ var N=[]; for(var i=0;i<5;i++){ var n=String(x['n'+i]||'').trim(); if(n) N.push({nome:n, min:+x['m'+i]||0}) }
      if(!N.length) N=DEF.niveis; N.sort(function(a,b){ return a.min-b.min }); N[0].min=0;
      var o={niveis:N, exposicao:x.exposicao!=='nao', excluir:String(x.excluir||'').split(/[,;\n]/).map(function(s){ return s.trim() }).filter(Boolean)}; ['horasMin','tolFII','penFIIpp','penFIImax','penFIIsem','penFIQ','autoDetFII','pesoHoras','maxExp','volBonus','volMin','volMax'].forEach(function(k){ var n=A.num(x[k]); o[k]=n==null? DEF[k] : n });
      return A.put('config','perfOp', Object.assign({}, A.clean(raw), o)) }}) }
A.register('kpi-perf', {html:perfHtml, bind:perfBind});

/* ---------- Portal do operador (#operador-<nome>) ---------- */
function frase(n){ if(!n.prox) return 'Estás no nível mais alto. Mantém o ritmo, turno a turno, sem rejeição.';
  return 'Faltam <b>'+fmt(n.falta,0)+' pontos</b> para '+esc(n.prox.nome)+'. Cada hora de máquina a produzir, com a caixa bem feita, conta.' }
/* as contas dos pontos, passo a passo, com os números do operador (pedido do João, 11/12/2026): uptime, exposição, volume, qualidade e o produto final */
function contas(x, R, c){
  var u=x.f.uptime, q=x.f.qualidade||{v:1, pen:0, L:[]}, vo=x.f.volume, ref=R.ref||{}, raw=R.raw[x.op], E=R.exp[x.op]||1, ph=Math.max(0, Math.min(100, c.pesoHoras))/100;
  var hR=ref.ini>0? u.ini/ref.ini : null, qR=ref.q>0? u.q/ref.q : null, semObj=u.ht-u.htObj;
  var L=function(n, nome, conta, res){ return '<div class="pc-l"><b class="pc-n">'+n+'</b><div><div class="pc-t">'+nome+'</div><div class="pc-c">'+conta+'</div></div><div class="pc-r">'+res+'</div></div>' };
  var linhas=[
    L(1, 'Uptime vs objetivo', 'Folhas tiradas ÷ objetivo de cada máquina = <b>'+fmt(u.eq,1)+' h</b> “ao ritmo do objetivo”, em <b>'+fmt(u.htObj,1)+' h</b> trabalhadas'+(semObj>0.5? ' (mais '+fmt(semObj,0)+' h em máquinas sem objetivo, que não contam)' : '')+'.<br>'+fmt(u.eq,1)+' ÷ '+fmt(u.htObj,1)+' = '+pct(u.v,1), pct(u.v,1)),
    L(2, 'Exposição (quanto trabalhaste face ao operador típico)', 'Horas em tiragem: '+fmt(u.ini,0)+' h ÷ '+fmt(ref.ini||0,0)+' h (típico) = ×'+(hR==null?'–':fmt(hR,2))+'<br>Folhas: '+fmt(u.q,0)+' ÷ '+fmt(ref.q||0,0)+' (típico) = ×'+(qR==null?'–':fmt(qR,2))+
      '<br>'+fmt(ph*100,0)+'% × '+(hR==null?'–':fmt(hR,2))+' + '+fmt(100-ph*100,0)+'% × '+(qR==null?'–':fmt(qR,2))+' = <b>×'+fmt(raw||1,2)+'</b>'+(c.exposicao? ' (para a qualidade conta entre ×1 e ×'+fmt(c.maxExp,0)+': ×'+fmt(E,2)+')' : ''), '×'+fmt(raw||1,2)),
    vo? L(3, 'Volume de trabalho', c.volBonus>0? '1 + '+fmt(c.volBonus,0)+'% × log₂('+fmt(raw||1,2)+') = '+pct(1+c.volBonus/100*Math.log2(raw||1),1)+(vo.v!==1+c.volBonus/100*Math.log2(raw||1)? ', limitado a '+fmt(c.volMin,0)+'–'+fmt(c.volMax,0)+'% → '+pct(vo.v,1) : '')+'<br><span class="muted">O típico vale 100%; cada vez que duplica, +'+fmt(c.volBonus,0)+'%; metade, −'+fmt(c.volBonus,0)+'%.</span>' : 'Desligado nos critérios.', pct(vo.v,1)) : '',
    L(vo?4:3, 'Fator de qualidade', q.L.length? q.L.map(function(y){ var Q=window.Qualidade; return esc(Q? Q.numVis(y.i) : y.i.numero||'')+' ('+esc(y.i.tipo)+'): −'+fmt(y.pen,1)+'%' }).join(' · ')+'<br>Total −'+fmt(q.pen,1)+'% ÷ exposição ×'+fmt(q.E||1,2)+' = −'+fmt(q.penEf==null? q.pen : q.penEf,1)+'% → 100% − '+fmt(q.penEf==null? q.pen : q.penEf,1)+'% = '+pct(q.v,1) : 'Sem FII nem FIQ a penalizar: 100%.', pct(q.v,1))
  ].filter(Boolean);
  var outros=FATORES.filter(function(f){ return ['uptime','volume','qualidade'].indexOf(f.id)<0 && x.f[f.id] && x.f[f.id].v!=null });
  outros.forEach(function(f, i){ linhas.push(L(linhas.length+1, esc(f.nome), 'Fator calculado por '+esc(f.nome)+'.', pct(x.f[f.id].v,1))) });
  var prod=[pct(u.v,1)].concat(vo? [pct(vo.v,1)] : []).concat([pct(q.v,1)]).concat(outros.map(function(f){ return pct(x.f[f.id].v,1) }));
  var tot='<div class="pc-l pc-tot"><b class="pc-n">=</b><div><div class="pc-t">Pontos</div><div class="pc-c">100 × '+prod.join(' × ')+' = <b>'+fmt(x.pts,1)+'</b> → '+esc(x.nivel.nome)+
    (x.nivel.prox? ' (faltam '+fmt(x.nivel.falta,1)+' para '+esc(x.nivel.prox.nome)+', a partir de '+fmt(x.nivel.prox.min,0)+')' : '')+'</div></div><div class="pc-r">'+fmt(x.pts,0)+'</div></div>';
  return '<div class="panel pc" style="margin-bottom:14px"><h2>Como chegaste aos '+fmt(x.pts,0)+' pontos</h2>'+linhas.join('')+tot+'</div>' }
function portalHtml(){
  var arg=A.routeArg(), op=A.opNome(arg), rec=A.opRec(op), anos=preparar();
  /* o link traz o nome tal como está na tabela; não voltar a passá-lo pelo canon, que pode levar a outra ficha (ex.: nome mal escrito nos dados mestre) */
  var mesmo=function(l){ return l.op===arg || l.op===op || A.opNome(l.op)===op };
  var head=A.head({c:C, mod:'Portal do operador', title:op||'Operador', p:(rec&&rec.numero? 'N.º '+esc(rec.numero)+' · ' : '')+(rec&&rec.setor? esc(rec.setor)+' · ' : '')+'performance de '+nomePer(P),
    acts:'<a class="btn ghost" href="#kpi-perf">Todos os operadores</a>'});
  if(!acesso()) return head+SEM_ACESSO;
  if(!anos.length) return head+'<div class="panel empty">Ainda sem dados de produção.</div>';
  if(!factos(P.ano)){ carregar(P.ano); return head+'<div class="panel empty">A carregar…</div>' }
  var R=avaliar(P), c=R.c, x=R.linhas.filter(mesmo)[0], pos=R.linhas.indexOf(x)+1, foto=A.fotoOp && A.fotoOp(op);
  if(A.lerFotosOp) A.lerFotosOp([op]).then(function(n){ if(n && location.hash===linkOp(op)) A.render() });
  var cartao;
  if(x){ var u=x.f.uptime, q=x.f.qualidade;
    cartao='<div class="panel lvl-card lvl-'+ci(x.nivel.i)+'"><div class="lvl-top">'+boneco(x.nivel.i, 110)+(foto? '<img class="lvl-foto" src="'+foto+'" alt="">' : '')+
      '<div>'+badge(x.nivel, 1)+'<div class="lvl-pts">'+fmt(x.pts,0)+' <span>pontos</span></div><div class="small muted">'+pos+'º de '+R.linhas.length+' operadores</div></div></div>'+
      barra(x.nivel)+'<p style="margin:8px 0 0">'+frase(x.nivel)+'</p></div>'+
      A.kpis([{v:pct(u.v,1), l:'Uptime vs objetivo', s:fmt(u.ht,0)+' h · '+Object.keys(u.maq).length+' máquina(s)', cls:u.v<1?'warn':''},
        {v:pct(q.v), l:'Fator de qualidade', s:q.L.length? q.L.length+' incidência(s)'+(q.E>1? ' · penalizações ÷'+fmt(q.E,1) : '') : 'Sem FII nem FIQ', cls:q.v<1?(q.v<0.8?'bad':'warn'):''},
        {v:'×'+fmt(R.exp[x.op]||1,1), l:'Exposição', s:fmt(u.ini,0)+' h em tiragem · '+fmt(u.q,0)+' folhas'}].concat(
        FATORES.filter(function(f){ return f.id!=='uptime' && f.id!=='qualidade' && x.f[f.id] }).map(function(f){ return {v:pct(x.f[f.id].v), l:f.nome} })));
    cartao+=contas(x, R, c);
    var KM=window.KPICore, nm=function(id){ return KM && KM.maqInfo? KM.maqInfo(id).nome : id };
    cartao+='<div class="grid2"><div class="panel"><h2>Por máquina</h2>'+A.table(Object.keys(u.maq).map(function(m){ var y=u.maq[m]; return {id:m, m:m, ht:y.ht, up:y.ht>0.01? y.q/y.ht : null, obj:y.obj} }).sort(function(a,b){ return b.ht-a.ht }),
        [{l:'Máquina', v:function(r){ return esc(nm(r.m)) }}, {l:'Horas', n:1, v:function(r){ return fmt(r.ht,0) }}, {l:'Uptime (fl/h)', n:1, v:function(r){ return r.up==null? '' : fmt(r.up,0) }},
         {l:'Objetivo', n:1, v:function(r){ return r.obj? fmt(r.obj,0) : '–' }}, {l:'vs obj.', n:1, v:function(r){ return r.obj && r.up!=null? '<b style="color:var(--'+(r.up>=r.obj?'ok':'bad')+')">'+pct(r.up/r.obj,1)+'</b>' : '' }}])+'</div>'+
      '<div class="panel"><h2>Qualidade</h2>'+A.table(q.L.map(function(y){ return {id:y.i.id, y:y} }),
        [{l:'Incidência', v:function(r){ var Q=window.Qualidade; return '<span class="mono">'+esc(Q? Q.numVis(r.y.i) : r.y.i.numero)+'</span>' }}, {l:'Data', v:function(r){ return esc(A.fdate? A.fdate(window.Qualidade.incDate(r.y.i)) : window.Qualidade.incDate(r.y.i)) }},
         {l:'Defeito', v:function(r){ return esc(r.y.i.defeito||'') }}, {l:'Motivo', v:function(r){ return esc(r.y.motivo) }}, {l:'Penaliza', n:1, v:function(r){ return r.y.pen>0? '<b style="color:var(--bad)">−'+fmt(r.y.pen/(q.E||1),1)+'%</b>'+(q.E>1? '<div class="small muted">−'+fmt(r.y.pen,1)+'% ÷ '+fmt(q.E,1)+'</div>' : '') : '<span style="color:var(--ok)">0</span>' }}],
        {empty:'Sem FII nem FIQ neste período. Assim é que é.'})+'</div></div>';
  } else cartao='<div class="panel empty">Sem pontuação em '+nomePer(P)+(R.semHoras.indexOf(op)>=0 || R.semHoras.indexOf(arg)>=0? ': menos de '+fmt(c.horasMin,0)+' h trabalhadas.' : ': sem horas de máquina registadas.')+'</div>';
  /* evolução por mês no ano escolhido */
  var meses=[], vals=[]; for(var m=1;m<=12;m++){ var Rm=avaliar({ano:P.ano, tipo:'mes', mes:m}), y=Rm&&Rm.linhas.filter(mesmo)[0]; if(y || meses.length){ meses.push(MESES[m-1].slice(0,3)); vals.push(y? Math.round(y.pts) : 0) } }
  while(vals.length && !vals[vals.length-1]){ vals.pop(); meses.pop() }
  var evol=vals.length && window.Charts? '<div class="panel" style="margin-top:14px"><h2>Pontos por mês em '+P.ano+'</h2>'+Charts.bars({cats:meses, series:[{name:'Pontos', color:'var(--s7)', vals:vals}], unit:'pts'})+'</div>' : '';
  var extra=SECOES.map(function(s){ return '<div class="panel" style="margin-top:14px"><h2>'+esc(s.titulo)+'</h2>'+s.html(op, R)+'</div>' }).join('');
  return head+filtros(anos)+cartao+evol+extra+'<div class="panel" style="margin-top:14px"><p class="small muted" style="margin:0">'+formula(c, R.ref)+'</p></div>';
}
function portalBind(r){ bindFiltros(); if(window.Charts) Charts.bind(r); SECOES.forEach(function(s){ if(s.bind) s.bind(r) }) }
A.registerPrefix('operador-', {html:portalHtml, bind:portalBind});

window.Operador={avaliar:avaliar, fator:fator, secao:secao, cfg:cfg, nivelDe:nivelDe, penInc:penInc, P:P};
})();
