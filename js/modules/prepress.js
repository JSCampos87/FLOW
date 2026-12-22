/* Oficina Técnica › Preparação do plano (#prepress, pedido do João, 14/12/2026).
   A prepress importa o plano de produção e vê, por OF, o que tem de preparar: chapas (quantidade e formato), cartolina e formato,
   tintas e verniz, folhas a imprimir e os exemplares por SKU (folha combinada: ex. 2 banana + 2 morango), tudo tal e qual no SAP.
   Fluxo:
   1. Importar o plano (PDF do SAP, Excel, CSV ou texto colado): tiram-se os n.º de OF pela ordem do plano (12xxxxx / 30xxxxx).
      Grava prep/plano_<data> {tipo:'plano', em, por, ficheiro, ofs:[…], maq:{of:máquina do ficheiro}, conf:{novas, sairam, mantidas, prepMantidas, prepSairam}}
      e põe as OF em prep/_fila {ofs:[…]}.
   2. scripts/prepress_sap.ps1 (tarefa do Windows no PC com a SAP aberta, de 10 em 10 min) lê cada OF na CO03 (ler_ofs.vbs)
      e grava prep/of_<OF> {of, sapJson, lidoEm}; tira-as da fila e marca prep/_leitor {visto, estado, pc}.
      sapJson = {material, descricao, estado, qtd, um, inicio, fim, ex:[{mm,d,n}], ops:[{op,posto,d,qtd,um,ini}], comp:[{it,mm,d,qtd,um,op,dep}], erro}.
   3. Visto "Já preparado" por OF: prep/of_<OF>.prep = {por, em, h} (h = assinatura de chapas, cartolina, tintas e exemplares nesse momento).
      O visto fica de um plano para o outro; se a SAP mudar depois (h diferente) a OF passa a "A verificar".
   4. Plano novo = conferência com o anterior: OF novas, que saíram (e as que saíram já preparadas) e as que se mantêm já preparadas. */
(function(){
var A=App, S=A.S, esc=A.esc, C='var(--c-ofi)', MOD='Oficina Técnica', COL='prep';
var E={f:'por', maq:'', q:'', plano:null, pre:null, abre:{}, sapx:{}, pm:''};
var MAQS=['XL105','R908','RL908','CD2','CD102'];

function quem(){ return S.names[S.uid]||S.email||'' }
function docs(){ return A.list(COL) }
function planos(){ return docs().filter(function(d){ return d.tipo==='plano' }).sort(function(a,b){ return (b.em||'')<(a.em||'')? -1 : 1 }) }
/* um plano por máquina (João, 16/12/2026): botões R908, XL105 e CD2 com a data do último plano e as diferenças a verificar.
   A conferência faz-se com o plano anterior da MESMA máquina (antes comparava com o último plano, fosse de que máquina fosse). */
var MAQ_BOT=['R908','XL105','CD2'];
function maqDoPlano(ofsMaq, nome){ var c={}; Object.keys(ofsMaq||{}).forEach(function(k){ var m=ofsMaq[k]; if(m) c[m]=(c[m]||0)+1 });
  var m=Object.keys(c).sort(function(a,b){ return c[b]-c[a] })[0]; if(m) return m;
  var f=String(nome||'').toUpperCase().replace(/\s+/g,''); return MAQ_BOT.filter(function(x){ return f.indexOf(x)>=0 })[0]||'' }
function maqPlano(p){ return (p && (p.maquina || maqDoPlano(p.maq, p.ficheiro))) || '' }
function planosDe(m){ return planos().filter(function(p){ return maqPlano(p)===m }) }
function pmAtual(){ if(E.pm) return E.pm; var p=planos()[0]; return E.pm=(maqPlano(p)||MAQ_BOT[0]) }
function planoAtual(){ var L=planosDe(pmAtual()); return (E.plano && L.filter(function(x){ return x.id===E.plano })[0]) || L[0] || null }
function ofDoc(of){ return A.get(COL, 'of_'+of) }
function fila(){ return (A.get(COL,'_fila')||{}).ofs||[] }
function leitor(){ return A.get(COL,'_leitor')||{} }

/* ---------- dados do SAP ---------- */
var CACHE={};
function sap(of){ var d=ofDoc(of); if(!d || !d.sapJson) return null; var k=of+'|'+(d.lidoEm||'');
  if(!CACHE[k]){ try{ CACHE[k]=JSON.parse(d.sapJson) }catch(e){ CACHE[k]={erro:'Dados do SAP ilegíveis.'} } } return CACHE[k] }
/* "2 108" -> 2108 ; "0,226" -> 0.226 ; "500-" -> -500 */
function nSap(s){ s=String(s==null?'':s).replace(/\s/g,''); var neg=/-$/.test(s); s=s.replace(/-$/,'').replace(/\./g,'').replace(',','.'); var n=parseFloat(s); return isFinite(n)? (neg?-n:n) : null }
/* como no SAP: milhares com espaço, decimais com vírgula */
function fN(n){ if(n==null||!isFinite(n)) return '–'; var p=String(Math.round(Math.abs(n)*1000)/1000).split('.'); return (n<0?'-':'')+p[0].replace(/\B(?=(\d{3})+(?!\d))/g,' ')+(p[1]? ','+p[1] : '') }
function formato(d){ var m=String(d||'').match(/(\d+(?:[.,]\d+)?)\s*[xX×]\s*(\d+(?:[.,]\d+)?)(?!.*\d\s*[xX×]\s*\d)/); return m? m[1]+' × '+m[2] : '' }
function soma(lista){ var g={}, o=[]; lista.forEach(function(c){ var k=c.mm; if(!g[k]){ g[k]={mm:c.mm, d:c.d, um:c.um, op:c.op, q:0, linhas:[]}; o.push(g[k]) } g[k].q+=nSap(c.qtd)||0; g[k].linhas.push(c) }); return o }
function exCortante(mm){ try{ var s=window.Embalamento && Embalamento.specs? Embalamento.specs()[String(mm)] : null; return s && s.exemplares? s.exemplares : null }catch(e){ return null } }

/* rede de ordens do SAP -> {mae, folhas, filhos:[{of,mm,q,n}], eu, tot} (null se a OF não é de uma ordem agrupada) */
function qRede(x){ x=String(x||'').trim(); return /,/.test(x)? nSap(x) : parseFloat(x) }
function redeDe(s){ var R=s.rede||[]; if(R.length<2) return null; var m=R.filter(function(r){ return !r.pai })[0]; if(!m) return null;
  var fl=qRede(m.q); if(!(fl>0)) return null;
  var f=R.filter(function(r){ return r.pai===m.of }).map(function(r){ var q=qRede(r.q), n=q/fl; return {of:r.of, mm:r.mm, q:q, n:n>=0.5? Math.round(n) : null, eu:r.eu==='1'} });
  return {mae:m.of, folhas:fl, filhos:f, eu:f.filter(function(x){ return x.eu })[0]||null, eMae:m.eu==='1', tot:f.reduce(function(t,x){ return t+(x.n||0) },0)} }

/* o que a prepress precisa, a partir dos dados do SAP */
function analisa(s){
  var ops=s.ops||[], imp=ops.filter(function(o){ return o.posto!=='CTP' && /impress/i.test(o.d) }), opsImp={};
  imp.forEach(function(o){ opsImp[o.op]=1 });
  var comp=(s.comp||[]).filter(function(c){ return !/^SAI/i.test(c.mm) });
  var chapas=soma(comp.filter(function(c){ return /^chapa/i.test(c.d) }));
  var cart=soma(comp.filter(function(c){ return /^1\d{9}$/.test(c.mm) && c.um==='FL' && opsImp[c.op] }));
  var verniz=soma(comp.filter(function(c){ return /^2\d{9}$/.test(c.mm) && opsImp[c.op] && /^(vz|verniz)\b|verniz/i.test(c.d) }));
  var tintas=soma(comp.filter(function(c){ return /^2\d{9}$/.test(c.mm) && opsImp[c.op] && !/^(vz|verniz)\b|verniz|cola|biocida|aditivo/i.test(c.d) }));
  var ex=(s.ex||[]).map(function(e){ return {mm:e.mm, d:e.d, n:nSap(e.n)} });
  if(!ex.length && s.material) ex=[{mm:s.material, d:s.descricao, n:null}];
  /* «mudou no SAP» só olha para o que vem do SAP: exemplares calculados pelo FLOW não contam */
  var hx=function(){ return JSON.stringify([chapas.map(function(c){ return c.mm+':'+c.q }), cart.map(function(c){ return c.mm }).sort(), tintas.map(function(c){ return c.mm }).sort(), verniz.map(function(c){ return c.mm }).sort(), ex.map(function(e){ return e.mm+':'+(e.n||'') })]) }, h=hx();
  /* SAP sem exemplares (ordem agrupada: cada modelo é uma OF à parte): exemplares desta OF = quantidade da OF ÷ folhas de impressão
     (ex.: 9 600 uds ÷ 800 FL = 12). O cortante dá o total da folha; se for maior, o resto são outros modelos (pedido do João, 15/12/2026). */
  if(ex.length===1 && !ex[0].n){ var fl=imp[0]&&imp[0].um==='FL'? nSap(imp[0].qtd) : 0, qq=s.um==='UN'? nSap(s.qtd) : 0, nc=fl&&qq? qq/fl : 0;
    if(nc>=1 && Math.abs(nc-Math.round(nc))<0.05){ ex[0].n=Math.round(nc); ex[0].calc=true }
    var ct=exCortante(ex[0].mm); if(ct){ if(!ex[0].n){ ex[0].n=ct; ex[0].cort=true } else if(ct>ex[0].n) ex[0].ct=ct } }
  var hAnt=hx(), rede=redeDe(s);
  /* ordem agrupada (Ir para › Rede de ordens): a OF mãe tem as folhas, cada OF filha um modelo; exemplares = quantidade da filha ÷ folhas da mãe
     (ex.: 84 000 ÷ 41 998 = 2). Vale mais do que a conta com as folhas da própria OF (pedido do João, 15/12/2026). */
  if(rede && rede.eu && rede.eu.n && ex.length===1){ ex[0].n=rede.eu.n; ex[0].rede=true; ex[0].calc=false; ex[0].cort=false }
  /* a SAP lista todos os modelos da folha agrupada com 0 exemplares («?» na prepress, 17/12/2026):
     os exemplares de cada modelo vêm da rede (quantidade da OF filha ÷ folhas da mãe) */
  if(rede){ var porMM={}; rede.filhos.forEach(function(f){ if(f.n) porMM[f.mm]=(porMM[f.mm]||0)+f.n });
    ex.forEach(function(e){ if(!e.n && porMM[e.mm]){ e.n=porMM[e.mm]; e.rede=true; e.calc=false; e.cort=false } if(rede.eu && e.mm===rede.eu.mm) e.eu=true }) }
  return {maq:imp[0]? imp[0].posto : '', imp:imp, folhas:imp[0]? imp[0].qtd+' '+imp[0].um : '', ini:imp[0]? imp[0].ini : (s.inicio||''), chapas:chapas, cart:cart, tintas:tintas, verniz:verniz, ex:ex,
    combinada:ex.length>1, h:h, hAnt:hAnt, rede:rede}
}

function estado(of){
  var d=ofDoc(of), s=sap(of), naFila=fila().indexOf(of)>=0;
  /* marcada como preparada conta como preparada, mesmo antes de o SAP ser lido (16/12/2026: apareciam «à espera do SAP» e «por preparar») */
  if(!s) return d && d.prep? {k:'ok', l:'Já preparado · '+(naFila? 'à espera do SAP' : 'sem dados do SAP'), c:'ok'} : {k:'sap', l:naFila? 'À espera do SAP' : 'Sem dados do SAP', c:'mute'};
  if(s.erro && d && d.prep) return {k:'ok', l:'Já preparado · erro no SAP', c:'ok'};
  if(s.erro) return {k:'erro', l:'Erro no SAP', c:'bad'};
  var a=analisa(s);
  if(d && d.prep){ if(d.prep.h && d.prep.h!==a.h && d.prep.h!==a.hAnt) return {k:'ver', l:'A verificar: mudou no SAP', c:'warn'}; return {k:'ok', l:'Já preparado', c:'ok'} }
  return {k:'por', l:'Por preparar', c:'info'}
}

/* ---------- importar o plano ---------- */
function maqDe(l){ var u=String(l).toUpperCase(), lista=MAQS.concat((A.maquinas? A.maquinas('Impressão') : []).map(function(m){ return String(m.nome||'').toUpperCase() }));
  for(var i=0;i<lista.length;i++){ if(lista[i] && u.indexOf(lista[i])>=0) return lista[i] } return '' }
/* além das OF, o plano traz por referência (MM) a quantidade e o «Nº Exemplares»: numa folha com vários modelos é a proporção
   de cada um (ex.: 4 × Juliana + 8 × Caldo Verde). Fica em ex:{OF:[{mm,d,q,n}]} (pedido do João, 15/12/2026). */
/* data e hora do plano (João, 22/12/2026: a prepress guia-se pelo início e fim de cada OF no plano).
   Tira de cada linha, a partir da OF, as datas com hora (22.12.2026 06:00, 22/12 06:00, 2026-12-22 06:00) ou só horas; a 1.ª é o início, a 2.ª o fim. */
function horasDe(l){ var o=[], re=/(?:(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})[.\/-](\d{1,2})(?:[.\/-](\d{2,4}))?)?(?:\s*[-–T,]\s*|\s+)?\b(\d{1,2})[:h](\d{2})(?::\d{2})?\b/g, m, ano=A.today? A.today().slice(0,4) : '';
  while((m=re.exec(l))){ var hh=+m[7], mi=+m[8]; if(hh>23 || mi>59) continue; var d='';
    if(m[1]) d=m[1]+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[3]).slice(-2);
    else if(m[4] && +m[5]>=1 && +m[5]<=12 && +m[4]<=31){ var y=m[6]? (m[6].length===2? '20'+m[6] : m[6]) : ano; d=y+'-'+('0'+m[5]).slice(-2)+'-'+('0'+m[4]).slice(-2) }
    o.push({d:d, h:('0'+hh).slice(-2)+':'+('0'+mi).slice(-2)}) }
  return o }
function fmtHora(x){ if(!x || !x.ini) return ''; var dm=function(d){ return d? d.slice(8,10)+'/'+d.slice(5,7)+' ' : '' }, i=x.ini, f=x.fim;
  if(!f) return dm(i.d)+i.h; return dm(i.d)+i.h+'–'+(f.d && f.d!==i.d? dm(f.d) : '')+f.h }
function extrair(txt){ var vistos={}, r=[], maq='', cur=null, ult=null;
  String(txt).split(/\r?\n/).forEach(function(l){ var m2=maqDe(l); if(m2) maq=m2;
    var re=/(?:^|\D)(1[12]\d{5}|30\d{5})(?!\d)/g, m; while((m=re.exec(l))){ if(vistos[m[1]]){ cur=r.filter(function(x){ return x.of===m[1] })[0]||cur; continue } vistos[m[1]]=1; cur={of:m[1], maq:m2||maq}; r.push(cur); ult=null }
    if(cur && !(cur.hora && cur.hora.fim)){ var pos=l.indexOf(cur.of), hs=horasDe(pos>=0? l.slice(pos+cur.of.length) : l); hs.forEach(function(h){ if(!cur.hora) cur.hora={ini:h}; else if(!cur.hora.fim){ if(!h.d) h.d=''; cur.hora.fim=h } }) }
    var mm=l.match(/(?:^|\D)([38]000\d{6})(?!\d)/);
    if(mm && cur){ var q=l.match(/([\d.]+)\s*UN\b/), d=l.slice(l.indexOf(mm[1])+mm[1].length).replace(/\s+[\d.]+\s*UN\b.*$/,'').trim();
      cur.ex=cur.ex||[]; ult=cur.ex.filter(function(e){ return e.mm===mm[1] })[0]; if(!ult){ ult={mm:mm[1], d:d.slice(0,60), q:q? +q[1].replace(/\./g,'') : null, n:null}; cur.ex.push(ult) } }
    var ne=l.match(/Exemplares\s*:?\s*(\d+)/i); if(ne && ult) ult.n=+ne[1] });
  return r }
/* exemplares por MM do plano mais recente que traz esta OF */
function exPlano(of){ var p=planos(); for(var i=0;i<p.length;i++){ var e=p[i].ex&&p[i].ex[of]; if(e&&e.length) return e } return null }
function comPlano(a, of){ var pe=exPlano(of); if(!a || !pe) return a; a=Object.assign({}, a, {ex:a.ex.map(function(e){ return Object.assign({}, e) }), pe:pe});
  a.ex.forEach(function(e){ var p=pe.filter(function(x){ return x.mm===e.mm && x.n })[0]; if(p && (!e.n || e.calc || e.cort)){ e.n=p.n; e.calc=false; e.cort=false; e.plano=true } }); return a }
function loadPdf(){ if(window.pdfjsLib) return Promise.resolve();
  var base='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  return new Promise(function(res,rej){ var s=document.createElement('script'); s.src=base+'pdf.min.js'; s.onload=function(){ pdfjsLib.GlobalWorkerOptions.workerSrc=base+'pdf.worker.min.js'; res() }; s.onerror=rej; document.head.appendChild(s) }) }
/* texto do PDF linha a linha (agrupa os pedaços pela altura na página) */
function textoPdf(buf){ return loadPdf().then(function(){ return pdfjsLib.getDocument({data:buf, isEvalSupported:false}).promise }).then(function(pdf){
  var ps=[]; for(var i=1;i<=pdf.numPages;i++) ps.push(pdf.getPage(i).then(function(p){ return p.getTextContent() }).then(function(t){
    var ls={}; t.items.forEach(function(it){ var y=Math.round(it.transform[5]/3); (ls[y]=ls[y]||[]).push(it) });
    return Object.keys(ls).sort(function(a,b){ return b-a }).map(function(y){ return ls[y].sort(function(a,b){ return a.transform[4]-b.transform[4] }).map(function(it){ return it.str }).join(' ') }).join('\n') }));
  return Promise.all(ps).then(function(p){ return p.join('\n') }) }) }
function lerFicheiro(f){
  var n=f.name.toLowerCase();
  if(/\.pdf$/.test(n)) return f.arrayBuffer().then(textoPdf);
  if(/\.(xlsx|xlsm|xls)$/.test(n)) return A.loadX().then(function(){ return f.arrayBuffer() }).then(function(b){ var wb=XLSX.read(b,{type:'array'});
    wb.SheetNames.forEach(function(s){ var sh=wb.Sheets[s]; Object.keys(sh).forEach(function(k){ var c=sh[k]; if(k[0]==='!' || !c || c.t!=='n' || !c.z || !XLSX.SSF.is_date(c.z)) return; c.w=XLSX.SSF.format(c.v%1? (c.v>=1? 'dd.mm.yyyy hh:mm' : 'hh:mm') : 'dd.mm.yyyy', c.v) }) });
    return wb.SheetNames.map(function(s){ return XLSX.utils.sheet_to_csv(wb.Sheets[s],{FS:'\t'}) }).join('\n') });
  return f.text() }
function conferir(novas, antigo){
  var a=(antigo&&antigo.ofs)||[], n=novas, setA={}, setN={}; a.forEach(function(x){ setA[x]=1 }); n.forEach(function(x){ setN[x]=1 });
  var prep=function(of){ var d=ofDoc(of); return !!(d&&d.prep) };
  return {novas:n.filter(function(x){ return !setA[x] }), sairam:a.filter(function(x){ return !setN[x] }), mantidas:n.filter(function(x){ return setA[x] }),
    prepMantidas:n.filter(function(x){ return setA[x] && prep(x) }), prepSairam:a.filter(function(x){ return !setN[x] && prep(x) }), prepNovas:n.filter(function(x){ return !setA[x] && prep(x) })} }
function pedirSap(ofs){ var f=A.get(COL,'_fila')||{}, s={}; (f.ofs||[]).concat(ofs).forEach(function(x){ s[x]=1 });
  return A.put(COL,'_fila', Object.assign({}, A.clean(f), {ofs:Object.keys(s), pedidoEm:new Date().toISOString(), por:quem()})) }
function gravarPlano(){
  var P=E.pre; if(!P || !P.ofs.length) return Promise.resolve();
  var em=new Date().toISOString(), id='plano_'+em.replace(/\D/g,'').slice(0,14), lista=P.ofs.map(function(x){ return x.of }), maq={};
  var ex={}, hora={}; P.ofs.forEach(function(x){ if(x.maq) maq[x.of]=x.maq; if(x.hora) hora[x.of]=x.hora; if(x.ex && x.ex.some(function(e){ return e.n })) ex[x.of]=x.ex });
  var pm=maqDoPlano(maq, P.nome), conf=conferir(lista, planosDe(pm)[0]);
  return A.put(COL, id, {tipo:'plano', em:em, por:quem(), ficheiro:P.nome||'', maquina:pm, ofs:lista, maq:maq, ex:ex, hora:hora, conf:conf})
    .then(function(){ return pedirSap(lista) }).then(function(){ E.pre=null; E.plano=null; if(pm) E.pm=pm; E.f=conf.prepMantidas.length||conf.prepSairam.length? 'conf' : 'por'; A.toast('Plano importado: '+lista.length+' OF. O SAP é lido pelo leitor do FLOW.'); A.render() }) }

/* ---------- ficha do MM para a prepress (pedido da Prepress, 15/12/2026): cliente, montagem, cartolina base, verniz e exceções.
   Vem das specs do SAP (produto acabado Z_PRODUTOACABADO + cortante em Z_MAT_APOIO_PROD), via Embalamento.specs(). ---------- */
function specMM(mm){ try{ return (window.Embalamento && Embalamento.specs()[String(mm)]) || null }catch(e){ return null } }
/* nome do cliente: a SAP só dá o n.º de cliente; o nome sai dos mapas de entregas (MM com o mesmo n.º de cliente) */
var _cli=null;
function cliNome(s){ if(!s) return ''; if(s.cliente) return s.cliente; if(!s.nCliente) return '';
  var L=A.list('emb_mapas'); if(!_cli || _cli.n!==L.length){ var m={}, SP=window.Embalamento? Embalamento.specs() : {};
    L.forEach(function(d){ (d.linhas||[]).forEach(function(r){ var x=SP[String(r.mm)]; if(r.cliente && x && x.nCliente && !m[x.nCliente]) m[x.nCliente]=r.cliente }) }); _cli={n:L.length, m:m} }
  return _cli.m[s.nCliente] || ('cliente n.º '+s.nCliente) }
/* montagem a partir do nome do cortante: "C_S0088BM03_Pack Ro-85 …15Ex." -> "S0088BM03" */
function montagem(s){ var c=s && s.cortante? String(s.cortante) : ''; var m=c.match(/S\d{4}[A-Z]?M\d{2}/i); return m? m[0].toUpperCase() : (c? c.split('_').slice(0,2).join('_') : '') }
/* exceções a ter em atenção na prepress: operações da OF e campos do SAP fora do normal */
function excecoes(s, of){ var r=[], so=sap(of)||{};
  if((so.ops||[]).some(function(o){ return /guilhot/i.test((o.d||'')+' '+(o.posto||'')) })) r.push('Corta na guilhotina');
  if(s){ if(s.aplicacoes) r.push('Aplicações: '+s.aplicacoes); if(s.plastificacao && !/^n[aã]o$/i.test(s.plastificacao)) r.push('Plastificação: '+s.plastificacao);
    if(s.tipoEstampagem) r.push('Estampagem: '+s.tipoEstampagem); if(s.contracolagem && !/^n[aã]o$/i.test(s.contracolagem)) r.push('Contracolagem: '+s.contracolagem) }
  if(so.texto) r.push(so.texto);
  return r }
function fichaMM(mm, of){ var s=specMM(mm); if(!s) return '<small class="pp-fic muted">Sem specs do SAP para este MM.</small>';
  var mt=montagem(s), L=[];
  if(cliNome(s)) L.push('<span><i>Cliente</i>'+esc(cliNome(s))+'</span>');
  if(mt) L.push('<span><i>Montagem</i><b class="mono">'+esc(mt)+'</b>'+(s.exemplares? ' · '+fN(s.exemplares)+' exp.' : '')+'</span>');
  if(s.cartolinaBase) L.push('<span><i>Cartolina base</i>'+esc(s.cartolinaBase)+'</span>');
  if(s.verniz || s.vernizVerso) L.push('<span><i>Verniz</i>'+esc([s.verniz, s.vernizVerso? 'verso: '+s.vernizVerso : ''].filter(Boolean).join(' · '))+(s.reservaVerniz && !/^n[aã]o$/i.test(s.reservaVerniz)? ' · reserva: '+esc(s.reservaVerniz) : '')+'</span>');
  var x=excecoes(s, of);
  return '<small class="pp-fic">'+L.join('')+'</small>'+(x.length? '<span class="pp-exc">'+x.map(function(t){ return '<b>⚠ '+esc(t)+'</b>' }).join('')+'</span>' : '') }

/* ---------- vista ---------- */
function pillsEx(a, of){ return a.ex.map(function(e){ return '<span class="pp-sku"><span class="pp-skuh"><b class="mono">'+esc(e.mm||'')+'</b><b class="num">'+(e.n? fN(e.n)+'×' : '?×')+'</b></span><span class="pp-skud">'+esc(e.d||e.mm)+'</span><small class="muted">'+(e.rede?' · ordem agrupada: quantidade ÷ folhas da OF mãe':e.plano?' · exemplares do plano':e.cort?' · exemplares do cortante':e.calc?' · calculado: quantidade ÷ folhas':(e.n?'':' · exemplares não indicados no SAP')).replace(/^ · /,'')+'</small>'+fichaMM(e.mm, of)+'</span>' }).join('') }
function linhaMat(c, fmt){ return '<div class="pp-mat"><span>'+esc(c.d)+'</span>'+(fmt&&formato(c.d)? ' <span class="pill mute">'+esc(formato(c.d))+'</span>' : '')+' <b class="num">'+fN(c.q)+' '+esc(c.um)+'</b></div>' }
/* tintas: cor, nome sem códigos (FEP25:, 91808932, JP02) e kg alinhados à direita */
var INK=[[/cyan|ciano/i,'c'],[/magent/i,'m'],[/yellow|amarel/i,'y'],[/black|preto|negro/i,'k'],[/orange|laranja/i,'or'],[/green|verde/i,'gr'],[/violet|violeta|roxo/i,'vi'],[/\bred\b|vermelh|rubine|warm red/i,'rd'],[/\bblue\b|azul|reflex/i,'bl'],[/white|branco/i,'wh']];
function tintaNome(d){
  var cod=(String(d).match(/^\s*([A-Z]{2,4}\d{1,3})\s*[:\s]/)||[])[1]||'';
  var n=String(d).replace(/^\s*[A-Z]{2,4}\d{1,3}\s*[:\s]\s*/,'').replace(/\b(JP\d{2}|\d{6,})\b/g,'').replace(/\s*:\s*$/,'').replace(/\s{2,}/g,' ').trim();
  return {n:n||String(d), cod:cod} }
function linhaTinta(c, vz){
  var t=tintaNome(c.d), k=null; if(!vz) INK.some(function(x){ if(x[0].test(t.n)){ k=x[1]; return true } });
  var pt=!vz && !k && /\bpt\.?\s*\d|pantone/i.test(t.n);
  return '<span class="sw'+(vz?' vz':(pt?' pt':''))+'"'+(k? ' style="--ink:var(--ink-'+k+')"' : '')+'></span>'+
    '<span class="nm">'+esc(t.n)+(t.cod? '<small>'+esc(t.cod)+'</small>' : '')+'</span>'+
    '<span class="q">'+fN(c.q)+' <small>'+esc(String(c.um||'').toLowerCase())+'</small></span>' }
function celTintas(a){
  if(!a.tintas.length && !a.verniz.length) return '<span class="muted">–</span>';
  return '<div class="pp-ink">'+a.tintas.map(function(c){ return linhaTinta(c) }).join('')+
    (a.tintas.length && a.verniz.length? '<span class="sep"></span>' : '')+a.verniz.map(function(c){ return linhaTinta(c, true) }).join('')+'</div>' }
function celMat(l, fmt){ return l.length? l.map(function(c){ return linhaMat(c, fmt) }).join('') : '<span class="muted">–</span>' }
function detalhe(of, s){
  var ops={}; (s.ops||[]).forEach(function(o){ ops[o.op]=o });
  var grupos={}; (s.comp||[]).forEach(function(c){ (grupos[c.op]=grupos[c.op]||[]).push(c) });
  return '<div class="pp-det"><div class="small muted">OF '+esc(of)+' · '+esc(s.material||'')+' '+esc(s.descricao||'')+' · '+esc(s.qtd||'')+' '+esc(s.um||'')+' · '+esc(s.inicio||'')+' a '+esc(s.fim||'')+' · estado SAP <span class="mono">'+esc(s.estado||'')+'</span></div>'+
    Object.keys(grupos).sort().map(function(op){ var o=ops[op]||{};
      return '<h4>'+esc(op)+' · '+esc(o.posto||'')+' · '+esc(o.d||'')+(o.qtd? ' <span class="muted small">'+esc(o.qtd)+' '+esc(o.um||'')+'</span>' : '')+'</h4>'+
        '<table class="t pp-comp"><thead><tr><th>Item</th><th>Material</th><th>Descrição</th><th class="n">Quantidade</th><th>UM</th><th>Depósito</th></tr></thead><tbody>'+
        grupos[op].map(function(c){ return '<tr'+(/^SAI/i.test(c.mm)? ' class="muted"' : '')+'><td class="mono">'+esc(c.it)+'</td><td class="mono">'+esc(c.mm)+'</td><td>'+esc(c.d)+'</td><td class="n num">'+esc(c.qtd)+'</td><td>'+esc(c.um)+'</td><td class="mono">'+esc(c.dep||'')+'</td></tr>' }).join('')+'</tbody></table>' }).join('')+
    '<div class="acts"><button class="btn sm ghost" data-reler="'+esc(of)+'">Ler esta OF de novo do SAP</button></div></div>' }
/* outras OF do plano impressas na mesma folha (ordem agrupada): mesma máquina, mesmas folhas e mesmo início de impressão */
function mesmaFolha(of, a, P){ if(!a || !a.maq || !a.folhas || a.ex.length!==1) return [];
  return (P.ofs||[]).filter(function(o){ if(o===of) return false; var s=sap(o); if(!s||s.erro) return false; var b=analisa(s); return b.maq===a.maq && b.folhas===a.folhas && b.ini===a.ini && b.ex.length===1 })
    .map(function(o){ return {of:o, e:analisa(sap(o)).ex[0]} }) }
function nomeMM(mm, of){ var x=specMM(mm), so=of? sap(of) : null; return (x&&x.descricao) || (so&&so.descricao) || mm }
function propFolha(of, a, P){
  if(a && a.rede){ var R=a.rede, ct=R.eu? exCortante(R.eu.mm) : null;
    return '<div class="pp-prop small"><b>Ordem agrupada <span class="mono">'+esc(R.mae)+'</span> · '+fN(R.folhas)+' folhas · '+fN(R.tot)+' exp. na folha:</b> '+
      R.filhos.map(function(x){ var t=(x.n? fN(x.n)+'×' : '?×')+' '+esc(nomeMM(x.mm, x.of))+' <span class="mono muted">(OF '+esc(x.of)+')</span>'; return x.eu? '<b>'+t+'</b>' : t }).join(' + ')+
      (ct && ct!==R.tot? ' <span class="pill warn">cortante de '+fN(ct)+' exp.</span>' : '')+'</div>' }
  if(a && a.pe && a.pe.length>1){ var tp=a.pe.reduce(function(t,x){ return t+(x.n||0) },0);
    return '<div class="pp-prop small"><b>Na folha, segundo o plano'+(tp?' ('+fN(tp)+' exp.)':'')+':</b> '+a.pe.map(function(x){ return (x.n? fN(x.n)+'×' : '?×')+' '+esc(x.d||x.mm)+' <span class="mono muted">'+esc(x.mm)+(x.q?' · '+fN(x.q)+' uds':'')+'</span>' }).join(' + ')+'</div>' }
  var e=a&&a.ex.length===1? a.ex[0] : null; if(!e) return ''; var ir=mesmaFolha(of, a, P); if(!ir.length && !e.ct) return '';
  var tot=ir.reduce(function(t,x){ return t+(x.e.n||0) }, e.n||0);
  return '<div class="pp-prop small"><b>Mesma folha'+(e.ct? ' · cortante de '+fN(e.ct)+' exp.' : '')+':</b> '+[{of:of,e:e}].concat(ir).map(function(x){ return fN(x.e.n||0)+'× '+esc(x.e.d||x.e.mm)+' <span class="mono muted">(OF '+esc(x.of)+')</span>' }).join(' + ')+
    (e.ct && tot<e.ct? ' <span class="pill warn">faltam '+fN(e.ct-tot)+' exp. de outra OF fora deste plano</span>' : '')+(e.ct && tot>e.ct? ' <span class="pill bad">soma '+fN(tot)+' > cortante</span>' : '')+'</div>' }
/* símbolo «SAP a sincronizar»: OF do plano ainda sem dados importados da SAP (pedido da prepress, 17/12/2026) */
function sapIco(t){ t=t||'À espera dos dados da SAP'; return '<span class="pp-sapi" title="'+esc(t)+'" role="img" aria-label="'+esc(t)+'"><b>SAP</b><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 0 1-14 5.6M4 12a8 8 0 0 1 14-5.6"/><path d="M18 2.5v4h-4M6 21.5v-4h4"/></svg></span>' }
/* tabela curta (pedido da prepress, 17/12/2026): uma linha por OF, pela ordem do plano; tocar na linha abre o detalhe
   (SKU e exemplares, cartolina, chapas, tintas e verniz) e, se for preciso, tudo o que veio do SAP */
function bolas(a){ var l=a.tintas.concat(a.verniz); if(!l.length) return '–';
  return '<span class="pp-sws" title="'+esc(l.map(function(c){ return tintaNome(c.d).n }).join(' · '))+'">'+
    a.tintas.map(function(c){ var t=tintaNome(c.d).n, k=null; INK.some(function(x){ if(x[0].test(t)){ k=x[1]; return true } });
      return '<i class="sw'+(!k&&/\bpt\.?\s*\d|pantone/i.test(t)?' pt':'')+'"'+(k? ' style="--ink:var(--ink-'+k+')"' : '')+'></i>' }).join('')+
    a.verniz.map(function(){ return '<i class="sw vz"></i>' }).join('')+'<small class="muted">'+a.tintas.length+(a.verniz.length? ' + V' : '')+'</small></span>' }
/* ---------- MM novo e checklist de controlo de qualidade (pedido do João, 22/12/2026: acabar com o papel na 1.ª produção) ----------
   Um MM é «novo» quando o FLOW não o conhece de nenhuma produção anterior:
   - prep/_mmconh {mms:{<mm>: 'AAAA-MM-DD' (lista importada) | {em, por, of, f}}}: lista de MM já produzidos (importada uma vez, ex.: exportação da SAP)
     e os MM que passaram a conhecidos aqui (checklist feita numa OF, ou «Não é MM novo»);
   - registos de produção do MES (producao), FII (S.hist.fii) e OF de outros planos já preparadas (prep/of_*), sempre fora da própria OF e da sua ordem agrupada.
   Numa OF com MM novo o visto «Já preparado» só fica depois da checklist prep/_qc {itens:[{k, g, l, t:'ok'|'num'|'texto'|'opcoes', un, o, min, max}]}.
   A checklist preenchida fica em prep/of_<OF>.qc {mms, res, fora, obs, por, em}. Sem checklist carregada, o NOVO aparece mas não bloqueia. */
var _conh=null;
function regConh(){ return (A.get(COL,'_mmconh')||{}).mms||{} }
function modeloQC(){ return (A.get(COL,'_qc')||{}).itens||[] }
function conhecidos(){
  var D=docs(), pr=A.list('producao'), fi=(S.hist&&S.hist.fii)||[], kc=window.KPI && window.KPI.carr && window.KPI.carr(), kf=(kc && kc.ok && kc.F)||[], k=D.length+'|'+pr.length+'|'+fi.length+'|'+kf.length+'|'+D.reduce(function(t,d){ return t+(d.prep? 1 : 0) },0);
  if(_conh && _conh.k===k) return _conh.v;
  var v={}, add=function(mm, of){ mm=String(mm||'').trim(); if(!mm) return; (v[mm]=v[mm]||[]).push(String(of||'')) };
  pr.forEach(function(r){ add(r.mm, r.of) }); fi.forEach(function(r){ add(r.mm, r.of||'fii') }); kf.forEach(function(f){ if(f.qOut>0) add(f.mat, f.of) });
  D.forEach(function(d){ if(!d.prep || !d.sapJson || !d.of) return; try{ var j=JSON.parse(d.sapJson); (j.ex||[]).forEach(function(e){ add(e.mm, d.of) }); if(!(j.ex||[]).length) add(j.material, d.of) }catch(e){} });
  _conh={k:k, v:v}; return v }
function mmConhecido(mm, ofs){ var r=regConh()[mm]; if(r && (typeof r==='string' || ofs.indexOf(r.of)<0)) return true;
  return (conhecidos()[mm]||[]).some(function(o){ return ofs.indexOf(o)<0 }) }
function mmsNovos(of, a){ if(!a) return []; var ofs=grupo(of).concat([of]), vistos={};
  return a.ex.map(function(e){ return String(e.mm||'') }).filter(function(mm){ if(!/^\d{6,}$/.test(mm) || vistos[mm]) return false; vistos[mm]=1; return !mmConhecido(mm, ofs) }) }
function qcFeito(of){ var d=ofDoc(of); return !!(d && d.qc && d.qc.em) }
function precisaQC(of){ var s=sap(of); if(!s || s.erro || !modeloQC().length) return false; return mmsNovos(of, analisa(s)).length>0 && !grupo(of).some(qcFeito) }
function gestorPrep(){ return S.nivel==='master' || S.nivel==='gestor' || S.admin || (A.can && A.can('prepress')) }
function iconeNovo(n){ return '<span class="pill warn pp-new" title="MM novo: não foi produzido em 2024, 2025 nem 2026 (bases de dados de produção) nem noutra OF do FLOW. Preencha a checklist de controlo de qualidade antes de marcar como preparado.">NOVO'+(n>1? ' ×'+n : '')+'</span> ' }
function fmtQC(it, v){ if(v==null || v==='') return '–'; if(it.t==='ok') return v==='C'? 'Conforme' : v==='NC'? 'Não conforme' : v==='NA'? 'Não aplicável' : v; return String(v)+(it.un? ' '+it.un : '') }
function foraQC(it, v){ if(it.t==='ok') return v==='NC'; if(it.t!=='num' || v==null || v==='') return false; return (it.min!=null && it.min!=='' && v<+it.min) || (it.max!=null && it.max!=='' && v>+it.max) }
function blocoQC(of, a){ var nv=mmsNovos(of, a), d=ofDoc(of), q=d&&d.qc, M=modeloQC();
  if(!nv.length && !q) return '';
  var h='<div class="pp-qc"><h4>'+(nv.length? iconeNovo(nv.length)+'MM novo · controlo de qualidade' : 'Controlo de qualidade (MM novo)')+'</h4>';
  if(nv.length) h+='<p class="small muted">'+nv.map(function(mm){ return '<b class="mono">'+esc(mm)+'</b> '+esc(nomeMM(mm, of)) }).join(' · ')+'</p>';
  if(q) h+='<p class="small"><span class="pill '+(q.fora&&q.fora.length? 'warn' : 'ok')+'">Checklist feita'+(q.fora&&q.fora.length? ' · '+q.fora.length+' fora' : '')+'</span> '+esc(q.por||'')+' · '+esc(A.fdate((q.em||'').slice(0,10)))+' '+esc((q.em||'').slice(11,16))+'</p>'+
    '<table class="t pp-qct"><tbody>'+(q.itens||M).map(function(it){ var v=(q.res||{})[it.k]; return '<tr'+(foraQC(it, v)? ' class="pp-fora"' : '')+'><td>'+esc(it.l)+'</td><td class="num">'+esc(fmtQC(it, v))+'</td></tr>' }).join('')+'</tbody></table>'+(q.obs? '<p class="small">'+esc(q.obs)+'</p>' : '');
  else if(!M.length) h+='<p class="small muted">A checklist de controlo de qualidade ainda não foi carregada: por agora o visto não fica bloqueado.</p>';
  h+='<div class="acts">'+(M.length? '<button type="button" class="btn sm'+(q? ' ghost' : ' primary')+'" data-qc="'+esc(of)+'">'+(q? 'Rever a checklist' : 'Preencher a checklist')+'</button>' : '')+
    (nv.length? '<button type="button" class="btn sm ghost" data-naonovo="'+esc(nv.join(','))+'" title="Já foi produzido antes: deixa de aparecer como novo em todas as OF">Não é MM novo</button>' : '')+'</div></div>';
  return h }
function qcForm(of, depois){ var s=sap(of), a=s&&!s.erro? analisa(s) : null, M=modeloQC(), d=ofDoc(of), q=(d&&d.qc)||{}, nv=mmsNovos(of, a), g='';
  var F=[];
  M.forEach(function(it){ if(it.g && it.g!==g){ g=it.g; F.push({t:'sep', l:it.g}) }
    var lab=it.l+(it.un? ' ('+it.un+')' : '')+(it.t==='num' && (it.min!=null&&it.min!=='' || it.max!=null&&it.max!=='')? ' · '+(it.min!=null&&it.min!==''? it.min : '…')+' a '+(it.max!=null&&it.max!==''? it.max : '…') : '');
    F.push(it.t==='ok'? {k:'q_'+it.k, l:lab, t:'select', o:[['C','Conforme'],['NC','Não conforme'],['NA','Não aplicável']], req:true}
      : it.t==='opcoes'? {k:'q_'+it.k, l:lab, t:'select', o:(it.o||[]).map(function(x){ return [x,x] }), req:true}
      : it.t==='num'? {k:'q_'+it.k, l:lab, t:'number', req:true} : {k:'q_'+it.k, l:lab, t:'text'}) });
  F.push({k:'obs', l:'Observações', t:'textarea', full:true, help:'Obrigatório quando há algum ponto não conforme ou fora dos limites.'});
  var val={obs:q.obs||''}; Object.keys(q.res||{}).forEach(function(k){ val['q_'+k]=q.res[k] });
  A.openForm({title:'Checklist de controlo de qualidade · OF '+of, intro:(nv.length? 'MM novo: '+nv.map(function(mm){ return esc(mm)+' '+esc(nomeMM(mm, of)) }).join(' · ') : 'OF '+esc(of)), fields:F, values:val, ok:'Gravar checklist',
    validate:function(v){ var fora=M.filter(function(it){ return foraQC(it, v['q_'+it.k]) }); if(fora.length && !v.obs) return 'Há '+fora.length+' ponto(s) fora: escreva nas observações o que foi feito.' },
    submit:async function(v){ var res={}; M.forEach(function(it){ res[it.k]=v['q_'+it.k] }); var em=new Date().toISOString(), por=quem();
      var qc={mms:nv.length? nv : (q.mms||[]), res:res, fora:M.filter(function(it){ return foraQC(it, res[it.k]) }).map(function(it){ return it.k }), obs:v.obs||'', por:por, em:em, itens:M};
      var dd=ofDoc(of); await A.put(COL, 'of_'+of, Object.assign({of:of}, dd? A.clean(dd) : {}, {qc:qc}));
      var rc=A.get(COL,'_mmconh'), mms=Object.assign({}, (rc&&rc.mms)||{}); qc.mms.forEach(function(mm){ if(!mms[mm]) mms[mm]={em:em, por:por, of:of, f:'checklist'} });
      await A.put(COL, '_mmconh', Object.assign({}, rc? A.clean(rc) : {}, {mms:mms}));
      if(depois) await depois(qc) }, done:'Checklist gravada.'}) }
async function naoNovo(lista){ var rc=A.get(COL,'_mmconh'), mms=Object.assign({}, (rc&&rc.mms)||{}), em=new Date().toISOString();
  lista.forEach(function(mm){ mms[mm]={em:em, por:quem(), of:'', f:'marcado'} }); await A.put(COL, '_mmconh', Object.assign({}, rc? A.clean(rc) : {}, {mms:mms})) }
/* lista de MM já produzidos (uma vez, ex.: exportação da SAP de entregas ou ordens dos últimos anos): Excel, CSV ou texto colado */
function conhForm(){ var achados=[];
  A.showModal('<h2>MM já produzidos</h2><p class="muted" style="margin:-6px 0 0">Para o FLOW saber que MM são novos, carregue uma vez a lista dos MM já produzidos (ex.: exportação da SAP com as ordens ou entregas dos últimos anos). Serve qualquer Excel, CSV ou texto: o FLOW tira os códigos de 10 algarismos. A lista das bases de dados de produção (2024 a 2026) sai de <span class="mono">scripts/mm_produzidos.mjs</span> (mm_produzidos.csv).</p>'+
    '<p class="small">Hoje o FLOW conhece <b>'+Object.keys(regConh()).length+'</b> MM pela lista e <b>'+Object.keys(conhecidos()).length+'</b> pela produção, FII e preparações.</p>'+
    '<label class="btn">Escolher ficheiro<input type="file" id="mcF" hidden accept=".xlsx,.xls,.xlsm,.csv,.txt"></label><textarea id="mcT" rows="4" placeholder="Ou cole aqui a lista" style="width:100%;margin-top:8px"></textarea>'+
    '<div id="mcS" class="small muted" style="margin:8px 0"></div><div class="foot"><button class="btn" id="mcX">Fechar</button><button class="btn primary" id="mcOk" disabled>Juntar à lista</button></div>', function(){
    var anos={}, ler=function(t){ var v={}; anos={}; String(t).split(/\r?\n/).forEach(function(l){ var y=/[;,\t](20\d\d)\b/.exec(l); (l.match(/\b[1-9]\d{9}\b/g)||[]).forEach(function(m){ v[m]=1; if(y && !(anos[m]>=y[1])) anos[m]=y[1] }) }); achados=Object.keys(v); var nv=achados.filter(function(m){ return !regConh()[m] || anos[m] }).length;
      document.getElementById('mcS').textContent=achados.length? achados.length+' MM encontrados, '+nv+' ainda não estavam na lista.' : 'Não encontrei códigos de MM.'; document.getElementById('mcOk').disabled=!nv };
    document.getElementById('mcX').onclick=A.closeModal; document.getElementById('mcT').oninput=function(){ ler(this.value) };
    document.getElementById('mcF').onchange=async function(e){ var f=e.target.files[0]; if(!f) return;
      try{ if(/\.(csv|txt)$/i.test(f.name)) ler(await f.text()); else { await A.loadX(); var wb=XLSX.read(await f.arrayBuffer(),{type:'array'}), t=''; wb.SheetNames.forEach(function(n){ t+=XLSX.utils.sheet_to_csv(wb.Sheets[n])+'\n' }); ler(t) } }catch(err){ document.getElementById('mcS').textContent='Não foi possível ler o ficheiro.' } };
    document.getElementById('mcOk').onclick=async function(){ this.disabled=true; var rc=A.get(COL,'_mmconh'), mms=Object.assign({}, (rc&&rc.mms)||{}), hoje=A.today(), n=0;
      achados.forEach(function(m){ if(!mms[m] || (anos[m] && typeof mms[m]==='string' && mms[m]<anos[m])){ if(!mms[m]) n++; mms[m]=anos[m]||hoje } });
      try{ await A.put(COL, '_mmconh', Object.assign({}, rc? A.clean(rc) : {}, {mms:mms})); A.closeModal(); A.toast(n+' MM juntos à lista de já produzidos.') }catch(err){ this.disabled=false; A.toast('Não foi possível gravar.') } } }) }
/* checklist do MM novo: uma linha por ponto «Grupo | Ponto | tipo | unidade ou opções | mín | máx»; tipo ok (conforme / não conforme / não aplicável), num, texto ou opcoes (a;b;c) */
function modeloForm(){ var M=modeloQC(), txt=M.map(function(it){ return [it.g||'', it.l, it.t, it.t==='opcoes'? (it.o||[]).join(';') : (it.un||''), it.min==null? '' : it.min, it.max==null? '' : it.max].join(' | ').replace(/( \| )+$/,'') }).join('\n');
  A.showModal('<h2>Checklist do MM novo</h2><p class="muted" style="margin:-6px 0 0">Uma linha por ponto: <span class="mono">Grupo | Ponto | tipo | unidade ou opções | mín | máx</span>. Tipos: <b>ok</b> (conforme / não conforme / não aplicável), <b>num</b> (valor com limites), <b>texto</b>, <b>opcoes</b> (separadas por ;).</p>'+
    '<textarea id="mqT" rows="14" style="width:100%;font-family:var(--f-mono)" placeholder="Impressão | Cor conforme a prova | ok&#10;Impressão | Densidade do preto | num | D | 1.6 | 1.9">'+esc(txt)+'</textarea>'+
    '<div id="mqS" class="small muted"></div><div class="foot"><button class="btn" id="mqX">Cancelar</button><button class="btn primary" id="mqOk">Gravar checklist</button></div>', function(){
    var ler=function(){ var vistos={}; return document.getElementById('mqT').value.split(/\r?\n/).map(function(l){ return l.split('|').map(function(x){ return x.trim() }) }).filter(function(p){ return p[1] }).map(function(p, i){
      var t=/^num/i.test(p[2])? 'num' : /^op/i.test(p[2])? 'opcoes' : /^tex/i.test(p[2])? 'texto' : 'ok', k=A.norm(p[1]).replace(/[^a-z0-9]+/g,'_').slice(0,40)||('p'+i); while(vistos[k]) k+='_'; vistos[k]=1;
      var n=function(x){ x=String(x||'').replace(',','.'); return x!=='' && isFinite(+x)? +x : null };
      return {k:k, g:p[0]||'', l:p[1], t:t, un:t==='opcoes'? '' : (p[3]||''), o:t==='opcoes'? String(p[3]||'').split(';').map(function(x){ return x.trim() }).filter(Boolean) : [], min:t==='num'? n(p[4]) : null, max:t==='num'? n(p[5]) : null} }) };
    document.getElementById('mqT').oninput=function(){ document.getElementById('mqS').textContent=ler().length+' pontos.' };
    document.getElementById('mqX').onclick=A.closeModal;
    document.getElementById('mqOk').onclick=async function(){ var it=ler(), d=A.get(COL,'_qc'); this.disabled=true;
      try{ await A.put(COL, '_qc', Object.assign({}, d? A.clean(d) : {}, {itens:it, em:new Date().toISOString(), por:quem()})); A.closeModal(); A.toast('Checklist gravada: '+it.length+' pontos.') }catch(err){ this.disabled=false; A.toast('Não foi possível gravar.') } } }) }
function linha(of, i, P){
  var s=sap(of), e=estado(of), d=ofDoc(of), a=s&&!s.erro? comPlano(analisa(s), of) : null, aberto=!!E.abre[of]&&!!a;
  /* pode marcar mesmo sem dados do SAP (Albino, 16/12/2026: OF preparadas ficavam presas «à espera do SAP»); sem SAP o visto fica sem impressão digital e não passa a «A verificar» */
  var hp=fmtHora(P.hora&&P.hora[of]), chk=d&&d.prep, pm=maqPlano(P), mq=(a&&a.maq)||(P.maq&&P.maq[of])||'';
  var art='', exs='', cart='', cha='';
  if(a){ var pr=a.ex.filter(function(x){ return x.eu })[0]||a.ex[0], tot=a.ex.reduce(function(t,x){ return t+(x.n||0) },0);
    var nvo=mmsNovos(of, a); art=(nvo.length? iconeNovo(nvo.length) : '')+'<span class="pp-art">'+esc(pr? (pr.d||pr.mm) : '')+'</span>'+(a.ex.length>1? ' <span class="pill mute">+'+(a.ex.length-1)+' SKU</span>' : '');
    exs=a.ex.length>1? (pr&&pr.eu&&pr.n? fN(pr.n)+'× <small class="muted">de '+fN(tot)+'</small>' : (tot? fN(tot)+' <small class="muted">na folha</small>' : '?')) : (pr&&pr.n? fN(pr.n)+'×' : '?');
    cart=a.cart.map(function(c){ return esc(formato(c.d)||c.d) }).join('<br>')||'–';
    cha=a.chapas.length? a.chapas.map(function(c){ return fN(c.q)+(formato(c.d)? ' <small class="muted">'+esc(formato(c.d))+'</small>' : '') }).join('<br>') : '–' }
  var r='<tr class="pp-r'+(e.k==='ok'?' feito':'')+(aberto?' aberto':'')+(a?' pode':'')+'" data-of="'+esc(of)+'"'+(a? ' tabindex="0" aria-expanded="'+aberto+'"' : '')+'>'+
    '<td class="pp-ck"><label class="pp-lbl" title="Já preparado"><input type="checkbox" data-ck="'+esc(of)+'"'+(chk?' checked':'')+' aria-label="Já preparado: OF '+esc(of)+'"></label></td>'+
    '<td class="num muted">'+(i+1)+'</td>'+
    '<td><b class="mono">'+esc(of)+'</b>'+(mq&&mq!==pm? ' <small class="muted">'+esc(mq)+'</small>' : '')+(hp? '<small class="pp-hora" title="Início e fim no plano">'+esc(hp)+'</small>' : '')+'</td>'+
    '<td class="pp-artc">'+(a? art : (s&&s.erro? '<span class="pill bad">'+esc(s.erro)+'</span>' : sapIco()+' <span class="muted small">à espera da SAP</span>'))+'</td>'+
    '<td class="num pp-nw">'+(a? exs : '')+'</td>'+
    '<td class="num pp-nw">'+(a? (a.rede? fN(a.rede.folhas)+' FL' : esc(a.folhas)) : '')+'</td>'+
    '<td>'+(a? cart : '')+'</td>'+
    '<td class="num pp-nw">'+(a? cha : '')+'</td>'+
    '<td>'+(a? bolas(a) : '')+'</td>'+
    '<td><span class="pill '+e.c+'">'+(!s? sapIco()+' ' : '')+esc(e.l)+'</span>'+(chk? '<small class="muted pp-quem">'+esc(d.prep.por||'')+' · '+esc(A.fdate((d.prep.em||'').slice(0,10)))+'</small>' : '')+'</td>'+
    '<td class="pp-chev">'+(a? '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(aberto?'m6 15 6-6 6 6':'m6 9 6 6 6-6')+'"/></svg>' : '')+'</td></tr>';
  if(aberto) r+='<tr class="pp-dr"><td colspan="11"><div class="pp-x">'+
    '<div><h4>SKU e exemplares por folha'+(a.combinada? ' <span class="pill info">Folha combinada · '+a.ex.length+' SKU</span>' : '')+'</h4>'+pillsEx(a, of)+propFolha(of, a, P)+'</div>'+
    '<div>'+(hp? '<h4>No plano</h4><b class="mono">'+esc(hp)+'</b>' : '')+'<h4>Cartolina e formato</h4>'+celMat(a.cart, true)+'<h4>Chapas</h4>'+celMat(a.chapas, true)+'<h4>Folhas</h4>'+(a.rede? fN(a.rede.folhas)+' FL <small class="muted">(OF mãe '+esc(a.rede.mae)+')</small>' : esc(a.folhas||'–'))+(a.ini? ' <small class="muted">· início '+esc(a.ini)+'</small>' : '')+'</div>'+
    '<div><h4>Tintas e verniz</h4>'+celTintas(a)+'</div></div>'+blocoQC(of, a)+
    '<div class="acts"><button type="button" class="btn sm ghost" data-sapx="'+esc(of)+'" aria-expanded="'+!!E.sapx[of]+'">'+(E.sapx[of]? 'Fechar o SAP' : 'Tudo do SAP')+'</button></div>'+
    (E.sapx[of]? detalhe(of, s) : '')+'</td></tr>';
  return r }
function tabela(lista, P){
  if(!lista.length) return '<div class="tw"><div class="empty">Nenhuma OF com este filtro.</div></div>';
  /* uma só tabela, pela ordem do plano (antes agrupava por máquina e a ordem deixava de ser a do plano) */
  return '<div class="tw"><table class="t pp-t"><thead><tr><th aria-label="Já preparado">✓</th><th class="n">#</th><th>OF</th><th>Artigo</th><th class="n">Exemplares</th><th class="n">Folhas</th><th>Cartolina</th><th class="n">Chapas</th><th>Tintas</th><th>Estado</th><th aria-label="Detalhe"></th></tr></thead><tbody>'+
    lista.slice().sort(function(x,y){ return x.i-y.i }).map(function(x){ return linha(x.of, x.i, P) }).join('')+'</tbody></table></div>' }
/* OF da mesma ordem agrupada (Ir para › Rede de ordens): a mãe e as filhas; sem rede, só a própria */
function grupo(of){ var s=sap(of), R=s&&!s.erro? redeDe(s) : null; if(!R) return [of]; var o=[R.mae].concat(R.filhos.map(function(x){ return x.of }));
  if(o.indexOf(of)<0) o.push(of); return o.filter(function(x,i){ return x && o.indexOf(x)===i }) }
/* chapas por preparar, por máquina e formato (uma ordem agrupada conta uma vez: as filhas partilham as chapas da mãe) */
function resumoChapas(ofs){
  var g={}, vistas={}; ofs.forEach(function(of){ var e=estado(of); if(e.k!=='por' && e.k!=='ver') return; var gr=grupo(of)[0]; if(vistas[gr]) return; vistas[gr]=1; var a=analisa(sap(of));
    a.chapas.forEach(function(c){ var k=(a.maq||'?')+'|'+c.d; if(!g[k]) g[k]={maq:a.maq, d:c.d, q:0, n:0}; g[k].q+=c.q; g[k].n++ }) });
  var l=Object.keys(g).map(function(k){ return g[k] }).sort(function(a,b){ return (a.maq+a.d)<(b.maq+b.d)? -1 : 1 });
  if(!l.length) return '';
  return '<div class="panel pp-res"><b>Chapas por preparar</b>'+l.map(function(x){ return '<span class="pp-mat"><span>'+esc(x.maq)+' · '+esc(x.d)+'</span> <b class="num">'+fN(x.q)+' chapas</b> <small class="muted">'+x.n+' OF</small></span>' }).join('')+'</div>' }
function listaOFs(t, ofs){ return ofs.length? '<div class="pp-ofs"><b>'+esc(t)+' ('+ofs.length+')</b> '+ofs.map(function(o){ return '<span class="mono">'+esc(o)+'</span>' }).join(' ')+'</div>' : '' }
function painelConf(c, titulo){ if(!c) return '';
  return '<div class="panel pp-conf"><b>'+esc(titulo)+'</b>'+
    (c.prepMantidas.length? '<p><span class="pill ok">'+c.prepMantidas.length+' já preparadas</span> continuam no plano e mantêm o visto.</p>' : '')+
    (c.prepSairam.length? '<p><span class="pill warn">'+c.prepSairam.length+' preparadas saíram do plano</span> guarde as chapas: '+c.prepSairam.map(function(o){ return '<span class="mono">'+esc(o)+'</span>' }).join(' ')+'</p>' : '')+
    listaOFs('Novas', c.novas)+listaOFs('Saíram do plano', c.sairam)+(c.prepNovas&&c.prepNovas.length? listaOFs('Novas no plano mas já preparadas antes', c.prepNovas) : '')+'</div>' }
function leitorHtml(){
  var l=leitor(), f=fila(), min=l.visto? Math.round((Date.now()-Date.parse(l.visto))/60000) : null;
  var txt=l.visto? 'Leitura do SAP: '+esc(l.estado||'')+' · há '+(min<60? min+' min' : Math.round(min/60)+' h') : 'O leitor do SAP ainda não correu';
  var aviso=f.length && (min==null || min>25);
  return '<p class="small '+(aviso?'warn-t':'muted')+'">'+txt+(f.length? ' · '+sapIco(f.length+' OF a importar da SAP')+' <b>'+f.length+' OF à espera</b>' : '')+
    (aviso? '. O PC com a tarefa "FLOW - prepress SAP" tem de estar ligado, com a SAP aberta.' : '')+'</p>' }
function preHtml(){
  var P=E.pre, pm=maqDoPlano(P.ofs.reduce(function(o,x){ if(x.maq) o[x.of]=x.maq; return o },{}), P.nome), ant=planosDe(pm)[0], c=conferir(P.ofs.map(function(x){ return x.of }), ant);
  return '<div class="panel pp-pre"><b>'+esc(P.nome||'Plano')+': '+P.ofs.length+' OF encontradas'+(pm? ' · '+esc(pm) : '')+'</b>'+
    (P.ofs.length? '<p class="small muted">Pela ordem do plano: '+P.ofs.slice(0,40).map(function(x){ return '<span class="mono">'+esc(x.of)+'</span>'+(x.hora? ' <small>'+esc(fmtHora(x.hora))+'</small>' : '')+(x.maq? ' <small>'+esc(x.maq)+'</small>' : '') }).join(', ')+(P.ofs.length>40? '…' : '')+'</p>' : '<p>Não encontrei números de OF (12xxxxx). Confirme o ficheiro.</p>')+
    (ant? painelConf(c, 'Conferência com o plano anterior da '+esc(pm)+' ('+esc(A.fdate((ant.em||'').slice(0,10)))+' '+esc((ant.em||'').slice(11,16))+')') : '<p class="small muted">Primeiro plano'+(pm? ' da '+esc(pm) : '')+': sem conferência.</p>')+
    '<div class="acts"><button class="btn ghost" id="ppCancela">Cancelar</button>'+(P.ofs.length? '<button class="btn primary" id="ppGrava">Importar este plano</button>' : '')+'</div></div>' }

A.register('prepress',{
  html:function(){
    var P=planoAtual(), ps=planosDe(pmAtual());
    var acts='<label class="btn'+(P?'':' primary')+'"><input type="file" id="ppFile" accept=".pdf,.xlsx,.xlsm,.xls,.csv,.txt" hidden>Importar plano de produção</label>'+
      '<button class="btn ghost" id="ppCola">Colar o plano</button>'+(gestorPrep()? '<button class="btn ghost" id="ppQcM">Checklist do MM novo</button><button class="btn ghost" id="ppConh">MM já produzidos</button>' : '')+(P? '<button class="btn ghost" id="ppReler">Ler o plano de novo do SAP</button>' : '');
    var h=A.head({c:C, mod:MOD, title:'Preparação do plano', p:'Importe o plano de produção: o FLOW vai à SAP buscar, por OF, as chapas, a cartolina e o formato, as tintas, as folhas e os exemplares de cada SKU por folha. Marque "Já preparado" à medida que prepara; ao importar um plano novo, o FLOW faz a conferência com o anterior.', acts:acts});
    var cola=E.cola? '<div class="panel"><textarea id="ppTxt" rows="6" placeholder="Cole aqui o plano (do SAP, do Excel ou do email): o FLOW tira os números das OF."></textarea><div class="acts"><button class="btn ghost" id="ppColaX">Cancelar</button><button class="btn" id="ppColaOk">Ler OF</button></div></div>' : '';
    if(E.pre) return h+cola+preHtml();
    /* botões por máquina: último plano, n.º de OF e diferenças a verificar (OF que mudaram no SAP depois de preparadas) */
    var botoes='<div class="pp-maqs">'+MAQ_BOT.map(function(m){ var u=planosDe(m)[0], nv=u? u.ofs.filter(function(of){ return estado(of).k==='ver' }).length : 0;
      return '<button type="button" class="pp-maq'+(m===pmAtual()?' on':'')+'" data-pm="'+m+'"><b>'+m+'</b>'+
        (u? '<span class="small">Último plano '+esc(A.fdate((u.em||'').slice(0,10)))+' '+esc((u.em||'').slice(11,16))+' · '+u.ofs.length+' OF</span>'+
          (nv? '<span class="pill warn">'+nv+' a verificar</span>' : '<span class="pill ok">Sem diferenças</span>') : '<span class="small muted">Sem plano</span>')+'</button>' }).join('')+'</div>';
    h+=botoes;
    if(!P) return h+cola+'<div class="panel empty">'+(planos().length? 'Ainda sem plano da '+esc(pmAtual())+'. Importe o plano desta máquina.' : 'Ainda sem plano.')+'</div>'+leitorHtml();
    if(!P) return h+cola+'<div class="panel empty">Ainda sem plano. Importe o plano de produção (PDF do SAP, Excel ou texto): o FLOW encontra as OF e vai à SAP buscar os materiais.</div>'+leitorHtml();
    var lista=P.ofs.map(function(of, i){ return {of:of, i:i} });
    /* ordem agrupada: só a OF mãe tem linha (as filhas são os modelos dela e partilham chapas e preparação: veem-se no detalhe da mãe).
       Se a mãe não estiver no plano, fica a primeira filha a representar o grupo (pedido da prepress, 18/12/2026) */
    var noPlano={}, rep={}; lista.forEach(function(x){ noPlano[x.of]=1 });
    lista=lista.filter(function(x){ var g=grupo(x.of); if(g.length<2) return true; if(noPlano[g[0]]) return x.of===g[0]; if(rep[g[0]]) return false; rep[g[0]]=1; return true })
      .map(function(x, k){ return {of:x.of, i:k} });
    var est=lista.map(function(x){ return estado(x.of).k }), cont=function(k){ return est.filter(function(e){ return e===k }).length };
    var maqs={}; lista.forEach(function(x){ var s=sap(x.of), a=s&&!s.erro? analisa(s) : null; var m=(a&&a.maq)||(P.maq&&P.maq[x.of]); if(m) maqs[m]=1 });
    var q=E.q.toLowerCase(), vis=lista.filter(function(x){ var e=estado(x.of).k, s=sap(x.of);
      if(E.f==='por' && !(e==='por'||e==='ver'||e==='sap'||e==='erro')) return false;
      if(E.f==='ok' && e!=='ok') return false;
      if(E.f==='ver' && e!=='ver') return false;
      if(E.f==='novo' && !(s && !s.erro && mmsNovos(x.of, analisa(s)).length)) return false;
      if(E.maq){ var a=s&&!s.erro? analisa(s) : null; if(((a&&a.maq)||(P.maq&&P.maq[x.of])||'')!==E.maq) return false }
      if(q && (x.of+' '+JSON.stringify(s||{})).toLowerCase().indexOf(q)<0) return false;
      return true });
    return h+cola+
      A.kpis([{v:lista.length, l:'OF no plano'}, {v:cont('por')+cont('sap')+cont('erro'), l:'Por preparar', cls:''}, {v:cont('ok'), l:'Já preparadas', cls:''}, {v:cont('ver'), l:'A verificar', cls:cont('ver')?'warn':''}, {v:cont('sap'), l:'À espera do SAP', cls:cont('sap')?'warn':''}, {v:lista.filter(function(x){ var s=sap(x.of); return s && !s.erro && mmsNovos(x.of, analisa(s)).length }).length, l:'Com MM novo', cls:''}])+
      leitorHtml()+
      (E.f==='conf'? painelConf(P.conf, 'Conferência deste plano com o anterior') : '')+
      '<div class="filters">'+(ps.length>1? '<select id="ppPlano" aria-label="Plano desta máquina">'+ps.map(function(p){ return '<option value="'+esc(p.id)+'"'+(p.id===P.id?' selected':'')+'>'+esc(A.fdate((p.em||'').slice(0,10)))+' '+esc((p.em||'').slice(11,16))+' · '+(p.ofs||[]).length+' OF'+(p.ficheiro? ' · '+esc(p.ficheiro) : '')+(p===ps[0]? ' (último)' : '')+'</option>' }).join('')+'</select>' : '')+
        '<select id="ppF" aria-label="Estado"><option value="por"'+(E.f==='por'?' selected':'')+'>Por preparar</option><option value="ver"'+(E.f==='ver'?' selected':'')+'>A verificar</option><option value="ok"'+(E.f==='ok'?' selected':'')+'>Já preparadas</option><option value="novo"'+(E.f==='novo'?' selected':'')+'>Com MM novo</option><option value="todas"'+(E.f==='todas'?' selected':'')+'>Todas</option><option value="conf"'+(E.f==='conf'?' selected':'')+'>Conferência com o plano anterior</option></select>'+
        '<select id="ppMaq" aria-label="Máquina"><option value="">Todas as máquinas</option>'+Object.keys(maqs).sort().map(function(m){ return '<option'+(m===E.maq?' selected':'')+'>'+esc(m)+'</option>' }).join('')+'</select>'+
        '<input type="search" id="ppQ" placeholder="Procurar OF, SKU, tinta, cartolina…" value="'+esc(E.q)+'"></div>'+
      resumoChapas(vis.map(function(x){ return x.of }).filter(function(of){ var s=sap(of); return s && !s.erro }))+
      tabela(vis, P);
  },
  bind:function(r){
    var q=function(id){ return r.querySelector('#'+id) }, re=function(){ A.render() };
    var erro=function(e){ A.toast('Não foi possível gravar'+(e&&e.code==='permission-denied'? ': sem permissão.' : ': '+(e&&e.message||e))) };
    var usar=function(nome, txt){ E.pre={nome:nome, ofs:extrair(txt)}; E.cola=false; re() };
    if(q('ppFile')) q('ppFile').onchange=function(){ var f=this.files[0]; if(!f) return; A.toast('A ler '+f.name+'…');
      lerFicheiro(f).then(function(t){ usar(f.name, t) }).catch(function(e){ A.toast('Não foi possível ler o ficheiro: '+(e&&e.message||e)) }) };
    if(q('ppCola')) q('ppCola').onclick=function(){ E.cola=true; re() };
    if(q('ppColaX')) q('ppColaX').onclick=function(){ E.cola=false; re() };
    if(q('ppColaOk')) q('ppColaOk').onclick=function(){ usar('Plano colado', q('ppTxt').value) };
    if(q('ppCancela')) q('ppCancela').onclick=function(){ E.pre=null; re() };
    if(q('ppGrava')) q('ppGrava').onclick=function(){ this.disabled=true; gravarPlano().catch(erro) };
    if(q('ppReler')) q('ppReler').onclick=function(){ var P=planoAtual(); pedirSap(P.ofs).then(function(){ A.toast(P.ofs.length+' OF pedidas à SAP.') }).catch(erro) };
    if(q('ppQcM')) q('ppQcM').onclick=modeloForm; if(q('ppConh')) q('ppConh').onclick=conhForm;
    r.querySelectorAll('[data-qc]').forEach(function(b){ b.onclick=function(){ qcForm(b.getAttribute('data-qc')) } });
    r.querySelectorAll('[data-naonovo]').forEach(function(b){ b.onclick=function(){ var l=b.getAttribute('data-naonovo').split(','); if(!confirm('Marcar '+l.join(', ')+' como já produzido? Deixa de aparecer como novo em todas as OF.')) return; naoNovo(l).then(function(){ A.toast('Marcado como já produzido.') }).catch(erro) } });
    if(q('ppPlano')) q('ppPlano').onchange=function(){ E.plano=this.value; re() };
    r.querySelectorAll('[data-pm]').forEach(function(b){ b.onclick=function(){ E.pm=b.dataset.pm; E.plano=null; E.maq=''; re() } });
    if(q('ppF')) q('ppF').onchange=function(){ E.f=this.value; re() };
    if(q('ppMaq')) q('ppMaq').onchange=function(){ E.maq=this.value; re() };
    if(q('ppQ')) q('ppQ').oninput=function(){ E.q=this.value; clearTimeout(E.t); E.t=setTimeout(function(){ re(); var i=document.getElementById('ppQ'); if(i){ i.focus(); i.setSelectionRange(i.value.length,i.value.length) } }, 300) };
    /* tocar na linha abre ou fecha o detalhe (menos no visto «Já preparado») */
    r.querySelectorAll('tr.pp-r.pode').forEach(function(tr){ var of=tr.getAttribute('data-of'), vira=function(){ E.abre[of]=!E.abre[of]; re() };
      tr.onclick=function(e){ if(e.target.closest('input,label,button,a')) return; vira() };
      tr.onkeydown=function(e){ if((e.key==='Enter'||e.key===' ') && e.target===tr){ e.preventDefault(); vira() } } });
    r.querySelectorAll('[data-sapx]').forEach(function(b){ b.onclick=function(){ var of=b.getAttribute('data-sapx'); E.sapx[of]=!E.sapx[of]; re() } });
    r.querySelectorAll('[data-reler]').forEach(function(b){ b.onclick=function(){ pedirSap([b.getAttribute('data-reler')]).then(function(){ A.toast('Pedida à SAP.') }).catch(erro) } });
    /* ordem agrupada: o visto numa OF (mãe ou filha) vale para todas as OF da mesma folha (pedido da prepress, 18/12/2026) */
    var marcar=function(of, on, qc){ var em=new Date().toISOString();
      var todas=grupo(of).map(function(o){ var d=ofDoc(o), s=sap(o);
        return A.put(COL, 'of_'+o, Object.assign({of:o}, d? A.clean(d) : {}, o===of && qc? {qc:qc} : {}, {prep:on? {por:quem(), em:em, h:s&&!s.erro? analisa(s).h : ''} : null})) });
      return Promise.all(todas).then(function(){ if(todas.length>1) A.toast('Ordem agrupada: '+todas.length+' OF marcadas '+(on?'como preparadas':'por preparar')+'.') }) };
    r.querySelectorAll('[data-ck]').forEach(function(c){ c.onchange=function(){ var of=c.getAttribute('data-ck');
      /* MM novo: o visto só fica depois da checklist de controlo de qualidade */
      if(c.checked && precisaQC(of)){ c.checked=false; qcForm(of, function(qc){ return marcar(of, true, qc) }); return }
      marcar(of, c.checked).catch(function(e){ c.checked=!c.checked; erro(e) }) } });
  }
});
/* programação para o Planeamento (planeamento.js, pedido do João, 22/12/2026): OF dos planos de impressão com início entre ini e fim (aaaa-mm-dd).
   Cada OF conta no plano mais recente que lhe dá data e hora. Folhas = operação de impressão em FL do SAP (OF agrupada: as folhas da OF mãe, uma só vez). */
function programado(ini, fim){ var vistos={}, mae={}, out=[];
  planos().forEach(function(p){ var m=maqPlano(p);
    (p.ofs||[]).forEach(function(of){ var h=(p.hora||{})[of]; if(vistos[of] || !h || !h.ini || !h.ini.d) return; vistos[of]=1;
      if(h.ini.d<ini || h.ini.d>fim) return;
      var s=sap(of)||{}, imp=(s.ops||[]).filter(function(o){ return o.posto!=='CTP' && /impress/i.test(o.d||'') })[0], fl=imp && imp.um==='FL'? nSap(imp.qtd)||0 : 0, r=null;
      try{ r=redeDe(s) }catch(e){}
      if(r && r.mae){ if(mae[r.mae]) fl=0; else { mae[r.mae]=1; if(r.folhas) fl=r.folhas } }
      out.push({of:of, maq:(p.maq||{})[of]||m, d:h.ini.d, h:h.ini.h, fl:fl, mm:s.material||'', desc:s.descricao||'', cli:cliNome(specMM(s.material))||'', lido:!!s.ops}) }) });
  return out }
/* MM produzidos, atualizados sozinhos (João, 22/12/2026: «sempre que se carrega um plano, analisas o que é novo com base na BD de 24, 25 e 26»):
   - 2024 e 2025 (e 2026 até à última BD): scripts/mm_produzidos.ps1 lê as BD!_AAAA.xlsx e chama juntarProduzidos uma vez;
   - 2026: todas as semanas, depois da importação do Fiori nos Indicadores, scripts/kpi_fiori.mjs chama mmDoAno(ano)
     (MM com folhas produzidas nos factos dos Indicadores). Fica tudo em prep/_mmconh.mms {<mm>: 'AAAA' (último ano produzido)}. */
async function juntarProduzidos(m){ var rc=A.get(COL,'_mmconh'), mms=Object.assign({}, (rc&&rc.mms)||{}), n=0, at=0;
  Object.keys(m||{}).forEach(function(mm){ if(!/^[1-9]\d{9}$/.test(mm)) return; var y=String(m[mm]||''), v=mms[mm];
    if(!v){ mms[mm]=y||A.today(); n++ } else if(typeof v==='string' && y && v.slice(0,4)<y){ mms[mm]=y; at++ } });
  if(n || at) await A.put(COL, '_mmconh', Object.assign({}, rc? A.clean(rc) : {}, {mms:mms, atualizado:{em:new Date().toISOString(), por:quem(), novos:n}}));
  _conh=null; return {novos:n, atualizados:at, total:Object.keys(mms).length} }
async function mmDoAno(ano){ var K=window.KPI; if(!K || !K.carregarAno) throw new Error('Sem os Indicadores de produção.'); ano=+ano||new Date().getFullYear();
  await K.carregarAno(ano); var c=K.carr(); if(!(c && c.ok)) throw new Error('Não foi possível ler os Indicadores de '+ano+'.'); var m={};
  (c.F||[]).forEach(function(x){ if(x.qOut>0 && x.mat) m[String(x.mat)]=String(ano) }); return juntarProduzidos(m) }
window.Prepress={extrair:extrair, analisa:analisa, nSap:nSap, formato:formato, conferir:conferir, programado:programado, juntarProduzidos:juntarProduzidos, mmDoAno:mmDoAno};
})();
