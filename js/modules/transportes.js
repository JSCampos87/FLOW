/* Logística › Planeamento de transportes (rota #transportes) — pedido do João, 17/12/2026.
   Ciclo completo: SAP → entregas por planear → regras dos clientes → viagens sugeridas (rotas e horários) → carga 2D/3D →
   fluxos entre armazéns (GLP, PTG Pedroso, PTG Aguda) → registo do que aconteceu → indicadores.
   - Dados da SAP: flow_log_sap (scripts/logistica_sap.ps1 lê a ZSD_002 e a ZSD_REMESSAS, só visualização, de hora a hora).
   - Regras por cliente e local de entrega: log_regras (um documento por cliente).
   - Plano de cada dia: log_viagens/<AAAA-MM-DD> {viagens, origem, ponto, transf}.
   - Frota, locais e parâmetros: config/logFrota.
   O otimizador corre no browser: junta entregas em viagens (poupanças de Clarke-Wright com janelas horárias, capacidade e
   várias origens), ordena as paragens (vizinho mais próximo + 2-opt) e escolhe o camião mais pequeno onde a carga cabe.
   A carga: pilhas (no máximo 2 níveis; restos de grupagem até 3, se couberem) arrumadas em filas ao longo da caixa, pela ordem
   inversa das descargas (a última entrega vai à frente). */
(function(){
var A=App, S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, fdate=A.fdate, I=window.Impressao, C='var(--c-log)', MOD='Logística';
var fv=I.fv, F=I.F, selOpts=I.selOpts, bindFilters=I.bindFilters;

/* ---------- parâmetros (valores de mercado europeu; editáveis em Frota e parâmetros) ---------- */
var TIPOS_DEF=[
  {id:'galera', nome:'Galera standard (lona)', L:1360, W:248, H:270, kg:24000, custoKm:1.15, custoFixo:90, consumo:31},
  {id:'mega', nome:'Galera mega', L:1360, W:248, H:300, kg:24000, custoKm:1.20, custoFixo:95, consumo:32},
  {id:'rigido26', nome:'Camião rígido 26 t', L:960, W:245, H:270, kg:14000, custoKm:1.00, custoFixo:75, consumo:28},
  {id:'rigido18', nome:'Camião rígido 18 t', L:720, W:245, H:260, kg:9000, custoKm:0.90, custoFixo:65, consumo:24},
  {id:'furgao', nome:'Furgão 3,5 t', L:420, W:200, H:200, kg:1100, custoKm:0.50, custoFixo:35, consumo:11}];
/* posições aproximadas dos armazéns externos: confirmar arrastando o ponto no separador Fluxos */
var LOCAIS_DEF=[
  {id:'GLP', nome:'Graphicsleader (fábrica)', curto:'GLP', lat:41.082552, lon:-8.579260},
  {id:'PTG', nome:'PTG Pedroso (produto acabado)', curto:'PTG', lat:41.0790, lon:-8.5690, aprox:true},
  {id:'AGU', nome:'PTG Aguda (matéria-prima)', curto:'Aguda', lat:41.0480, lon:-8.6520, aprox:true}];
var PAL={EUR:{n:'EUR 120×80', l:120, w:80}, IND:{n:'Industrial 120×100', l:120, w:100}, MEIA:{n:'Meia palete 80×60', l:80, w:60}};
function cfg(){ var c=A.cfg('logFrota')||{}, loc={}; (c.locais||[]).forEach(function(l){ loc[l.id]=l });
  return {tipos:c.tipos&&c.tipos.length? c.tipos : TIPOS_DEF, locais:LOCAIS_DEF.map(function(l){ return Object.assign({}, l, loc[l.id]||{}) }),
    saida:c.saida||'07:00', vel:+c.vel||62, velEN:+c.velEN||50, velAE:+c.velAE||80, kmEN:+c.kmEN||25, fator:+c.fator||1.25, cargaMin:+c.cargaMin||30, descargaMin:+c.descargaMin||40, maxH:+c.maxH||12, maxParagens:+c.maxParagens||8,
    empilhar:+c.empilhar||2, niveisRestos:+c.niveisRestos||3, grupagem:c.grupagem!==false, pesoPal:+c.pesoPal||350, alturaPal:+c.alturaPal||1200, origem:c.origem||'PTG',
    co2l:+c.co2l||2.68, pesos:c.pesos||{}} }
function tipo(id){ var T=cfg().tipos; return T.filter(function(t){ return t.id===id })[0]||T[0] }
function local(id){ return cfg().locais.filter(function(l){ return l.id===id })[0]||null }
function podeEd(){ return !!S.db && A.can('logistica') }

/* ---------- utilitários ---------- */
function uid(){ return Math.random().toString(36).slice(2,9)+Date.now().toString(36).slice(-3) }
function nrm(s){ return String(s==null?'':s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,' ').trim() }
var STOP={de:1,da:1,do:1,das:1,dos:1,sa:1,s:1,a:1,lda:1,sl:1,unipessoal:1,portugal:1,produtos:1,alimentares:1,comp:1,ind:1};
function tok(s){ return nrm(s).split(' ').filter(function(x){ return x.length>2 && !STOP[x] }) }
function parecido(a,b){ var ta=tok(a), tb=tok(b); if(!ta.length||!tb.length) return 0; var n=ta.filter(function(x){ return tb.indexOf(x)>=0 }).length; return n/Math.min(ta.length,tb.length) }
function numSap(v){ var s=String(v==null?'':v).replace(/[\s  ]/g,''), neg=/-$/.test(s); s=s.replace(/-$/,''); var n=A.num(s); return n==null||isNaN(n)? 0 : (neg? -n : n) }
function iso(d){ var m=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(d||'').trim()); return m? m[3]+'-'+m[2]+'-'+m[1] : '' }
function addDias(d, n){ var x=new Date(d+'T12:00:00'); x.setDate(x.getDate()+n); return x.toISOString().slice(0,10) }
function dsem(d){ return new Date(d+'T12:00:00').getDay() }
function hm(min){ if(min==null||isNaN(min)) return '–'; min=Math.round(min); var d=Math.floor(min/1440); min-=d*1440; return ('0'+Math.floor(min/60)).slice(-2)+':'+('0'+min%60).slice(-2)+(d?' (+'+d+'d)':'') }
function minDe(t){ var m=/^(\d{1,2})[:h]?(\d{2})?$/.exec(String(t||'').trim()); return m? +m[1]*60+(+m[2]||0) : null }
function hav(a,b){ var R=6371, r=Math.PI/180, dl=(b.lat-a.lat)*r, dn=(b.lon-a.lon)*r, h=Math.pow(Math.sin(dl/2),2)+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.pow(Math.sin(dn/2),2); return 2*R*Math.asin(Math.sqrt(h)) }
/* duração em horas e minutos («16 h 11») */
function dur(min){ if(min==null||isNaN(min)) return '–'; min=Math.round(min); return Math.floor(min/60)+' h '+('0'+min%60).slice(-2) }
/* tempo de condução de um troço: os primeiros km em estrada nacional/cidade, o resto em autoestrada (camião) */
function tConduz(k, CF){ CF=CF||cfg(); var en=Math.min(k, CF.kmEN); return en/CF.velEN*60 + (k-en)/CF.velAE*60 }
function km(a,b){ return a&&b&&a.lat!=null&&b.lat!=null? hav(a,b)*cfg().fator : 0 }
function corSer(i){ return 'var(--s'+(i%8+1)+')' }
function corHex(i){ var v=getComputedStyle(document.documentElement).getPropertyValue('--s'+(i%8+1)).trim(); return v||'#2a78d6' }
function aviso(msg){ var el=$('tpSt'); if(el) el.textContent=msg||'' }

/* ---------- dados da SAP ---------- */
var _sap={k:null, v:null};
function tabelaSap(pref){ var cols=null, rows=[];
  A.list('log_sap').filter(function(d){ return String(d.id).indexOf(pref+'_')===0 }).sort(function(a,b){ return (+a.parte||0)-(+b.parte||0) }).forEach(function(d){
    try{ var j=JSON.parse(d.json||'{}'); cols=j.cols||cols; rows=rows.concat(j.rows||[]) }catch(e){} });
  return {cols:cols||[], rows:rows} }
function sap(){ var L=A.list('log_sap'); if(_sap.k===L) return _sap.v;
  var P=tabelaSap('pend'), R=tabelaSap('rem'), ix=function(T,c){ return T.cols.indexOf(c) }, g=function(T,r,c){ var i=ix(T,c); return i>=0? String(r[i]||'').trim() : '' };
  var SP=window.Embalamento&&Embalamento.specs? Embalamento.specs() : {}, CF=cfg(), linhas=[];
  P.rows.forEach(function(r){ if(g(P,r,'ABGRU')) return; if(/^85/.test(g(P,r,'VBELN_P').replace(/^0+/,''))) return;   /* guias 0085… não são entregas */
    var d=iso(g(P,r,'EDATU')), q=numSap(g(P,r,'ZZWMENG')), mm=g(P,r,'ZZMATNR').replace(/^0+/,''), enc=g(P,r,'VBELN').replace(/^0+/,''), it=g(P,r,'POSNR');
    if(!d || !(q>0)) return;
    var s=SP[mm]||{}, unP=+s.unPalete||0, pal=numSap(g(P,r,'ZZPALETES')), dim=dimPal(s.palete), alt=+s.alturaPalete||CF.alturaPal;
    var nPal=pal>0? Math.round(pal) : (unP? Math.ceil(q/unP) : 1), frac=unP? (q/unP)%1 : 0;
    /* tiras / pegas (Lactogal): a SAP conta mal as paletes. Regra da logística: até 799 999 uds = 1 palete; a partir de 800 000 = 2 (e mais 1 por cada 800 000) */
    var pega=/\b(pegas?|tiras?)\b/i.test(g(P,r,'MAKTX')); if(pega){ nPal=1+Math.floor(q/800000); frac=0; pal=nPal }
    var kgP=+CF.pesos[mm]||CF.pesoPal, id0=A.idKey(enc+'_'+it+'_'+d);
    var base={d:d, enc:enc, it:it, mm:mm, ped:g(P,r,'BSTNK'), desc:g(P,r,'MAKTX'), cli:g(P,r,'NAME1'), rem:g(P,r,'VBELN_P').replace(/^0+/,''),
      lote:g(P,r,'CHARG'), tipoDoc:g(P,r,'AUART'), ncli:String(s.nCliente||'').trim().replace(/^0+/,''), unP:unP, l:dim.l, w:dim.w, h:Math.round(alt/10), kg:kgP, palSap:pal>0, spec:!!(s.unPalete||s.alturaPalete)};
    /* linha com mais de 30 paletes: partes fixas de até 30 (cada parte pode ir num camião diferente) */
    var np=Math.ceil(nPal/30);
    if(np<=1) linhas.push(Object.assign({id:id0, q:q, pal:nPal, resto:frac>0.02 && frac<0.98? frac : 0}, base));
    else for(var pi=0;pi<np;pi++){ var pp=Math.floor(nPal/np)+(pi<nPal%np?1:0), ult=pi===np-1;
      linhas.push(Object.assign({id:id0+'~'+(pi+1), parte:(pi+1)+'/'+np, q:Math.round(q*pp/nPal), pal:pp, resto:ult && frac>0.02 && frac<0.98? frac : 0}, base)) } });
  var rem=R.rows.map(function(r){ return {d:iso(g(R,r,'WADAT')), kunnr:g(R,r,'KUNNR').replace(/^0+/,''), nome:g(R,r,'NAME1'), tr:g(R,r,'BOLNR'), est:g(R,r,'ESTADO')} });
  /* moradas da XD03 (logistica_sap.ps1 › ler_moradas.vbs): recebedores da mercadoria e de que clientes são */
  var M=tabelaSap('mor'), mor={}, porCli={}, ncliDe={};
  M.rows.forEach(function(r){ var code=g(M,r,'code').replace(/^0+/,''); if(!code) return; var o={code:code, name:g(M,r,'nome'), rua:g(M,r,'rua'), cp:g(M,r,'cp'), cidade:g(M,r,'cidade'), pais:g(M,r,'pais'), sap:true};
    o.morada=[o.rua, [o.cp, o.cidade].filter(Boolean).join(' '), o.pais].filter(Boolean).join(', '); o.clientes=g(M,r,'clientes').split(',').map(function(x){ return x.trim().replace(/^0+/,'') }).filter(Boolean); mor[code]=o;
    o.clientes.forEach(function(c){ (porCli[c]=porCli[c]||[]).push(code) }) });
  linhas.forEach(function(l){ if(l.ncli && !ncliDe[l.cli]) ncliDe[l.cli]=l.ncli });
  var lt=A.list('log_sap').filter(function(d){ return d.id==='_leitor' })[0]||{};
  _sap={k:L, v:{linhas:linhas, rem:rem, leitor:lt, mor:mor, porCli:porCli, ncliDe:ncliDe}}; return _sap.v }
/* tipo de palete da spec ("1200x800", "EUR", "120 x 100"…) */
function dimPal(t){ var s=String(t||''), m=/(\d{2,4})\s*[x×*]\s*(\d{2,4})/.exec(s);
  if(m){ var a=+m[1], b=+m[2]; if(a>300) a=a/10; if(b>300) b=b/10; return {l:Math.max(a,b), w:Math.min(a,b)} }
  if(/ind|iso|1000/i.test(s)) return {l:120, w:100}; if(/meia|half|600/i.test(s)) return {l:80, w:60}; return {l:120, w:80} }

/* ---------- clientes, regras e locais de entrega ---------- */
function ckDe(cli){ var c=A.canon? A.canon('cliente', cli) : cli; return A.idKey(nrm(c)||'x') }
function regra(cli){ return A.get('log_regras', ckDe(cli)) || null }
/* recebedores: moradas da SAP (XD03) + base do Mapa de entregas (log_rec) + localizações e alterações guardadas (log_recx) */
var _rc={k:null, v:null};
function recs(){ var sp=sap(), E=window.Entregas&&Entregas.recs? Entregas.recs() : {};
  if(_rc.v && _rc.k===sp && _rc.e===E) return _rc.v; var o={};
  Object.keys(sp.mor).forEach(function(k){ o[k]=Object.assign({}, sp.mor[k]) });
  Object.keys(E).forEach(function(k){ var x=E[k], b=o[k]||{}; o[k]=Object.assign({}, b, x, {clientes:b.clientes||x.clientes||[], name:x.name||b.name}) });
  _rc={k:sp, e:E, v:o}; _auto={}; return o }
var _auto={};
function pontoDe(rr, i){ return {id:'r'+rr.code, nome:rr.name+(rr.cidade?' · '+rr.cidade:''), rec:rr.code, morada:rr.morada||'', lat:rr.lat==null?null:rr.lat, lon:rr.lon==null?null:rr.lon, aprox:!!rr.aprox, auto:true} }
/* sem regra: os recebedores da mercadoria do cliente na SAP (n.º de cliente do artigo, XD03 › funções do parceiro RM);
   sem n.º, pelo nome na ZSD_REMESSAS e depois na base de recebedores. O primeiro é o que a ZSD_REMESSAS usa, se houver. */
function pontoAuto(cli){ var R=recs(); if(cli in _auto) return _auto[cli];
  var sp=sap(), nc=sp.ncliDe[cli], rms=sp.rem.filter(function(x){ return parecido(cli, x.nome)>=0.75 }), cods=[];
  if(nc && sp.porCli[nc]) cods=sp.porCli[nc].slice();
  rms.forEach(function(x){ if(sp.porCli[x.kunnr]) sp.porCli[x.kunnr].forEach(function(c){ if(cods.indexOf(c)<0) cods.push(c) }) });
  if(!cods.length) rms.forEach(function(x){ if(R[x.kunnr] && cods.indexOf(x.kunnr)<0) cods.push(x.kunnr) });
  if(!cods.length && nc && R[nc]) cods=[nc];
  if(!cods.length){ var c=Object.keys(R).map(function(k){ return R[k] }).filter(function(r){ return parecido(cli, r.name)>=0.75 }); if(c.length===1) cods=[c[0].code] }
  var pref=rms.map(function(x){ return x.kunnr }); cods.sort(function(a,b){ return (pref.indexOf(a)<0?1:0)-(pref.indexOf(b)<0?1:0) });
  return _auto[cli]=cods.filter(function(c){ return R[c] }).map(function(c){ return pontoDe(R[c]) }) }
function pontos(cli){ var r=regra(cli), R=recs(); if(r && (r.pontos||[]).length) return r.pontos.filter(function(p){ return p.ativo!==false }).map(function(p){ var x=p.rec&&R[p.rec];
  return Object.assign({}, p, p.lat==null&&x&&x.lat!=null? {lat:x.lat, lon:x.lon, aprox:!!x.aprox} : {}) });
  return pontoAuto(cli) }
function transporteSap(cli){ var x=sap().rem.filter(function(r){ return parecido(cli, r.nome)>=0.75 && r.tr }); return x.length? x[0].tr : '' }
/* "seg-sex 08:00-12:00 14:00-17:00; sab 08:00-12:00" → {1:[[480,720],[840,1020]],…}. Vazio = sem restrição */
var DS={dom:0,seg:1,ter:2,qua:3,qui:4,sex:5,sab:6};
function janelas(txt){ txt=String(txt||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[–—]/g,'-').trim(); if(!txt) return null; var out={};
  String(txt).split(/[;\n]/).forEach(function(seg){ seg=seg.trim(); if(!seg) return; var dias=[], m, re=/(dom|seg|ter|qua|qui|sex|sab)(?:\s*(?:a|-)\s*(dom|seg|ter|qua|qui|sex|sab))?/g;
    while((m=re.exec(seg))){ var a=DS[m[1]], b=m[2]!=null? DS[m[2]] : a; for(var i=a;;i=(i+1)%7){ dias.push(i); if(i===b) break } }
    if(/todos|diario/.test(seg)) dias=[0,1,2,3,4,5,6]; if(!dias.length) dias=[1,2,3,4,5];
    var hs=[], t=seg.replace(/(dom|seg|ter|qua|qui|sex|sab)(\s*(a|-)\s*(dom|seg|ter|qua|qui|sex|sab))?/g,' '), rt=/(\d{1,2})(?:[:h ](\d{2}))?\s*h?\s*(?:-|a|as|ate)\s*(\d{1,2})(?:[:h ](\d{2}))?/g;
    while((m=rt.exec(t))) hs.push([+m[1]*60+(+m[2]||0), +m[3]*60+(+m[4]||0)]);
    if(!hs.length) hs=[[0,1440]];
    dias.forEach(function(d){ out[d]=(out[d]||[]).concat(hs) }) });
  return out }
function janelasTxt(J){ if(!J) return 'sem restrição'; var n=['dom','seg','ter','qua','qui','sex','sáb'];
  return [1,2,3,4,5,6,0].map(function(d){ return n[d]+' '+(J[d]? J[d].map(function(h){ return hm(h[0])+'–'+hm(h[1]) }).join(' ') : 'fechado') }).join(' · ') }

/* ---------- aprendizagem: tempo de descarga real por local (mediana de pelo menos 3 registos) ---------- */
var _apr={k:null, v:{}};
function aprendido(){ var L=A.list('log_viagens'); if(_apr.k===L) return _apr.v; var t={};
  L.forEach(function(doc){ (doc.viagens||[]).forEach(function(v){ Object.keys(v.real||{}).forEach(function(k){ var x=v.real[k], a=minDe(x.cheg), b=minDe(x.saida); if(a!=null&&b!=null&&b>a) (t[k]=t[k]||[]).push(b-a) }) }) });
  var o={}; Object.keys(t).forEach(function(k){ var v=t[k].sort(function(a,b){ return a-b }); if(v.length>=3) o[k]={min:v[Math.floor(v.length/2)], n:v.length} });
  _apr={k:L, v:o}; return o }

/* ---------- plano do dia ---------- */
/* o dia seguinte de trabalho (domingo passa para segunda) */
/* dia útil: segunda a sexta; o sábado só conta se a ZSD_REMESSAS tiver entregas a clientes nesse dia */
function util(d){ var w=new Date(d+'T12:00:00').getDay(); return w>=1&&w<=5 || (w===6 && (mapaDia(d)||[]).length>0) }
function amanha(){ var d=addDias(A.today(),1); while(!util(d)) d=addDias(d,1); return d }
function dia(){ var d=fv('tpd', amanha()); return /^\d{4}-\d{2}-\d{2}$/.test(d)? d : A.today() }
function docDia(d){ var p=A.get('log_viagens', d||dia()); return p? JSON.parse(JSON.stringify(A.clean(p))) : {data:d||dia(), viagens:[], origem:{}, ponto:{}, transf:[]} }
function gravarDia(p){ p.origem=p.origem||{}; p.ponto=p.ponto||{}; p.transf=p.transf||[];
  var ctx=contexto(p.data, p); p.viagens.forEach(function(v){ var r=simular(v, ctx); v.res={km:+r.km.toFixed(1), min:Math.round(r.min), pal:r.carga.pal, kg:Math.round(r.carga.kg), area:+r.carga.area.toFixed(3), custo:Math.round(r.custo), co2:Math.round(r.co2), paragens:r.ent.length, viol:r.viol.length, dura:r.viol.filter(function(x){ return x.dura }).length, nTarde:r.ent.filter(function(e){ return e.tarde }).length} });
  return A.put('log_viagens', p.data, p) }
function mudar(fn){ var p=docDia(); if(fn(p)===false) return Promise.resolve(); return gravarDia(p).catch(function(e){ console.error(e); A.toast('Não foi possível gravar o plano.') }) }
/* linhas já postas numa viagem de outro dia (não voltam a aparecer por planear) */
function planeadasFora(d){ var o={}; A.list('log_viagens').forEach(function(doc){ if(doc.id===d) return; (doc.viagens||[]).forEach(function(v){ (v.linhas||[]).forEach(function(id){ o[id]=doc.id }) }) }); return o }

/* Mapa de entregas do dia = ZSD_REMESSAS (data planeada de saída), lida dia a dia com as remessas completas.
   Cada recebedor com o transporte da SAP (C01 PTG, C02 PTG… ou transportadora). Ficam de fora os armazéns internos e «TRANSP CLIENTE».
   Só guias 0080… (as 0085… não são entregas). Estado da remessa: A em construção, B fechada, C faturada; as faturadas planeiam-se na mesma
   (fatura-se antes de a carga sair). */
function interna(r){ return !r.nome || /^(pg |graphicsleader)/i.test(r.nome) || /transp\s*cliente/i.test(r.tr) }
function faturadas(d){ var o={}; sap().rem.forEach(function(r){ if(r.d===d && r.est==='C' && !interna(r)) o[r.nome]=1 }); return Object.keys(o) }
var _mp={k:null, v:{}};
function mapaDia(d){ var sp=sap(); if(_mp.k!==sp){ _mp={k:sp, v:{}} } if(d in _mp.v) return _mp.v[d]; var g={};
  var tem=false; sp.rem.forEach(function(r){ if(r.d!==d || interna(r)) return; tem=true;
    var k=r.kunnr+'|'+r.tr, e=g[k]=g[k]||{cod:r.kunnr, nome:r.nome, cam:r.tr, n:0}; e.n++ });
  var es=Object.keys(g).map(function(k){ return g[k] }); return _mp.v[d]=tem? es : null }
/* assinatura do mapa do dia: quando muda na SAP, o plano gravado refaz-se (as viagens fixas ficam) */
function mapaSig(d){ var es=mapaDia(d); return es? 'v4;'+es.map(function(e){ return e.cod+'|'+e.cam+'|'+e.n }).sort().join(';') : '' }
/* entradas do mapa a que pode pertencer uma linha da ZSD_002: pelo recebedor do cliente (XD03) ou pelo nome.
   Um cliente em vários transportes (ex.: Lactogal no C01 e no C02) tem várias; as linhas repartem-se pelo n.º de linhas de cada remessa. */
function doMapa(es, l, sp){ var cods=(l.ncli&&sp.porCli[l.ncli])||[], a=es.filter(function(e){ return e.cod && (e.cod===l.ncli || cods.indexOf(e.cod)>=0) });
  if(!a.length) a=es.filter(function(e){ return parecido(l.cli, e.nome)>=0.75 }); return a.length? a : null }
/* «C01 PTG» → camião 1 a sair da PTG; transportadora → o nome dela */
function camSap(tr){ var m=/^C\s*0*(\d+)\s*(\w+)?/i.exec(String(tr||'').trim()); return m? {nome:'C'+('0'+(+m[1])).slice(-2), org:m[2]&&local(m[2].toUpperCase())? m[2].toUpperCase() : ''} : {nome:String(tr||'').trim(), org:'', ext:true} }
/* contexto do dia: linhas candidatas (com origem e local de entrega) e paragens */
function contexto(d, p){ p=p||docDia(d); var CF=cfg(), sp=sap(), fora=planeadasFora(d), ant=+fv('tpa','0')||0, atr=fv('tpr','0')!=='0', L={}, st={}, mp=mapaDia(d), dentro={}, usadas={}, carga={};
  var naViagem={}; (p.viagens||[]).forEach(function(v){ (v.linhas||[]).forEach(function(id){ naViagem[id]=1 }) });
  sp.linhas.forEach(function(l){ if(fora[l.id]) return; if(!naViagem[l.id]){
      if(mp){ if(!(l.cli in dentro)) dentro[l.cli]=doMapa(mp, l, sp); if(!dentro[l.cli]) return;
        /* cliente do mapa: as linhas do dia e as que já têm remessa criada (até 5 dias à frente) */
        if(l.d>addDias(d, Math.max(ant, l.rem? 5 : 0))) return; if(l.d<d && !l.rem && (!atr || l.d<addDias(d,-45))) return }
      else { if(l.d>addDias(d, ant)) return; if(l.d<d && (!atr || l.d<addDias(d,-45))) return } }
    var ca=mp? (l.cli in dentro? dentro[l.cli] : (dentro[l.cli]=doMapa(mp, l, sp))) : null, e=null;
    if(ca){ e=ca.slice().sort(function(x,y){ return (carga[x.cod+'|'+x.cam]||0)/x.n-(carga[y.cod+'|'+y.cam]||0)/y.n })[0]; carga[e.cod+'|'+e.cam]=(carga[e.cod+'|'+e.cam]||0)+(l.pal||1) }
    var cs=e? camSap(e.cam) : null; if(e) usadas[e.cod+'|'+e.cam]=1;
    var r=regra(l.cli), ps=pontos(l.cli), pid=(p.ponto||{})[l.id], pt=ps.filter(function(x){ return x.id===pid })[0]||(e&&ps.filter(function(x){ return x.rec===e.cod })[0])||ps[0]||null;
    var org=(p.origem||{})[l.id] || (r&&r.origem) || (cs&&cs.org) || CF.origem;
    L[l.id]=Object.assign({}, l, {ponto:pt, org:org, regra:r, atrasada:l.d<d}, e? {camSap:e.cam, nomeRec:e.nome} : {}) });
  /* recebedores do mapa sem nenhuma linha na ZSD_002: entram com uma palete estimada por linha da remessa */
  if(mp){ var Rc=recs(); mp.forEach(function(e){ var cs=camSap(e.cam), id='rm_'+A.idKey(d+'_'+e.cod+'_'+cs.nome); if(usadas[e.cod+'|'+e.cam] || fora[id] || mp.some(function(x){ return x!==e && x.nome===e.nome && usadas[x.cod+'|'+x.cam] })) return;
    var ps=Rc[e.cod]? [pontoDe(Rc[e.cod])] : pontos(e.nome), r=regra(e.nome);
    L[id]={id:id, d:d, cli:e.nome, desc:'Remessa SAP sem linhas na ZSD_002 (paletes estimadas)', q:0, pal:e.n, estimado:true, l:120, w:80, h:Math.round(CF.alturaPal/10), kg:CF.pesoPal, resto:0,
      ponto:ps[0]||null, org:(p.origem||{})[id] || (r&&r.origem) || cs.org || CF.origem, regra:r, camSap:e.cam} }) }
  /* transferências entre armazéns: entram como linhas com origem e destino nos locais */
  (p.transf||[]).forEach(function(t){ var dst=local(t.para); if(!dst) return;
    L['tr_'+t.id]={id:'tr_'+t.id, transf:true, d:d, cli:'Transferência '+((local(t.de)||{}).curto||t.de)+' → '+dst.curto, desc:t.obs||'', q:0, pal:+t.pal||1, l:120, w:80, h:Math.round(CF.alturaPal/10), kg:CF.pesoPal, resto:0,
      ponto:{id:'loc_'+dst.id, nome:dst.nome, lat:dst.lat, lon:dst.lon, local:true}, org:t.de, regra:null} });
  Object.keys(L).forEach(function(id){ var l=L[id], k=stKey(l);
    var s=st[k]=st[k]||{key:k, cli:l.cli, ponto:l.ponto, regra:l.regra, linhas:[]}; s.linhas.push(l) });
  return {d:d, p:p, L:L, st:st, CF:CF, mapa:mp} }
/* chave da paragem: cliente + local; com transporte SAP, também o transporte (o mesmo cliente pode ir em dois camiões) */
function stKey(l){ return (l.camSap? A.idKey(l.camSap)+'#' : '')+(l.ponto? ckDe(l.cli)+'|'+l.ponto.id : 'sem|'+ckDe(l.cli)) }
function paragemDe(ctx, lid){ var l=ctx.L[lid]; return l? ctx.st[stKey(l)] : null }

/* ---------- carga: pilhas e arrumação no chão do camião ---------- */
function unidades(linhas, ordemStop){ var u=[];
  linhas.forEach(function(l){ var n=Math.max(1, Math.round(l.pal||1)), si=ordemStop(l);
    for(var i=0;i<n;i++){ var resto=l.resto && i===n-1, f=resto? l.resto : 1;
      u.push({key:l.id+'#'+i, lid:l.id, cli:l.cli, si:si, l:l.l||120, w:l.w||80, h:Math.max(25, Math.round((l.h||120)*(resto? Math.max(f,0.25) : 1))), kg:Math.round((l.kg||350)*f), resto:!!resto,
        niv:Math.min(cfg().empilhar, (l.regra&&+l.regra.empilhar)||9)}) } });
  return u }
function planCarga(v, ctx, ordem){ var T=tipo(v.tipo), CF=ctx.CF, ord={}; ordem.forEach(function(k,i){ ord[k]=i });
  var linhas=(v.linhas||[]).map(function(id){ return ctx.L[id] }).filter(Boolean);
  var u=unidades(linhas, function(l){ var s=paragemDe(ctx,l.id); return s&&ord[s.key]!=null? ord[s.key] : 99 });
  /* carrega primeiro o que se entrega por último (fica à frente); dentro da paragem, as mais pesadas em baixo */
  u.sort(function(a,b){ return b.si-a.si || b.kg-a.kg || b.h-a.h });
  var pil=[];
  u.forEach(function(x){ var p=pil.filter(function(s){ var top=s.n[s.n.length-1], tudoResto=s.n.every(function(y){ return y.resto }) && x.resto;
      var maxN=tudoResto? CF.niveisRestos : Math.min(x.niv, s.niv);
      return s.l===x.l && s.w===x.w && s.n.length<maxN && s.h+x.h<=T.H-5 && x.si<=top.si && x.kg<=top.kg*1.05 && (x.si===top.si || (CF.grupagem && x.resto)) })[0];
    if(p){ p.n.push(x); p.h+=x.h; p.kg+=x.kg; p.niv=Math.min(p.niv, x.niv) } else pil.push({n:[x], l:x.l, w:x.w, h:x.h, kg:x.kg, niv:x.niv, si:x.si}) });
  pil.forEach(function(s){ s.key=s.n.map(function(y){ return y.key }).join('+') });
  var man=v.layout||{}, pos=[], fora=[], X=0, rowD=0, Y=0, rowO=null;
  /* posições manuais (arrastadas no separador Carga) primeiro; as outras em filas a seguir */
  pil.forEach(function(s){ var m=man[s.key]; if(m){ var r=!!m.r; pos.push(Object.assign(s, {x:m.x, y:m.y, dx:r? s.w : s.l, dy:r? s.l : s.w, r:r, man:true})) } });
  if(pos.length) X=Math.max.apply(null, pos.map(function(s){ return s.x+s.dx }));
  pil.filter(function(s){ return !man[s.key] }).forEach(function(s){
    /* orientação: a que põe mais paletes lado a lado na largura */
    var oA=Math.floor(T.W/s.w), oB=Math.floor(T.W/s.l), r=oB>oA, dx=r? s.w : s.l, dy=r? s.l : s.w;
    if(rowO===null || Y+dy>T.W || (rowD && dx>rowD+1)){ X+=rowD; Y=0; rowD=0 }
    rowO=r; rowD=Math.max(rowD, dx);
    Object.assign(s, {x:X, y:Y, dx:dx, dy:dy, r:r}); Y+=dy;
    (X+dx>T.L? fora : pos).push(s) });
  var kg=pil.reduce(function(t,s){ return t+s.kg },0), area=pos.reduce(function(t,s){ return t+s.dx*s.dy },0)/(T.L*T.W);
  var cg=kg? pos.reduce(function(t,s){ return t+s.kg*(s.x+s.dx/2) },0)/Math.max(1,pos.reduce(function(t,s){ return t+s.kg },0))/T.L : 0;
  var vol=pos.reduce(function(t,s){ return t+s.dx*s.dy*s.h },0)/(T.L*T.W*T.H);
  var col=[]; pos.forEach(function(a,i){ pos.slice(i+1).forEach(function(b){ if(a.x<b.x+b.dx-0.5 && b.x<a.x+a.dx-0.5 && a.y<b.y+b.dy-0.5 && b.y<a.y+a.dy-0.5) col.push([a.key,b.key]) }) });
  var mal=pos.filter(function(s){ return s.x<-0.5 || s.y<-0.5 || s.x+s.dx>T.L+0.5 || s.y+s.dy>T.W+0.5 });
  return {T:T, pil:pil, pos:pos, fora:fora.concat(mal), col:col, kg:kg, pal:u.length, area:area, vol:vol, cg:cg, comp:X+rowD} }

/* ---------- simulação de uma viagem: cargas nas origens, entregas, horas, km, custo, regras ---------- */
function ordemParagens(v, ctx){ var ks=[], vis={};
  (v.linhas||[]).forEach(function(id){ var s=paragemDe(ctx,id); if(s && !vis[s.key]){ vis[s.key]=1; ks.push(s.key) } });
  var o=(v.ordem||[]).filter(function(k){ return vis[k] }); ks.forEach(function(k){ if(o.indexOf(k)<0) o.push(k) }); return o }
function origensDe(v, ctx){ var o={}; (v.linhas||[]).forEach(function(id){ var l=ctx.L[id]; if(l) o[l.org]=(o[l.org]||0)+(l.pal||1) });
  var ks=Object.keys(o).sort(function(a,b){ return o[b]-o[a] }); return (v.ordemCarga||[]).filter(function(k){ return o[k] }).concat(ks.filter(function(k){ return (v.ordemCarga||[]).indexOf(k)<0 })) }
function janelaDe(s, d){ var p=s.ponto||{}; return janelas(p.janelas||'') }
function simular(v, ctx){ var CF=ctx.CF, T=tipo(v.tipo), ord=ordemParagens(v, ctx), orgs=origensDe(v, ctx), apr=aprendido();
  var t=minDe(v.saida||CF.saida), kmT=0, viol=[], pos=null, cargas=[], ent=[], w=dsem(ctx.d), cond=0, pausas=0;
  /* conduz k km: soma o tempo e, a cada 4h30 de condução, uma pausa de 45 min (regras do tacógrafo) */
  var conduz=function(k){ var m=tConduz(k, CF), antes=Math.floor(cond/270); cond+=m; t+=m; var p=Math.floor(cond/270)-antes; if(p>0){ pausas+=p; t+=45*p } return m };
  orgs.forEach(function(o){ var Lc=local(o); if(pos && Lc) { var k=km(pos,Lc); kmT+=k; conduz(k) } cargas.push({local:o, cheg:t}); t+=CF.cargaMin; pos=Lc||pos });
  ord.forEach(function(k, i){ var s=ctx.st[k]; if(!s) return; var p=s.ponto||{};
    var dk=p.lat!=null&&pos? km(pos,p) : 0; if(p.lat==null) viol.push({k:k, t:'Sem localização: '+s.cli, dura:false}); kmT+=dk; var cd=conduz(dk); var cheg=t;
    var J=janelaDe(s, ctx.d), jd=J? J[w] : null, esp=0, tarde=false, jtxt='';
    if(J && !jd){ viol.push({k:k, t:s.cli+': fechado neste dia', dura:!!p.janelaDura}); tarde=true }
    else if(jd){ var mod=cheg%1440, ok=jd.filter(function(h){ return mod<=h[1] })[0]; jtxt=jd.map(function(h){ return hm(h[0])+'–'+hm(h[1]) }).join(' ');
      if(!ok){ tarde=true; viol.push({k:k, t:s.cli+': chega às '+hm(cheg)+', depois da janela ('+jtxt+')', dura:!!p.janelaDura}) }
      else if(mod<ok[0]){ esp=ok[0]-mod; t+=esp } }
    var a=apr[k], desc=a? a.min : (+p.descargaMin||CF.descargaMin); t+=desc;
    if(p.veiculos && p.veiculos.length && p.veiculos.indexOf(T.id)<0) viol.push({k:k, t:s.cli+': não aceita '+T.nome, dura:true});
    var r=s.regra||{}; if(r.veiculos && r.veiculos.length && r.veiculos.indexOf(T.id)<0) viol.push({k:k, t:s.cli+': não aceita '+T.nome, dura:true});
    ent.push({k:k, s:s, i:i, cond:cd, cheg:cheg, esp:esp, desc:desc, saida:t, km:dk, tarde:tarde, jtxt:jtxt, aprendido:!!a, marcacao:!!r.marcacao});
    if(p.lat!=null) pos=p });
  var fim=t, base=local(orgs[0])||local(CF.origem), volta=null;
  /* regresso ao armazém de onde saiu: conta para a jornada do motorista */
  if(pos && base && ent.length){ var kb=km(pos, base); kmT+=kb; var cb=conduz(kb); volta={local:base.id, km:kb, cond:cb, cheg:t} }
  var g=planCarga(v, ctx, ord), min=t-minDe(v.saida||CF.saida);
  if(g.fora.length) viol.push({t:g.fora.length+' pilha'+(g.fora.length>1?'s':'')+' não cabe'+(g.fora.length>1?'m':'')+' no '+T.nome, dura:true});
  if(g.col.length) viol.push({t:g.col.length+' sobreposição'+(g.col.length>1?'ões':'')+' na arrumação manual', dura:true});
  if(g.kg>T.kg) viol.push({t:'Peso '+fmt(g.kg,0)+' kg acima do máximo ('+fmt(T.kg,0)+' kg)', dura:true});
  if(min/60>CF.maxH) viol.push({t:'Jornada de '+dur(min)+' com o regresso (máximo '+CF.maxH+' h)', dura:true});
  if(ent.length>CF.maxParagens) viol.push({t:ent.length+' entregas (máximo '+CF.maxParagens+')', dura:false});
  var custo=(+T.custoFixo||0)+kmT*(+T.custoKm||0), co2=kmT*(+T.consumo||30)/100*CF.co2l;
  return {T:T, ord:ord, orgs:orgs, cargas:cargas, ent:ent, km:kmT, min:min, fim:fim, volta:volta, pausas:pausas, cond:cond, viol:viol, carga:{pal:g.pal, kg:g.kg, area:g.area, vol:g.vol, cg:g.cg, fora:g.fora.length}, plan:g, custo:custo, co2:co2} }

/* ---------- otimizador: sugere viagens para as paragens ainda livres ---------- */
function sugerir(ctx, livres){ var CF=ctx.CF, T=CF.tipos.slice().sort(function(a,b){ return b.L*b.W-a.L*a.W || (+b.custoKm||0)-(+a.custoKm||0) || b.H-a.H }), base=local(CF.origem)||local('GLP');
  var camDe=function(s){ return (s.linhas.filter(function(l){ return l.camSap })[0]||{}).camSap||'' };
  /* paragens com transporte na SAP entram no seu camião mesmo sem localização (ficam com aviso) */
  var todas=livres.map(function(k){ return ctx.st[k] }).filter(Boolean), comCam=todas.filter(function(s){ return camDe(s) });
  var st=todas.filter(function(s){ return !camDe(s) && s.ponto && s.ponto.lat!=null });
  var semLoc=todas.length-comCam.length-st.length;
  /* área de chão aproximada de cada paragem: pegadas ÷ níveis possíveis */
  var areaDe=function(s){ return s.linhas.reduce(function(t,l){ var nv=Math.min(CF.empilhar, (l.regra&&+l.regra.empilhar)||9, Math.max(1, Math.floor((T[0].H-5)/Math.max(25,l.h||120)))); return t+(l.pal||1)*(l.l||120)*(l.w||80)/nv },0) };
  var kgDe=function(s){ return s.linhas.reduce(function(t,l){ return t+(l.pal||1)*(l.kg||350) },0) };
  var tiposOk=function(ss){ return T.filter(function(t){ return ss.every(function(s){ var v1=((s.ponto||{}).veiculos||[]), v2=((s.regra||{}).veiculos||[]); return (!v1.length||v1.indexOf(t.id)>=0) && (!v2.length||v2.indexOf(t.id)>=0) }) }) };
  /* paragem maior do que o maior camião: divide-se pelas linhas (cada parte vai num camião) */
  var cap=T[0].L*T[0].W*0.93, capKg=T[0].kg, partes=[];
  st.forEach(function(s){ if(areaDe(s)<=cap && kgDe(s)<=capKg){ partes.push(s); return }
    var grupos=[]; s.linhas.slice().sort(function(a,b){ return (b.pal||1)-(a.pal||1) }).forEach(function(l){ var x={key:s.key, cli:s.cli, ponto:s.ponto, regra:s.regra, linhas:[l]}, a=areaDe(x), k=kgDe(x);
      var g=grupos.filter(function(g){ return g.a+a<=cap && g.kg+k<=capKg })[0]; if(g){ g.s.linhas.push(l); g.a+=a; g.kg+=k } else grupos.push({s:x, a:a, kg:k}) });
    grupos.forEach(function(g){ partes.push(g.s) }) });
  /* longo curso: um local que nem sozinho se entrega e regressa dentro da jornada máxima (ex.: Marrocos, Valência)
     não entra na grupagem: fica num camião completo, marcado para transportadora */
  var longo={}; partes.forEach(function(s){ if(longo[s.key]!=null) return; var v={tipo:T[0].id, linhas:s.linhas.map(function(l){ return l.id }), ordem:[s.key]}; longo[s.key]=simular(v, ctx).min/60>CF.maxH });
  st=partes.filter(function(s){ return !longo[s.key] });
  /* com o Mapa de entregas da SAP: um camião por transporte (C01 PTG…), como a logística o definiu; o FLOW só ordena e calcula */
  var porCam={};
  comCam.forEach(function(s){ var c=camDe(s); (porCam[c]=porCam[c]||[]).push(s) });
  var rotasS=Object.keys(porCam).map(function(c){ var ss=porCam[c]; return {s:ss, a:ss.reduce(function(t,s){ return t+areaDe(s) },0), kg:ss.reduce(function(t,s){ return t+kgDe(s) },0), cam:c} });
  st=st.filter(function(s){ return !camDe(s) }); partes=partes.filter(function(s){ return !camDe(s) });
  var rotas=st.map(function(s){ return {s:[s], a:areaDe(s), kg:kgDe(s)} });
  var viavel=function(ss, a, kg){ var tt=tiposOk(ss); if(!tt.length) return false; var t=tt[0];
    if(a>t.L*t.W*0.93 || kg>t.kg || ss.length>CF.maxParagens) return false;
    var v={tipo:t.id, linhas:[].concat.apply([], ss.map(function(s){ return s.linhas.map(function(l){ return l.id }) })), ordem:ss.map(function(s){ return s.key })}, r=simular(v, ctx);
    return !r.viol.some(function(x){ return x.dura && !/não cabe|sobreposi|Jornada/.test(x.t) }) && r.min/60<=CF.maxH && !r.ent.some(function(e){ return e.tarde }) };
  var sv=[]; for(var i=0;i<st.length;i++) for(var j=i+1;j<st.length;j++){ var a=st[i].ponto, b=st[j].ponto; sv.push({i:st[i], j:st[j], g:km(base,a)+km(base,b)-km(a,b)}) }
  sv.sort(function(x,y){ return y.g-x.g });
  var rotaDe=function(s){ return rotas.filter(function(r){ return r.s.indexOf(s)>=0 })[0] };
  sv.forEach(function(x){ if(x.g<=0) return; var ra=rotaDe(x.i), rb=rotaDe(x.j); if(!ra||!rb||ra===rb) return;
    var cand=null;
    if(ra.s[ra.s.length-1]===x.i && rb.s[0]===x.j) cand=ra.s.concat(rb.s);
    else if(rb.s[rb.s.length-1]===x.j && ra.s[0]===x.i) cand=rb.s.concat(ra.s);
    else if(ra.s[0]===x.i && rb.s[0]===x.j) cand=ra.s.slice().reverse().concat(rb.s);
    else if(ra.s[ra.s.length-1]===x.i && rb.s[rb.s.length-1]===x.j) cand=ra.s.concat(rb.s.slice().reverse());
    if(!cand) return; var a2=ra.a+rb.a, k2=ra.kg+rb.kg;
    if(viavel(cand,a2,k2) || viavel(cand.slice().reverse(),a2,k2)){ if(!viavel(cand,a2,k2)) cand=cand.reverse(); rotas.splice(rotas.indexOf(rb),1); ra.s=cand; ra.a=a2; ra.kg=k2 } });
  /* cada rota: melhor ordem (2-opt pelos km, sem piorar as janelas) e o camião mais pequeno onde a carga cabe */
  var rotasL=partes.filter(function(s){ return longo[s.key] }).map(function(s){ return {s:[s], a:areaDe(s), kg:kgDe(s), longo:true} });
  return {semLoc:semLoc, viagens:rotasS.concat(rotas, rotasL).map(function(r){ var ord=melhorOrdem(r.s, ctx), tt=tiposOk(r.s).slice().reverse(), v=null;
    for(var i=0;i<tt.length;i++){ v={id:uid(), tipo:tt[i].id, linhas:[].concat.apply([], r.s.map(function(s){ return s.linhas.map(function(l){ return l.id }) })), ordem:ord.map(function(s){ return s.key })};
      var g=simular(v, ctx); if(!g.carga.fora && g.carga.kg<=tt[i].kg) break }
    /* chega tarde a alguma janela: sai mais cedo (até às 03:00) */
    if(v && r.cam){ var cs=camSap(r.cam); v.camSap=r.cam; v.nome=cs.nome; if(cs.ext) v.transportadora=cs.nome }
    if(v && r.longo){ v.longo=true; return v }
    if(v){ var r2=simular(v, ctx), at=0; r2.ent.forEach(function(e){ if(!e.tarde||!e.jtxt) return; var J=janelaDe(e.s, ctx.d)[dsem(ctx.d)]||[], f=Math.max.apply(null, J.map(function(h){ return h[1] })); at=Math.max(at, e.cheg%1440-f+15) });
      if(at>0){ var s0=minDe(v.saida||CF.saida), s1=Math.max(180, s0-at); v.saida=hm(s1); if(simular(v, ctx).ent.some(function(e){ return e.tarde })) delete v.saida } }
    return v }).filter(Boolean)} }
function melhorOrdem(ss, ctx){ if(ss.length<3) return ss; var CF=ctx.CF, o=local(CF.origem)||local('GLP');
  var custo=function(seq){ var v={tipo:'galera', linhas:[].concat.apply([], seq.map(function(s){ return s.linhas.map(function(l){ return l.id }) })), ordem:seq.map(function(s){ return s.key })}, r=simular(v, ctx);
    return r.km+r.ent.filter(function(e){ return e.tarde }).length*500 };
  /* vizinho mais próximo a partir da origem */
  var liv=ss.slice(), seq=[], pos=o; while(liv.length){ var b=liv.reduce(function(m,s){ return km(pos,s.ponto)<km(pos,m.ponto)? s : m }, liv[0]); seq.push(b); liv.splice(liv.indexOf(b),1); pos=b.ponto }
  var melhor=custo(seq), mudou=true, n=0;
  while(mudou && n++<30){ mudou=false; for(var i=0;i<seq.length-1;i++) for(var j=i+1;j<seq.length;j++){ var c=seq.slice(0,i).concat(seq.slice(i,j+1).reverse(), seq.slice(j+1)), x=custo(c); if(x<melhor-0.01){ seq=c; melhor=x; mudou=true } } }
  return seq }

window.Transportes={util:util, mapaDia:mapaDia, faturadas:faturadas, mapaSig:mapaSig, camSap:camSap, cfg:cfg, sap:sap, janelas:janelas, janelasTxt:janelasTxt, contexto:contexto, simular:simular, planCarga:planCarga, sugerir:sugerir, docDia:docDia, gravarDia:gravarDia, mudar:mudar,
  pontos:pontos, regra:regra, ckDe:ckDe, local:local, tipo:tipo, PAL:PAL, TIPOS_DEF:TIPOS_DEF, LOCAIS_DEF:LOCAIS_DEF, hm:hm, dur:dur, tConduz:tConduz, minDe:minDe, km:km, corSer:corSer, corHex:corHex, uid:uid, dia:dia,
  podeEd:podeEd, transporteSap:transporteSap, aprendido:aprendido, parecido:parecido, nrm:nrm, recs:recs, paragemDe:paragemDe, aviso:aviso, ordemParagens:ordemParagens, addDias:addDias, amanha:amanha};
})();
