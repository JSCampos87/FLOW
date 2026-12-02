/* Núcleo dos indicadores de produção (sem interface).
   Funciona no browser (window.KPICore) e em Node (require), para a futura extração direta do SAP Fiori
   alimentar exatamente o mesmo processo: normalizar → validar → corrigir → calcular → agregar.
   Regras copiadas da BD!_2026 (folha "SAP Document Export", colunas U..AL, e "Tab aux") e de
   "Explicação Cálculo de indicadores.pdf". Ver docs/INDICADORES.md. */
(function(root){
'use strict';

/* ---------- tabelas de referência (BD!_2026 › Tab aux) ---------- */
/* só estes eventos marcam tempo; os outros (criar palete, terminar, …) são ignorados */
var EV_TEMPO={'08':1,'01':1,'02':1};
var EV_NOME={'08':'Preparação','01':'Iniciar','02':'Parar','13':'Fim de setup','04':'Criar palete','12':'Remover palete origem','03':'Terminar','11':'Escolher palete','10':'Remover bobine','07':'Escolher bobine','14':'Troca de bobine','15':'Estorno'};
/* tipo de paragem por motivo (código Z) */
var TIPO_MOT={Z024:1,Z058:6,Z061:10,Z010:1,Z056:9,Z004:3,Z008:8,Z017:10,Z003:7,Z051:1,Z013:1,Z050:1,Z025:9,Z005:0,Z011:8,Z053:1,Z022:9,Z048:5,
  Z007:8,Z052:1,Z006:0,Z060:2,Z064:6,Z063:2,Z023:1,Z001:4,Z019:4,Z014:8,Z054:7,Z065:4,Z018:4,Z020:4,Z055:4,Z071:0,Z016:8,Z067:8,Z059:1,Z069:0};
var TIPO_NOME=['Sem tempo','Paragem não produtiva','Setup','Refeição','Manutenção','Aprovação','Trocas','Avarias','Faltas','Problemas','Paragem produtiva'];

/* máquinas e setores, pela ordem do PDF "Indicadores de Produção". Objetivos: config/kpi.obj (Indicadores › Objetivos), nunca no código (site público). */
var MAQ=[
  {id:'CORCT',  nome:'Pasaban', setor:'Cortadora',     obj:0},
  {id:'CD2',    nome:'CD2',     setor:'Impressão',     obj:0},
  {id:'R908',   nome:'R908',    setor:'Impressão',     obj:0},
  {id:'XL105',  nome:'XL105',   setor:'Impressão',     obj:0},
  {id:'B145',   nome:'B145',    setor:'Corte e Vinco', obj:0},
  {id:'B142',   nome:'B142',    setor:'Corte e Vinco', obj:0},
  {id:'B106',   nome:'B106',    setor:'Corte e Vinco', obj:0},
  {id:'B104',   nome:'B104',    setor:'Corte e Vinco', obj:0},
  {id:'B142E',  nome:'B142E',   setor:'Corte e Vinco', obj:0},
  {id:'BMASTER',nome:'BMASTER', setor:'Colagem',       obj:0},
  {id:'BVISION',nome:'BVISION', setor:'Colagem',       obj:0},
  {id:'IOBOX',  nome:'IOBOX',   setor:'Contracolagem', obj:0}];
var SETORES=['Cortadora','Impressão','Corte e Vinco','Colagem','Contracolagem'];
/* setores com coluna TOTAL 3B no PDF */
var COM_TOTAL={'Impressão':1,'Corte e Vinco':1,'Colagem':1};

/* turnos: o da noite começa às 22:00 e pertence ao dia em que começa (horário de referência; confirmar).
   Semana e mês: os do dia de calendário de cada evento, como a coluna W (=WEEKNUM(data;2)) e Mês da BD!_2026.
   Assim, o que se regista depois das 00:00 de um turno da noite conta no dia, mês e semana seguintes. */
var TURNOS=[{id:'M',nome:'Manhã',ini:6,fim:14},{id:'T',nome:'Tarde',ini:14,fim:22},{id:'N',nome:'Noite',ini:22,fim:30}];
var DESVIO_SEMANA_H=0;
var REFEICAO_MIN=20;   /* cada turno tem 20 min de refeição */
/* semáforo: verde dentro do objetivo, amarelo até 10% abaixo, vermelho mais longe */
function semaforo(up, obj){ if(up==null || !obj) return null; return up>=obj? 'verde' : up>=obj*0.9? 'amarelo' : 'vermelho' }

/* ---------- datas: segundos "locais" desde 1899-12-30 (como o Excel), sem fusos ---------- */
var DIA=86400;
function serialDe(v){ if(v==null||v==='') return null; if(typeof v==='number') return v;
  if(v instanceof Date) return (Date.UTC(v.getFullYear(),v.getMonth(),v.getDate(),v.getHours(),v.getMinutes(),v.getSeconds())-Date.UTC(1899,11,30))/864e5;
  var s=String(v).trim(), m=s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/) || null, d;
  if(m) d=Date.UTC(+m[3],+m[2]-1,+m[1],+(m[4]||0),+(m[5]||0),+(m[6]||0));
  else if((m=s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/))) d=Date.UTC(+m[1],+m[2]-1,+m[3],+(m[4]||0),+(m[5]||0),+(m[6]||0));
  else if((m=s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/))) return (+m[1]*3600+ +m[2]*60+ +(m[3]||0))/DIA;
  else return null;
  return (d-Date.UTC(1899,11,30))/864e5 }
function segDe(data, hora){ var d=serialDe(data), h=serialDe(hora); if(d==null) return null; d=Math.floor(d+1e-9); return Math.round((d+(h==null?0:h%1))*DIA) }
var _ymd={};
function ymd(seg){ var d=Math.floor(seg/DIA); return _ymd[d]||(_ymd[d]=new Date(Date.UTC(1899,11,30)+d*864e5).toISOString().slice(0,10)) }
function hm(seg){ var s=((seg%DIA)+DIA)%DIA; return ('0'+Math.floor(s/3600)).slice(-2)+':'+('0'+Math.floor(s%3600/60)).slice(-2) }
/* WEEKNUM(data;2) do Excel: semana que começa à segunda, semana 1 = a que contém 1 de janeiro */
var _sem={};
function semanaExcel(ymdS){ if(_sem[ymdS]) return _sem[ymdS]; return (_sem[ymdS]=semanaExcel0(ymdS)) }
function semanaExcel0(ymdS){ var d=new Date(ymdS+'T00:00:00Z'), j=new Date(Date.UTC(d.getUTCFullYear(),0,1)), off=(j.getUTCDay()+6)%7;
  return Math.floor(((d-j)/864e5+off)/7)+1 }
function periodo(seg){ var p=seg+DESVIO_SEMANA_H*3600, dp=ymd(p), dc=ymd(seg);
  return {dia:dc, ano:+dc.slice(0,4), mes:+dc.slice(5,7), sem:semanaExcel(dp), anoSem:+dp.slice(0,4)} }
function turnoDe(seg){ var h=((seg%DIA)+DIA)%DIA/3600; var t=h>=6&&h<14? 'M' : h>=14&&h<22? 'T' : 'N';
  var dia=ymd(t==='N'&&h<6? seg-DIA : seg); return {turno:t, dia:dia} }
function limitesTurno(dia, t){ var T=TURNOS.filter(function(x){ return x.id===t })[0], d0=segDe(dia,0); return {ini:d0+T.ini*3600, fim:d0+T.fim*3600} }

/* ---------- 1) normalizar: linhas do Excel do SAP (ou da extração Fiori) → eventos ---------- */
/* cabeçalhos reais do "SAP Document Export"; aceita variantes sem acentos/maiúsculas */
var CAMPOS={of:['ordem'], mat:['material (of)'], matNome:['denominação do material (of)','denominacao do material (of)'], centro:['centro trabalho','centro de trabalho'],
  evento:['evento'], motivo:['motivo'], qIn:['qtd entrada','quantidade de entrada'], qCons:['qtd consumida','quantidade consumida'], qOut:['qtd saída','qtd saida','quantidade de saída','quantidade de saida'],
  um:['um','um básica','um basica'], data:['data'], hora:['hora'],
  op:['operador'], compNome:['denominação do material','denominacao do material'], cart:['tipo de cartolina'], larg:['larg.','larg','largura'], comp:['comp.','comp','comprimento'], gr:['gr.','gr','gramagem'],
  cli:['nome do cliente','cliente'], cort:['cortante']};
function normCab(s){ return String(s==null?'':s).trim().toLowerCase().replace(/\s+/g,' ') }
function mapearColunas(cab){ var m={}, falta=[], C=cab.map(normCab);
  Object.keys(CAMPOS).forEach(function(k){ var i=-1; CAMPOS[k].some(function(n){ i=C.indexOf(n); return i>=0 }); if(i>=0) m[k]=i; else falta.push(k) });
  return {map:m, falta:falta.filter(function(k){ return ['of','centro','evento','data','hora','qOut','op'].indexOf(k)>=0 }).map(function(k){ return NOME_COL[k] }), opcionais:falta.map(function(k){ return NOME_COL[k] })} }
var NOME_COL={of:'Ordem', mat:'Material (OF)', matNome:'Denominação do Material (OF)', centro:'Centro trabalho', evento:'Evento', motivo:'Motivo', qIn:'Quantidade de entrada', qCons:'Quantidade consumida', qOut:'Quantidade de saída',
  um:'UM básica', data:'Data', hora:'Hora', op:'Operador', compNome:'Denominação do Material', cart:'Tipo de cartolina', larg:'Largura', comp:'Comprimento', gr:'Gramagem', cli:'Nome do cliente', cort:'Cortante'};
function codigo(s, re){ var m=String(s||'').match(re); return m? m[1] : '' }
function maqDe(centro){ return codigo(centro,/\(([^()]+)\)\s*$/).trim() || String(centro||'').trim() }
function opDe(s){ s=String(s||'').trim(); var m=s.match(/^(.*?)\s*\((\d+)\)\s*$/); return m? {nome:m[1].trim(), num:String(+m[2])} : {nome:s, num:''} }
/* números: aceita 2300, "2300.5" e o formato do Fiori "2.300,00" */
function n0(v){ if(v==null||v==='') return 0; if(typeof v==='number') return v; var t=String(v).replace(/\s/g,'').replace(/[A-Za-z]+$/,'');
  if(t.indexOf(',')>=0) t=t.replace(/\./g,'').replace(',','.'); var n=parseFloat(t); return isFinite(n)? n : 0 }
/* chave estável de um evento: o SAP não traz n.º de documento na exportação, por isso usa-se
   máquina + instante (ao segundo) + evento + ordem + n.º de ocorrência igual (para eventos repetidos no mesmo segundo) */
function normalizar(linhas, cab){
  var mc=mapearColunas(cab), m=mc.map, out=[], erros=[], vistos={};
  if(mc.falta.length) return {eventos:[], erros:[{linha:0, msg:'Faltam colunas: '+mc.falta.join(', ')+'.'+(mc.falta.indexOf('Centro trabalho')>=0? ' No Fiori (ZKPI-opreport), acrescente a coluna "Centro trabalho" à tabela (roda dentada › Colunas) e guarde a variante antes de exportar.' : '')}], colunas:mc};
  linhas.forEach(function(r, i){ if(!r || r.every(function(v){ return v==null||v==='' })) return;
    var centro=r[m.centro], s=segDe(r[m.data], r[m.hora]);
    if(!centro || s==null){ erros.push({linha:i+2, msg:'Linha sem máquina ou sem data/hora'}); return }
    var op=opDe(r[m.op]), e={
      maq:maqDe(centro), centro:String(centro).trim(), s:s, of:String(r[m.of]==null?'':r[m.of]).trim(),
      ev:codigo(r[m.evento],/\((\d+)\)\s*$/), evNome:String(r[m.evento]||'').replace(/\s*\(\d+\)\s*$/,''),
      mot:codigo(r[m.motivo],/\((Z\d+)\)\s*$/), motNome:String(r[m.motivo]||'').replace(/\s*\(Z\d+\)\s*$/,''),
      qIn:n0(r[m.qIn]), qCons:n0(r[m.qCons]), qOut:n0(r[m.qOut]), um:m.um!=null? String(r[m.um]||'') : '',
      op:op.nome, opNum:op.num, mat:m.mat!=null? String(r[m.mat]||'') : '', matNome:m.matNome!=null? String(r[m.matNome]||'') : '',
      cart:m.cart!=null? String(r[m.cart]||'').replace(/\s*\(\d+\)\s*$/,'') : '', cli:m.cli!=null? String(r[m.cli]||'').trim() : '', cort:m.cort!=null? String(r[m.cort]||'').trim() : '',
      linha:i+2};
    var k0=e.maq+'|'+e.s+'|'+e.ev+'|'+e.of, n=(vistos[k0]=(vistos[k0]||0)+1); e.k=k0+'|'+n;
    out.push(e) });
  out.sort(function(a,b){ return a.maq<b.maq?-1 : a.maq>b.maq?1 : a.s-b.s || a.linha-b.linha });
  return {eventos:out, erros:erros, colunas:mc};
}

/* ---------- 2) correções do supervisor ---------- */
/* correção = {k (chave do evento), campo:'fim'|'motivo'|'op'|'qOut'|'anular', valor, original, por, em, estado}
   'fim' = fim efetivo do segmento que começa neste evento (segundos); o resto do intervalo até ao evento seguinte fica "sem tempo" */
function aplicarCorrecoes(evs, corr){
  var C={}; (corr||[]).forEach(function(c){ if(c && c.k && c.estado!=='anulada') (C[c.k]=C[c.k]||[]).push(c) });
  return evs.map(function(e){ var cs=C[e.k]; if(!cs) return e; var x=Object.assign({}, e, {corr:{}});
    cs.forEach(function(c){ if(c.confirmado){ x.corr[c.campo]={de:c.original, para:'confirmado', por:c.por, em:c.em}; return }
      if(c.campo==='motivo'){ x.mot=c.valor; x.motNome=c.nome||c.valor } else if(c.campo==='op'){ var o=opDe(c.valor); x.op=o.nome; x.opNum=o.num||x.opNum }
      else if(c.campo==='qOut') x.qOut=n0(c.valor); else if(c.campo==='refeicao') x.refeicaoMin=n0(c.valor); else if(c.campo==='fim') x.fim=+c.valor; else if(c.campo==='anular') x.anulado=true;
      x.corr[c.campo]={de:c.original, para:c.valor, por:c.por, em:c.em} });
    return x });
}

/* ---------- 3) segmentos: tempo de cada evento de tempo até ao seguinte da mesma máquina ---------- */
/* opções: regraExcel (por defeito true) = soma as horas como a BD!_2026: se o evento seguinte é noutro dia
   conta (hora seguinte + 24 − hora), mesmo que passem vários dias. */
function segmentos(evs, opc){ opc=opc||{}; var rx=opc.regraExcel!==false, seg=[], i, j;
  evs=evs.filter(function(e){ return !e.anulado });
  /* só os eventos de tempo abrem segmentos. (A BD!_2026 também conta a 1.ª linha de cada máquina no ficheiro; aqui não,
     porque os dados são guardados por semana e essa linha já pertence ao último segmento da semana anterior.) */
  for(i=0;i<evs.length;i++){ var e=evs[i]; if(!EV_TEMPO[e.ev] || e.fronteira) continue;
    for(j=i+1;j<evs.length && evs[j].maq===e.maq && !EV_TEMPO[evs[j].ev];j++){}
    var nx=j<evs.length && evs[j].maq===e.maq? evs[j] : null, dur=0;
    if(nx){ var dA=Math.floor(e.s/DIA), dB=Math.floor(nx.s/DIA), hA=e.s-dA*DIA, hB=nx.s-dB*DIA;
      dur= dA===dB? hB-hA : rx? hB+DIA-hA : nx.s-e.s }
    var real=nx? nx.s-e.s : 0, fimC=e.fim!=null && e.fim>e.s? e.fim : null;
    var x={e:e, nx:nx, ini:e.s, dur:dur/3600, real:real/3600, aberto:!nx};
    if(fimC!=null){ x.durOrig=x.dur; x.dur=nx? Math.min(x.dur, (fimC-e.s)/3600) : (fimC-e.s)/3600; x.fimCorr=fimC; x.aberto=false }
    seg.push(x) }
  /* BD!_2026: AA = SUMIFS(Z; hora; data; máquina). Dois eventos de tempo no mesmo segundo recebem ambos a soma do grupo
     (o tempo conta duas vezes). Replica-se para bater com o PDF; a regra "evento-duplicado" avisa o supervisor. */
  if(rx){ for(i=0;i<seg.length;){ for(j=i+1;j<seg.length && seg[j].e.maq===seg[i].e.maq && seg[j].ini===seg[i].ini;j++){}
    if(j-i>1){ var tot=0; for(var q=i;q<j;q++) tot+=seg[q].dur; for(q=i;q<j;q++){ seg[q].durGrupo=seg[q].dur; seg[q].dur=tot; seg[q].dup=j-i } } i=j } }
  return seg;
}
/* classificação de um segmento nas colunas AC..AL da BD!_2026 */
function classificar(g){
  var e=g.e, AA=g.dur, of=+e.of||0, t=e.mot? TIPO_MOT[e.mot] : null, r={ht:0,sTempo:0,aprov:0,setup:0,manut:0,avaria:0,falta:0,probTroc:0,parProd:0,parNProd:0,iniciar:0,refeicao:0,semTipo:0};
  if(t===undefined) t=null;
  r.manut= (of>4000000 && of<5000000) || t===4 ? AA : 0;
  r.sTempo= t===0? AA-r.manut : 0;
  r.aprov= r.sTempo===0 && ((of>3000000 && of<4000000) || t===3 || t===5)? AA : 0;
  r.setup= (e.ev==='08' || t===2)? AA-r.manut-r.aprov : 0;
  r.avaria= t===7? AA : 0; r.falta= t===8? AA : 0; r.probTroc= (t===6||t===9)? AA : 0; r.parProd= t===10? AA : 0; r.parNProd= t===1? AA : 0;
  r.refeicao= t===3 && r.sTempo===0? AA : 0;
  r.ht=AA-r.sTempo-r.aprov-r.manut;
  r.iniciar= e.ev==='01'? AA : 0;
  r.semTipo= e.ev==='02' && t==null? AA : 0;
  /* refeição em falta confirmada pelo supervisor: sai das horas trabalhadas (como uma refeição registada) */
  if(e.refeicaoMin>0 && r.ht>0){ var m=Math.min(r.ht, e.refeicaoMin/60); r.ht-=m; r.aprov+=m; r.refeicao+=m; if(r.iniciar) r.iniciar=Math.max(0,r.iniciar-m) }
  return r;
}

/* ---------- 4) factos: tabela-mãe agregada (máquina × dia × turno × operador × OF) ---------- */
var MED=['ht','sTempo','aprov','setup','manut','avaria','falta','probTroc','parProd','parNProd','iniciar','refeicao','semTipo','qOut','qIn','dur','nCorr'];
function factos(evs, corr, opc){
  var E=aplicarCorrecoes(evs, corr), seg=segmentos(E, opc), F={}, k, f;
  var chave=function(e){ var p=periodo(e.s), t=turnoDe(e.s); return [e.maq,t.dia,t.turno,p.dia,e.opNum||e.op,e.of].join('|') };
  var novo=function(e){ var p=periodo(e.s), t=turnoDe(e.s); var o={maq:e.maq, dia:t.dia, turno:t.turno, diaCal:p.dia, ano:p.ano, mes:p.mes, sem:p.sem, anoSem:p.anoSem,
      op:e.op, opNum:e.opNum, of:e.of, mat:e.mat, matNome:e.matNome, cli:e.cli, cort:e.cort, cart:e.cart}; MED.forEach(function(m){ o[m]=0 }); return o };
  seg.forEach(function(g){ k=chave(g.e); f=F[k]||(F[k]=novo(g.e)); var c=classificar(g); Object.keys(c).forEach(function(m){ f[m]+=c[m] }); f.dur+=g.dur; if(g.e.corr) f.nCorr++ });
  E.forEach(function(e){ if(e.anulado || e.fronteira) return; k=chave(e); f=F[k]||(F[k]=novo(e)); if(!e.qOut && !e.qIn) return; f.qOut+=e.qOut; f.qIn+=e.qIn; if(e.corr&&e.corr.qOut) f.nCorr++ });
  return Object.keys(F).map(function(k){ return F[k] });
}

/* ---------- 5) agregar e calcular os indicadores (rácios sempre a partir dos totais) ---------- */
function maqInfo(id){ return MAQ.filter(function(m){ return m.id===id })[0] || {id:id, nome:id, setor:'Outros', obj:0} }
function somar(fs, objMap){
  var t={hDisp:0, ofs:{}, objH:0}; MED.forEach(function(m){ t[m]=0 });
  fs.forEach(function(f){ MED.forEach(function(m){ t[m]+=f[m]||0 }); if(f.of) t.ofs[f.maq+'|'+f.of]=1; var o=(objMap&&objMap[f.maq]!=null)? objMap[f.maq] : maqInfo(f.maq).obj; t.objH+=o*(f.ht||0) });
  return t }
function indicadores(t, hDisp){
  var nE=Object.keys(t.ofs).length, parNP=t.avaria+t.falta+t.probTroc+t.parNProd, parP=t.parProd+t.manut, obj=t.ht&&t.objH? t.objH/t.ht : null, up=t.ht? t.qOut/t.ht : null;
  return {hDisp:hDisp==null? null : hDisp, ht:t.ht, tiragem:t.qOut, obj:obj, uptime:up, desvio:(up!=null&&obj)? up/obj-1 : null,
    velocidade:t.iniciar? t.qOut/t.iniciar : null, tms:nE? t.setup*60/nE : null, entradas:nE, lote:nE? t.qOut/nE : null,
    hParagem:parNP+parP, hParNProg:parNP, hAvaria:t.avaria, hParProg:parP, hManut:t.manut, hSetup:t.setup, hIniciar:t.iniciar, nCorr:t.nCorr};
}

/* relatório no formato do PDF "Indicadores de Produção": colunas por máquina e TOTAL por setor (3B).
   filtro(f) escolhe os factos do período; hDisp = {maq: horas disponíveis do período}; obj = {maq: objetivo}.
   TOTAL: soma das parcelas; Uptime = tiragem/horas; Objetivo = média dos objetivos pesada pelas horas trabalhadas;
   Velocidade e TMS não têm total (como no PDF). */
function relatorio(fs, filtro, hDisp, obj){
  var por={}; fs.forEach(function(f){ if(filtro(f)) (por[f.maq]=por[f.maq]||[]).push(f) });
  var cols=[];
  SETORES.forEach(function(st){ var ms=MAQ.filter(function(m){ return m.setor===st }), acc=[];
    ms.forEach(function(m){ var t=somar(por[m.id]||[], obj); acc=acc.concat(por[m.id]||[]); cols.push({id:m.id, nome:m.nome, setor:st, ind:indicadores(t, hDisp? (hDisp[m.id]||0) : null)}) });
    if(COM_TOTAL[st]){ var t=somar(acc, obj), hd=hDisp? ms.reduce(function(a,m){ return a+(hDisp[m.id]||0) },0) : null, ind=indicadores(t, hd); ind.velocidade=null; ind.tms=null; cols.push({id:'TOTAL '+st, nome:'TOTAL 3B', setor:st, total:true, ind:ind}) } });
  return cols;
}

/* ---------- 6) validação: regras que geram ocorrências para o supervisor ---------- */
/* cada regra: {id, nome, verificar(ctx) → [ocorrência]}. Ocorrência:
   {regra, k (evento), maq, dia, turno, op, of, campo, valor (importado), motivo, acao, sugestao, sugestaoTxt, afeta:[indicadores]} */
var REGRAS=[];
function regra(r){ REGRAS.push(r) }
function ctxDe(evs, corr, horas, opc){ var E=aplicarCorrecoes(evs, corr), mx=0; E.forEach(function(e){ if(e.s>mx) mx=e.s });
  return {eventos:E, seg:segmentos(E), corr:corr||[], horas:horas||[], maxS:mx, tol:((opc&&opc.tolFimMin)!=null? opc.tolFimMin : 30)*60} }
function horasTurno(horas, maq, dia, turno){ var h=(horas||[]).filter(function(x){ return x.maq===maq && x.data===dia && x.turno===turno })[0]; return h? h : null }

/* R1 · registo não fechado no fim do turno: o último evento de tempo do turno fica aberto até ao turno seguinte
   (ou até ao fim do ficheiro) e as horas apuradas não batem com o horário previsto */
regra({id:'fim-turno', nome:'Registo não fechado no fim do turno', afeta:['Horas trabalhadas','Uptime','Velocidade','Horas de paragem'],
  verificar:function(c){ var out=[];
    c.seg.forEach(function(g){ var e=g.e; var t=turnoDe(e.s), L=limitesTurno(t.dia,t.turno);
      if(e.ev==='02' && TIPO_MOT[e.mot]===0) return;   /* já é "fim de turno"/sem tempo */
      var fimEf=g.nx? g.nx.s : null, passa=fimEf==null? L.fim+c.tol<c.maxS : fimEf>L.fim+c.tol;
      if(!passa || e.fronteira) return;
      var h=horasTurno(c.horas, e.maq, t.dia, t.turno), prev=h&&h.disp>0? h.disp : (L.fim-L.ini)/3600;
      var apur=c.seg.filter(function(x){ var tx=turnoDe(x.e.s); return x.e.maq===e.maq && tx.dia===t.dia && tx.turno===t.turno }).reduce(function(s,x){ return s+x.dur },0);
      var sug=L.ini+Math.round(prev*3600); if(sug<=e.s) sug=L.fim;
      out.push({k:e.k, campo:'fim', valor:fimEf==null? 'sem fim' : ymd(fimEf)+' '+hm(fimEf), valorNum:fimEf,
        motivo:(EV_NOME[e.ev]||e.evNome)+(e.motNome?' · '+e.motNome:'')+' às '+hm(e.s)+' sem fecho no fim do turno: '+(fimEf==null? 'não há evento seguinte no ficheiro, o tempo fica a zero.' : 'o tempo corre até '+ymd(fimEf)+' '+hm(fimEf)+' ('+fmtH(g.dur)+' contadas).'),
        acao:'Confirmar a hora de fim real deste registo (ou a duração efetiva). Horário previsto do turno: '+hm(L.ini)+'–'+hm(L.fim)+(h&&h.disp>0?' · '+fmtH(prev)+' disponíveis registadas':' · 8 h de referência, das quais '+REFEICAO_MIN+' min de refeição')+'. Contado neste turno: '+fmtH(apur)+'.',
        apurado:apur, previsto:prev,
        sugestao:sug, sugestaoTxt:hm(sug)+' (fim do horário previsto)'}) });
    return out } });
/* R2 · paragem sem motivo: evento "Parar" sem motivo conta como trabalhado mas não entra em nenhuma paragem */
/* R2 */ regra({id:'parar-sem-motivo', nome:'Paragem sem motivo', afeta:['Horas de paragem','Horas trabalhadas'],
  verificar:function(c){ return c.seg.filter(function(g){ return g.e.ev==='02' && !g.e.mot && g.dur>=0.25 }).map(function(g){ var e=g.e;
    return {k:e.k, campo:'motivo', valor:'(vazio)', motivo:'Paragem de '+fmtH(g.dur)+' às '+hm(e.s)+' sem motivo: conta como hora trabalhada e não aparece nas paragens.', acao:'Escolher o motivo da paragem.', sugestao:null} }) } });
/* R3 · evento sem operador */
regra({id:'sem-operador', nome:'Registo sem operador', afeta:['Indicadores por operador'],
  verificar:function(c){ return c.seg.filter(function(g){ return !g.e.op && g.dur>0 }).map(function(g){ var e=g.e;
    return {k:e.k, campo:'op', valor:'(vazio)', motivo:'Registo de '+fmtH(g.dur)+' sem operador.', acao:'Indicar o operador que estava na máquina.', sugestao:null} }) } });
/* R4 · produção num turno sem horas disponíveis registadas pelo supervisor */
regra({id:'sem-horas', nome:'Produção sem horas disponíveis', afeta:['Horas disponíveis'], porTurno:true,
  verificar:function(c){ if(!c.horas.length) return []; var vis={}, out=[];
    c.seg.forEach(function(g){ var e=g.e; if(!(g.dur>0.25) || TIPO_MOT[e.mot]===0) return; var t=turnoDe(e.s), kk=e.maq+'|'+t.dia+'|'+t.turno; if(vis[kk]) return; vis[kk]=1;
      var h=horasTurno(c.horas, e.maq, t.dia, t.turno); if(h && h.disp>0) return;
      var temDia=c.horas.some(function(x){ return x.data===t.dia }); if(!temDia) return;
      out.push({k:e.k, campo:'disp', valor:'0 h', motivo:'Há registos no SAP neste turno mas o registo de horas não tem horas disponíveis para a máquina.', acao:'Rever o registo de horas deste turno (Indicadores › Registo de horas).', sugestao:null, irHoras:true}) });
    return out } });

/* R6 · turno com 6 h ou mais de trabalho e sem refeição registada (o operador esqueceu-se do motivo Refeição) */
regra({id:'refeicao-em-falta', nome:'Refeição não registada', afeta:['Horas trabalhadas','Uptime','Velocidade'],
  verificar:function(c){ var T={}, out=[];
    c.seg.forEach(function(g){ var t=turnoDe(g.e.s), k=g.e.maq+'|'+t.dia+'|'+t.turno, x=T[k]=T[k]||{ht:0, ref:0, maior:null}, cl=classificar({dur:g.dur, e:Object.assign({}, g.e, {refeicaoMin:0})});
      x.ht+=cl.ht; if(TIPO_MOT[g.e.mot]===3) x.ref+=g.dur; if(g.e.ev==='01' && (!x.maior || g.dur>x.maior.dur)) x.maior=g });
    Object.keys(T).forEach(function(k){ var x=T[k]; if(x.ht<6 || x.ref>=5/60 || !x.maior) return;
      out.push({k:x.maior.e.k, campo:'refeicao', valor:'0 min', motivo:'Turno com '+fmtH(x.ht)+' trabalhadas e nenhuma refeição registada: os '+REFEICAO_MIN+' min de refeição estão a contar como trabalho.',
        acao:'Confirmar com o operador se fez a refeição; se sim, descontar '+REFEICAO_MIN+' min (ficam como refeição, fora das horas trabalhadas).', sugestao:REFEICAO_MIN, sugestaoTxt:REFEICAO_MIN+' min de refeição'}) });
    return out } });
/* R5 · eventos de tempo repetidos no mesmo segundo: a BD!_2026 conta o tempo duas vezes */
regra({id:'evento-duplicado', nome:'Evento repetido no mesmo segundo', afeta:['Horas trabalhadas','Uptime','Horas de paragem'],
  verificar:function(c){ return c.seg.filter(function(g){ return g.dup>1 && g.durGrupo===0 }).map(function(g){ var e=g.e;
    return {k:e.k, campo:'anular', valor:(EV_NOME[e.ev]||e.evNome)+(e.motNome?' · '+e.motNome:'')+' às '+hm(e.s), motivo:'O SAP tem '+g.dup+' eventos de tempo no mesmo segundo nesta máquina: o tempo seguinte ('+fmtH(g.dur)+') é contado '+g.dup+' vezes.', acao:'Confirmar que é um registo repetido e anulá-lo.', sugestao:'1', sugestaoTxt:'anular o registo repetido'} }) } });
function fmtH(h){ var m=Math.round((h||0)*60); return Math.floor(m/60)+' h '+('0'+(m%60)).slice(-2) }
/* corre todas as regras; uma ocorrência fica "resolvida" se houver correção/confirmação para (k, campo) */
function validar(evs, corr, horas, opc){
  var c=ctxDe(evs, corr, horas, opc), res=[], feitas={};
  (corr||[]).forEach(function(x){ if(x.estado!=='anulada') feitas[x.k+'|'+x.campo]=x });
  REGRAS.forEach(function(r){ var l=[]; try{ l=r.verificar(c)||[] }catch(err){ l=[] }
    var porK={}; c.eventos.forEach(function(x){ porK[x.k]=x });
    l.forEach(function(o){ var e=porK[o.k]||{}, t=e.s!=null? turnoDe(e.s) : {};
      o.regra=r.id; o.regraNome=r.nome; o.afeta=r.afeta; o.maq=e.maq; o.dia=t.dia; o.turno=t.turno; o.op=e.op; o.of=e.of; o.hora=e.s!=null? hm(e.s) : '';
      o.id=r.id+'|'+o.k+'|'+o.campo; var f=feitas[o.k+'|'+o.campo]; o.estado=f? 'resolvida' : 'pendente'; if(f) o.resolucao=f; res.push(o) }) });
  /* correções feitas cujo evento já não está nos dados (nova extração) */
  var ks={}; c.eventos.forEach(function(e){ ks[e.k]=1 });
  (corr||[]).forEach(function(x){ if(x.estado!=='anulada' && x.k && !ks[x.k] && x.periodo && evs.length && evs.some(function(e){ return e.maq===x.maq })) res.push({regra:'corr-orfa', regraNome:'Correção sem registo', k:x.k, campo:x.campo, maq:x.maq, dia:x.dia, turno:x.turno, op:x.op, of:x.of,
    valor:String(x.valor), motivo:'A nova extração do SAP já não tem o registo que foi corrigido.', acao:'Ver se o SAP já foi corrigido na origem; se sim, anular esta correção.', estado:'pendente', id:'corr-orfa|'+x.k+'|'+x.campo, afeta:['Horas trabalhadas'], orfa:x.id}) });
  return res;
}

/* ---------- 7) reimportação: novos, alterados e correções afetadas ---------- */
var CAMPOS_CMP=['mot','qOut','qIn','op','opNum','cli','cort','mat'];
function comparar(antigos, novos, corr){
  var A={}, r={novos:[], alterados:[], iguais:0, desaparecidos:[], corrAfetadas:[]}; antigos.forEach(function(e){ A[e.k]=e });
  novos.forEach(function(e){ var a=A[e.k]; if(!a){ r.novos.push(e); return } delete A[e.k];
    var dif=CAMPOS_CMP.filter(function(c){ return String(a[c]==null?'':a[c])!==String(e[c]==null?'':e[c]) });
    if(dif.length) r.alterados.push({e:e, antes:a, campos:dif}); else r.iguais++ });
  r.desaparecidos=Object.keys(A).map(function(k){ return A[k] });
  var mud={}; r.alterados.forEach(function(x){ mud[x.e.k]=x }); r.desaparecidos.forEach(function(e){ mud[e.k]={e:e, desapareceu:true} });
  (corr||[]).forEach(function(c){ if(c.estado!=='anulada' && mud[c.k]) r.corrAfetadas.push({c:c, m:mud[c.k]}) });
  return r;
}

/* compactar eventos para guardar (um documento por semana; listas de listas não, por causa do Firestore) */
var CMP=['maq','s','of','ev','mot','qIn','qCons','qOut','op','opNum','mat','matNome','cli','cort','cart','k','um','centro','evNome','motNome'];
function compactar(evs){ return JSON.stringify(evs.map(function(e){ return CMP.map(function(c){ return e[c]==null? '' : e[c] }) })) }
function descompactar(s){ var L=typeof s==='string'? JSON.parse(s) : s; return L.map(function(a){ var e={}; CMP.forEach(function(c,i){ e[c]=a[i] }); e.s=+e.s; e.qIn=+e.qIn||0; e.qCons=+e.qCons||0; e.qOut=+e.qOut||0; return e }) }

var API={semaforo:semaforo, REFEICAO_MIN:REFEICAO_MIN, NOME_COL:NOME_COL, EV_TEMPO:EV_TEMPO, EV_NOME:EV_NOME, TIPO_MOT:TIPO_MOT, TIPO_NOME:TIPO_NOME, MAQ:MAQ, SETORES:SETORES, COM_TOTAL:COM_TOTAL, TURNOS:TURNOS, MED:MED,
  serialDe:serialDe, segDe:segDe, ymd:ymd, hm:hm, semanaExcel:semanaExcel, periodo:periodo, turnoDe:turnoDe, limitesTurno:limitesTurno, fmtH:fmtH,
  mapearColunas:mapearColunas, normalizar:normalizar, aplicarCorrecoes:aplicarCorrecoes, segmentos:segmentos, classificar:classificar,
  factos:factos, somar:somar, indicadores:indicadores, relatorio:relatorio, maqInfo:maqInfo, REGRAS:REGRAS, regra:regra, validar:validar, comparar:comparar,
  compactar:compactar, descompactar:descompactar, opDe:opDe, maqDe:maqDe};
if(typeof module!=='undefined' && module.exports) module.exports=API; else root.KPICore=API;
})(typeof window!=='undefined'? window : this);
