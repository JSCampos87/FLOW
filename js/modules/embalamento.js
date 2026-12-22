/* Módulo Embalamento: specs de paletização por MM, velocidades por cortante, mapa de entregas e planeamento de cargas e pessoas. */
(function(){
var A=App, S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, fdate=A.fdate, C='var(--c-emb)', MOD='Embalamento', I=window.Impressao;
var fv=I.fv, F=I.F, selOpts=I.selOpts, bindFilters=I.bindFilters;

/* ---------- dados ---------- */
var MMCOLS=[
  {k:'mm',l:'MM',re:/^mm\b|^artigo|^codigo|^cod\.?|^ref|^material/,req:1},
  {k:'descricao',l:'Descrição',re:/descri|designa/},
  {k:'cliente',l:'Cliente',re:/cliente/},
  {k:'cortante',l:'Cortante',re:/cortante|ferramenta|^die/},
  {k:'cantoneiras',l:'Cantoneiras',re:/cantoneira/,t:'bool'},
  {k:'tampo',l:'Tampo de madeira',re:/tampo|madeira/,t:'bool'},
  {k:'camadas',l:'Maços por altura',re:/maco.*altura|por altura|camada|alturas/,t:'num'},
  {k:'macosBase',l:'Maços por base',re:/maco.*base|por base|base/,t:'num'},
  {k:'unMaco',l:'Unidades por maço (separação)',re:/(un|unid|caixas|cx).*maco|por maco/,t:'num'},
  {k:'unPalete',l:'Unidades por palete',re:/(un|unid|caixas|cx|total).*palete|por palete/,t:'num'},
  {k:'alturaPalete',l:'Altura da palete (mm)',re:/altura/,t:'num'},
  {k:'palete',l:'Tipo de palete',re:/tipo.*palete|^palete/},
  {k:'protecao',l:'Proteção sup./inf.',re:/protec/},
  {k:'separacao',l:'Separação',re:/separa/},
  {k:'trabadas',l:'Fiadas da palete trabadas',re:/trabad/,t:'bool'},
  {k:'bandeiras',l:'N.º de bandeiras',re:/bandeira/,t:'num'},
  {k:'retratil',l:'Retratilizado',re:/retrat/,t:'bool'},
  {k:'filme',l:'Filme estirável',re:/filme|estirav/},
  {k:'cintaL',l:'Cintas longitudinais',re:/cinta.*long/,t:'num'},
  {k:'cintaT',l:'Cintas transversais',re:/cinta.*transv/,t:'num'},
  {k:'udsH',l:'Uptime esperado (uds/h, 1 pessoa)',re:/uptime|uds?\/h/,t:'num'},
  {k:'pdf',l:'PDF de paletização (link)',re:/pdf|sharepoint|link/},
  {k:'obs',l:'Observações',re:/obs|nota/}
];
/* grupos do formulário de specs */
var SPEC_GRUPOS=[
  ['Identificação',['mm','descricao','cliente','cortante']],
  ['Paletização',['macosBase','camadas','unMaco','unPalete','alturaPalete','palete','protecao','cantoneiras','tampo','trabadas','bandeiras']],
  ['Embalamento',['retratil','filme','cintaL','cintaT']],
  ['Produção',['udsH','pdf','obs']]
];
var TURNOS=[['t1','Turno 1','06–14h'],['t2','Turno 2','14–22h'],['t3','Turno 3','22–06h']];
var CTCOLS=[
  {k:'cortante',l:'Cortante',re:/cortante|ferramenta|^die|rotulos de linha/,req:1},
  {k:'udsHPs',l:'Uds/h por pessoa',re:/uds?\/h\/ps|h\/p|por pessoa/,t:'num',req:1},
  {k:'udsH1',l:'Uds/h com 1 pessoa',re:/1 ?pessoa|1 ?p\b/,t:'num'},
  {k:'udsH2',l:'Uds/h com 2 pessoas',re:/2 ?pessoas|2 ?p\b/,t:'num'}
];
var MPCOLS=[
  {k:'data',l:'Data de entrega',re:/data|entrega/,t:'date',req:1,fill:1},
  {k:'mm',l:'MM',re:/^mm\b|artigo|material|^codigo|^cod\.?|^ref/,req:1},
  {k:'cliente',l:'Cliente',re:/cliente/,fill:1},
  {k:'prioridade',l:'Prioridade',re:/priorid/},
  {k:'obs',l:'Observações',re:/^obs/},
  {k:'of',l:'OF',re:/^of\b|ordem/},
  {k:'qtd',l:'Quantidade',re:/quant|qtd|unid/,t:'num'},
  {k:'paletes',l:'Paletes',re:/palete/,t:'num'},
  {k:'carga',l:'Carga / camião',re:/carga|camiao|matricula|transport|viagem/},
  {k:'hora',l:'Hora',re:/^hora/},
  {k:'cortante',l:'Cortante',re:/cortante|ferramenta/},
  {k:'descricao',l:'Descrição',re:/descri|designa/}
];
var _sp=null,_ct=null;
/* specs por MM: SAP (Z09) < Dados.xlsx < importações < alterações feitas na app */
/* materiais da SAP que não são produto acabado (cortantes, cartolinas, tintas…), por MM */
var _mp=null;
function mpDe(mm){ var L=S.hist.sapmp||[]; if(!_mp || _mp.n!==L.length){ var m={}; L.forEach(function(r){ m[String(r.mm)]=r }); _mp={n:L.length, m:m} } return _mp.m[String(mm||'').trim()]||null }
function specs(){ var sap=S.hist.sap||[], k=sap.length+'|'+(S.hist.sapmp||[]).length+'|'+S.hist.mm.length+'|'+A.list('emb_mm').length+'|'+A.list('emb_mmx').map(function(d){return d.id+(d.alteradoEm||'')}).join(); if(_sp&&_sp.k===k) return _sp.v;
  var m={}; sap.forEach(function(r){ m[String(r.mm)]=r }); S.hist.mm.forEach(function(r){ m[String(r.mm)]=Object.assign({},m[String(r.mm)]||{},r) });
  /* SAP atualizado pela tarefa agendada (scripts/atualizar_sap.ps1, registos "atual"): manda sobre o ficheiro antigo de MM; as specs editadas no FLOW mandam sobre tudo */
  sap.forEach(function(r){ if(r.atual) m[String(r.mm)]=Object.assign({},m[String(r.mm)]||{},r) });
  /* o SAP dá o código do cortante (130…): o nome (ex. C_S3584AM01_…) e os exemplares vêm da ficha do cortante (classe Z_MAT_APOIO_PROD) */
  Object.keys(m).forEach(function(k){ var s=m[k], c=s.codCortante&&mpDe(s.codCortante); if(!c) return; var x={};
    if(!s.cortante && c.descricao) x.cortante=c.descricao; var ex=c.car&&parseFloat(String(c.car['Número de exemplares']||'').replace(',','.')); if(!s.exemplares && ex) x.exemplares=ex;
    if(Object.keys(x).length) m[k]=Object.assign({},s,x) }); A.chunked('emb_mm','emb_mmx','mm').forEach(function(r){ m[String(r.mm)]=Object.assign({},m[String(r.mm)]||{},r) });
  /* "Separação" e "Unidades por maço" são o mesmo (sugestão Mónica, 03/12/2026): "MAÇO 280" passa a 280 unidades por maço */
  Object.keys(m).forEach(function(k){ var s=m[k], n=sepNum(s.separacao); if(!s.unMaco && n) m[k]=Object.assign({},s,{unMaco:n}) });
  /* specs por DT (sugestão Ricardo Silva, 09/12/2026): os MM do mesmo DT (desenho técnico) embalam-se da mesma maneira.
     Um MM sem specs fica com as do MM do mesmo DT preenchido mais recentemente (ou o mais completo); a spec própria de um MM manda sempre. */
  var D={}; Object.keys(m).forEach(function(k){ var d=dtDe(m[k]); if(!d) return; if(m[k].dt!==d) m[k]=Object.assign({},m[k],{dt:d}); (D[d]=D[d]||[]).push(k) });
  Object.keys(D).forEach(function(d){ var L=D[d]; if(L.length<2) return;
    var don=L.map(function(x){ return m[x] }).filter(temSpec).sort(function(a,b){ var ea=a.alteradoEm||'', eb=b.alteradoEm||''; return ea!==eb? (eb>ea?1:-1) : nSpec(b)-nSpec(a) })[0]; if(!don) return;
    L.forEach(function(x){ var o=m[x]; if(temSpec(o)) return; o=Object.assign({},o,{specDT:don.mm}); DTK.forEach(function(c){ if(don[c]!=null && don[c]!=='' && (o[c]==null || o[c]==='')) o[c]=don[c] }); m[x]=o }) });
  _sp={k:k,v:m}; return m }
/* DT do MM: código "S1319A" no nome do cortante (ex.: C_S1319AM01_Pack RO-170) ou na descrição */
var DTK=['macosBase','camadas','unMaco','unPalete','alturaPalete','palete','protecao','cantoneiras','tampo','trabadas','bandeiras','retratil','filme','cintaL','cintaT','udsH'];
function dtDe(s){ if(!s) return ''; if(s.dt) return String(s.dt).toUpperCase(); var re=/(?:^|[^A-Za-z0-9])(S\d{4}[A-Z])(?=M\d|[^A-Za-z0-9]|$)/, x=String(s.cortante||'').match(re)||String(s.descricao||'').match(re); return x? x[1] : '' }
function nSpec(s){ return DTK.filter(function(c){ return s[c]!=null && s[c]!=='' }).length }
function mmsDoDT(d){ var SP=specs(); return d? Object.keys(SP).filter(function(k){ return SP[k].dt===d }) : [] }
function sepNum(v){ var x=String(v||'').match(/\d+/); return x? +x[0] : null }
/* texto de separação que não é um n.º de unidades (ex.: "Folha de cartão"): continua a aparecer */
function sepTxt(s){ return s && s.separacao && !sepNum(s.separacao)? s.separacao : '' }
function cortantes(){ var base=(S.hist.cort&&S.hist.cort.cortantes)||[], k=base.length+'|'+A.list('emb_cort').length+'|'+A.list('emb_cortx').map(function(d){return d.id+(d.alteradoEm||'')}).join()+'|'+A.list('emb_cortreg').length; if(_ct&&_ct.k===k) return _ct.v;
  var m={}; base.forEach(function(r){ m[String(r.cortante)]=Object.assign({fonte:'Dados op'},r) }); A.chunked('emb_cort','emb_cortx','cortante').forEach(function(r){ m[String(r.cortante)]=Object.assign({},m[String(r.cortante)]||{},r) });
  /* medições registadas na app: juntam-se às do ficheiro, pesadas pelas horas·pessoa (uds totais ÷ horas·pessoa totais) */
  var R={}; A.list('emb_cortreg').forEach(function(x){ if(!x.cortante || !(x.qtd>0) || !(x.horas>0) || !(x.pessoas>0)) return; var c=R[x.cortante]=R[x.cortante]||{q:0,hp:0,n:0}; c.q+=x.qtd; c.hp+=x.horas*x.pessoas; c.n++ });
  Object.keys(R).forEach(function(id){ var c=m[id]||{cortante:id, fonte:'Medições na app'}, r=R[id], hb=c.manual? 0 : (c.horas||0), ub=hb*(c.udsHPs||0);
    if(!c.manual) c.udsHPs=Math.round((ub+r.q)/(hb+r.hp)); c.horas=(c.horas||0)+r.hp; c.registos=(c.registos||0)+r.n; c.medApp=r.n; m[id]=c });
  _ct={k:k,v:m}; return m }
function podeVel(){ return S.admin || A.can('embalamento') || (A.NIVEL_R[S.nivel]||0)>=2 }
function mediana(){ var v=Object.keys(cortantes()).map(function(k){return cortantes()[k].udsHPs}).filter(function(x){return x>0}).sort(function(a,b){return a-b}); return v.length? v[Math.floor(v.length/2)] : null }
function mapas(){ var g={}; A.list('emb_mapas').forEach(function(d){ var k=d.mapa||d.id; (g[k]=g[k]||{id:k,nome:d.nome,importadoEm:d.importadoEm,linhas:[]}).linhas=g[k].linhas.concat((d.linhas||[]).map(function(l,i){ l._i=(d.parte||0)*500+i; return l })) }); return Object.keys(g).map(function(k){return g[k]}).sort(function(a,b){return (b.importadoEm||'')<(a.importadoEm||'')?-1:1}) }
function unPal(s){ if(!s) return null; if(s.unPalete) return s.unPalete; return (s.unMaco&&s.macosBase&&s.camadas)? s.unMaco*s.macosBase*s.camadas : null }
function capCfg(){ return +A.cfg('embalamento').capacidade || 450 }
function pessoasEmb(){ var o=A.operadores('Embalamento'); return o.length? o : A.operadores() }

/* um MM "tem specs" quando há pelo menos um dado de paletização ou de uptime (o SAP traz muitos só com a descrição) */
function temSpec(s){ return !!(s && (s.macosBase||s.camadas||s.unMaco||s.unPalete||s.alturaPalete||s.udsH)) }

/* tarefas entre duas datas de entrega (ate vazio = só um dia). Velocidade: uptime da spec do MM > medições do cortante > média geral.
   split = {chave:[{id,q}]}: uma OF dividida dá uma tarefa por parte (chave~id), cada uma com a sua quantidade. */
/* Clientes planeados por quantidade, sem OF (sugestão Valério Pinto, 14/12/2026): Lactogal e Grohe têm muitas OF pequenas.
   Todas as entregas do cliente no período juntam-se num só cartão "cliente · quantidade total"; divide-se a quantidade por equipas,
   turnos e dias (as partes normais do plano) e o que sobra fica por atribuir. O tempo é a soma do tempo de cada OF (velocidade de cada MM).
   Só estes clientes; os outros continuam por OF. Lista em config/embalamento.porQuantidade (por omissão os dois). */
var POR_QTD=['lactogal','grohe'];
function grupoQtd(r){ var L=A.cfg('embalamento').porQuantidade, c=A.norm(r.cliente||''); L=Array.isArray(L)&&L.length? L : POR_QTD;
  for(var i=0;i<L.length;i++){ var x=A.norm(L[i]); if(x && c.indexOf(x)>=0) return x } return null }
/* nomes a mostrar dos clientes por quantidade (para o lançamento à mão) */
function clientesQtd(){ var L=A.cfg('embalamento').porQuantidade; L=Array.isArray(L)&&L.length? L : POR_QTD; return L.map(function(x){ x=String(x).trim(); return x.charAt(0).toUpperCase()+x.slice(1) }) }
/* velocidade típica de um cliente por quantidade: mediana do uptime (uds/h por pessoa) das specs dos MM desse cliente */
var _vc={};
function velCli(g){ var SP=specs(); if(_vc._sp!==SP) _vc={_sp:SP}; if(g in _vc) return _vc[g];
  var v=Object.keys(SP).map(function(k){ return SP[k] }).filter(function(s){ return s && s.udsH>0 && A.norm(s.cliente||'').indexOf(g)>=0 }).map(function(s){ return +s.udsH }).sort(function(a,b){ return a-b });
  return _vc[g]=v.length? v[Math.floor(v.length/2)] : null }
/* extra = quantidades lançadas à mão para os clientes por quantidade (documento x_<mapa>.qtdCli), porque o mapa de entregas
   não traz estas encomendas (sugestão Valério Pinto, 15/12/2026). Contam a partir da data indicada até estarem planeadas. */
function jobs(mapa, data, ate, split, extra){
  var SP=specs(), CT=cortantes(), MED=mediana(), out=[], AG={}; ate=ate||data; split=split||{};
  (extra||[]).forEach(function(r){ if(!(r.qtd>0) || (r.data && r.data>ate)) return; var g=grupoQtd(r)||A.norm(r.cliente||''); if(!g) return;
    (AG[g]=AG[g]||[]).push(Object.assign({mm:'', of:''}, r, {manual:true})) });
  var porPartes=function(j){ var r=j.r, L=split[j.k];
    if(!L||!L.length||!r.qtd){ out.push(j); return }
    var soma=0; L.forEach(function(p){ soma+=p.q; var pr=Object.assign({},r,{qtd:p.q,paletes:r.paletes? Math.ceil(r.paletes*p.q/r.qtd) : null}), x=mk(pr); x.k=j.k+'~'+p.id; x.base=j.k; x.part=p.id; x.tot=r.qtd; out.push(x) });
    /* cliente por quantidade: se entraram mais entregas depois de dividir, o que falta aparece como parte por atribuir */
    if(r.agregado && r.qtd>soma){ var pr=Object.assign({},r,{qtd:r.qtd-soma}), x=mk(pr); x.k=j.k+'~resto'; x.base=j.k; x.part='resto'; x.tot=r.qtd; out.push(x) } };
  (mapa? mapa.linhas : []).filter(function(r){ return r.data>=data && r.data<=ate }).forEach(function(r){
    var g=grupoQtd(r); if(g){ (AG[g]=AG[g]||[]).push(r); return }
    porPartes(mk(r));
  });
  Object.keys(AG).forEach(function(g){ var R=AG[g], q=0, h=0, pal=0, ob={}, semSp=0, est=false, nMan=0;
    R.forEach(function(r){ var o=String(r.obs||'').trim(); if(o) ob[o]=1; q+=r.qtd||0;
      if(r.manual){ nMan++; var v=velCli(g); if(!v){ v=MED; est=true } h+=r.qtd/v; return }
      var x=mk(r); if(r.qtd && x.ps) h+=r.qtd/x.ps; pal+=x.pal||0; if(!temSpec(x.s)) semSp++; if(x.est) est=true });
    var ds=R.map(function(r){ return r.data }).filter(Boolean).sort(), ofs=R.map(function(r){ return r.of }).filter(Boolean), nOF=R.length-nMan;
    var ag={cliente:R.filter(function(r){ return !r.manual })[0]? R.filter(function(r){ return !r.manual })[0].cliente : R[0].cliente, qtd:q, paletes:pal||null, of:'', mm:'', data:ds[0]||data, hora:'', agregado:true, nOF:nOF, nMan:nMan, ofs:ofs, ps:h>0? q/h : MED,
      descricao:[nOF? nOF+' OF' : '', nMan? 'lançado à mão' : '', ds.length && ds[0]!==ds[ds.length-1]? 'entregas de '+fdate(ds[0])+' a '+fdate(ds[ds.length-1]) : ''].filter(Boolean).join(' · '), obs:Object.keys(ob).join(' · '),
      warn:semSp? [semSp+' OF sem specs (velocidade estimada)'] : [], est:est, _i:'agr'};
    var j=mk(ag); j.k='cli_'+A.idKey(g); porPartes(j) });
  return out;
  function mk(r){
    if(r.agregado){ var ta=r.qtd&&r.ps? r.qtd/r.ps*60 : null;
      return {k:'cli_'+A.idKey(grupoQtd(r)||r.cliente||''), r:r, s:{udsH:r.ps}, desc:r.descricao, cort:null, pal:r.paletes, ps:r.ps, h1:r.ps, h2:r.ps*2, t1:ta, t2:ta!=null? ta/2 : null, est2:false, est:r.est, fonte:'soma das OF do cliente', warn:r.warn||[], agr:true} }
    var s=SP[String(r.mm)], cId=(s&&s.cortante)||r.cortante, c=cId? CT[String(cId)] : null, up=unPal(s);
    var pal=r.paletes || (r.qtd&&up? Math.ceil(r.qtd/up) : null);
    /* uptime da spec abaixo de 10 uds/h: quase sempre um valor de teste (ex.: 1) que dava centenas de horas; não se usa */
    var fonte='spec', ps=s&&s.udsH>=10? s.udsH : null, psMau=s&&s.udsH>0&&s.udsH<10? s.udsH : null;
    if(!ps){ fonte='cortante'; ps=c&&c.udsHPs }
    if(!ps){ fonte='média geral'; ps=MED }
    /* tempo = quantidade ÷ (uds/h por pessoa × pessoas). As medições "com 1 / 2 pessoas" do cortante ficam só como informação:
       com poucos registos chegavam a ser 4× a velocidade por pessoa e davam tempos curtos demais (sugestão Mónica, 02/12/2026) */
    var h1=ps||null, h2=ps? ps*2 : null;
    var t1=r.qtd&&h1? r.qtd/h1*60 : null, t2=r.qtd&&h2? r.qtd/h2*60 : null, est2=false;
    var warn=[]; if(!temSpec(s)) warn.push('MM sem specs'); if(psMau) warn.push('uptime da spec ('+psMau+' uds/h) ignorado: corrija nas specs'); if(fonte==='média geral') warn.push('velocidade estimada (média geral)'); if(!r.qtd) warn.push('sem quantidade');
    return {k:A.idKey((r.of||'')+'_'+r.mm+'_'+r._i), r:r, s:s, desc:r.descricao||(s&&s.descricao)||'', cort:cId, pal:pal, ps:ps, h1:h1, h2:h2, t1:t1, t2:t2, est2:est2, est:fonte==='média geral', fonte:fonte, warn:warn};
  }
}
/* minutos de uma entrega para uma equipa de n pessoas */
function tN(j, n){ if(!j.r.qtd || !j.ps) return null; return j.r.qtd/(j.ps*n)*60 }
/* minutos disponíveis de uma equipa: os do turno, ou menos se a equipa só está parte do turno no setor (c.min) */
function capC(c, cap){ return c && c.min>0 && c.min<cap? c.min : cap }
function carga(crew, byK){ return (crew.jobs||[]).reduce(function(s,k){ var j=byK[k]; return s+(j? tN(j,crew.n)||0 : 0) },0) }
/* distribuição automática: entregas por hora (se houver) e depois as maiores primeiro;
   cada uma vai para a equipa com menos carga do primeiro turno onde ainda cabe; se não couber em lado nenhum, para a menos carregada */
/* fix = entregas finalizadas: ficam na equipa onde estão e não se redistribuem */
function distribuir(js, turnos, cap, fix){
  var T={}, crews=[], byK={}; fix=fix||{}; js.forEach(function(j){ byK[j.k]=j });
  TURNOS.forEach(function(t){ T[t[0]]=(turnos[t[0]]||[]).map(function(c){ var x={id:c.id,n:c.n,min:c.min,cais:c.cais,pessoas:c.pessoas,jobs:(c.jobs||[]).filter(function(k){return fix[k]}),t:t[0]}; crews.push(x); return x }) });
  var load=function(c){ return carga(c,byK) };
  var postos={}, grupo={};   /* grupos por cor do Excel desligados: cada OF é distribuída sozinha */
  crews=crews.filter(function(c){ return !c.cais }); TURNOS.forEach(function(t){ T[t[0]]=T[t[0]].filter(function(c){ return !c.cais }) });
  if(!crews.length) return null;
  js.filter(function(j){return j.t1!=null && !fix[j.k]}).sort(function(a,b){ var ha=(a.r.data||'')+(a.r.hora||'99'), hb=(b.r.data||'')+(b.r.hora||'99'); return ha<hb?-1:ha>hb?1:b.t1-a.t1 }).forEach(function(j){
    if(postos[j.k]) return;
    var pick=null;
    for(var i=0;i<TURNOS.length && !pick;i++){
      var fit=T[TURNOS[i][0]].filter(function(c){ return load(c)+(tN(j,c.n)||0)<=capC(c,cap) }).sort(function(a,b){ return load(a)/capC(a,cap)-load(b)/capC(b,cap) });
      pick=fit[0]||null;
    }
    if(!pick) pick=crews.slice().sort(function(a,b){ return load(a)/capC(a,cap)-load(b)/capC(b,cap) })[0];
    pick.jobs.push(j.k); postos[j.k]=1;
    if(j.r.grupo && !j.base) (grupo[j.r.grupo]||[]).forEach(function(x){ if(!postos[x.k] && !fix[x.k] && x.t1!=null){ pick.jobs.push(x.k); postos[x.k]=1 } });
  });
  var out={}; TURNOS.forEach(function(t){ out[t[0]]=T[t[0]].map(function(c){ var o={id:c.id,n:c.n,jobs:c.jobs}; if(c.min) o.min=c.min; if(c.pessoas&&c.pessoas.length) o.pessoas=c.pessoas; return o }).concat((turnos[t[0]]||[]).filter(function(c){ return c.cais })) }); return out;
}
function hm(min){ if(min==null) return '–'; var h=Math.floor(min/60), m=Math.round(min%60); return (h?h+' h ':'')+(m||!h?m+' min':'') }

/* ---------- formulários ---------- */
/* s = spec existente (editar) ou valores iniciais; o = {novo, intro, title, queue} */
function specForm(s, o){
  o=o||{};
  if(!S.db){ A.toast('Sem ligação à base de dados.'); return }
  var edit=!!s && !o.novo;
  if(edit && !podeVel()){ A.toast('Só supervisores (ou acima) e quem tem a permissão Embalamento alteram specs.'); return }
  var byK={}; MMCOLS.forEach(function(c){ byK[c.k]=c });
  var fields=[]; SPEC_GRUPOS.forEach(function(g){ fields.push({t:'sep',l:g[0]}); g[1].forEach(function(k){ var c=byK[k];
    fields.push({k:k,l:c.l,t:c.t==='num'?'number':c.t==='bool'?'check':k==='obs'?'textarea':k==='pdf'?'url':'text',req:c.req||(o.novo&&k==='udsH'),
      help:k==='udsH'?'Unidades por hora com 1 pessoa. É o que o plano de cargas usa para calcular o tempo.':k==='alturaPalete'?'Em milímetros (ex.: 1500)':k==='pdf'?'Link para o PDF (mais tarde no SharePoint)':null}) }) });
  A.openForm({sup:1, title:o.title||(edit?'Specs · MM '+s.mm:'Nova spec de MM'), intro:o.intro, values:s||{}, fields:fields, noFocus:!!o.novo,
    del: edit&&S.admin? function(){ return A.put('emb_mmx',A.idKey(s.mm),{_del:true}) } : null,
    after:function(box){
      var d=s&&dtDe(s), outros=mmsDoDT(d).filter(function(k){ return k!==String(s.mm) });
      if(outros.length){ var SP=specs(), dif=outros.filter(function(k){ var y=SP[k]; return !y.specDT && temSpec(y) }).length, lb=document.createElement('label');
        lb.className='small'; lb.style.cssText='display:flex;gap:8px;align-items:flex-start;margin-top:8px';
        lb.innerHTML='<input type="checkbox" id="spDT" checked><span>Aplicar a paletização, o embalamento e o uptime aos outros <b>'+outros.length+' MM do DT '+esc(d)+'</b>'+(dif?' ('+dif+' já têm specs próprias: passam a estas)':'')+'.</span>';
        $('fcancel').closest('.foot').before(lb) }
      if(!o.queue) return;
      var skip=document.createElement('button'); skip.type='button'; skip.className='btn'; skip.textContent='Saltar este MM'; skip.onclick=A.closeModal; $('fcancel').before(skip);
      $('fcancel').textContent='Parar'; $('fcancel').onclick=function(){ S._ebMiss=null; A.closeModal() } },
    submit:async function(x){ x.mm=String(x.mm).trim(); x.alteradoEm=A.nowIso(); x.alteradoPor=S.uid||''; var todos=$('spDT') && $('spDT').checked; await A.put('emb_mmx',A.idKey(x.mm),x);
      if(todos){ var d=dtDe(Object.assign({},s,x)), L=mmsDoDT(d).filter(function(k){ return k!==x.mm }), v={}; DTK.forEach(function(c){ if(x[c]!==undefined) v[c]=x[c] });
        for(var i=0;i<L.length;i++){ var ant=A.get('emb_mmx',A.idKey(L[i])); await A.put('emb_mmx',A.idKey(L[i]),Object.assign({}, ant? A.clean(ant) : {}, v, {mm:L[i], alteradoEm:x.alteradoEm, alteradoPor:x.alteradoPor, specDe:x.mm})) }
        A.toast('Specs gravadas no MM '+x.mm+' e em mais '+L.length+' MM do DT '+d+'.') } }});
}
/* fila de MM sem specs: abre um formulário de cada vez (ver bind da vista 'cargas') */
function missForm(){
  var q=S._ebMiss; if(!q||!q.length){ S._ebMiss=null; return }
  var x=q.shift(), SP=specs(), base=Object.assign({},SP[x.mm]||{},{mm:x.mm,descricao:(SP[x.mm]&&SP[x.mm].descricao)||x.descricao||'',cliente:(SP[x.mm]&&SP[x.mm].cliente)||x.cliente||''});
  specForm(base,{novo:1,queue:1,title:'MM '+x.mm+' sem specs',intro:'Este MM está no mapa de entregas mas não tem specs de paletização. Preencha a paletização, o embalamento e o uptime esperado para o plano de cargas o conseguir calcular.'+(q.length?' <b>Faltam mais '+q.length+'.</b>':'')});
}
/* MM → cortante → velocidade, pela mesma ordem do plano: uptime da spec do MM > velocidade do cortante > média geral */
function mmVel(q){ if(!q || q.length<3) return []; var SP=specs(), CT=cortantes(), MED=mediana(), mc={}, out=[];
  mapas().forEach(function(m){ m.linhas.forEach(function(r){ if(r.mm && r.cortante && !mc[String(r.mm)]) mc[String(r.mm)]=r.cortante }) });
  var ks=Object.keys(SP), ex=ks.filter(function(k){ return k.toLowerCase()===q }), L=ex.length? ex : /^\d+$/.test(q)? ks.filter(function(k){ return k.indexOf(q)===0 }) : [];
  L.slice(0,8).forEach(function(k){ var sp=SP[k], cort=(sp&&sp.cortante)||mc[k]||'', c=cort? CT[String(cort)] : null, v=sp&&sp.udsH, fonte='uptime da spec do MM';
    if(!v){ v=c&&c.udsHPs; fonte='velocidade do cortante' } if(!v){ v=MED; fonte='média geral (cortante sem medições)' }
    out.push({mm:k, desc:(sp&&sp.descricao)||'', cort:cort, v:v, fonte:fonte}) });
  return out }
function mmVelHtml(L){ if(!L.length) return '';
  return '<div class="panel" style="margin:0 0 12px">'+L.map(function(x){ return '<div style="padding:4px 0"><b class="mono">'+esc(x.mm)+'</b> <span class="small muted">'+esc(x.desc)+'</span><br>'+
    'Cortante: <b>'+esc(x.cort||'sem cortante nas specs')+'</b> · <b>'+(x.v? fmt(x.v,0)+' uds/h por pessoa' : '–')+'</b> <span class="small muted">('+esc(x.fonte)+')</span></div>' }).join('')+'</div>' }
/* velocidade de um cortante: editável por editores, quem tem a permissão Embalamento e supervisores (ou acima) */
function cortForm(c){
  if(!podeVel()){ A.toast('Só supervisores (ou acima) e quem tem a permissão Embalamento alteram as velocidades.'); return }
  var edit=!!c, regs=edit? A.list('emb_cortreg').filter(function(x){ return x.cortante===c.cortante }).sort(function(a,b){ return (b.data||'')<(a.data||'')?-1:1 }) : [];
  A.openForm({sup:1, title:edit?'Cortante':'Novo cortante', values:c||{}, intro:'Velocidade de paletização (unidades por hora e por pessoa). '+(edit&&c.registos?'Calculada a partir de '+c.registos+' registos ('+fmt(c.horas,0)+' h·pessoa)'+(c.medApp?', '+c.medApp+' medidos na app':'')+'. Se escrever um valor à mão, fica fixo e as medições deixam de o mudar.':''),
    fields:[{k:'cortante',l:'Cortante',req:1,full:1},{k:'udsHPs',l:'Uds/h por pessoa',t:'number',req:1,help:'É o que o plano usa: tempo = quantidade ÷ (uds/h por pessoa × pessoas).'}].concat(regs.length? [{k:'_r',t:'html',html:'<b class="small">Medições na app</b>'+
      A.table(regs.slice(0,30),[{l:'Data',v:function(x){ return '<span class="small mono">'+esc(fdate(x.data))+'</span>' }},{l:'OF',v:function(x){ return esc(x.of||'–') }},{l:'Qtd',n:1,v:function(x){ return fmt(x.qtd,0) }},{l:'Pessoas',n:1,v:function(x){ return x.pessoas }},
        {l:'Horas',n:1,v:function(x){ return fmt(x.horas,2) }},{l:'Uds/h/pessoa',n:1,v:function(x){ return fmt(x.qtd/(x.horas*x.pessoas),0) }},{l:'Quem',v:function(x){ return '<span class="small">'+esc(x.porNome||'')+'</span>' }}])}] : []),
    del: edit&&S.admin? function(){ return A.put('emb_cortx',A.idKey(c.cortante),{_del:true}) } : null,
    after:function(box){ var b=document.createElement('button'); b.type='button'; b.className='btn'; b.textContent='Registar medição'; b.onclick=function(){ medicaoForm({cortante:$('f_cortante').value.trim()}) }; box.querySelector('.foot').insertBefore(b,$('fcancel')) },
    submit:function(x){ x.cortante=String(x.cortante).trim(); var mudou=!edit || Math.round(+x.udsHPs)!==Math.round(+c.udsHPs||0);
      var o={cortante:x.cortante, udsHPs:+x.udsHPs}; if(edit && c.udsH1) o.udsH1=c.udsH1; if(edit && c.udsH2) o.udsH2=c.udsH2; if(mudou) o.manual=true; else if(c.manual) o.manual=true;
      o.alteradoPor=S.names[S.uid]||''; return A.put('emb_cortx',A.idKey(x.cortante),o) }});
}
/* uma medição real: quantas unidades, quantas pessoas e quanto tempo. Alimenta a velocidade do cortante (sugestão Mónica, 27/11/2026) */
function medicaoForm(v, depois){
  if(!podeVel()){ A.toast('Sem permissão para registar medições.'); return }
  var lista=Object.keys(cortantes()).sort();
  A.openForm({sup:1, title:'Registar medição de um cortante', intro:'Quanto demorou a paletizar uma OF. Cada medição entra na velocidade do cortante (unidades ÷ horas·pessoa). Cortantes novos ficam criados com esta medição.',
    values:Object.assign({data:A.today(), pessoas:1}, v||{}),
    fields:[{k:'cortante',l:'Cortante',req:1,full:1,ph:'Escreva ou escolha da lista'},{k:'of',l:'OF'},{k:'data',l:'Data',t:'date',req:1},{k:'qtd',l:'Quantidade (unidades)',t:'number',req:1},{k:'pessoas',l:'Pessoas',t:'number',req:1},
      {k:'tempo',l:'Tempo (h:mm ou horas)',req:1,help:'Ex.: 2:30 ou 2,5'},{k:'obs',l:'Observações',t:'textarea',rows:2,full:1}],
    after:function(){ var i=$('f_cortante'); i.setAttribute('list','mdDl'); i.insertAdjacentHTML('afterend','<datalist id="mdDl">'+lista.map(function(n){ return '<option value="'+esc(n)+'">' }).join('')+'</datalist>');
      if(v && v.horas && !$('f_tempo').value) $('f_tempo').value=hmTxt(v.horas) },
    validate:function(x){ var h=horasDe(x.tempo); if(!(h>0 && h<200)) return 'Tempo inválido.'; if(!(+x.qtd>0)) return 'Quantidade inválida.'; if(!(+x.pessoas>=1 && +x.pessoas<=30)) return 'Pessoas entre 1 e 30.' },
    ok:'Guardar medição', done:'Medição guardada. A velocidade do cortante já a inclui.',
    submit:function(x){ return A.add('emb_cortreg',{cortante:String(x.cortante).trim(), of:x.of||'', data:x.data, qtd:+x.qtd, pessoas:Math.round(+x.pessoas), horas:horasDe(x.tempo), obs:x.obs||'', porNome:S.names[S.uid]||''}).then(function(){ if(depois) depois() }) }});
}
function horasDe(t){ t=String(t||'').trim().replace(',','.'); var m=t.match(/^(\d+):(\d{1,2})$/); if(m) return +m[1]+ +m[2]/60; var n=parseFloat(t); return isFinite(n)? n : null }
function hmTxt(h){ var m=Math.round(h*60); return Math.floor(m/60)+':'+('0'+(m%60)).slice(-2) }
function pdfsDe(mm){ mm=String(mm); var s=specs()[mm], l=A.list('emb_pdfs').filter(function(p){ return (p.mm||'').split(/[\s,;]+/).indexOf(mm)>=0 }); if(s&&s.pdf) l.unshift({titulo:'PDF da spec',url:s.pdf});
  A.list('emb_fichas').filter(function(f){ return String(f.mm)===mm }).forEach(function(f){ l.unshift({titulo:'Ficha de paletização'+(f.critico?' (crítico)':''), ficha:f.id}) }); return l }
function temFicha(mm){ return pdfsDe(mm).length>0 }
function specIcons(s, mm){
  if(!temSpec(s)) return '<a href="#" class="pill bad" data-addspec="'+esc(mm||(s&&s.mm)||'')+'">sem specs · preencher</a>';
  var b=[]; b.push(s.cantoneiras?'<span class="pill info">Cantoneiras</span>':''); b.push(s.tampo?'<span class="pill warn">Tampo madeira</span>':'');
  if(s.alturaPalete) b.push('<span class="pill mute">'+fmt(s.alturaPalete,0)+' mm</span>');
  if(s.macosBase||s.camadas) b.push('<span class="pill mute">'+(s.macosBase||'?')+' × '+(s.camadas||'?')+' maços</span>');
  return b.filter(Boolean).join(' ');
}
function specCard(s){
  var up=unPal(s), CT=cortantes(), c=s.cortante? CT[String(s.cortante)] : null;
  var big=function(l,v,cls){ return '<div class="kpi '+(cls||'')+'"><b>'+v+'</b><span>'+esc(l)+'</span></div>' };
  A.showModal('<h2>MM <span class="mono">'+esc(s.mm)+'</span>'+(s.dt?' <span class="pill info">DT '+esc(s.dt)+'</span>':'')+'</h2><p class="muted" style="margin:-6px 0 0">'+esc([s.descricao,s.cliente].filter(Boolean).join(' · ')||'')+'</p>'+(s.specDT?'<p class="small muted" style="margin:4px 0 0">Sem specs próprias: usa as do MM '+esc(s.specDT)+', do mesmo DT.</p>':'')+
    '<div class="kpis" style="margin:0">'+big('Cantoneiras',s.cantoneiras?'Sim':'Não',s.cantoneiras?'warn':'')+big('Tampo de madeira',s.tampo?'Sim':'Não',s.tampo?'warn':'')+big('Altura da palete',s.alturaPalete?fmt(s.alturaPalete,0)+' mm':'–')+
      big('Maços por base',s.macosBase||'–')+big('Maços por altura',s.camadas||'–')+big('Unidades por maço',s.unMaco?fmt(s.unMaco,0):'–')+big('Unidades por palete',up?fmt(up,0):'–')+big('Tipo de palete',esc(s.palete||'–'))+'</div>'+
    '<dl class="detail"><div><dt>Uptime esperado</dt><dd>'+(s.udsH?fmt(s.udsH,0)+' uds/h · 1 pessoa':'–')+'</dd></div><div><dt>Cortante</dt><dd>'+esc(s.cortante||'–')+'</dd></div><div><dt>Velocidade do cortante</dt><dd>'+(c&&c.udsHPs?fmt(c.udsHPs,0)+' uds/h/pessoa':'–')+'</dd></div>'+
      '<div><dt>Proteção sup./inf.</dt><dd>'+esc(s.protecao||'–')+'</dd></div>'+(sepTxt(s)?'<div><dt>Separação</dt><dd>'+esc(sepTxt(s))+'</dd></div>':'')+'<div><dt>Fiadas trabadas</dt><dd>'+(s.trabadas==null?'–':s.trabadas?'Sim':'Não')+'</dd></div><div><dt>Bandeiras</dt><dd>'+(s.bandeiras!=null&&s.bandeiras!==''?esc(s.bandeiras):'–')+'</dd></div><div><dt>Retratilizado</dt><dd>'+(s.retratil==null?'–':s.retratil?'Sim':'Não')+'</dd></div>'+
      '<div><dt>Filme estirável</dt><dd>'+esc(s.filme||'–')+'</dd></div><div><dt>Cintas long. / transv.</dt><dd>'+(s.cintaL!=null||s.cintaT!=null?(s.cintaL!=null?s.cintaL:'–')+' / '+(s.cintaT!=null?s.cintaT:'–'):'–')+'</dd></div><div><dt>Fonte</dt><dd>'+esc(s.alteradoEm?'Alterado na app':s.fonte||'Importação')+'</dd></div>'+
      (pdfsDe(s.mm).length?'<div class="full"><dt>PDFs de paletização</dt><dd><a href="#" data-verficha="'+esc(s.mm)+'">'+pdfsDe(s.mm).map(function(p){ return esc(p.titulo||'PDF') }).join(' · ')+' ↗</a></dd></div>':'')+
      (s.obs?'<div class="full"><dt>Observações</dt><dd>'+esc(s.obs)+'</dd></div>':'')+'</dl>'+
    '<div class="foot"><button class="btn" id="spX">Fechar</button>'+(podeVel()?'<button class="btn primary" id="spE">Editar</button>':'')+'</div>',
    function(box){ $('spX').onclick=A.closeModal; if($('spE')) $('spE').onclick=function(){ specForm(s) }; bindSpecLinks(box) });
}
function semSpecs(rows){ var SP=specs(), seen={}; return rows.filter(function(r){ var mm=String(r.mm||''); if(!mm||seen[mm]||temSpec(SP[mm])) return false; seen[mm]=1; return true }).map(function(r){ return {mm:String(r.mm),descricao:r.descricao||'',cliente:r.cliente||''} }) }
function importMapa(){
  A.importDialog({title:'Carregar mapa de entregas', intro:'Exportação do mapa de entregas (Excel ou colado). Cada linha é uma entrega: data, MM e quantidade ou n.º de paletes. As OF seguidas pintadas com a mesma cor ficam agrupadas (mesma palete) e arrastam-se juntas.', cols:MPCOLS, cor:true,
    preview:function(rows){ var ds=Array.from(new Set(rows.map(function(r){return r.data}))).sort(); return 'Datas: '+esc(fdate(ds[0]))+(ds.length>1?' a '+esc(fdate(ds[ds.length-1])):'')+' · '+ds.length+' dia(s).' },
    onRows:async function(rows){
      rows=rows.filter(function(r){ return r.qtd||r.paletes }); if(!rows.length) throw A.uerr('Nenhuma linha tem quantidade nem paletes.');
      /* OF agrupadas: linhas seguidas com a mesma cor de fundo (sugestão Mónica, 27/11/2026) */
      var g=0, ng=0; rows.forEach(function(r,i){ var p=rows[i-1]; if(r._cor && p && p._cor===r._cor) r.grupo=p.grupo; else if(r._cor){ r.grupo='g'+(++g) } });
      var cnt={}; rows.forEach(function(r){ if(r.grupo) cnt[r.grupo]=(cnt[r.grupo]||0)+1 }); rows.forEach(function(r){ if(r.grupo && cnt[r.grupo]<2) delete r.grupo; delete r._cor }); ng=Object.keys(cnt).filter(function(k){ return cnt[k]>1 }).length;
      var id='m'+Date.now(), nome='Mapa '+new Date().toLocaleString('pt-PT',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}), parts=Math.ceil(rows.length/500);
      for(var i=0;i<parts;i++) await S.db.doc('emb_mapas/'+id+'_p'+i).set({mapa:id, nome:nome, importadoEm:A.nowIso(), importadoPor:S.uid||'', parte:i, linhas:rows.slice(i*500,(i+1)*500)});
      F.ebMapa=id; F.ebAte='';   /* o dia escolhido mantém-se, se existir no mapa novo */
      var miss=semSpecs(rows); S._ebMiss=miss.length? miss : null; S.tabs.emb='plano';
      return rows.length+' entregas carregadas.'+(miss.length?' '+miss.length+' MM sem specs: vamos preenchê-los.':'');
    }});
}

/* ---------- vista: planeamento ---------- */
var saveT;
function savePlan(id, plano){ clearTimeout(saveT); saveT=setTimeout(function(){ A.put('emb_planos',id,plano).catch(function(){ A.toast('Não foi possível guardar o plano.') }) },300) }
function uid(){ return 'e'+Date.now().toString(36)+Math.random().toString(36).slice(2,5) }
function turnosDe(plano){ var t=JSON.parse(JSON.stringify(plano.turnos||{})); TURNOS.forEach(function(x){ t[x[0]]=t[x[0]]||[] }); return t }
/* nome a mostrar de uma entrega: a OF (o MM só quando o mapa não traz OF) */
function turnoNome(t){ var x=TURNOS.filter(function(y){ return y[0]===t })[0]; return x? x[1] : '' }
function ofDe(j){ return j.r.agregado? String(j.r.cliente||'') : j.r.of? String(j.r.of) : 'MM '+j.r.mm }
/* cores por OF (paleta --s1…--s8, pela ordem em que aparecem no dia) */
function corOFs(js){ var m={}, n=0; js.forEach(function(j){ var o=ofDe(j); if(!m[o]) m[o]='var(--s'+(n++%8+1)+')'; j.cor=m[o] }) }
/* specs de embalamento em frases curtas (para a pilha) */
function specCurta(s){ if(!temSpec(s)) return ['sem specs'];
  var b=[]; if(s.macosBase||s.camadas) b.push((s.macosBase||'?')+'×'+(s.camadas||'?')+' maços'); if(s.alturaPalete) b.push(fmt(s.alturaPalete,0)+' mm');
  if(s.cantoneiras) b.push('Cant.'); if(s.tampo) b.push('Tampo'); if(s.retratil) b.push('Retrátil'); if(s.palete) b.push(s.palete); return b }
/* balão com tudo sobre um bloco da pilha */
function tipHtml(j, n, ini, fim, cap){
  var s=j.s||{}, up=unPal(s), L=function(l,v){ return v==null||v===''? '' : '<div><span>'+esc(l)+'</span><b>'+v+'</b></div>' };
  return '<h4><i style="background:'+j.cor+'"></i>OF '+esc(j.r.of||'–')+'</h4>'+
    '<p>'+esc([j.r.cliente, 'MM '+j.r.mm, j.desc].filter(Boolean).join(' · '))+'</p>'+
    '<div class="g">'+L('Quantidade',j.r.qtd!=null?fmt(j.r.qtd,0)+' uds':'–')+L('Paletes',j.pal!=null?fmt(j.pal,0):'–')+
      L('Tempo ('+n+' '+(n>1?'pessoas':'pessoa')+')',hm(fim-ini))+L('No turno',hm(ini)+' → '+hm(fim)+(fim>cap?' <em>passa do turno</em>':''))+
      L('Velocidade',j.ps?fmt(j.ps,0)+' uds/h/pessoa · '+esc(j.fonte):'–')+'</div>'+
    (temSpec(j.s)? '<div class="g">'+L('Maços base × altura',(s.macosBase||'?')+' × '+(s.camadas||'?'))+L('Unid. por maço',s.unMaco?fmt(s.unMaco,0):null)+L('Unid. por palete',up?fmt(up,0):null)+
      L('Altura da palete',s.alturaPalete?fmt(s.alturaPalete,0)+' mm':null)+L('Tipo de palete',s.palete?esc(s.palete):null)+L('Proteção',s.protecao?esc(s.protecao):null)+L('Separação',sepTxt(s)?esc(sepTxt(s)):null)+L('Fiadas trabadas',s.trabadas==null?null:s.trabadas?'Sim':'Não')+L('Bandeiras',s.bandeiras?esc(s.bandeiras):null)+
      L('Cantoneiras',s.cantoneiras?'Sim':'Não')+L('Tampo de madeira',s.tampo?'Sim':'Não')+L('Retratilizado',s.retratil==null?null:s.retratil?'Sim':'Não')+L('Filme',s.filme?esc(s.filme):null)+
      L('Cintas long. / transv.',s.cintaL!=null||s.cintaT!=null?(s.cintaL!=null?s.cintaL:'–')+' / '+(s.cintaT!=null?s.cintaT:'–'):null)+'</div>' : '<p class="bad">MM sem specs de embalamento.</p>')+
    (j.ofN?'<p class="muted">Esta OF tem '+j.ofN+' entregas no mapa ('+fmt(j.ofQ,0)+' uds no total). O tempo acima é só desta entrega ('+fmt(j.r.qtd,0)+' uds).</p>':'')+
    (j.base?'<p class="muted">Parte de uma OF dividida: '+fmt(j.r.qtd,0)+' de '+fmt(j.tot,0)+' uds.</p>':'')+
    (obsDe(j)?'<p class="obs"><b>OBS</b> '+esc(obsDe(j))+'</p>':'')+
    (j.warn.length?'<p class="muted">'+esc(j.warn.join(' · '))+'</p>':'')+'<p class="muted">'+(j.fin?'Finalizada. Clique para reabrir.':'Clique para finalizar, dividir ou devolver à lista.')+'</p>';
}
function jobCard(j, multi){
  return '<div class="eb-job'+(temSpec(j.s)?'':' nospec')+'" draggable="true" data-job="'+esc(j.k)+'" style="'+(temSpec(j.s)?'border-left-color:'+j.cor:'')+'" title="Arraste para uma equipa, ou clique e depois clique na equipa">'+
    (j.agr? '<b>'+esc(j.r.cliente||'')+'</b> <span class="pill info" title="Planeado por quantidade, sem OF: divida a quantidade pelas equipas, turnos e dias">por quantidade · '+(j.r.nOF? j.r.nOF+' OF' : 'lançado à mão')+'</span>' : '<b>'+esc(j.r.of?'OF '+j.r.of:'MM '+j.r.mm)+'</b> <span class="small">'+esc(j.r.cliente||'–')+'</span>')+(multi?' <span class="pill mute">'+esc(fdate(j.r.data))+'</span>':'')+(j.r.hora?' <span class="small muted">'+esc(j.r.hora)+'</span>':'')+
    (j.grupoN>1?' <span class="pill info" title="OF na mesma palete: movem-se juntas">grupo · '+j.grupoN+' OF</span>':'')+
    (j.ofN?' <span class="pill warn" title="Esta OF tem várias entregas no mapa: este cartão é só uma delas">1 de '+j.ofN+' entregas · OF '+fmt(j.ofQ,0)+' uds</span>':'')+
    (j.base?' <span class="pill info">parte · '+fmt(j.r.qtd,0)+' de '+fmt(j.tot,0)+'</span>':'')+
    (j.nf?' <span class="pill bad" title="'+esc('Planeada e não feita: '+(j.nf.motivo||'')+(j.nf.nota?' · '+j.nf.nota:''))+'">não feita · '+esc(fdate(j.nf.data))+' '+esc(turnoNome(j.nf.turno))+'</span>':'')+
    (j.agr? '<div class="small" title="'+esc((j.r.ofs||[]).join(', '))+'">'+esc(j.desc)+'</div>' : '<div class="small"><a href="#" data-spec="'+esc(j.r.mm)+'" class="mono">MM '+esc(j.r.mm)+'</a> · '+esc((j.desc||'').slice(0,48))+' '+(temFicha(j.r.mm)? '<a href="#" class="pill info" data-verficha="'+esc(j.r.mm)+'" title="Ficha de paletização">PDF</a>' : '<a href="#" class="small" data-novaficha="'+esc(j.k)+'" title="Não há ficha de paletização para este MM">+ ficha</a>')+'</div>')+
    '<div class="small muted">'+(j.pal!=null?fmt(j.pal,0)+' pal · ':'')+(j.r.qtd!=null?fmt(j.r.qtd,0)+' uds · ':'')+hm(j.t1)+' (1 pessoa)'+(j.est?' · estimado':'')+'</div>'+
    (temSpec(j.s)?'<div class="small muted">'+esc(specCurta(j.s).join(' · '))+'</div>':'<div class="small"><a href="#" data-addspec="'+esc(j.r.mm)+'" style="color:var(--bad)">sem specs · preencher</a></div>')+obsHtml(j)+'</div>';
}
/* observações do mapa de entregas (coluna «OBS»): sempre à vista junto da OF, na bandeja, no plano e na folha impressa
   (sugestão Valério Pinto, 11/12/2026). Vêm da linha do mapa, por isso acompanham a OF quando passa para uma equipa. */
function obsDe(j){ var o=j && j.r && j.r.obs; return o==null? '' : String(o).replace(/\s+/g,' ').trim() }
function obsHtml(j){ var o=obsDe(j); return o? '<div class="eb-obs" title="'+esc(o)+'"><b>OBS</b> '+esc(o)+'</div>' : '' }
/* pilha de uma equipa: blocos e colunas com tamanho fixo, seja qual for a quantidade ou o tempo de cada OF (sugestão Valério Pinto, 11/12/2026).
   As OF ficam pela ordem de execução, de cima para baixo. O tempo vê-se na barra de cada bloco (onde a OF cai no turno) e na barra de
   ocupação da equipa por baixo da coluna; uma linha "fim do turno" separa o que já não cabe. Com mais de NV blocos, a coluna faz scroll por dentro. */
var BH=82, NV=4;
function segsDe(c, byK){ var acc=0; return (c.jobs||[]).map(function(k){ var j=byK[k]; if(!j) return null; var t=tN(j,c.n)||0, x={j:j,t:t,ini:acc,fim:acc+t}; acc+=t; return x }).filter(Boolean) }
function abertos(c, byK){ return (c.jobs||[]).filter(function(k){ return byK[k] && !byK[k].fin }).length }
function alturaPilhas(){ return BH*NV+10 }
function crewHtml(tid, c, byK, capT, nf){
  var nfC=(nf||[]).map(function(n,i){ return {n:n,i:i} }).filter(function(o){ return o.n.crew===c.id });
  /* OF finalizadas saem da pilha (o tempo da equipa fica livre) e ficam numa etiqueta por baixo, para reabrir */
  var feitas=(c.jobs||[]).filter(function(k){ return byK[k] && byK[k].fin }); c=Object.assign({}, c, {jobs:(c.jobs||[]).filter(function(k){ return feitas.indexOf(k)<0 })});
  var cap=capC(c,capT), segs=segsDe(c,byK), tot=segs.length? segs[segs.length-1].fim : 0, esc0=(cap||1)*1.25, capFeito=false;   /* barra de tempo: o turno ocupa 80% da largura; o que passa fica encostado à direita */
  var HS=S._ebHs||alturaPilhas(), P=function(v){ return Math.max(0,Math.min(100,v/esc0*100)).toFixed(1)+'%' };
  var blocks=segs.map(function(x){ var late=x.fim>cap, linha='';
    if(!capFeito && late){ capFeito=true; linha='<div class="eb-capl"><span>fim do turno · '+hm(cap)+'</span></div>' }
    var sp=specCurta(x.j.s), ob=obsDe(x.j), vq=x.j.feitoQ||0, tot=x.j.r.qtd||0, cheio=x.j.fin || (tot && vq>=tot), inner='<b><span class="eb-ck'+(cheio?' on':vq?' meio':'')+'" data-ck="'+esc(x.j.k)+'" role="button" title="Verificar a quantidade feita (não fecha a OF)">'+(cheio?'✓':vq?Math.round(vq/tot*100):'')+'</span>'+esc(ofDe(x.j))+(x.j.base?' (parte)':'')+'</b>'+
      '<span>'+hm(x.t)+(x.j.r.qtd?' · '+fmt(x.j.r.qtd,0)+' uds':'')+(x.j.r.cliente?' · '+esc(x.j.r.cliente):'')+'</span>'+
      '<span class="sp">'+esc(sp.slice(0,4).join(' · '))+'</span>'+(ob? '<span class="obs" title="'+esc(ob)+'"><b>OBS</b> '+esc(ob)+'</span>' : '')+
      /* barra de tempo: onde esta OF cai no turno (a marca é o fim do turno) */
      '<i class="eb-tl" title="'+esc(hm(x.ini)+' → '+hm(x.fim)+' · turno de '+hm(cap))+'"><i style="left:'+P(x.ini)+';width:'+P(x.t)+'"></i><s style="left:'+P(cap)+'"></s></i>';
    return linha+'<div class="eb-blk'+(x.j.est?' est':'')+(late&&!x.j.fin?' late':'')+(x.j.fin?' done':'')+(temSpec(x.j.s)?'':' nospec')+'" style="height:'+BH+'px;background-color:'+x.j.cor+'" data-unjob="'+esc(x.j.k)+'" data-ini="'+x.ini+'" data-fim="'+x.fim+'">'+inner+'</div>' }).join('');
  var pct=tot/cap*100, corP=pct>100?'var(--bad)':pct>85?'var(--warn)':'var(--ok)';
  return '<div class="eb-crew'+(c.cais?' cais':'')+'" data-crew="'+tid+'|'+esc(c.id)+'"><div class="lbl">'+
      (c.cais? '<span class="eb-n"><b>Cais</b> <button class="eb-cp" data-caisp="'+tid+'|'+esc(c.id)+'" title="Quem está no cais">'+esc(c.pessoa||'escolher pessoa')+'</button></span>' :
      '<span class="eb-n"><button data-crewn="'+tid+'|'+esc(c.id)+'|-1" title="Menos uma pessoa">−</button><b>'+c.n+'</b> '+(c.n>1?'pessoas':'pessoa')+'<button data-crewn="'+tid+'|'+esc(c.id)+'|1" title="Mais uma pessoa">+</button></span>'+
      '<button class="eb-quem'+((c.pessoas||[]).length?'':' falta')+'" data-crewp="'+tid+'|'+esc(c.id)+'" title="Quem faz parte desta equipa (sai no plano impresso)">'+((c.pessoas||[]).length? esc(c.pessoas.map(primeiroNome).join(' + ')) : 'Quem?')+'</button>')+
      '<button class="eb-h'+(cap<capT?' parcial':'')+'" data-crewh="'+tid+'|'+esc(c.id)+'" title="Horas desta equipa no setor (toque para mudar)">'+hm(cap)+'</button>'+
      '<button class="eb-x" data-delcrew="'+tid+'|'+esc(c.id)+'" title="Tirar equipa">×</button></div>'+
    '<div class="eb-stack" style="height:'+HS+'px">'+blocks+'</div>'+
    /* indicador de tempo da equipa: ocupação do turno (o tamanho da coluna não muda) */
    '<div class="eb-oc" title="Ocupação da equipa no turno"><i style="width:'+Math.min(100,pct).toFixed(0)+'%;background:'+corP+'"></i></div>'+
    '<div class="small mono" style="color:'+(pct>100?'var(--bad)':pct>85?'var(--warn)':'var(--muted)')+'">'+hm(tot)+' de '+hm(cap)+' · '+fmt(pct,0)+'%</div>'+
    (feitas.length? '<div class="eb-feitas">'+feitas.map(function(k){ return '<button type="button" class="eb-feita" data-unjob="'+esc(k)+'" data-ini="0" data-fim="0" title="Concluída. Clique para reabrir.">✓ '+esc(ofDe(byK[k]))+'</button>' }).join('')+'</div>' : '')+
    /* OF planeadas a esta equipa que não foram feitas: ficam aqui, riscadas, e contam contra a equipa (pedido do João, 15/12/2026) */
    (nfC.length? '<div class="eb-feitas">'+nfC.map(function(o){ return '<button type="button" class="eb-nf" data-nf="'+o.i+'" title="'+esc('Não feita: '+(o.n.motivo||'')+(o.n.nota?' · '+o.n.nota:'')+'. Clique para ver.')+'">✕ '+esc(o.n.of||'')+'</button>' }).join('')+'</div>' : '')+'</div>';
}
/* barra global de cumprimento: entregas que acabam dentro do turno / em atraso / por atribuir */
function cumprimento(js, turnos, byK, cap, nf){
  var ok=0, late=0, fin=0, usados={}, nN=(nf||[]).length;
  TURNOS.forEach(function(x){ turnos[x[0]].forEach(function(c){ segsDe(c,byK).forEach(function(s){ usados[s.j.k]=1; if(s.j.fin){ ok++; fin++ } else if(s.fim>capC(c,cap)) late++; else ok++ }) }) });
  var tot=js.length+nN, livre=Math.max(0,js.length-ok-late), pct=tot? ok/tot*100 : 0, cor=pct>=95?'var(--st-good)':pct>=80?'var(--st-warn)':'var(--st-crit)';
  var seg=function(n,c,l){ return n? '<span style="width:'+(n/tot*100)+'%;background:'+c+'" title="'+esc(n+' '+l)+'"></span>' : '' };
  return '<div class="panel eb-cump" style="margin-bottom:14px"><div class="eb-cump-h"><h2>Cumprimento do dia</h2><b style="color:'+cor+'">'+fmt(pct,0)+'%</b>'+
      '<span class="small muted">'+ok+' de '+tot+' entregas planeadas dentro do turno</span></div>'+
    '<div class="eb-bar">'+seg(ok,'var(--st-good)','dentro do turno')+seg(late,'var(--st-crit)','passam do fim do turno')+seg(nN,'var(--bad)','planeadas e não feitas')+seg(livre,'var(--st-warn)','por atribuir')+'</div>'+
    '<div class="eb-leg small"><span><i style="background:var(--st-good)"></i>Dentro do turno · '+ok+(fin?' ('+fin+' finalizada'+(fin>1?'s':'')+')':'')+'</span><span><i style="background:var(--st-crit)"></i>Passam do turno · '+late+'</span>'+(nN?'<span><i style="background:var(--bad)"></i>Não feitas · '+nN+'</span>':'')+'<span><i style="background:var(--st-warn)"></i>Por atribuir · '+livre+'</span>'+
      '<span class="muted">Verde ≥ 95% · amarelo ≥ 80% · vermelho abaixo</span></div></div>';
}
/* medidor principal (pedido do João, 15/12/2026): cumprimento de todo o mapa de entregas. Cada entrega conta 1 e vale a parte feita
   (finalizada = 100%; verificada = quantidade feita ÷ quantidade). Por dia de entrega: o que estava para esse dia e para trás.
   Também OF atribuídas a equipas (em qualquer dia do plano) e por atribuir. */
function cumprimentoMapa(mapa, X, hoje){
  if(!mapa) return ''; var L=mapa.linhas.map(function(r){ return r.data }).filter(Boolean).sort(); if(!L.length) return '';
  var todos=jobs(mapa, L[0], L[L.length-1], X.split, X.qtdCli), fin=X.fin||{}, feito={}, atrib={};
  A.list('emb_planos').forEach(function(p){ if(!p.turnos) return; var meu=p.mapa===mapa.id, ok=function(k){ return meu || (ehCli(k) && k.indexOf('~')>0) };
    TURNOS.forEach(function(x){ (p.turnos[x[0]]||[]).forEach(function(c){ (c.jobs||[]).forEach(function(k){ if(ok(k)) atrib[k]=1 }) }) });
    Object.keys(p.feito||{}).forEach(function(k){ if(!ok(k)) return; var q=(p.feito[k]||{}).q||0; if(q>(feito[k]||0)) feito[k]=q }) });
  var parte=function(j){ if(fin[j.k]) return 1; var q=j.r.qtd||0; return q? Math.min(1,(feito[j.k]||0)/q) : 0 };
  var nA=0, nL=0, nF=0, tot=0, dias={};
  todos.forEach(function(j){ var p=parte(j); tot+=p; if(p>=1) nF++; else if(atrib[j.k]) nA++; else nL++;
    var d=j.r.data||L[0], o=dias[d]=dias[d]||{n:0,f:0}; o.n++; o.f+=p });
  var pct=todos.length? tot/todos.length*100 : 0, cor=function(v){ return v>=95?'var(--st-good)':v>=80?'var(--st-warn)':'var(--st-crit)' };
  /* acumulado até cada dia: o que tinha de estar pronto até esse dia */
  var ds=Object.keys(dias).sort(), acN=0, acF=0, ac={}; ds.forEach(function(d){ acN+=dias[d].n; acF+=dias[d].f; ac[d]=acN? acF/acN*100 : 0 });
  var dHoje=ds.filter(function(d){ return d<=hoje }).pop(), pHoje=dHoje? ac[dHoje] : null;
  var seg=function(n,c,l){ return n? '<span style="width:'+(n/todos.length*100)+'%;background:'+c+'" title="'+esc(n+' '+l)+'"></span>' : '' };
  return '<div class="panel eb-cump eb-mapa" style="margin-bottom:14px"><div class="eb-cump-h"><h2>Cumprimento do mapa de entregas</h2><b style="color:'+cor(pct)+'">'+fmt(pct,0)+'%</b>'+
      '<span class="small muted">'+esc(mapa.nome||'')+' · '+todos.length+' entregas de '+esc(fdate(L[0]))+' a '+esc(fdate(L[L.length-1]))+'</span>'+
      (pHoje!=null? '<span class="small">Até hoje ('+esc(fdate(dHoje))+'): <b style="font-size:16px;color:'+cor(pHoje)+'">'+fmt(pHoje,0)+'%</b></span>' : '')+'</div>'+
    '<div class="eb-bar">'+seg(nF,'var(--st-good)','concluídas')+seg(nA,'var(--info)','atribuídas a equipas')+seg(nL,'var(--st-warn)','por atribuir')+'</div>'+
    '<div class="eb-leg small"><span><i style="background:var(--st-good)"></i>Concluídas · '+nF+'</span><span><i style="background:var(--info)"></i>Atribuídas a equipas · '+nA+'</span><span><i style="background:var(--st-warn)"></i>Por atribuir · '+nL+'</span>'+
      '<span class="muted">Cada entrega vale a parte feita (verificada ou finalizada)</span></div>'+
    '<div class="eb-dias">'+ds.map(function(d){ var v=ac[d]; return '<div class="eb-dia'+(d===dHoje?' hoje':'')+'" title="Entregas até '+esc(fdate(d))+': '+fmt(v,0)+'% concluído"><span class="muted">até '+esc(fdate(d).slice(0,5))+'</span><b style="color:'+cor(v)+'">'+fmt(v,0)+'%</b><i><span style="width:'+Math.min(100,v)+'%;background:'+cor(v)+'"></span></i></div>' }).join('')+'</div></div>';
}
/* pessoas disponíveis num turno: as escolhidas para este dia, ou as do turno nos Dados mestre */
function genteMestre(x){ return A.operadores('Embalamento').filter(function(o){ return (o.turno||'').replace('h','')===x[2].replace('–','-').replace('h','') }).map(function(o){ return o.nome }) }
function genteDe(plano, x){ var g=plano.gente&&plano.gente[x[0]]; return Array.isArray(g)? g : genteMestre(x) }
function dKey(d){ d=String(d||''); var m=/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/.exec(d); return m? (m[3].length===2?'20'+m[3]:m[3])+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[1]).slice(-2) : d }
/* cais primeiro em cada turno, no ecrã e na folha impressa (sugestão Mónica, 14/12/2026) */
function caisPrimeiro(cs){ return cs.filter(function(c){ return c.cais }).concat(cs.filter(function(c){ return !c.cais })) }
A.register('cargas',{
  html:function(){
    var t=A.tab('emb','plano'), MP=mapas(), SP=specs(), CT=cortantes();
    var mapa=MP.filter(function(m){return m.id===fv('ebMapa','')})[0]||MP[0];
    /* dias por ordem cronológica, também se a data vier como dd/mm/aaaa (sugestão Mónica, 14/12/2026) */
    var datas=mapa? Array.from(new Set(mapa.linhas.map(function(r){return r.data}))).filter(Boolean).sort(function(a,b){ var x=dKey(a), y=dKey(b); return x<y?-1:x>y?1:0 }) : [];
    /* por omissão: o mapa todo (da primeira à última data). Uma OF fica na bandeja até ser finalizada, mesmo com a data ultrapassada. */
    var data=fv('ebData',''); if(datas.indexOf(data)<0) data=datas[0]||'';
    var ateF=fv('ebAte',''), ate=ateF==='dia'? data : ateF===''? (datas[datas.length-1]||data) : ateF; if(datas.indexOf(ate)<0||ate<data) ate=data; var multi=ate>data;
    var nDe=function(d){ return mapa.linhas.filter(function(r){return r.data===d}).length };
    var body='', acts='<button class="btn" id="ebImp">Carregar mapa de entregas</button>';
    S._eb=null; hideTip();
    if(t==='plano'){
      /* dia do plano (sugestão Valério Pinto, 09/12/2026): cada dia tem o seu plano de equipas, turnos e OF, independente dos outros.
         Escolhe-se qualquer data (hoje ou futura) sem mexer no plano de hoje; as entregas mostradas continuam a ser as do filtro "Entregas de". */
      var dia=fv('ebDia',''); if(!/^\d{4}-\d{2}-\d{2}$/.test(dia)) dia=A.today();
      var pid=A.idKey((mapa?mapa.id:'x')+'_'+dia), plano=A.get('emb_planos',pid)||{};
      var diasPlano=mapa? A.list('emb_planos').filter(function(q){ return q.mapa===mapa.id && q.tipo!=='extras' && q.data && q.turnos && TURNOS.some(function(x){ return (q.turnos[x[0]]||[]).length }) }).map(function(q){ return q.data }).sort() : [];
      /* partes de OF divididas e OF finalizadas: valem para todo o mapa (todos os dias de planeamento) */
      var xid=A.idKey('x_'+(mapa?mapa.id:'x')), X=xDe(mapa), FIN=X.fin||{};
      var cap=plano.cap||capCfg(), turnos=turnosDe(plano), todos=jobs(mapa,data,ate,X.split,X.qtdCli);
      /* mapa novo sem plano para este dia: continua o plano anterior (sugestão Valério Pinto, 02/12/2026) */
      var herd=null; if(mapa && !A.get('emb_planos',pid)){
        /* mapa novo (ainda sem plano nenhum): continua o plano do mapa anterior. Outro dia do mesmo mapa: começa com as equipas do dia de plano
           mais próximo, mas sem OF (as OF desse dia ficam lá); só se grava quando se muda alguma coisa */
        if(!diasPlano.length){ herd=herdarPlano(mapa,dia,todos); if(herd){ plano=herd.plano; cap=plano.cap||capCfg(); turnos=turnosDe(plano); FIN=Object.assign({},herd.fin,FIN) } }
        /* este dia já estava planeado no mapa anterior: continua esse plano (com as partes da Lactogal e da Grohe) */
        else if((herd=herdarPlano(mapa,dia,todos,true))){ plano=herd.plano; cap=plano.cap||capCfg(); turnos=turnosDe(plano); FIN=Object.assign({},herd.fin,FIN) }
        else { var antD=diasPlano.filter(function(d){ return d<dia }).pop()||diasPlano[0], pa=A.get('emb_planos',A.idKey(mapa.id+'_'+antD))||{}, T0={};
          TURNOS.forEach(function(x){ T0[x[0]]=((pa.turnos||{})[x[0]]||[]).map(function(c){ return Object.assign({}, JSON.parse(JSON.stringify(c)), {id:uid(), jobs:[]}) }) });
          plano={data:dia, mapa:mapa.id, cap:pa.cap||capCfg(), turnos:T0, equipasDe:antD}; if(pa.gente) plano.gente=pa.gente; cap=plano.cap; turnos=turnosDe(plano) } }
      var usados={}; TURNOS.forEach(function(x){ turnos[x[0]].forEach(function(c){ (c.jobs||[]).forEach(function(k){ usados[k]=x[0] }) }) });
      /* entregas já postas noutro dia de planeamento não voltam a aparecer aqui */
      var fora={}, diasM={}; diasPlano.forEach(function(d){ diasM[d]=1 });
      A.list('emb_planos').forEach(function(p){ if(p.id===pid||!p.turnos||!mapa) return; var meu=p.mapa===mapa.id;
        /* partes da Lactogal/Grohe planeadas num mapa anterior, num dia que este mapa ainda não planeou: continuam lá, não voltam à lista */
        if(!meu && (p.data===dia || diasM[p.data] || p.tipo==='extras')) return;
        TURNOS.forEach(function(x){ (p.turnos[x[0]]||[]).forEach(function(c){ (c.jobs||[]).forEach(function(k){ if(meu || (ehCli(k) && k.indexOf('~')>0 && !/~resto$/.test(k))) fora[k]=p.data }) }) }) });
      var NF={}; A.list('emb_planos').forEach(function(p){ if(!mapa||p.mapa!==mapa.id) return; (p.naoFeitas||[]).forEach(function(n){ NF[n.k]=Object.assign({data:p.data},n) }) });
      var js=todos.filter(function(j){ j.fin=!!FIN[j.k]; return usados[j.k] || (!fora[j.k] && !j.fin) }), nFora=todos.length-js.length;
      var byK={}; js.forEach(function(j){ byK[j.k]=j; j.nf=NF[j.k]||null; var v=(plano.feito||{})[j.k]; j.feitoQ=v? v.q : 0 }); corOFs(js);
      /* a mesma OF em várias linhas do mapa (várias entregas): cada bloco é só a sua linha; mostra-se o total da OF (sugestão Mónica, 03/12/2026) */
      var OFT={}; if(mapa) mapa.linhas.forEach(function(r){ if(!r.of) return; var o=OFT[r.of]=OFT[r.of]||{n:0,q:0}; o.n++; o.q+=r.qtd||0 }); js.forEach(function(j){ var o=j.r.of&&OFT[j.r.of]; if(o&&o.n>1){ j.ofN=o.n; j.ofQ=o.q } });
      /* sem grupos por cor do Excel: na vista por OF cada OF move-se sozinha; para mover um conjunto, use a vista por cliente (pedido do João, 09/12/2026) */
      var GR={};
      var livres=js.filter(function(j){ return !usados[j.k] });
      var tot1=js.reduce(function(s,j){return s+(j.t1||0)},0), totPal=js.reduce(function(s,j){return s+(j.pal||0)},0);
      var semSp=semSpecs(js.map(function(j){return j.r})), nEst=js.filter(function(j){return j.est}).length;
      var pessoas=0, disp=0; TURNOS.forEach(function(x){ turnos[x[0]].forEach(function(c){ pessoas+=c.n }); disp+=genteDe(plano,x).length });
      S._ebHs=alturaPilhas(turnos,byK);
      S._eb={pid:pid, plano:plano, js:js, byK:byK, cap:cap, mapa:mapa, data:dia, turnos:turnos, xid:xid, X:X, FIN:FIN, GR:GR, fora:fora, herd:herd};
      if(!mapa) body='<div class="panel empty">Ainda não há mapa de entregas. Carregue o Excel do mapa de entregas para começar.</div>';
      else body=
        '<div class="filters"><label class="small" style="display:flex;gap:6px;align-items:center"><b>Plano do dia</b> <input type="date" data-f="ebDia" value="'+dia+'" style="font-size:16px"></label>'+
        (diasPlano.length? '<span class="small muted" style="display:flex;gap:4px;align-items:center;flex-wrap:wrap">Dias com plano: '+diasPlano.map(function(d){ return '<button type="button" class="btn sm'+(d===dia?' primary':' ghost')+'" data-ebdia="'+d+'">'+esc(fdate(d))+'</button>' }).join('')+'</span>' : '')+
        /* planear outro dia com um toque: hoje e os próximos 6 dias (sugestão Mónica, 14/12/2026) */
        '<span class="small muted" style="display:flex;gap:4px;align-items:center;flex-wrap:wrap">Planear: '+[0,1,2,3,4,5,6].map(function(n){ var d=new Date(A.today()+'T12:00:00'); d.setDate(d.getDate()+n); var ds=d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);
          return '<button type="button" class="btn sm'+(ds===dia?' primary':' ghost')+'" data-ebdia="'+ds+'">'+(n===0?'Hoje':n===1?'Amanhã':['dom','seg','ter','qua','qui','sex','sáb'][d.getDay()]+' '+fdate(ds).slice(0,5))+'</button>' }).join('')+'</span></div>'+
        (plano.equipasDe? '<div class="banner">Plano novo para '+esc(fdate(dia))+': começa com as equipas de '+esc(fdate(plano.equipasDe))+', sem OF. O plano dos outros dias não muda.</div>' : '')+
        '<div class="filters"><select data-f="ebMapa">'+selOpts(MP.map(function(m){return [m.id,m.nome+' · '+m.linhas.length+' linhas']}),mapa.id)+'</select>'+
        '<select data-f="ebData">'+selOpts(datas.map(function(d){return [d,(multi?'De ':'Entregas de ')+fdate(d)+' ('+nDe(d)+')']}),data)+'</select>'+
        '<select data-f="ebAte" title="Juntar as entregas dos dias seguintes">'+selOpts([['','Até ao fim do mapa ('+datas.filter(function(x){return x>=data}).reduce(function(s,x){return s+nDe(x)},0)+')'],['dia','Só este dia']].concat(datas.filter(function(d){return d>data}).map(function(d){ return [d,'até '+fdate(d)+' ('+datas.filter(function(x){return x>=data&&x<=d}).reduce(function(s,x){return s+nDe(x)},0)+')'] })),ateF)+'</select>'+
        '<label class="small muted" style="display:flex;gap:6px;align-items:center">Minutos úteis por turno <input id="ebCap" inputmode="numeric" value="'+cap+'" style="width:70px"></label></div>'+
        A.kpis([{v:js.length,l:multi?'Entregas do período':'Entregas do dia',s:multi?fdate(data)+' a '+fdate(ate):''},{v:totPal?fmt(totPal,0):'–',l:'Paletes a preparar'},{v:hm(tot1),l:'Trabalho total (1 pessoa)',s:'≈ '+fmt(tot1/cap,1)+' turnos de 1 pessoa'},
          {v:pessoas,l:'Pessoas nas equipas',cls:pessoas>disp?'warn':'',s:disp+' disponíveis hoje'},{v:livres.length,l:'Por atribuir',cls:livres.length?'warn':''},
          {v:semSp.length,l:'MM sem specs',cls:semSp.length?'warn':'',s:semSp.length?'<a href="#" id="ebMiss">preencher agora</a>':(nEst?nEst+' com velocidade estimada':'')}])+
        cumprimentoMapa(mapa,X,A.today())+cumprimento(js,turnos,byK,cap,plano.naoFeitas)+'<div class="eb-lay">'+
        '<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>Equipas por turno</h2>'+(plano.validado?'<span class="small muted">Plano impresso e validado por <b>'+esc(plano.validado.por)+'</b> em '+esc(String(plano.validado.em).slice(0,16).replace('T',' '))+'</span>':'')+'<div class="acts"><button class="btn sm" id="ebPrint" title="Folha para as equipas: OF por turno e equipa, pela ordem do plano">Imprimir plano</button><button class="btn sm primary" id="ebSug">Sugerir distribuição</button><button class="btn sm ghost" id="ebClr">Limpar entregas</button><button class="btn sm ghost" id="ebClrAll">Limpar tudo</button></div></div>'+
          '<div class="eb-pal"><span class="small muted">Arraste para um turno (nova equipa) ou para uma equipa (muda o n.º de pessoas):</span>'+[1,2,4].map(function(n){ return '<span class="eb-chip" draggable="true" data-chip="'+n+'">'+n+' '+(n>1?'pessoas':'pessoa')+'</span>' }).join('')+
          '<span class="eb-chip" draggable="true" data-chip="'+(S._ebN||3)+'" id="ebChipN"><input id="ebN" type="number" min="1" max="30" value="'+(S._ebN||3)+'" aria-label="Número de pessoas"> pessoas</span>'+
          '<span class="small muted">No telemóvel: toque na equipa e depois no turno.</span></div>'+
          '<div class="eb-shifts">'+TURNOS.map(function(x){ var cs=turnos[x[0]], n=cs.reduce(function(s,c){return s+c.n},0), w=cs.reduce(function(s,c){return s+carga(c,byK)},0);
            var gente=genteDe(plano,x), mudou=!!(plano.gente&&Array.isArray(plano.gente[x[0]]));
            return '<div class="eb-shift" data-shift="'+x[0]+'"><h3>'+x[1]+' <span class="small mono muted">'+x[2]+'</span>'+(cs.some(function(c){ return c.cais })? '' : ' <button type="button" class="btn sm ghost" data-addcais="'+x[0]+'" title="Pessoa que dá entrada às paletes: trabalhos atribuídos à mão">+ Cais</button>')+'</h3>'+
              '<div class="small eb-gente"><b>'+gente.length+' disponíve'+(gente.length===1?'l':'is')+(mudou?'':' (Dados mestre)')+':</b> '+(gente.length?esc(gente.join(', ')):'<span class="muted">ninguém</span>')+
                ' <a href="#" data-gente="'+x[0]+'">editar</a></div>'+
              '<div class="small '+(n>gente.length?'':'muted')+'" style="'+(n>gente.length?'color:var(--bad)':'')+'">'+(cs.length? n+' pessoa'+(n>1?'s':'')+' nas equipas'+(n>gente.length?' — mais do que as disponíveis':'')+' · '+hm(w)+' de trabalho' : 'Largue aqui as equipas deste turno')+'</div>'+
              '<div class="eb-crews">'+caisPrimeiro(cs).map(function(c){ return crewHtml(x[0],c,byK,cap,plano.naoFeitas) }).join('')+'</div></div>' }).join('')+'</div>'+
          '<p class="small muted" style="margin:0">Cada coluna é a pilha de trabalho de uma equipa; uma cor por OF; a linha tracejada é o fim do turno ('+hm(cap)+'). Contorno vermelho = passa do turno; riscado = velocidade estimada. Passe o cursor num bloco para ver as specs; clique para finalizar, dividir ou devolver à lista. Se uma OF não couber no turno, pode dividi-la e deixar o resto por atribuir. Use − / + para mudar o n.º de pessoas de uma equipa.</p></div>'+
        '<div class="panel" data-pool="1"><div class="ph"><h2>Bandeja · por atribuir <span class="small muted">('+livres.length+')</span></h2>'+
          '<div class="eb-vista" role="group" aria-label="Planear por"><button type="button" class="'+(vistaCli()?'':'on')+'" data-ebvista="of">Por OF</button><button type="button" class="'+(vistaCli()?'on':'')+'" data-ebvista="cli">Por cliente</button></div>'+'<button type="button" class="btn sm" id="ebQtd" title="Encomendas planeadas por quantidade, sem OF: cliente e quantidade total">+ '+esc(clientesQtd().join(' / '))+'</button>'+'<span class="small muted">Cada OF fica aqui até ser posta numa equipa; sai do plano só quando é finalizada.</span>'+(nFora?'<span class="small muted">'+nFora+' já planeada'+(nFora>1?'s':'')+' noutro dia ou finalizada'+(nFora>1?'s':'')+'</span>':'')+'</div>'+
          (livres.length? '<div class="eb-jobs">'+(vistaCli()? clientesHtml(livres,multi) : livres.map(function(j){ return jobCard(j,multi) }).join(''))+'</div>' : '<p class="muted small" style="margin:0">Todas as entregas '+(multi?'do período':'do dia')+' estão atribuídas.</p>')+'</div></div>';
    } else if(t==='ind'){ body=indicadoresEmb();
    } else if(t==='mapa'){
      var mp=MP.filter(function(m){return m.id===fv('ebMapa','')})[0]||MP[0];
      body=mp? '<div class="filters"><select data-f="ebMapa">'+selOpts(MP.map(function(m){return [m.id,m.nome+' · '+m.linhas.length+' linhas']}),mp.id)+'</select>'+(S.admin?'<button class="btn sm danger" id="ebDelM">Apagar este mapa</button>':'')+'</div>'+
        A.table(mp.linhas.slice().sort(A.by('data')).map(function(r){ var s=SP[String(r.mm)]; return Object.assign({id:'r'+r._i,_s:s},r) }),[{l:'Data',v:function(r){return fdate(r.data)+(r.hora?' <span class="small muted">'+esc(r.hora)+'</span>':'')}},{l:'Cliente',v:function(r){return esc(r.cliente||'–')}},
          {l:'MM',v:function(r){return '<a href="#" data-spec="'+esc(r.mm)+'" class="mono">'+esc(r.mm)+'</a>'}},{l:'Descrição',v:function(r){return '<span class="small">'+esc(r.descricao||(r._s&&r._s.descricao)||'–')+'</span>'}},{l:'OF',v:function(r){return esc(r.of||'–')}},{l:'Qtd',n:1,v:function(r){return r.qtd!=null?fmt(r.qtd,0):'–'}},{l:'Paletes',n:1,v:function(r){return r.paletes!=null?fmt(r.paletes,0):'–'}},{l:'Carga',v:function(r){return esc(r.carga||'–')}},{l:'Specs',v:function(r){return specIcons(r._s,r.mm)}}],{max:500})
        : '<div class="panel empty">Ainda não há mapa de entregas.</div>';
    } else {
      /* procurar também por MM (sugestão Mónica, 10/12/2026): mostra o cortante do MM e a velocidade que o plano usa, sem ir ao SAP */
      var q=fv('ebq','').toLowerCase().trim(), MV=mmVel(q), MC={}; MV.forEach(function(x){ if(x.cort) MC[String(x.cort)]=1 });
      var rows=Object.keys(CT).map(function(k){var c=CT[k]; c.id=k; return c}).filter(function(c){ return !q||MC[String(c.cortante)]||[c.cortante,c.descricao].join(' ').toLowerCase().indexOf(q)>=0}).sort(A.by('cortante'));
      acts=(S.admin?'<button class="btn" id="ebCtImp">Importar velocidades</button>':'')+(podeVel()?'<button class="btn" id="ebCtNew">+ Cortante</button><button class="btn primary" id="ebMed">Registar medição</button>':'');
      body='<div class="filters"><input type="search" id="ebq" data-f="ebq" placeholder="Procurar cortante ou MM…" value="'+esc(fv('ebq',''))+'"></div>'+mmVelHtml(MV)+
        '<div class="banner eb-contas"><b>Como se fazem as contas</b><ul>'+
          '<li><b>Uds/h por pessoa</b> = soma das unidades ÷ soma de (horas × pessoas) de todos os registos do cortante. Ex.: 6 000 uds em 2 h com 2 pessoas = 6 000 ÷ 4 = 1 500.</li>'+
          '<li><b>Uds/h · 1 pessoa</b> e <b>Uds/h · 2 pessoas</b> = unidades ÷ horas, só dos registos com 1 ou 2 pessoas. É o ritmo da equipa inteira, não por pessoa: com 2 pessoas dá cerca do dobro. Ficam só como informação; o plano não os usa.</li>'+
          '<li><b>Fontes</b>: registo de produção do embalamento (Dados op) e as medições da app (tempo indicado ao verificar ou finalizar no plano, ou "Registar medição"). Juntam-se pesadas pelas horas·pessoa.</li>'+
          '<li><b>O plano usa</b>: tempo = quantidade ÷ (uds/h por pessoa × pessoas). Cortante sem medições: média geral de <b>'+fmt(mediana(),0)+' uds/h/pessoa</b>.</li>'+
          '<li><b>Valores estranhos</b> (muito altos ou baixos) vêm quase sempre de registos com poucas horas ou quantidades noutra unidade. Abra o cortante para ver os registos e, se preciso, escreva o valor à mão (fica fixo).</li></ul></div>'+
        A.table(rows,[{l:'Cortante',v:function(c){return '<b>'+esc(c.cortante)+'</b>'}},{l:'Uds/h por pessoa',n:1,v:function(c){return fmt(c.udsHPs,0)}},{l:'Uds/h · 1 pessoa',n:1,v:function(c){return c.udsH1?fmt(c.udsH1,0):'–'}},{l:'Uds/h · 2 pessoas',n:1,v:function(c){return c.udsH2?fmt(c.udsH2,0):'–'}},{l:'Registos',n:1,v:function(c){return (c.registos||'–')+(c.medApp?' <span class="pill info">'+c.medApp+' na app</span>':'')+(c.manual?' <span class="pill mute">fixo</span>':'')}},{l:'Horas medidas',n:1,v:function(c){return c.horas?fmt(c.horas,0)+' h':'–'}}],{click:1,empty:'Ainda sem velocidades. Importe a base de uptimes por cortante.'});
    }
    return A.head({c:C,mod:MOD,title:'Planeamento de cargas e pessoas',p:'Carregue o mapa de entregas, ponha as equipas em cada turno (06–14h, 14–22h, 22–06h) e distribua as entregas — à mão, a arrastar, ou com a sugestão automática pelos uptimes.',acts:acts})+
      A.tabs('emb',[['plano','Plano do dia'],['ind','Indicadores'],['mapa','Mapa de entregas'],['vel','Velocidades por cortante']],t)+body;
  },
  bind:function(r){
    if($('ebImp')) $('ebImp').onclick=importMapa;
    if($('ebCtNew')) $('ebCtNew').onclick=function(){cortForm()};
    if($('ebMed')) $('ebMed').onclick=function(){ medicaoForm() };
    if($('ebCtImp')) $('ebCtImp').onclick=function(){ A.importDialog({title:'Importar velocidades por cortante',intro:'Velocidades por cortante em unidades por hora (por pessoa, e opcionalmente com 1 e 2 pessoas). Acrescenta-se às medições do ficheiro Dados; as alterações manuais mantêm-se.',cols:CTCOLS,
      onRows:async function(rows){ rows=rows.filter(function(r){return r.udsHPs}); await A.writeChunks('emb_cort',rows); return rows.length+' cortantes importados.' }}) };
    A.bindRows(r,function(id){ if(A.tab('emb','plano')==='vel'){ var c=cortantes()[id]; if(c) cortForm(c) } });
    bindSpecLinks(r);
    if($('ebDelM')) $('ebDelM').onclick=async function(){ if(this.dataset.ok!=='1'){this.dataset.ok='1';this.textContent='Confirmar';return} var id=fv('ebMapa','')||(mapas()[0]||{}).id; var ds=A.list('emb_mapas').filter(function(d){return (d.mapa||d.id)===id}); for(var i=0;i<ds.length;i++) await A.del('emb_mapas',ds[i].id); F.ebMapa=''; A.toast('Mapa apagado.') };
    bindFilters(r);
    var E=S._eb;
    /* bandeja fixa logo abaixo da barra de topo */
    var tp=document.querySelector('.top'); if(tp) r.style.setProperty('--eb-top',(tp.offsetHeight+12)+'px');
    var pool=r.querySelector('.eb-lay>[data-pool]'); if(pool){ pool.scrollTop=S._ebPoolY||0; pool.addEventListener('scroll',function(){ S._ebPoolY=pool.scrollTop },{passive:true}) }
    r.querySelectorAll('[data-ebdia]').forEach(function(b){ b.onclick=function(){ F.ebDia=b.dataset.ebdia; A.render() } });
    if(E){
      if($('ebMiss')) $('ebMiss').onclick=function(e){ e.preventDefault(); S._ebMiss=semSpecs(E.js.map(function(j){return j.r})); missForm() };
      var save=function(turnos, extra){ var p={data:E.data, mapa:E.mapa?E.mapa.id:'', cap:E.cap, turnos:turnos}; if(E.plano.gente) p.gente=E.plano.gente; if(E.plano.feito) p.feito=E.plano.feito; if(E.plano.validado) p.validado=E.plano.validado; if(E.plano.naoFeitas) p.naoFeitas=E.plano.naoFeitas; Object.assign(p,extra||{}); E.plano=p; savePlan(E.pid,p); localRender(p) };
      /* mudar o n.º de pessoas de uma equipa: a pilha recalcula os tempos (não cria outra equipa) */
      var setN=function(ref,n){ n=Math.round(+n); if(!(n>=1&&n<=30)) return; var T=turnosDe(E.plano), c=findCrewRef(T,ref); if(!c||c.n===n) return; c.n=n; save(T) };
      var tirar=function(T,k){ TURNOS.forEach(function(x){ T[x[0]].forEach(function(c){ c.jobs=(c.jobs||[]).filter(function(y){return y!==k}) }) }) };
      /* devolver à lista: sai da equipa (com as do mesmo grupo) e as partes livres de uma OF dividida voltam a juntar-se (sugestão Mónica, 02/12/2026) */
      var devolver=function(T,k){ var ks=[k].concat(irmaos(k)); ks.forEach(function(x){ tirar(T,x) }); juntarLivres(T, ks) };
      var juntarLivres=function(T, ks){ var sp=JSON.parse(JSON.stringify(E.X.split||{})), mudou=false, usados={};
        TURNOS.forEach(function(x){ T[x[0]].forEach(function(c){ (c.jobs||[]).forEach(function(y){ usados[y]=1 }) }) }); Object.keys(E.fora||{}).forEach(function(y){ usados[y]=1 });
        var bases={}; ks.forEach(function(k){ var j=E.byK[k]; if(j && j.base) bases[j.base]=1 });
        Object.keys(bases).forEach(function(b){ var L=sp[b]||[]; var livres=L.filter(function(p){ var kk=b+'~'+p.id; return !usados[kk] && !E.FIN[kk] });
          if(livres.length===L.length){ delete sp[b]; mudou=true }
          else if(livres.length>1){ var q=livres.reduce(function(s,p){ return s+p.q },0), fica=livres[0].id; sp[b]=L.filter(function(p){ return livres.indexOf(p)<0 || p.id===fica }).map(function(p){ return p.id===fica? {id:fica, q:q} : p }); mudou=true } });
        if(mudou) saveX({split:sp}) };
      var findCrew=function(T,ref){ var p=ref.split('|'); return (T[p[0]]||[]).filter(function(c){return c.id===p[1]})[0] };
      var addCrew=function(tid,n){ var T=turnosDe(E.plano); T[tid].push({id:uid(),n:+n,jobs:[]}); save(T) };
      /* partes e finalizadas (documento x_<mapa> em emb_planos): mostra já e grava */
      var saveX=function(x){ var o=Object.assign({},A.clean(E.X),x,{tipo:'extras',mapa:E.mapa.id}); E.X=o; E.FIN=o.fin||{};
        var arr=A.list('emb_planos'), i=arr.findIndex(function(d){return d.id===E.xid}), oo=Object.assign({id:E.xid},o); if(i>=0) arr[i]=oo; else arr.push(oo);
        A.put('emb_planos',E.xid,o).catch(function(){ A.toast('Não foi possível guardar.') }) };
      if(E.herd){ var h=E.herd; E.herd=null; savePlan(E.pid,h.plano); if(Object.keys(h.fin).length) saveX({fin:Object.assign({},E.X.fin||{},h.fin)});
        setTimeout(function(){ A.toast('Plano mantido do mapa anterior: equipas'+(h.n?' e '+h.n+' OF já atribuídas':'')+'.') },300); localRender(h.plano) }
      /* divide a entrega j: q unidades ficam onde ela está; o resto passa a ser outra parte, por atribuir */
      var partir=function(j,q,T){ var base=j.base||j.k, sp=JSON.parse(JSON.stringify(E.X.split||{})), nid=Date.now().toString(36), a; partir.novo=base+'~'+nid;
        if(!j.base){ sp[base]=[{id:'a',q:q},{id:nid,q:j.r.qtd-q}]; a=base+'~a'; TURNOS.forEach(function(x){ T[x[0]].forEach(function(c){ c.jobs=(c.jobs||[]).map(function(y){ return y===base? a : y }) }) }) }
        else { var L=sp[base]=sp[base]||[], i=L.findIndex(function(p){return p.id===j.part}); if(i<0 && j.part==='resto'){ L.push({id:'resto', q:j.r.qtd}); i=L.length-1 } if(i<0) return null; L.splice(i,1,{id:j.part,q:q},{id:nid,q:j.r.qtd-q}); a=j.k }
        saveX({split:sp}); return a };
      /* pôr a entrega k na equipa c; se não couber no turno, propõe dividir */
      /* as outras OF do mesmo grupo (mesma palete) que ainda estão por atribuir */
      var irmaos=function(k){ var j=E.byK[k]; if(!j || !j.r.grupo || j.base) return []; return (E.GR[j.r.grupo]||[]).filter(function(x){ return x!==k && !E.FIN[x] }) };
      var meter=function(T,c,k){ var j=E.byK[k]; tirar(T,k);
        var ir=irmaos(k); if(ir.length){ ir.forEach(function(x){ tirar(T,x) }); c.jobs.push(k); ir.forEach(function(x){ c.jobs.push(x) }); save(T); A.toast((ir.length+1)+' OF do mesmo grupo postas nesta equipa.'); return }
        var cc=capC(c,E.cap), load=carga(c,E.byK), t=j? tN(j,c.n) : null, livre=cc-load;
        if(j && j.r.qtd>1 && t && load+t>cc && livre>0){
          var q=Math.floor(livre/t*j.r.qtd), up=unPal(j.s); if(up && q>=up) q=Math.floor(q/up)*up;
          if(q>0 && q<j.r.qtd){ dividirForm(j,q,'Não cabe toda no turno desta equipa: cabem cerca de <b>'+fmt(q,0)+' uds</b> ('+hm(livre)+' livres). A quantidade escolhida fica nesta equipa; o resto fica por atribuir, para outro turno ou para depois.',true,
            function(qq){ if(qq!=null){ var a=partir(j,qq,T); if(a) k=a } c.jobs.push(k); save(T) }); return }
        }
        c.jobs.push(k); save(T) };
      /* "cli:<cliente>" = todas as OF desse cliente que estão por atribuir (planeamento por cliente) */
      var doCliente=function(k){ var cli=decodeURIComponent(String(k).slice(4)), us={}; TURNOS.forEach(function(x){ E.turnos[x[0]].forEach(function(c){ (c.jobs||[]).forEach(function(y){ us[y]=1 }) }) });
        return E.js.filter(function(j){ return !us[j.k] && !E.FIN[j.k] && cliDe(j)===cli }).sort(ordemEntrega).map(function(j){ return j.k }) };
      var meterVarios=function(T,c,ks){ ks.forEach(function(k){ tirar(T,k); c.jobs.push(k) }); save(T); A.toast(ks.length+' OF postas nesta equipa.') };
      var toCrew=function(ref,k){ var T=turnosDe(E.plano), c=findCrew(T,ref); if(!c) return; if(String(k).indexOf('cli:')===0) return meterVarios(T,c,doCliente(k)); meter(T,c,k) };
      var toShift=function(tid,k){ var T=turnosDe(E.plano), cs=T[tid]; if(!cs.length){ A.toast('Ponha primeiro uma equipa neste turno.'); return }
        var c=cs.slice().sort(function(a,b){return carga(a,E.byK)/a.n-carga(b,E.byK)/b.n})[0]; if(String(k).indexOf('cli:')===0) return meterVarios(T,c,doCliente(k)); meter(T,c,k) };
      /* OF planeada e não feita (pedido do João, 15/12/2026): volta à lista para se replanear, mas o registo fica na equipa e no turno
         onde estava (riscado) e conta como falha no cumprimento do dia. Se parte já estava verificada, essa parte fica feita na equipa. */
      var ondeEsta=function(k){ var r=null; TURNOS.forEach(function(x){ (E.turnos[x[0]]||[]).forEach(function(c){ if((c.jobs||[]).indexOf(k)>=0) r={t:x[0], c:c} }) }); return r };
      var MOTIVOS=['Faltou tempo no turno','Falta de material','Avaria','Faltaram pessoas','Passou outra OF à frente','Problema de qualidade','Outro'];
      var naoFeitaForm=function(j){ var o=ondeEsta(j.k); if(!o) return; var fq=((E.plano.feito||{})[j.k]||{}).q||0, tot=j.r.qtd||0, parcial=fq>0 && tot && fq<tot;
        A.showModal('<h2>'+esc(ofDe(j))+' · não foi feita</h2><p class="muted" style="margin:0">Estava planeada a esta equipa ('+esc(turnoNome(o.t))+(o.c.pessoas&&o.c.pessoas.length?' · '+esc(o.c.pessoas.join(', ')):'')+'). Volta à lista para se replanear, mas fica registada aqui como não feita e conta no cumprimento.</p>'+
          (parcial?'<p class="small">Já estavam verificadas <b>'+fmt(fq,0)+' de '+fmt(tot,0)+' uds</b>: essa parte fica feita nesta equipa e só o resto ('+fmt(tot-fq,0)+' uds) volta à lista.</p>':'')+
          '<div class="field"><label>Motivo</label><select id="nfM">'+MOTIVOS.map(function(m){ return '<option>'+esc(m)+'</option>' }).join('')+'</select></div>'+
          '<div class="field"><label>Nota (opcional)</label><input id="nfN" maxlength="200"></div>'+
          '<div class="foot"><button class="btn" id="nfX">Cancelar</button><button class="btn primary" id="nfOk">Registar e devolver à lista</button></div>', function(){
          $('nfX').onclick=A.closeModal;
          $('nfOk').onclick=function(){ var T=turnosDe(E.plano), c=findCrew(T,o.t+'|'+o.c.id), k=j.k, feito=Object.assign({},E.plano.feito||{}), q=tot;
            if(!c) return;
            if(parcial){ var a=partir(j,fq,T); if(!a) return; k=partir.novo; if(a!==j.k){ feito[a]=feito[j.k]; delete feito[j.k] }
              var fin=Object.assign({},E.X.fin||{}); fin[a]={em:A.nowIso(), por:S.uid||'', dia:E.data, auto:true}; saveX({fin:fin}); q=tot-fq }
            else { tirar(T,k); juntarLivres(T,[k]) }
            var reg={k:k, of:ofDe(j), cliente:j.r.cliente||'', mm:j.r.mm||'', qtd:q, turno:o.t, crew:o.c.id, pessoas:(o.c.pessoas||[]).slice(), n:o.c.n, h:+(tN(j,o.c.n)||0).toFixed(2),
              motivo:$('nfM').value, nota:$('nfN').value.trim(), em:A.nowIso(), por:S.uid||'', porNome:S.names[S.uid]||''};
            A.closeModal(); save(T, {feito:feito, naoFeitas:(E.plano.naoFeitas||[]).concat([reg])}); A.toast(ofDe(j)+' registada como não feita e devolvida à lista.') } }) };
      var nfMenu=function(i){ var n=(E.plano.naoFeitas||[])[i]; if(!n) return;
        A.showModal('<h2>'+esc(n.of)+' · não feita</h2><p class="muted" style="margin:0">'+esc([turnoNome(n.turno), (n.pessoas||[]).join(', ')||(n.n+' pessoa'+(n.n>1?'s':'')), n.qtd?fmt(n.qtd,0)+' uds':'', n.cliente].filter(Boolean).join(' · '))+'</p>'+
          '<p><b>Motivo:</b> '+esc(n.motivo||'–')+(n.nota?'<br><b>Nota:</b> '+esc(n.nota):'')+'</p><p class="small muted">Registado'+(n.porNome?' por '+esc(n.porNome):'')+' em '+esc(fdate((n.em||'').slice(0,10)))+' '+esc((n.em||'').slice(11,16))+'. Anule só se foi um engano: a OF não volta à equipa.</p>'+
          '<div class="foot"><button class="btn" id="nfX">Fechar</button><button class="btn" id="nfDel">Anular registo</button></div>', function(){
          $('nfX').onclick=A.closeModal;
          $('nfDel').onclick=function(){ if(this.dataset.ok!=='1'){ this.dataset.ok='1'; this.textContent='Confirmar'; return } var L=(E.plano.naoFeitas||[]).slice(); L.splice(i,1); A.closeModal(); save(turnosDe(E.plano), {naoFeitas:L}) } }) };
      r.querySelectorAll('[data-nf]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); nfMenu(+b.dataset.nf) } });
      /* clique num bloco de uma equipa: finalizar, dividir, juntar ou devolver à lista */
      var ofMenu=function(j){ var f=E.FIN[j.k], sp=(E.X.split||{})[j.base]||[];
        A.showModal('<h2>'+esc(ofDe(j))+(j.base?' <span class="pill info">parte</span>':'')+'</h2><p class="muted" style="margin:0">'+esc([j.r.cliente,'MM '+j.r.mm,j.r.qtd!=null?fmt(j.r.qtd,0)+' uds'+(j.base?' de '+fmt(j.tot,0):''):'',fdate(j.r.data)].filter(Boolean).join(' · '))+'</p>'+
          (f?'<p class="small">Finalizada em '+esc(fdate((f.em||'').slice(0,10)))+'. Já não volta à lista de entregas por atribuir.</p>':'<p class="small muted">Finalizar tira esta entrega da lista de entregas por atribuir de todos os dias. Devolver à lista põe-na outra vez por atribuir.</p>')+
          '<div class="foot"><button class="btn" id="omX">Cancelar</button>'+
          (temFicha(j.r.mm)? '<button class="btn ghost" id="omPdf">Ficha PDF</button>' : '<button class="btn ghost" id="omNf">Criar ficha PDF</button>')+
          (f? '<button class="btn primary" id="omR">Reabrir</button>' :
            (j.base&&sp.length>1?'<button class="btn ghost" id="omJ">Juntar partes</button>':'')+(j.r.qtd>1?'<button class="btn" id="omD">Dividir</button>':'')+(ondeEsta(j.k)?'<button class="btn" id="omN" title="Estava planeada a esta equipa e não se fez: volta à lista, mas fica registada contra a equipa">Não foi feita</button>':'')+'<button class="btn" id="omV">Devolver à lista</button><button class="btn primary" id="omF">Finalizar OF</button>')+'</div>',
          function(){
            $('omX').onclick=A.closeModal;
            var setFin=function(on){ var fin=Object.assign({},E.X.fin||{}); if(on) fin[j.k]={em:A.nowIso(),por:S.uid||'',dia:E.data}; else delete fin[j.k]; saveX({fin:fin}); A.closeModal(); localRender(E.plano) };
            /* finalizar = verificar a quantidade toda com o tempo que demorou (obrigatório): o tempo entra na velocidade do cortante.
               Já verificada toda e com tempo: finaliza logo. */
            if($('omF')) $('omF').onclick=function(){ var vf=(E.plano.feito||{})[j.k];
              if(!j.r.qtd || (vf && vf.h && vf.q>=j.r.qtd)){ setFin(true); return }
              A.closeModal(); setTimeout(function(){ verificar(j, true) }, 50) };
            if($('omR')) $('omR').onclick=function(){ setFin(false) };
            if($('omPdf')) $('omPdf').onclick=function(){ A.closeModal(); verFicha(j.r.mm) };
            if($('omNf')) $('omNf').onclick=function(){ fichaForm(j) };
            if($('omV')) $('omV').onclick=function(){ var T=turnosDe(E.plano); devolver(T,j.k); A.closeModal(); save(T) };
            if($('omN')) $('omN').onclick=function(){ naoFeitaForm(j) };
            if($('omD')) $('omD').onclick=function(){ dividirForm(j,Math.round(j.r.qtd/2),'A quantidade escolhida fica onde está; o resto fica por atribuir.',false,function(q){ var T=turnosDe(E.plano); partir(j,q,T); save(T) }) };
            if($('omJ')) $('omJ').onclick=function(){
              if(sp.some(function(p){ return E.FIN[j.base+'~'+p.id] })){ A.toast('Há partes finalizadas: não se podem juntar.'); return }
              var x=JSON.parse(JSON.stringify(E.X.split||{})), keys=sp.map(function(p){return j.base+'~'+p.id}), T=turnosDe(E.plano), pus=false; delete x[j.base];
              TURNOS.forEach(function(t){ T[t[0]].forEach(function(c){ c.jobs=(c.jobs||[]).map(function(y){ if(keys.indexOf(y)<0) return y; if(pus) return null; pus=true; return j.base }).filter(Boolean) }) });
              saveX({split:x}); A.closeModal(); save(T) };
          });
      };
      /* arrastar (rato); perto do topo ou do fundo do ecrã a página anda sozinha (listas longas por atribuir) */
      if(!S._ebAuto){ S._ebAuto=1; document.addEventListener('dragover',function(e){ if(S.route!=='cargas') return; var y=e.clientY, m=110, v=0;
        if(y<m) v=-Math.ceil((m-y)/5); else if(y>window.innerHeight-m) v=Math.ceil((y-(window.innerHeight-m))/5); if(v) window.scrollBy(0,v) }) }
      r.querySelectorAll('[data-chip],[data-job]').forEach(function(el){ el.addEventListener('dragstart',function(e){ e.stopPropagation(); /* OF dentro do cartão do cliente: só ela (sugestão Valério Pinto, 09/12/2026) */ e.dataTransfer.setData('text/plain', el.dataset.chip? 'chip:'+el.dataset.chip : 'job:'+el.dataset.job); e.dataTransfer.effectAllowed='move' }) });
      var drop=function(el, fn){ el.addEventListener('dragover',function(e){ e.preventDefault(); e.stopPropagation(); el.classList.add('over') }); el.addEventListener('dragleave',function(){ el.classList.remove('over') });
        el.addEventListener('drop',function(e){ e.preventDefault(); e.stopPropagation(); el.classList.remove('over'); var d=(e.dataTransfer.getData('text/plain')||'').split(':'); fn(d[0], d.slice(1).join(':')) }) };
      r.querySelectorAll('[data-crew]').forEach(function(el){ drop(el,function(tp,v){ if(tp==='job') toCrew(el.dataset.crew,v); else if(tp==='chip') setN(el.dataset.crew,v) }) });
      r.querySelectorAll('[data-shift]').forEach(function(el){ drop(el,function(tp,v){ if(tp==='chip') addCrew(el.dataset.shift,v); else if(tp==='job') toShift(el.dataset.shift,v) }) });
      r.querySelectorAll('[data-pool]').forEach(function(el){ drop(el,function(tp,v){ if(tp==='job'){ var T=turnosDe(E.plano); devolver(T,v); save(T) } }) });
      /* tocar (telemóvel): escolher e depois tocar no destino */
      var sel=S._ebSel; if(sel){ var se=r.querySelector(sel.t==='chip'?'[data-chip="'+sel.v+'"]':'[data-job="'+sel.v+'"]'); if(se) se.classList.add('sel'); else S._ebSel=null }
      r.querySelectorAll('[data-chip],[data-job]').forEach(function(el){ el.addEventListener('click',function(e){ if(e.target.closest('a,input,summary')) return; e.stopPropagation(); var v=el.dataset.chip||el.dataset.job, t=el.dataset.chip?'chip':'job'; S._ebSel=(S._ebSel&&S._ebSel.t===t&&S._ebSel.v===v)? null : {t:t,v:v}; A.render() }) });
      r.querySelectorAll('[data-crew]').forEach(function(el){ el.addEventListener('click',function(e){ var s=S._ebSel; if(!s||e.target.closest('[data-delcrew],[data-unjob],[data-crewn]')) return; e.stopPropagation(); S._ebSel=null; if(s.t==='job') toCrew(el.dataset.crew,s.v); else setN(el.dataset.crew,s.v) }) });
      /* equipa com outro n.º de pessoas (3, 5, 8…) */
      if($('ebN')){ var nIn=$('ebN'); nIn.addEventListener('input',function(){ var v=Math.round(A.num(nIn.value)); if(v>=1&&v<=30){ S._ebN=v; $('ebChipN').dataset.chip=v } }); nIn.addEventListener('mousedown',function(e){ e.stopPropagation() }) }
      r.querySelectorAll('[data-crewn]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); var p=b.dataset.crewn.split('|'), T=turnosDe(E.plano), c=findCrewRef(T,p[0]+'|'+p[1]); if(c) setN(p[0]+'|'+p[1], c.n+(+p[2])) } });
      /* pessoas disponíveis hoje em cada turno (rotatividade: escolhe-se quem está, sem mexer nos Dados mestre) */
      r.querySelectorAll('[data-gente]').forEach(function(a){ a.onclick=function(e){ e.preventDefault(); e.stopPropagation(); genteForm(E, a.dataset.gente, save) } });
      /* balão com as specs ao passar o cursor num bloco */
      var byKt={}; E.js.forEach(function(j){ byKt[j.k]=j });
      r.querySelectorAll('[data-unjob]').forEach(function(b){
        b.addEventListener('mouseenter',function(){ var j=byKt[b.dataset.unjob], cr=b.closest('[data-crew]'), p=cr? cr.dataset.crew.split('|') : null, c=p? findCrewRef(E.turnos,p[0]+'|'+p[1]) : null; if(!j) return;
          showTip(b, tipHtml(j, c?c.n:1, +b.dataset.ini, +b.dataset.fim, capC(c,E.cap))) });
        b.addEventListener('mouseleave',hideTip) });
      r.querySelectorAll('[data-shift]').forEach(function(el){ el.addEventListener('click',function(){ var s=S._ebSel; if(!s) return; S._ebSel=null; if(s.t==='chip') addCrew(el.dataset.shift,s.v); else toShift(el.dataset.shift,s.v) }) });
      r.querySelectorAll('[data-ebvista]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); try{ localStorage.setItem('flow_eb_vista', b.dataset.ebvista) }catch(x){} S._ebVista=b.dataset.ebvista; A.render() } });
      r.querySelectorAll('.eb-cli details').forEach(function(d){ d.addEventListener('click',function(e){ e.stopPropagation() }) });
      if($('ebPrint')) $('ebPrint').onclick=function(){ imprimirForm(E) };
      /* cais: lugar de quem dá entrada às paletes; recebe trabalhos à mão, fora da distribuição automática (sugestão Mónica, 27/11/2026) */
      r.querySelectorAll('[data-addcais]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); var T=turnosDe(E.plano); T[b.dataset.addcais].push({id:uid(), n:1, cais:true, jobs:[]}); save(T) } });
      /* pessoas de cada equipa: escolhem-se das disponíveis no turno; o n.º de pessoas acompanha */
      r.querySelectorAll('[data-crewp]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); var ref=b.dataset.crewp, tid=ref.split('|')[0], x=TURNOS.filter(function(t){ return t[0]===tid })[0], T=turnosDe(E.plano), c=findCrewRef(T,ref); if(!c) return;
        var noutras={}; T[tid].forEach(function(o){ if(o!==c) (o.pessoas||[]).concat(o.pessoa?[o.pessoa]:[]).forEach(function(n){ noutras[n]=o.cais? 'cais' : 'outra equipa' }) });
        var nomes=Array.from(new Set(genteDe(E.plano,x).concat(c.pessoas||[], pessoasEmb().map(function(o){ return o.nome })))).filter(function(n){ return n && (noMestre(n) || (c.pessoas||[]).indexOf(n)>=0) }), dispo=genteDe(E.plano,x);
        nomes.sort(function(a,b){ var da=dispo.indexOf(a)<0, db=dispo.indexOf(b)<0; return da!==db? (da?1:-1) : a.localeCompare(b,'pt') });
        A.showModal('<h2>Quem faz esta equipa?</h2><p class="muted" style="margin:0">'+esc(x[1])+' · '+esc(fdate(E.data))+'. Os nomes saem no plano impresso, em cada OF desta equipa. Primeiro as pessoas disponíveis no turno.</p>'+
          '<div class="eb-gform">'+nomes.map(function(n){ return '<label><input type="checkbox" value="'+esc(n)+'"'+((c.pessoas||[]).indexOf(n)>=0?' checked':'')+'> '+esc(n)+(noutras[n]?' <span class="small muted">· já está n'+(noutras[n]==='cais'?'o cais':'outra equipa')+'</span>':'')+(dispo.indexOf(n)<0?' <span class="small muted">· não está no turno</span>':'')+'</label>' }).join('')+'</div>'+
          '<div class="foot"><button class="btn" id="cpX">Cancelar</button><button class="btn primary" id="cpOk">Guardar</button></div>', function(box){
          $('cpX').onclick=A.closeModal;
          $('cpOk').onclick=function(){ var sel=[].slice.call(box.querySelectorAll('.eb-gform input:checked')).map(function(i){ return i.value }); c.pessoas=sel; if(sel.length) c.n=sel.length; A.closeModal(); save(T) } }) } });
      r.querySelectorAll('[data-caisp]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); var p=b.dataset.caisp.split('|'), x=TURNOS.filter(function(t){ return t[0]===p[0] })[0], T=turnosDe(E.plano), c=findCrewRef(T,b.dataset.caisp); if(!c) return;
        var nomes=Array.from(new Set(genteDe(E.plano,x).concat(pessoasEmb().map(function(o){ return o.nome })))).filter(function(n){ return n && (noMestre(n) || n===c.pessoa) });
        A.openForm({title:'Cais · '+x[1], intro:'Quem dá entrada às paletes neste turno. Os trabalhos que arrastar para o cais ficam com esta pessoa.', values:{p:c.pessoa||''},
          fields:[{k:'p',l:'Pessoa',t:'select',o:nomes.map(function(n){ return [n,n] })}], ok:'Guardar', done:'Cais atualizado.',
          submit:function(v){ c.pessoa=v.p||''; save(T); return Promise.resolve() }}) } });
      /* horas da equipa: quem só está parte do turno no setor */
      r.querySelectorAll('[data-crewh]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); var ref=b.dataset.crewh, T=turnosDe(E.plano), c=findCrewRef(T,ref); if(!c) return;
        var op=[[0,'Turno inteiro · '+hm(E.cap)]].concat([7,6,5,4,3,2,1].filter(function(h){ return h*60<E.cap }).map(function(h){ return [h*60, h+' h'] }));
        A.showModal('<h2>Horas desta equipa no setor</h2><p class="muted" style="margin:0">Para quem não passa o turno todo no Embalamento. A pilha, a linha de fim e a distribuição automática passam a usar estas horas.</p>'+
          '<div class="tiles">'+op.map(function(o){ var on=(o[0]||E.cap)===capC(c,E.cap); return '<button class="tile'+(on?' go':'')+'" data-hh="'+o[0]+'" style="min-height:64px"><b style="font-size:20px">'+o[1]+'</b></button>' }).join('')+'</div>'+
          '<div class="foot"><button class="btn" id="hhX">Cancelar</button></div>',
          function(box){ $('hhX').onclick=A.closeModal; box.querySelectorAll('[data-hh]').forEach(function(t){ t.onclick=function(){ var v=+t.dataset.hh; if(v) c.min=v; else delete c.min; A.closeModal(); save(T) } }) }) } });
      r.querySelectorAll('[data-delcrew]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); var p=b.dataset.delcrew.split('|'), T=turnosDe(E.plano); T[p[0]]=T[p[0]].filter(function(c){return c.id!==p[1]}); save(T) } });
      r.querySelectorAll('[data-unjob]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); hideTip(); var j=E.byK[b.dataset.unjob]; if(j) ofMenu(j) } });
      /* marcar OF concretizada com um clique (o supervisor "pisca" o que foi feito): alimenta os indicadores do embalamento */
      r.querySelectorAll('[data-ck]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); hideTip(); var j=E.byK[b.dataset.ck]; if(j) verificar(j) } });
      /* verificar (caixa ✓ ou "Finalizar OF"): quantidade feita e tempo que demorou, obrigatório (pedido do João, 15/12/2026) */
      function verificar(j, tudo){ verificarForm(E, j, function(feito){
        /* quantidade verificada = quantidade total: a OF fica concluída e sai da pilha */
        var v=feito[j.k], fin=Object.assign({},E.X.fin||{}), tot=j.r.qtd||0;
        if(v && tot && v.q>=tot && !fin[j.k]){ fin[j.k]={em:A.nowIso(), por:S.uid||'', dia:E.data, auto:true}; saveX({fin:fin}); A.toast(ofDe(j)+' concluída: sai da pilha.') }
        else if(fin[j.k] && fin[j.k].auto && !(v && v.q>=tot)){ delete fin[j.k]; saveX({fin:fin}) }
        save(turnosDe(E.plano), {feito:feito}) }, tudo) }
      if($('ebSug')) $('ebSug').onclick=function(){ var T=distribuir(E.js,turnosDe(E.plano),E.cap,E.FIN); if(!T){ A.toast('Arraste primeiro as equipas (1, 2 ou 4 pessoas) para os turnos.'); return } save(T,{auto:true}); A.toast('Distribuição sugerida — ajuste à mão se precisar.') };
      if($('ebClr')) $('ebClr').onclick=function(){ var T=turnosDe(E.plano), tirados=[]; TURNOS.forEach(function(x){ T[x[0]].forEach(function(c){ (c.jobs||[]).forEach(function(k){ if(!E.FIN[k]) tirados.push(k) }); c.jobs=(c.jobs||[]).filter(function(k){ return E.FIN[k] }) }) }); juntarLivres(T, tirados); save(T) };
      if($('ebClrAll')) $('ebClrAll').onclick=function(){ if(this.dataset.ok!=='1'){this.dataset.ok='1';this.textContent='Confirmar';return} save({t1:[],t2:[],t3:[]}) };
      if($('ebCap')) $('ebCap').onchange=function(){ var v=A.num(this.value); if(!(v>0)) return; E.cap=v; save(turnosDe(E.plano)) };
      if($('ebQtd')) $('ebQtd').onclick=function(){ qtdCliForm(E, function(L){ saveX({qtdCli:L}); A.closeModal(); A.render() }) };
    }
    /* fila de MM sem specs depois de carregar o mapa */
    if(S._ebMiss && $('modal').hidden) setTimeout(function(){ if($('modal').hidden) missForm() },0);
  }
});
function bindSpecLinks(r){
  r.querySelectorAll('[data-spec]').forEach(function(a){ a.onclick=function(e){ e.preventDefault(); e.stopPropagation(); var s=specs()[a.dataset.spec]; if(temSpec(s)) specCard(s); else specForm(Object.assign({mm:a.dataset.spec},s||{}),{novo:1,title:'MM '+a.dataset.spec+' sem specs'}) } });
  r.querySelectorAll('[data-addspec]').forEach(function(a){ a.onclick=function(e){ e.preventDefault(); e.stopPropagation(); S._ebMiss=[{mm:a.dataset.addspec}]; missForm() } });
  r.querySelectorAll('[data-verficha]').forEach(function(a){ a.onclick=function(e){ e.preventDefault(); e.stopPropagation(); verFicha(a.dataset.verficha) } });
  r.querySelectorAll('[data-novaficha]').forEach(function(a){ a.onclick=function(e){ e.preventDefault(); e.stopPropagation(); var j=(S._eb&&S._eb.byK||{})[a.dataset.novaficha]; if(j) fichaForm(j) } });
}
/* ---------- fichas de paletização (PDF) ----------
   Biblioteca: links em emb_pdfs (SharePoint/OneDrive) e fichas criadas na app (emb_fichas = dados; emb_fichasx = PDF em partes de base64).
   Criar: OF, MM, cliente e descrição já preenchidos; specs de paletização; produto crítico; 2 fotos. O PDF fica no FLOW
   (abre em qualquer PC) e, se quiser, também na pasta da biblioteca, com a regra de nome de config/embalamento.nomeFicha. */
var NOME_FICHA='{mm} - {cliente} - Paletização';
function nomeFicha(o){ var reg=(A.cfg('embalamento').nomeFicha)||NOME_FICHA; return reg.replace(/\{(\w+)\}/g,function(_,k){ return String(o[k]==null?'':o[k]) }).replace(/[\\/:*?"<>|]+/g,'-').replace(/\s+/g,' ').trim()+'.pdf' }
function linkFicha(p){ if(p.url) return window.open(p.url,'_blank','noopener'); if(p.ficha) abrirFichaDb(p.ficha) }
function podeFicha(){ return A.can('embalamento') || (A.NIVEL_R[S.nivel]||0)>=2 }
function verFicha(mm){ var l=pdfsDe(mm); if(!l.length){ A.toast('Não há ficha para o MM '+mm+'.'); return }
  var ed=podeFicha() && l.some(function(p){ return p.ficha }); if(l.length===1 && !ed) return linkFicha(l[0]);
  A.showModal('<h2>Fichas do MM '+esc(mm)+'</h2><div class="tiles">'+l.map(function(p,i){ return '<div class="tile" style="display:grid;gap:8px"><b>'+esc(p.titulo||'PDF')+'</b><span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm primary" data-fi="'+i+'">Abrir</button>'+(p.ficha&&podeFicha()?'<button class="btn sm" data-fe="'+i+'">Editar</button>':'')+'</span></div>' }).join('')+'</div><div class="foot"><button class="btn" id="fiX">Fechar</button></div>',
    function(box){ $('fiX').onclick=A.closeModal; box.querySelectorAll('[data-fi]').forEach(function(b){ b.onclick=function(){ A.closeModal(); linkFicha(l[+b.dataset.fi]) } });
      box.querySelectorAll('[data-fe]').forEach(function(b){ b.onclick=function(){ editarFicha(l[+b.dataset.fe].ficha) } }) }) }
/* editar uma ficha criada na app: carrega os dados e as fotos guardadas e abre o mesmo formulário */
async function editarFicha(id){ var f=A.get('emb_fichas',id); if(!f){ A.toast('Ficha não encontrada.'); return }
  var fotos=[null,null]; try{ for(var i=0;i<2;i++){ var d=await S.db.doc('emb_fichasx/'+id+'_f'+i).get(); if(d&&d.foto) fotos[i]=d.foto } }catch(e){}
  fichaForm({r:{mm:f.mm, of:f.of||'', cliente:f.cliente||''}, desc:f.descricao||''}, {id:id, doc:f, dados:f.dados||null, _fotos:fotos}) }
async function abrirFichaDb(id){ var w=window.open('','_blank'); try{ var d=await S.db.doc('emb_fichasx/'+id).get(); if(!d){ if(w) w.close(); A.toast('Ficha não encontrada.'); return }
    var b=d.b64||''; for(var i=1;i<(d.partes||1);i++){ var p=await S.db.doc('emb_fichasx/'+id+'_p'+i).get(); b+=p? p.b64 : '' }
    var bin=atob(b), u=new Uint8Array(bin.length); for(var k=0;k<bin.length;k++) u[k]=bin.charCodeAt(k);
    var url=URL.createObjectURL(new Blob([u],{type:'application/pdf'})); if(w) w.location=url; else window.open(url,'_blank') }catch(e){ if(w) w.close(); A.toast('Não foi possível abrir a ficha.') } }
/* fotos: reduz para ~1400 px em JPEG (o PDF fica leve) */
function fotoJpeg(file){ return new Promise(function(res,rej){ var fr=new FileReader(); fr.onerror=rej; fr.onload=function(){ var img=new Image(); img.onerror=rej; img.onload=function(){ var m=1400, k=Math.min(1, m/Math.max(img.width,img.height)), c=document.createElement('canvas'); c.width=Math.round(img.width*k); c.height=Math.round(img.height*k); c.getContext('2d').drawImage(img,0,0,c.width,c.height); res({url:c.toDataURL('image/jpeg',0.72), w:c.width, h:c.height}) }; img.src=fr.result }; fr.readAsDataURL(file) }) }
/* ed = ficha já criada (editar: dados em emb_fichas.dados, fotos em emb_fichasx/<id>_f0 e _f1; sugestão Mónica, 03/12/2026) */
function fichaForm(j, ed){
  if(!(A.can('embalamento') || (A.NIVEL_R[S.nivel]||0)>=2)){ A.toast('Sem permissão para criar fichas de paletização.'); return }
  var s=Object.assign({}, specs()[String(j.r.mm)]||{}), fotos=(ed&&ed._fotos)||[null,null];
  var v=ed&&ed.dados? Object.assign({}, ed.dados) : {of:j.r.of||'', mm:j.r.mm, cliente:j.r.cliente||s.cliente||'', descricao:j.desc||s.descricao||'', critico:true,
    macosBase:s.macosBase||'', camadas:s.camadas||'', unMaco:s.unMaco||'', unPalete:unPal(s)||'', alturaPalete:s.alturaPalete||'', palete:s.palete||'', protecao:s.protecao||'', 
    cantoneiras:!!s.cantoneiras, tampo:!!s.tampo, trabadas:!!s.trabadas, bandeiras:s.bandeiras!=null?s.bandeiras:'', retratil:!!s.retratil, filme:s.filme||'', cintaL:s.cintaL!=null?s.cintaL:'', cintaT:s.cintaT!=null?s.cintaT:'', obs:s.obs||''};
  var foto=function(n){ var f=fotos[n-1]; return '<div class="fld"><span>Foto '+n+(f?' (escolha outra para substituir)':'')+'</span><input type="file" accept="image/*" capture="environment" data-foto="'+(n-1)+'"><img data-prev="'+(n-1)+'" alt="" src="'+(f?f.url:'')+'" style="display:'+(f?'block':'none')+';max-width:100%;max-height:160px;margin-top:6px;border-radius:6px"></div>' };
  A.openForm({sup:1, title:(ed?'Editar ficha · MM ':'Ficha de paletização · MM ')+j.r.mm, intro:ed? 'Altere o que for preciso: o FLOW volta a criar o PDF com os dados novos.'+(ed.dados?'':' Esta ficha foi criada antes de ser possível editar: os campos vêm das specs do MM e as fotos têm de ser juntas outra vez.') : 'Não existe ficha para este produto. Preencha o essencial e junte até 2 fotos: o FLOW cria o PDF e passa a mostrá-lo nesta OF e em todas as do mesmo MM.', values:v,
    fields:[{t:'sep',l:'Produto'},{k:'of',l:'OF'},{k:'mm',l:'MM',req:1},{k:'cliente',l:'Cliente',req:1},{k:'descricao',l:'Descrição',full:1},{k:'critico',l:'Produto crítico',t:'check'},
      {t:'sep',l:'Paletização'},{k:'macosBase',l:'Maços por base',t:'number'},{k:'camadas',l:'Maços por altura',t:'number'},{k:'unMaco',l:'Unidades por maço (separação)',t:'number'},{k:'unPalete',l:'Unidades por palete',t:'number'},
      {k:'alturaPalete',l:'Altura da palete (mm)',t:'number'},{k:'palete',l:'Tipo de palete'},{k:'protecao',l:'Proteção sup./inf.'},
      {k:'cantoneiras',l:'Cantoneiras',t:'check'},{k:'tampo',l:'Tampo de madeira',t:'check'},{k:'trabadas',l:'Fiadas da palete trabadas',t:'check'},{k:'bandeiras',l:'N.º de bandeiras',t:'number'},{k:'retratil',l:'Retratilizado',t:'check'},{k:'filme',l:'Filme estirável'},{k:'cintaL',l:'Cintas longitudinais',t:'number'},{k:'cintaT',l:'Cintas transversais',t:'number'},
      {k:'obs',l:'Observações',t:'textarea',rows:2,full:1},{t:'sep',l:'Fotos'},{k:'_f',t:'html',html:'<div class="grid2">'+foto(1)+foto(2)+'</div>'},
      {k:'pasta',l:'Guardar também uma cópia na pasta da biblioteca de paletização',t:'check'}],
    after:function(box){ box.querySelectorAll('[data-foto]').forEach(function(inp){ inp.onchange=async function(){ var f=inp.files[0], i=+inp.dataset.foto; if(!f) return; try{ fotos[i]=await fotoJpeg(f); var im=box.querySelector('[data-prev="'+i+'"]'); im.src=fotos[i].url; im.style.display='block' }catch(e){ A.toast('Não foi possível ler a foto.') } } }) },
    ok:ed?'Guardar e refazer o PDF':'Criar PDF', done:ed?'Ficha atualizada.':'Ficha de paletização criada.',
    submit:async function(x){ delete x._f; x.mm=String(x.mm).trim(); var dados=Object.assign({},x); delete dados.pasta; x.fotos=fotos.filter(Boolean); x.por=S.names[S.uid]||''; x.em=A.nowIso();
      var pdf=await gerarFichaPdf(x), id=ed? ed.id : A.idKey('ficha_'+x.mm), nome=nomeFicha(x), b64=pdf.b64, PARTE=900000, n=Math.max(1,Math.ceil(b64.length/PARTE));
      for(var i=1;i<n;i++) await A.put('emb_fichasx', id+'_p'+i, {parte:i, b64:b64.slice(i*PARTE,(i+1)*PARTE)});
      await A.put('emb_fichasx', id, {partes:n, b64:b64.slice(0,PARTE)});
      for(i=0;i<2;i++) await A.put('emb_fichasx', id+'_f'+i, fotos[i]? {foto:fotos[i]} : {foto:null});
      await A.put('emb_fichas', id, Object.assign({}, ed? A.clean(ed.doc||{}) : {}, {mm:x.mm, of:x.of||'', cliente:x.cliente, descricao:x.descricao||'', critico:!!x.critico, nome:nome, fotos:x.fotos.length, por:x.por, em:x.em, dados:dados}, ed? {criadaPor:(ed.doc&&(ed.doc.criadaPor||ed.doc.por))||'', criadaEm:(ed.doc&&(ed.doc.criadaEm||ed.doc.em))||''} : {}));
      /* as specs escritas ficam na spec do MM (para o plano e o balão) */
      var sp={}; ['macosBase','camadas','unMaco','unPalete','alturaPalete','palete','protecao','cantoneiras','tampo','trabadas','bandeiras','retratil','filme','cintaL','cintaT','obs','descricao','cliente'].forEach(function(k){ if(x[k]!==''&&x[k]!=null) sp[k]=x[k] });
      await A.put('emb_mmx', A.idKey(x.mm), Object.assign({}, specs()[x.mm]||{}, sp, {mm:x.mm, alteradoPor:S.uid||''}));
      if(x.pasta){ try{ await gravarNaPasta(nome, pdf.bytes) }catch(e){ A.toast('PDF criado no FLOW, mas não foi possível gravar na pasta: '+(e&&e.message||'')) } }
    }});
}
async function gerarFichaPdf(x){
  if(!(window.jspdf&&window.jspdf.jsPDF)) await new Promise(function(res,rej){ var sc=document.createElement('script'); sc.src='https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'; sc.onload=res; sc.onerror=rej; document.head.appendChild(sc) });
  var doc=new window.jspdf.jsPDF({orientation:'p',unit:'mm',format:'a4',compress:true}), M=14, W=210-2*M, y=M;
  var cor=function(v){ var t=getComputedStyle(document.documentElement).getPropertyValue(v).trim(), m=t.match(/^#([0-9a-f]{6})$/i); return m? [parseInt(m[1].slice(0,2),16),parseInt(m[1].slice(2,4),16),parseInt(m[1].slice(4,6),16)] : [60,60,60] };
  try{ var lg=await new Promise(function(res){ var i=new Image(); i.onload=function(){ var c=document.createElement('canvas'); c.width=i.width; c.height=i.height; c.getContext('2d').drawImage(i,0,0); res(c.toDataURL('image/png')) }; i.onerror=function(){ res(null) }; i.src='assets/logo.png' }); if(lg) doc.addImage(lg,'PNG',M,y,34,9.5) }catch(e){}
  doc.setFont('helvetica','bold'); doc.setFontSize(15); doc.text('Ficha de paletização', 210-M, y+6, {align:'right'}); y+=15;
  doc.setFillColor.apply(doc, cor('--c-emb')); doc.rect(M, y, W, 9, 'F'); doc.setTextColor(255,255,255); doc.setFontSize(13); doc.text('MM '+x.mm+'  ·  '+x.cliente, M+3, y+6.2);
  if(x.critico){ doc.setFontSize(9); doc.text('PRODUTO CRÍTICO', 210-M-3, y+6, {align:'right'}) } y+=13; doc.setTextColor(0,0,0);
  doc.setFont('helvetica','normal'); doc.setFontSize(10.5); doc.text(doc.splitTextToSize((x.descricao||'')+(x.of?'   ·   OF de referência: '+x.of:''), W), M, y); y+=9;
  var linhas=[['Maços por base',x.macosBase],['Maços por altura',x.camadas],['Unidades por maço',x.unMaco],['Unidades por palete',x.unPalete],['Altura da palete',x.alturaPalete? x.alturaPalete+' mm' : ''],['Tipo de palete',x.palete],
    ['Proteção sup./inf.',x.protecao],['Cantoneiras',x.cantoneiras?'Sim':'Não'],['Tampo de madeira',x.tampo?'Sim':'Não'],['Fiadas trabadas',x.trabadas?'Sim':'Não'],['N.º de bandeiras',x.bandeiras],['Retratilizado',x.retratil?'Sim':'Não'],['Filme estirável',x.filme],
    ['Cintas long. / transv.',(x.cintaL!==''||x.cintaT!=='')? (x.cintaL||'–')+' / '+(x.cintaT||'–') : '']].filter(function(l){ return l[1]!==''&&l[1]!=null });
  var cw=W/2, rh=7.5; doc.setFontSize(10);
  linhas.forEach(function(l,i){ var cx=M+(i%2)*cw, cy=y+Math.floor(i/2)*rh; if(Math.floor(i/2)%2===0){ doc.setFillColor(242,242,242); doc.rect(cx,cy,cw,rh,'F') }
    doc.setFont('helvetica','normal'); doc.setTextColor(90,90,90); doc.text(String(l[0]), cx+2, cy+5); doc.setTextColor(0,0,0); doc.setFont('helvetica','bold'); doc.text(String(l[1]), cx+cw-2, cy+5, {align:'right'}) });
  y+=Math.ceil(linhas.length/2)*rh+5;
  if(x.obs){ doc.setFont('helvetica','bold'); doc.text('Observações', M, y); y+=5; doc.setFont('helvetica','normal'); var t=doc.splitTextToSize(x.obs, W); doc.text(t, M, y); y+=t.length*5+3 }
  var fs=x.fotos||[]; if(fs.length){ var fw=fs.length>1? (W-6)/2 : W, fh=Math.min(297-M-12-y, 120);
    fs.forEach(function(f,i){ var r=Math.min(fw/f.w, fh/f.h), w=f.w*r, h=f.h*r; doc.addImage(f.url,'JPEG', M+i*(fw+6)+(fw-w)/2, y, w, h) }); y+=fh+4 }
  doc.setFontSize(8.5); doc.setTextColor(110,110,110); doc.setFont('helvetica','normal');
  doc.text('Criada no FLOW por '+(x.por||'–')+' em '+new Date(x.em).toLocaleString('pt-PT')+(x.of?' · a partir da OF '+x.of:''), M, 297-8);
  var bytes=new Uint8Array(doc.output('arraybuffer')), s='', i; for(i=0;i<bytes.length;i+=0x8000) s+=String.fromCharCode.apply(null, bytes.subarray(i,i+0x8000));
  return {b64:btoa(s), bytes:bytes};
}
/* cópia na pasta da biblioteca (Edge/Chrome): a pasta escolhe-se uma vez e fica lembrada neste browser */
var IDBP=null;
function idbP(){ if(IDBP) return IDBP; IDBP=new Promise(function(res){ try{ var r=indexedDB.open('flow_emb',1); r.onupgradeneeded=function(){ r.result.createObjectStore('c') }; r.onsuccess=function(){ res(r.result) }; r.onerror=function(){ res(null) } }catch(e){ res(null) } }); return IDBP }
async function gravarNaPasta(nome, bytes){
  if(!window.showDirectoryPicker) throw new Error('este browser não grava em pastas (use o Edge ou o Chrome)');
  var d=await idbP(), h=d? await new Promise(function(res){ try{ var q=d.transaction('c').objectStore('c').get('pastaFichas'); q.onsuccess=function(){ res(q.result||null) }; q.onerror=function(){ res(null) } }catch(e){ res(null) } }) : null;
  if(h){ try{ if((await h.queryPermission({mode:'readwrite'}))!=='granted' && (await h.requestPermission({mode:'readwrite'}))!=='granted') h=null }catch(e){ h=null } }
  if(!h){ h=await window.showDirectoryPicker({id:'flow-fichas', mode:'readwrite'}); if(d) try{ d.transaction('c','readwrite').objectStore('c').put(h,'pastaFichas') }catch(e){} }
  var w=await (await h.getFileHandle(nome,{create:true})).createWritable(); await w.write(bytes); await w.close(); A.toast('Gravado na pasta "'+h.name+'" como '+nome+'.');
}

/* pergunta a quantidade de uma parte. tudo=true mostra também "Atribuir tudo" (fim(null)) */
/* Lactogal / Grohe: lançar a quantidade total à mão (o mapa de entregas não traz estas encomendas). Fica no documento x_<mapa>,
   vale para todos os dias desse mapa a partir da data indicada e divide-se pelas equipas como qualquer cartão "por quantidade". */
function qtdCliForm(E, gravar){
  var L=((E.X||{}).qtdCli||[]).slice(), CL=clientesQtd();
  var lista=function(){ return L.length? '<table class="t" style="margin-top:8px"><thead><tr><th>Cliente</th><th class="n">Quantidade</th><th>A partir de</th><th>Observações</th><th></th></tr></thead><tbody>'+
      L.map(function(x,i){ return '<tr><td><b>'+esc(x.cliente)+'</b></td><td class="n num">'+fmt(x.qtd,0)+'</td><td>'+esc(fdate(x.data||''))+'</td><td class="small">'+esc(x.obs||'')+'</td><td><button type="button" class="btn sm ghost" data-qx="'+i+'">Tirar</button></td></tr>' }).join('')+'</tbody></table>'
    : '<p class="small muted" style="margin:8px 0 0">Ainda não há quantidades lançadas neste mapa.</p>' };
  A.showModal('<h2>'+esc(CL.join(' / '))+' · por quantidade</h2><p class="muted" style="margin:0">Estes clientes planeiam-se por quantidade, sem OF. Lance a quantidade total a produzir: aparece na bandeja num só cartão, que se divide pelas equipas, turnos e dias. O que não for atribuído fica disponível para os dias seguintes.</p>'+
    '<div class="form" style="margin-top:12px"><label class="fld"><span>Cliente</span><select id="qcC">'+CL.map(function(c){ return '<option>'+esc(c)+'</option>' }).join('')+'</select></label>'+
    '<label class="fld"><span>Quantidade total (uds)</span><input id="qcQ" inputmode="numeric" style="font-size:16px"></label>'+
    '<label class="fld"><span>A partir de</span><input id="qcD" type="date" value="'+esc(E.data||A.today())+'"></label>'+
    '<label class="fld full"><span>Observações</span><input id="qcO" placeholder="Ex.: 2 cargas, prioridade à de quinta"></label></div>'+
    '<div id="qcL">'+lista()+'</div>'+
    '<div class="foot"><span class="err" id="qcE"></span><button class="btn" id="qcX">Fechar</button><button class="btn primary" id="qcOk">Acrescentar</button></div>',
  function(box){
    var ligar=function(){ box.querySelectorAll('[data-qx]').forEach(function(b){ b.onclick=function(){ L.splice(+b.dataset.qx,1); gravar(L) } }) }; ligar();
    $('qcX').onclick=A.closeModal; $('qcQ').focus();
    $('qcOk').onclick=function(){ var q=Math.round(A.num($('qcQ').value)), d=$('qcD').value;
      if(!(q>0)){ $('qcE').textContent='Indique a quantidade.'; return } if(!/^\d{4}-\d{2}-\d{2}$/.test(d)){ $('qcE').textContent='Indique a data.'; return }
      L.push({id:uid(), cliente:$('qcC').value, qtd:q, data:d, obs:$('qcO').value.trim(), por:S.names[S.uid]||'', em:A.nowIso()}); gravar(L) } });
}
function dividirForm(j, q, intro, tudo, fim){
  var tot=j.r.qtd;
  A.showModal('<h2>Dividir '+esc(ofDe(j))+'</h2><p class="muted" style="margin:0">'+intro+'</p>'+
    '<label class="small" style="display:flex;gap:8px;align-items:center;margin-top:12px">Quantidade nesta parte <input id="dvQ" inputmode="numeric" value="'+q+'" style="width:110px"> de '+fmt(tot,0)+' uds</label>'+
    '<p class="small muted" id="dvR" style="margin:6px 0 0"></p>'+
    '<div class="foot"><button class="btn" id="dvX">Cancelar</button>'+(tudo?'<button class="btn" id="dvT">Atribuir tudo</button>':'')+'<button class="btn primary" id="dvOk">Dividir</button></div>',
    function(){
      var inp=$('dvQ'), val=function(){ return Math.round(A.num(inp.value)) }, upd=function(){ var v=val(); $('dvR').textContent= v>0&&v<tot? 'Ficam '+fmt(tot-v,0)+' uds por atribuir (em espera).' : 'Indique uma quantidade entre 1 e '+fmt(tot-1,0)+'.' };
      inp.oninput=upd; upd(); inp.focus(); inp.select();
      $('dvX').onclick=A.closeModal;
      if($('dvT')) $('dvT').onclick=function(){ A.closeModal(); fim(null) };
      $('dvOk').onclick=function(){ var v=val(); if(!(v>0&&v<tot)){ upd(); return } A.closeModal(); fim(v) };
    });
}
/* extras de um mapa (partes, finalizadas, quantidades à mão). Clientes por quantidade (Lactogal, Grohe): a chave cli_<cliente> é a mesma
   em todos os mapas, por isso um mapa novo continua as partes já atribuídas, as finalizadas e as quantidades lançadas à mão do mapa
   anterior, sem as apagar nem duplicar (sugestão Valério Pinto, 17/12/2026). Fica gravado no mapa novo à primeira alteração. */
function ehCli(k){ return String(k).indexOf('cli_')===0 }
function xDe(mapa, fundo){
  var X=A.get('emb_planos', A.idKey('x_'+(mapa?mapa.id:'x')))||{}; if(!mapa || X.cliHerdado || (fundo||0)>3) return X;
  var MS=mapas(), i=MS.map(function(m){ return m.id }).indexOf(mapa.id), ant=i>=0? MS[i+1] : null; if(!ant) return X;
  var P=xDe(ant, (fundo||0)+1), o=Object.assign({}, X), n=0;
  ['split','fin'].forEach(function(c){ var de=P[c]||{}, para=Object.assign({}, X[c]||{});
    /* finalizadas: só as partes (cli_x~id); o cliente inteiro não, porque o mapa novo pode trazer mais quantidade */
    Object.keys(de).forEach(function(k){ if(ehCli(k) && (c==='split' || k.indexOf('~')>0) && !(k in para)){ para[k]=de[k]; n++ } }); o[c]=para });
  if(X.qtdCli===undefined && (P.qtdCli||[]).length){ o.qtdCli=P.qtdCli.slice(); n++ }
  if(n){ o.cliHerdado=true; return o } return X }
/* chave estável de uma entrega (OF + MM), igual entre mapas: tira o n.º da linha e a parte (~id) */
function skDe(k){ return String(k).split('~')[0].replace(/_\d+$/,'') }
/* plano para um mapa novo: copia o plano mais recente de outro mapa (do mesmo dia, se houver):
   equipas, pessoas, horas, cais e as OF que continuam no mapa novo, na mesma equipa e ordem; as finalizadas continuam finalizadas */
function herdarPlano(mapa, data, todos, soDia){
  var cheio=function(p){ return p.turnos && TURNOS.some(function(x){ return (p.turnos[x[0]]||[]).length }) };
  var outros=A.list('emb_planos').filter(function(p){ return p.mapa && p.mapa!==mapa.id && p.tipo!=='extras' && cheio(p) && (!soDia || p.data===data) });
  if(!outros.length) return null;
  outros.sort(function(a,b){ var da=a.data===data?1:0, db=b.data===data?1:0; return db-da || String(b.alteradoEm||'').localeCompare(String(a.alteradoEm||'')) });
  var ant=outros[0], porSk={}, usados={}, n=0, T={}, mapaK={}, existe={};
  todos.forEach(function(j){ existe[j.k]=1; if(!j.base){ var s=skDe(j.k); (porSk[s]=porSk[s]||[]).push(j.k) } });
  /* partes de clientes por quantidade já postas noutro dia do mapa novo não se repetem */
  A.list('emb_planos').forEach(function(p){ if(p.mapa!==mapa.id || !p.turnos) return; TURNOS.forEach(function(x){ (p.turnos[x[0]]||[]).forEach(function(c){ (c.jobs||[]).forEach(function(k){ if(ehCli(k)) usados[k]=1 }) }) }) });
  TURNOS.forEach(function(x){ T[x[0]]=(ant.turnos[x[0]]||[]).map(function(c){ var o=JSON.parse(JSON.stringify(c)); o.id=uid();
    o.jobs=(c.jobs||[]).map(function(k){
      /* cliente por quantidade: a parte mantém-se tal e qual, com a sua quantidade, na mesma equipa e turno */
      if(ehCli(k)){ if(usados[k] || !existe[k]) return null; usados[k]=1; mapaK[k]=k; n++; return k }
      var nk=(porSk[skDe(k)]||[]).filter(function(y){ return !usados[y] })[0]; if(nk){ usados[nk]=1; mapaK[k]=nk; n++ } return nk }).filter(Boolean); return o }) });
  var Xa=A.get('emb_planos', A.idKey('x_'+ant.mapa))||{}, fin={};
  Object.keys(Xa.fin||{}).forEach(function(k){ if(k.indexOf('~')>=0) return; (porSk[skDe(k)]||[]).forEach(function(nk){ fin[nk]=Xa.fin[k] }) });
  var p={data:data, mapa:mapa.id, cap:ant.cap||capCfg(), turnos:T, herdadoDe:ant.id}; if(ant.gente) p.gente=ant.gente;
  /* quantidades já verificadas passam com a OF ou a parte */
  var fe={}; Object.keys(ant.feito||{}).forEach(function(k){ if(mapaK[k]) fe[mapaK[k]]=ant.feito[k] }); if(Object.keys(fe).length) p.feito=fe;
  return {plano:p, fin:fin, n:n, de:ant};
}
/* ---------- planeamento por cliente ---------- */
function primeiroNome(n){ var p=String(n||'').trim().split(/\s+/); return p.length>1? p[0]+' '+p[p.length-1].charAt(0)+'.' : p[0]||'' }
function vistaCli(){ if(S._ebVista) return S._ebVista==='cli'; try{ return localStorage.getItem('flow_eb_vista')==='cli' }catch(e){ return false } }
function cliDe(j){ return j.r.cliente||'(sem cliente)' }
function ordemEntrega(a,b){ var ha=(a.r.data||'')+(a.r.hora||'99'), hb=(b.r.data||'')+(b.r.hora||'99'); return ha<hb?-1:ha>hb?1:0 }
/* um cartão por cliente: arrasta-se inteiro (todas as OF por atribuir desse cliente) ou abre-se para ver e arrastar cada OF */
function clientesHtml(livres, multi){ var G={}; livres.forEach(function(j){ (G[cliDe(j)]=G[cliDe(j)]||[]).push(j) });
  return Object.keys(G).sort(function(a,b){ return G[a].slice().sort(ordemEntrega)[0].r.data<G[b].slice().sort(ordemEntrega)[0].r.data?-1:1 }).map(function(cli){ var L=G[cli].slice().sort(ordemEntrega);
    var q=L.reduce(function(s,j){ return s+(j.r.qtd||0) },0), t=L.reduce(function(s,j){ return s+(j.t1||0) },0), pal=L.reduce(function(s,j){ return s+(j.pal||0) },0);
    return '<div class="eb-job eb-cli" draggable="true" data-job="cli:'+encodeURIComponent(cli)+'" title="Arraste o cliente inteiro para uma equipa, ou abra para ver cada OF">'+
      '<b>'+esc(cli)+'</b> <span class="pill info">'+L.length+' OF</span>'+(multi?' <span class="pill mute">'+esc(fdate(L[0].r.data))+(L[L.length-1].r.data!==L[0].r.data?' a '+esc(fdate(L[L.length-1].r.data)):'')+'</span>':'')+
      '<div class="small muted">'+(pal?fmt(pal,0)+' pal · ':'')+fmt(q,0)+' uds · '+hm(t)+' (1 pessoa)</div>'+
      L.filter(obsDe).map(function(j){ return '<div class="eb-obs" title="'+esc(obsDe(j))+'"><b>OBS · '+esc(ofDe(j))+'</b> '+esc(obsDe(j))+'</div>' }).join('')+
      '<details><summary class="small">Ver as OF</summary><div class="eb-cli-ofs">'+L.map(function(j){ return '<div class="eb-cli-of" draggable="true" data-job="'+esc(j.k)+'" title="Arraste só esta OF"><b>'+esc(ofDe(j))+'</b> <span class="small">'+(j.r.qtd!=null?fmt(j.r.qtd,0)+' uds':'')+(j.pal!=null?' · '+fmt(j.pal,0)+' pal':'')+' · '+hm(j.t1)+'</span><div class="small muted">MM '+esc(j.r.mm)+' · '+esc((j.desc||'').slice(0,40))+'</div></div>' }).join('')+'</div></details></div>' }).join('') }

/* ---------- imprimir o plano ----------
   Uma folha A4 por turno de cada dia: equipas pela ordem do plano, cada OF numa linha com o essencial
   (ordem, hora prevista, OF, cliente, artigo, quantidade, paletes, embalamento) e uma caixa para marcar. Sem cores nem gráficos. */
function imprimirForm(E){
  var planos=A.list('emb_planos').filter(function(p){ return p.mapa===E.mapa.id && p.data && p.turnos && TURNOS.some(function(x){ return (p.turnos[x[0]]||[]).length }) }), datas=planos.map(function(p){ return p.data }).sort();
  if(!datas.length){ A.toast('Ainda não há equipas planeadas neste mapa.'); return }
  var op=datas.map(function(d){ return [d, fdate(d)] });
  A.openForm({title:'Imprimir plano de embalamento', intro:'Uma folha por turno, com as OF de cada equipa pela ordem do plano.',
    values:{de:E.data&&datas.indexOf(E.data)>=0? E.data : datas[0], ate:E.data&&datas.indexOf(E.data)>=0? E.data : datas[0], t1:true, t2:true, t3:true, specs:true, resp:S.names[S.uid]||''},
    fields:[{k:'de',l:'De',t:'select',req:1,o:op},{k:'ate',l:'Até',t:'select',req:1,o:op},{k:'t1',l:'Turno 1 (06–14h)',t:'check'},{k:'t2',l:'Turno 2 (14–22h)',t:'check'},{k:'t3',l:'Turno 3 (22–06h)',t:'check'},{k:'specs',l:'Mostrar as specs de embalamento',t:'check'},{k:'semNomes',l:'Imprimir mesmo assim se faltarem pessoas nalguma equipa',t:'check'},{k:'resp',l:'Responsável (valida as cargas deste plano)',req:1,full:1,help:'Sai em cada folha, com a data e hora da impressão e uma linha para assinatura. Fica registado no plano.'}],
    ok:'Imprimir', done:'Plano pronto a imprimir.',
    validate:function(v){ if(v.ate<v.de) return 'A data final é anterior à inicial.'; if(!v.t1&&!v.t2&&!v.t3) return 'Escolha pelo menos um turno.';
      var sem=[]; planos.filter(function(p){ return p.data>=v.de && p.data<=v.ate }).forEach(function(p){ TURNOS.forEach(function(t,ti){ if(!v[t[0]]) return; var cs=(p.turnos[t[0]]||[]); cs.forEach(function(c){ if((c.jobs||[]).length && !(c.cais? c.pessoa : (c.pessoas||[]).length)) sem.push(fdate(p.data)+' '+t[1]+' · '+(c.cais? 'Cais' : 'Equipa '+(cs.filter(function(x){ return !x.cais }).indexOf(c)+1))) }) }) });
      if(sem.length && !v.semNomes) return 'Faltam as pessoas em: '+sem.join('; ')+'. Defina-as no plano (botão "Quem?" de cada equipa) ou marque "Imprimir mesmo assim".' },
    submit:function(v){ var ts=TURNOS.filter(function(t){ return v[t[0]] }).map(function(t){ return t[0] }), sel=planos.filter(function(p){ return p.data>=v.de && p.data<=v.ate }), em=A.nowIso();
      imprimirPlano(E, sel, ts, v.specs, {nome:String(v.resp).trim(), em:em});
      /* quem validou as cargas fica no plano (registo de alterações) */
      sel.forEach(function(p){ A.put('emb_planos', p.id, Object.assign({}, A.clean(p), {validado:{por:String(v.resp).trim(), uid:S.uid||'', em:em, turnos:ts}})).catch(function(){}) });
      return Promise.resolve() }});
}
function dataLonga(d){ var s=new Date(d+"T12:00:00").toLocaleDateString("pt-PT",{weekday:"long",day:"numeric",month:"long",year:"numeric"}); return s.charAt(0).toUpperCase()+s.slice(1) }
/* folha A4 horizontal por turno: uma coluna por equipa (como o quadro do plano), cada OF num cartão com a cor da OF,
   pela ordem do plano, com hora prevista, quantidades, specs e caixa para marcar. Cores dos tokens do FLOW. */
function imprimirPlano(E, planos, ts, comSpecs, resp){
  resp=resp||{nome:'', em:A.nowIso()}; var logo=new URL('assets/logo.png', location.href).href, quando=new Date(resp.em).toLocaleString('pt-PT',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
  var L=E.mapa.linhas.map(function(r){ return r.data }).sort(), X=xDe(E.mapa), todos=jobs(E.mapa, L[0], L[L.length-1], X.split, X.qtdCli), byK={};
  corOFs(todos); todos.forEach(function(j){ byK[j.k]=j });
  var hora=function(ini, min){ var t=(ini*60+min)%1440; return ('0'+Math.floor(t/60)).slice(-2)+':'+('0'+Math.round(t%60)).slice(-2) };
  var INI={t1:6, t2:14, t3:22}, COR_T={t1:'var(--s1)', t2:'var(--s3)', t3:'var(--s5)'}, folhas=[];
  planos.sort(function(a,b){ return a.data<b.data?-1:1 }).forEach(function(p){ var cap=p.cap||capCfg();
    TURNOS.filter(function(t){ return ts.indexOf(t[0])>=0 }).forEach(function(t){ var cs=caisPrimeiro((p.turnos[t[0]]||[]).filter(function(c){ return (c.jobs||[]).length })); if(!cs.length) return;
      var gente=(p.gente&&p.gente[t[0]])||[], nOF=0, nLate=0;
      var cols=cs.map(function(c){ var segs=segsDe(c,byK), cc=capC(c,cap), tot=segs.length? segs[segs.length-1].fim : 0, pct=cc? tot/cc*100 : 0;
        var nome=c.cais? 'Cais' : 'Equipa '+(cs.filter(function(x){ return !x.cais }).indexOf(c)+1), sub=c.cais? (c.pessoa||'') : c.n+' pessoa'+(c.n>1?'s':''),
          quem=c.cais? (c.pessoa? [c.pessoa] : []) : (c.pessoas||[]), quemTxt=quem.length? quem.join(' + ') : 'Pessoas por definir';
        var barra=pct>100? 'var(--st-crit)' : pct>85? 'var(--st-warn)' : 'var(--st-good)';
        var cards=segs.map(function(x,i){ var j=x.j, sx=j.s||{}, sp=[]; nOF++;
          if(comSpecs && temSpec(sx)){ if(sx.macosBase||sx.camadas) sp.push((sx.macosBase||'?')+'×'+(sx.camadas||'?')+' maços'); if(sx.unMaco) sp.push(fmt(sx.unMaco,0)+'/maço'); if(sx.alturaPalete) sp.push(fmt(sx.alturaPalete,0)+' mm'); if(sx.palete) sp.push(sx.palete) }
          var tags=[]; if(comSpecs && sx.cantoneiras) tags.push('Cantoneiras'); if(comSpecs && sx.tampo) tags.push('Tampo madeira'); if(comSpecs && sx.retratil) tags.push('Retrátil');
          var late=x.fim>cc && !j.fin; if(late) nLate++;
          return '<div class="of'+(late?' late':'')+(j.fin?' fin':'')+'" style="--cor:'+j.cor+'">'+
            '<div class="l1"><span class="n">'+(i+1)+'</span><span class="h">'+hora(INI[t[0]],x.ini)+' – '+hora(INI[t[0]],x.fim)+'</span><span class="ok">'+(j.fin?'✓':'')+'</span></div>'+
            '<div class="quem'+(quem.length?'':' falta')+'">Responsáveis: '+esc(quem.length? quem.map(primeiroNome).join(' + ') : 'por definir')+'</div>'+
            '<div class="l2"><b>'+esc(j.r.of||'MM '+j.r.mm)+'</b>'+(j.base?'<i>parte</i>':'')+'<span>'+esc(j.r.cliente||'–')+'</span></div>'+
            '<div class="l3">'+esc((j.desc||'').slice(0,52))+' <small>· MM '+esc(j.r.mm)+'</small></div>'+
            '<div class="l4"><span><b>'+(j.r.qtd!=null?fmt(j.r.qtd,0):'–')+'</b> uds</span><span><b>'+(j.pal!=null?fmt(j.pal,0):'–')+'</b> pal</span><span><b>'+hm(x.t)+'</b></span></div>'+
            (sp.length||tags.length? '<div class="l5">'+esc(sp.join(' · '))+tags.map(function(g){ return ' <em>'+esc(g)+'</em>' }).join('')+'</div>' : (comSpecs&&!temSpec(sx)?'<div class="l5 sem">sem specs</div>':''))+
            (obsDe(j)?'<div class="obs"><b>OBS</b> '+esc(obsDe(j))+'</div>':'')+
            (late?'<div class="aviso">Passa do fim do turno</div>':'')+'</div>' }).join('');
        return '<div class="col'+(c.cais?' cais':'')+'"><div class="ch"><b>'+esc(nome)+'</b><span>'+esc(sub)+'</span></div><div class="pq'+(quem.length?'':' falta')+'">'+esc(quemTxt)+'</div>'+
          '<div class="carga"><i style="width:'+Math.min(100,pct).toFixed(0)+'%;background:'+barra+'"></i></div><div class="cl">'+hm(tot)+' de '+hm(cc)+' · '+fmt(pct,0)+'%</div>'+cards+'</div>' }).join('');
      folhas.push('<section class="folha" style="--ct:'+COR_T[t[0]]+'"><header><img class="logo" src="'+esc(logo)+'" alt="Hinojosa"><div class="tt"><b>'+esc(t[1])+'</b><span>'+esc(t[2])+'</span></div>'+
        '<div class="ti"><h1>Plano de embalamento</h1><p>'+esc(dataLonga(p.data))+(gente.length?' · <b>No turno:</b> '+esc(gente.join(', ')):'')+'</p></div>'+
        '<div class="tr"><b>'+nOF+'</b> OF'+(nLate?' · <span class="bad">'+nLate+' passam do turno</span>':'')+'</div></header>'+
        '<div class="cols" style="grid-template-columns:repeat('+Math.min(cs.length,5)+',minmax(0,1fr))">'+cols+'</div>'+
        '<footer><div class="val"><span>Validado por: <b>'+esc(resp.nome||'________________________')+'</b></span><span>Impresso em '+esc(quando)+'</span><span>Assinatura: ______________________________</span></div>'+
        '<div>Fazer pela ordem de cada coluna. Hora prevista a partir do início do turno. Marcar ✓ ao terminar. · Notas: ______________________________________</div></footer></section>') }) });
  if(!folhas.length){ A.toast('Não há OF nas equipas dos turnos escolhidos.'); return }
  /* as cores vêm dos tokens do FLOW (css/flow.css), copiados para a janela de impressão */
  var cs=getComputedStyle(document.documentElement), vars=['--s1','--s2','--s3','--s4','--s5','--s6','--s7','--s8','--fg','--muted','--line','--surface','--surface-2','--st-good','--st-warn','--st-crit','--bad','--bad-soft','--ok','--warn-soft','--info-soft']
    .map(function(v){ return v+':'+(cs.getPropertyValue(v).trim()||'#888') }).join(';');
  var css=':root{'+vars+'}@page{size:A4 landscape;margin:7mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}'+
    'body{font:9.5pt/1.25 Arial,Helvetica,sans-serif;color:var(--fg);margin:0;background:#fff}'+
    '.folha{width:283mm;max-width:100%;margin:0 auto 8mm;page-break-after:always}.folha:last-child{page-break-after:auto}'+
    'header{display:flex;align-items:stretch;gap:4mm;margin-bottom:3mm;border-bottom:1.2mm solid var(--ct)}'+
    '.tt{background:var(--ct);color:#fff;padding:2mm 4mm;border-radius:2mm 2mm 0 0;display:flex;flex-direction:column;justify-content:center;min-width:34mm}.tt b{font-size:16pt}.tt span{font-size:10pt}'+
    '.ti{flex:1;align-self:center}.ti h1{font-size:14pt;margin:0}.ti p{margin:1mm 0 0}.tr{align-self:center;font-size:10.5pt;text-align:right}.tr b{font-size:14pt}.bad{color:var(--st-crit);font-weight:bold}'+
    '.cols{display:grid;gap:3mm;align-items:start}.col{background:var(--surface-2);border-radius:2mm;padding:2mm}.col.cais{background:var(--info-soft)}'+
    '.ch{display:flex;justify-content:space-between;align-items:baseline;gap:2mm}.ch b{font-size:12pt}.ch span{color:var(--muted)}'+
    '.carga{height:2mm;background:var(--line);border-radius:1mm;overflow:hidden;margin:1.5mm 0 .5mm}.carga i{display:block;height:100%}.cl{font-size:8pt;color:var(--muted);margin-bottom:1.5mm}'+
    '.of{background:#fff;border:.3mm solid var(--line);border-left:2.6mm solid var(--cor);border-radius:1.5mm;padding:1.4mm 2mm;margin-bottom:1.6mm;break-inside:avoid}'+
    '.of.late{border-color:var(--st-crit);border-left-color:var(--cor);background:var(--bad-soft)}.of.fin{opacity:.55}'+
    '.l1{display:flex;align-items:center;gap:2mm}.l1 .n{background:var(--cor);color:#fff;font-weight:bold;border-radius:50%;width:6mm;height:6mm;display:inline-flex;align-items:center;justify-content:center;font-size:9pt}'+
    '.l1 .h{font-weight:bold;font-size:10.5pt}.l1 .ok{margin-left:auto;width:5mm;height:5mm;border:.4mm solid var(--fg);border-radius:1mm;text-align:center;line-height:4.4mm;font-weight:bold}'+
    '.l2{display:flex;align-items:baseline;gap:2mm;margin-top:.8mm}.l2 b{font-size:12.5pt}.l2 i{font-size:8pt;color:var(--muted)}.l2 span{margin-left:auto;font-weight:bold;text-align:right}'+
    '.l3{font-size:8.5pt}.l3 small{color:var(--muted)}.l4{display:flex;gap:3mm;margin-top:.6mm}.l4 b{font-size:10.5pt}'+
    '.l5{font-size:8pt;color:var(--muted);margin-top:.5mm}.l5 em{font-style:normal;font-weight:bold;color:var(--fg);background:var(--warn-soft);border-radius:1mm;padding:0 1mm}.l5.sem{color:var(--st-crit)}'+
    '.aviso{margin-top:.8mm;font-size:8pt;font-weight:bold;color:var(--st-crit)}'+
    '.obs{margin-top:.8mm;font-size:8pt;padding:.6mm 1.2mm;border-left:2px solid var(--st-warn);background:var(--warn-soft)}.obs b{font-size:7pt;margin-right:1mm}'+
    '.pq{font-weight:bold;font-size:10pt;margin-top:.5mm}.pq.falta,.quem.falta{color:var(--st-crit)}.quem{font-size:7.5pt;color:var(--muted);margin-top:.6mm}'+
    '.logo{height:11mm;align-self:center;margin-right:1mm}footer{margin-top:2mm;font-size:8pt;color:var(--muted)}footer .val{display:flex;justify-content:space-between;gap:6mm;font-size:10pt;color:var(--fg);border-top:.3mm solid var(--line);padding-top:2mm;margin-bottom:1.5mm}@media screen{body{background:var(--surface-2);padding:6mm}.folha{background:#fff;padding:6mm;box-shadow:0 1px 4px rgba(0,0,0,.15)}}';
  var w=window.open('','_blank'); if(!w){ A.toast('O browser bloqueou a janela de impressão: permita pop-ups para o FLOW.'); return }
  w.document.write('<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><title>Plano de embalamento</title><style>'+css+'</style></head><body>'+folhas.join('')+'<script>window.onload=function(){ window.print() }<\/script></body></html>'); w.document.close();
}
/* ---------- indicadores do embalamento ----------
   Medida comum: horas·pessoa teóricas de cada OF = quantidade ÷ uds/h por pessoa (tabela de velocidades / specs).
   Disponível = Σ pessoas × horas de cada equipa (sem o cais). Concretizado = horas teóricas das OF marcadas como feitas (✓).
   Produtividade do turno = concretizado ÷ disponível: 100% = produziu ao ritmo da tabela; acima = mais rápido; abaixo = mais lento ou parado. */
var TN_COR={t1:'var(--s1)', t2:'var(--s3)', t3:'var(--s5)'};
function dadosIndicadores(de, ate){
  var MP={}; mapas().forEach(function(m){ MP[m.id]=m }); var cache={}, R=[];
  A.list('emb_planos').filter(function(p){ return p.turnos && p.mapa && p.data>=de && p.data<=ate && MP[p.mapa] }).forEach(function(p){
    var c0=cache[p.mapa]; if(!c0){ var m=MP[p.mapa], ds=m.linhas.map(function(r){ return r.data }).sort(), X=xDe(m), byK={};
      jobs(m, ds[0], ds[ds.length-1], X.split, X.qtdCli).forEach(function(j){ byK[j.k]=j }); c0=cache[p.mapa]={byK:byK, fin:X.fin||{}} }
    var cap=p.cap||capCfg();
    TURNOS.forEach(function(t){ (p.turnos[t[0]]||[]).forEach(function(c, ci){ var dispH=c.cais? 0 : capC(c,cap)/60*c.n, plan=0, feito=0, nP=0, nF=0, uds=0, pal=0;
      (c.jobs||[]).forEach(function(k){ var j=c0.byK[k]; if(!j || !j.ps || !j.r.qtd) return; plan+=j.r.qtd/j.ps; nP++;
        var v=(p.feito||{})[k], q=v? v.q : (c0.fin[k]? j.r.qtd : 0); if(!q) return;
        feito+=q/j.ps; uds+=q; pal+=j.pal? j.pal*q/j.r.qtd : 0; if(q>=j.r.qtd) nF++ });
      R.push({dia:p.data, turno:t[0], equipa:c.cais? 'Cais'+(c.pessoa?' · '+c.pessoa:'') : 'Equipa '+((p.turnos[t[0]]||[]).filter(function(x){ return !x.cais }).indexOf(c)+1)+' · '+c.n+' p.', cais:!!c.cais, pessoas:c.n, disp:dispH, plan:plan, feito:feito, nP:nP, nF:nF, uds:uds, pal:pal}) }) }) });
  return R;
}
function somaInd(L){ var o={disp:0,plan:0,feito:0,nP:0,nF:0,uds:0,pal:0}; L.forEach(function(x){ Object.keys(o).forEach(function(k){ o[k]+=x[k] }) }); o.prod=o.disp? o.feito/o.disp : null; o.cump=o.nP? o.nF/o.nP : null; return o }
function pctTxt(v){ return v==null? '–' : fmt(v*100,0)+'%' }
function corProd(v){ return v==null? '' : v>=1? 'ok' : v>=0.85? 'warn' : 'bad' }
function indicadoresEmb(){
  var hoje=A.today(), d7=new Date(Date.parse(hoje)-6*864e5).toISOString().slice(0,10), de=fv('eiDe',d7)||d7, ate=fv('eiAte',hoje)||hoje;
  var R=dadosIndicadores(de, ate), tot=somaInd(R.filter(function(x){ return !x.cais }));
  var porT=TURNOS.map(function(t){ var o=somaInd(R.filter(function(x){ return x.turno===t[0] && !x.cais })); o.t=t; return o });
  var melhor=porT.filter(function(o){ return o.prod!=null && o.disp>0 }).sort(function(a,b){ return b.prod-a.prod })[0];
  var dias=Array.from(new Set(R.map(function(x){ return x.dia }))).sort();
  var filtros='<div class="filters"><label class="small">De <input type="date" data-f="eiDe" value="'+de+'"></label><label class="small">Até <input type="date" data-f="eiAte" value="'+ate+'"></label>'+
    '<span class="small muted">No Plano do dia, o ✓ de cada bloco regista a quantidade já feita (pode ser parcial, não fecha a OF); os indicadores contam essa quantidade.</span></div>';
  if(!R.length) return filtros+'<div class="panel empty">Ainda não há planos com equipas neste período.</div>';
  return filtros+
    A.kpis([{v:pctTxt(tot.prod),l:'Produtividade do período',s:fmt(tot.feito,1)+' h teóricas de '+fmt(tot.disp,1)+' h·pessoa',cls:corProd(tot.prod)},
      {v:melhor? esc(melhor.t[1]) : '–',l:'Turno mais produtivo',s:melhor? pctTxt(melhor.prod)+' · '+esc(melhor.t[2]) : '',cls:melhor?'ok':''},
      {v:tot.nF+' de '+tot.nP,l:'OF concretizadas / planeadas',s:'cumprimento '+pctTxt(tot.cump)},
      {v:fmt(tot.uds,0),l:'Unidades embaladas',s:fmt(tot.pal,0)+' paletes'}])+
    '<div class="grid2">'+
      '<div class="panel"><h2>Produtividade por turno</h2><p class="small muted" style="margin:2px 0 8px">Horas teóricas das OF feitas ÷ horas·pessoa disponíveis. 100% = ao ritmo da tabela de velocidades.</p>'+
        A.table(porT.map(function(o){ return {id:o.t[0], o:o} }),[{l:'Turno',v:function(x){ return '<b>'+esc(x.o.t[1])+'</b> <span class="small muted">'+esc(x.o.t[2])+'</span>'+(melhor&&melhor.t[0]===x.id?' <span class="pill ok">mais produtivo</span>':'') }},
          {l:'Disponível',n:1,v:function(x){ return fmt(x.o.disp,1)+' h' }},{l:'Planeado',n:1,v:function(x){ return fmt(x.o.plan,1)+' h' }},{l:'Concretizado',n:1,v:function(x){ return fmt(x.o.feito,1)+' h' }},
          {l:'Produtividade',n:1,v:function(x){ return '<b class="kp-'+corProd(x.o.prod)+'">'+pctTxt(x.o.prod)+'</b>' }},{l:'Cumprimento',n:1,v:function(x){ return pctTxt(x.o.cump)+' <span class="small muted">('+x.o.nF+'/'+x.o.nP+')</span>' }},
          {l:'Unidades',n:1,v:function(x){ return fmt(x.o.uds,0) }}])+'</div>'+
      '<div class="panel"><h2>Produtividade por dia</h2><p class="small muted" style="margin:2px 0 8px">% por turno</p>'+
        Charts.bars({cats:dias.map(function(d){ return d.slice(8,10)+'/'+d.slice(5,7) }), series:TURNOS.map(function(t){ return {name:t[1], color:TN_COR[t[0]], vals:dias.map(function(d){ var o=somaInd(R.filter(function(x){ return x.dia===d && x.turno===t[0] && !x.cais })); return o.prod==null? 0 : Math.round(o.prod*100) })} }), unit:'%', empty:'Sem OF concretizadas.'})+'</div>'+
    '</div>'+
    '<div class="panel"><h2>Por equipa</h2>'+
      A.table(R.slice().sort(function(a,b){ return a.dia<b.dia?-1 : a.dia>b.dia?1 : a.turno<b.turno?-1 : a.turno>b.turno?1 : 0 }).map(function(x,i){ return Object.assign({id:'e'+i}, x) }),[
        {l:'Dia',v:function(x){ return '<span class="mono small">'+esc(fdate(x.dia))+'</span>' }},{l:'Turno',v:function(x){ return esc((TURNOS.filter(function(t){ return t[0]===x.turno })[0]||[])[1]||'') }},
        {l:'Equipa',v:function(x){ return esc(x.equipa) }},{l:'Disponível',n:1,v:function(x){ return x.cais? '–' : fmt(x.disp,1)+' h' }},{l:'Planeado',n:1,v:function(x){ return fmt(x.plan,1)+' h' }},
        {l:'Concretizado',n:1,v:function(x){ return fmt(x.feito,1)+' h' }},{l:'Produtividade',n:1,v:function(x){ var v=x.disp? x.feito/x.disp : null; return x.cais? '–' : '<b class="kp-'+corProd(v)+'">'+pctTxt(v)+'</b>' }},
        {l:'OF',n:1,v:function(x){ return x.nF+'/'+x.nP }},{l:'Unidades',n:1,v:function(x){ return fmt(x.uds,0) }}],{max:300})+
      '<p class="small muted">O cais não entra na produtividade (dá entrada às paletes); as OF que faz contam nas unidades. Velocidades: Velocidades por cortante (ou o uptime da spec do MM).</p></div>';
}
/* verificação do supervisor: quantidade já feita desta OF neste dia (pode ser parcial). Não finaliza a OF.
   Os indicadores usam esta quantidade; "Finalizar OF" (clique no bloco) fica para quando está mesmo terminada. */
function verificarForm(E, j, gravar, tudo){
  var tot=j.r.qtd||0, ant=(E.plano.feito||{})[j.k]||{}, atual=ant.q||0, cr=null;
  TURNOS.forEach(function(x){ (E.turnos[x[0]]||[]).forEach(function(c){ if((c.jobs||[]).indexOf(j.k)>=0) cr=c }) });
  A.showModal('<h2>Verificar '+esc(ofDe(j))+'</h2><p class="muted" style="margin:0">'+esc([j.r.cliente,'MM '+j.r.mm].filter(Boolean).join(' · '))+'. Quanto já está feito? Os indicadores contam esta quantidade. Se for a quantidade toda, a OF fica concluída e sai da pilha.</p>'+
    /* parte de uma OF dividida: a quantidade do turno é uma estimativa, por isso também há 110%, 125% e 150% (sugestão Mónica Asensi, 22/12/2026) */
    (j.base? '<p class="small muted" style="margin:6px 0 0">Parte de uma OF dividida ('+fmt(tot,0)+' de '+fmt(j.tot||tot,0)+' uds): se fizeram mais do que o previsto para este turno, escolha acima de 100%.</p>' : '')+
    '<div class="tiles" style="margin-top:10px">'+(j.base? [0.25,0.5,0.75,1,1.1,1.25,1.5] : [0.25,0.5,0.75,1]).map(function(f){ var q=Math.round(tot*f); return '<button class="tile" type="button" data-vq="'+q+'" style="min-height:56px"><b style="font-size:18px">'+(f===1?'Tudo':Math.round(f*100)+'%')+'</b><span class="small">'+fmt(q,0)+'</span></button>' }).join('')+'</div>'+
    '<label class="small" style="display:flex;gap:8px;align-items:center;margin-top:10px">Quantidade feita <input id="vqQ" inputmode="numeric" value="'+(tudo? tot : (atual||''))+'" placeholder="0" style="width:120px;font-size:16px"> uds · prevista '+fmt(tot,0)+' (pode ser mais)</label>'+
    (atual?'<p class="small muted" style="margin:4px 0 0">Verificado antes: '+fmt(atual,0)+'.</p>':'')+
    /* tempo real que demorou (sugestão Mónica Asensi, 15/12/2026): a verificação faz-se muitas vezes só no fim do turno,
       por isso a hora a que se verifica não diz nada; o tempo escrito aqui é que entra na velocidade do cortante */
    '<div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:10px">'+
      '<label class="small" style="display:flex;gap:8px;align-items:center">Tempo total que demorou <b class="bad">*</b> <input id="vqT" placeholder="h:mm" value="'+(ant.h? esc(hmTxt(ant.h)) : '')+'" style="width:80px;font-size:16px"></label>'+
      '<label class="small" style="display:flex;gap:8px;align-items:center">Pessoas <input id="vqP" inputmode="numeric" value="'+(ant.n||(cr? cr.n : 1))+'" style="width:56px;font-size:16px"></label></div>'+
    '<p class="small muted" style="margin:4px 0 0">Obrigatório. Tempo desde o início desta OF até agora (ex.: 2:30), mesmo que verifique só no fim do turno. '+(j.cort? 'Entra na velocidade do cortante '+esc(j.cort)+'.' : 'Fica guardado com a verificação.')+'</p>'+
    '<div class="foot"><span class="err" id="vqE"></span>'+(atual?'<button class="btn ghost" id="vqZ">Tirar verificação</button>':'')+'<button class="btn" id="vqX">Cancelar</button><button class="btn primary" id="vqOk">Guardar verificação</button></div>',
  function(box){ var inp=$('vqQ'); inp.focus(); inp.select();
    box.querySelectorAll('[data-vq]').forEach(function(t){ t.onclick=function(){ inp.value=t.dataset.vq } });
    var fim=function(q, h, n){ var f=Object.assign({}, E.plano.feito||{});
      if(q>0){ f[j.k]={q:q, em:A.nowIso(), por:S.uid||'', porNome:S.names[S.uid]||''}; if(h){ f[j.k].h=h; f[j.k].n=n } } else delete f[j.k];
      /* tempo novo ou alterado: uma medição real do cortante (só se a OF tem cortante e quem verifica pode registar medições) */
      /* só a parte nova (quantidade e tempo a mais desde a última verificação com tempo): não se conta duas vezes a mesma produção */
      var dq=q-(ant.h? ant.q||0 : 0), dh=h-(ant.h||0);
      if(q>0 && h && j.cort && dq>0 && dh>0.001)
        A.add('emb_cortreg',{cortante:String(j.cort), of:j.r.of||'', data:E.data||A.today(), qtd:dq, pessoas:n, horas:dh, obs:'Verificação no plano', porNome:S.names[S.uid]||''}).catch(function(){});
      E.plano.feito=f; A.closeModal(); gravar(f) };
    $('vqX').onclick=A.closeModal; if($('vqZ')) $('vqZ').onclick=function(){ fim(0) };
    $('vqOk').onclick=function(){ var q=Math.round(A.num(inp.value)); if(!(q>=0)){ $('vqE').textContent='Quantidade inválida.'; return }
      /* a prevista é referência, não limite: regista-se o que foi mesmo feito, mesmo acima (Valério, 17/12/2026: 15 120 de 15 000) */
      var tt=$('vqT').value.trim(), h=tt? horasDe(tt) : null, n=Math.round(A.num($('vqP').value));
      if(q>atual && !tt){ $('vqE').textContent='Indique o tempo que demorou (ex.: 2:30).'; $('vqT').focus(); return }
      if(ant.h && h && h<ant.h-0.001){ $('vqE').textContent='O tempo é o total desde o início: não pode ser menor do que o já indicado ('+hmTxt(ant.h)+').'; return }
      if(tt && !(h>0 && h<72)){ $('vqE').textContent='Tempo inválido (ex.: 2:30).'; return } if(h && !(n>=1 && n<=30)){ $('vqE').textContent='Pessoas entre 1 e 30.'; return }
      fim(q, h, n) } });
}
function findCrewRef(T, ref){ var p=ref.split('|'); return (T[p[0]]||[]).filter(function(c){return c.id===p[1]})[0] }
/* balão flutuante (um só, no body) */
function showTip(el, html){ var t=document.getElementById('ebTip'); if(!t){ t=document.createElement('div'); t.id='ebTip'; t.className='eb-tip'; document.body.appendChild(t) }
  t.innerHTML=html; t.hidden=false; var b=el.getBoundingClientRect(), w=t.offsetWidth, h=t.offsetHeight, x=b.right+10, y=b.top+b.height/2-h/2;
  if(x+w>innerWidth-8) x=b.left-w-10; if(x<8) x=8; y=Math.max(8,Math.min(y,innerHeight-h-8)); t.style.left=x+'px'; t.style.top=y+'px' }
function hideTip(){ var t=document.getElementById('ebTip'); if(t) t.hidden=true }
/* só pessoas dos Dados mestre (sugestão do João, 09/12/2026). Quem não está: supervisores (ou acima) e quem tem a permissão
   "Dados mestre · acrescentar operadores" acrescentam logo; os outros enviam um pedido (chega às sugestões, separador Acessos e dados) */
function podeOps(){ return S.admin || A.can('operadores') || (S.nivel!=='diretor' && (A.NIVEL_R[S.nivel]||0)>=2) }
function noMestre(n){ var k=A.norm(n); return A.operadores().some(function(o){ return A.norm(o.nome)===k }) }
function pedirOperador(n, turno){ return S.db.collection('sugestoes').add({tipo:'dados', uid:S.uid||'', nome:S.names[S.uid]||'', email:S.email||'', texto:'Acrescentar «'+n+'» aos Dados mestre › Operadores (Embalamento · '+turno+'). Pedido feito no plano de cargas.', em:A.nowIso(), lida:false, ecra:'cargas'}) }
/* quem está disponível hoje num turno: escolhe-se das pessoas dos Dados mestre (não se altera o turno nem o setor delas) */
function genteForm(E, tid, save){
  var x=TURNOS.filter(function(t){return t[0]===tid})[0], atual=genteDe(E.plano,x), mestre=genteMestre(x), outros={};
  TURNOS.forEach(function(t){ if(t[0]!==tid) genteDe(E.plano,t).forEach(function(n){ outros[n]=t[1] }) });
  /* nomes do mestre; quem já estava marcado e não está no mestre continua visível, assinalado */
  var nomes=Array.from(new Set(mestre.concat(pessoasEmb().map(function(o){return o.nome}), atual))).filter(function(n){ return n && (noMestre(n) || atual.indexOf(n)>=0) });
  nomes.sort(function(a,b){ var ma=mestre.indexOf(a)<0, mb=mestre.indexOf(b)<0; return ma!==mb? (ma?1:-1) : a.localeCompare(b,'pt') });
  var pode=podeOps();
  A.showModal('<h2>'+esc(x[1])+' · quem está hoje</h2><p class="muted" style="margin:0">Marque as pessoas disponíveis neste turno em '+esc(fdate(E.data))+'. Só muda este dia. Aparecem as pessoas dos Dados mestre: primeiro as deste turno.</p>'+
    '<div class="eb-gform">'+nomes.map(function(n){ return '<label><input type="checkbox" value="'+esc(n)+'"'+(atual.indexOf(n)>=0?' checked':'')+'> '+esc(n)+
      (noMestre(n)?'':' <span class="pill warn">não está nos Dados mestre</span>')+
      (mestre.indexOf(n)>=0||!noMestre(n)?'':' <span class="small muted">'+(outros[n]?'· '+esc(outros[n]):'· outro turno')+'</span>')+(outros[n]&&atual.indexOf(n)<0&&mestre.indexOf(n)>=0?' <span class="small muted">· hoje no '+esc(outros[n])+'</span>':'')+'</label>' }).join('')+'</div>'+
    '<div class="eb-gadd"><input id="gnNovo" list="gnDl" placeholder="Procurar pessoa nos Dados mestre" autocomplete="off"><button type="button" class="btn sm" id="gnAdd">+ Juntar</button>'+
      '<datalist id="gnDl">'+A.operadores().map(function(o){ return '<option value="'+esc(o.nome)+'">' }).join('')+'</datalist></div><div id="gnMsg"></div>'+
    '<p class="small muted" style="margin:0">Para tirar alguém só hoje, desmarque. Se a pessoa já não trabalha no setor, marque-a como “já não disponível” em <a href="#dados">Dados mestre › Operadores</a>.</p>'+
    '<div class="foot"><button class="btn ghost" id="gnR">Repor Dados mestre</button><button class="btn" id="gnX">Cancelar</button><button class="btn primary" id="gnOk">Guardar</button></div>',
    function(box){
      var marca=function(n){ var ex=[].slice.call(box.querySelectorAll('.eb-gform input')).filter(function(i){ return A.norm(i.value)===A.norm(n) })[0];
        if(ex) ex.checked=true; else { var l=document.createElement('label'); l.innerHTML='<input type="checkbox" checked value="'+esc(n)+'"> '+esc(n)+' <span class="small muted">· juntado agora</span>'; box.querySelector('.eb-gform').appendChild(l) } };
      var add=function(){ var n=$('gnNovo').value.trim().replace(/\s+/g,' '), msg=$('gnMsg'); msg.innerHTML=''; if(!n) return; n=A.canon? A.canon('operador',n) : n;
        if(noMestre(n)){ marca(n); $('gnNovo').value=''; $('gnNovo').focus(); return }
        /* não está nos Dados mestre */
        msg.innerHTML='<div class="banner"><b>'+esc(n)+'</b> não está nos Dados mestre. '+(pode? 'Acrescente-o (fica no Embalamento · '+esc(x[2])+') para o poder escolher. <button type="button" class="btn sm" id="gnMestre">Acrescentar aos Dados mestre</button>'
          : 'Só os supervisores e quem gere os Dados mestre o podem acrescentar. <button type="button" class="btn sm" id="gnPedir">Pedir para acrescentar</button>')+'</div>';
        if($('gnMestre')) $('gnMestre').onclick=async function(){ this.disabled=true; try{ await A.add('operadores',{nome:n, setor:'Embalamento', turno:x[2], estado:'ativo', ativo:true}); marca(n); msg.innerHTML='<p class="small" style="color:var(--ok);margin:0">'+esc(n)+' acrescentado aos Dados mestre.</p>'; $('gnNovo').value='' }catch(e){ this.disabled=false; A.toast('Não foi possível acrescentar '+n+'.') } };
        if($('gnPedir')) $('gnPedir').onclick=async function(){ this.disabled=true; try{ await pedirOperador(n, x[2]); msg.innerHTML='<p class="small" style="margin:0">Pedido enviado. Quando '+esc(n)+' estiver nos Dados mestre, aparece nesta lista.</p>'; $('gnNovo').value='' }catch(e){ this.disabled=false; A.toast('Não foi possível enviar o pedido.') } } };
      $('gnAdd').onclick=add; $('gnNovo').onkeydown=function(e){ if(e.key==='Enter'){ e.preventDefault(); add() } };
      var fim=function(lista){ var g=Object.assign({},E.plano.gente||{}); if(lista) g[tid]=lista; else delete g[tid]; E.plano.gente=g; A.closeModal(); save(turnosDe(E.plano)) };
      $('gnX').onclick=A.closeModal; $('gnR').onclick=function(){ fim(null) };
      $('gnOk').onclick=function(){ fim(Array.from(box.querySelectorAll('.eb-gform input:checked')).map(function(i){return i.value})) };
    });
}
/* mostra já a alteração enquanto a gravação segue */
function localRender(p){ hideTip(); var arr=A.list('emb_planos'), i=arr.findIndex(function(x){return x.id===S._eb.pid}); var o=Object.assign({id:S._eb.pid},p); if(i>=0) arr[i]=o; else arr.push(o); A.render() }


/* ---------- vista: biblioteca de specs e PDFs ---------- */
function pdfForm(p){
  if(!S.db){ A.toast('Sem ligação à base de dados.'); return }
  var edit=!!p;
  A.openForm({title:edit?'PDF de paletização':'Novo PDF de paletização', values:p||{}, intro:'Especificação detalhada em PDF. Por agora um link (OneDrive, SharePoint…); mais tarde liga-se à biblioteca do SharePoint.',
    fields:[{k:'titulo',l:'Título',req:1,full:1},{k:'url',l:'Link do PDF',t:'url',req:1,full:1},{k:'mm',l:'MM',help:'Um ou vários, separados por vírgula'},{k:'cliente',l:'Cliente'},{k:'obs',l:'Observações',t:'textarea',rows:2}],
    del: edit&&S.admin? function(){ return A.del('emb_pdfs',p.id) } : null,
    submit:function(x){ return edit? A.put('emb_pdfs',p.id,x) : A.add('emb_pdfs',x) }});
}
A.register('specs',{
  html:function(){
    var t=A.tab('spec','lib'), body='', acts='';
    if(t==='lib'){
      var SP=specs(), q=fv('spq','').toLowerCase().trim(), all=Object.keys(SP).map(function(k){var s=SP[k]; s.id=k; return s}), com=all.filter(temSpec);
      var rows=q? all.filter(function(s){ return [s.mm,s.descricao,s.cliente,s.cortante,s.dt].join(' ').toLowerCase().indexOf(q)>=0 }).sort(A.by('mm')) : com.filter(function(s){return s.alteradoEm}).sort(A.by('alteradoEm',-1));
      acts=(S.admin?'<button class="btn" id="spImp">Importar specs</button>':'')+'<button class="btn primary" id="spNew">+ MM</button>';
      var novo=q && /^\d{6,}$/.test(q) && !SP[q];
      body=A.kpis([{v:fmt(all.length,0),l:'MM na base',s:'SAP (Z09) + importações + app'},{v:fmt(com.length,0),l:'Com specs de paletização'},{v:fmt(all.filter(function(s){return s.udsH}).length,0),l:'Com uptime esperado'},{v:fmt(all.filter(function(s){return s.alteradoEm}).length,0),l:'Criados/alterados na app'}])+
        '<div class="filters"><input type="search" id="spq" data-f="spq" placeholder="Procurar MM, DT, descrição, cliente, cortante…" value="'+esc(fv('spq',''))+'" style="font-size:16px;padding:10px 12px;min-width:min(100%,420px)"></div>'+
        (novo?'<div class="banner">O MM <b class="mono">'+esc(q)+'</b> não existe na base. <a href="#" data-addspec="'+esc(q)+'">Criar a spec agora</a></div>':'')+
        (q?'':'<p class="small muted" style="margin:-4px 0 10px">Escreva para procurar nos '+fmt(all.length,0)+' MM. Em baixo: os últimos criados ou alterados na app.</p>')+
        A.table(rows,[{l:'MM',v:function(s){return '<b class="mono">'+esc(s.mm)+'</b>'}},{l:'DT',v:function(s){return s.dt? '<span class="mono small">'+esc(s.dt)+'</span>'+(s.specDT?'<div class="small muted">specs do MM '+esc(s.specDT)+'</div>':'') : '–'}},{l:'Descrição',v:function(s){return esc(s.descricao||'–')+'<div class="small muted">'+esc(s.cliente||'')+'</div>'}},
          {l:'Base × altura',n:1,v:function(s){return s.macosBase||s.camadas? (s.macosBase||'?')+' × '+(s.camadas||'?') : '–'}},{l:'Altura',n:1,v:function(s){return s.alturaPalete?fmt(s.alturaPalete,0)+' mm':'–'}},
          {l:'Cantoneiras',v:function(s){return s.cantoneiras?'<span class="pill info">Sim</span>':s.cantoneiras===false?'Não':'–'}},{l:'Proteção',v:function(s){return esc(s.protecao||'–')}},
          {l:'Uptime',n:1,v:function(s){return s.udsH?fmt(s.udsH,0)+' uds/h':'–'}},{l:'',v:function(s){return temSpec(s)?(pdfsDe(s.mm).length?'<span class="pill info">PDF</span>':''):'<span class="pill bad">sem specs</span>'}}],
          {click:1,max:200,empty:q?'Nenhum MM encontrado.':'Ainda não foram criadas specs na app.'});
    } else {
      var pq=fv('pdq','').toLowerCase().trim(), L=A.list('emb_pdfs').concat(A.list('emb_fichas').map(function(f){ return {id:'f:'+f.id, ficha:f.id, titulo:'Ficha de paletização'+(f.critico?' (crítico)':''), mm:f.mm, cliente:f.cliente, obs:'Criada no FLOW'+(f.por?' por '+f.por:'')} })).filter(function(p){ return !pq||[p.titulo,p.mm,p.cliente,p.obs].join(' ').toLowerCase().indexOf(pq)>=0 }).sort(A.by('titulo'));
      acts=(S.admin||A.can('embalamento'))? '<button class="btn primary" id="pdNew">+ PDF</button>' : '';
      body='<div class="filters"><input type="search" id="pdq" data-f="pdq" placeholder="Procurar título, MM, cliente…" value="'+esc(fv('pdq',''))+'" style="font-size:16px;padding:10px 12px"></div>'+
        '<p class="small muted" style="margin:-4px 0 10px">Especificações de paletização detalhadas. Para já são links; a ligação direta à biblioteca do SharePoint vem depois.</p>'+
        A.table(L,[{l:'Título',v:function(p){return '<b>'+esc(p.titulo)+'</b>'+(p.obs?'<div class="small muted">'+esc(p.obs)+'</div>':'')}},{l:'MM',v:function(p){return '<span class="mono small">'+esc(p.mm||'–')+'</span>'}},{l:'Cliente',v:function(p){return esc(p.cliente||'–')}},
          {l:'',v:function(p){return p.ficha? '<a href="#" data-verficha="'+esc(p.mm)+'">abrir ↗</a>' : '<a href="'+esc(p.url)+'" target="_blank" rel="noopener" data-open="1">abrir ↗</a>'}}],{click:1,empty:'Ainda sem PDFs. Acrescente o primeiro com “+ PDF”.'});
    }
    return A.head({c:C,mod:MOD,title:'Specs de embalamento',p:'Biblioteca de specs de paletização e embalamento por MM (base SAP Z09) e PDFs com as especificações detalhadas. Se um MM não existir, crie-o aqui.',acts:acts})+
      A.tabs('spec',[['lib','Biblioteca de specs'],['pdf','PDFs de paletização']],t)+body;
  },
  bind:function(r){
    var t=A.tab('spec','lib');
    if($('spNew')) $('spNew').onclick=function(){ var q=fv('spq','').trim(); specForm(/^\d{6,}$/.test(q)?{mm:q}:{},{novo:1}) };
    if($('pdNew')) $('pdNew').onclick=function(){ pdfForm() };
    if($('spImp')) $('spImp').onclick=function(){ A.importDialog({title:'Importar specs de paletização',intro:'Uma linha por MM. Substitui a lista importada anteriormente; as alterações feitas à mão nesta app mantêm-se. Para sim/não use “Sim”, “S” ou “X”.',cols:MMCOLS,
      onRows:async function(rows){ var seen={}; rows=rows.filter(function(x){ x.mm=String(x.mm).replace(/\.0$/,''); if(seen[x.mm]) return false; seen[x.mm]=1; return true }); await A.writeChunks('emb_mm',rows); return rows.length+' MM importados.' }}) };
    r.querySelectorAll('[data-open]').forEach(function(a){ a.addEventListener('click',function(e){ e.stopPropagation() }) });
    A.bindRows(r,function(id){ if(t==='lib'){ var s=specs()[id]; if(temSpec(s)) specCard(s); else specForm(Object.assign({mm:id},s||{}),{novo:1,title:'MM '+id+' sem specs'}) } else if(String(id).indexOf('f:')===0){ var f=A.get('emb_fichas',String(id).slice(2)); if(f) verFicha(f.mm) } else { var p=A.get('emb_pdfs',id); if(p) pdfForm(p) } });
    bindSpecLinks(r); bindFilters(r);
  }
});
window.Embalamento={mapas:mapas, specs:specs, mpDe:mpDe,cortantes:cortantes,jobs:jobs,distribuir:distribuir,temSpec:temSpec,herdarPlano:herdarPlano};
})();
