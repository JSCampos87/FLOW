/* Indicadores de produção (setor Indicadores):
   #kpi-horas  registo de horas por turno (supervisor)
   #kpi-sap    importar o Excel do SAP, ver o resumo e corrigir as incongruências
   #kpi        painel interativo (filtros, agrupamentos, detalhe) e PDF habitual de produção
   O cálculo está em js/kpi-core.js (igual para o Excel e para a futura extração do Fiori). Regras: docs/INDICADORES.md.

   Dados no Firebase:
   kpi_horas/<data>_<turno>   {data, turno, maqs:{<máq>:{disp, ops:[{nome, horas}]}}}   (vivo)
   kpi_corr/<id>              correção do supervisor: {k, campo, valor, original, wk, maq, dia, turno, op, of, por, porNome, em, estado} (vivo)
   kpi_idx/<ano>-W<ss>        índice da semana: {ano, sem, v, nEv, nFac, pend, regras, afeta, ini, fim} (vivo)
   kpi_imp/<id>               registo das importações (vivo)
   kpi_sem/<ano>-W<ss>        eventos do SAP da semana, comprimidos (gzip+base64), lidos só quando preciso
   kpi_fac/<ano>-W<ss>        tabela-mãe da semana (factos já com as correções), comprimida, lida pelo painel e pelo PDF */
(function(){
var A=App, S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, K=window.KPICore, C='var(--c-ind)';
if(!K) return;
var TN={M:'Manhã · 06–14', T:'Tarde · 14–22', N:'Noite · 22–06'};
/* logótipo do PDF dos indicadores: o Hinojosa Graphicsleader; enquanto o ficheiro não existir, usa o logo.png */
var LOGO_PDF=['assets/logo-graphicsleader.png','assets/logo.png'];
function pad(n){ return ('0'+n).slice(-2) }
function WK(a,s){ return a+'-W'+pad(s) }
function wkDe(ymd){ var p=K.periodo(K.segDe(ymd,0)); return WK(p.anoSem, p.sem) }
function podeEditar(){ return A.can('producao') || (S.nivel!=='diretor' && (A.NIVEL_R[S.nivel]||0)>=2) }
function opc(wk){ var c=A.cfg('kpi'); return {tolFimMin:c.tolFimMin!=null? +c.tolFimMin : 30, maxSegH:+c.maxSegH||8, regras:c.regras||{}, wk:wk} }
function objMap(ano){ var c=A.cfg('kpi'), o={}; K.MAQ.forEach(function(m){ o[m.id]=m.obj }); var x=(c.obj||{})[ano]||{}; Object.keys(x).forEach(function(k){ if(+x[k]>0) o[k]=+x[k] }); return o }
/* operador: o n.º do SAP liga-o à ficha dos dados mestre (nome abreviado); sem ficha, o nome canónico */
function nomeOp(v, num){ return A.opNome? A.opNome(v, num) : v||'' }
function nomeCli(v){ return v? (A.canon? A.canon('cliente', v) : v) : '' }

/* ---------- compressão e cache local (IndexedDB) ---------- */
async function gzB64(str){ var buf=await new Response(new Blob([str]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(), u=new Uint8Array(buf), s='', i;
  for(i=0;i<u.length;i+=0x8000) s+=String.fromCharCode.apply(null, u.subarray(i,i+0x8000)); return btoa(s) }
async function unB64(b64){ var bin=atob(b64), u=new Uint8Array(bin.length); for(var i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i);
  return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text() }
var IDB=null;
function idb(){ if(IDB) return IDB; IDB=new Promise(function(res){ try{ var r=indexedDB.open('flow_kpi',1); r.onupgradeneeded=function(){ r.result.createObjectStore('c') }; r.onsuccess=function(){ res(r.result) }; r.onerror=function(){ res(null) } }catch(e){ res(null) } }); return IDB }
async function cGet(k){ var d=await idb(); if(!d) return null; return new Promise(function(res){ try{ var q=d.transaction('c').objectStore('c').get(k); q.onsuccess=function(){ res(q.result||null) }; q.onerror=function(){ res(null) } }catch(e){ res(null) } }) }
async function cSet(k,v){ var d=await idb(); if(!d) return; try{ d.transaction('c','readwrite').objectStore('c').put(v,k) }catch(e){} }

/* documentos grandes: até ~900 KB por documento, o resto em partes <id>_p1, _p2… */
var PARTE=900000;
async function gravarGrande(col, id, meta, b64){ var n=Math.max(1, Math.ceil(b64.length/PARTE));
  for(var i=1;i<n;i++) await A.put(col, id+'_p'+i, {parte:i, gz:b64.slice(i*PARTE,(i+1)*PARTE)});
  await A.put(col, id, Object.assign({}, meta, {partes:n, gz:b64.slice(0,PARTE)})) }
async function lerGrande(col, id){ var d=await S.db.doc(col+'/'+id).get(); if(!d) return null; var b=d.gz||'';
  for(var i=1;i<(d.partes||1);i++){ var p=await S.db.doc(col+'/'+id+'_p'+i).get(); b+=p? p.gz : '' } d.gz=b; return d }

/* ---------- semanas: eventos e factos ---------- */
var MEM={ev:{}, fac:{}, val:{}};
function idx(){ return A.list('kpi_idx').slice().sort(function(a,b){ return a.id<b.id?-1:1 }) }
function idxDe(wk){ return A.get('kpi_idx', wk) }
async function eventosSemana(wk){ var ix=idxDe(wk); if(!ix) return [];
  var ve=ix.vEv||ix.v; if(MEM.ev[wk] && MEM.ev[wk].v===ve) return MEM.ev[wk].e;
  var c=await cGet('ev|'+wk), txt;
  if(c && c.v===ve) txt=c.t; else { var d=await lerGrande('kpi_sem', wk); if(!d) return []; txt=await unB64(d.gz); cSet('ev|'+wk, {v:d.v||ve, t:txt}) }
  var e=K.descompactar(txt); MEM.ev[wk]={v:ve, e:e}; return e }
var FK=['maq','dia','turno','diaCal','ano','mes','sem','anoSem','op','opNum','of','mat','matNome','cli','cort','cart'].concat(K.MED);
function facComp(F){ return JSON.stringify(F.map(function(f){ return FK.map(function(k){ return f[k]==null? '' : f[k] }) })) }
function facDesc(t){ return JSON.parse(t).map(function(a){ var f={}; FK.forEach(function(k,i){ f[k]=a[i] }); return f }) }
async function factosSemana(wk){ var ix=idxDe(wk); if(!ix) return [];
  if(MEM.fac[wk] && MEM.fac[wk].v===ix.v) return MEM.fac[wk].f;
  var c=await cGet('fac|'+wk), txt;
  if(c && c.v===ix.v) txt=c.t; else { var d=await lerGrande('kpi_fac', wk); if(!d) return []; txt=await unB64(d.gz); cSet('fac|'+wk, {v:ix.v, t:txt}) }
  var f=facDesc(txt); MEM.fac[wk]={v:ix.v, f:f}; return f }
function wkSeg(wk){ var a=+wk.slice(0,4), s=+wk.slice(6); var l=idx().filter(function(x){ return x.ano>a || (x.ano===a && x.sem>s) }); return l.length? l[0].id : null }
function wkAnt(wk){ var l=idx().filter(function(x){ return x.id<wk }); return l.length? l[l.length-1].id : null }
/* primeiro evento de tempo de cada máquina na semana seguinte: fecha o último segmento desta semana */
function fronteira(prox){ var vis={}, out=[]; (prox||[]).forEach(function(e){ if(vis[e.maq] || !K.EV_TEMPO[e.ev]) return; vis[e.maq]=1; out.push(Object.assign({}, e, {fronteira:true, k:'fr|'+e.k})) }); return out }
/* ---------- horário padrão (João, 14/12/2026) ----------
   Cada máquina tem os turnos em que trabalha por omissão (8 h cada). No registo só se mexe no que foge ao padrão.
   kpi_horas/_padrao {turnos:{<máq>:['0M','0T',…]}, desde}: dia da semana 0 = segunda … 6 = domingo; M 06–14, T 14–22, N 22–06 (do dia em que começa).
   Turno sem registo dessa máquina = 8 h se estiver no padrão (de "desde" até hoje). Registado (mesmo 0) manda o registo. */
var PAD_BASE=['0M','0T','0N','1M','1T','1N','2M','2T','2N','3M','3T','3N','4M','4T','4N'];   /* 120 h: segunda 06h a sexta à noite (sexta 22h–06h); domingo à noite não (João, 14/12/2026) */
var PAD_DEF={R908:PAD_BASE.concat(['5M','5T','5N','6M','6N']), XL105:PAD_BASE.concat(['5M','5T','5N','6M','6N']),   /* 160 h: tudo menos domingo à tarde */
  B145:PAD_BASE.concat(['5M','5T','5N','6N']),   /* 152 h: + sábado manhã, tarde e noite e domingo à noite */
  B106:PAD_BASE, B104:PAD_BASE, B142:['0M','0T','1M','1T','2M','2T','3M','3T','4M','4T'], B142E:['0M','1M','2M','3M','4M'],
  BMASTER:PAD_BASE, BVISION:PAD_BASE, CORCT:PAD_BASE, IOBOX:PAD_BASE, CD2:[]};
var HT=8, DSEM=['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
function padDoc(){ return A.get('kpi_horas','_padrao')||{} }
function padrao(m){ var t=(padDoc().turnos||{})[m]; return Array.isArray(t)? t : (PAD_DEF[m]||[]) }
function dowDe(d){ return (new Date(d+'T12:00:00').getDay()+6)%7 }
function somaDias(d, n){ var x=new Date(d+'T12:00:00'); x.setDate(x.getDate()+n); return x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate()) }
function segundaDe(d){ return somaDias(d, -dowDe(d)) }
/* o padrão conta a partir do dia a seguir ao último turno importado do Excel (ou da data escolhida em "Horário padrão") */
function padDesde(){ var p=padDoc(); if(p.desde) return p.desde; var u=''; A.list('kpi_horas').forEach(function(h){ if(h.fonte==='excel' && h.data>u) u=h.data }); return u? somaDias(u,1) : segundaDe(hoje()) }
/* feriados (João, 14/12/2026): por omissão os nacionais de Portugal (2026, 2027 e o ano seguinte ao atual; Páscoa calculada).
   Num feriado a máquina não trabalha nos três turnos do dia (a noite N pertence ao dia em que começa, como a de sexta). Lista editável em "Horário padrão" (_padrao.feriados). */
function pascoa(a){ var b=a%19, c=Math.floor(a/100), d=a%100, e=Math.floor(c/4), f=c%4, g=Math.floor((c+8)/25), h=Math.floor((c-g+1)/3), i=(19*b+c-e-h+15)%30,
  k=Math.floor(d/4), l=d%4, m=(32+2*f+2*k-i-l)%7, n=Math.floor((b+11*i+22*m)/451), mes=Math.floor((i+m-7*n+114)/31), dia=(i+m-7*n+114)%31+1; return a+'-'+pad(mes)+'-'+pad(dia) }
function feriadosPT(a){ var P=pascoa(a);
  return [[a+'-01-01','Ano Novo'],[somaDias(P,-2),'Sexta-feira Santa'],[P,'Páscoa'],[a+'-04-25','Dia da Liberdade'],[a+'-05-01','Dia do Trabalhador'],[somaDias(P,60),'Corpo de Deus'],
    [a+'-06-10','Dia de Portugal'],[a+'-08-15','Assunção de Nossa Senhora'],[a+'-10-05','Implantação da República'],[a+'-11-01','Todos os Santos'],[a+'-12-01','Restauração da Independência'],
    [a+'-12-08','Imaculada Conceição'],[a+'-12-25','Natal']].map(function(x){ return {d:x[0], n:x[1]} }) }
function feriadosDef(){ var anos={2026:1, 2027:1}; anos[+hoje().slice(0,4)]=1; anos[+hoje().slice(0,4)+1]=1; var L=[]; Object.keys(anos).forEach(function(a){ L=L.concat(feriadosPT(+a)) }); return L }
function feriados(){ var f=padDoc().feriados; return (Array.isArray(f)? f : feriadosDef()).slice().sort(function(a,b){ return a.d<b.d?-1:1 }) }
var _FM=null;
function ferMap(){ var k=(padDoc().alteradoEm||'')+'|'+hoje(); if(_FM && _FM.k===k) return _FM.m; var m={}; feriados().forEach(function(f){ m[f.d]=f.n||'Feriado' }); _FM={k:k, m:m}; return m }
function feriadoOff(d, t){ return !!ferMap()[d] }
function hPad(m, d, t){ return !feriadoOff(d, t) && padrao(m).indexOf(dowDe(d)+t)>=0? HT : 0 }
function regDe(m, d, t){ var h=A.get('kpi_horas', d+'_'+t); return h && h.maqs && h.maqs[m] || null }
var _HL=null;
function horasLista(){ var L=A.list('kpi_horas'), p=padDoc(), k=L.length+'|'+(p.alteradoEm||'')+'|'+L.reduce(function(m,h){ return (h.alteradoEm||'')>m? h.alteradoEm : m },'')+'|'+hoje();
  if(_HL && _HL.k===k) return _HL.v;
  var out=[], tem={}; L.forEach(function(h){ if(!h.data) return; Object.keys(h.maqs||{}).forEach(function(m){ var x=h.maqs[m]||{}; tem[m+'|'+h.data+'|'+h.turno]=1; out.push({maq:m, data:h.data, turno:h.turno, disp:+x.disp||0, ops:x.ops||[]}) }) });
  for(var d=padDesde(), fim=hoje(), n=0; d<=fim && n<800; d=somaDias(d,1), n++) K.MAQ.forEach(function(mq){ ['M','T','N'].forEach(function(t){
    if(!tem[mq.id+'|'+d+'|'+t] && hPad(mq.id, d, t)) out.push({maq:mq.id, data:d, turno:t, disp:HT, ops:[], padrao:true}) }) });
  _HL={k:k, v:out}; return out }
function corrSemana(wk){ return A.list('kpi_corr').filter(function(c){ return c.estado!=='anulada' && (c.wk===wk || K.semanaDaChave(c.k)===wk) }) }
function ordenar(e){ return e.sort(function(a,b){ return a.maq<b.maq?-1 : a.maq>b.maq?1 : a.s-b.s }) }
/* recalcula a semana (factos + validação) e grava; evs = eventos da semana (sem fronteira) */
async function recalcular(wk, evs, prox){
  if(!evs) evs=await eventosSemana(wk);
  /* semana sem registos do SAP (ex.: só correções de eventos de outra semana): não se cria índice vazio */
  if(!evs.length && !(idxDe(wk)||{}).vEv) return {F:[], V:[]};
  if(prox===undefined){ var sw=wkSeg(wk); prox=sw? await eventosSemana(sw) : [] }
  var tudo=ordenar(evs.concat(fronteira(prox))), corr=corrSemana(wk), F=K.factos(tudo, corr), V=K.validar(tudo, corr, horasLista(), opc(wk)), pend=V.filter(function(o){ return o.estado==='pendente' && o.nivel!=='aviso' }), nAv=V.filter(function(o){ return o.estado==='pendente' && o.nivel==='aviso' }).length;
  var reg={}, af={}; pend.forEach(function(o){ reg[o.regra]=(reg[o.regra]||0)+1; (o.afeta||[]).forEach(function(a){ af[a]=1 }) });
  var v=new Date().toISOString(), txt=facComp(F), ix=idxDe(wk)||{};
  /* HIST: marcadas nesta sessão (o índice da base pode ainda não ter chegado) */
  if(ix.hist || HIST[wk]){ ix=Object.assign({}, ix, {hist:true}); reg={}; af={}; pend=[] }
  await gravarGrande('kpi_fac', wk, {ano:+wk.slice(0,4), sem:+wk.slice(6), v:v}, await gzB64(txt));
  await A.put('kpi_idx', wk, Object.assign({}, A.clean(ix), {ano:+wk.slice(0,4), sem:+wk.slice(6), v:v, vEv:ix.vEv||v, nEv:evs.length, nFac:F.length, pend:pend.length, avisos:nAv, regras:reg, afeta:Object.keys(af),
    ini:evs.length? K.ymd(evs.reduce(function(m,e){ return Math.min(m,e.s) }, Infinity)) : '', fim:evs.length? K.ymd(evs.reduce(function(m,e){ return Math.max(m,e.s) }, 0)) : ''}));
  MEM.fac[wk]={v:v, f:F}; cSet('fac|'+wk, {v:v, t:txt}); MEM.val[wk]=V;
  return {F:F, V:V};
}
/* eventos guardados: nova versão do documento da semana */
async function gravarEventos(wk, evs){ var txt=K.compactar(evs), v=new Date().toISOString();
  await gravarGrande('kpi_sem', wk, {ano:+wk.slice(0,4), sem:+wk.slice(6), v:v, n:evs.length}, await gzB64(txt));
  cSet('ev|'+wk, {v:v, t:txt}); MEM.ev[wk]={v:v, e:evs}; return v }
async function validarSemana(wk){ var evs=await eventosSemana(wk), sw=wkSeg(wk), prox=sw? await eventosSemana(sw) : [];
  var V=K.validar(ordenar(evs.concat(fronteira(prox))), corrSemana(wk), horasLista(), opc(wk)); MEM.val[wk]=V; return V }

/* =====================================================================
   1) REGISTO DE HORAS
   ===================================================================== */
var H={data:null, turno:null};
function hoje(){ return A.today() }
/* as horas registam-se na segunda ou terça seguintes: o ecrã abre no primeiro turno da semana anterior ainda sem horas
   (se a semana anterior já estiver toda registada, no último turno dela) */
function turnoInicial(){ var d=new Date(hoje()+'T12:00:00'), seg=new Date(d.getTime()-(((d.getDay()+6)%7)+7)*864e5), L=[];
  for(var i=0;i<7;i++){ var x=new Date(seg.getTime()+i*864e5), ymd=x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate()); ['M','T','N'].forEach(function(t){ L.push([ymd,t]) }) }
  var falta=L.filter(function(p){ var h=A.get('kpi_horas',p[0]+'_'+p[1]); return !h || !Object.keys(h.maqs||{}).some(function(m){ return +h.maqs[m].disp>0 }) })[0];
  return falta||L[L.length-1] }
function turnoAgora(){ var h=new Date().getHours(); return h>=6&&h<14? 'M' : h>=14&&h<22? 'T' : 'N' }
function opsDaMaq(m){ var n=A.norm? A.norm : function(s){ return String(s||'').toLowerCase() };
  return A.operadores().filter(function(o){ return String(o.maquina||'').split(',').some(function(x){ x=n(x.trim()); return x && (x===n(m.nome) || x===n(m.id) || x.indexOf(n(m.id))>=0) }) }) }
function sapTurno(data, turno){ var wk=wkDe(data), F=MEM.fac[wk]? MEM.fac[wk].f : null; if(!F) return null; var o={};
  F.filter(function(f){ return f.dia===data && f.turno===turno }).forEach(function(f){ var m=o[f.maq]=o[f.maq]||{ht:0,dur:0,ops:{}}; m.ht+=f.ht; m.dur+=f.dur; var k=nomeOp(f.op, f.opNum)||'(sem operador)'; m.ops[k]=(m.ops[k]||0)+f.ht }); return o }
function turnoHtml(){ {
    if(!H.data){ var ti=turnoInicial(); H.data=ti[0]; H.turno=ti[1] }
    var d=H.data||hoje(), t=H.turno||turnoAgora(), doc=A.get('kpi_horas', d+'_'+t)||{maqs:{}}, ed=podeEditar(), wk=wkDe(d);
    if(idxDe(wk) && !MEM.fac[wk]) factosSemana(wk).then(function(){ A.render() });
    var sap=sapTurno(d,t), opsTodos=A.operadores().map(function(o){ return o.nome });
    var linhas=K.MAQ.map(function(m){ var x=(doc.maqs||{})[m.id]||null, hp=hPad(m.id, d, t), ops=x? x.ops||[] : opsDaMaq(m).filter(function(o){ return turnoOk(o.turno||'',t) }).map(function(o){ return {nome:o.nome, horas:''} });
      var s=sap&&sap[m.id];
      return '<tr data-maq="'+m.id+'"><td><b>'+esc(m.nome)+'</b><div class="small muted">'+esc(m.setor)+'</div></td>'+
        '<td><input class="kh-disp" type="number" step="0.5" min="0" max="12" value="'+esc(x&&x.disp!=null? x.disp : '')+'" placeholder="'+hp+' (padrão)" title="Vazio = horário padrão ('+hp+' h)"'+(ed?'':' disabled')+'></td>'+
        '<td><div class="kh-ops">'+ops.map(function(o){ return opLinha(o, ed) }).join('')+'</div>'+(ed?'<button type="button" class="btn sm ghost" data-khadd>+ Operador</button>':'')+'</td>'+
        '<td class="n">'+(s? '<b class="mono">'+K.fmtH(s.ht)+'</b><div class="small muted">'+Object.keys(s.ops).map(function(o){ return esc(o.split(' ')[0])+' '+K.fmtH(s.ops[o]) }).join(' · ')+'</div>' : '<span class="muted">–</span>')+'</td></tr>' }).join('');
    var ult=A.list('kpi_horas').filter(function(h){ return h.data }).slice().sort(function(a,b){ return a.id<b.id?1:-1 }).slice(0,40);
    return '<p class="small muted">Um turno: horas disponíveis de cada máquina (vazio = horário padrão), operadores e horas trabalhadas, e as horas do SAP ao lado para comparar.</p>'+
      '<datalist id="khDl">'+opsTodos.map(function(n){ return '<option value="'+esc(n)+'">' }).join('')+'</datalist>'+
      '<div class="filters"><label class="small">Data <input type="date" id="khD" value="'+d+'"></label><label class="small">Turno <select id="khT">'+Object.keys(TN).map(function(k){ return '<option value="'+k+'"'+(k===t?' selected':'')+'>'+TN[k]+'</option>' }).join('')+'</select></label>'+
        '<span class="small muted">Semana '+wk.slice(6)+(doc.alteradoEm?' · guardado '+esc(String(doc.alteradoEm).slice(0,16).replace('T',' ')):' · ainda não registado')+'</span></div>'+
      (sap? '' : '<div class="banner">Ainda não há dados do SAP para este turno: a coluna "SAP" fica vazia até importar o Excel.</div>')+
      '<div class="tw"><table class="t kh"><thead><tr><th>Máquina</th><th>Horas disponíveis</th><th>Operadores e horas trabalhadas</th><th class="n">Horas trabalhadas no SAP</th></tr></thead><tbody>'+linhas+'</tbody></table></div>'+
      (ed?'<div class="foot" style="justify-content:flex-start"><button class="btn primary" id="khOk">Guardar turno</button><button class="btn ghost" id="kh8">Preencher 8 h onde há operador</button><span class="err" id="khE"></span></div>':'<p class="small muted">Só consulta: o registo de horas pede a permissão "Indicadores de produção".</p>')+
      '<h2 style="font-size:17px;margin:18px 0 8px">Turnos registados</h2>'+
      A.table(ult,[{l:'Data',v:function(h){ return '<span class="mono">'+esc(h.data)+'</span>' }},{l:'Turno',v:function(h){ return esc(TN[h.turno]||h.turno) }},
        {l:'Máquinas',n:1,v:function(h){ return Object.keys(h.maqs||{}).filter(function(m){ return h.maqs[m].disp>0 }).length }},
        {l:'Horas disponíveis',n:1,v:function(h){ return fmt(Object.keys(h.maqs||{}).reduce(function(s,m){ return s+(+h.maqs[m].disp||0) },0),1) }},
        {l:'Horas dos operadores',n:1,v:function(h){ return fmt(Object.keys(h.maqs||{}).reduce(function(s,m){ return s+(h.maqs[m].ops||[]).reduce(function(a,o){ return a+(+o.horas||0) },0) },0),1) }}],{click:1, empty:'Ainda sem turnos registados.'});
  } }
function bindTurno(r){
    $('khD').onchange=function(){ H.data=this.value; A.render() }; $('khT').onchange=function(){ H.turno=this.value; A.render() };
    A.bindRows(r,function(id){ var h=A.get('kpi_horas',id); if(h){ H.data=h.data; H.turno=h.turno; A.render(); window.scrollTo(0,0) } });
    r.querySelectorAll('[data-khadd]').forEach(function(b){ b.onclick=function(){ b.previousElementSibling.insertAdjacentHTML('beforeend', opLinha({nome:'',horas:''}, true)); bindX(r) } });
    bindX(r);
    if($('kh8')) $('kh8').onclick=function(){ r.querySelectorAll('tr[data-maq]').forEach(function(tr){ var ops=tr.querySelectorAll('.kh-op'), d=tr.querySelector('.kh-disp');
      ops.forEach(function(o){ var h=o.querySelector('[data-h]'); if(o.querySelector('[data-n]').value.trim() && !h.value) h.value=8 });
      if(ops.length && [].some.call(ops,function(o){ return o.querySelector('[data-n]').value.trim() }) && !d.value) d.value=8 }) };
    if($('khOk')) $('khOk').onclick=async function(){ var b=this, d=H.data||hoje(), t=H.turno||turnoAgora(), maqs={}, erro='';
      r.querySelectorAll('tr[data-maq]').forEach(function(tr){ var raw=String(tr.querySelector('.kh-disp').value).trim(), disp=parseFloat(raw.replace(',','.'))||0, ops=[];
        tr.querySelectorAll('.kh-op').forEach(function(o){ var n=o.querySelector('[data-n]').value.trim(), h=parseFloat(o.querySelector('[data-h]').value)||0; if(n) ops.push({nome:nomeOp(n), horas:h}); if(h>12) erro='Há operadores com mais de 12 h num turno.' });
        if(disp>12) erro='As horas disponíveis de uma máquina num turno não passam de 12.';
        if(raw!=='' || ops.length) maqs[tr.dataset.maq]={disp:raw===''? hPad(tr.dataset.maq, d, t) : disp, ops:ops} });
      if(erro){ $('khE').textContent=erro; return }
      b.disabled=true; var id=d+'_'+t, ant=A.get('kpi_horas',id);
      try{ await A.put('kpi_horas', id, Object.assign({}, ant? A.clean(ant) : {}, {data:d, turno:t, maqs:maqs, por:S.uid||'', porNome:S.names[S.uid]||''}));
        A.toast('Turno guardado.'); var wk=wkDe(d); if(idxDe(wk) && podeEditar()) recalcular(wk).catch(function(){}) }
      catch(e){ $('khE').textContent=e&&e.user? e.message : 'Não foi possível guardar.'; b.disabled=false } };
    if($('khImp')) $('khImp').onclick=importarHoras;
}
/* ---------- registo de horas: Semana (por omissão), Turno (detalhe com operadores) e Horário padrão ---------- */
var CG='var(--c-gp)';
function rotT(t){ return t==='M'? 'Manhã' : t==='T'? 'Tarde' : 'Noite' }
function semanaHtml(ed){
  var seg=H.seg||(H.seg=segundaDe(hoje())), dias=[0,1,2,3,4,5,6].map(function(i){ return somaDias(seg,i) }), wk=wkDe(seg), TT=['M','T','N'];
  var cab='<tr><th rowspan="2">Máquina</th>'+dias.map(function(d,i){ var fe=ferMap()[d]; return '<th colspan="3" class="kw-dia'+(d===hoje()?' hoje':'')+(fe?' fer':'')+'"'+(fe?' title="Feriado: '+esc(fe)+'"':'')+'>'+DSEM[i]+' <span class="muted">'+d.slice(8,10)+'/'+d.slice(5,7)+'</span>'+(fe?'<div class="kw-fer">'+esc(fe)+'</div>':'')+'</th>' }).join('')+'<th rowspan="2" class="n">Semana</th><th rowspan="2" class="n">Padrão</th></tr>'+
    '<tr>'+dias.map(function(d){ return TT.map(function(t){ return '<th class="kw-t"><button type="button" class="lk" data-kt="'+d+'|'+t+'" title="'+rotT(t)+' de '+d+': operadores e SAP">'+t+'</button></th>' }).join('') }).join('')+'</tr>';
  var tot=0, totP=0;
  var linhas=K.MAQ.map(function(m){ var s=0, sp=0;
    var cel=dias.map(function(d){ return TT.map(function(t){ var hp=hPad(m.id,d,t), x=regDe(m.id,d,t), v=x? +x.disp||0 : hp; s+=v; sp+=hp;
      var cls=!x? (hp? 'pad' : 'zero') : v>hp? 'mais' : v<hp? 'menos' : 'pad';
      return '<td class="kw-c '+cls+'">'+(ed? '<input type="number" min="0" max="12" step="0.5" inputmode="decimal" data-kc="'+m.id+'|'+d+'|'+t+'" value="'+(v||(x?0:''))+'" placeholder="'+(hp?hp:'·')+'" aria-label="'+esc(m.nome)+' '+d+' '+rotT(t)+'">' : (v||'·'))+'</td>' }).join('') }).join('');
    tot+=s; totP+=sp; var dif=s-sp;
    return '<tr><th class="kw-m">'+esc(m.nome)+'</th>'+cel+'<td class="n"><b class="mono">'+fmt(s,0)+'</b>'+(dif? ' <span class="kw-d '+(dif>0?'mais':'menos')+'">'+(dif>0?'+':'')+fmt(dif,1)+'</span>' : '')+'</td><td class="n muted mono">'+fmt(sp,0)+'</td></tr>' }).join('');
  return '<div class="filters"><button class="btn sm" id="kwAnt" aria-label="Semana anterior">‹</button><input type="date" id="kwD" value="'+seg+'"><button class="btn sm" id="kwSeg" aria-label="Semana seguinte">›</button>'+
      '<span class="small muted">Semana '+wk.slice(6)+' · '+fmt(tot,0)+' h de '+fmt(totP,0)+' h do padrão'+(tot!==totP? ' ('+(tot>totP?'+':'')+fmt(tot-totP,1)+' h)' : '')+'</span></div>'+
    '<p class="small muted" style="margin:0 0 8px">Cada célula é um turno (M manhã, T tarde, N noite) com as horas do <b>horário padrão</b>. Só mexa no que mudou: escreva as horas reais (0 = parada, 4 = meio turno, 12 = turno longo). '+
      '<span class="kw-leg menos">menos</span> <span class="kw-leg mais">mais</span> que o padrão. Apagar o valor volta ao padrão. Carregue na letra do turno para registar operadores.</p>'+
    '<div class="tw"><table class="t kw"><thead>'+cab+'</thead><tbody>'+linhas+'</tbody></table></div>' }
/* tipo Excel: setas, Tab e Enter andam de célula em célula; depois de gravar, o ecrã é redesenhado e o cursor volta à célula onde estava */
function irPara(r, inp, dl, dc){ var L=[].slice.call(r.querySelectorAll('[data-kc]')), td=inp.closest('td'), tr=td.closest('tr'), linhas=[].slice.call(tr.parentNode.querySelectorAll('tr')),
    li=linhas.indexOf(tr), ci=[].slice.call(tr.querySelectorAll('[data-kc]')).indexOf(inp), alvo=null;
  if(dc){ var i=L.indexOf(inp)+dc; alvo=L[Math.max(0, Math.min(L.length-1, i))] }
  else { var l2=linhas[li+dl]; if(l2) alvo=l2.querySelectorAll('[data-kc]')[ci] }
  if(alvo && alvo!==inp){ H.foco=alvo.dataset.kc; alvo.focus() } }
function bindSemana(r){
  if(H.foco){ var fo=r.querySelector('[data-kc="'+H.foco+'"]'); if(fo){ fo.focus(); try{ fo.select() }catch(x){} } }
  var q=function(id){ return r.querySelector('#'+id) };
  q('kwAnt').onclick=function(){ H.seg=somaDias(H.seg,-7); A.render() }; q('kwSeg').onclick=function(){ H.seg=somaDias(H.seg,7); A.render() };
  q('kwD').onchange=function(){ if(this.value){ H.seg=segundaDe(this.value); A.render() } };
  r.querySelectorAll('[data-kt]').forEach(function(b){ b.onclick=function(){ var p=b.dataset.kt.split('|'); H.data=p[0]; H.turno=p[1]; S.tabs.kh='turno'; A.render(); window.scrollTo(0,0) } });
  r.querySelectorAll('[data-kc]').forEach(function(inp){
    inp.onfocus=function(){ H.foco=inp.dataset.kc; try{ inp.select() }catch(x){} };
    inp.onkeydown=function(e){ var mv=e.key==='ArrowRight'||(e.key==='Tab'&&!e.shiftKey)? [0,1] : e.key==='ArrowLeft'||(e.key==='Tab'&&e.shiftKey)? [0,-1] : e.key==='ArrowDown'||e.key==='Enter'? [e.shiftKey&&e.key==='Enter'?-1:1,0] : e.key==='ArrowUp'? [-1,0] : null;
      if(e.key==='Escape'){ inp.value=inp.defaultValue; inp.blur(); return }
      if(!mv) return; e.preventDefault(); irPara(r, inp, mv[0], mv[1]) };
    inp.onblur=function(){ setTimeout(function(){ var a=document.activeElement; if(!a || !a.dataset || !a.dataset.kc) H.foco=null }, 0) };
    inp.onchange=function(){ var p=inp.dataset.kc.split('|'), raw=String(inp.value).replace(',','.').trim(), v=raw===''? null : +raw;
      if(v!=null && !(v>=0 && v<=12)){ A.toast('Horas de 0 a 12 por turno.'); inp.value=''; return }
      gravarCel(p[0], p[1], p[2], v).catch(function(e){ A.toast(e&&e.user? e.message : 'Não foi possível guardar.') }) } }) }
/* uma célula: igual ao padrão (ou vazio) e sem operadores apaga o registo, para valer o padrão */
async function gravarCel(m, d, t, v){
  var id=d+'_'+t, ant=A.get('kpi_horas',id)||{}, maqs=Object.assign({}, ant.maqs||{}), x=maqs[m]||{}, hp=hPad(m,d,t), ops=x.ops||[];
  if(v==null || (v===hp && !ops.length)){ if(!maqs[m]) return; if(ops.length) maqs[m]={disp:hp, ops:ops}; else delete maqs[m] }
  else maqs[m]=Object.assign({}, x, {disp:v, ops:ops});
  await A.put('kpi_horas', id, Object.assign({}, A.clean(ant), {data:d, turno:t, maqs:maqs, por:S.uid||'', porNome:S.names[S.uid]||''}));
  var wk=wkDe(d); clearTimeout(gravarCel._t); gravarCel._t=setTimeout(function(){ if(idxDe(wk) && podeEditar()) recalcular(wk).catch(function(){}) }, 4000) }

function padraoHtml(ed){
  var TT=['M','T','N'], p=padDoc();
  var cab='<tr><th rowspan="2">Máquina</th>'+DSEM.map(function(n){ return '<th colspan="3" class="kw-dia">'+n+'</th>' }).join('')+'<th rowspan="2" class="n">h / semana</th></tr><tr>'+DSEM.map(function(){ return TT.map(function(t){ return '<th class="kw-t">'+t+'</th>' }).join('') }).join('')+'</tr>';
  var linhas=K.MAQ.map(function(m){ var P=padrao(m.id);
    return '<tr data-pm="'+m.id+'"><th class="kw-m">'+esc(m.nome)+'</th>'+DSEM.map(function(n,i){ return TT.map(function(t){ var on=P.indexOf(i+t)>=0;
      return '<td class="kw-c '+(on?'pad':'zero')+'"><input type="checkbox" data-pt="'+i+t+'"'+(on?' checked':'')+(ed?'':' disabled')+' aria-label="'+esc(m.nome)+' '+n+' '+rotT(t)+'"></td>' }).join('') }).join('')+
      '<td class="n"><b class="mono" data-ph>'+fmt(P.length*HT,0)+'</b></td></tr>' }).join('');
  return '<p class="small muted" style="margin:0 0 8px">Os turnos em que cada máquina trabalha numa semana normal ('+HT+' h cada). É a base do registo: na semana só se corrige o que foge a isto. '+
      'A noite (N) começa às 22h do dia indicado: a semana normal vai de segunda às 06h até à noite de sexta.</p>'+
    '<div class="tw"><table class="t kw"><thead>'+cab+'</thead><tbody>'+linhas+'</tbody></table></div>'+
    '<div class="filters"><label class="small">O padrão conta a partir de <input type="date" id="kpDesde" value="'+esc(padDesde())+'"'+(ed?'':' disabled')+'></label>'+
      '<span class="small muted">Antes desta data valem só os turnos registados (ex.: o Excel importado).</span></div>'+
    '<h2 style="font-size:17px;margin:18px 0 6px">Feriados</h2><p class="small muted" style="margin:0 0 8px">Num feriado as máquinas não trabalham nos três turnos desse dia (manhã, tarde e noite). Por omissão, os feriados nacionais de 2026 e 2027. Acrescente o feriado municipal ou a tolerância de Carnaval se a fábrica parar.</p>'+
    '<div class="kp-fer" id="kpFer">'+feriados().map(ferLinha.bind(null, ed)).join('')+'</div>'+
    (ed? '<div class="row" style="margin-top:6px"><button class="btn sm ghost" id="kpFerMais">+ Feriado</button><button class="btn sm ghost" id="kpFerNac">Repor os feriados nacionais</button></div>' : '')+
    (ed? '<div class="foot" style="justify-content:flex-start"><button class="btn primary" id="kpOk">Gravar horário padrão</button><button class="btn ghost" id="kpDef">Repor o padrão inicial</button></div>' : '') }
function ferLinha(ed, f){ return '<div class="kp-fl"><input type="date" data-fd value="'+esc(f.d||'')+'"'+(ed?'':' disabled')+'><input data-fn value="'+esc(f.n||'')+'" placeholder="Nome do feriado"'+(ed?'':' disabled')+'>'+
  (f.d? '<span class="small muted">'+DSEM[dowDe(f.d)]+'</span>' : '')+(ed?'<button type="button" class="btn sm ghost" data-fx aria-label="Tirar">×</button>':'')+'</div>' }
function bindPadrao(r){
  var fer=r.querySelector('#kpFer'), ligaX=function(){ fer.querySelectorAll('[data-fx]').forEach(function(b){ b.onclick=function(){ b.parentNode.remove() } }) }; ligaX();
  if(r.querySelector('#kpFerMais')) r.querySelector('#kpFerMais').onclick=function(){ fer.insertAdjacentHTML('beforeend', ferLinha(true, {d:'', n:''})); ligaX(); var l=fer.lastElementChild.querySelector('[data-fd]'); if(l) l.focus() };
  if(r.querySelector('#kpFerNac')) r.querySelector('#kpFerNac').onclick=function(){ fer.innerHTML=feriadosDef().map(ferLinha.bind(null, true)).join(''); ligaX() };
  var soma=function(tr){ tr.querySelector('[data-ph]').textContent=fmt(tr.querySelectorAll('[data-pt]:checked').length*HT,0) };
  r.querySelectorAll('[data-pt]').forEach(function(c){ c.onchange=function(){ c.parentNode.className='kw-c '+(c.checked?'pad':'zero'); soma(c.closest('tr')) } });
  var ok=r.querySelector('#kpOk'); if(!ok) return;
  r.querySelector('#kpDef').onclick=function(){ r.querySelectorAll('tr[data-pm]').forEach(function(tr){ var P=PAD_DEF[tr.dataset.pm]||[];
    tr.querySelectorAll('[data-pt]').forEach(function(c){ c.checked=P.indexOf(c.dataset.pt)>=0; c.parentNode.className='kw-c '+(c.checked?'pad':'zero') }); soma(tr) }) };
  ok.onclick=function(){ var T={}; r.querySelectorAll('tr[data-pm]').forEach(function(tr){ T[tr.dataset.pm]=[].map.call(tr.querySelectorAll('[data-pt]:checked'), function(c){ return c.dataset.pt }) });
    var F=[].map.call(fer.querySelectorAll('.kp-fl'), function(l){ return {d:l.querySelector('[data-fd]').value, n:l.querySelector('[data-fn]').value.trim()||'Feriado'} }).filter(function(f){ return /^\d{4}-\d{2}-\d{2}$/.test(f.d) });
    var ant=padDoc(), novo=Object.assign({}, A.clean(ant), {turnos:T, feriados:F, desde:r.querySelector('#kpDesde').value||padDesde()});
    ok.disabled=true; A.put('kpi_horas','_padrao', novo).then(function(){ A.toast('Horário padrão gravado.'); S.tabs.kh='semana'; A.render() })
      .catch(function(e){ ok.disabled=false; A.toast(e&&e.user? e.message : 'Não foi possível gravar.') }) } }

A.register('kpi-horas',{
  html:function(){ var ed=podeEditar(), t=A.tab('kh','semana');
    return A.head({c:CG, mod:'Gestão de produção', title:'Registo de horas', p:'Horas disponíveis de cada máquina por turno. Parte do <b>horário padrão</b> de cada máquina: só regista o que mudou (paragens, meio turno, turnos a mais).',
        acts:(ed&&S.nivel==='master'?'<button class="btn" id="khImp">Importar Excel de horas disponíveis</button>':'')})+
      A.tabs('kh', [['semana','Semana'], ['turno','Turno (operadores)'], ['padrao','Horário padrão']], t)+
      (t==='turno'? turnoHtml() : t==='padrao'? padraoHtml(ed) : semanaHtml(ed))+
      (ed? '' : '<p class="small muted">Só consulta: o registo de horas pede a permissão "Indicadores de produção" ou perfil de supervisor.</p>') },
  bind:function(r){ var t=A.tab('kh','semana');
    if(t==='turno') return bindTurno(r);
    if($('khImp')) $('khImp').onclick=importarHoras;
    if(t==='padrao') bindPadrao(r); else bindSemana(r) }
});

function turnoOk(tx, t){ tx=String(tx).toLowerCase(); return (t==='M' && /(1|manh|06)/.test(tx)) || (t==='T' && /(2|tard|14)/.test(tx)) || (t==='N' && /(3|noit|22)/.test(tx)) || !/(1|2|3|manh|tard|noit)/.test(tx) }
function opLinha(o, ed){ return '<div class="kh-op"><input data-n list="khDl" placeholder="Operador" value="'+esc(o.nome||'')+'"'+(ed?'':' disabled')+'><input data-h type="number" step="0.5" min="0" max="12" placeholder="h" value="'+esc(o.horas===''||o.horas==null? '' : o.horas)+'"'+(ed?'':' disabled')+'>'+(ed?'<button type="button" class="btn sm ghost" data-khx title="Tirar">×</button>':'')+'</div>' }
function bindX(r){ r.querySelectorAll('[data-khx]').forEach(function(b){ b.onclick=function(){ b.parentNode.remove() } }) }
/* Horas Disponiveis_<ano>.xlsx (folha 1): linha 1 = centros de trabalho; a partir da 3.ª: dia, data, semana, mês e horas por máquina, 3 linhas por dia (manhã, tarde, noite) */
function importarHoras(){
  A.showModal('<h2>Importar horas disponíveis</h2><p class="muted" style="margin:0">Ficheiro "Horas Disponiveis_'+new Date().getFullYear()+'.xlsx" (folha 1). Cada dia tem 3 linhas: manhã, tarde e noite. Os turnos já registados no FLOW são substituídos só nas horas disponíveis; os operadores ficam.</p>'+
    '<input type="file" id="khF" accept=".xlsx,.xls"><div id="khS" class="small"></div><div class="foot"><button class="btn" id="khX">Fechar</button><button class="btn primary" id="khG" disabled>Importar</button></div>', function(){
    var plano=null; $('khX').onclick=A.closeModal;
    $('khF').onchange=async function(e){ var f=e.target.files[0]; if(!f) return; $('khS').textContent='A ler…';
      try{ await A.loadX(); var wb=XLSX.read(await f.arrayBuffer(),{type:'array'}), R=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,defval:null,raw:true}), cent=R[0]||[], por={}, ord={};
        R.slice(2).forEach(function(r){ if(typeof r[1]!=='number') return; var dia=K.ymd(Math.round(r[1]*86400)), i=ord[dia]=(ord[dia]||0); ord[dia]++; var t=['M','T','N'][i]; if(!t) return;
          for(var c=4;c<cent.length;c++){ if(!cent[c]) continue; var v=+r[c]||0, id=dia+'_'+t, m=K.maqDe(cent[c]); (por[id]=por[id]||{data:dia, turno:t, maqs:{}}).maqs[m]=v } });
        plano=Object.keys(por).map(function(k){ return por[k] }).filter(function(p){ return Object.keys(p.maqs).some(function(m){ return p.maqs[m]>0 }) });
        $('khS').textContent=plano.length+' turnos com horas, de '+(plano.length? plano[0].data+' a '+plano[plano.length-1].data : '–')+'.'; $('khG').disabled=!plano.length }
      catch(err){ $('khS').textContent='Não foi possível ler o ficheiro.' } };
    $('khG').onclick=async function(){ var b=this; b.disabled=true; var n=0, erros=0, ultErro='';
      for(var i=0;i<plano.length;i+=20){ await Promise.all(plano.slice(i,i+20).map(function(p){ var id=p.data+'_'+p.turno, ant=A.get('kpi_horas',id), maqs=Object.assign({}, ant&&ant.maqs||{});
          Object.keys(p.maqs).forEach(function(m){ var a=maqs[m]||{ops:[]}; if(p.maqs[m]>0 || a.disp) maqs[m]={disp:p.maqs[m], ops:a.ops||[]} });
          return A.put('kpi_horas', id, Object.assign({}, ant? A.clean(ant) : {}, {data:p.data, turno:p.turno, maqs:maqs, fonte:'excel'})).then(function(){ n++ }, function(e){ erros++; ultErro=(e&&e.message)||'erro' }) }));
        $('khS').textContent='Importados '+n+' de '+plano.length+'…'+(erros?' ('+erros+' com erro)':'') }
      if(erros){ $('khS').innerHTML='<b style="color:var(--bad)">'+erros+' turnos não foram gravados</b> ('+esc(ultErro)+'). Confirme que as regras do Firebase estão publicadas e tente outra vez.'; b.disabled=false; return }
      var ult=plano[plano.length-1]; H.data=ult.data; H.turno=ult.turno; A.closeModal(); A.toast(n+' turnos importados (de '+plano[0].data+' a '+ult.data+').') };
  });
}

/* =====================================================================
   2) IMPORTAR SAP + OCORRÊNCIAS
   ===================================================================== */
/* lê o Excel do SAP (folha "SAP Document Export" ou a primeira com os cabeçalhos do SAP) ou o .json.gz de scripts/kpi_preparar.mjs */
async function lerFicheiro(f){
  if(/\.(json|gz)$/i.test(f.name)){ var txt=/\.gz$/i.test(f.name)? await new Response(f.stream().pipeThrough(new DecompressionStream('gzip'))).text() : await f.text(), j=JSON.parse(txt); return {cab:j.cab, linhas:j.linhas, folha:'(preparado)'} }
  await A.loadX(); var buf=await f.arrayBuffer(), nomes=XLSX.read(buf,{type:'array', bookSheets:true}).SheetNames;
  var pref=nomes.filter(function(n){ return /sap document export/i.test(n) }).concat(nomes);
  for(var i=0;i<pref.length;i++){ var wb=XLSX.read(buf,{type:'array', sheets:[pref[i]], dense:true}), R=XLSX.utils.sheet_to_json(wb.Sheets[pref[i]],{header:1,defval:null,raw:true});
    for(var h=0;h<Math.min(10,R.length);h++){ var m=K.mapearColunas(R[h]||[]); if(!m.falta.length) return {cab:R[h], linhas:R.slice(h+1), folha:pref[i]} } }
  throw new Error('Não encontrei os cabeçalhos do SAP (Ordem, Centro trabalho, Evento, Data, Hora, Operador, Qtd saída).');
}
function porSemana(evs){ var W={}; evs.forEach(function(e){ var p=K.periodo(e.s), wk=WK(p.anoSem,p.sem); (W[wk]=W[wk]||[]).push(e) }); return W }
/* junta a nova extração à que já existe: para cada máquina, substitui o intervalo de tempo coberto pelo ficheiro novo */
function juntar(antigos, novos){ var R={}; novos.forEach(function(e){ var r=R[e.maq]=R[e.maq]||{a:Infinity,b:-Infinity}; if(e.s<r.a) r.a=e.s; if(e.s>r.b) r.b=e.s });
  var fica=antigos.filter(function(e){ var r=R[e.maq]; return !r || e.s<r.a || e.s>r.b }), sub=antigos.filter(function(e){ var r=R[e.maq]; return r && e.s>=r.a && e.s<=r.b });
  return {todos:ordenar(fica.concat(novos)), substituidos:sub} }
var IMP=null;   /* importação em curso: {nome, folha, linhas, N, W:{wk:{novos, juntos, cmp}}} */
async function prepararImport(f, out){
  out('A ler '+f.name+'…'); var L=await lerFicheiro(f);
  out('A validar '+L.linhas.length.toLocaleString('pt-PT')+' linhas…'); await new Promise(function(r){ setTimeout(r,30) });
  var N=K.normalizar(L.linhas, L.cab); if(!N.eventos.length) throw new Error(N.erros[0]? N.erros[0].msg : 'O ficheiro não tem registos.');
  var W=porSemana(N.eventos), wks=Object.keys(W).sort(), corr=A.list('kpi_corr'), res={};
  for(var i=0;i<wks.length;i++){ var wk=wks[i]; out('A comparar a semana '+wk+'…'); var ant=idxDe(wk)? await eventosSemana(wk) : [], j=juntar(ant, W[wk]);
    res[wk]={novos:W[wk], juntos:j.todos, cmp:K.comparar(j.substituidos, W[wk], corr.filter(function(c){ return c.wk===wk && c.estado!=='anulada' })), existia:!!idxDe(wk)} }
  var sMin=N.eventos.reduce(function(m,e){ return Math.min(m,e.s) },Infinity), sMax=N.eventos.reduce(function(m,e){ return Math.max(m,e.s) },0);
  return {nome:f.name, folha:L.folha, linhas:L.linhas.length, N:N, W:res, ini:K.ymd(sMin), fim:K.ymd(sMax), colunas:N.colunas};
}
function resumoImport(I){
  var wks=Object.keys(I.W), t={novos:0,alt:0,ig:0,rem:0,ca:0}; wks.forEach(function(w){ var c=I.W[w].cmp; t.novos+=c.novos.length; t.alt+=c.alterados.length; t.ig+=c.iguais; t.rem+=c.desaparecidos.length; t.ca+=c.corrAfetadas.length });
  var maqs={}; I.N.eventos.forEach(function(e){ maqs[e.maq]=1 }); var desc=Object.keys(maqs).filter(function(m){ return !K.MAQ.some(function(x){ return x.id===m }) });
  return '<div class="kpis">'+[['Período detetado',fdt(I.ini)+' a '+fdt(I.fin||I.fim)],['Linhas lidas',fmt(I.linhas,0)],['Semanas',wks.length],['Registos novos',fmt(t.novos,0)],['Alterados',fmt(t.alt,0)],['Iguais (já importados)',fmt(t.ig,0)]]
      .map(function(k){ return '<div class="kpi"><b>'+k[1]+'</b><span>'+k[0]+'</span></div>' }).join('')+'</div>'+
    (t.rem? '<div class="banner">'+fmt(t.rem,0)+' registos que estavam no FLOW já não vêm nesta extração (no mesmo intervalo de tempo e máquina): vão ser retirados.</div>' : '')+
    (t.ca? '<div class="banner warn">'+t.ca+' correções feitas no FLOW tocam registos que mudaram ou desapareceram nesta extração. As correções ficam guardadas; reveja-as nas ocorrências.</div>' : '')+
    (I.N.erros.length? '<div class="banner">'+I.N.erros.length+' linhas ignoradas (sem máquina ou sem data/hora). Primeira: linha '+I.N.erros[0].linha+'.</div>' : '')+
    (desc.length? '<div class="banner">Máquinas sem configuração de setor/objetivo: '+esc(desc.join(', '))+'. Entram nos dados, mas não no relatório por setor.</div>' : '')+
    (I.colunas.opcionais.length? '<p class="small muted">Colunas opcionais que não vieram: '+esc(I.colunas.opcionais.join(', '))+'.</p>' : '')+
    A.table(wks.map(function(w){ var c=I.W[w].cmp; return {id:w, w:w, n:I.W[w].novos.length, c:c, ex:I.W[w].existia} }),[
      {l:'Semana',v:function(x){ return '<b class="mono">'+x.w+'</b>'+(x.ex?' <span class="pill info">já existia</span>':' <span class="pill ok">nova</span>') }},
      {l:'Registos no ficheiro',n:1,v:function(x){ return fmt(x.n,0) }},{l:'Novos',n:1,v:function(x){ return fmt(x.c.novos.length,0) }},
      {l:'Alterados',n:1,v:function(x){ return x.c.alterados.length? '<b>'+fmt(x.c.alterados.length,0)+'</b>' : '0' }},{l:'Iguais',n:1,v:function(x){ return fmt(x.c.iguais,0) }},
      {l:'Retirados',n:1,v:function(x){ return fmt(x.c.desaparecidos.length,0) }},{l:'Correções afetadas',n:1,v:function(x){ return x.c.corrAfetadas.length? '<b class="bad">'+x.c.corrAfetadas.length+'</b>' : '0' }}]);
}
function fdt(d){ return d? d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4) : '–' }
var HIST={};   /* semanas de histórico gravadas nesta sessão */
async function gravarImport(I, out){
  var wks=Object.keys(I.W).sort(), ok=[], tot={pend:0};
  for(var i=0;i<wks.length;i++){ var wk=wks[i]; out('A guardar '+wk+' ('+(i+1)+'/'+wks.length+')…');
    var vEv=await gravarEventos(wk, I.W[wk].juntos), ix=idxDe(wk);
    /* histórico da BD tratada (.json.gz de scripts/kpi_preparar.mjs): semana já fechada no relatório oficial, as ocorrências não ficam pendentes */
    var hi=I.folha==='(preparado)'; if(hi) HIST[wk]=1; else delete HIST[wk];
    await A.put('kpi_idx', wk, Object.assign({}, ix? A.clean(ix) : {}, {ano:+wk.slice(0,4), sem:+wk.slice(6), v:vEv, vEv:vEv, hist:hi})); ok.push(wk) }
  /* recalcular as semanas importadas e a anterior (o último segmento dela fecha-se com o primeiro desta) */
  var alvo=wks.slice(); var a=wkAnt(wks[0]); if(a && alvo.indexOf(a)<0) alvo.unshift(a);
  for(i=0;i<alvo.length;i++){ out('A calcular '+alvo[i]+'…'); var sw=wkSeg(alvo[i]), r=await recalcular(alvo[i], I.W[alvo[i]]? I.W[alvo[i]].juntos : undefined, sw? (I.W[sw]? I.W[sw].juntos : await eventosSemana(sw)) : []);
    if(!(idxDe(alvo[i])||{}).hist && !HIST[alvo[i]]) tot.pend+=r.V.filter(function(o){ return o.estado==='pendente' && o.nivel!=='aviso' }).length }
  var t={novos:0,alt:0,ig:0,rem:0,ca:0}; wks.forEach(function(w){ var c=I.W[w].cmp; t.novos+=c.novos.length; t.alt+=c.alterados.length; t.ig+=c.iguais; t.rem+=c.desaparecidos.length; t.ca+=c.corrAfetadas.length });
  await A.add('kpi_imp',{ficheiro:I.nome, folha:I.folha, linhas:I.linhas, ini:I.ini, fim:I.fim, semanas:wks, novos:t.novos, alterados:t.alt, iguais:t.ig, retirados:t.rem, corrAfetadas:t.ca, pendentes:tot.pend, por:S.uid||'', porNome:S.names[S.uid]||'', em:A.nowIso()});
  return {wks:wks, pend:tot.pend};
}

var OC={wks:null, est:'pendente', regra:''};
function filtroEst(o){ return OC.est==='todas' || (OC.est==='pendente' && o.estado==='pendente' && o.nivel!=='aviso') || (OC.est==='aviso' && o.estado==='pendente' && o.nivel==='aviso') || (OC.est==='resolvida' && o.estado==='resolvida') }
A.register('kpi-sap',{
  html:function(){
    var ed=podeEditar(), I=idx(), pend=I.filter(function(x){ return x.pend>0 }), tb=A.tab('kpiS', pend.length? 'oc' : 'imp');
    var imps=A.list('kpi_imp').slice().sort(function(a,b){ return (b.em||'')<(a.em||'')?-1:1 });
    return A.head({c:C, mod:'Indicadores · Produção', title:'Importar SAP e validar', p:'Carregue o Excel extraído do SAP (Document Export). O FLOW junta-o ao que já existe sem duplicar, mostra o que mudou e abre as incongruências para corrigir aqui mesmo.',
        acts:ed?(window.showDirectoryPicker?'<button class="btn primary" id="ksPasta" title="Lê a exportação mais recente da pasta KPIs, importa e muda-lhe o nome para SAP_export_KPIs_Produção_Wss">Importar da pasta</button>':'')+'<label class="btn'+(window.showDirectoryPicker?'':' primary')+'" style="cursor:pointer">Carregar Excel do SAP<input type="file" id="ksF" accept=".xlsx,.xls,.xlsb,.gz,.json" hidden></label>':''})+
      A.kpis([{v:I.length,l:'Semanas com dados'},{v:I.length? fdt(I[I.length-1].fim) : '–',l:'Último registo'},{v:pend.reduce(function(s,x){ return s+x.pend },0),l:'Ocorrências por resolver',cls:pend.length?'warn':''},{v:A.list('kpi_corr').filter(function(c){ return c.estado!=='anulada' }).length,l:'Correções feitas'}])+
      A.tabs('kpiS',[['oc','Ocorrências'],['sem','Semanas'],['imp','Importações'],['corr','Correções']],tb)+
      (tb==='oc'? ocorrencias() : tb==='sem'? semanasTab(I) : tb==='corr'? correcoesTab() :
        A.table(imps,[{l:'Quando',v:function(x){ return '<span class="small mono">'+esc(String(x.em||'').slice(0,16).replace('T',' '))+'</span><div class="small muted">'+esc(x.porNome||'')+'</div>' }},
          {l:'Ficheiro',v:function(x){ return esc(x.ficheiro||'')+'<div class="small muted">'+fdt(x.ini)+' a '+fdt(x.fim)+' · '+fmt(x.linhas,0)+' linhas</div>' }},
          {l:'Novos',n:1,v:function(x){ return fmt(x.novos,0) }},{l:'Alterados',n:1,v:function(x){ return fmt(x.alterados,0) }},{l:'Iguais',n:1,v:function(x){ return fmt(x.iguais,0) }},
          {l:'Correções afetadas',n:1,v:function(x){ return fmt(x.corrAfetadas,0) }},{l:'Ocorrências',n:1,v:function(x){ return fmt(x.pendentes,0) }}],{empty:'Ainda não foi importado nenhum Excel do SAP.'}));
  },
  bind:function(r){
    if($('ksF')) $('ksF').onchange=function(e){ var f=e.target.files[0]; e.target.value=''; if(f) janelaImport(f) };
    if($('ksPasta')) $('ksPasta').onclick=function(){ importarPasta().catch(function(e){ A.toast(e&&e.message? e.message : 'Não foi possível ler a pasta.') }) };
    bindOcorrencias(r);
    r.querySelectorAll('[data-wkval]').forEach(function(b){ b.onclick=function(){ OC.wks=[b.dataset.wkval]; OC.est='pendente'; S.tabs.kpiS='oc'; MEM.val[b.dataset.wkval]=null; A.render() } });
    if($('ksRecT')) $('ksRecT').onclick=async function(){ var b=this, L=idx().map(function(x){ return x.id }), erros=0; b.disabled=true;
      for(var i=0;i<L.length;i++){ $('ksRecSt').textContent='A recalcular '+L[i]+' ('+(i+1)+' de '+L.length+')…'; try{ await recalcular(L[i]) }catch(e){ erros++ } }
      CARR={a:null, ok:false, err:''}; A.toast(L.length+' semanas recalculadas'+(erros? ', '+erros+' com erro' : '')+'.'); A.render() };
    r.querySelectorAll('[data-wkrec]').forEach(function(b){ b.onclick=async function(){ b.disabled=true; try{ await recalcular(b.dataset.wkrec); A.toast('Semana recalculada.') }catch(e){ A.toast('Não foi possível recalcular.') } A.render() } });
    r.querySelectorAll('[data-canul]').forEach(function(b){ b.onclick=async function(){ var c=A.get('kpi_corr',b.dataset.canul); if(!c) return; b.disabled=true;
      await A.put('kpi_corr', c.id, Object.assign({}, A.clean(c), {estado:'anulada', anuladaPor:S.names[S.uid]||'', anuladaEm:A.nowIso()})); await recalcular(c.wk); A.toast('Correção anulada; semana recalculada.') } });
  }
});
/* ---------- importar da pasta (Edge/Chrome): a pasta onde se guardam as exportações do Fiori ----------
   Escolhe-se a pasta uma vez (fica lembrada neste browser). Cada exportação nova (ex.: "Eventos (58).xlsx") é importada
   e passa a chamar-se "SAP_export_KPIs_Produção_W48.xlsx". As que já têm esse nome não voltam a ser importadas. */
var NOME_EXP=/^SAP_export_KPIs_Produção_W\d+/i;
async function pastaKpi(){ var h=await cGet('pastaKpi');
  if(h){ try{ var p=await h.queryPermission({mode:'readwrite'}); if(p==='granted' || (await h.requestPermission({mode:'readwrite'}))==='granted') return h }catch(e){} }
  h=await window.showDirectoryPicker({id:'flow-kpis', mode:'readwrite'}); cSet('pastaKpi', h); return h }
async function importarPasta(){
  var dir=await pastaKpi(), novos=[];
  for await (var ent of dir.values()){ if(ent.kind==='file' && /\.xlsx?$/i.test(ent.name) && !NOME_EXP.test(ent.name) && !/^~\$/.test(ent.name)) novos.push(ent) }
  if(!novos.length){ A.toast('Não há exportações novas na pasta "'+dir.name+'". Exporte do Fiori (ZKPI-opreport) e guarde lá o Excel.'); return }
  var com=await Promise.all(novos.map(async function(h){ var f=await h.getFile(); return {h:h, f:f} })); com.sort(function(a,b){ return a.f.lastModified-b.f.lastModified });
  var x=com[0];   /* da mais antiga para a mais recente; no fim de cada uma abre-se a seguinte */
  janelaImport(x.f, async function(I){ var c={}; Object.keys(I.W).forEach(function(w){ c[w]=I.W[w].novos.length });
    var wk=Object.keys(c).sort(function(a,b){ return c[b]-c[a] })[0], base='SAP_export_KPIs_Produção_W'+wk.slice(6), nome=base+'.xlsx', n=2;
    while(true){ try{ await dir.getFileHandle(nome); nome=base+' ('+(n++)+').xlsx' }catch(e){ break } }
    if(x.h.move){ await x.h.move(nome) } else { var w=await (await dir.getFileHandle(nome,{create:true})).createWritable(); await w.write(await x.f.arrayBuffer()); await w.close(); await dir.removeEntry(x.h.name) }
    A.toast('Importado e guardado como '+nome+'.'+(com.length>1? ' A seguir: '+(com.length-1)+' exportação(ões) na pasta.' : ''));
    if(com.length>1) setTimeout(function(){ importarPasta().catch(function(){}) }, 1200) });
}
function semanasTab(I){ return (podeEditar() && I.length? '<div style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><span class="small muted" id="ksRecSt" style="margin-right:auto"></span><button class="btn" id="ksRecT" title="Volta a calcular as horas e os indicadores de todas as semanas com as regras atuais (necessário quando as regras de cálculo mudam)">Recalcular todas</button></div>' : '')+A.table(I.slice().reverse(),[{l:'Semana',v:function(x){ return '<b class="mono">'+esc(x.id)+'</b><div class="small muted">'+fdt(x.ini)+' a '+fdt(x.fim)+'</div>' }},
  {l:'Registos SAP',n:1,v:function(x){ return fmt(x.nEv,0) }},{l:'Linhas da tabela-mãe',n:1,v:function(x){ return fmt(x.nFac,0) }},
  {l:'Ocorrências',v:function(x){ return x.hist? '<span class="pill info">histórico (BD)</span>' : (x.pend?'<span class="pill warn">'+x.pend+' por corrigir</span><div class="small muted">'+esc((x.afeta||[]).join(', '))+'</div>' : '<span class="pill ok">validada</span>')+(x.avisos? ' <span class="small muted">'+x.avisos+' avisos</span>' : '') }},
  {l:'',v:function(x){ return '<button class="btn sm" data-wkval="'+esc(x.id)+'">Ver ocorrências</button>'+(podeEditar()?' <button class="btn sm ghost" data-wkrec="'+esc(x.id)+'">Recalcular</button>':'') }}],{empty:'Ainda sem dados do SAP.'}) }
function correcoesTab(){ var L=A.list('kpi_corr').slice().sort(function(a,b){ return (b.em||'')<(a.em||'')?-1:1 });
  return A.table(L,[{l:'Quando',v:function(c){ return '<span class="small mono">'+esc(String(c.em||'').slice(0,16).replace('T',' '))+'</span><div class="small muted">'+esc(c.porNome||'')+'</div>' }},
    {l:'Registo',v:function(c){ return '<b>'+esc(K.maqInfo(c.maq).nome)+'</b> · '+fdt(c.dia)+' · '+esc(TN[c.turno]||c.turno||'')+'<div class="small muted">'+esc(nomeOp(c.op)||'–')+(c.of?' · OF '+esc(c.of):'')+'</div>' }},
    {l:'Campo',v:function(c){ return esc(CAMPO[c.campo]||c.campo) }},{l:'Valor do SAP',v:function(c){ return '<span class="mono small">'+esc(c.originalTxt||c.original||'')+'</span>' }},
    {l:'Corrigido para',v:function(c){ return '<b class="mono small">'+esc(c.valorTxt||c.valor)+'</b>'+(c.nota?'<div class="small muted">'+esc(c.nota)+'</div>':'') }},
    {l:'Estado',v:function(c){ return c.estado==='anulada'? '<span class="pill mute">anulada</span>' : '<span class="pill ok">ativa</span>'+(podeEditar()?' <button class="btn sm ghost" data-canul="'+esc(c.id)+'">Anular</button>':'') }}],{empty:'Ainda sem correções.'}) }
/* horas disponíveis de uma máquina num turno: grava no registo de horas (kpi_horas), mantendo os operadores */
async function gravarDisp(o, h){ var id=o.dia+'_'+o.turno, ant=A.get('kpi_horas',id)||{}, maqs=Object.assign({}, ant.maqs||{}), m=Object.assign({ops:[]}, maqs[o.maq]||{});
  m.disp=+h; maqs[o.maq]=m; await A.put('kpi_horas', id, Object.assign({}, A.clean(ant), {data:o.dia, turno:o.turno, maqs:maqs, por:S.uid||'', porNome:S.names[S.uid]||''})) }
var CAMPO={qOutOF:'Quantidade das paletes', qDiv:'Unidades → folhas', refeicao:'Refeição', fim:'Hora de fim', motivo:'Motivo da paragem', op:'Operador', qOut:'Qtd saída', anular:'Registo repetido', disp:'Horas disponíveis'};

function janelaImport(f, depois){
  A.showModal('<h2>Importar Excel do SAP</h2><p class="muted" id="kiS" style="margin:0">A ler…</p><div id="kiR"></div><div class="foot"><span class="err" id="kiE"></span><button class="btn" id="kiX">Cancelar</button><button class="btn primary" id="kiOk" disabled>Guardar importação</button></div>', function(){
    $('kiX').onclick=function(){ IMP=null; A.closeModal() };
    var out=function(t){ if($('kiS')) $('kiS').textContent=t };
    prepararImport(f, out).then(function(I){ IMP=I; out(I.nome+' · folha "'+I.folha+'"'); $('kiR').innerHTML=resumoImport(I); $('kiOk').disabled=false })
      .catch(function(e){ out(''); $('kiE').textContent=e&&e.message? e.message : 'Não foi possível ler o ficheiro.' });
    $('kiOk').onclick=async function(){ var b=this; b.disabled=true; $('kiX').disabled=true;
      try{ var feito=IMP, r=await gravarImport(IMP, out); IMP=null; if(depois) try{ await depois(feito) }catch(e){} A.closeModal(); OC.wks=r.wks.filter(function(w){ return !HIST[w] }); if(!OC.wks.length) OC.wks=null; OC.est='pendente'; S.tabs.kpiS='oc'; S.route!=='kpi-sap'? (location.hash='#kpi-sap') : A.render();
        if(r.pend) setTimeout(function(){ janelaValidacao(r.wks) }, 300); else A.toast(r.wks.every(function(w){ return HIST[w] })? 'Histórico importado: '+r.wks.length+' semanas (já corrigidas na BD).' : 'Importação guardada. Sem incongruências.') }
      catch(e){ $('kiE').textContent=e&&e.user? e.message : 'Não foi possível guardar: '+(e&&e.message||''); b.disabled=false; $('kiX').disabled=false } };
  });
}
/* janela de validação depois de importar: lista das ocorrências pendentes, cada uma com "Corrigir" */
async function janelaValidacao(wks){ var V=[]; wks=wks.filter(function(w){ return !HIST[w] && !(idxDe(w)||{}).hist }); for(var i=0;i<wks.length;i++) V=V.concat((MEM.val[wks[i]]||await validarSemana(wks[i])).filter(function(o){ return o.estado==='pendente' && o.nivel!=='aviso' }));
  if(!V.length) return;
  A.showModal('<h2>Há '+V.length+' incongruência'+(V.length>1?'s':'')+' para validar</h2><p class="muted" style="margin:0">Enquanto não forem resolvidas, os indicadores destas semanas ficam marcados como <b>provisórios</b>. Corrija aqui ou mais tarde em Ocorrências.</p>'+
    '<div class="kv-lista">'+V.slice(0,60).map(ocCartao).join('')+'</div>'+(V.length>60?'<p class="small muted">E mais '+(V.length-60)+'. Veja todas em Ocorrências.</p>':'')+
    '<div class="foot"><button class="btn primary" id="kvX">Ver todas em Ocorrências</button></div>', function(box){ $('kvX').onclick=A.closeModal; bindCorrigir(box) });
}
function estPill(o){ return o.estado!=='pendente'? '<span class="pill ok">Resolvida</span>' : o.nivel==='aviso'? '<span class="pill mute">Aviso</span>' : '<span class="pill warn">Por corrigir</span>' }
function ocCartao(o){ return '<div class="kv"><div class="kv-h">'+estPill(o)+' <b>'+esc(o.regraNome)+'</b></div>'+
  '<div class="small"><b>'+esc(K.maqInfo(o.maq).nome)+'</b> · '+fdt(o.dia)+' · '+esc(TN[o.turno]||'')+' · '+esc(nomeOp(o.op)||'sem operador')+(o.of?' · OF '+esc(o.of):'')+'</div>'+
  '<div class="small"><span class="muted">'+esc(CAMPO[o.campo]||o.campo)+' importado:</span> <span class="mono">'+esc(o.valor)+'</span></div>'+
  '<div class="small">'+esc(o.motivo)+'</div><div class="small kv-a"><b>O que fazer:</b> '+esc(o.acao)+(o.sugestaoTxt?' <b>Sugestão:</b> '+esc(o.sugestaoTxt)+' (confirmar).':'')+'</div>'+
  (o.estado==='pendente' && podeEditar()? '<div><button class="btn sm primary" data-corr="'+esc(o.id)+'">Corrigir</button></div>' : o.resolucao? '<div class="small muted">Resolvida por '+esc(o.resolucao.porNome||'')+' em '+esc(String(o.resolucao.em||'').slice(0,16).replace('T',' '))+'</div>' : '')+'</div>' }
function ocorrencias(){
  var I=idx(), wks=OC.wks && OC.wks.length? OC.wks : I.filter(function(x){ return x.pend>0 }).map(function(x){ return x.id }).slice(-4);
  if(!wks.length) return '<div class="empty">'+(I.length? 'Sem ocorrências por resolver. Os indicadores estão validados.' : 'Ainda sem dados do SAP. Carregue o Excel.')+'</div>';
  var falta=wks.filter(function(w){ return !MEM.val[w] });
  if(falta.length){ Promise.all(falta.map(validarSemana)).then(function(){ A.render() }, function(){}); return '<div class="empty">A validar '+wks.join(', ')+'…</div>' }
  var V=[]; wks.forEach(function(w){ V=V.concat(MEM.val[w]) });
  var reg={}; V.forEach(function(o){ reg[o.regra]=o.regraNome });
  var L=V.filter(function(o){ return filtroEst(o) && (!OC.regra || o.regra===OC.regra) });
  return '<div class="filters"><label class="small">Semanas <select id="ocW" multiple size="1" style="min-width:140px">'+I.map(function(x){ return '<option value="'+x.id+'"'+(wks.indexOf(x.id)>=0?' selected':'')+'>'+x.id+(x.pend?' ('+x.pend+')':'')+'</option>' }).join('')+'</select></label>'+
      '<select id="ocE">'+[['pendente','Por corrigir'],['aviso','Avisos (informação)'],['resolvida','Resolvidas'],['todas','Todas']].map(function(x){ return '<option value="'+x[0]+'"'+(OC.est===x[0]?' selected':'')+'>'+x[1]+'</option>' }).join('')+'</select>'+
      '<select id="ocR"><option value="">Todas as regras</option>'+Object.keys(reg).map(function(k){ return '<option value="'+k+'"'+(OC.regra===k?' selected':'')+'>'+esc(reg[k])+'</option>' }).join('')+'</select>'+
      '<span class="small muted">'+L.length+' ocorrência'+(L.length===1?'':'s')+'</span>'+
      (podeEditar() && (OC.est==='pendente'||(OC.est==='aviso'&&OC.regra)) && L.some(function(o){ return o.sugestao!=null })? '<button class="btn sm primary" id="ocLote">'+(OC.regra? 'Aplicar a sugestão às ' : 'Aplicar todas as sugestões (')+L.filter(function(o){ return o.sugestao!=null }).length+(OC.regra?'':')')+'</button>' : '')+'</div>'+
    A.table(L.map(function(o){ return Object.assign({}, o, {id:o.id}) }),[
      {l:'Estado',v:function(o){ return estPill(o) }},
      {l:'Registo',v:function(o){ return '<b>'+esc(K.maqInfo(o.maq).nome)+'</b> · '+fdt(o.dia)+' '+esc(o.hora||'')+'<div class="small muted">'+esc(TN[o.turno]||'')+' · '+esc(nomeOp(o.op)||'sem operador')+(o.of?' · OF '+esc(o.of):'')+'</div>' }},
      {l:'Problema',v:function(o){ return '<b>'+esc(o.regraNome)+'</b><div class="small">'+esc(o.motivo)+'</div><div class="small muted">Afeta: '+esc((o.afeta||[]).join(', '))+'</div>' }},
      {l:'Importado',v:function(o){ return '<span class="small muted">'+esc(CAMPO[o.campo]||o.campo)+'</span><div class="mono small">'+esc(o.valor)+'</div>' }},
      {l:'O que fazer',v:function(o){ return '<div class="small">'+esc(o.acao)+'</div>'+(o.sugestaoTxt?'<div class="small"><b>Sugestão:</b> '+esc(o.sugestaoTxt)+'</div>':'') }},
      {l:'',v:function(o){ return o.estado==='pendente'? (podeEditar()? '<button class="btn sm primary" data-corr="'+esc(o.id)+'">Corrigir</button>' : '') : '<span class="small muted">'+esc((o.resolucao&&o.resolucao.porNome)||'')+'</span>' }}],{empty:'Nada a mostrar com estes filtros.', max:400});
}
function bindOcorrencias(r){
  if($('ocW')) $('ocW').onchange=function(){ OC.wks=[].filter.call(this.options,function(o){ return o.selected }).map(function(o){ return o.value }); A.render() };
  if($('ocE')) $('ocE').onchange=function(){ OC.est=this.value; A.render() };
  if($('ocR')) $('ocR').onchange=function(){ OC.regra=this.value; A.render() };
  if($('ocLote')) $('ocLote').onclick=aplicarLote;
  bindCorrigir(r);
}
/* aplicar a sugestão a todas as ocorrências pendentes da regra escolhida (o supervisor confirma antes) */
function aplicarLote(){
  var wks=OC.wks && OC.wks.length? OC.wks : idx().filter(function(x){ return x.pend>0 }).map(function(x){ return x.id }).slice(-4), L=[];
  wks.forEach(function(w){ (MEM.val[w]||[]).forEach(function(o){ if(o.estado==='pendente' && filtroEst(o) && (!OC.regra || o.regra===OC.regra) && o.sugestao!=null) L.push(o) }) });
  if(!L.length) return;
  var porR={}; L.forEach(function(o){ porR[o.regraNome]=(porR[o.regraNome]||0)+1 });
  A.showModal('<h2>Aplicar a sugestão a '+L.length+' ocorrências</h2><p class="muted" style="margin:0">'+Object.keys(porR).map(function(r){ return '<b>'+esc(r)+'</b>: '+porR[r] }).join(' · ')+'. As sugestões repetem o que a BD faz à mão. Fica registado como correção sua em cada linha (valor do SAP, valor corrigido, quem e quando) e pode anular qualquer uma em Correções.</p>'+
    '<div class="kv-lista">'+L.slice(0,12).map(function(o){ return '<div class="small">'+esc(K.maqInfo(o.maq).nome)+' · '+fdt(o.dia)+' · '+esc(TN[o.turno]||'')+' · '+esc(nomeOp(o.op)||'')+'</div>' }).join('')+(L.length>12?'<div class="small muted">e mais '+(L.length-12)+'…</div>':'')+'</div>'+
    '<div class="foot"><span class="err" id="loE"></span><button class="btn" id="loX">Cancelar</button><button class="btn primary" id="loOk">Confirmo, aplicar</button></div>', function(){
    $('loX').onclick=A.closeModal;
    $('loOk').onclick=async function(){ var b=this; b.disabled=true; var por={};
      try{ for(var i=0;i<L.length;i++){ var o=L[i], wk=K.semanaDaChave(o.k)||wkDe(o.dia), ev=(await eventosSemana(wk)).filter(function(e){ return e.k===o.k })[0]||{};
          if(o.campo==='disp'){ await gravarDisp(o, o.sugestao); por[wk]=1; b.textContent='A gravar '+(i+1)+'/'+L.length+'…'; continue }
          var vt=o.campo==='fim'? K.ymd(o.sugestao)+' '+K.hm(o.sugestao) : o.campo==='refeicao'? o.sugestao+' min de refeição' : o.campo==='motivo'? (K.MOT_NOME[o.sugestao]||o.sugestao) : o.campo==='qOutOF'? o.sugestao+' (total das paletes)' : o.campo==='qDiv'? 'quantidades ÷ '+o.sugestao : String(o.sugestao);
          await A.add('kpi_corr',{k:o.k, ks:o.ks||null, nome:o.campo==='motivo'? K.MOT_NOME[o.sugestao]||'' : '', campo:o.campo, original:o.valorNum!=null? o.valorNum : o.valor, originalTxt:o.valor, regra:o.regra, wk:wk, maq:o.maq, dia:o.dia, turno:o.turno, op:ev.op||'', of:ev.of||'',
            valor:o.sugestao, valorTxt:vt, lote:true, por:S.uid||'', porNome:S.names[S.uid]||'', em:A.nowIso(), estado:'ativa', periodo:wk}); por[wk]=1; b.textContent='A gravar '+(i+1)+'/'+L.length+'…' }
        await new Promise(function(r){ setTimeout(r,80) });
        for(var w in por){ await recalcular(w); MEM.val[w]=null }
        A.closeModal(); A.toast(L.length+' correções aplicadas. Indicadores atualizados.') }
      catch(e){ $('loE').textContent='Parou a meio: '+(e&&e.message||'erro')+'. As já gravadas ficam.'; b.disabled=false } };
  });
}
function acharOc(id){ var o=null; Object.keys(MEM.val).forEach(function(w){ (MEM.val[w]||[]).forEach(function(x){ if(x.id===id) o=x }) }); return o }
function bindCorrigir(root){ root.querySelectorAll('[data-corr]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); var o=acharOc(b.dataset.corr); if(o) corrigir(o) } }) }
/* formulário de correção: mostra a linha afetada e os registos à volta, pede o valor e guarda original + corrigido + quem + quando */
async function corrigir(o){
  var wk=K.semanaDaChave(o.k)||wkDe(o.dia), evs=await eventosSemana(wk), i=evs.map(function(e){ return e.k }).indexOf(o.k), e=evs[i];
  if(!e && o.regra!=='corr-orfa'){ A.toast('Registo não encontrado. Recarregue a página.'); return }
  if(o.regra==='corr-orfa'){ var c=A.get('kpi_corr', o.orfa); if(!c) return; await A.put('kpi_corr', c.id, Object.assign({}, A.clean(c), {estado:'anulada', anuladaEm:A.nowIso(), anuladaPor:S.names[S.uid]||''})); await recalcular(c.wk); A.toast('Correção anulada.'); A.render(); return }
  if(o.irHoras){ A.openForm({title:'Horas disponíveis · '+K.maqInfo(o.maq).nome+' · '+fdt(o.dia)+' · '+(TN[o.turno]||''), intro:esc(o.motivo), values:{h:o.sugestao||8},
      fields:[{k:'h',l:'Horas disponíveis neste turno',t:'number',req:1,help:'Sugestão: '+(o.sugestaoTxt||'8 h')+'. Fica no Registo de horas.'}], ok:'Guardar',
      after:function(box){ var b=document.createElement('button'); b.type='button'; b.className='btn ghost'; b.textContent='Abrir o Registo de horas'; b.onclick=function(){ H.data=o.dia; H.turno=o.turno; A.closeModal(); location.hash='#kpi-horas' }; box.querySelector('.foot').insertBefore(b,$('fcancel')) },
      validate:function(v){ if(!(+v.h>0 && +v.h<=12)) return 'Entre 0,5 e 12 horas.' },
      submit:async function(v){ await gravarDisp(o, +v.h); var wk=K.semanaDaChave(o.k)||wkDe(o.dia); await new Promise(function(r){ setTimeout(r,80) }); await recalcular(wk); MEM.val[wk]=null; await validarSemana(wk) }, done:'Horas disponíveis guardadas.'}); return }
  var viz=evs.slice(Math.max(0,i-3), i+5).filter(function(x){ return x.maq===e.maq });
  var ctx='<div class="tw"><table class="t"><thead><tr><th>Hora</th><th>Evento</th><th>Motivo</th><th>Operador</th><th>OF</th><th class="n">Qtd saída</th></tr></thead><tbody>'+viz.map(function(x){ return '<tr'+(x.k===e.k?' class="kv-sel"':'')+'><td class="mono small">'+fdt(K.ymd(x.s))+' '+K.hm(x.s)+'</td><td>'+esc(x.evNome)+'</td><td class="small">'+esc(x.motNome||'')+'</td><td class="small">'+esc(nomeOp(x.op, x.opNum))+'</td><td class="mono small">'+esc(x.of)+'</td><td class="n">'+fmt(x.qOut,0)+'</td></tr>' }).join('')+'</tbody></table></div>';
  var f=[{k:'_c',t:'html',html:'<div class="small"><b>'+esc(o.regraNome)+'.</b> '+esc(o.motivo)+'</div><div class="small kv-a"><b>O que fazer:</b> '+esc(o.acao)+'</div>'+ctx}], vals={};
  if(o.campo==='fim'){ var sg=o.sugestao||K.limitesTurno(o.dia,o.turno).fim; f.push({k:'data',l:'Data de fim',t:'date',req:1},{k:'hora',l:'Hora de fim',t:'time',req:1,help:'Sugerido: '+(o.sugestaoTxt||'')+'. Confirme com o operador ou o registo de turno.'});
    vals={data:K.ymd(sg), hora:K.hm(sg)} }
  else if(o.campo==='motivo'){ var MOT=motivosConhecidos(evs); f.push({k:'mot',l:'Motivo da paragem',t:'select',req:1,o:MOT}); if(o.sugestao) vals={mot:o.sugestao} }
  else if(o.campo==='qOutOF'){ f.push({k:'q',l:'Quantidade total das '+(o.nPaletes||1)+' palete(s) a 0',t:'number',req:1,help:(o.sugestao? 'Sugestão: '+o.sugestaoTxt+'. ' : '')+(o.estimativa? 'Estimativa pelo peso consumido: faltam ≈ '+o.estimativa+'.' : '')}); vals={q:o.sugestao||''} }
  else if(o.campo==='qDiv'){ f.push({k:'d',l:'Dividir a quantidade das '+(o.nPaletes||1)+' palete(s) por (n.º de poses)',t:'number',req:1,help:'Sugestão: '+(o.sugestaoTxt||'')+'.'}); vals={d:o.sugestao||''} }
  else if(o.campo==='op'){ var nomesOp=A.operadores().map(function(x){ return x.nome }); if(o.sugestao && nomesOp.indexOf(o.sugestao)<0) nomesOp.unshift(o.sugestao); evs.forEach(function(x){ if(x.maq===e.maq && x.op && nomesOp.indexOf(x.op)<0) nomesOp.push(x.op) });
    f.push({k:'op',l:'Operador'+(o.ks&&o.ks.length>1? ' ('+o.ks.length+' registos)' : ''),t:'select',req:1,o:nomesOp.map(function(n){ return [n,n] })}); vals={op:o.sugestao||''} }
  else if(o.campo==='anular'){ f.push({k:'conf',l:'Confirmo que este registo é repetido e não deve contar',t:'check'}) }
  else if(o.campo==='refeicao'){ f.push({k:'min',l:'Minutos de refeição a descontar',t:'number',req:1,help:'Por defeito '+K.REFEICAO_MIN+' min por turno.'}); vals={min:K.REFEICAO_MIN} }
  f.push({k:'nota',l:'Nota (opcional)',t:'textarea',rows:2,full:1});
  A.openForm({title:'Corrigir registo · '+K.maqInfo(o.maq).nome+' · '+fdt(o.dia)+' '+(o.hora||''), fields:f, values:vals, ok:'Guardar correção', done:'Correção guardada. Indicadores atualizados.',
    after:function(box){ if(o.campo!=='anular'){ var b=document.createElement('button'); b.type='button'; b.className='btn ghost'; b.textContent='O valor do SAP está certo'; b.onclick=async function(){ b.disabled=true;
      try{ await guardarCorr(o, e, {valor:o.valorNum!=null? o.valorNum : o.valor, valorTxt:'(confirmado o valor do SAP)', confirmado:true}); A.closeModal(); A.toast('Confirmado. Ocorrência resolvida.') }catch(err){ b.disabled=false; A.toast('Não foi possível guardar.') } };
      box.querySelector('.foot').insertBefore(b, $('fcancel')) } },
    validate:function(v){ if(o.campo==='qOutOF' && !(+v.q>0)) return 'Quantidade inválida.'; if(o.campo==='qDiv' && !(+v.d>=2 && +v.d<=40)) return 'Entre 2 e 40 poses.'; if(o.campo==='refeicao' && !(+v.min>0 && +v.min<=60)) return 'Entre 1 e 60 minutos.'; if(o.campo==='fim'){ var s=K.segDe(v.data, v.hora+':00'); if(s==null) return 'Data/hora inválida.'; if(s<=e.s) return 'A hora de fim tem de ser depois do início ('+K.hm(e.s)+').'; if((s-e.s)/3600>14) return 'Mais de 14 h depois do início: confirme a data.' }
      if(o.campo==='anular' && !v.conf) return 'Confirme que o registo é repetido.' },
    submit:function(v){ var x={nota:v.nota||''};
      if(o.campo==='fim'){ var s=K.segDe(v.data, v.hora+':00'); x.valor=s; x.valorTxt=fdt(v.data)+' '+v.hora+' ('+K.fmtH((s-e.s)/3600)+')' }
      else if(o.campo==='motivo'){ x.valor=v.mot; x.nome=(motivosConhecidos(evs).filter(function(m){ return m[0]===v.mot })[0]||[])[1]||v.mot; x.valorTxt=x.nome }
      else if(o.campo==='op'){ x.valor=v.op; x.valorTxt=v.op; x.ks=o.ks||null } else if(o.campo==='anular'){ x.valor='1'; x.valorTxt='anulado' }
      else if(o.campo==='qOutOF'){ x.valor=+v.q; x.valorTxt=fmt(+v.q,0)+' (total das paletes a 0)'; x.ks=o.ks||null }
      else if(o.campo==='qDiv'){ x.valor=Math.round(+v.d); x.valorTxt='quantidades ÷ '+Math.round(+v.d)+' (unidades → folhas)'; x.ks=o.ks||null }
      else if(o.campo==='refeicao'){ var mn=Math.max(0,Math.min(60,+v.min||0)); x.valor=mn; x.valorTxt=mn+' min de refeição' }
      return guardarCorr(o, e, x) }});
}
function motivosConhecidos(evs){ var o={}; evs.forEach(function(e){ if(e.mot) o[e.mot]=e.motNome }); Object.keys(K.TIPO_MOT).forEach(function(z){ if(!o[z]) o[z]=z });
  return Object.keys(o).sort(function(a,b){ return o[a]<o[b]?-1:1 }).map(function(z){ return [z, o[z]+' ('+z+')'] }) }
async function guardarCorr(o, e, x){ var wk=K.semanaDaChave(o.k)||wkDe(o.dia);
  await A.add('kpi_corr', Object.assign({k:o.k, campo:o.campo, original:o.valorNum!=null? o.valorNum : o.valor, originalTxt:o.valor, regra:o.regra, wk:wk, maq:o.maq, dia:o.dia, turno:o.turno, op:e.op||'', of:e.of||'',
    por:S.uid||'', porNome:S.names[S.uid]||'', em:A.nowIso(), estado:'ativa', periodo:wk}, x));
  await new Promise(function(r){ setTimeout(r, 60) });   /* a correção nova chega à lista viva */
  await recalcular(wk); var a=wkAnt(wk); MEM.val[wk]=null; await validarSemana(wk); if(a) MEM.val[a]=null;
}

/* =====================================================================
   3) PAINEL INTERATIVO
   ===================================================================== */
var DIM={
  maq:{l:'Máquina', v:function(f){ return f.maq }, n:function(v){ return K.maqInfo(v).nome }, prox:'op'},
  setor:{l:'Setor', v:function(f){ return K.maqInfo(f.maq).setor }, prox:'maq'},
  op:{l:'Operador', v:function(f){ return nomeOp(f.op, f.opNum)||'(sem operador)' }, prox:'maq'},
  cli:{l:'Cliente', v:function(f){ return nomeCli(f.cli)||'(sem cliente)' }, prox:'cort'},
  cort:{l:'Cortante', v:function(f){ return f.cort||'(sem cortante)' }, prox:'op'},
  mat:{l:'Material', v:function(f){ return f.matNome||f.mat||'–' }, prox:'of'},
  of:{l:'OF', v:function(f){ return f.of||'–' }, prox:null},
  cart:{l:'Cartolina', v:function(f){ return f.cart||'–' }, prox:'maq'},
  sem:{l:'Semana', v:function(f){ return WK(f.anoSem,f.sem) }, n:function(v){ return 'S'+v.slice(6)+' · '+v.slice(0,4) }, prox:'maq'},
  mes:{l:'Mês', v:function(f){ return f.ano+'-'+pad(f.mes) }, n:function(v){ return ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'][+v.slice(5)-1]+' '+v.slice(0,4) }, prox:'sem'},
  dia:{l:'Dia', v:function(f){ return f.dia }, n:fdt, prox:'turno'},
  turno:{l:'Turno', v:function(f){ return f.turno }, n:function(v){ return TN[v]||v }, prox:'op'}};
var IND=[
  ['hDisp','Horas disponíveis',0,'h'],['ht','Horas trabalhadas',0,'h'],['tiragem','Tiragem',0,''],['obj','Objetivo',0,''],['uptime','Uptime',0,'/h'],['desvio','Desvio',1,'%'],
  ['velocidade','Velocidade',0,'/h'],['tms','TMS (min)',0,''],['entradas','N.º entradas',0,''],['lote','Lote médio',0,''],['hParagem','Horas paragem',0,'h'],
  ['hParNProg','Paragem não prog.',0,'h'],['hAvaria','Horas avaria',0,'h'],['hParProg','Paragem programada',0,'h'],['hManut','Horas manutenção',0,'h']];
/* tabela dinâmica: rows = campos ligados em "Ver por", pela ordem dos cliques (P.g = o primeiro); sem nenhum ligado = Máquina */var P={ano:null, per:'sem', mes:null, sem:null, f:{}, g:'maq', rows:['maq'], ind:'uptime', vista:'tabela', reg:null};var ORDEM='tiragem';   /* campos sem ordem natural (cliente, cortante…): da maior para a menor tiragem */
var CARR={a:null, ok:false, err:''};
function anosDisp(){ var o={}; idx().forEach(function(x){ o[x.ano]=1 }); return Object.keys(o).map(Number).sort() }
async function carregarAno(ano){ CARR={a:ano, ok:false}; var semAno=function(){ return idx().filter(function(x){ return x.ano===ano || x.ano===ano+1 && x.sem===1 }) }, L=semAno(), F=[];
  /* ao abrir o FLOW já neste ecrã, o índice das semanas (kpi_idx) pode ainda não ter chegado: espera por ele (até 10 s) em vez de guardar o ano vazio */
  for(var t=0; !L.length && t<40; t++){ await new Promise(function(r){ setTimeout(r, 250) }); L=semAno() }
  for(var i=0;i<L.length;i+=6){ var r=await Promise.all(L.slice(i,i+6).map(function(x){ return factosSemana(x.id) })); r.forEach(function(f){ F=F.concat(f) }) }
  CARR={a:ano, ok:true, F:F.filter(function(f){ return f.ano===ano || f.anoSem===ano })}; A.render() }
function vfmt(k, v){ if(v==null || !isFinite(v)) return '–'; if(k==='desvio') return (v>0?'+':'')+fmt(v*100,1)+'%'; return fmt(v, 0) }
function noPeriodo(f){ if(P.per==='ano') return f.ano===P.ano; if(P.per==='mes') return f.ano===P.ano && f.mes===P.mes; return f.anoSem===P.ano && f.sem===P.sem }
function passaFiltros(f, menos){ return Object.keys(P.f).every(function(d){ if(d===menos) return true; var l=P.f[d]; return !l || !l.length || l.indexOf(DIM[d].v(f))>=0 }) }
/* horas disponíveis só fazem sentido por máquina/setor/tempo e sem filtros de operador, cliente, etc. */
var DIM_HD={maq:1, setor:1, sem:1, mes:1, dia:1, turno:1};
function hdisp(grupoDe){ var ok=P.rows.every(function(k){ return DIM_HD[k] }) && Object.keys(P.f).every(function(d){ return !P.f[d].length || DIM_HD[d] }); if(!ok) return null;
  var o={}; horasLista().forEach(function(h){ var wd=h.turno==='N'? K.ymd(K.segDe(h.data,0)+86400) : h.data, p=K.periodo(K.segDe(h.data,0)), ws=K.periodo(K.segDe(wd,0));
    /* semana das horas disponíveis: o turno da noite de domingo conta na semana seguinte (como o ficheiro "Horas Disponiveis") */
    var f={maq:h.maq, ano:p.ano, mes:p.mes, anoSem:ws.anoSem, sem:ws.sem, dia:h.data, turno:h.turno};
    if(!(P.per==='ano'? f.ano===P.ano : P.per==='mes'? (f.ano===P.ano && f.mes===P.mes) : (f.anoSem===P.ano && f.sem===P.sem))) return;
    if(!passaFiltros(f)) return; var g=grupoDe(f); o[g]=(o[g]||0)+h.disp });
  return o }
function grupos(){
  var F=CARR.F.filter(function(f){ return noPeriodo(f) && passaFiltros(f) }), d=DIM[P.g], G={}, ob=objMap(P.ano);
  F.forEach(function(f){ var k=d.v(f); (G[k]=G[k]||[]).push(f) });
  var hd=hdisp(function(f){ return d.v(f) });
  var rows=Object.keys(G).map(function(k){ var t=K.somar(G[k], ob), ind=K.indicadores(t, hd? hd[k]||0 : null); return {id:k, nome:d.n? d.n(k) : k, ind:ind, n:G[k].length, corr:t.nCorr} });
  var tot=K.indicadores(K.somar(F, ob), hd? Object.keys(hd).reduce(function(s,k){ return s+hd[k] },0) : null);
  return {rows:rows.sort(ordemDe(P.g, P.ind)), tot:tot, F:F};
}
/* ordem das linhas: tempo por ordem, máquinas pela ordem da fábrica, o resto do maior para o menor (ind) */
function ordemDe(dk, ind){ var MQ=K.MAQ.map(function(m){ return m.id });
  return dk==='sem'||dk==='mes'||dk==='dia'||dk==='turno'? function(a,b){ return a.id<b.id?-1:1 } : dk==='maq'? function(a,b){ return MQ.indexOf(a.id)-MQ.indexOf(b.id) } : function(a,b){ return (b.ind[ind]||0)-(a.ind[ind]||0) } }
/* texto das correções feitas aos registos de uma linha (balão ao passar o rato em "corrigido") */
function corrTxt(Fs){ if(!Fs || !Fs.length) return 'Inclui valores corrigidos na FLOW';
  var ch={}; Fs.forEach(function(f){ if(f.nCorr) ch[f.maq+'|'+f.dia+'|'+f.turno]=1 });
  var L=A.list('kpi_corr').filter(function(c){ return c.estado!=='anulada' && ch[c.maq+'|'+c.dia+'|'+c.turno] && (!c.of || Fs.some(function(f){ return String(f.of)===String(c.of) })) });
  if(!L.length) return 'Inclui valores corrigidos na FLOW';
  var v=function(c, o){ var x=o? (c.originalTxt!=null? c.originalTxt : c.original) : (c.valorTxt!=null? c.valorTxt : c.valor); return x==null||x===''? '–' : String(x) };
  return 'Correções:\n'+L.slice(0,12).map(function(c){ return '• '+(c.campo||'')+': '+v(c,1)+' → '+v(c)+' ('+[c.maq, c.dia? c.dia.split('-').reverse().join('/') : '', c.turno, c.of? 'OF '+c.of : ''].filter(Boolean).join(' · ')+(c.porNome? ', '+c.porNome : '')+')' }).join('\n')+(L.length>12? '\n… e mais '+(L.length-12) : '') }
/* tabela dinâmica (como no Excel / Power BI): um nível por campo em P.rows, com subtotal em cada nível acima do último */
var SEP='\u0001';
function pivot(){
  var F=CARR.F.filter(function(f){ return noPeriodo(f) && passaFiltros(f) }), ob=objMap(P.ano), R=P.rows, out=[];
  var hds=R.map(function(_, L){ return hdisp(function(f){ return R.slice(0,L+1).map(function(k){ return DIM[k].v(f) }).join(SEP) }) });
  (function nivel(Fs, L, path){ var dk=R[L], d=DIM[dk], G={}; Fs.forEach(function(f){ var k=d.v(f); (G[k]=G[k]||[]).push(f) });
    Object.keys(G).map(function(k){ var p=path.concat([k]), t=K.somar(G[k], ob), hd=hds[L]; return {id:k, nome:d.n? d.n(k) : k, path:p, F:G[k], ind:Object.assign(K.indicadores(t, hd? hd[p.join(SEP)]||0 : null), tir3B(G[k])), corr:t.nCorr} })
      .sort(ordemDe(dk, ORDEM)).forEach(function(x){ out.push({id:'p'+out.length, nome:x.nome, nivel:L, path:x.path, ind:x.ind, corr:x.corr, F:x.corr? x.F : null, folha:L===R.length-1}); if(L<R.length-1) nivel(x.F, L+1, x.path) });
  })(F, 0, []);
  var hd0=hds[0], tot=Object.assign(K.indicadores(K.somar(F, ob), hd0? Object.keys(hd0).reduce(function(s,k){ return s+hd0[k] },0) : null), tir3B(F));
  return {rows:out, tot:tot, F:F};
}
/* R908 e B145 (S6): 1 folha = 2 folhas 3B (fator3B em kpi-core, como o TOTAL 3B do relatório).
   Em destaque a tiragem em folhas 3B (a dobrar); por baixo, a cinzento, as folhas reais. O uptime continua com as folhas reais. */
function tir3B(F){ var r=0, b=0; F.forEach(function(f){ var q=+f.qOut||0, k=K.maqInfo(f.maq).fator3B||1; r+=q; b+=q*k }); return {tir3B:b, s6:b>r} }
function tirDestaque(ind){ return ind && ind.s6? ind.tir3B : ind && ind.tiragem }
function txtReal(ind, kpi){ if(!ind || !ind.s6) return ''; var t=fmt(ind.tiragem,0)+' folhas reais'+(Math.round(ind.tir3B)===Math.round((ind.tiragem||0)*2)? ' (3B = ×2)' : ' (S6 a dobrar)');
  return kpi? t : '<div class="small muted kp-3b" title="R908 e B145 (S6): cada folha conta como 2 folhas 3B">'+t+'</div>' }
function nomePath(path){ return path.map(function(v,i){ var d=DIM[P.rows[i]]; return d.n? d.n(v) : v }).join(' › ') }
function provisorio(){ var wks=idx().filter(function(x){ if(!x.pend) return false; if(P.per==='ano') return x.ano===P.ano; if(P.per==='sem') return x.ano===P.ano && x.sem===P.sem;
  return CARR.F && CARR.F.some(function(f){ return f.ano===P.ano && f.mes===P.mes && f.anoSem===x.ano && f.sem===x.sem }) });
  if(!wks.length) return ''; var af={}; wks.forEach(function(x){ (x.afeta||[]).forEach(function(a){ af[a]=1 }) });
  return '<div class="banner warn"><b>Valores provisórios.</b> '+wks.reduce(function(s,x){ return s+x.pend },0)+' ocorrências por resolver em '+esc(wks.map(function(x){ return x.id }).join(', '))+'. Afetam: '+esc(Object.keys(af).join(', '))+'. <a href="#kpi-sap">Resolver</a></div>' }
A.register('kpi',{
  html:function(){
    var anos=anosDisp(); if(!anos.length) return A.head({c:C, mod:'Indicadores', title:'Indicadores de produção'})+'<div class="empty">Ainda não há dados do SAP. <a href="#kpi-sap">Importar o Excel do SAP</a>.</div>';
    if(!P.ano || anos.indexOf(P.ano)<0) P.ano=anos[anos.length-1];
    if(CARR.a!==P.ano){ carregarAno(P.ano).catch(function(e){ CARR={a:P.ano, ok:true, F:[], err:'Não foi possível carregar os dados.'}; A.render() }); return A.head({c:C, mod:'Indicadores', title:'Indicadores de produção'})+'<div class="empty">A carregar '+P.ano+'…</div>' }
    if(!CARR.ok) return A.head({c:C, mod:'Indicadores', title:'Indicadores de produção'})+'<div class="empty">A carregar '+P.ano+'…</div>';
    var sems={}, meses={}; CARR.F.forEach(function(f){ if(f.anoSem===P.ano) sems[f.sem]=1; if(f.ano===P.ano) meses[f.mes]=1 });
    var SL=Object.keys(sems).map(Number).sort(function(a,b){ return a-b }), ML=Object.keys(meses).map(Number).sort(function(a,b){ return a-b });
    if(!P.sem || SL.indexOf(P.sem)<0) P.sem=SL[SL.length-1]; if(!P.mes || ML.indexOf(P.mes)<0) P.mes=ML[ML.length-1];
    P.g=P.rows[0];
    var G=grupos(), PV=pivot(), d=DIM[P.g], ativos=Object.keys(P.f).filter(function(k){ return P.f[k]&&P.f[k].length });
    var vals=function(dk){ var o={}; CARR.F.filter(function(f){ return noPeriodo(f) && passaFiltros(f, dk) }).forEach(function(f){ o[DIM[dk].v(f)]=1 }); return Object.keys(o).sort() };
    var objU=G.tot.obj;
    S._kpPV=PV;
    /* números-chave: por omissão só a Impressão (a tabela mostra todas as máquinas); com filtro de setor ou máquina, seguem o filtro */
    var soImp=!(P.f.setor&&P.f.setor.length) && !(P.f.maq&&P.f.maq.length), FI=soImp? PV.F.filter(function(f){ return K.maqInfo(f.maq).setor==='Impressão' }) : PV.F;
    var TI=Object.assign(K.indicadores(K.somar(FI, objMap(P.ano)), null), tir3B(FI));
    var tabela=A.table(PV.rows.concat([{id:'__tot', nome:'Total', ind:PV.tot, tot:1}]),[{l:P.rows.map(function(k){ return DIM[k].l }).join(' › '),v:function(x){ if(x.tot) return '<b>Total</b>';
        var t=esc(x.nome)+(x.corr?' <span class="pill info kp-corr" title="'+esc(corrTxt(x.F))+'">corrigido</span>':''); return '<span class="kp-pvn" style="padding-left:'+(x.nivel*18)+'px">'+(x.folha? (P.rows.length>1? t : '<b>'+t+'</b>') : '<b>'+t+'</b>')+'</span>' }}]
      .concat(IND.filter(function(i){ return i[0]!=='hDisp' || PV.tot.hDisp!=null }).map(function(i){ return {l:i[1], n:1, v:function(x){ var v=x.ind[i[0]], c='';
        /* menos de 15 min trabalhados (ex.: OF registada no SAP em 1–2 min, a tiragem saiu junto com outra OF): uptime e velocidade sem sentido */
        if((i[0]==='uptime' || i[0]==='desvio' || i[0]==='velocidade') && !x.tot && (x.ind.ht||0)<0.25 && v) return '<span class="mono muted" title="Menos de 15 min trabalhados: a tiragem foi registada sem o tempo (OF lançada no SAP junto com outra). Não se calcula.">–</span>';
        var sm={verde:'ok', amarelo:'warn', vermelho:'bad'}[K.semaforo(x.ind.uptime, x.ind.obj)]; if((i[0]==='uptime' || i[0]==='desvio') && sm) c=sm;
        if(i[0]==='tiragem') return '<span class="mono">'+vfmt('tiragem', tirDestaque(x.ind))+'</span>'+txtReal(x.ind);
        return '<span class="mono'+(c?' kp-'+c:'')+'">'+vfmt(i[0], v)+'</span>' }} }))
      .concat([{l:'',v:function(x){ return x.tot? '' : '<button class="btn sm ghost" data-kreg="'+esc(x.id)+'" title="Ver os registos">Registos</button>' }}]),{click:1, max:1500});
    var grafico='<div class="panel">'+Charts.hbars({rows:G.rows.map(function(x){ var v=x.ind[P.ind]; return {l:x.nome, v:P.ind==='desvio'? (v||0)*100 : v||0, c:P.ind==='uptime'? ({verde:'var(--st-good)', amarelo:'var(--st-warn)', vermelho:'var(--st-crit)'}[K.semaforo(v, x.ind.obj)]||null) : null} }),
      unit:P.ind==='desvio'?'%':'', dec:0, empty:'Sem valores para este indicador.'})+'</div>';
    return A.head({c:C, mod:'Indicadores', title:'Indicadores de produção', p:'Tabela dinâmica: arraste os campos para Linhas, Valores ou Filtros, por baixo da tabela. Clique numa linha para descer ao detalhe; "Registos" mostra as linhas da tabela-mãe que compõem o valor.',
        acts:'<a class="btn ghost" href="#kpi-def">Como se calcula</a><a class="btn ghost" href="#kpi-lote">Lote médio e entradas</a><a class="btn ghost" href="#kpi-chapas">Consumo de chapas</a>'+(S.admin?'<button class="btn" id="kpObj">Objetivos</button>':'')+'<button class="btn primary" id="kpPdf">PDF de produção</button>'})+(Object.keys(objMap(P.ano)).some(function(k){ return objMap(P.ano)[k]>0 })? '' : '<div class="banner">Ainda sem objetivos por máquina para '+P.ano+': o Desvio e o Objetivo ficam vazios. '+(S.admin?'Carregue em "Objetivos".':'Peça ao responsável do FLOW.')+'</div>')+
      provisorio()+
      '<div class="filters kp-bar">'+
        '<select id="kpAno">'+anos.map(function(a){ return '<option'+(a===P.ano?' selected':'')+'>'+a+'</option>' }).join('')+'</select>'+
        '<div class="kp-seg">'+[['ano','Ano'],['mes','Mês'],['sem','Semana']].map(function(x){ return '<button type="button" class="'+(P.per===x[0]?'on':'')+'" data-kper="'+x[0]+'">'+x[1]+'</button>' }).join('')+'</div>'+
        (P.per==='mes'? '<select id="kpMes">'+ML.map(function(m){ return '<option value="'+m+'"'+(m===P.mes?' selected':'')+'>'+DIM.mes.n(P.ano+'-'+pad(m))+'</option>' }).join('')+'</select>' : '')+
        (P.per==='sem'? '<select id="kpSem">'+SL.map(function(s){ return '<option value="'+s+'"'+(s===P.sem?' selected':'')+'>Semana '+s+'</option>' }).join('')+'</select>' : '')+
        '<label class="small">Filtrar <select id="kpFd"><option value="">+ filtro…</option>'+Object.keys(DIM).filter(function(k){ return k!=='sem'&&k!=='mes' || P.per==='ano' }).map(function(k){ return '<option value="'+k+'">'+DIM[k].l+'</option>' }).join('')+'</select></label>'+
        '<div class="kp-seg">'+[['tabela','Tabela'],['grafico','Gráfico']].map(function(x){ return '<button type="button" class="'+(P.vista===x[0]?'on':'')+'" data-kvis="'+x[0]+'">'+x[1]+'</button>' }).join('')+'</div>'+
        (P.vista==='grafico'? '<select id="kpInd">'+IND.map(function(i){ return '<option value="'+i[0]+'"'+(i[0]===P.ind?' selected':'')+'>'+i[1]+'</option>' }).join('')+'</select>' : '')+
      '</div>'+
      /* "Ver por": cada clique liga um campo (a tabela abre por ele, dentro dos já ligados); outro clique desliga */
      '<div class="chips kp-ver"><span class="small muted">Ver por</span>'+['maq','setor','op','cli','cort','of','mat','cart','sem','mes','dia','turno'].map(function(k){ var i=P.rows.indexOf(k);
        var fl=(P.f[k]||[]).length, fn=fl===1? (DIM[k].n? DIM[k].n(P.f[k][0]) : P.f[k][0]) : fl? fl+' selecionados' : '';
        return '<span class="kp-vb'+(fl?' filt':'')+'" data-kdd="'+k+'"><button type="button" class="chip'+(i>=0?' on':'')+'" data-kver="'+k+'" aria-pressed="'+(i>=0)+'">'+(i>=0&&P.rows.length>1?'<small>'+(i+1)+'</small>':'')+esc(DIM[k].l)+(fn?' <em>· '+esc(String(fn).slice(0,24))+'</em>':'')+'</button>'+
          '<button type="button" class="kp-dda" data-kdda="'+k+'" title="Escolher '+esc(DIM[k].l.toLowerCase())+'" aria-label="Escolher '+esc(DIM[k].l.toLowerCase())+'">▾</button></span>' }).join('')+'</div>'+
      '<div class="chips kp-chips">'+(ativos.length? ativos.map(function(k){ return P.f[k].map(function(v){ return '<span class="chip on">'+esc(DIM[k].l)+': '+esc(DIM[k].n? DIM[k].n(v) : v)+' <button type="button" data-kfx="'+k+'|'+esc(v)+'" title="Tirar filtro">×</button></span>' }).join('') }).join('')+'<button type="button" class="btn sm ghost" id="kpReset">Repor filtros</button>' : '<span class="small muted">Sem filtros: '+esc(P.per==='ano'? 'ano '+P.ano : P.per==='mes'? DIM.mes.n(P.ano+'-'+pad(P.mes)) : 'semana '+P.sem+' de '+P.ano)+', todas as máquinas.</span>')+'</div>'+
      '<div id="kpFv"></div>'+
      (soImp? '<p class="small muted kp-tit">Números-chave da <b>Impressão</b> · '+esc(P.per==='ano'? 'ano '+P.ano : P.per==='mes'? DIM.mes.n(P.ano+'-'+pad(P.mes)) : 'semana '+P.sem+' de '+P.ano)+'. Filtre por setor ou máquina para mudar.</p>' : '')+
      A.kpis([{v:vfmt('ht',TI.ht)+' h',l:'Horas trabalhadas'},{v:vfmt('tiragem',tirDestaque(TI)),l:TI.s6?'Tiragem (folhas 3B)':'Tiragem',s:txtReal(TI,1)},{v:vfmt('uptime',TI.uptime),l:'Uptime',s:TI.obj? 'objetivo '+fmt(TI.obj,0)+' ('+vfmt('desvio',TI.desvio)+')' : '',cls:TI.desvio!=null? (TI.desvio>=0?'ok':'warn') : ''},
        {v:vfmt('entradas',TI.entradas),l:'N.º entradas',s:'lote médio '+vfmt('lote',TI.lote)},{v:vfmt('hParagem',TI.hParagem)+' h',l:'Horas de paragem',s:vfmt('hAvaria',TI.hAvaria)+' h de avaria'}])+
      (P.vista==='grafico'? grafico : '<div class="kp-tab"><div class="kp-filtxt small"><b>'+esc(P.per==='ano'? 'Ano '+P.ano : P.per==='mes'? DIM.mes.n(P.ano+'-'+pad(P.mes)) : 'Semana '+P.sem+' de '+P.ano)+'</b> · ver por '+esc(P.rows.map(function(k){ return DIM[k].l }).join(' › '))+
        (ativos.length? ' · filtros: '+ativos.map(function(k){ return '<b>'+esc(DIM[k].l)+'</b> '+esc(P.f[k].map(function(v){ return DIM[k].n? DIM[k].n(v) : v }).join(', ').slice(0,80)) }).join(' · ') : ' · sem filtros')+'</div>'+tabela+'</div>')+
      '<p class="small muted">Rácios (Uptime, Velocidade, TMS, Lote, Objetivo) recalculados a partir dos totais de cada linha, nunca como média de médias. Objetivo de um grupo = média dos objetivos das máquinas pesada pelas horas trabalhadas.'+(G.tot.hDisp==null?' Horas disponíveis só aparecem por máquina, setor ou tempo, sem filtros de operador, cliente, cortante, OF ou cartolina.':'')+'</p>';
  },
  bind:function(r){
    var re=function(){ A.render() };
    if($('kpAno')) $('kpAno').onchange=function(){ P.ano=+this.value; P.f={}; re() };
    r.querySelectorAll('[data-kper]').forEach(function(b){ b.onclick=function(){ P.per=b.dataset.kper; if(P.per!=='ano'){ delete P.f.sem; delete P.f.mes } re() } });
    r.querySelectorAll('[data-kvis]').forEach(function(b){ b.onclick=function(){ P.vista=b.dataset.kvis; re() } });
    if($('kpMes')) $('kpMes').onchange=function(){ P.mes=+this.value; re() };
    if($('kpSem')) $('kpSem').onchange=function(){ P.sem=+this.value; re() };
    if($('kpInd')) $('kpInd').onchange=function(){ P.ind=this.value; re() };
    if($('kpReset')) $('kpReset').onclick=function(){ P.f={}; re() };
    r.querySelectorAll('[data-kfx]').forEach(function(b){ b.onclick=function(){ var p=b.dataset.kfx.split('|'), k=p[0], v=p.slice(1).join('|'); P.f[k]=(P.f[k]||[]).filter(function(x){ return x!==v }); re() } });
    var abrirFiltro=function(dk){ var o={}; CARR.F.filter(function(f){ return noPeriodo(f) && passaFiltros(f, dk) }).forEach(function(f){ o[DIM[dk].v(f)]=1 });
      var vs=Object.keys(o).sort(), cur=P.f[dk]||[];
      $('kpFv').innerHTML='<div class="panel kp-fv"><div class="filters" style="margin:0"><b>'+esc(DIM[dk].l)+'</b><input type="search" id="kpFq" placeholder="Procurar…"><button class="btn sm" id="kpFok">Aplicar</button><button class="btn sm ghost" id="kpFx">Fechar</button></div><div class="chips" id="kpFl">'+
        vs.slice(0,400).map(function(v){ return '<label class="chip'+(cur.indexOf(v)>=0?' on':'')+'"><input type="checkbox" value="'+esc(v)+'"'+(cur.indexOf(v)>=0?' checked':'')+'>'+esc(DIM[dk].n? DIM[dk].n(v) : v)+'</label>' }).join('')+'</div></div>';
      $('kpFq').oninput=function(){ var q=A.norm? A.norm(this.value) : this.value.toLowerCase(); $('kpFl').querySelectorAll('label').forEach(function(l){ l.hidden=q && (A.norm? A.norm(l.textContent) : l.textContent.toLowerCase()).indexOf(q)<0 }) };
      $('kpFl').querySelectorAll('input').forEach(function(i){ i.onchange=function(){ i.parentNode.classList.toggle('on', i.checked) } });
      $('kpFx').onclick=function(){ $('kpFv').innerHTML=''; $('kpFd').value='' };
      $('kpFok').onclick=function(){ P.f[dk]=[].filter.call($('kpFl').querySelectorAll('input'),function(i){ return i.checked }).map(function(i){ return i.value }); re() };
      $('kpFv').scrollIntoView({block:'nearest'}) };
    if($('kpFd')) $('kpFd').onchange=function(){ if(this.value) abrirFiltro(this.value) };
    r.querySelectorAll('[data-kver]').forEach(function(b){ b.onclick=function(){ var k=b.dataset.kver;
      P.rows=P.rows.indexOf(k)>=0? P.rows.filter(function(x){ return x!==k }) : P.rows.concat([k]); if(!P.rows.length) P.rows=['maq']; re() } });
    /* menu de cada botão (cursor por cima, ou ▾ no telemóvel): escolher os valores desse campo; cada marca filtra logo a tabela */
    var ddT=null, ddFecha=function(){ r.querySelectorAll('.kp-dd').forEach(function(d){ d.remove() }); S._kpDD=null };
    var ddAbre=function(w){ clearTimeout(ddT); var dk=w.dataset.kdd; if(w.querySelector('.kp-dd')) return; ddFecha(); S._kpDD=dk;
      var o={}; CARR.F.filter(function(f){ return noPeriodo(f) && passaFiltros(f, dk) }).forEach(function(f){ o[DIM[dk].v(f)]=1 });
      var cur=P.f[dk]||[], MQ=K.MAQ.map(function(m){ return m.id }), vs=Object.keys(o).concat(cur.filter(function(v){ return !o[v] }));
      vs.sort(dk==='maq'? function(a,b){ return MQ.indexOf(a)-MQ.indexOf(b) } : function(a,b){ return a<b?-1:a>b?1:0 });
      var nm=function(v){ return DIM[dk].n? DIM[dk].n(v) : v }, q=S._kpDDq||'';
      w.insertAdjacentHTML('beforeend','<div class="kp-dd" role="dialog" aria-label="'+esc(DIM[dk].l)+'">'+(vs.length>8?'<input type="search" placeholder="Procurar '+esc(DIM[dk].l.toLowerCase())+'…" value="'+esc(q)+'">':'')+
        '<div class="kp-ddl">'+vs.slice(0,400).map(function(v){ var on=cur.indexOf(v)>=0; return '<label class="'+(on?'on':'')+'"><input type="checkbox" value="'+esc(v)+'"'+(on?' checked':'')+'>'+esc(nm(v))+'</label>' }).join('')+(vs.length>400?'<p class="small muted">Mostra 400 de '+vs.length+': procure para ver os outros.</p>':'')+(vs.length?'':'<p class="small muted">Sem valores no período.</p>')+'</div>'+
        (cur.length?'<button type="button" class="btn sm ghost" data-ddx>Mostrar todos</button>':'')+'</div>');
      var dd=w.querySelector('.kp-dd'), inp=dd.querySelector('input[type=search]');
      var filtra=function(){ var t=A.norm? A.norm(inp.value) : inp.value.toLowerCase(); S._kpDDq=inp.value; dd.querySelectorAll('.kp-ddl label').forEach(function(l){ l.hidden=t && (A.norm? A.norm(l.textContent) : l.textContent.toLowerCase()).indexOf(t)<0 }) };
      if(inp){ inp.oninput=filtra; if(q) filtra(); setTimeout(function(){ inp.focus() },0) }
      dd.querySelectorAll('.kp-ddl input').forEach(function(c){ c.onchange=function(){ P.f[dk]=[].filter.call(dd.querySelectorAll('.kp-ddl input'),function(x){ return x.checked }).map(function(x){ return x.value }); if(!P.f[dk].length) delete P.f[dk]; re() } });
      if(dd.querySelector('[data-ddx]')) dd.querySelector('[data-ddx]').onclick=function(){ delete P.f[dk]; S._kpDDq=''; re() } };
    r.querySelectorAll('[data-kdd]').forEach(function(w){
      /* o menu aberto não fecha por o cursor passar por cima de outro botão a caminho da lista (análise de 15/12/2026) */
      var emMenu=function(){ var d=document.querySelector('.kp-dd'); return !!(d && d.matches(':hover')) };
      w.addEventListener('mouseenter',function(){ if(!matchMedia('(hover:hover)').matches) return; clearTimeout(ddT); var outro=document.querySelector('.kp-dd');
        ddT=setTimeout(function(){ if(emMenu() && !w.querySelector('.kp-dd')) return; ddAbre(w) }, outro? 500 : 200) });
      w.addEventListener('mouseleave',function(){ clearTimeout(ddT); if(document.activeElement && w.contains(document.activeElement) && document.activeElement.type==='search' && document.activeElement.value) return; ddT=setTimeout(function(){ if(!w.matches(':hover') && !emMenu()){ ddFecha(); S._kpDDq='' } },700) }) });
    r.querySelectorAll('[data-kdda]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); var w=b.closest('[data-kdd]'); if(w.querySelector('.kp-dd')){ ddFecha(); S._kpDDq='' } else ddAbre(w) } });
    /* depois de marcar, o menu continua aberto onde estava */
    if(S._kpDD){ var w0=r.querySelector('[data-kdd="'+S._kpDD+'"]'); if(w0) ddAbre(w0) }
    if(!S._kpDDdoc){ S._kpDDdoc=1; document.addEventListener('click',function(e){ if(S.route!=='kpi' || !S._kpDD || e.target.closest('[data-kdd]')) return; var m=document.querySelectorAll('.kp-dd'); m.forEach(function(d){ d.remove() }); S._kpDD=null; S._kpDDq='' }) }
    /* tabela dinâmica: largar um campo numa zona. "rows:k" / "vals:k" = já está numa zona (mudar de sítio); "dim:k" / "ind:k" = campo livre */
    /* clique numa linha: filtra por essa linha e desce por outro campo (cortante, operador, OF…), ou mostra os registos */
    A.bindRows(r, function(id){ if(id==='__tot') return; var x=linhaPV(id); if(!x) return; var nome=nomePath(x.path), ult=DIM[P.rows[x.nivel]];
      var ops=['cort','op','of','maq','turno','dia','cli','mat','cart'].filter(function(k){ return P.rows.slice(0,x.nivel+1).indexOf(k)<0 && !(P.f[k]&&P.f[k].length) });
      if(ult.prox && ops.indexOf(ult.prox)>0){ ops.splice(ops.indexOf(ult.prox),1); ops.unshift(ult.prox) }
      A.showModal('<h2>'+esc(nome)+'</h2><p class="muted" style="margin:0">Ver '+esc(nome)+' por:</p><div class="tiles" style="margin-top:10px">'+
        ops.map(function(k){ return '<button class="tile" data-kdes="'+k+'" style="min-height:56px"><b>'+esc(DIM[k].l)+'</b></button>' }).join('')+'<button class="tile" data-kdes="__reg" style="min-height:56px"><b>Registos</b><span class="small muted">linhas da tabela-mãe</span></button></div>'+
        '<div class="foot"><button class="btn" id="kdX">Cancelar</button></div>', function(box){ $('kdX').onclick=A.closeModal;
        box.querySelectorAll('[data-kdes]').forEach(function(b){ b.onclick=function(){ A.closeModal(); var g=b.dataset.kdes; if(g==='__reg') return registos(id);
          x.path.forEach(function(v,i){ P.f[P.rows[i]]=[v] }); P.rows=P.rows.slice(0,x.nivel+1).concat([g]); re() } }) }) });
    r.querySelectorAll('[data-kreg]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); registos(b.dataset.kreg) } });
    fixaCabecalho(r);
    if($('kpPdf')) $('kpPdf').onclick=janelaPdf;
    if($('kpObj')) $('kpObj').onclick=objetivos;
  }
});
/* objetivos por máquina e ano (Fls/h ou Unid/h), em config/kpi.obj[ano] */
function objetivos(){ var ano=P.ano, c=A.cfg('kpi'), cur=((c.obj||{})[ano])||{};
  A.openForm({title:'Objetivos '+ano, intro:'Uptime objetivo de cada máquina, definido no início do ano. Os totais por setor usam a média pesada pelas horas trabalhadas.', values:cur,
    fields:K.MAQ.map(function(m){ return {k:m.id, l:m.nome+' · '+m.setor, t:'number'} }), ok:'Guardar',
    submit:function(v){ var o=Object.assign({}, c.obj||{}), x={}; K.MAQ.forEach(function(m){ if(+v[m.id]>0) x[m.id]=+v[m.id] }); o[ano]=x; return A.put('config','kpi',Object.assign({}, A.clean(c), {obj:o})) }}) }
/* registos que compõem um valor (linhas da tabela-mãe), com as correções assinaladas */
function linhaPV(id){ return ((S._kpPV||{}).rows||[]).filter(function(x){ return x.id===id })[0] }
function registos(id){ var x=linhaPV(id); if(!x) return; var L=S._kpPV.F.filter(function(f){ return x.path.every(function(v,i){ return DIM[P.rows[i]].v(f)===v }) }).sort(function(a,b){ return a.dia<b.dia?-1 : a.dia>b.dia?1 : a.turno<b.turno?-1:1 });
  A.showModal('<h2>'+esc(nomePath(x.path))+'</h2><p class="muted" style="margin:0">'+L.length+' linhas da tabela-mãe (máquina × dia × turno × operador × OF). "corrigido" = inclui valores alterados na FLOW.</p>'+
    A.table(L.map(function(f,i){ return Object.assign({id:String(i)}, f) }),[{l:'Dia',v:function(f){ return '<span class="mono small">'+fdt(f.dia)+'</span><div class="small muted">'+esc((TN[f.turno]||'').split(' ')[0])+'</div>' }},
      {l:'Máquina',v:function(f){ return esc(K.maqInfo(f.maq).nome) }},{l:'Operador',v:function(f){ return '<span class="small">'+esc(nomeOp(f.op, f.opNum)||'–')+'</span>' }},
      {l:'OF',v:function(f){ return '<span class="mono small">'+esc(f.of)+'</span><div class="small muted">'+esc(nomeCli(f.cli))+'</div>' }},{l:'Cortante',v:function(f){ return '<span class="small">'+esc(f.cort||'–')+'</span>' }},
      {l:'Horas trab.',n:1,v:function(f){ return fmt(f.ht,2) }},{l:'Setup',n:1,v:function(f){ return fmt(f.setup,2) }},{l:'Paragens',n:1,v:function(f){ return fmt(f.avaria+f.falta+f.probTroc+f.parNProd+f.parProd+f.manut,2) }},
      {l:'Qtd saída',n:1,v:function(f){ return fmt(f.qOut,0) }},{l:'',v:function(f, i){ if(!f.nCorr) return ''; var L=corrDe(f), ct=L.some(function(c){ return c.contestacao && c.contestacao.estado==='aberta' });
        return '<button type="button" class="pill info kp-corr" data-kcorr="'+L.length+'|'+esc(f.maq+'|'+f.dia+'|'+f.turno+'|'+(f.of||''))+'" title="'+esc(corrTxt([f]))+'\nClique para ver e contestar.">corrigido</button>'+(ct?' <span class="pill warn">contestada</span>':'') }}],{max:600})+
    '<div class="foot"><button class="btn primary" id="krX">Fechar</button></div>', function(){ $('krX').onclick=A.closeModal;
      var m=$('modal'); if(m){ var tw=m.querySelector('.tw'); if(tw) tw.classList.add('kp-regtw') }
      document.querySelectorAll('[data-kcorr]').forEach(function(b){ b.onclick=function(){ var p=b.dataset.kcorr.split('|'); corrDetalhe({maq:p[1], dia:p[2], turno:p[3], of:p[4]}, function(){ registos(id) }) } }) }) }
/* correções (kpi_corr) que tocam um registo da tabela-mãe: mesma máquina, dia e turno (e a OF, se a correção a tiver) */
function corrDe(f){ return A.list('kpi_corr').filter(function(c){ return c.estado!=='anulada' && c.maq===f.maq && c.dia===f.dia && String(c.turno)===String(f.turno) && (!c.of || !f.of || String(c.of)===String(f.of)) })
  .sort(function(a,b){ return (a.em||'')<(b.em||'')?-1:1 }) }
var CAMPO_NOME={fim:'Hora de fim', motivo:'Motivo da paragem', op:'Operador', anular:'Registo repetido anulado', refeicao:'Refeição', qOutOF:'Quantidade das paletes a 0', qDiv:'Quantidade ÷ poses'};
/* ver o que a FLOW corrigiu e contestar (pedido do João, 15/12/2026): quem discorda regista a contestação (ex.: «esta hora não é para
   fechar, é de outro operador»); quem pode corrigir anula a correção ou passa o registo a outro operador */
function corrDetalhe(f, voltar){ var L=corrDe(f), pode=podeEditar();
  var v=function(c, o){ var x=o? (c.originalTxt!=null? c.originalTxt : c.original) : (c.valorTxt!=null? c.valorTxt : c.valor); return x==null||x===''? '–' : String(x) };
  A.showModal('<h2>Correções · '+esc(K.maqInfo(f.maq).nome)+' · '+esc(fdt(f.dia))+' · '+esc(TN[f.turno]||f.turno)+(f.of?' · OF '+esc(f.of):'')+'</h2>'+
    (L.length? L.map(function(c, i){ var ct=c.contestacao;
      return '<div class="kp-cd"><div><b>'+esc(CAMPO_NOME[c.campo]||c.campo||'')+'</b>'+(c.op?' <span class="small muted">· '+esc(c.op)+'</span>':'')+'</div>'+
        '<div class="kp-cdv"><span class="mono">'+esc(v(c,1))+'</span> → <b class="mono">'+esc(v(c))+'</b></div>'+
        '<div class="small" id="kcH'+i+'"></div>'+
        '<div class="small muted">'+esc([c.regra? 'Regra '+c.regra : '', c.porNome, c.em? fdt(c.em.slice(0,10))+' '+c.em.slice(11,16) : ''].filter(Boolean).join(' · '))+(c.nota?'<br>Nota: '+esc(c.nota):'')+'</div>'+
        (ct? '<div class="kp-ct'+(ct.estado==='aberta'?'':' ok')+'"><b>Contestação '+(ct.estado==='aberta'?'em aberto':'resolvida')+':</b> '+esc(ct.tipo||'')+(ct.op?' → '+esc(ct.op):'')+(ct.nota?' · '+esc(ct.nota):'')+
          '<div class="small muted">'+esc((ct.porNome||'')+' · '+(ct.em? fdt(ct.em.slice(0,10)) : ''))+(ct.resposta?'<br>Resposta: '+esc(ct.resposta)+' ('+esc(ct.resPor||'')+')':'')+'</div></div>' : '')+
        '<div class="acts">'+(ct&&ct.estado==='aberta'? '' : '<button class="btn sm" data-cct="'+i+'">Contestar</button>')+
          '<span id="kcS'+i+'"></span>'+(pode? '<button class="btn sm ghost" data-cop="'+i+'">Passar a outro operador</button><button class="btn sm ghost" data-can="'+i+'">Anular correção</button>'+(ct&&ct.estado==='aberta'?'<button class="btn sm primary" data-cres="'+i+'">Marcar resolvida</button>':'') : '')+'</div></div>' }).join('')
      : '<p class="muted">Não encontrei a correção (pode ter sido anulada).</p>')+
    '<div id="kcCtx" class="small muted">A carregar os registos do SAP deste turno…</div>'+
    '<div class="foot">'+(voltar?'<button class="btn" id="kcV">Voltar</button>':'')+'<button class="btn primary" id="kcX">Fechar</button></div>', function(){
    $('kcX').onclick=A.closeModal; if($('kcV')) $('kcV').onclick=voltar;
    var guardaCt=function(c, ct){ return A.put('kpi_corr', c.id, Object.assign({}, A.clean(c), {contestacao:ct})) };
    var contestar=function(c, pre){
      A.openForm({title:'Contestar a correção', intro:esc((CAMPO_NOME[c.campo]||c.campo)+': '+v(c,1)+' → '+v(c)), values:pre||{},
        fields:[{k:'tipo',l:'O que está errado',t:'select',req:1,o:['A hora não é para fechar','O registo é de outro operador','O valor corrigido está errado','Outro'].map(function(x){ return [x,x] })},
          {k:'op',l:'Operador certo (se for de outro operador)',list:'dlOpCt'},{k:'nota',l:'Explicação',t:'textarea',rows:3,full:1,req:1},
          {k:'_dl',t:'html',html:'<datalist id="dlOpCt">'+A.operadores().map(function(x){ return '<option value="'+esc(x.nome)+'">' }).join('')+'</datalist>'}],
        ok:'Registar contestação', done:'Contestação registada: quem corrige vai vê-la aqui.',
        submit:function(x){ return guardaCt(c, {estado:'aberta', tipo:x.tipo, op:x.op? A.canon('operador', x.op) : '', nota:x.nota||'', em:A.nowIso(), por:S.uid||'', porNome:S.names[S.uid]||''}) },
        }) };
    var passar=function(c, op){ var ct=c.contestacao||{};
      A.closeModal(); corrigir({k:c.k, ks:c.ks||null, campo:'op', maq:c.maq, dia:c.dia, turno:c.turno, regra:'contestacao', regraNome:'Passar a outro operador', motivo:ct.nota||'Registo de outro operador.', acao:'Escolha o operador certo deste registo.', sugestao:op||ct.op||'', valor:c.op||'', hora:''}) };
    document.querySelectorAll('[data-cct]').forEach(function(b){ b.onclick=function(){ contestar(L[+b.dataset.cct]) } });
    corrContexto(f, L, function(c, op){ if(pode) passar(c, op); else contestar(c, {tipo:'O registo é de outro operador', op:op}) });
    document.querySelectorAll('[data-cres]').forEach(function(b){ b.onclick=function(){ var c=L[+b.dataset.cres];
      A.openForm({title:'Resolver a contestação', values:{}, fields:[{k:'r',l:'Resposta',t:'textarea',rows:3,full:1,req:1}], ok:'Marcar resolvida',
        submit:function(x){ return guardaCt(c, Object.assign({}, c.contestacao, {estado:'resolvida', resposta:x.r, resEm:A.nowIso(), resPor:S.names[S.uid]||''})) }, done:'Contestação resolvida.'}) } });
    document.querySelectorAll('[data-can]').forEach(function(b){ b.onclick=async function(){ if(b.dataset.ok!=='1'){ b.dataset.ok='1'; b.textContent='Confirmar anular'; return } var c=L[+b.dataset.can];
      var ct=c.contestacao? Object.assign({}, c.contestacao, c.contestacao.estado==='aberta'? {estado:'resolvida', resposta:'Correção anulada', resEm:A.nowIso(), resPor:S.names[S.uid]||''} : {}) : undefined;
      var o=Object.assign({}, A.clean(c), {estado:'anulada', anuladaEm:A.nowIso(), anuladaPor:S.names[S.uid]||''}); if(ct) o.contestacao=ct;
      await A.put('kpi_corr', c.id, o); await recalcular(c.wk); A.closeModal(); A.toast('Correção anulada. Indicadores atualizados.'); A.render() } });
    document.querySelectorAll('[data-cop]').forEach(function(b){ b.onclick=function(){ passar(L[+b.dataset.cop]) } });
  }) }
/* cabeçalho da tabela sempre à vista (pedido do João, 15/12/2026): a caixa da tabela fica logo abaixo das barras fixas do topo.
   Ao rodar a roda do rato sobre a tabela, primeiro a página sobe até a caixa encostar às barras; depois desloca-se a tabela. */
function fixaCabecalho(r){ var kt=r.querySelector('.kp-tab'), tw=kt&&kt.querySelector('.tw'); if(!tw) return;
  var topo=function(){ var b=0; document.querySelectorAll('.top, .subnav, .tabs-top').forEach(function(x){ var q=x.getBoundingClientRect(), cs=getComputedStyle(x); if(cs.position==='sticky'||cs.position==='fixed') b=Math.max(b, q.bottom) }); return Math.max(0, Math.round(b)) };
  var ajusta=function(){ kt.style.setProperty('--kp-top', topo()+'px') }; ajusta();
  tw.addEventListener('wheel', function(e){ if(!e.deltaY) return; var ft=kt.querySelector('.kp-filtxt'), alvo=topo()+(ft? ft.offsetHeight : 0), t=tw.getBoundingClientRect().top, d=t-alvo;
    if(Math.abs(d)<=2) return;
    if(d<0 || (e.deltaY>0 && d>0)){ e.preventDefault(); window.scrollBy(0, e.deltaY>0 && d>0? Math.min(e.deltaY, d) : d) } }, {passive:false});
  window.addEventListener('resize', ajusta) }
/* contexto da correção (pedido do João, 15/12/2026): a hora dos registos corrigidos, os registos do SAP desse turno tal como vieram
   (antes da correção) e operadores prováveis: quem registou nesse turno, quem estava antes e depois na máquina e o Registo de horas */
async function corrContexto(f, L, escolher){
  var box=$('kcCtx'); if(!box) return;
  var wk=(L[0]&&L[0].wk) || K.semanaDaChave((L[0]||{}).k||'') || wkDe(f.dia), evs;
  try{ evs=await eventosSemana(wk) }catch(e){ evs=[] }
  if(!$('kcCtx')) return;
  var T=K.limitesTurno(f.dia, f.turno), M=evs.filter(function(e){ return e.maq===f.maq }).sort(function(a,b){ return a.s-b.s });
  var dentro=M.filter(function(e){ return e.s>=T.ini && e.s<T.fim }), antes=M.filter(function(e){ return e.s<T.ini }).pop(), depois=M.filter(function(e){ return e.s>=T.fim })[0];
  var sel={}, novoOp={}; L.forEach(function(c){ (c.ks&&c.ks.length? c.ks : [c.k]).forEach(function(k){ sel[k]=1; if(c.campo==='op') novoOp[k]=c.valorTxt||c.valor }) });
  var hora=function(e){ return fdt(K.ymd(e.s))+' '+K.hm(e.s) };
  /* hora de cada correção */
  L.forEach(function(c, i){ var el=$('kcH'+i); if(!el) return; var ks=c.ks&&c.ks.length? c.ks : [c.k], hs=M.filter(function(e){ return ks.indexOf(e.k)>=0 });
    el.innerHTML=hs.length? '<b>Hora:</b> <span class="mono">'+hs.map(function(e){ return esc(K.hm(e.s)) }).join(', ')+'</span>'+(hs.length>1? ' <span class="muted">('+hs.length+' registos)</span>' : '') : '' });
  /* operadores prováveis */
  var cand=[], vistos={}, junta=function(op, porque){ if(!op) return; var n=A.canon? A.canon('operador', op) : op; if(vistos[n]){ vistos[n].p.push(porque); return } vistos[n]={op:n, p:[porque]}; cand.push(vistos[n]) };
  var conta={}; dentro.forEach(function(e){ if(e.op && !sel[e.k]) conta[e.op]=(conta[e.op]||0)+1 });
  Object.keys(conta).sort(function(a,b){ return conta[b]-conta[a] }).forEach(function(op){ junta(op, conta[op]+' registo'+(conta[op]>1?'s':'')+' neste turno') });
  var rh=regDe(f.maq, f.dia, f.turno); ((rh&&rh.ops)||[]).forEach(function(op){ junta(typeof op==='string'? op : (op&&op.nome), 'no Registo de horas') });
  if(antes&&antes.op) junta(antes.op, 'estava antes ('+hora(antes)+')');
  if(depois&&depois.op) junta(depois.op, 'veio depois ('+hora(depois)+')');
  var cOp=L.map(function(c, i){ return c.campo==='op'? i : -1 }).filter(function(i){ return i>=0 });
  cOp.forEach(function(i){ var el=$('kcS'+i), c=L[i]; if(!el) return;
    var lista=cand.filter(function(x){ return x.op!==(c.valorTxt||c.valor) });
    el.innerHTML=lista.slice(0,4).map(function(x, j){ return '<button class="btn sm ghost" data-csug="'+i+'|'+j+'" title="'+esc(x.p.join(' · '))+'">É de '+esc(nomeOp(x.op)||x.op)+'</button>' }).join('');
    el.querySelectorAll('[data-csug]').forEach(function(b){ b.onclick=function(){ var p=b.dataset.csug.split('|'); escolher(L[+p[0]], lista[+p[1]].op) } }) });
  var linha=function(e, fora){ var op=nomeOp(e.op, e.opNum)||'<i>(vazio)</i>';
    if(novoOp[e.k]) op=(e.op? esc(nomeOp(e.op, e.opNum)) : '<i>(vazio)</i>')+' → <b>'+esc(nomeOp(novoOp[e.k])||novoOp[e.k])+'</b>'; else if(e.op) op=esc(op);
    return '<tr'+(sel[e.k]?' class="kv-sel"':'')+(fora?' style="opacity:.6"':'')+'><td class="mono small">'+hora(e)+'</td><td>'+esc(e.evNome||'')+'</td><td class="small">'+esc(e.motNome||'')+'</td><td class="small">'+op+'</td><td class="mono small">'+esc(e.of||'')+'</td><td class="n">'+fmt(e.qOut,0)+'</td></tr>' };
  box.className='';
  box.innerHTML=(cand.length? '<div class="small" style="margin:8px 0"><b>Quem pode ser:</b> '+cand.map(function(x){ return esc(nomeOp(x.op)||x.op)+' <span class="muted">('+esc(x.p.join(', '))+')</span>' }).join(' · ')+'</div>' : '')+
    '<div class="small" style="margin:8px 0 4px"><b>Registos do SAP neste turno</b> <span class="muted">· como vieram; a amarelo os corrigidos, a cinzento o anterior e o seguinte</span></div>'+
    (dentro.length||antes||depois? '<div class="tw kp-regtw" style="max-height:40vh"><table class="t"><thead><tr><th>Hora</th><th>Evento</th><th>Motivo</th><th>Operador</th><th>OF</th><th class="n">Qtd saída</th></tr></thead><tbody>'+
      (antes? linha(antes, 1) : '')+dentro.map(function(e){ return linha(e) }).join('')+(depois? linha(depois, 1) : '')+'</tbody></table></div>' : '<p class="muted">Sem registos do SAP desta máquina neste turno.</p>') }

/* =====================================================================
   4) PDF HABITUAL DE PRODUÇÃO (igual a "Wss_aaaa Indicadores de Produção.pdf")
   ===================================================================== */
var LIBS=['https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'];
function loadJs(u){ return new Promise(function(res,rej){ var s=document.createElement('script'); s.src=u; s.onload=res; s.onerror=rej; document.head.appendChild(s) }) }
/* mailing list do PDF de produção (config/relproducao): a Produção e os supervisores editam */
function rcfg(){ return A.cfg('relproducao')||{} }
function emails(txt){ return String(txt||'').split(/[\s,;]+/).map(function(s){ return s.trim() }).filter(function(s){ return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s) }) }
function listaForm(depois){
  if(!podeEditar() && !S.admin){ A.toast('Só a Produção ou um supervisor altera a mailing list.'); return }
  var c=rcfg();
  A.openForm({title:'Mailing list do PDF de produção',
    intro:'Endereços que recebem o PDF de indicadores de produção. Separe por vírgula, ponto e vírgula ou mudança de linha. Só são aceites os domínios autorizados no Apps Script (graphicsleader.pt, hinojosa.com…).'+(A.mail.ok()?'':' <b>O envio automático ainda não está configurado</b> (Configuração › Email): sem ele abre-se o programa de correio e o PDF tem de ser anexado à mão.'),
    values:{lista:c.lista||'', cc:c.cc||'', auto:c.auto!==false, assunto:c.assunto||''},
    fields:[{k:'lista',l:'Para',t:'textarea',rows:4,req:1,full:1,ph:'producao@graphicsleader.pt, direcao@graphicsleader.pt'},
      {k:'cc',l:'Cc',t:'textarea',rows:2,full:1},
      {k:'assunto',l:'Assunto',ph:'Indicadores de Produção · {periodo}',help:'{periodo} é trocado pela semana ou pelas datas',full:1},
      {k:'auto',l:'Marcar "Enviar por email" sempre que se gera o PDF',t:'check',full:1}],
    validate:function(x){ var bad=String(x.lista+' '+x.cc).split(/[\s,;]+/).filter(function(s){ return s && !emails(s).length }); if(bad.length) return 'Endereço inválido: '+bad.join(', '); if(!emails(x.lista).length) return 'Indique pelo menos um destinatário.' },
    submit:function(x){ x.lista=emails(x.lista).join(', '); x.cc=emails(x.cc).join(', '); return A.put('config','relproducao',Object.assign({},A.clean(c),x)).then(function(){ if(depois) setTimeout(depois,60) }) }});
}
/* janela do PDF: por defeito o relatório habitual de uma semana; ou várias semanas à escolha; ou um período de datas */
var PDFM={modo:'sem', sems:null, de:null, ate:null};
function janelaPdf(){
  var sems={}; (CARR.F||[]).forEach(function(f){ if(f.anoSem===P.ano) sems[f.sem]=1 }); var SL=Object.keys(sems).map(Number).sort(function(a,b){ return a-b });
  if(!SL.length){ A.toast('Ainda não há dados de '+P.ano+'.'); return }
  var semDef=P.per==='sem' && SL.indexOf(P.sem)>=0? P.sem : SL[SL.length-1], c=rcfg(), to=emails(c.lista), hoje=A.today();
  if(!PDFM.sems) PDFM.sems=[semDef];
  if(!PDFM.de){ var dd=(CARR.F||[]).filter(function(f){ return f.anoSem===P.ano }).map(function(f){ return f.dia }).sort(); PDFM.ate=dd[dd.length-1]||hoje; PDFM.de=PDFM.ate.slice(0,8)+'01' }
  var modos=[['sem','Semana (relatório habitual)'],['semanas','Escolher semanas'],['datas','Período de datas']];
  A.showModal('<h2>PDF de produção</h2><p class="muted" style="margin:-6px 0 0">Valores do painel, com as correções validadas. Por defeito sai o relatório habitual: Acumulado do ano, Análise mensal e Análise semanal.</p>'+
    '<div style="display:flex;gap:6px;flex-wrap:wrap">'+modos.map(function(m){ return '<button class="btn sm" type="button" data-pm="'+m[0]+'">'+esc(m[1])+'</button>' }).join('')+'</div>'+
    '<div class="form">'+
      '<label class="fld full" data-vm="sem">Semana do relatório<select id="ppSem">'+SL.map(function(s){ return '<option value="'+s+'"'+(s===semDef?' selected':'')+'>Semana '+s+' de '+P.ano+'</option>' }).join('')+'</select></label>'+
      '<div class="fld full" data-vm="semanas"><span>Semanas (uma página com cada semana e o total das escolhidas)</span><div style="display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:4px">'+
        SL.map(function(s){ return '<label class="small" style="display:inline-flex;gap:4px;align-items:center"><input type="checkbox" data-ps="'+s+'"'+(PDFM.sems.indexOf(s)>=0?' checked':'')+'>S'+s+'</label>' }).join('')+'</div>'+
        '<div class="small" style="margin-top:4px"><a href="#" id="ppU4">Últimas 4</a> · <a href="#" id="ppNada">Nenhuma</a></div></div>'+
      '<label class="fld" data-vm="datas">De<input type="date" id="ppDe" value="'+PDFM.de+'"></label><label class="fld" data-vm="datas">Até<input type="date" id="ppAte" value="'+PDFM.ate+'"></label>'+
      '<div class="full small muted" data-vm="datas">Um bloco com o total do período e, se tiver até 8 semanas, um bloco por semana. Só '+P.ano+' (o ano escolhido no painel).</div>'+
      '<label class="fld full">Responsável (rodapé)<input id="ppResp" value="'+esc(A.cfg('kpi').responsavel||'')+'"></label>'+
      '<div class="full small muted">Mailing list: '+(to.length?esc(to.join(', ')):'ainda sem destinatários')+(podeEditar()||S.admin?' · <a href="#" id="ppLista">'+(to.length?'Alterar mailing list':'Configurar mailing list')+'</a>':'')+'</div></div>'+
    '<div id="ppS" class="small muted"></div>'+
    '<div class="foot"><button class="btn" id="ppX">Cancelar</button><button class="btn" id="ppOk">Só gerar o PDF</button><button class="btn primary" id="ppMail"'+(to.length?'':' disabled title="Configure primeiro a mailing list"')+'>Gerar e enviar por email</button></div>',
  function(box){
    var st=function(h){ $('ppS').innerHTML=h };
    var mostra=function(){ box.querySelectorAll('[data-pm]').forEach(function(b){ b.classList.toggle('primary', b.dataset.pm===PDFM.modo) });
      box.querySelectorAll('[data-vm]').forEach(function(el){ el.style.display=el.dataset.vm===PDFM.modo? '' : 'none' }) };
    box.querySelectorAll('[data-pm]').forEach(function(b){ b.onclick=function(){ PDFM.modo=b.dataset.pm; mostra() } }); mostra();
    var marca=function(L){ box.querySelectorAll('[data-ps]').forEach(function(i){ i.checked=L.indexOf(+i.dataset.ps)>=0 }) };
    $('ppU4').onclick=function(e){ e.preventDefault(); marca(SL.slice(-4)) }; $('ppNada').onclick=function(e){ e.preventDefault(); marca([]) };
    $('ppX').onclick=A.closeModal;
    if($('ppLista')) $('ppLista').onclick=function(e){ e.preventDefault(); listaForm(janelaPdf) };
    var gerar=async function(b, mail){ var o={modo:PDFM.modo}, sem=+$('ppSem').value, resp=$('ppResp').value.trim();
      if(o.modo==='semanas'){ o.sems=[].slice.call(box.querySelectorAll('[data-ps]:checked')).map(function(i){ return +i.dataset.ps }); if(!o.sems.length){ st('<span style="color:var(--bad)">Escolha pelo menos uma semana.</span>'); return } PDFM.sems=o.sems; sem=Math.max.apply(null,o.sems) }
      if(o.modo==='datas'){ o.de=$('ppDe').value; o.ate=$('ppAte').value; if(!o.de||!o.ate||o.de>o.ate){ st('<span style="color:var(--bad)">Período inválido.</span>'); return }
        if(+o.de.slice(0,4)!==P.ano && +o.ate.slice(0,4)!==P.ano){ st('<span style="color:var(--bad)">O período tem de ser de '+P.ano+'.</span>'); return } PDFM.de=o.de; PDFM.ate=o.ate }
      var bloq=function(v){ $('ppOk').disabled=v; $('ppMail').disabled=v || !emails(rcfg().lista).length }; bloq(true);
      st('A gerar o PDF…');
      try{ var r=await gerarPdf(P.ano, sem, resp, o);
        if(!mail){ A.closeModal(); A.toast('PDF gerado: '+r.nome); return }
        st('PDF descarregado. A enviar por email…');
        var e=await enviarPdf(r);
        A.put('config','relproducao',Object.assign({},A.clean(rcfg()),{ultimoEnvio:{em:A.nowIso(), periodo:r.periodo, ok:e.ok, para:emails(rcfg().lista).join(', '), erro:e.ok?'':e.err, por:S.names[S.uid]||''}})).catch(function(){});
        if(e.ok){ A.closeModal(); A.toast('PDF gerado e enviado para '+e.to.length+' destinatário'+(e.to.length>1?'s':'')+'.'+(e.aviso?' '+e.aviso:'')) }
        else { bloq(false); st('<span style="color:var(--warn)">PDF descarregado, mas o email automático não seguiu: '+esc(e.err)+'</span>') } }
      catch(err){ console.error(err); bloq(false); st('<span style="color:var(--bad)">Não foi possível gerar o PDF: '+esc(err.message||err)+'</span>') } };
    $('ppOk').onclick=function(){ gerar(this, false) }; $('ppMail').onclick=function(){ gerar(this, true) };
  });
}
/* "à semana W48" / "às semanas W45, W46 e W47" / "ao período de 01/11/2026 a 22/11/2026" */
function relativoA(r){ var o=r.o||{modo:'sem'}, ws=function(L){ L=L.map(function(w){ return 'W'+pad(w) }); return L.length>1? L.slice(0,-1).join(', ')+' e '+L[L.length-1] : L[0] };
  return o.modo==='sem'? 'à semana W'+pad(r.sem) : o.modo==='semanas'? (o.sems.length>1? 'às semanas ' : 'à semana ')+ws(o.sems.slice().sort(function(a,b){ return a-b })) : 'ao período de '+fdt(o.de)+' a '+fdt(o.ate) }
/* email com o PDF em anexo, pelo Apps Script de Configuração › Email; sem ele, abre o programa de correio */
async function enviarPdf(r){
  var c=rcfg(), to=emails(c.lista), cc=emails(c.cc), assunto=(c.assunto||'Indicadores de Produção · {periodo}').replace('{periodo}', r.periodo);
  var frase='Seguem os indicadores de produção relativos '+relativoA(r)+'.', msg='Bom dia,\n\n'+frase+'\n\n--\nEmail gerado automaticamente pelo FLOW · Hinojosa';
  if(!A.mail.ok()){ location.href='mailto:'+encodeURIComponent(to.join(','))+'?'+(cc.length?'cc='+encodeURIComponent(cc.join(','))+'&':'')+'subject='+encodeURIComponent(assunto)+'&body='+encodeURIComponent(msg+'\n\n(anexar o ficheiro '+r.nome+')'); return {ok:false, err:'Apps Script não configurado: abriu o programa de correio. Anexe o PDF descarregado.'} }
  /* a assinatura (banner FLOW · Graphicsleader) junta-se em A.mail.send, como em todos os emails do FLOW */
  var j; try{ j=await A.mail.send(to, cc, assunto, msg, [{name:r.nome, mime:'application/pdf', b64:r.doc.output('datauristring').split(',')[1]}]) }catch(e){ return {ok:false, err:String(e.message||e)} }
  if(!j.anexos) return {ok:false, err:'o email seguiu mas SEM o PDF: o Apps Script ainda não aceita anexos (atualizar com scripts/email-apps-script.gs).'};
  return {ok:true, to:to, aviso:!j.html? 'Seguiu sem a imagem de assinatura: atualize o Apps Script (versão 3).' : ''};
}
/* horas disponíveis por máquina, para um filtro sobre {ano, mes, anoSem, sem (semana do bloco), cal (semana do calendário), data (dia do turno)} */
function horasDisp(filtro){ var o={}; horasLista().forEach(function(h){ var wd=h.turno==='N'? K.ymd(K.segDe(h.data,0)+86400) : h.data, ws=K.periodo(K.segDe(wd,0)), p=K.periodo(K.segDe(h.data,0));
  var f={ano:p.ano, mes:p.mes, anoSem:ws.anoSem, sem:ws.sem, cal:{anoSem:p.anoSem, sem:p.sem}, data:h.data}; if(filtro(f)) o[h.maq]=(o[h.maq]||0)+h.disp }); return o }
/* blocos do PDF para semanas escolhidas ou um período de datas: primeiro o total, depois cada semana */
function blocosPeriodo(ano, o){
  var F=CARR.F, ob=objMap(ano), dm=function(d){ return d.slice(8,10)+'/'+d.slice(5,7) };
  if(o.modo==='semanas'){ var L=o.sems.slice().sort(function(a,b){ return a-b }), B=[];
    if(L.length>1) B.push({t:'Total das semanas', n:L.length>4? 'S'+L[0]+' a S'+L[L.length-1]+' ('+L.length+')' : 'S'+L.join(' + S'), tir:'Tiragem', barra:1,
      cols:K.relatorio(F, function(f){ return f.anoSem===ano && L.indexOf(f.sem)>=0 }, horasDisp(function(f){ return f.anoSem===ano && L.indexOf(f.sem)>=0 }), ob)});
    return B.concat(L.map(function(w){ return {t:'Analise Semanal', n:String(w), tir:'Tiragem Semanal', barra:1,
      cols:K.relatorio(F, function(f){ return f.anoSem===ano && f.sem===w }, horasDisp(function(f){ return f.anoSem===ano && f.sem===w }), ob)} })) }
  var dentro=function(d){ return d>=o.de && d<=o.ate }, B2=[{t:'Período', n:dm(o.de)+' a '+dm(o.ate), tir:'Tiragem do período', barra:1,
    cols:K.relatorio(F, function(f){ return dentro(f.dia) }, horasDisp(function(f){ return dentro(f.data) }), ob)}];
  var ws={}; F.forEach(function(f){ if(dentro(f.dia)) ws[f.anoSem+'-'+pad(f.sem)]=[f.anoSem,f.sem] }); var WS=Object.keys(ws).sort();
  if(WS.length>1 && WS.length<=8) WS.forEach(function(k){ var a=ws[k][0], w=ws[k][1];
    B2.push({t:'Analise Semanal', n:String(w), tir:'Tiragem Semanal', barra:1, cols:K.relatorio(F, function(f){ return dentro(f.dia) && f.anoSem===a && f.sem===w }, horasDisp(function(f){ return dentro(f.data) && f.cal.anoSem===a && f.cal.sem===w }), ob)}) });
  return B2;
}
/* período do relatório: acumulado = ano até ao fim da semana; mês = mês do fim da semana (até ao fim da semana); semana */
function blocosPdf(ano, sem){
  var F=CARR.F, ob=objMap(ano), fimSem=F.filter(function(f){ return f.anoSem===ano && f.sem===sem }).reduce(function(m,f){ return f.diaCal>m? f.diaCal : m },''), mes=+fimSem.slice(5,7)||1;
  var ate=function(f){ return f.anoSem<ano || (f.anoSem===ano && f.sem<=sem) };
  var hd=horasDisp;
  /* como no ficheiro Horas Disponiveis: a semana desloca o turno da noite de domingo; o acumulado e o mês cortam pela semana do calendário */
  var ateC=function(f){ return ate(f.cal) };
  return [
    {t:'Acumulado '+ano, tir:'Tiragem Total', desvio:1, cols:K.relatorio(F, function(f){ return f.ano===ano && ate(f) }, hd(function(f){ return f.ano===ano && ateC(f) }), ob)},
    {t:'Analise Mensal', n:String(mes), tir:'Tiragem Mensal', cols:K.relatorio(F, function(f){ return f.ano===ano && f.mes===mes && ate(f) }, hd(function(f){ return f.ano===ano && f.mes===mes && ateC(f) }), ob)},
    {t:'Analise Semanal', n:String(sem), tir:'Tiragem Semanal', barra:1, cols:K.relatorio(F, function(f){ return f.anoSem===ano && f.sem===sem }, hd(function(f){ return f.anoSem===ano && f.sem===sem }), ob)}];
}
var LIN=[['hDisp','Horas Disponiveis'],['ht','Horas trabalhadas'],['tiragem',null],['obj','Objectivo'],['uptime','Uptime'],['desvio','Desvio %'],['velocidade','Velocidade'],['tms','TMS(m)'],['entradas','Nº Entradas'],['lote','Lote Medio'],
  ['hParagem','Horas paragem'],['hParNProg','Horas Paragem Ñ Prog.'],['hAvaria','Horas Avaria'],['hParProg','Horas Paragem Programada'],['hManut','Horas Manutenção']];
function cor(v){ var s=getComputedStyle(document.documentElement).getPropertyValue(v).trim()||'#888888'; var m=s.match(/^#([0-9a-f]{6})$/i); if(m) return [parseInt(m[1].slice(0,2),16),parseInt(m[1].slice(2,4),16),parseInt(m[1].slice(4,6),16)];
  m=s.match(/^#([0-9a-f]{3})$/i); if(m) return m[1].split('').map(function(c){ return parseInt(c+c,16) }); return [136,136,136] }
/* números como no relatório: espaço nos milhares também com 4 algarismos (4 808) */
function milhar(v){ return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g,' ') }
var COR_SETOR={'Cortadora':'--c-pas','Impressão':'--c-imp','Corte e Vinco':'--c-cv','Colagem':'--c-col','Contracolagem':'--c-iob'};
/* o = {modo:'sem'} (relatório habitual da semana sem) | {modo:'semanas', sems:[…]} | {modo:'datas', de, ate}. Descarrega o PDF e devolve {doc, nome, periodo, B}. */
async function gerarPdf(ano, sem, resp, o){
  if(!(window.jspdf&&window.jspdf.jsPDF)) await loadJs(LIBS[0]);
  o=o||{modo:'sem'};
  var B=o.modo==='sem'? blocosPdf(ano, sem) : blocosPeriodo(ano, o), wMax=o.modo==='datas'? Math.max.apply(null,[0].concat((CARR.F||[]).filter(function(f){ return f.dia>=o.de && f.dia<=o.ate && f.anoSem===ano }).map(function(f){ return f.sem }))) : sem;
  var wMin=o.modo==='semanas'? Math.min.apply(null,o.sems) : o.modo==='datas'? Math.min.apply(null,[99].concat((CARR.F||[]).filter(function(f){ return f.dia>=o.de && f.dia<=o.ate && f.anoSem===ano }).map(function(f){ return f.sem }))) : 0;
  var pend=idx().filter(function(x){ return x.pend && x.ano===ano && x.sem<=wMax && x.sem>=wMin });
  var Ls=o.modo==='semanas'? o.sems.slice().sort(function(a,b){ return a-b }) : [];
  var periodo=o.modo==='sem'? 'Semana '+sem+' de '+ano : o.modo==='semanas'? (Ls.length===1? 'Semana '+Ls[0]+' de '+ano : 'Semanas '+Ls.join(', ')+' de '+ano) : fdt(o.de)+' a '+fdt(o.ate);
  var nome=o.modo==='datas'? 'Indicadores de Produção '+o.de+' a '+o.ate+'.pdf' : (o.modo==='sem'? 'W'+pad(sem) : Ls.map(function(w){ return 'W'+pad(w) }).join('-'))+'_'+ano+' Indicadores de Produção.pdf';
  if(nome.length>90) nome='W'+pad(Ls[0])+'-W'+pad(Ls[Ls.length-1])+'_'+ano+' Indicadores de Produção.pdf';
  var linhas=function(b){ return LIN.length-(b.desvio?0:1)+1+(b.n?1:0)+(b.barra?1:0) };
  /* a primeira página leva até 3 blocos, como no relatório habitual; os outros seguem em páginas novas com o mesmo cabeçalho */
  var nl=B.slice(0,3).reduce(function(s,b){ return s+linhas(b) },0)+1;
  var doc=new window.jspdf.jsPDF({orientation:'l', unit:'mm', format:'a4', compress:true}), M=8, W=297-2*M, x0=M, y=M, lw=36, n=B[0].cols.length, cw=(W-lw)/n, rh=Math.min(4.3,(210-2*M-11-8-3*2.5)/nl);
  var txt=cor('--fg'), mut=cor('--muted'), linha=cor('--line'), ok=cor('--st-good'), mau=cor('--st-crit'), cinza=cor('--mute-soft'), na=cor('--line'), img=null, imgR=4.3;
  try{ img=await new Promise(function(res){ var i=new Image(); i.onload=function(){ if(i.width && i.height) imgR=i.width/i.height; var c=document.createElement('canvas'); c.width=i.width; c.height=i.height; c.getContext('2d').drawImage(i,0,0); res(c.toDataURL('image/png')) }; var k=0; i.onerror=function(){ k++; if(k<LOGO_PDF.length) i.src=LOGO_PDF[k]; else res(null) }; i.src=LOGO_PDF[0] }) }catch(e){}
  /* linhas subtis a separar os setores e o TOTAL 3B de cada setor */
  var sep=[]; B[0].cols.forEach(function(c,i){ var a=B[0].cols[i-1]; if(i && (a.setor!==c.setor || !a.total && c.total)) sep.push(i) });
  var setores=[]; B[0].cols.forEach(function(c,i){ var l=setores[setores.length-1]; if(l && l.s===c.setor) l.n++; else setores.push({s:c.setor, i:i, n:1}) });
  var cabecalho=function(){ y=M; var lg=0, lh=imgR<3? 11 : 8; if(img) try{ lg=Math.min(lh*imgR, 60); doc.addImage(img,'PNG',x0,y-1,lg,lg/imgR) }catch(e){ lg=0 }
    doc.setFont('helvetica','bold'); doc.setFontSize(11); doc.setTextColor.apply(doc, txt); doc.text('Indicadores de Produção · '+periodo, x0+(lg? lg+5 : 0), y+6);
    if(pend.length){ doc.setFontSize(8); doc.setTextColor.apply(doc, mau); doc.text('Valores provisórios: '+pend.reduce(function(s,x){ return s+x.pend },0)+' ocorrências por resolver ('+pend.map(function(x){ return 'S'+x.sem }).join(', ')+')', x0+W, y+5.5, {align:'right'}) }
    y+=11;
    /* faixa dos setores */
    setores.forEach(function(s){ doc.setFillColor.apply(doc, cor(COR_SETOR[s.s]||'--c-ind')); doc.rect(x0+lw+s.i*cw, y, s.n*cw, rh, 'F'); doc.setTextColor(255,255,255); doc.setFont('helvetica','bold'); doc.setFontSize(7);
      var lb=s.s; while(doc.getTextWidth(lb)>s.n*cw-1 && doc.getFontSize()>4.5) doc.setFontSize(doc.getFontSize()-.5); doc.text(lb, x0+lw+(s.i+s.n/2)*cw, y+rh-1, {align:'center'}) });
    y+=rh };
  cabecalho();
  B.forEach(function(b){
    if(y+linhas(b)*rh > 210-M-5){ doc.addPage(); cabecalho() }
    if(b.n){ doc.setTextColor.apply(doc, txt); doc.setFont('helvetica','bold'); doc.setFontSize(7.5); doc.text(b.t, x0+1, y+rh-1); y+=rh }
    var yb=y;
    /* cabeçalho do bloco */
    doc.setFillColor.apply(doc, cor('--c-ind')); doc.rect(x0, y, W, rh, 'F'); doc.setTextColor(255,255,255); doc.setFont('helvetica','bold'); doc.setFontSize(7);
    doc.text(b.n||b.t, x0+lw/2, y+3, {align:'center'}); b.cols.forEach(function(c,i){ doc.text(c.nome, x0+lw+(i+.5)*cw, y+3, {align:'center'}) }); y+=rh;
    LIN.forEach(function(l, li){ if(l[0]==='desvio' && !b.desvio) return;
      if(li%2===0){ doc.setFillColor.apply(doc, cinza); doc.rect(x0, y, W, rh, 'F') }
      doc.setTextColor.apply(doc, txt); doc.setFont('helvetica','bold'); doc.setFontSize(6.5); doc.text(l[1]||b.tir, x0+lw-1.5, y+3, {align:'right'});
      b.cols.forEach(function(c,i){ var v=c.ind[l[0]], s=v==null||!isFinite(v)? '' : l[0]==='desvio'? fmt(v*100,2)+'%' : milhar(v);
        if(c.total && (l[0]==='velocidade'||l[0]==='tms')){ doc.setFillColor.apply(doc, na); doc.rect(x0+lw+i*cw+.2, y+.2, cw-.4, rh-.4, 'F'); return }
        doc.setFont('helvetica', l[0]==='uptime'||c.total? 'bold' : 'normal');
        if(l[0]==='uptime' && c.ind.obj){ doc.setTextColor.apply(doc, v>=c.ind.obj? ok : mau) } else doc.setTextColor.apply(doc, txt);
        doc.text(s, x0+lw+(i+.5)*cw, y+3, {align:'center'}) });
      doc.setDrawColor.apply(doc, linha); doc.setLineWidth(.1); doc.line(x0, y+rh, x0+W, y+rh); y+=rh });
    doc.setDrawColor.apply(doc, mut); doc.setLineWidth(.15); [0].concat(sep).forEach(function(i){ var x=x0+lw+i*cw; doc.line(x, yb, x, y) });
    /* barra de cores da semana: verde dentro do objetivo, amarelo até 10% abaixo, vermelho mais longe */
    if(b.barra){ b.cols.forEach(function(c,i){ var sm=K.semaforo(c.ind.uptime, c.ind.obj); if(!sm) return; doc.setFillColor.apply(doc, cor({verde:'--st-good', amarelo:'--st-warn', vermelho:'--st-crit'}[sm])); doc.rect(x0+lw+i*cw+.2, y+.3, cw-.4, rh-.6, 'F') }); y+=rh }
    y+=2.5 });
  var np=doc.getNumberOfPages(), rod='Gerado no FLOW a partir do SAP'+(A.list('kpi_corr').some(function(c){ return c.estado!=='anulada' && +String(c.wk||'').slice(0,4)===ano })?' com as correções validadas pelos supervisores':'')+'.';
  for(var p=1;p<=np;p++){ doc.setPage(p); doc.setFontSize(7); doc.setFont('helvetica','normal'); doc.setTextColor.apply(doc, mut);
    doc.text('Responsavel: '+(resp||''), x0, 210-M); doc.text(new Date().toLocaleDateString('pt-PT')+(np>1?' · página '+p+' de '+np:''), x0+W, 210-M, {align:'right'});
    doc.text(rod, x0+W/2, 210-M, {align:'center'}) }
  doc.save(nome);
  if(resp && resp!==(A.cfg('kpi').responsavel||'') && S.admin){ try{ await A.put('config','kpi',Object.assign({}, A.clean(A.cfg('kpi')), {responsavel:resp})) }catch(e){} }
  return {doc:doc, nome:nome, periodo:periodo, B:B, o:o, sem:sem};
}

/* =====================================================================
   5) CRITÉRIOS E PRESSUPOSTOS: definição oficial de cada indicador e como o FLOW o calcula
   ===================================================================== */
var DEF=[
  ['Produção', [
    ['Horas disponíveis','Horas totais disponíveis de máquina','Tempo em que o operador está presente para a máquina.','Registo de horas por máquina e turno (Excel de horas disponíveis ou supervisor). Na semana, o turno da noite de domingo conta na semana seguinte.'],
    ['Horas trabalhadas','Horas totais trabalhadas','Sem refeições, ensaios, aprovações e manutenções.','Duração dos registos do SAP − tempo "sem tempo" (fim de turno, interrupções) − Ref/Aprov − Manutenção.'],
    ['Tiragem','Folhas / unidades totais produzidas','','Soma da quantidade de saída (paletes), sem estornos. No TOTAL 3B, a R908 e a B145 contam a dobrar (folha S6 = 2 folhas 3B).'],
    ['Uptime','Produtividade média','Folhas/unidades produzidas ÷ Horas trabalhadas','Tiragem ÷ Horas trabalhadas. Objetivo da máquina ponderado pelas horas; Desvio = Uptime ÷ Objetivo − 1. Cor: verde no objetivo, amarelo até 10% abaixo, vermelho mais abaixo.'],
    ['Velocidade','Velocidade média','Folhas/unidades produzidas ÷ (Horas trabalhadas − Horas em setup − Horas de paragem)','Tiragem ÷ horas em "Iniciar" (tempo em produção, lido diretamente dos eventos do SAP).'],
    ['TMS (min)','Tempo médio de setup','Horas totais em setup ÷ N.º de setups','Horas de setup × 60 ÷ N.º de entradas.'],
    ['N.º entradas','Número de setups','','N.º de OF diferentes em cada máquina no período.'],
    ['Lote médio','Lote médio por OF','Folhas/unidades produzidas ÷ N.º de setups','Tiragem ÷ N.º de entradas (no TOTAL 3B, com a tiragem em folhas 3B).'],
    ['Horas de paragem','Horas programadas + Horas não produtivas','Programadas: fins de OF, manutenções diárias. Não produtivas: problemas técnicos, problemas de qualidade, lavagem de rolos, falta de ferramentas, de caixas de cartão canelado, de cartolina, etc.','Programadas = Par Prod (fins de OF) + Manutenção. Não produtivas = Prob/troc + Par ñprod + Falta + Avaria. Refeições e aprovações (Ref/Aprov) não entram: ficam fora das horas trabalhadas e das paragens.'],
    ['Horas de manutenção','Horas de manutenção preventiva','','Paragens com motivo de manutenção.'],
    ['Horas de avaria','Horas em avaria','','Paragens com motivo de avaria.']]],
  ['Logística', [
    ['FD','Full Delivery','Data real efetiva da entrega vs. a data solicitada pelo cliente.',''],
    ['FOTD','Full On Time Delivery','Data real efetiva da entrega vs. a data confirmada ao cliente.',''],
    ['CE','Confirmação de Entrega','Data da prestação do serviço (1.ª confirmação GLP vs. data pedida pelo cliente).','']]]];
A.register('kpi-def',{
  html:function(){
    return A.head({c:C, mod:'Indicadores', title:'Como se calcula', p:'Critérios e pressupostos dos indicadores: a definição oficial e a forma como o FLOW a calcula a partir dos registos do SAP. Os rácios calculam-se sempre a partir dos totais do período (nunca como média de médias).', acts:'<a class="btn ghost" href="#kpi">Voltar aos indicadores</a>'})+
      DEF.map(function(g){ return '<div class="panel" style="margin-bottom:14px"><h2 style="margin-bottom:8px">'+esc(g[0])+'</h2>'+
        A.table(g[1].map(function(x,i){ return {id:g[0]+i, x:x} }),[{l:'Indicador',v:function(r){ return '<b>'+esc(r.x[0])+'</b>' }},{l:'Definição',v:function(r){ return esc(r.x[1]) }},
          {l:'Critério',v:function(r){ return r.x[2]? esc(r.x[2]) : '<span class="muted">–</span>' }},{l:'No FLOW',v:function(r){ return r.x[3]? '<span class="small">'+esc(r.x[3])+'</span>' : '<span class="small muted">Não calculado aqui.</span>' }}])+'</div>' }).join('');
  }
});

A.registerPrefix('kpi-obj=',{
  html:function(){ var d=null; try{ d=JSON.parse(decodeURIComponent(escape(atob(A.routeArg())))) }catch(e){}
    var head=A.head({c:C, mod:'Indicadores', title:'Objetivos por máquina'});
    if(!d || !d.ano || !d.obj) return head+'<div class="empty">Link de objetivos inválido.</div>';
    if(!S.admin) return head+'<div class="empty">Só o master guarda os objetivos.</div>';
    var at=((A.cfg('kpi').obj||{})[d.ano])||{};
    return head+'<p>Objetivos de <b>'+d.ano+'</b> (uptime por hora). Confirme e guarde: ficam na configuração, não no código do site.</p>'+
      A.table(K.MAQ.map(function(m){ return {id:m.id, m:m, v:d.obj[m.id], a:at[m.id]} }),[{l:'Máquina',v:function(x){ return '<b>'+esc(x.m.nome)+'</b> <span class="small muted">'+esc(x.m.setor)+'</span>' }},
        {l:'Novo',n:1,v:function(x){ return x.v!=null? fmt(x.v,0) : '–' }},{l:'Atual',n:1,v:function(x){ return x.a!=null? fmt(x.a,0) : '–' }}])+
      '<div class="foot" style="justify-content:flex-start"><button class="btn primary" id="koOk">Guardar objetivos de '+d.ano+'</button><a class="btn ghost" href="#kpi">Cancelar</a></div>' },
  bind:function(){ if(!$('koOk')) return; $('koOk').onclick=async function(){ var d=JSON.parse(decodeURIComponent(escape(atob(A.routeArg())))), c=A.cfg('kpi'), o=Object.assign({}, c.obj||{}); o[d.ano]=d.obj; this.disabled=true;
    try{ await A.put('config','kpi',Object.assign({}, A.clean(c), {obj:o})); A.toast('Objetivos de '+d.ano+' guardados.'); location.hash='#kpi' }catch(e){ this.disabled=false; A.toast('Não foi possível guardar.') } } }
});
window.KPI={horasDisp:horasDisp, listaForm:listaForm, carregarAno:carregarAno, objMap:objMap, idx:idx, anosDisp:anosDisp, gerarPdf:gerarPdf, recalcular:recalcular, validarSemana:validarSemana, blocosPdf:blocosPdf, grupos:grupos, P:P, carr:function(){ return CARR }, MEM:MEM, prepararImport:prepararImport, gravarImport:gravarImport, juntar:juntar};
})();
