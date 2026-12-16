/* Segurança › Documentação externa e Autorizações especiais de trabalho (pedido do João, 15/12/2026).
   Coleções:
     seg_forn   fornecedores (empresas externas): {nome, nif, contacto, email, aplica:{t6,t9,altura}, notas}
     seg_fdoc   um documento (uma versão) por PDF: {forn, tipo, tipoNome, ficheiro, tam, hash, partes, paginas, estado:'revisao'|'validado'|'rejeitado'|'substituido',
                validade, validadeFonte:'documento'|'calculada'|'manual'|'sem', emissao, pagina, excerto, leitura, conf, motivos[], substitui, substituidoPor,
                origem:'manual'|'importacao', caminho, revisto:{porNome, em, nota}, auto}
     seg_fpdf   o PDF em base64, em partes (<id>, <id>_p1…): só se lê ao abrir (dados pessoais: não vai para a lista carregada no arranque)
     seg_alert  alertas de validade enviados: um documento por <doc>_<validade>_<antecedência> (evita duplicados)
     seg_aut    autorizações especiais de trabalho (modelo Mod. Impresso Autorização Especial de Trabalho, revisão 1)
   Configuração em config/segext: tipos de documento (regra de validade e obrigatoriedade), antecedências e destinatários dos alertas,
   uso do Claude na leitura (Apps Script versão 6, ação "docext").
   Estado de um documento em vigor: validado e não substituído. A renovação fica "em revisão" e a versão anterior continua em vigor até ser validada. */
(function(){
var A=App, S=A.S, $=A.$, esc=A.esc, fdate=A.fdate, Seg=window.Seg||{};
var C='var(--c-seg)', MOD='Segurança';
var CF='seg_forn', CD='seg_fdoc', CP='seg_fpdf', CA='seg_aut', CL='seg_alert';
var SITE='https://pcv-ferramentas.web.app/';

/* ---------- tipos de documento (lista do Comité de Segurança, 15/12/2026) ----------
   ob: 'sim' obrigatório · 'nao' não obrigatório · 'aplicavel' só se o fornecedor tiver a opção · 'altura' só para trabalhos em altura
   modo: 'data' validade escrita no documento · 'meses' renovação a cada N meses a partir da emissão · 'sem' não caduca
   meses (modo 'data'): validade sugerida a partir da emissão quando o documento não a diz (fica em revisão para confirmar)
   kw: palavras que identificam o tipo (no texto e no nome do ficheiro) */
var TIPOS_DEF=[
  {id:'t1', n:'Comprovativo de inscrição dos trabalhadores na Segurança Social', ob:'sim', modo:'data', meses:12, kw:['inscri[cç][aã]o','declara[cç][aã]o mensal de remunera','\\bdmr\\b','v[ií]nculo','\\bniss\\b','registo de trabalhador']},
  {id:'t2', n:'Apólice de seguro de acidentes de trabalho e comprovativo de validade', ob:'sim', modo:'data', meses:12, kw:['ap[oó]lice','acidentes? de trabalho','seguro','recibo','tranquilidade','fidelidade','allianz','generali','ageas','zurich','\\bat_','reciboat']},
  {id:'t3', n:'Lista de trabalhadores em obra (estrangeiros: legalidade em Portugal)', ob:'sim', modo:'meses', meses:12, kw:['lista de (funcion|trabalhador|colaborador)','dados colaboradores','autoriza[cç][aã]o de resid','t[ií]tulo de resid','passaporte']},
  {id:'t4', n:'Declaração de entrega dos EPI', ob:'sim', modo:'meses', meses:12, kw:['\\bepi','equipamentos? de prote[cç][aã]o individual','entrega de epi']},
  {id:'t5', n:'Ficha de aptidão médica de cada trabalhador', ob:'sim', modo:'data', meses:12, kw:['aptid[aã]o','\\bfam\\b','medicina do trabalho','idoneit','\\bapto\\b']},
  {id:'t6', n:'Alvará de construção', ob:'aplicavel', modo:'data', meses:12, kw:['alvar[aá]','\\bimpic\\b','empreiteiro']},
  {id:'t7', n:'Certidão de não dívida às Finanças', ob:'nao', modo:'data', meses:3, kw:['finan[cç]as','autoridade tribut','situa[cç][aã]o tribut','naodividaat','d[ií]vida.{0,12}\\bat\\b']},
  {id:'t8', n:'Certidão de não dívida à Segurança Social', ob:'sim', modo:'data', meses:4, kw:['situa[cç][aã]o contributiva','naodividass','d[ií]vida.{0,12}\\bss\\b','certid[aã]o.{0,6}\\bss\\b','durc']},
  {id:'t9', n:'Declaração de responsabilidade sobre a obra', ob:'aplicavel', modo:'meses', meses:12, kw:['responsabilidade','compromisso','rsa\\.?02\\.?07','autocertifica']},
  {id:'t10', n:'Trabalhos em altura: formação e linha de vida', ob:'altura', modo:'meses', meses:12, kw:['altura','linha de vida','anticaduta','anti-queda','\\bqueda','arn[eê]s']},
  {id:'t11', n:'Plano de segurança e saúde com avaliação de riscos', ob:'sim', modo:'meses', meses:12, kw:['plano de seguran','\\bpss\\b','avalia[cç][aã]o de riscos','\\bpos\\b','hsst','\\bdvr\\b']}
];
/* ordem de desempate quando o texto bate em mais do que um tipo (o mais específico primeiro) */
var PRIOR=['t8','t7','t5','t6','t10','t4','t3','t2','t9','t11','t1'];
var OB_NOME={sim:'Obrigatório', nao:'Não obrigatório', aplicavel:'Se aplicável', altura:'Só trabalhos em altura'};
var MODO_NOME={data:'Validade escrita no documento', meses:'Renovação periódica (meses)', sem:'Sem validade'};

function cfg(){ var c=A.cfg('segext')||{};
  return {tipos:Array.isArray(c.tipos)&&c.tipos.length? c.tipos : TIPOS_DEF, janela:c.janela!=null? +c.janela : 60, epiPara:Array.isArray(c.epiPara)? c.epiPara : ['ana.cardoso@graphicsleader.pt'], diaMes:Math.min(28, Math.max(1, +c.diaMes||1)),
    dest:Array.isArray(c.dest)? c.dest : ['','',''], claude:c.claude||'duvidosos', minConf:c.minConf!=null? +c.minConf : 0.8, exigeForn:!!c.exigeForn} }
function tipos(){ return cfg().tipos }
function tipoDe(id){ return tipos().filter(function(t){ return t.id===id })[0] || null }
function eu(){ return S.names[S.uid]||'' }
function gestor(){ return S.nivel==='master' || A.can('seguranca') || (!S.nivel && S.admin) }
function supervisor(){ return gestor() || (S.nivel && (A.NIVEL_R[S.nivel]||0)>=2 && S.nivel!=='diretor') }
function hoje(){ return A.today() }
function dias(d){ if(!d) return null; return Math.round((Date.parse(d+'T12:00:00')-Date.parse(hoje()+'T12:00:00'))/864e5) }
function somaMeses(d, m){ var x=new Date((d||hoje())+'T12:00:00'), dia=x.getDate(); x.setMonth(x.getMonth()+(+m||0)); if(x.getDate()!==dia) x.setDate(0); return x.toISOString().slice(0,10) }
/* minúsculas sem acentos, mantendo espaços e pontuação (A.norm tira tudo o que não é letra ou algarismo) */
function low(s){ return String(s==null?'':s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'') }
function rx(k){ try{ return new RegExp(low(k),'g') }catch(e){ return null } }
function normNome(s){ return low(s).replace(/\b(lda|l\.da|sa|s\.a|unipessoal|srl|sl|s\.l|ltd|limitada|sociedade)\b\.?/g,'').replace(/[^a-z0-9]+/g,' ').trim() }

/* ---------- dados ---------- */
function forns(){ return A.list(CF).slice().sort(function(a,b){ return String(a.nome).localeCompare(String(b.nome)) }) }
function forn(id){ return A.get(CF, id) }
function docsDe(fid, tid){ return A.list(CD).filter(function(d){ return d.forn===fid && (!tid || d.tipo===tid) }) }
function emVigor(fid, tid){ return docsDe(fid, tid).filter(function(d){ return d.estado==='validado' }) }
/* exigido a este fornecedor: os obrigatórios sempre; «se aplicável» e «altura» só se alguém o marcou na ficha (aplicaManual).
   A importação marcava a declaração de responsabilidade em todos: deixou de contar (João, 16/12/2026). */
function aplica(f, t){ if(t.ob==='sim') return true; if(t.ob==='nao') return false; var a=f&&f.aplica||{}; if(!(f&&f.aplicaManual)) return false; return t.ob==='altura'? !!a.altura : !!a[t.id] }
function maxAviso(){ return cfg().janela }
/* validade de um documento em vigor (null = não caduca) */
function valDe(d){ return d.validadeFonte==='sem'? null : (d.validade||null) }
/* estado de um tipo de documento num fornecedor: falta | revisao | expirado | expira | ok */
function estadoTipo(f, t){
  var vig=emVigor(f.id, t.id), rev=docsDe(f.id, t.id).filter(function(d){ return d.estado==='revisao' });
  if(!vig.length) return {k:rev.length? 'revisao' : 'falta', vig:vig, rev:rev, val:null};
  var vs=vig.map(valDe).filter(Boolean).sort(), v=vs[0]||null, dd=dias(v);
  return {k:v==null? 'ok' : dd<0? 'expirado' : dd<=maxAviso()? 'expira' : 'ok', vig:vig, rev:rev, val:v, dias:dd} }
var EST={falta:['bad','Em falta'], revisao:['warn','A aguardar revisão'], expirado:['bad','Expirado'], expira:['warn','A expirar'], ok:['ok','Válido']};
function estadoForn(f){ var r={falta:0, revisao:0, expirado:0, expira:0, ok:0, prox:null, n:0};
  tipos().forEach(function(t){ var ap=aplica(f, t), e=estadoTipo(f, t); /* opcional: só conta se tiver documento (nunca «em falta») */ if(!ap && (e.k==='falta' || (!e.vig.length && !e.rev.length))) return; r.n++; r[e.k]++; if(e.val && (r.prox==null || e.val<r.prox)) r.prox=e.val });
  r.okGlobal=!r.falta && !r.revisao && !r.expirado; return r }
function pillForn(r){ if(r.okGlobal) return '<span class="pill ok">OK — Validada</span>'+(r.expira? ' <span class="pill warn">'+r.expira+' a expirar</span>' : '');
  return [r.falta? '<span class="pill bad">'+r.falta+' em falta</span>' : '', r.expirado? '<span class="pill bad">'+r.expirado+' expirado'+(r.expirado>1?'s':'')+'</span>' : '',
    r.revisao? '<span class="pill warn">'+r.revisao+' em revisão</span>' : '', r.expira? '<span class="pill warn">'+r.expira+' a expirar</span>' : ''].filter(Boolean).join(' ') }
function dataTxt(d){ return d? fdate(d) : '–' }

/* ---------- ficheiros: hash, base64, guardar e abrir ---------- */
async function hashDe(bytes){ var h=await crypto.subtle.digest('SHA-256', bytes); return Array.prototype.map.call(new Uint8Array(h), function(b){ return ('0'+b.toString(16)).slice(-2) }).join('') }
function b64De(bytes){ var s='', u=new Uint8Array(bytes); for(var i=0;i<u.length;i+=0x8000) s+=String.fromCharCode.apply(null, u.subarray(i,i+0x8000)); return btoa(s) }
var PARTE=900000;
async function gravarPdf(id, b64){ var n=Math.max(1, Math.ceil(b64.length/PARTE));
  for(var i=1;i<n;i++) await A.put(CP, id+'_p'+i, {parte:i, b64:b64.slice(i*PARTE,(i+1)*PARTE)});
  await A.put(CP, id, {partes:n, b64:b64.slice(0,PARTE)}); return n }
/* vários documentos no mesmo PDF: os registos extra apontam para o PDF do primeiro (pdfDe) */
function pdfId(d){ return (d && d.pdfDe) || (d && d.id) }
async function lerPdf(id){ var d=await S.db.doc(CP+'/'+id).get(); if(!d) return null; var b=d.b64||'';
  for(var i=1;i<(d.partes||1);i++){ var p=await S.db.doc(CP+'/'+id+'_p'+i).get(); b+=p? p.b64 : '' } return b }
function blobUrl(b64, tipo){ var s=atob(b64), u=new Uint8Array(s.length); for(var i=0;i<s.length;i++) u[i]=s.charCodeAt(i); return URL.createObjectURL(new Blob([u],{type:tipo||'application/pdf'})) }
async function abrirPdf(id){ var w=window.open('','_blank');
  try{ var b=await lerPdf(id); if(!b){ if(w) w.close(); A.toast('PDF não encontrado.'); return } var u=blobUrl(b); if(w) w.location=u; else location.href=u }
  catch(e){ if(w) w.close(); A.toast('Não foi possível abrir o PDF ('+(e&&e.message||e)+').') } }

/* ---------- leitura do PDF ---------- */
function loadPdfJs(){ if(window.pdfjsLib) return Promise.resolve(); var base='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  return new Promise(function(res,rej){ var s=document.createElement('script'); s.src=base+'pdf.min.js'; s.onload=function(){ pdfjsLib.GlobalWorkerOptions.workerSrc=base+'pdf.worker.min.js'; res() }; s.onerror=function(){ rej(new Error('sem ligação à biblioteca de PDF')) }; document.head.appendChild(s) }) }
/* texto de cada página (vazio nas digitalizações) */
async function paginas(bytes){ await loadPdfJs(); var pdf=await pdfjsLib.getDocument({data:new Uint8Array(bytes).slice(), isEvalSupported:false}).promise, out=[];
  for(var i=1;i<=pdf.numPages;i++){ var t=await (await pdf.getPage(i)).getTextContent(); out.push(t.items.map(function(x){ return x.str }).join(' ').replace(/\s+/g,' ')) } return out }
var MESES={janeiro:1,fevereiro:2,'março':3,marco:3,abril:4,maio:5,junho:6,julho:7,agosto:8,setembro:9,outubro:10,novembro:11,dezembro:12,jan:1,fev:2,mar:3,abr:4,mai:5,jun:6,jul:7,ago:8,set:9,out:10,nov:11,dez:12,gennaio:1,febbraio:2,marzo:3,aprile:4,maggio:5,giugno:6,luglio:7,settembre:9,ottobre:10,dicembre:12};
function ymd(a, m, d){ a=+a; if(a<100) a+=2000; m=+m; d=+d; if(!(a>1990 && a<2100 && m>=1 && m<=12 && d>=1 && d<=31)) return null; return a+'-'+('0'+m).slice(-2)+'-'+('0'+d).slice(-2) }
/* todas as datas do texto com o contexto antes e depois */
function datas(txt){ var r=[], re=/(\d{1,2})\s*[.\/-]\s*(\d{1,2})\s*[.\/-]\s*(\d{4}|\d{2})(?!\d)|(\d{4})[-.\/](\d{2})[-.\/](\d{2})|(\d{1,2})\s+(?:de\s+)?([a-zç]{3,9})\.?\s+(?:de\s+)?(\d{4})/gi, m;
  while((m=re.exec(txt))){ var d=m[1]? ymd(m[3],m[2],m[1]) : m[4]? ymd(m[4],m[5],m[6]) : (MESES[String(m[8]).toLowerCase()]? ymd(m[9], MESES[String(m[8]).toLowerCase()], m[7]) : null);
    if(d) r.push({d:d, i:m.index, fim:m.index+m[0].length, antes:txt.slice(Math.max(0,m.index-70), m.index), depois:txt.slice(m.index+m[0].length, m.index+m[0].length+25), txt:m[0]}) }
  return r }
var RE_VAL=/(v[aá]lid[oa]s?\s*(at[eé]|por|a partir)|validade|v[aá]lido|expira|caduca|termo\b|data limite|valid\s*(until|till|to)|expir|fino al|scadenza|vig[eê]ncia|vigente at[eé]|v[aá]lida at[eé]|pr[oó]ximo exame|pr[oó]xima (consulta|avalia))/i;
var RE_EMI=/(emit|emiss|data de impress|assinad|assinatura|data do documento|data:|elaborad|em\s*$|lisboa|porto|braga|guimar|,\s*$|data de entrada|in data)/i;
function ultimo(re, s){ var g=new RegExp(re.source, 'gi'), m, k=-1; while((m=g.exec(s))){ k=m.index; if(!m[0].length) g.lastIndex++ } return k }
/* análise local (texto e nome do ficheiro): tipo, fornecedor, validade e emissão */
function analiseLocal(pgs, nomeFich, tipo, f){
  var txt=pgs.join(' \n '), baixo=low(txt+' '+nomeFich.replace(/[_]+/g,' ')), res={motivos:[]};
  /* tipo */
  var pont={}; tipos().forEach(function(t){ (t.kw||[]).forEach(function(k){ var r=rx(k), m=r&&baixo.match(r); if(m) pont[t.id]=(pont[t.id]||0)+m.length }) });
  var melhor=Object.keys(pont).sort(function(a,b){ return pont[b]-pont[a] || PRIOR.indexOf(a)-PRIOR.indexOf(b) })[0]||'';
  res.tipoSugerido=melhor; res.tipoConfere=!!(tipo && pont[tipo.id]); res.pontos=pont;
  /* fornecedor: o nome (sem Lda/SA) ou o NIF no texto */
  var fn=normNome(f&&f.nome), nif=String(f&&f.nif||'').replace(/\D/g,'');
  res.fornConfere=!txt.trim()? 'sem_info' : ((fn && fn.length>=4 && normNome(txt).indexOf(fn)>=0) || (nif.length>=9 && txt.replace(/\D/g,' ').indexOf(nif)>=0))? 'sim' : 'sem_info';
  /* datas: validade (rótulo de validade ou fim de um período "de X a Y") e emissão */
  var cands=[], emis=[];
  pgs.concat([nomeFich.replace(/[_]/g,' ')]).forEach(function(p, ip){ var ds=datas(p);
    ds.forEach(function(x, j){ var ini=j>0? Math.max(ds[j-1].fim, x.i-45) : Math.max(0, x.i-45), ctx=p.slice(ini, x.i), pag=ip<pgs.length? ip+1 : 0, exc=(x.antes.slice(-60)+x.txt+x.depois).trim();
      var periodo=j>0 && /^\s*(a|at[eé]|-|–|to|al)\s*$/i.test(p.slice(ds[j-1].fim, x.i));
      /* o rótulo mais perto da data manda (ex.: «Válida por 3 meses. Data de emissão 02/12/2026» é emissão) */
      var pv=ultimo(RE_VAL, ctx), pe=ultimo(RE_EMI, ctx);
      if(periodo || (pv>=0 && pv>pe)) cands.push({d:x.d, pagina:pag, excerto:exc, fonte:periodo? 'periodo' : 'rotulo'});
      else if(pe>=0) emis.push({d:x.d, pagina:pag, excerto:exc});
      else emis.push({d:x.d, pagina:pag, excerto:exc, fraca:true}) }) });
  var dist={}; cands.forEach(function(c){ dist[c.d]=dist[c.d]||c });
  var ks=Object.keys(dist).sort();
  if(ks.length===1){ var c=dist[ks[0]]; res.validade=c.d; res.pagina=c.pagina; res.excerto=c.excerto; res.inequivoco=true }
  else if(ks.length>1){ var u=dist[ks[ks.length-1]]; res.validade=u.d; res.pagina=u.pagina; res.excerto=u.excerto; res.inequivoco=false; res.motivos.push('Datas de validade contraditórias: '+ks.map(fdate).join(', ')) }
  var ef=emis.filter(function(e){ return !e.fraca })[0] || emis[0]; if(ef) res.emissao=ef.d;
  /* «válida por quatro meses» + data de emissão: validade = emissão + duração (está escrita no documento) */
  var NUM={um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10,doze:12,trinta:30,noventa:90}, lt=low(txt);
  var md=lt.match(/v[a]lid[oa]s?\s+(?:por|durante)\s+(?:um\s+per[i]odo\s+de\s+)?(\d{1,3}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|doze|trinta|noventa)\s+(mes(?:es)?|dias?|anos?)/);
  if(!res.validade && md && res.emissao){ var q=+md[1]||NUM[md[1]]||0, u=md[2];
    if(q){ res.validade=/^mes/.test(u)? somaMeses(res.emissao, q) : /^ano/.test(u)? somaMeses(res.emissao, 12*q) : new Date(Date.parse(res.emissao+"T12:00:00")+q*864e5).toISOString().slice(0,10);
      res.inequivoco=true; var k=lt.indexOf(md[0]); res.excerto=txt.slice(Math.max(0,k-20), k+md[0].length+20).trim(); res.pagina=1; res.duracao=md[0] } }
  /* sem prazo: «válido por tempo indeterminado» */
  if(!res.validade && /tempo indeterminado|validade indeterminada|sem prazo de validade|n[a]o caduca/.test(lt)){ res.semValidade=true; res.inequivoco=true; var k2=lt.search(/tempo indeterminado|validade indeterminada|sem prazo de validade|n[a]o caduca/); res.excerto=txt.slice(Math.max(0,k2-40), k2+40).trim() }
  res.legivel=txt.replace(/\s/g,'').length>=60*Math.max(1, pgs.length) || txt.replace(/\s/g,'').length>400;
  res.conf=(res.inequivoco?0.5:0)+(res.tipoConfere?0.35:0)+(res.legivel?0.1:0)+(res.fornConfere==='sim'?0.05:0);
  return res }
/* leitura pelo Claude (Apps Script versão 6, ação docext): PDF inteiro, também digitalizações */
async function analiseClaude(b64, nomeFich, tipo, f){
  var r=await A.mail.pedir({acao:'docext', ficheiro:nomeFich, tipo:tipo? {id:tipo.id, n:tipo.n} : null, fornecedor:f? {nome:f.nome, nif:f.nif||''} : null,
    tipos:tipos().map(function(t){ return {id:t.id, n:t.n} }), pdf:b64}, 'doc');
  return r }
/* decide o estado: validado automaticamente só quando cumpre os critérios do tipo; senão vai para revisão com os motivos */
function decidir(a, t, c){
  var m=(a.motivos||[]).slice(), val=null, fonte='';
  if(!a.legivel) m.push('Ficheiro ilegível ou digitalizado sem leitura automática');
  if(!a.tipoConfere) m.push('Não confirmei que é «'+(t? t.n : '?')+'»'+(a.tipoSugerido && t && a.tipoSugerido!==t.id && tipoDe(a.tipoSugerido)? ' (parece «'+tipoDe(a.tipoSugerido).n+'»)' : ''));
  if(a.fornConfere==='nao') m.push('O documento parece ser de outra empresa'+(a.fornecedorDoc? ' ('+a.fornecedorDoc+')' : ''));
  if(c.exigeForn && a.fornConfere!=='sim') m.push('Não encontrei o nome ou o NIF do fornecedor no documento');
  if(t && t.modo==='sem'){ fonte='sem' }
  else if(t && t.modo==='meses'){ val=a.validade || somaMeses(a.emissao||hoje(), t.meses||12); fonte=a.validade? 'documento' : 'calculada'; if(!a.emissao && !a.validade) m.push('Sem data de emissão: renovação contada a partir de hoje') }
  else if(a.semValidade && !a.validade){ fonte='sem' }
  else { if(a.validade && a.inequivoco){ val=a.validade; fonte='documento' }
    else { if(a.validade) val=a.validade; else if(a.emissao && t && t.meses){ val=somaMeses(a.emissao, t.meses); fonte='calculada' } if(!a.validade) m.push('Não encontrei a data de validade'+(val? ' (sugestão: '+fdate(val)+', '+(t.meses)+' meses depois da emissão)' : '')); else if(!a.inequivoco && !m.some(function(x){ return /contradit/.test(x) })) m.push('Data de validade pouco clara') ; fonte=fonte||'documento' } }
  /* bom senso: validade antes da emissão, ou muito mais longa do que o normal para o tipo (ex.: certidão de 4 meses com validade a 2 anos) */
  if(val && a.emissao && fonte==='documento'){ var mm=(Date.parse(val)-Date.parse(a.emissao))/(30.44*864e5), lim=t && t.meses? (t.meses<=6? t.meses*2 : Math.max(36, t.meses*3)) : 60;
    if(mm<0) m.push('Validade anterior à emissão'); else if(mm>lim) m.push('Validade invulgarmente longa para este tipo ('+Math.round(mm)+' meses depois da emissão)') }
  if((a.conf||0)<c.minConf && !m.length) m.push('Confiança da leitura abaixo do mínimo ('+Math.round((a.conf||0)*100)+'%)');
  return {estado:m.length? 'revisao' : 'validado', motivos:m, validade:val, validadeFonte:fonte} }
/* carregar um PDF para um fornecedor e tipo: lê, decide e grava (documento + PDF em partes). o: {substitui, origem, caminho, progresso(txt)} */
async function carregar(fid, tid, file, o){ o=o||{}; var f=forn(fid), t=tipoDe(tid), c=cfg(), dizer=o.progresso||function(){};
  if(!/\.pdf$/i.test(file.name) && file.type!=='application/pdf') throw new Error('Só PDF.');
  if(file.size>25e6) throw new Error('PDF com mais de 25 MB.');
  var bytes=await file.arrayBuffer(), hash=await hashDe(bytes);
  var dup=A.list(CD).filter(function(d){ return d.hash===hash && d.forn===fid && d.estado!=='rejeitado' })[0];
  if(dup) return {dup:dup};
  dizer('A ler o texto…'); var pgs=[]; try{ pgs=await paginas(bytes) }catch(e){ pgs=[] }
  var a=analiseLocal(pgs, file.name, t, f); if(!t && a.tipoSugerido){ tid=a.tipoSugerido; t=tipoDe(tid); a.tipoConfere=false; a.motivos.push('Tipo deduzido pelo conteúdo: confirmar') } a.leitura=pgs.join('').trim()? 'texto' : 'nenhuma'; var b64=b64De(bytes);
  var precisa=c.claude==='todos' || (c.claude==='duvidosos' && (!a.legivel || !a.inequivoco || !a.tipoConfere));
  if(precisa && c.claude!=='nunca' && A.mail && A.mail.ok() && b64.length<26e6){
    dizer('A ler com o Claude…');
    try{ var r=await analiseClaude(b64, file.name, t, f);
      a=Object.assign(a, {leitura:'claude', legivel:r.legivel!==false, tipoConfere:!!r.tipoConfere, tipoSugerido:r.tipoId||a.tipoSugerido, fornConfere:r.fornecedorConfere||'sem_info', fornecedorDoc:r.fornecedorNoDocumento||'',
        validade:r.validade||'', inequivoco:!!r.validade && !r.datasContraditorias && r.validadeOrigem!=='calculada', emissao:r.emissao||a.emissao||'', pagina:r.pagina||0, excerto:r.excerto||'', conf:+r.confianca||0, trabalhador:r.trabalhador||'',
        motivos:(r.duvidas||[]).slice(0,4).concat(r.datasContraditorias? ['Datas contraditórias no documento'] : []), outras:r.outrasDatas||[]});
      if(r.validadeOrigem==='calculada' && r.validade) a.motivos.push('Validade calculada pelo Claude (não está escrita): confirmar') }
    catch(e){ a.motivos.push('Leitura pelo Claude indisponível ('+(e&&e.message||e)+')') } }
  else if(precisa && c.claude!=='nunca') a.motivos.push('Leitura pelo Claude por configurar (Apps Script versão 6)');
  var dec=decidir(a, t, c);
  var doc={forn:fid, fornNome:f? f.nome : '', tipo:tid, tipoNome:t? t.n : '', ficheiro:file.name, tam:file.size, hash:hash, paginas:pgs.length, estado:dec.estado,
    validade:dec.validade||'', validadeFonte:dec.validadeFonte, emissao:a.emissao||'', pagina:a.pagina||0, excerto:String(a.excerto||'').slice(0,300), leitura:a.leitura, conf:Math.round((a.conf||0)*100)/100,
    tipoSugerido:a.tipoSugerido||'', fornConfere:a.fornConfere||'', trabalhador:a.trabalhador||'', fornecedorDoc:a.fornecedorDoc||'', motivos:dec.motivos, auto:dec.estado==='validado', origem:o.origem||'manual', caminho:o.caminho||'',
    substitui:o.substitui||'', porNome:eu(), partes:0};
  dizer('A guardar…');
  var id=await A.add(CD, doc); var n=await gravarPdf(id, b64);
  var fin=Object.assign({}, A.clean(A.get(CD,id)||doc), {partes:n}); await A.put(CD, id, fin);
  if(doc.estado==='validado'){ await substituir(id); enviarEpi(id, fin) }
  return {id:id, doc:doc} }
/* declaração de entrega de EPI (t4) validada: segue logo por email, com o PDF, para quem gere os EPI (config epiPara; João, 16/12/2026).
   Não segue para o arquivo importado do SharePoint (nem para documentos tirados de um PDF importado). Fica marcado em epiEnviado.
   full = o documento tal como acabou de ser gravado (a cópia local pode ainda não estar atualizada). */
async function enviarEpi(id, full){ var d=full;
  try{ if(!d || d.tipo!=='t4' || d.estado!=='validado' || d.epiEnviado) return;
    var raiz=d.pdfDe? A.get(CD, d.pdfDe) : null; if(d.origem==='importacao' || (raiz && raiz.origem==='importacao')) return;
    var para=(cfg().epiPara||[]).filter(Boolean); if(!para.length || !(A.mail && A.mail.ok())) return;
    var b=await lerPdf(d.pdfDe||id); if(!b) return;
    var f=forn(d.forn)||{nome:d.fornNome||''}, v=valDe(d);
    var assunto='[FLOW] Declaração de entrega de EPI · '+f.nome+(d.trabalhador? ' · '+d.trabalhador : '');
    var msg='Foi validada uma declaração de entrega de EPI.\n\nFornecedor: '+f.nome+(d.trabalhador? '\nTrabalhador: '+d.trabalhador : '')+(d.emissao? '\nEmissão: '+fdate(d.emissao) : '')+(v? '\nValidade: '+fdate(v) : '')+
      '\n\nFicha do fornecedor: '+SITE+'#segforn-'+d.forn;
    var anexos=b.length<26e6? [{name:String(d.ficheiro||'EPI.pdf').replace(/[^\w.\- ]+/g,'_'), mime:'application/pdf', b64:b}] : [];
    await A.mail.send(para, '', assunto, msg+(anexos.length? '\n\nO PDF segue em anexo.' : '\n\nO PDF é demasiado grande para anexar: abra a ficha do fornecedor.'), anexos);
    await A.put(CD, id, Object.assign({}, A.clean(d), {epiEnviado:{para:para.join(', '), em:A.nowIso()}}));
    A.toast('Declaração de EPI enviada a '+para.join(', ')+'.') }
  catch(e){ console.error('FLOW: EPI', e); A.toast('Não foi possível enviar a declaração de EPI: '+(e&&e.message||e)) } }
/* uma versão validada que substitui outra: a anterior passa a "substituído" */
async function substituir(id){ var d=A.get(CD, id); if(!d || !d.substitui) return; var v=A.get(CD, d.substitui);
  if(v && v.estado!=='substituido') await A.put(CD, v.id, Object.assign({}, A.clean(v), {estado:'substituido', substituidoPor:id, substituidoEm:A.nowIso()})) }

/* ---------- vista: lista de fornecedores ---------- */
var E={q:'', f:''};
function listaHtml(){
  var c=cfg(), L=forns().map(function(f){ return {f:f, e:estadoForn(f)} });
  var q=A.norm(E.q); if(q) L=L.filter(function(x){ return A.norm(x.f.nome+' '+(x.f.nif||'')).indexOf(q)>=0 });
  if(E.f==='ok') L=L.filter(function(x){ return x.e.okGlobal }); else if(E.f==='nok') L=L.filter(function(x){ return !x.e.okGlobal }); else if(E.f==='exp') L=L.filter(function(x){ return x.e.expira || x.e.expirado });
  var nRev=A.list(CD).filter(function(d){ return d.estado==='revisao' }).length, todos=forns().map(estadoForn);
  return A.head({c:C, mod:MOD, title:'Documentação externa', p:'Documentos das empresas externas que trabalham na fábrica: o que falta, o que expira e o PDF em vigor de cada um.',
      acts:(gestor()? '<button class="btn ghost" id="seCfg">Configuração</button><button class="btn ghost" id="seImp">Importar pasta</button>' : '')+(supervisor()? '<button class="btn primary" id="seNovo">+ Novo fornecedor</button>' : '')})+
    A.kpis([{v:forns().length, l:'Fornecedores'}, {v:todos.filter(function(e){ return e.okGlobal }).length, l:'OK — Validada', cls:'ok'},
      {v:todos.filter(function(e){ return e.expira }).length, l:'Com documentos a expirar', cls:'warn'}, {v:nRev, l:'Documentos por rever', cls:nRev?'warn':''}])+
    (gestor() && !(cfg().dest||[]).filter(Boolean).length? '<div class="banner">Resumo mensal por email sem destinatários: defina-os em «Configuração».</div>' : '')+
    '<div class="filters"><input type="search" id="seQ" placeholder="Procurar fornecedor ou NIF" value="'+esc(E.q)+'">'+
      '<select id="seF">'+[['','Todos'],['nok','Com pendentes'],['exp','A expirar ou expirados'],['ok','OK — Validada']].map(function(x){ return '<option value="'+x[0]+'"'+(E.f===x[0]?' selected':'')+'>'+x[1]+'</option>' }).join('')+'</select>'+
      (nRev && gestor()? '<button class="btn sm" id="seRev">Rever documentos ('+nRev+')</button>' : '')+'</div>'+
    A.table(L.map(function(x){ return Object.assign({id:x.f.id}, x) }), [
      {l:'Fornecedor', v:function(x){ return '<b>'+esc(x.f.nome)+'</b>'+(x.f.nif? '<div class="small muted mono">NIF '+esc(x.f.nif)+'</div>' : '') }},
      {l:'Documentação', v:function(x){ return pillForn(x.e) }},
      {l:'Válidos', n:1, v:function(x){ return '<span class="mono">'+(x.e.ok+x.e.expira)+'/'+x.e.n+'</span>' }},
      {l:'Próxima validade', v:function(x){ var d=dias(x.e.prox); return x.e.prox? '<span class="mono'+(d<0?' bad':d<=maxAviso()?' warn':'')+'">'+fdate(x.e.prox)+'</span><div class="small muted">'+(d<0? 'expirou há '+(-d)+' dias' : 'daqui a '+d+' dias')+'</div>' : '<span class="muted">–</span>' }}],
      {click:1, empty:'Sem fornecedores. Use «+ Novo fornecedor» ou «Importar pasta».'}) }
function listaBind(r){
  if($('seQ')) $('seQ').oninput=function(){ E.q=this.value; clearTimeout(listaBind._t); listaBind._t=setTimeout(function(){ A.render(); var q=$('seQ'); if(q){ q.focus(); q.setSelectionRange(q.value.length,q.value.length) } },250) };
  if($('seF')) $('seF').onchange=function(){ E.f=this.value; A.render() };
  if($('seNovo')) $('seNovo').onclick=function(){ fornForm() };
  if($('seCfg')) $('seCfg').onclick=cfgForm;
  if($('seImp')) $('seImp').onclick=importar;
  if($('seRev')) $('seRev').onclick=function(){ RV.f=''; location.hash='#segrev-todos' };
  A.bindRows(r, function(id){ location.hash='#segforn-'+id });
  alertasAuto() }

/* ---------- ficha do fornecedor ---------- */
function fichaHtml(id){ var f=forn(id); if(!f) return A.head({c:C, mod:MOD, title:'Fornecedor não encontrado'})+'<p><a href="#seg-externos">Voltar à lista</a></p>';
  var e=estadoForn(f), pode=supervisor();
  return A.head({c:C, mod:MOD+' · Documentação externa', title:f.nome, p:[f.nif? 'NIF '+esc(f.nif) : '', f.contacto? esc(f.contacto) : '', f.email? esc(f.email) : ''].filter(Boolean).join(' · ')||'',
      acts:'<a class="btn ghost" href="#seg-externos">← Lista</a>'+(pode? '<button class="btn" id="sfEd">Editar</button>' : '')})+
    '<div class="panel se-res">'+pillForn(e)+' <span class="small muted">'+(e.ok+e.expira)+' de '+e.n+' documentos exigidos válidos</span></div>'+
    '<div class="tw"><table class="t se-docs"><thead><tr><th>Documento</th><th>Estado</th><th>Validade</th><th>PDF em vigor</th><th></th></tr></thead><tbody>'+
    tipos().map(function(t){ var ap=aplica(f, t), st=estadoTipo(f, t), es=EST[st.k], hist=docsDe(f.id, t.id);
      return '<tr class="'+(ap?'':'se-na')+'"><td><b>'+esc(t.n)+'</b><div class="small muted">'+esc(OB_NOME[t.ob]||'')+(ap? '' : ' · não exigido a este fornecedor')+' · '+esc(t.modo==='sem'? 'sem validade' : t.modo==='meses'? 'renova a cada '+t.meses+' meses' : 'validade no documento')+'</div></td>'+
        '<td>'+(hist.length||ap? '<span class="pill '+es[0]+'">'+es[1]+'</span>' : '<span class="muted small">–</span>')+(st.rev.length && st.vig.length? '<div class="small muted">renovação em revisão</div>' : '')+'</td>'+
        '<td>'+(st.vig.length? st.vig.map(function(d){ var v=valDe(d), dd=dias(v); return '<div class="mono small'+(v&&dd<0?' bad':v&&dd<=maxAviso()?' warn':'')+'">'+(v? fdate(v) : 'não caduca')+(d.validadeFonte==='calculada'?' <span class="muted">(calculada)</span>':'')+'</div>' }).join('') : '<span class="muted">–</span>')+'</td>'+
        '<td>'+(st.vig.length? st.vig.map(function(d){ return '<button class="btn sm ghost" data-pdf="'+esc(pdfId(d))+'" title="'+esc(d.ficheiro)+'">'+esc(curto(d.ficheiro))+'</button>'+(d.trabalhador?' <span class="small muted">'+esc(d.trabalhador)+'</span>':'') }).join('<br>') : st.rev.length? '<span class="small muted">em revisão</span>' : '<span class="muted">–</span>')+'</td>'+
        '<td class="se-acts">'+(pode? '<label class="btn sm'+(st.vig.length? ' ghost' : ' primary')+'">'+(st.vig.length? 'Nova versão' : 'Carregar PDF')+'<input type="file" accept="application/pdf,.pdf" multiple hidden data-up="'+t.id+'"></label>' : '')+
          (st.rev.length && gestor()? '<button class="btn sm" data-rev="'+esc(st.rev[0].id)+'">Rever</button>' : '')+
          (hist.length? '<button class="btn sm ghost" data-hist="'+t.id+'">Histórico ('+hist.length+')</button>' : '')+'</td></tr>' }).join('')+
    '</tbody></table></div><p class="small muted" id="seProg"></p>' }
function curto(s){ s=String(s||''); return s.length>34? s.slice(0,22)+'…'+s.slice(-9) : s }
function fichaBind(r){ var id=A.routeArg(), f=forn(id); if(!f) return;
  if($('sfEd')) $('sfEd').onclick=function(){ fornForm(f) };
  r.querySelectorAll('[data-pdf]').forEach(function(b){ b.onclick=function(){ abrirPdf(b.dataset.pdf) } });
  r.querySelectorAll('[data-rev]').forEach(function(b){ b.onclick=function(){ rever(b.dataset.rev) } });
  r.querySelectorAll('[data-hist]').forEach(function(b){ b.onclick=function(){ historico(f, b.dataset.hist) } });
  r.querySelectorAll('[data-up]').forEach(function(inp){ inp.onchange=async function(){ var fs=[].slice.call(inp.files||[]), tid=inp.dataset.up, vig=emVigor(f.id, tid), prog=$('seProg'), res=[];
    for(var i=0;i<fs.length;i++){ var fl=fs[i], sub=vig.length===1 && fs.length===1? vig[0].id : '';
      try{ var x=await carregar(f.id, tid, fl, {substitui:sub, progresso:function(t){ if(prog) prog.textContent=fl.name+': '+t }}); res.push(x.dup? fl.name+': já carregado ('+fdate((x.dup.criadoEm||'').slice(0,10))+')' : fl.name+': '+(x.doc.estado==='validado'? 'validado ('+(x.doc.validade? 'validade '+fdate(x.doc.validade) : 'sem validade')+')' : 'em revisão — '+x.doc.motivos.join('; '))) }
      catch(e){ res.push(fl.name+': '+(e&&e.message||'erro')) } }
    if(prog) prog.textContent=''; A.toast(res.join(' · ')); A.render() } }) }
function fornForm(f){ var novo=!f; f=f||{};
  A.openForm({title:novo? 'Novo fornecedor' : 'Editar fornecedor', values:{nome:f.nome, nif:f.nif, contacto:f.contacto, email:f.email, a6:f.aplicaManual&&(f.aplica||{}).t6, a9:f.aplicaManual&&(f.aplica||{}).t9, alt:(f.aplica||{}).altura, notas:f.notas},
    intro:novo? 'Depois de guardar, a ficha mostra os documentos exigidos, cada um com o seu carregamento de PDF. Pode guardar já e carregar mais tarde.' : '',
    fields:[{k:'nome', l:'Nome da empresa', req:1, full:1}, {k:'nif', l:'NIF'}, {k:'contacto', l:'Contacto (pessoa e telefone)'}, {k:'email', l:'Email do fornecedor', full:1},
      {k:'a6', l:'Precisa de alvará de construção (obras)', t:'check', full:1}, {k:'a9', l:'Precisa de declaração de responsabilidade sobre a obra', t:'check', full:1},
      {k:'alt', l:'Faz trabalhos em altura', t:'check', full:1}, {k:'notas', l:'Notas', t:'textarea', rows:2}],
    validate:function(v){ var n=normNome(v.nome), o=forns().filter(function(x){ return x.id!==f.id && normNome(x.nome)===n })[0]; if(o) return 'Já existe o fornecedor «'+o.nome+'».'; if(v.nif && String(v.nif).replace(/\D/g,'').length!==9) return 'O NIF tem 9 algarismos.' },
    submit:async function(v){ var o=Object.assign({}, A.clean(f), {nome:v.nome.trim(), nif:String(v.nif||'').replace(/\D/g,''), contacto:v.contacto||'', email:v.email||'', notas:v.notas||'', aplica:{t6:!!v.a6, t9:!!v.a9, altura:!!v.alt}, aplicaManual:true});
      if(novo){ var id=await A.add(CF, o); setTimeout(function(){ location.hash='#segforn-'+id },60) } else await A.put(CF, f.id, o) }, done:'Fornecedor guardado.'}) }
function historico(f, tid){ var t=tipoDe(tid), L=docsDe(f.id, tid).sort(function(a,b){ return (b.criadoEm||'')<(a.criadoEm||'')? -1 : 1 });
  A.showModal('<h2>'+esc(t? t.n : tid)+'</h2><p class="muted" style="margin:-6px 0 0">'+esc(f.nome)+' · todas as versões, da mais recente para a mais antiga.</p>'+
    A.table(L, [{l:'Carregado', v:function(d){ return '<span class="mono small">'+fdate((d.criadoEm||'').slice(0,10))+'</span><div class="small muted">'+esc(d.porNome||'')+(d.origem==='importacao'?' · importação':'')+'</div>' }},
      {l:'Ficheiro', v:function(d){ return '<button class="btn sm ghost" data-hpdf="'+esc(pdfId(d))+'">'+esc(curto(d.ficheiro))+'</button>' }},
      {l:'Estado', v:function(d){ var m={revisao:['warn','Em revisão'], validado:['ok','Em vigor'], rejeitado:['bad','Rejeitado'], substituido:['mute','Substituído']}[d.estado]||['mute',d.estado]; return '<span class="pill '+m[0]+'">'+m[1]+'</span>'+(d.auto&&d.estado!=='revisao'?'<div class="small muted">validado automaticamente</div>':'')+(d.revisto? '<div class="small muted">'+esc(d.revisto.porNome||'')+' · '+fdate((d.revisto.em||'').slice(0,10))+'</div>' : '') }},
      {l:'Validade', v:function(d){ return '<span class="mono small">'+(d.validadeFonte==='sem'? 'não caduca' : dataTxt(d.validade))+'</span>' }}], {empty:'Sem versões.'})+
    '<div class="foot"><button class="btn primary" id="shX">Fechar</button></div>', function(b){ $('shX').onclick=A.closeModal; b.querySelectorAll('[data-hpdf]').forEach(function(x){ x.onclick=function(){ abrirPdf(x.dataset.hpdf) } });
      b.querySelectorAll('[data-hrev]').forEach(function(x){ x.onclick=function(){ rever(x.dataset.hrev) } }) }) }

/* ---------- revisão: o PDF aberto ao lado do formulário (pedido do João, 15/12/2026) ----------
   Fila = documentos «em revisão» (por fornecedor e ficheiro). Fornecedor: escolher da lista ou escrever um novo (cria-se ao validar).
   Validar grava quem e quando (revisto{porNome, em, antes}) e passa ao seguinte; Rejeitar serve para o que não é documento de fornecedor. */
function rever(id){ location.hash='#segrev-'+id }
var RV={f:'', url:null, urlId:''};
function filaRev(){ return A.list(CD).filter(function(d){ return d.estado==='revisao' && (!RV.f || d.forn===RV.f) })
  .sort(function(a,b){ return String(a.fornNome||'').localeCompare(String(b.fornNome||'')) || String(a.ficheiro).localeCompare(String(b.ficheiro)) }) }
function revHtml(){ var id=A.routeArg(), L=filaRev(), d=A.get(CD, id);
  if(!d || d.estado!=='revisao') d=L[0]||null;
  var top=A.head({c:C, mod:MOD+' · Documentação externa', title:'Rever documentos', p:L.length+' por rever'+(RV.f? ' neste fornecedor' : '')+'. Veja o PDF e complete o que o FLOW não conseguiu ler.',
    acts:'<a class="btn ghost" href="#seg-externos">← Lista</a>'})+
    '<div class="filters"><select id="srF"><option value="">Todos os fornecedores</option>'+forns().filter(function(f){ return A.list(CD).some(function(x){ return x.forn===f.id && x.estado==='revisao' }) }).map(function(f){ return '<option value="'+esc(f.id)+'"'+(RV.f===f.id?' selected':'')+'>'+esc(f.nome)+'</option>' }).join('')+'</select></div>';
  if(!d) return top+'<div class="panel">Nada por rever.</div>';
  var i=L.map(function(x){ return x.id }).indexOf(d.id), f=forn(d.forn)||{}, t=tipoDe(d.tipo), v=d.validadeFonte==='sem';
  return top+'<div class="sr-lay"><div class="sr-pdf"><iframe id="srIf" title="PDF do documento"></iframe><div class="small muted" id="srSt">A abrir o PDF…</div></div>'+
    '<div class="sr-form panel"><div class="small muted">'+(i+1)+' de '+L.length+' · '+esc(d.caminho||d.ficheiro)+'</div>'+
    (d.motivos&&d.motivos.length? '<div class="se-mot">'+d.motivos.map(function(m){ return '⚠ '+esc(m) }).join('<br>')+'</div>' : '')+
    (d.excerto? '<div class="se-exc"><span class="small muted">Página '+(d.pagina||'?')+'</span><br>«'+esc(d.excerto)+'»</div>' : '')+
    '<div class="form"><label class="fld full">Fornecedor *<input id="srFo" list="srDl" value="'+esc(/^A identificar/.test(f.nome||'')? (d.fornecedorDoc||'') : (f.nome||''))+'" placeholder="Escolher ou escrever um novo" autocomplete="off">'+
      '<datalist id="srDl">'+forns().filter(function(x){ return !/^A identificar/.test(x.nome) }).map(function(x){ return '<option value="'+esc(x.nome)+'">' }).join('')+'</datalist>'+
      '<small>'+(d.fornecedorDoc? 'No documento: '+esc(d.fornecedorDoc) : 'Se não existir, é criado ao validar.')+'</small></label>'+
    '<label class="fld full">Tipo de documento *<select id="srT"><option value="">— escolher —</option>'+tipos().map(function(x){ return '<option value="'+x.id+'"'+(d.tipo===x.id?' selected':'')+'>'+esc(x.id.slice(1)+' · '+x.n)+'</option>' }).join('')+'</select></label>'+
    '<label class="fld">Data de emissão<input type="date" id="srE" value="'+esc(d.emissao||'')+'"></label>'+
    '<label class="fld">Data de validade<input type="date" id="srV" value="'+esc(v? '' : d.validade||'')+'"'+(v?' disabled':'')+'><small id="srVh"></small></label>'+
    '<label class="fld check full"><input type="checkbox" id="srS"'+(v?' checked':'')+'>Este documento não caduca</label>'+
    '<label class="fld">Trabalhador (se é de uma pessoa)<input id="srW" value="'+esc(d.trabalhador||'')+'"></label>'+
    '<label class="fld">Página<input id="srP" inputmode="numeric" value="'+esc(d.pagina||'')+'"><small>Mostra essa página no PDF.</small></label>'+
    '<label class="fld full">Nota<input id="srN"></label></div>'+
    (function(){ var ja=A.list(CD).filter(function(x){ return x.id!==d.id && pdfId(x)===pdfId(d) && x.estado!=='rejeitado' });
      return '<div class="sr-mais"><div class="small"><b>Outros documentos neste PDF</b> <span class="muted">(ex.: ficha de aptidão, entrega de EPI e formação do mesmo trabalhador)</span></div>'+
        (ja.length? '<div class="small muted">Já registados deste PDF: '+ja.map(function(x){ return esc(x.tipoNome||x.tipo)+(x.trabalhador? ' ('+esc(x.trabalhador)+')' : '')+(x.pagina? ' · p. '+x.pagina : '') }).join(' · ')+'</div>' : '')+
        '<div id="srX"></div><button class="btn sm" type="button" id="srAdd">+ Outro documento neste PDF</button></div>' })()+
    '<div class="foot"><span class="err" id="srErr"></span><button class="btn danger" id="srRej" title="Não é um documento de fornecedor (ex.: modelo interno) ou está errado">Rejeitar</button>'+
      '<button class="btn" id="srSk">Saltar</button><button class="btn primary" id="srOk">Validar e seguinte</button></div></div></div>' }
function revBind(r){ var id=A.routeArg(), L=filaRev(), d=A.get(CD, id); if(!d || d.estado!=='revisao') d=L[0]; if($('srF')) $('srF').onchange=function(){ RV.f=this.value; var n=filaRev()[0]; location.hash='#segrev-'+(n? n.id : 'fim') };
  if(!d) return;
  var prox=function(){ var M=filaRev().filter(function(x){ return x.id!==d.id }), j=L.map(function(x){ return x.id }).indexOf(d.id), n=null;
    for(var k=j+1;k<L.length;k++){ if(M.some(function(x){ return x.id===L[k].id })){ n=L[k]; break } } n=n||M[0]; location.hash='#segrev-'+(n? n.id : 'fim'); if(!n) A.render() };
  /* PDF ao lado */
  if(RV.urlId===pdfId(d) && RV.url){ $('srIf').src=RV.url; $('srSt').textContent='' }
  else lerPdf(pdfId(d)).then(function(b){ if(!$('srIf')) return; if(RV.url) URL.revokeObjectURL(RV.url); RV.url=b? blobUrl(b) : null; RV.urlId=pdfId(d); if(+d.pagina>1) irPag(d.pagina);
    if(RV.url){ $('srIf').src=RV.url; $('srSt').innerHTML='<a href="'+RV.url+'" target="_blank" rel="noopener">Abrir noutro separador</a>' } else $('srSt').textContent='PDF não encontrado.' })
    .catch(function(e){ if($('srSt')) $('srSt').textContent='Não foi possível abrir o PDF ('+(e&&e.message||e)+').' });
  var dica=function(){ var tt=tipoDe($('srT').value), h=$('srVh'); if(!h) return; h.textContent=tt? (tt.modo==='meses'? 'Renovação a cada '+tt.meses+' meses: vazio = conta a partir da emissão.' : tt.modo==='sem'? 'Este tipo não caduca.' : tt.meses? 'Se o documento não diz, costuma valer '+tt.meses+' meses.' : '') : '' };
  $('srT').onchange=dica; dica();
  /* página: o visor do browser abre o PDF nessa página (#page=N) */
  var irPag=function(n){ n=parseInt(n,10); var f=$('srIf'); if(!f || !RV.url || !(n>0)) return; f.src='about:blank'; setTimeout(function(){ f.src=RV.url+'#page='+n }, 30) };
  $('srP').onchange=function(){ irPag(this.value) };
  /* outros documentos no mesmo PDF: cada um passa a ser um registo validado, com o mesmo fornecedor e o mesmo ficheiro */
  if(RV.xId!==d.id){ RV.xId=d.id; RV.extra=[] }
  var opT=function(v){ return '<option value="">— escolher —</option>'+tipos().map(function(x){ return '<option value="'+x.id+'"'+(v===x.id?' selected':'')+'>'+esc(x.id.slice(1)+' · '+x.n)+'</option>' }).join('') };
  var desenhaX=function(){ $('srX').innerHTML=RV.extra.map(function(x, i){
      return '<div class="sr-x" data-xi="'+i+'"><div class="sr-xh"><b>Documento '+(i+2)+'</b><button type="button" class="btn sm ghost" data-xdel="'+i+'">Tirar</button></div>'+
        '<div class="form"><label class="fld full">Tipo de documento *<select data-xf="tipo">'+opT(x.tipo)+'</select></label>'+
        '<label class="fld">Data de emissão<input type="date" data-xf="emissao" value="'+esc(x.emissao||'')+'"></label>'+
        '<label class="fld">Data de validade<input type="date" data-xf="validade" value="'+esc(x.validade||'')+'"'+(x.sem?' disabled':'')+'></label>'+
        '<label class="fld check full"><input type="checkbox" data-xf="sem"'+(x.sem?' checked':'')+'>Este documento não caduca</label>'+
        '<label class="fld">Trabalhador<input data-xf="trabalhador" value="'+esc(x.trabalhador||'')+'"></label>'+
        '<label class="fld">Página<input data-xf="pagina" inputmode="numeric" value="'+esc(x.pagina||'')+'"></label></div></div>' }).join('');
    $('srX').querySelectorAll('[data-xi]').forEach(function(box){ var x=RV.extra[+box.dataset.xi];
      box.querySelectorAll('[data-xf]').forEach(function(el){ var k=el.dataset.xf;
        el.addEventListener(el.type==='checkbox'||el.tagName==='SELECT'? 'change' : 'input', function(){ x[k]=el.type==='checkbox'? el.checked : el.value;
          if(k==='sem'){ var v=box.querySelector('[data-xf="validade"]'); v.disabled=el.checked } });
        if(k==='pagina') el.addEventListener('change', function(){ irPag(el.value) }) });
      box.querySelector('[data-xdel]').onclick=function(){ RV.extra.splice(+box.dataset.xi, 1); desenhaX() } }) };
  $('srAdd').onclick=function(){ RV.extra.push({tipo:'', emissao:'', validade:'', sem:false, trabalhador:$('srW').value.trim(), pagina:''}); desenhaX();
    var u=$('srX').lastElementChild; if(u){ u.scrollIntoView({block:'nearest'}); u.querySelector('select').focus() } };
  desenhaX();
  var falhaVal=function(tt, sem, em, va){ if(!tt) return 'escolha o tipo de documento.'; if(!sem && !va && !(tt.modo==='meses' && em)) return 'indique a validade (ou marque que não caduca).';
    if(va && em && va<em) return 'a validade é anterior à emissão.'; return '' };
  $('srS').onchange=function(){ $('srV').disabled=this.checked };
  $('srSk').onclick=prox;
  $('srRej').onclick=async function(){ if(this.dataset.ok!=='1'){ this.dataset.ok='1'; this.textContent='Confirmar rejeição'; return }
    await A.put(CD, d.id, Object.assign({}, A.clean(d), {estado:'rejeitado', revisto:{por:S.uid||'', porNome:eu(), em:A.nowIso(), nota:$('srN').value||'Rejeitado'}})); prox() };
  var go=async function(){ var err=$('srErr'), nome=$('srFo').value.trim(), tid=$('srT').value, tt=tipoDe(tid), sem=$('srS').checked, em=$('srE').value, va=$('srV').value;
    if(!nome){ err.textContent='Indique o fornecedor.'; return } var fv=falhaVal(tt, sem, em, va); if(fv){ err.textContent='Documento 1: '+fv; return }
    for(var xi=0; xi<RV.extra.length; xi++){ var X=RV.extra[xi], fx=falhaVal(tipoDe(X.tipo), X.sem, X.emissao, X.validade); if(fx){ err.textContent='Documento '+(xi+2)+': '+fx; return } }
    $('srOk').disabled=true;
    try{ var fo=forns().filter(function(x){ return normNome(x.nome)===normNome(nome) })[0], fid;
      if(fo) fid=fo.id; else { fid=await A.add(CF, {nome:nome, nif:'', aplica:{t6:false, t9:false, altura:false}, origem:'revisao'}) }
      var val=sem? '' : (va || somaMeses(em, tt.meses||12));
      var novoD=Object.assign({}, A.clean(d), {forn:fid, fornNome:nome, tipo:tid, tipoNome:tt.n, emissao:em||'', validade:val, validadeFonte:sem? 'sem' : va? 'manual' : 'calculada', trabalhador:$('srW').value.trim(), pagina:+$('srP').value||d.pagina||0,
        estado:'validado', auto:false, revisto:{por:S.uid||'', porNome:eu(), em:A.nowIso(), nota:$('srN').value||'', antes:{forn:d.forn, tipo:d.tipo, validade:d.validade||'', emissao:d.emissao||''}}});
      await A.put(CD, d.id, novoD); enviarEpi(d.id, novoD);
      await substituir(d.id);
      for(var xj=0; xj<RV.extra.length; xj++){ var Y=RV.extra[xj], ty=tipoDe(Y.tipo), vy=Y.sem? '' : (Y.validade || somaMeses(Y.emissao, ty.meses||12));
        var ny={forn:fid, fornNome:nome, tipo:Y.tipo, tipoNome:ty.n, ficheiro:d.ficheiro, tam:d.tam||0, hash:'', paginas:d.paginas||0, estado:'validado',
          validade:vy, validadeFonte:Y.sem? 'sem' : Y.validade? 'manual' : 'calculada', emissao:Y.emissao||'', pagina:+Y.pagina||0, excerto:'', leitura:'manual', conf:0,
          tipoSugerido:'', fornConfere:'', trabalhador:String(Y.trabalhador||'').trim(), fornecedorDoc:d.fornecedorDoc||'', motivos:[], auto:false, origem:'revisao', caminho:d.caminho||'',
          substitui:'', porNome:eu(), partes:d.partes||0, pdfDe:pdfId(d), revisto:{por:S.uid||'', porNome:eu(), em:A.nowIso(), nota:'Outro documento no mesmo PDF'}}; enviarEpi(await A.add(CD, ny), ny) }
      var nd=1+RV.extra.length; RV.extra=[]; A.toast(nd>1? 'Validados '+nd+' documentos deste PDF · '+nome : 'Validado: '+tt.n+' · '+nome); prox() }
    catch(e){ err.textContent=e&&e.message||'Não foi possível guardar.'; $('srOk').disabled=false } };
  $('srOk').onclick=go;
  r.querySelectorAll('.sr-form input').forEach(function(x){ x.addEventListener('keydown', function(e){ if(e.key==='Enter' && x.id!=='srFo'){ e.preventDefault(); go() } }) }) }

/* ---------- configuração (tipos, alertas, leitura) ---------- */
function cfgForm(){ var c=cfg();
  A.showModal('<h2>Documentação externa · configuração</h2>'+
    '<div class="form"><label class="fld full">Recebem o resumo mensal (um email por linha; domínios autorizados no Apps Script)<textarea id="scDest" rows="3" placeholder="pessoa@graphicsleader.pt">'+esc((c.dest||[]).filter(Boolean).join('\n'))+'</textarea></label>'+
    '<label class="fld full">Declarações de entrega de EPI: enviar o PDF a (um email por linha)<textarea id="scEpi" rows="2">'+esc((c.epiPara||[]).filter(Boolean).join('\n'))+'</textarea><small>Segue sozinho quando a declaração fica validada (não para o arquivo importado do SharePoint).</small></label>'+
    '<label class="fld">Incluir o que expira nos próximos (dias)<input id="scJan" inputmode="numeric" value="'+c.janela+'"><small>Também é o prazo a partir do qual a lista mostra «a expirar».</small></label>'+
    '<label class="fld">Enviar a partir do dia do mês<input id="scDia" inputmode="numeric" value="'+c.diaMes+'"><small>Um email por mês.</small></label>'+
    '<label class="fld">Leitura pelo Claude<select id="scCl">'+[['duvidosos','Só digitalizados e casos duvidosos'],['todos','Todos os PDF'],['nunca','Nunca (só texto; o resto vai para revisão)']].map(function(x){ return '<option value="'+x[0]+'"'+(c.claude===x[0]?' selected':'')+'>'+x[1]+'</option>' }).join('')+'</select><small>O PDF é enviado ao Claude pelo Apps Script (versão 6). Tem dados pessoais (ex.: fichas de aptidão).</small></label>'+
    '<label class="fld">Confiança mínima para validar sozinho (%)<input id="scMin" inputmode="numeric" value="'+Math.round(c.minConf*100)+'"></label>'+
    '<label class="fld check full"><input type="checkbox" id="scForn"'+(c.exigeForn?' checked':'')+'>Só validar sozinho se o nome ou o NIF do fornecedor estiver no documento</label></div>'+
    '<h3>Tipos de documento</h3><div class="tw"><table class="t"><thead><tr><th>Documento</th><th>Exigência</th><th>Validade</th><th class="n">Meses</th><th>Palavras-chave</th></tr></thead><tbody>'+
    c.tipos.map(function(t, i){ return '<tr><td><input id="scN'+i+'" value="'+esc(t.n)+'" style="min-width:260px"></td>'+
      '<td><select id="scO'+i+'">'+Object.keys(OB_NOME).map(function(k){ return '<option value="'+k+'"'+(t.ob===k?' selected':'')+'>'+OB_NOME[k]+'</option>' }).join('')+'</select></td>'+
      '<td><select id="scM'+i+'">'+Object.keys(MODO_NOME).map(function(k){ return '<option value="'+k+'"'+(t.modo===k?' selected':'')+'>'+MODO_NOME[k]+'</option>' }).join('')+'</select></td>'+
      '<td class="n"><input id="scMe'+i+'" inputmode="numeric" value="'+esc(t.meses||'')+'" style="width:56px"></td><td><input id="scK'+i+'" value="'+esc((t.kw||[]).join(' | '))+'" style="min-width:200px"></td></tr>' }).join('')+
    '</tbody></table></div><p class="small muted">«Meses»: na renovação periódica, de quanto em quanto tempo; com validade no documento, a sugestão quando ele não a diz (ex.: certidões: 3 ou 4 meses).</p>'+
    '<div class="foot"><span class="err" id="scE"></span><button class="btn ghost" id="scAl">Enviar o resumo agora</button><button class="btn" id="scX">Cancelar</button><button class="btn primary" id="scOk">Guardar</button></div>', function(){
    $('scX').onclick=A.closeModal;
    $('scAl').onclick=async function(){ this.disabled=true; try{ var r=await enviarResumo(true); A.toast(r) }catch(e){ A.toast('Alertas: '+(e&&e.message||e)) } this.disabled=false };
    $('scOk').onclick=async function(){
      var dest=$('scDest').value.split(/[\s,;]+/).map(function(x){ return x.trim() }).filter(Boolean), mau=dest.filter(function(x){ return !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x) });
      var epi=$('scEpi').value.split(/[\s,;]+/).map(function(x){ return x.trim() }).filter(Boolean); mau=mau.concat(epi.filter(function(x){ return !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x) }));
      if(mau.length){ $('scE').textContent='Endereço inválido: '+mau.join(', '); return }
      var jan=Math.max(1, Math.min(365, +$('scJan').value||60)), dm=Math.max(1, Math.min(28, +$('scDia').value||1));
      var tp=c.tipos.map(function(t, i){ return Object.assign({}, t, {n:$('scN'+i).value.trim()||t.n, ob:$('scO'+i).value, modo:$('scM'+i).value, meses:+$('scMe'+i).value||0, kw:$('scK'+i).value.split('|').map(function(x){ return x.trim() }).filter(Boolean)}) });
      var antes=A.cfg('segext')||{};
      try{ await A.put('config','segext', Object.assign({}, A.clean(antes), {dest:dest, epiPara:epi, janela:jan, diaMes:dm, claude:$('scCl').value, minConf:Math.max(0,Math.min(100,+$('scMin').value||80))/100, exigeForn:$('scForn').checked, tipos:tp}));
        A.closeModal(); A.toast('Configuração guardada.') }catch(e){ $('scE').textContent=e&&e.message||'Não foi possível guardar.' } } }) }

/* ---------- resumo mensal por email (João, 16/12/2026: uma vez por mês, para quem gere a documentação; substitui os alertas por antecedência) ----------
   Um só email por mês com os documentos em vigor já expirados ou a expirar nos próximos N dias (config janela, 60 por omissão),
   por fornecedor e data. O mês fica marcado em seg_alert/mes_<aaaa-mm>, para não repetir. Envia a tarefa do Windows
   "FLOW - alertas documentos externos" (scripts/seg_alertas.ps1: corre todos os dias, só envia a partir do dia do mês configurado)
   e, se o PC estiver desligado, o FLOW ao abrir a lista (quem tem a permissão de Segurança). */
function mesAtual(){ return hoje().slice(0,7) }
function nomeMes(m){ return new Date(m+'-15T12:00:00').toLocaleDateString('pt-PT', {month:'long', year:'numeric'}) }
function resumoLista(){ var c=cfg(), out=[];
  A.list(CD).forEach(function(d){ if(d.estado!=='validado') return; var v=valDe(d); if(!v) return; var dd=dias(v); if(dd>c.janela) return;
    out.push({d:d, v:v, dias:dd, fn:(forn(d.forn)||{}).nome||d.fornNome||'?'}) });
  return out.sort(function(a,b){ return a.fn.localeCompare(b.fn,'pt') || a.v.localeCompare(b.v) }) }
function txtDias(x){ return x.dias<0? 'expirou há '+(-x.dias)+' dias' : x.dias===0? 'expira hoje' : 'faltam '+x.dias+' dias' }
async function enviarResumo(manual){
  if(!gestor()) return 'Só quem tem a permissão de Segurança envia o resumo.';
  var c=cfg(), dest=(c.dest||[]).filter(Boolean), mk='mes_'+mesAtual();
  if(!manual && A.get(CL, mk)) return 'O resumo deste mês já foi enviado.';
  if(!dest.length) return 'Sem destinatários do resumo (Configuração).';
  if(!(A.mail && A.mail.ok())) return 'O envio de emails não está configurado (Configuração › Email).';
  var L=resumoLista(), nExp=L.filter(function(x){ return x.dias<0 }).length, link=SITE+'#seg-externos', td='padding:4px 10px;border-bottom:1px solid #ddd';
  var assunto='[FLOW] Documentação externa · resumo de '+nomeMes(mesAtual())+(L.length? ' ('+nExp+' expirado'+(nExp===1?'':'s')+', '+(L.length-nExp)+' a expirar)' : ' (nada a expirar)');
  var msg='Documentação externa · resumo de '+nomeMes(mesAtual())+'\n'+'Documentos já expirados ou a expirar nos próximos '+c.janela+' dias.\n\n'+
    (L.length? L.map(function(x){ return '• '+x.fn+' — '+(x.d.tipoNome||x.d.tipo)+(x.d.trabalhador?' ('+x.d.trabalhador+')':'')+': validade '+fdate(x.v)+' — '+txtDias(x) }).join('\n') : 'Nenhum documento expirado ou a expirar.')+
    '\n\nAbrir no FLOW: '+link;
  var html='<p><b>Documentação externa · resumo de '+esc(nomeMes(mesAtual()))+'</b><br>Documentos já expirados ou a expirar nos próximos '+c.janela+' dias.</p>'+
    (L.length? '<table style="border-collapse:collapse;font:14px Arial"><tr><th style="'+td+';text-align:left">Fornecedor</th><th style="'+td+';text-align:left">Documento</th><th style="'+td+';text-align:left">Validade</th><th style="'+td+';text-align:left">Situação</th></tr>'+
      L.map(function(x){ return '<tr><td style="'+td+'"><a href="'+SITE+'#segforn-'+esc(x.d.forn)+'">'+esc(x.fn)+'</a></td><td style="'+td+'">'+esc(x.d.tipoNome||x.d.tipo)+(x.d.trabalhador?' <i>('+esc(x.d.trabalhador)+')</i>':'')+'</td><td style="'+td+'"><b>'+fdate(x.v)+'</b></td><td style="'+td+';color:'+(x.dias<0?'#c62828':'#b26a00')+'">'+txtDias(x)+'</td></tr>' }).join('')+'</table>'
      : '<p>Nenhum documento expirado ou a expirar.</p>')+'<p><a href="'+link+'">Abrir a documentação externa no FLOW</a></p>';
  await A.mail.send(dest, '', assunto, msg, [], {html:html});
  await A.put(CL, mk, {tipo:'mensal', mes:mesAtual(), n:L.length, expirados:nExp, para:dest.join(', '), em:A.nowIso(), por:manual? 'manual' : 'flow'});
  return 'Resumo enviado a '+dest.join(', ')+' ('+L.length+' documento'+(L.length===1?'':'s')+').' }
function alertasAuto(){ if(!gestor() || !S.live) return; var c=cfg();
  if(+hoje().slice(8,10)<c.diaMes || A.get(CL, 'mes_'+mesAtual())) return;
  var k='flow_segResumo_'+hoje(); try{ if(localStorage.getItem(k)) return; localStorage.setItem(k,'1') }catch(e){ return }
  setTimeout(function(){ enviarResumo(false).then(function(r){ if(/enviado/.test(r)) A.toast('Documentação externa: '+r) }).catch(function(){}) }, 1500) }

/* ---------- importar a pasta atual (SharePoint sincronizado) ----------
   Escolhe-se a pasta "Trabalhos Entidades Externas" no browser (Edge/Chrome). O FLOW propõe o fornecedor (pela pasta) e o tipo (pelo nome),
   mostra a pré-visualização e só depois lê e grava cada PDF com o mesmo processo do carregamento manual. Repetir não duplica:
   o fornecedor é encontrado pelo nome e o documento pelo conteúdo (hash). */
var IGN=/^(\d{4}([ _.-]\d{2}){0,2}|colaboradores|docs.*|documentos.*|visita.*|amianto|graphics leader.*|\d{8}.*)$/i;
function fornDoCaminho(p){ var s=p.split('/').slice(1, -1); if(s.length && /^\d{4}$/.test(s[0])) s=s.slice(1); var x=s[0]||''; return IGN.test(x)? '' : x.replace(/\s+/g,' ').trim() }
function tipoDoNome(n, txt){ var b=low(String(n).replace(/[_]+/g,' ')+' '+(txt||'')), pont={}; tipos().forEach(function(t){ (t.kw||[]).forEach(function(k){ var r=rx(k); if(r && b.match(r)) pont[t.id]=(pont[t.id]||0)+1 }) });
  return Object.keys(pont).sort(function(a,b){ return pont[b]-pont[a] || PRIOR.indexOf(a)-PRIOR.indexOf(b) })[0]||'' }
function importar(){
  A.showModal('<h2>Importar a documentação atual</h2><p class="muted" style="margin:-6px 0 0">Escolha a pasta <b>Trabalhos Entidades Externas</b> (SharePoint sincronizado no PC). Nada é gravado antes de confirmar a pré-visualização.</p>'+
    '<label class="btn primary" style="align-self:start">Escolher pasta<input type="file" id="siDir" webkitdirectory directory multiple hidden></label><div id="siOut"></div>'+
    '<div class="foot"><button class="btn" id="siX">Fechar</button></div>', function(){ $('siX').onclick=A.closeModal; $('siDir').onchange=function(){ previsao([].slice.call(this.files||[])) } }) }
var IMP=null;
function previsao(files){
  var pdfs=files.filter(function(f){ return /\.pdf$/i.test(f.name) }), outros=files.length-pdfs.length, ano=+hoje().slice(0,4);
  var linhas=pdfs.map(function(f, i){ var p=f.webkitRelativePath||f.name, fn=fornDoCaminho(p), ex=fn? forns().filter(function(x){ return normNome(x.nome)===normNome(fn) })[0] : null, an=(p.match(/\/(20\d\d)\//)||[])[1];
    var raiz=p.split('/').length<=2;   /* ficheiros soltos na raiz da pasta: modelos internos (formulários, normas), não são de fornecedores */
    return {i:i, f:f, p:p, forn:fn, raiz:raiz, existe:ex? ex.id : '', tipo:tipoDoNome(f.name), sel:!raiz && (!an || +an>=ano-1)} });
  IMP={linhas:linhas};
  var grupos={}; linhas.forEach(function(l){ var k=l.raiz? '(raiz da pasta: modelos internos, não marcados)' : l.forn||'(sem fornecedor na pasta: identificar pelo conteúdo)'; (grupos[k]=grupos[k]||[]).push(l) });
  var ks=Object.keys(grupos).sort();
  $('siOut').innerHTML='<p class="small">'+pdfs.length+' PDF em '+ks.length+' grupos'+(outros? ' · '+outros+' ficheiros que não são PDF ficam de fora (zip, msg, docx, imagens)' : '')+'. Marcados por omissão: pastas sem ano e dos anos '+(ano-1)+' e '+ano+'.</p>'+
    '<div class="tw" style="max-height:52vh;overflow:auto"><table class="t"><thead><tr><th></th><th>Ficheiro</th><th>Fornecedor</th><th>Tipo proposto</th></tr></thead><tbody>'+
    ks.map(function(k){ var L=grupos[k], tem={}; L.forEach(function(l){ if(l.tipo) tem[l.tipo]=1 }); var falta=tipos().filter(function(t){ return t.ob==='sim' && !tem[t.id] });
      return '<tr class="si-g"><td colspan="4"><b>'+esc(k)+'</b> '+(L[0].existe? '<span class="pill ok">já existe</span>' : L[0].forn? '<span class="pill info">novo</span>' : '<span class="pill warn">a rever</span>')+' <span class="small muted">'+L.length+' PDF'+(falta.length? ' · em falta pelo nome: '+falta.map(function(t){ return t.id.slice(1) }).join(', ') : '')+'</span></td></tr>'+
        L.map(function(l){ return '<tr><td><input type="checkbox" data-si="'+l.i+'"'+(l.sel?' checked':'')+'></td><td class="small">'+esc(l.p.split('/').slice(1).join(' / '))+'</td>'+
          '<td><input class="si-f" data-sf="'+l.i+'" value="'+esc(l.forn)+'" placeholder="fornecedor" style="width:150px"></td>'+
          '<td><select data-st="'+l.i+'"><option value="">— a rever —</option>'+tipos().map(function(t){ return '<option value="'+t.id+'"'+(l.tipo===t.id?' selected':'')+'>'+t.id.slice(1)+' · '+esc(t.n.slice(0,40))+'</option>' }).join('')+'</select></td></tr>' }).join('') }).join('')+
    '</tbody></table></div><p class="small muted">Sem fornecedor ou sem tipo: o FLOW tenta pelo conteúdo e, se não conseguir, o documento fica em revisão. Ficheiros já importados (mesmo conteúdo) são saltados.</p>'+
    '<div class="acts"><button class="btn primary" id="siGo">Importar os marcados</button> <span class="small" id="siSt"></span></div>';
  $('siOut').querySelectorAll('[data-si]').forEach(function(c){ c.onchange=function(){ IMP.linhas[+c.dataset.si].sel=c.checked } });
  $('siOut').querySelectorAll('[data-sf]').forEach(function(c){ c.onchange=function(){ IMP.linhas[+c.dataset.sf].forn=c.value.trim() } });
  $('siOut').querySelectorAll('[data-st]').forEach(function(c){ c.onchange=function(){ IMP.linhas[+c.dataset.st].tipo=c.value } });
  $('siGo').onclick=correrImport }
async function correrImport(){ var L=IMP.linhas.filter(function(l){ return l.sel }), st=$('siSt'), b=$('siGo'), r={ok:0, rev:0, dup:0, err:0, forn:0}; b.disabled=true;
  for(var i=0;i<L.length;i++){ var l=L[i]; st.textContent=(i+1)+'/'+L.length+' · '+l.f.name;
    try{ var nome=l.forn;
      if(!nome){ /* sem pasta de fornecedor: pelo conteúdo (Claude), senão fica num fornecedor "A identificar" */
        nome='A identificar (importação)' }
      var f=forns().filter(function(x){ return normNome(x.nome)===normNome(nome) })[0];
      if(!f){ var id=await A.add(CF, {nome:nome, nif:'', aplica:{t6:false, t9:false, altura:false}, origem:'importacao'}); await new Promise(function(res){ setTimeout(res,300) }); f=forn(id)||{id:id, nome:nome}; r.forn++ }
      var tid=l.tipo||tipoDoNome(l.f.name)||'';
      var x=await carregar(f.id, tid, l.f, {origem:'importacao', caminho:l.p, progresso:function(t){ st.textContent=(i+1)+'/'+L.length+' · '+l.f.name+' · '+t }});
      if(x.dup) r.dup++; else if(x.doc.estado==='validado') r.ok++; else r.rev++ }
    catch(e){ r.err++ } }
  st.textContent='Feito: '+r.ok+' validados, '+r.rev+' em revisão, '+r.dup+' já existiam, '+r.err+' com erro, '+r.forn+' fornecedores novos.'; b.disabled=false }

/* =====================================================================
   AUTORIZAÇÕES ESPECIAIS DE TRABALHO (Mod. Impresso Autorização Especial de Trabalho, revisão 1)
   Uma permissão = um trabalho. Externos (fornecedor da lista) ou internos. R requerido · C comprovado · F finalizado e retirado.
   Fluxo do papel: o responsável pela autorização inspeciona, comprova os requisitos (todo o R tem de estar C) e assina; o executante
   é informado e assina; no fim, o responsável pela finalização confirma (F) e assina.
   ===================================================================== */
var TIPOS_TR=['Espaços confinados','Risco de fogo','Riscos elétricos','Trabalhos em altura','Abertura de valas','Intervenção em marcha'];
var SEC=[
  {k:'gerais', n:'Gerais', it:['Paralisação de atividade','Limitação de acessos','Acessos de entrada/saída desobstruídos','Encravamento elétrico','Encravamento mecânico','Encravamento hidráulico','Despressurização','Arrefecimento']},
  {k:'epi', n:'EPI', it:['Proteção anti-queda','Proteção cabeça','Proteção auditiva','Proteção olhos / cara','Proteção respiratória','Proteção mãos / braço','Proteção tronco','Roupa alta visibilidade']},
  {k:'conf', n:'Espaços confinados', tipo:'Espaços confinados', it:['Aberturas de bocas inferior e superior','Lavagem desde o exterior','Ventilação','Tubagens vazias, purgadas e/ou fechadas','Medição inicial e periódica de gases','Arnês e corda de resgate','Vigilante exterior','Iluminação adicional']},
  {k:'fogo', n:'Risco de fogo', tipo:'Risco de fogo', it:['Medição de gás inicial e periódica','Inertização','Recipiente para recolha de material quente','Biombos móveis','Limpeza prévia da zona','Extintores no local','Mangueiras contra incêndio','Ventilação']},
  {k:'ele', n:'Risco elétrico', tipo:'Riscos elétricos', it:['Abertura com corte visível e encravado','Sinalização da zona de trabalhos','Verificação de ausência de tensão','Dotação risco alta tensão']},
  {k:'alt', n:'Trabalhos em altura', tipo:'Trabalhos em altura', it:['Arnês, mosquetão e corda verificada','Linha de vida verificada','Lugar de amarração verificado','Dispositivos de subida e descida','Estabilidade e colocação de escadas','Uso de plataforma elevatória','Uso de andaime verificado','Uso de plataforma móvel']},
  {k:'valas', n:'Abertura de valas', tipo:'Abertura de valas', it:['Entivação','Varandins de proteção contra quedas a envolver a vala','Interferência com canalizações']},
  {k:'prod', n:'Intervenções em produção', tipo:'Intervenção em marcha', it:['Pessoal autorizado e acompanhante']}
];
var AE={q:''};
function auts(){ return A.list(CA).slice().sort(function(a,b){ return (b.numero||'')<(a.numero||'')? -1 : 1 }) }
function proxNumero(){ var a=hoje().slice(0,4), n=0; A.list(CA).forEach(function(x){ var m=String(x.numero||'').match(/^AET-(\d{4})-(\d+)$/); if(m && m[1]===a) n=Math.max(n, +m[2]) }); return 'AET-'+a+'-'+('00'+(n+1)).slice(-3) }
function autListaHtml(){ var L=auts(), q=A.norm(AE.q); if(q) L=L.filter(function(x){ return A.norm([x.numero, x.empresa, x.local, x.trabalho].join(' ')).indexOf(q)>=0 });
  return A.head({c:C, mod:MOD, title:'Autorizações especiais de trabalho', p:'Uma permissão = um trabalho. Preenche-se no telemóvel; o PDF sai no modelo do papel e abre-se a partir da tabela.',
      acts:'<a class="btn primary" href="#segaut-nova">+ Nova autorização</a>'})+
    '<div class="filters"><input type="search" id="saQ" placeholder="Procurar n.º, empresa, local ou trabalho" value="'+esc(AE.q)+'"></div>'+
    A.table(L, [{l:'Autorização', v:function(x){ return '<b class="mono">'+esc(x.numero)+'</b><div>'+(x.estado==='finalizada'? '<span class="pill ok">Finalizada</span>' : '<span class="pill info">Autorizada</span>')+'</div>' }},
      {l:'Fornecedor', v:function(x){ return esc(x.empresa||'')+(x.interno?' <span class="small muted">(interno)</span>':'') }},
      {l:'Data do trabalho', v:function(x){ return '<span class="mono small">'+fdate(x.data)+(x.ate && x.ate!==x.data? ' a '+fdate(x.ate) : '')+'</span>'+(x.hIni? '<div class="small muted">'+esc(x.hIni)+'–'+esc(x.hFim||'')+'</div>' : '') }},
      {l:'Local de execução', v:function(x){ return esc(x.local||'') }},
      {l:'Descrição do trabalho', v:function(x){ return '<span class="small">'+esc(x.trabalho||'')+'</span><div class="small muted">'+esc((x.tipos||[]).join(' · '))+'</div>' }},
      {l:'PDF', v:function(x){ return '<button class="btn sm" data-apdf="'+esc(x.id)+'">Abrir PDF</button>' }}], {click:1, empty:'Sem autorizações. Use «+ Nova autorização».'}) }
function autListaBind(r){ if($('saQ')) $('saQ').oninput=function(){ AE.q=this.value; clearTimeout(autListaBind._t); autListaBind._t=setTimeout(function(){ A.render(); var q=$('saQ'); if(q){ q.focus(); q.setSelectionRange(q.value.length,q.value.length) } },250) };
  r.querySelectorAll('[data-apdf]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); autPdf(b.dataset.apdf) } });
  A.bindRows(r, function(id){ location.hash='#segaut-'+id }) }
/* ---------- formulário (página, para o telemóvel) ---------- */
var AF=null;
function rcf(sec, i, k){ var x=AF.med[sec.k+'_'+i]||{}; return x[k] }
function autFormHtml(x){
  var novo=!x, d=x||{}, fl=forns();
  if(!AF || AF.id!==(d.id||'nova')) AF={id:d.id||'nova', med:JSON.parse(JSON.stringify(d.med||{})), tipos:(d.tipos||[]).slice(), sig:Object.assign({}, d.sig||{})};
  var fim=!novo && d.estado!=='finalizada';
  var secs=SEC.filter(function(s){ return !s.tipo || AF.tipos.indexOf(s.tipo)>=0 });
  var cbx=function(s, i, k, dis){ return '<label class="sa-cb"><input type="checkbox" data-m="'+s.k+'_'+i+'_'+k+'"'+(rcf(s,i,k)?' checked':'')+(dis?' disabled':'')+'><span>'+k.toUpperCase()+'</span></label>' };
  return A.head({c:C, mod:MOD+' · Autorizações especiais de trabalho', title:novo? 'Nova autorização' : d.numero+(d.estado==='finalizada'?' · finalizada':''), acts:'<a class="btn ghost" href="#seg-aut">← Lista</a>'+(novo? '' : '<button class="btn" id="saPdf">Abrir PDF</button>')})+
    '<div class="sa-f">'+
    (novo? '<div class="form">'+
      '<label class="fld full">Empresa<select id="saE"><option value="">— escolher —</option><option value="__int"'+(d.interno?' selected':'')+'>Trabalho interno (Graphicsleader)</option>'+fl.map(function(f){ return '<option value="'+esc(f.id)+'"'+(d.forn===f.id?' selected':'')+'>'+esc(f.nome)+'</option>' }).join('')+'</select>'+
        '<small id="saEst"></small></label>'+
      '<label class="fld full">Trabalho a realizar *<textarea id="saT" rows="3" placeholder="Ex.: soldadura do suporte da conduta">'+esc(d.trabalho||'')+'</textarea></label>'+
      '<div class="fld full"><span>Tipo de trabalho *</span><div class="sa-tipos">'+TIPOS_TR.map(function(t){ return '<label class="sa-chip"><input type="checkbox" data-tt="'+esc(t)+'"'+(AF.tipos.indexOf(t)>=0?' checked':'')+'>'+esc(t)+'</label>' }).join('')+'</div></div>'+
      '<label class="fld">Data do trabalho *<input type="date" id="saD" value="'+esc(d.data||hoje())+'"></label>'+
      '<label class="fld">Válida até (dia)<input type="date" id="saAte" value="'+esc(d.ate||d.data||hoje())+'"></label>'+
      '<label class="fld">Da hora *<input type="time" id="saH1" value="'+esc(d.hIni||'08:00')+'"></label><label class="fld">À hora *<input type="time" id="saH2" value="'+esc(d.hFim||'17:00')+'"></label>'+
      '<label class="fld full">Instalação / local exato *<input id="saL" value="'+esc(d.local||'')+'" placeholder="Ex.: Monte Carvoeiro, cobertura do armazém 2, junto à conduta norte"></label></div>' :
      '<div class="panel small">'+esc(d.empresa)+' · '+fdate(d.data)+(d.ate&&d.ate!==d.data?' a '+fdate(d.ate):'')+' · '+esc(d.hIni)+'–'+esc(d.hFim)+'<br><b>'+esc(d.local)+'</b><br>'+esc(d.trabalho)+'<br><span class="muted">'+esc((d.tipos||[]).join(' · '))+'</span></div>')+
    '<p class="small muted">R requerido · C comprovado · F finalizado e retirado. Tudo o que é requerido tem de estar comprovado para autorizar'+(fim? '; para finalizar, tudo o que foi requerido tem de estar finalizado' : '')+'.</p>'+
    '<div class="sa-secs" id="saSecs">'+secs.map(function(s){ return '<div class="sa-sec"><h4>'+esc(s.n)+'</h4>'+s.it.map(function(it, i){ return '<div class="sa-it"><span>'+esc(it)+'</span>'+cbx(s,i,'r',!novo)+cbx(s,i,'c',!novo)+cbx(s,i,'f',novo || d.estado==='finalizada')+'</div>' }).join('')+'</div>' }).join('')+
      '<div class="sa-sec"><h4>Outros — discriminar</h4><textarea id="saOut" rows="2"'+(novo?'':' disabled')+'>'+esc(d.outros||'')+'</textarea></div></div>'+
    (novo? '<div class="form"><label class="fld full">Instruções complementares ou precauções especiais a seguir nos trabalhos prévios<textarea id="saI" rows="2">'+esc(d.instrucoes||'')+'</textarea></label>'+
      '<p class="small full">1 — Inspecionada pessoalmente a área de trabalho e/ou o equipamento destinado à sua reparação.<br>2 — Comprovado o cumprimento dos requisitos indicados, certifico que pode efetuar-se o trabalho com as devidas garantias de segurança.</p>'+
      '<label class="fld">Responsável pela autorização *<input id="saR" value="'+esc(d.respAut||eu())+'"></label>'+sigHtml('aut','Assinatura do responsável *')+
      '<p class="small full">Fui informado das medidas de proteção e das instruções operativas e de segurança a aplicar.</p>'+
      '<label class="fld">Nome do executante *<input id="saX" value="'+esc(d.executante||'')+'"></label>'+sigHtml('exe','Assinatura do executante *')+'</div>'+
      '<div class="foot"><span class="err" id="saErr"></span><a class="btn" href="#seg-aut">Cancelar</a><button class="btn primary" id="saOk">Submeter autorização</button></div>' :
     fim? '<div class="form"><label class="fld">Responsável pela finalização *<input id="saRF" value="'+esc(eu())+'"></label>'+sigHtml('fin','Assinatura *')+'</div>'+
      '<div class="foot"><span class="err" id="saErr"></span><button class="btn primary" id="saFim">Finalizar trabalho</button></div>' :
      '<p class="small muted">Finalizada por '+esc(d.respFim||'')+' · '+fdate((d.fimEm||'').slice(0,10))+'</p>')+
    '</div>' }
function sigHtml(k, l){ return '<div class="fld full sa-sig"><span>'+esc(l)+'</span><canvas id="sg_'+k+'" width="600" height="180"></canvas><button type="button" class="btn sm ghost" data-sgl="'+k+'">Limpar</button></div>' }
function sigPad(k){ var c=$('sg_'+k); if(!c) return; var g=c.getContext('2d'), on=false, last=null;
  g.lineWidth=2.4; g.lineCap='round'; g.strokeStyle='#111';
  if(AF.sig[k]){ var im=new Image(); im.onload=function(){ g.drawImage(im,0,0) }; im.src=AF.sig[k] }
  var pos=function(e){ var r=c.getBoundingClientRect(); return {x:(e.clientX-r.left)*c.width/r.width, y:(e.clientY-r.top)*c.height/r.height} };
  c.onpointerdown=function(e){ on=true; last=pos(e); c.setPointerCapture(e.pointerId); e.preventDefault() };
  c.onpointermove=function(e){ if(!on) return; var p=pos(e); g.beginPath(); g.moveTo(last.x,last.y); g.lineTo(p.x,p.y); g.stroke(); last=p; AF.sig[k]='x' };
  c.onpointerup=c.onpointercancel=function(){ if(on){ on=false; AF.sig[k]=c.toDataURL('image/png') } };
  var b=document.querySelector('[data-sgl="'+k+'"]'); if(b) b.onclick=function(){ g.clearRect(0,0,c.width,c.height); delete AF.sig[k] } }
function autFormBind(r){ var arg=A.routeArg(), d=arg==='nova'? null : A.get(CA, arg);
  ['aut','exe','fin'].forEach(sigPad);
  r.querySelectorAll('[data-m]').forEach(function(c){ c.onchange=function(){ var p=c.dataset.m.split('_'), k=p[0]+'_'+p[1]; AF.med[k]=AF.med[k]||{}; AF.med[k][p[2]]=c.checked;
    if(p[2]==='c' && c.checked && !AF.med[k].r){ AF.med[k].r=true; var x=r.querySelector('[data-m="'+k+'_r"]'); if(x) x.checked=true } } });
  r.querySelectorAll('[data-tt]').forEach(function(c){ c.onchange=function(){ var t=c.dataset.tt, i=AF.tipos.indexOf(t); if(c.checked && i<0) AF.tipos.push(t); if(!c.checked && i>=0) AF.tipos.splice(i,1); guardarRascunho(); A.render() } });
  var est=function(){ var e=$('saE'), s=$('saEst'); if(!e||!s) return; var f=forn(e.value); if(!f){ s.innerHTML=''; return } var x=estadoForn(f); s.innerHTML='Documentação: '+pillForn(x) };
  if($('saE')){ $('saE').onchange=est; est() }
  if($('saPdf')) $('saPdf').onclick=function(){ autPdf(d.id) };
  if($('saOk')) $('saOk').onclick=submeter;
  if($('saFim')) $('saFim').onclick=function(){ finalizar(d) };
  r.querySelectorAll('.sa-f input:not([type=checkbox]), .sa-f textarea, .sa-f select').forEach(function(x){ x.addEventListener('input', guardarRascunho) }) }
/* o que já foi escrito sobrevive a voltar a desenhar a página (ex.: ao marcar um tipo de trabalho) */
function guardarRascunho(){ if(!AF || AF.id!=='nova') return; var g=function(id){ var e=$(id); return e? e.value : undefined };
  AF.rasc={forn:g('saE'), trabalho:g('saT'), data:g('saD'), ate:g('saAte'), hIni:g('saH1'), hFim:g('saH2'), local:g('saL'), outros:g('saOut'), instrucoes:g('saI'), respAut:g('saR'), executante:g('saX')} }
function validarAut(o){ var e=[];
  if(!o.empresa) e.push('a empresa'); if(!o.trabalho) e.push('o trabalho a realizar'); if(!o.tipos.length) e.push('o tipo de trabalho'); if(!o.data) e.push('a data');
  if(!o.local) e.push('o local'); if(!o.hIni||!o.hFim) e.push('as horas'); if(!o.respAut) e.push('o responsável pela autorização'); if(!o.executante) e.push('o nome do executante');
  if(!o.sig.aut) e.push('a assinatura do responsável'); if(!o.sig.exe) e.push('a assinatura do executante');
  if(e.length) return 'Falta: '+e.join(', ')+'.';
  if(o.ate && o.ate<o.data) return 'A data «válida até» é anterior à data do trabalho.';
  if(o.ate===o.data && o.hFim<=o.hIni) return 'A hora de fim tem de ser depois da hora de início.';
  var nc=[]; SEC.forEach(function(s){ s.it.forEach(function(it, i){ var m=o.med[s.k+'_'+i]; if(m && m.r && !m.c) nc.push(it) }) });
  if(nc.length) return 'Requerido mas não comprovado: '+nc.join(', ')+'.';
  return '' }
async function submeter(){ var b=$('saOk'), fid=$('saE').value, f=forn(fid);
  var o={numero:proxNumero(), forn:fid==='__int'? '' : fid, interno:fid==='__int', empresa:fid==='__int'? 'Graphicsleader (interno)' : f? f.nome : '', trabalho:$('saT').value.trim(), tipos:AF.tipos.slice(),
    data:$('saD').value, ate:$('saAte').value||$('saD').value, hIni:$('saH1').value, hFim:$('saH2').value, local:$('saL').value.trim(), outros:$('saOut').value.trim(), instrucoes:$('saI').value.trim(),
    respAut:$('saR').value.trim(), executante:$('saX').value.trim(), sig:{aut:AF.sig.aut, exe:AF.sig.exe}, med:AF.med, estado:'autorizada', autEm:A.nowIso(), porNome:eu(),
    docsForn:f? (estadoForn(f).okGlobal? 'OK — Validada' : 'Com pendentes') : ''};
  /* só as medidas das secções do trabalho */
  var ks={}; SEC.forEach(function(s){ if(!s.tipo || o.tipos.indexOf(s.tipo)>=0) s.it.forEach(function(x,i){ ks[s.k+'_'+i]=1 }) }); Object.keys(o.med).forEach(function(k){ if(!ks[k]) delete o.med[k] });
  var err=validarAut(o); if(err){ $('saErr').textContent=err; return }
  b.disabled=true; try{ var id=await A.add(CA, o); AF=null; A.toast('Autorização '+o.numero+' registada.'); location.hash='#seg-aut'; setTimeout(function(){ autPdf(id) },400) }
  catch(e){ $('saErr').textContent=e&&e.message||'Não foi possível guardar.'; b.disabled=false } }
async function finalizar(d){ var nf=[]; SEC.forEach(function(s){ s.it.forEach(function(it, i){ var m=AF.med[s.k+'_'+i]; if(m && m.r && !m.f) nf.push(it) }) });
  var rf=$('saRF').value.trim(); if(!rf || !AF.sig.fin){ $('saErr').textContent='Falta o responsável pela finalização e a assinatura.'; return }
  if(nf.length){ $('saErr').textContent='Requerido e ainda não finalizado/retirado: '+nf.join(', ')+'.'; return }
  await A.put(CA, d.id, Object.assign({}, A.clean(d), {med:AF.med, estado:'finalizada', respFim:rf, sig:Object.assign({}, d.sig||{}, {fin:AF.sig.fin}), fimEm:A.nowIso()})); AF=null; A.toast('Trabalho finalizado.'); A.render() }
/* ---------- PDF no modelo do papel ---------- */
function autPaginas(x){ var cb=function(on){ return '<span class="cb'+(on?' on':'')+'"></span>' }, im=function(s){ return s && /^data:image/.test(s)? '<img src="'+s+'" style="height:14mm;max-width:100%">' : '&nbsp;' };
  var secs=SEC.filter(function(s){ return !s.tipo || (x.tipos||[]).indexOf(s.tipo)>=0 });
  var tab=function(s){ return '<table class="f"><tr><th style="width:70%">'+esc(s.n)+'</th><th>R</th><th>C</th><th>F</th></tr>'+s.it.map(function(it, i){ var m=(x.med||{})[s.k+'_'+i]||{}; return '<tr><td>'+esc(it)+'</td><td>'+cb(m.r)+'</td><td>'+cb(m.c)+'</td><td>'+cb(m.f)+'</td></tr>' }).join('')+'</table>' };
  var pares=[]; for(var i=0;i<secs.length;i+=2) pares.push('<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">'+tab(secs[i])+(secs[i+1]? tab(secs[i+1]) : '<div></div>')+'</div>');
  return ['<div class="pg">'+Seg.cab('Segurança · Mod. Impresso · Revisão 1', 'Autorização especial de trabalho', x.numero)+
    '<table class="f"><tr><td class="l">Trabalho a realizar</td><td>'+esc(x.trabalho)+'</td></tr><tr><td class="l">Tipo de trabalho</td><td>'+TIPOS_TR.map(function(t){ return '<span class="op">'+cb((x.tipos||[]).indexOf(t)>=0)+esc(t)+'</span>' }).join('')+'</td></tr>'+
    '<tr><td class="l">Data</td><td>'+fdate(x.data)+'</td></tr><tr><td class="l">Instalação / local</td><td>'+esc(x.local)+'</td></tr><tr><td class="l">Empresa</td><td>'+esc(x.empresa)+'</td></tr></table>'+
    pares.join('')+'<table class="f"><tr><th>Outros — discriminar</th></tr><tr><td>'+(esc(x.outros)||'&nbsp;')+'</td></tr></table>'+
    '<div class="sec">Instruções complementares ou precauções especiais a seguir nos trabalhos prévios</div><div class="box">'+(esc(x.instrucoes)||' ')+'</div>'+
    '<p class="intro">1 — Inspecionada pessoalmente a área de trabalho e/ou o equipamento destinado à sua reparação.<br>2 — Comprovado o cumprimento dos requisitos indicados, certifico que pode efetuar-se o trabalho com as devidas garantias de segurança:</p>'+
    '<table class="f sig"><tr><td class="l">Responsável pela autorização</td><td>'+esc(x.respAut)+'</td><td class="l">Assinatura</td><td>'+im((x.sig||{}).aut)+'</td></tr></table>'+
    '<p class="intro">Fui informado das medidas de proteção e das instruções operativas e de segurança a aplicar.</p>'+
    '<table class="f sig"><tr><td class="l">Empresa</td><td colspan="3">'+esc(x.empresa)+'</td></tr><tr><td class="l">Nome do executante</td><td>'+esc(x.executante)+'</td><td class="l">Assinatura</td><td>'+im((x.sig||{}).exe)+'</td></tr><tr><td class="l">Data</td><td colspan="3">'+fdate((x.autEm||x.criadoEm||'').slice(0,10))+'</td></tr></table>'+
    '<table class="f"><tr><td class="l">Permissão válida</td><td>de '+fdate(x.data)+' até '+fdate(x.ate||x.data)+' · da hora '+esc(x.hIni)+' à hora '+esc(x.hFim)+'</td></tr></table>'+
    '<div class="sec">Atenção</div><div class="box">A permissão deve ser visível no local onde se realiza o trabalho durante a realização da atividade.\nTodas as permissões após conclusão dos trabalhos devem ser entregues ao Supervisor da GRAPHICSLEADER.</div>'+
    '<table class="f sig"><tr><td class="l">Responsável pela finalização</td><td>'+esc(x.respFim||'')+'</td><td class="l">Assinatura</td><td>'+im((x.sig||{}).fin)+'</td></tr><tr><td class="l">Data</td><td colspan="3">'+(x.fimEm? fdate(x.fimEm.slice(0,10)) : '&nbsp;')+'</td></tr></table>'+
    '<p class="note">R: Requerido · C: Comprovado · F: Finalizado e retirado · Uma permissão = Um trabalho</p>'+Seg.rodape('Autorização especial de trabalho '+x.numero)+'</div>'] }
async function autPdf(id){ var x=A.get(CA, id); if(!x) return; var w=window.open('','_blank'); A.toast('A gerar o PDF…');
  try{ var p=await Seg.pdf(autPaginas(x), x.numero); var u=URL.createObjectURL(new Blob([p.bytes],{type:'application/pdf'})); if(w) w.location=u; else location.href=u }
  catch(e){ if(w) w.close(); A.toast('Não foi possível gerar o PDF: '+(e&&e.message||e)) } }

/* ---------- rotas ---------- */
A.register('seg-externos', {html:listaHtml, bind:listaBind});
A.registerPrefix('segforn-', {html:function(){ return fichaHtml(A.routeArg()) }, bind:fichaBind});
A.register('seg-aut', {html:autListaHtml, bind:autListaBind});
A.registerPrefix('segrev-', {html:revHtml, bind:revBind});
A.registerPrefix('segaut-', {html:function(){ var a=A.routeArg(); if(a==='nova'){ var r=AF&&AF.id==='nova'&&AF.rasc? Object.assign({}, AF.rasc, {tipos:AF.tipos, med:AF.med}) : null; var h=autFormHtml(null); if(r) setTimeout(function(){ repor(r) },0); return h }
  var d=A.get(CA, a); return d? autFormHtml(d) : A.head({c:C, mod:MOD, title:'Autorização não encontrada'})+'<p><a href="#seg-aut">Voltar</a></p>' }, bind:autFormBind});
function repor(r){ [['saE','forn'],['saT','trabalho'],['saD','data'],['saAte','ate'],['saH1','hIni'],['saH2','hFim'],['saL','local'],['saOut','outros'],['saI','instrucoes'],['saR','respAut'],['saX','executante']].forEach(function(p){ var e=$(p[0]); if(e && r[p[1]]!=null) e.value=r[p[1]] });
  if($('saE')) $('saE').dispatchEvent(new Event('change')) }
window.SegExt={cfg:cfg, estadoForn:estadoForn, enviarResumo:enviarResumo, resumoLista:resumoLista, validarAut:validarAut, autPaginas:autPaginas, analiseLocal:analiseLocal, decidir:decidir, datas:datas, TIPOS_DEF:TIPOS_DEF};
})();
