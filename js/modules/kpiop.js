/* Uptime por operador (Indicadores · Produção): o "Wss_aaaa Indicadores de Operadores.pdf" e o quadro das TVs, calculados no FLOW.
   Usa os mesmos factos do painel de produção (KPICore + kpi.js: window.KPI.carregarAno), já com as correções validadas.
   - Uptime (UpT) = tiragem ÷ horas trabalhadas; Velocidade (V) = tiragem ÷ horas em "Iniciar" (como no painel).
   - Por máquina: as últimas N semanas e o acumulado do ano, para cada operador que trabalhou nela no ano. Verde no objetivo ou acima, vermelho abaixo.
   - Pódio (TV): os 3 melhores rácios uptime ÷ objetivo da máquina, na semana, no mês e no ano (um lugar por operador, com horas mínimas).
   - Destaque: todos os operadores com o uptime acumulado acima do objetivo.
   PDF: uma página por máquina (para afixar na máquina) e, no fim, as páginas das TVs.
   Fotografias dos operadores: coleção op_fotos (lida só aqui, a pedido; nunca no código). Responsáveis por máquina: config/kpiop. */
(function(){
var A=App, S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, K=window.KPICore, C='var(--c-ind)';
var MESES=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
var O={ano:null, sem:null, n:3, hT:8, hS:4, hM:16, hA:40};
var A_CARREGAR=null, REC=5;
function KP(){ return window.KPI }
function pad(n){ return ('0'+n).slice(-2) }
function fdt(d){ return d? d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4) : '' }
/* operador: o n.º do SAP liga-o à ficha dos dados mestre (nome abreviado); sem ficha, o nome canónico */
function nomeOp(v, num){ return A.opNome? A.opNome(v, num) : v||'' }
function milhar(v){ return v==null||!isFinite(v)? '' : String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g,' ') }
function pct(v){ return v==null? '' : fmt(v*100,1)+'%' }
function cfgOp(){ return A.cfg('kpiop')||{} }
/* supervisores que registam no SAP mas não entram no PDF, no ecrã nem nas TVs (João, 16/12/2026). Editável em "Responsáveis e exclusões" (config/kpiop.excluir) */
var EXCL_DEF=["Helter Borges","Rui Carvalho","Vitor Moreira","David Malheiro","Nelson Rodrigues"];
function excluidos(){ var c=cfgOp(), L=Array.isArray(c.excluir)? c.excluir : EXCL_DEF, o={};
  L.forEach(function(n){ if(!n) return; o[A.norm(n)]=1; var k=A.canon? A.canon("operador", n) : n; if(k) o[A.norm(k)]=1 }); return o }
function respDe(m){ var c=cfgOp(); return (c.resp||{})[m] || c.respDef || '' }
function nomeMaq(id){ var m=K.maqInfo(id); return m.nome }
function descMaq(id){ var m=K.maqInfo(id); return m.nome+' · '+m.setor }

/* ---------- dados ---------- */
function factos(){ var c=KP()&&KP().carr(); return c && c.ok && c.a===O.ano ? c.F : null }
function carregar(){ var c=KP()&&KP().carr(); if((c && c.a===O.ano) || A_CARREGAR===O.ano) return;
  A_CARREGAR=O.ano; KP().carregarAno(O.ano).catch(function(){ A.toast('Não foi possível carregar os indicadores de '+O.ano+'.') }) }
function semanasDe(F){ var o={}; F.forEach(function(f){ if(f.anoSem===O.ano && f.ht>0) o[f.sem]=1 }); return Object.keys(o).map(Number).sort(function(a,b){ return a-b }) }
function soma(L){ var t={ht:0, q:0, ini:0}; L.forEach(function(f){ t.ht+=f.ht||0; t.q+=f.qOut||0; t.ini+=f.iniciar||0 });
  return {ht:t.ht, q:t.q, up:t.ht>0.01? t.q/t.ht : null, v:t.ini>0.01? t.q/t.ini : null} }
/* calcula tudo para o ano, a semana escolhida e as N semanas anteriores */
function calcular(F){
  var ano=O.ano, sem=O.sem, ob=KP().objMap(ano), todas=semanasDe(F);
  var ws=todas.filter(function(w){ return w<=sem }).slice(-O.n), ws5=todas.filter(function(w){ return w<=sem }).slice(-REC);
  var ate=function(f){ return f.anoSem<ano || (f.anoSem===ano && f.sem<=sem) };
  var fimSem=F.filter(function(f){ return f.anoSem===ano && f.sem===sem }).reduce(function(m,f){ return f.diaCal>m? f.diaCal : m },''), mes=+fimSem.slice(5,7)||1;
  var G={}, EX=excluidos(); F.forEach(function(f){ var op=nomeOp(f.op, f.opNum); if(!op || EX[A.norm(op)] || EX[A.norm(A.canon? A.canon("operador", f.op)||"" : f.op||"")] || !(f.ht>0 || f.qOut>0)) return; var k=f.maq+'|'+op; (G[k]=G[k]||{maq:f.maq, op:op, L:[]}).L.push(f) });
  var maqs={}, pares=[];
  Object.keys(G).forEach(function(k){ var g=G[k], ac=soma(g.L.filter(function(f){ return f.ano===ano && ate(f) })); if(!(ac.ht>0)) return;
    var obj=+ob[g.maq]||0, p={maq:g.maq, op:g.op, obj:obj, ac:ac, w:{},
      mes:soma(g.L.filter(function(f){ return f.ano===ano && f.mes===mes && ate(f) })), sem:soma(g.L.filter(function(f){ return f.anoSem===ano && f.sem===sem }))};
    ws.forEach(function(w){ p.w[w]=soma(g.L.filter(function(f){ return f.anoSem===ano && f.sem===w })) });
    /* no PDF só entra quem teve uptime numa das últimas 5 semanas (João, 09/12/2026): evita linhas em branco */
    p.rec=soma(g.L.filter(function(f){ return f.anoSem===ano && ws5.indexOf(f.sem)>=0 })).up!=null;
    pares.push(p); if(ac.ht>=O.hT) (maqs[g.maq]=maqs[g.maq]||[]).push(p) });
  var lista=K.MAQ.filter(function(m){ return maqs[m.id] }).map(function(m){ return {id:m.id, obj:+ob[m.id]||0, ops:maqs[m.id].sort(function(a,b){ return b.ac.ht-a.ac.ht })} });
  var rank=function(per, hMin){ var vis={}; return pares.filter(function(p){ return p.obj>0 && p[per].up!=null && p[per].ht>=hMin }).map(function(p){ return {p:p, r:p[per].up/p.obj, up:p[per].up} })
    .sort(function(a,b){ return b.r-a.r }).filter(function(x){ if(vis[x.p.op]) return false; vis[x.p.op]=1; return true }) };
  var dest=pares.filter(function(p){ return p.obj>0 && p.ac.up!=null && p.ac.ht>=O.hA && p.ac.up>=p.obj }).map(function(p){ return {p:p, r:p.ac.up/p.obj, up:p.ac.up} }).sort(function(a,b){ return b.r-a.r });
  var atualizado=F.reduce(function(m,f){ return f.ano===ano && ate(f) && f.diaCal>m? f.diaCal : m },'');
  return {ano:ano, sem:sem, ws:ws, mes:mes, maqs:lista, top:{sem:rank('sem',O.hS).slice(0,3), mes:rank('mes',O.hM).slice(0,3), ano:rank('ac',O.hA).slice(0,3)}, dest:dest, atualizado:atualizado||fimSem};
}

/* ---------- fotografias: ficam na ficha do operador (dados mestre, coleção op_fotos; ver mestre.js) ---------- */
function lerFotos(ops){ return A.lerFotosOp(ops) }
function fotoDe(op){ return A.fotoOp(op) }
/* fotografia redonda para o PDF da TV: recorte em círculo num canvas (PNG transparente fora do círculo) */
function redonda(f){ return new Promise(function(res){ if(!f) return res(null); var i=new Image(); i.onload=function(){ var n=400, c=document.createElement('canvas'), g=c.getContext('2d'), m=Math.min(i.width, i.height);
  c.width=c.height=n; g.beginPath(); g.arc(n/2, n/2, n/2, 0, 2*Math.PI); g.closePath(); g.clip(); g.drawImage(i, (i.width-m)/2, (i.height-m)/2, m, m, 0, 0, n, n); res(c.toDataURL('image/png')) }; i.onerror=function(){ res(null) }; i.src=f }) }
/* nome a mostrar: o nome abreviado da ficha do operador; sem ficha, o nome curto da fotografia ou o do SAP */
function nv(op){ var r=A.opRec(op); return r? r.nome : (A.curtoFotoOp(op)||op) }
function reduzir(file){ return A.reduzirFoto(file) }
function escolherFoto(op){ var i=document.createElement('input'); i.type='file'; i.accept='image/*'; i.onchange=async function(){ var f=i.files[0]; if(!f) return;
  try{ await A.gravarFotoOp(op, await reduzir(f)); A.toast('Fotografia de '+nv(op)+' guardada.'); A.render() }
  catch(e){ A.toast(e&&e.user? e.message : 'Não foi possível guardar a fotografia.') } }; i.click() }

/* ---------- importar a pasta "Fotos Operadores": o nome do ficheiro (ex.: "Jose Modesto.png") liga-se ao nome do SAP
   (todas as palavras do ficheiro no nome completo, pela ordem; a primeira igual; "M.Carmo" = Maria do Carmo). Revê-se antes de gravar. ---------- */
var STOP={da:1,de:1,'do':1,dos:1,das:1,e:1};
function tok(x){ return String(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\.(png|jpe?g|webp|gif|bmp|heic)$/,'').split(/[^a-z0-9]+/).filter(function(t){ return t && !STOP[t] }) }
function igual(a,b){ return a===b || (a.length===1 && b[0]===a) || (b.length===1 && a[0]===b) }
function casa(f, o){ var ft=tok(f), ot=tok(o), i=1; if(!ft.length || !ot.length || !igual(ft[0],ot[0])) return 0;
  for(var j=1;j<ft.length;j++){ var k=-1; for(var x=i;x<ot.length;x++) if(igual(ft[j],ot[x])){ k=x; break } if(k<0) return 0; i=k+1 }
  return 1+(igual(ft[ft.length-1],ot[ot.length-1])?1:0) }
function curtoDe(nome){ return nome.replace(/\.[a-z0-9]+$/i,'').replace(/[_]+/g,' ').replace(/\s+/g,' ').trim() }
function importarFotos(){ var F=factos()||[], set={}; F.forEach(function(f){ var o=nomeOp(f.op, f.opNum); if(o) set[o]=1 }); A.operadores().forEach(function(o){ if(o.nome) set[o.nome]=1 });
  var nomes=Object.keys(set).sort(function(a,b){ return a.localeCompare(b,'pt') });
  var i=document.createElement('input'); i.type='file'; i.multiple=true; i.accept='image/*';
  i.onchange=async function(){ var fs=[].slice.call(i.files||[]); if(!fs.length) return;
    var L=fs.map(function(f){ var m=nomes.map(function(o){ return [o, casa(f.name, o)] }).filter(function(x){ return x[1] }).sort(function(a,b){ return b[1]-a[1] }), top=m.filter(function(x){ return x[1]===(m[0]||[])[1] });
      return {f:f, curto:curtoDe(f.name), url:URL.createObjectURL(f), opcoes:m.map(function(x){ return x[0] }), esc:top.length===1? top[0][0] : ''} });
    var ok=L.filter(function(x){ return x.esc }).length;
    A.showModal('<h2>Fotografias dos operadores</h2><p class="muted" style="margin:-6px 0 0">'+ok+' de '+L.length+' ficheiros ligados sozinhos ao nome do SAP. Confirme ou escolha o operador nos restantes; “— não importar —” deixa a fotografia de fora. O nome do ficheiro passa a ser o nome curto no ecrã e no PDF.</p>'+
      '<div style="max-height:56vh;overflow:auto;margin-top:10px">'+L.map(function(x,k){ return '<div style="display:grid;grid-template-columns:44px minmax(0,1fr) minmax(0,1.4fr);gap:10px;align-items:center;padding:4px 0;border-top:1px solid var(--line)">'+
        '<img src="'+x.url+'" alt="" style="width:44px;height:44px;object-fit:cover;border-radius:50%"><span class="small"><b>'+esc(x.curto)+'</b>'+(x.esc?'':' <span class="pill '+(x.opcoes.length?'warn':'bad')+'">'+(x.opcoes.length?'escolher':'sem par')+'</span>')+'</span>'+
        '<select data-fx="'+k+'"><option value="">— não importar —</option>'+(x.opcoes.length? '<optgroup label="Sugestões">'+x.opcoes.map(function(o){ return '<option'+(o===x.esc?' selected':'')+'>'+esc(o)+'</option>' }).join('')+'</optgroup>' : '')+
        '<optgroup label="Todos">'+nomes.map(function(o){ return '<option>'+esc(o)+'</option>' }).join('')+'</optgroup></select></div>' }).join('')+'</div>'+
      '<p class="small muted" id="fxSt"></p><div class="foot"><button class="btn" id="fxX">Cancelar</button><button class="btn primary" id="fxOk">Gravar fotografias</button></div>',
    function(box){ $('fxX').onclick=function(){ L.forEach(function(x){ URL.revokeObjectURL(x.url) }); A.closeModal() };
      $('fxOk').onclick=async function(){ var b=this, sel=L.map(function(x,k){ return {x:x, op:box.querySelector('[data-fx="'+k+'"]').value} }).filter(function(y){ return y.op }), feitos=0, erros=0; b.disabled=true;
        for(var j=0;j<sel.length;j+=4){ await Promise.all(sel.slice(j,j+4).map(async function(y){ try{ await A.gravarFotoOp(y.op, await reduzir(y.x.f), {curto:y.x.curto}); feitos++ }catch(e){ erros++ } }));
          $('fxSt').textContent='A gravar… '+(feitos+erros)+' de '+sel.length }
        L.forEach(function(x){ URL.revokeObjectURL(x.url) }); A.closeModal(); A.toast(feitos+' fotografias gravadas'+(erros?', '+erros+' com erro (permissão?)':'')+'.') } });
  }; i.click() }

/* ---------- ecrã ---------- */
function celUp(x, obj){ if(!x || x.up==null) return '<td class="n"></td>'; var ok=obj&&x.up>=obj; return '<td class="n" title="'+fmt(x.ht,1)+' h trabalhadas"><b style="color:var(--'+(obj? (ok?'ok':'bad') : 'fg')+')">'+milhar(x.up)+'</b></td>' }
function celV(x){ return '<td class="n" style="background:var(--warn-soft)">'+(x&&x.v!=null? milhar(x.v) : '')+'</td>' }
function tabelaMaq(R, m){
  return '<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>Uptime '+esc(nomeMaq(m.id))+'</h2><span class="small muted">Objetivo '+(m.obj? milhar(m.obj)+' Fls/h' : 'por definir')+(respDe(m.id)?' · Responsável: '+esc(respDe(m.id)):'')+'</span></div>'+
    '<div class="tw"><table class="t"><thead><tr><th rowspan="2">Operador</th>'+R.ws.map(function(w){ return '<th colspan="2" class="n" style="text-align:center">S'+w+'</th>' }).join('')+'<th colspan="2" style="text-align:center">Acumulado '+R.ano+'</th></tr>'+
    '<tr>'+R.ws.concat(['a']).map(function(){ return '<th class="n">UpT</th><th class="n">V</th>' }).join('')+'</tr></thead><tbody>'+
    m.ops.map(function(p){ var f=fotoDe(p.op);
      return '<tr><td><span style="display:inline-flex;gap:8px;align-items:center"><button class="kop-foto" data-foto="'+esc(p.op)+'" title="'+(f?'Mudar':'Pôr')+' a fotografia">'+(f?'<img src="'+f+'" alt="">':'+')+'</button><span title="'+esc(p.op)+'"'+(p.rec?'':' class="muted"')+'>'+esc(nv(p.op))+(p.rec?'':' <small>(sem uptime nas últimas '+REC+' semanas: fica fora do PDF)</small>')+'</span></span></td>'+
        R.ws.map(function(w){ return celUp(p.w[w], m.obj)+celV(p.w[w]) }).join('')+celUp(p.ac, m.obj)+celV(p.ac)+'</tr>' }).join('')+
    '</tbody></table></div></div>' }
function cartao(x, i){ if(!x) return '<div class="kop-c vazio">—</div>'; var p=x.p, f=fotoDe(p.op);
  return '<div class="kop-c"><button class="kop-ph" data-foto="'+esc(p.op)+'" title="'+(f?'Mudar':'Pôr')+' a fotografia">'+(f?'<img src="'+f+'" alt="">':'FOTO')+'</button><div><div class="kop-m m'+(i+1)+'">'+(i+1)+'º</div><b title="'+esc(p.op)+'">'+esc(nv(p.op))+'</b><div class="small" style="color:var(--info)">'+esc(descMaq(p.maq))+'</div>'+
    '<div class="kop-pc">'+pct(x.r)+'</div><div class="small muted">UpT '+milhar(x.up)+' Fl/h · Obj '+milhar(p.obj)+'</div></div></div>' }
function podio(R){ var bloco=function(t, L, cls){ return '<div class="kop-b '+cls+'"><h3>'+t+'</h3>'+[0,1,2].map(function(i){ return cartao(L[i], i) }).join('')+'</div>' };
  return '<div class="kop-pod">'+bloco('Semana '+R.sem, R.top.sem, 'sem')+bloco('Mês '+MESES[R.mes-1], R.top.mes, 'mes')+bloco('Ano '+R.ano, R.top.ano, 'ano')+'</div>' }
function html(){
  var anos=(KP()&&KP().anosDisp())||[];
  if(!O.ano) O.ano=anos.length? anos[anos.length-1] : new Date().getFullYear();
  var head=A.head({c:C, mod:'Indicadores · Produção', title:'Uptime por operador', p:'O uptime de cada operador em cada máquina, semana a semana e no acumulado do ano, com o pódio para as TVs. Os mesmos dados e correções do painel de produção.',
    acts:'<button class="btn" id="koFotos" title="Escolha as fotografias da pasta Fotos Operadores (Ctrl+A): o nome do ficheiro liga-se ao operador">Fotografias da pasta</button><button class="btn" id="koResp">Responsáveis e exclusões</button><button class="btn primary" id="koPdf">PDF</button>'});
  if(!anos.length) return head+'<div class="panel empty">Ainda sem semanas importadas do SAP. Use “Importar SAP e validar”.</div>';
  var F=factos(); if(!F){ carregar(); return head+'<div class="panel empty">A carregar os indicadores de '+O.ano+'…</div>' }
  var ws=semanasDe(F); if(!ws.length) return head+'<div class="panel empty">Sem dados em '+O.ano+'.</div>';
  if(!O.sem || ws.indexOf(O.sem)<0) O.sem=ws[ws.length-1];
  var R=calcular(F); S._kop=R;
  var ops=[]; R.maqs.forEach(function(m){ m.ops.forEach(function(p){ ops.push(p.op) }) });
  lerFotos(ops).then(function(novas){ if(novas && location.hash==='#kpi-op') A.render() });
  var sel=function(id, l, v){ return '<label class="small" style="display:flex;gap:6px;align-items:center">'+l+'<select id="'+id+'">'+v+'</select></label>' };
  var num=function(id, l, v, t){ return '<label class="small" style="display:flex;gap:6px;align-items:center" title="'+t+'">'+l+'<input id="'+id+'" type="number" min="0" step="1" value="'+v+'" style="width:64px"></label>' };
  return head+
    '<div class="filters">'+sel('koAno','Ano',anos.map(function(a){ return '<option'+(a===O.ano?' selected':'')+'>'+a+'</option>' }).join(''))+
      sel('koSem','Semana',ws.slice().reverse().map(function(w){ return '<option value="'+w+'"'+(w===O.sem?' selected':'')+'>S'+pad(w)+'</option>' }).join(''))+
      sel('koN','Semanas na tabela',[1,2,3,4,5,6].map(function(n){ return '<option'+(n===O.n?' selected':'')+'>'+n+'</option>' }).join(''))+
      num('koHT','Horas mín. na tabela',O.hT,'Horas trabalhadas no ano, na máquina, para o operador aparecer na tabela e na página da máquina')+num('koHS','Pódio: horas mín. semana',O.hS,'Horas trabalhadas mínimas na máquina para entrar no pódio da semana')+num('koHM','mês',O.hM,'… do mês')+num('koHA','ano',O.hA,'… do ano e da lista de destaque')+'</div>'+
    '<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>Top operadores</h2><span class="small muted">Melhor rácio uptime ÷ objetivo da máquina · atualizado a '+fdt(R.atualizado)+' · clique na fotografia para a pôr ou mudar</span></div>'+podio(R)+'</div>'+
    '<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>Em destaque: '+R.dest.length+' operador'+(R.dest.length===1?'':'es')+' a verde</h2><span class="small muted">Uptime acumulado de '+R.ano+' acima do objetivo (mín. '+O.hA+' h)</span></div>'+
      (R.dest.length? '<div class="kop-dest">'+R.dest.map(function(x,i){ return '<div><span class="mono muted">'+(i+1)+'</span> <b>'+esc(nv(x.p.op))+'</b> <span class="small muted">'+esc(nomeMaq(x.p.maq))+'</span> <b style="color:var(--ok)">+'+fmt((x.r-1)*100,1)+'%</b></div>' }).join('')+'</div>' : '<div class="empty">Ninguém acima do objetivo com estas horas mínimas.</div>')+'</div>'+
    R.maqs.map(function(m){ return tabelaMaq(R, m) }).join('');
}
function bind(r){
  var muda=function(id, k, n){ var el=$(id); if(el) el.onchange=function(){ O[k]=n? +el.value : el.value; if(k==='ano'){ O.sem=null; A_CARREGAR=null } A.render() } };
  muda('koAno','ano',1); muda('koSem','sem',1); muda('koN','n',1); muda('koHS','hS',1); muda('koHT','hT',1); muda('koHM','hM',1); muda('koHA','hA',1);
  r.querySelectorAll('[data-foto]').forEach(function(b){ b.onclick=function(){ escolherFoto(b.dataset.foto) } });
  if($('koPdf')) $('koPdf').onclick=janelaPdf;
  if($('koResp')) $('koResp').onclick=respForm;
  if($('koFotos')) $('koFotos').onclick=importarFotos;
}
A.register('kpi-op',{html:html, bind:bind});

function respForm(){ var c=cfgOp(), R=S._kop, ms=R? R.maqs.map(function(m){ return m.id }) : K.MAQ.map(function(m){ return m.id });
  A.openForm({title:'Responsáveis e exclusões', intro:'Os responsáveis aparecem no rodapé de cada página do PDF ("Responsável: …"). Em branco fica o responsável geral. As pessoas excluídas (supervisores) não entram no PDF, no ecrã nem nas TVs.',
    values:Object.assign({respDef:c.respDef||'', excluir:(Array.isArray(c.excluir)? c.excluir : EXCL_DEF).join('\n')}, c.resp||{}),
    fields:[{k:'excluir',l:'Não mostrar (um nome por linha)',t:'textarea',full:1},{k:'respDef',l:'Responsável geral',full:1}].concat(ms.map(function(m){ return {k:m, l:nomeMaq(m)} })),
    submit:function(v){ var resp={}; ms.forEach(function(m){ if(v[m]) resp[m]=v[m] }); return A.put('config','kpiop', Object.assign({}, A.clean(c), {respDef:v.respDef, resp:resp, excluir:String(v.excluir||'').split(/[\n;,]+/).map(function(x){ return x.trim() }).filter(Boolean)})) } }) }

/* ---------- PDF ---------- */
var LIB='https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
function loadJs(u){ return new Promise(function(res,rej){ var s=document.createElement('script'); s.src=u; s.onload=res; s.onerror=rej; document.head.appendChild(s) }) }
function cor(v){ var s=getComputedStyle(document.documentElement).getPropertyValue(v).trim()||'#888888', m=s.match(/^#([0-9a-f]{6})$/i);
  return m? [parseInt(m[1].slice(0,2),16),parseInt(m[1].slice(2,4),16),parseInt(m[1].slice(4,6),16)] : [136,136,136] }
function claro(c, k){ return c.map(function(x){ return Math.round(x+(255-x)*k) }) }
function janelaPdf(){ var R=S._kop; if(!R){ A.toast('Espere que os dados carreguem.'); return }
  A.showModal('<h2>PDF · uptime por operador</h2><p class="muted" style="margin:-6px 0 0">Semana '+R.sem+' de '+R.ano+': uma página por máquina, para afixar, e no fim as páginas das TVs.</p>'+
    '<div class="form"><label class="fld check full"><input type="checkbox" id="kpM" checked>Páginas por máquina ('+R.maqs.length+')</label>'+
    '<div class="fld full small" id="kpMs" style="display:flex;flex-wrap:wrap;gap:4px 12px">'+R.maqs.map(function(m){ return '<label style="display:inline-flex;gap:4px;align-items:center;font-weight:400"><input type="checkbox" data-km="'+m.id+'" checked>'+esc(nomeMaq(m.id))+'</label>' }).join('')+'</div>'+
    '<label class="fld check full"><input type="checkbox" id="kpT" checked>TV · Operadores em destaque (pódio da semana, mês e ano, formato do slide)</label>'+
    '<label class="fld check full"><input type="checkbox" id="kpD" checked>TV · Acima do objetivo (todos com o acumulado a verde)</label></div>'+
    '<p class="small muted" id="kpSt"></p><div class="foot"><button class="btn" id="kpX">Cancelar</button><button class="btn primary" id="kpOk">Gerar PDF</button></div>',
  function(){ $('kpX').onclick=A.closeModal;
    $('kpOk').onclick=async function(){ var b=this, ms=[].slice.call(document.querySelectorAll('[data-km]:checked')).map(function(i){ return i.dataset.km });
      var o={maqs:$('kpM').checked? ms : [], top:$('kpT').checked, dest:$('kpD').checked};
      if(!o.maqs.length && !o.top && !o.dest){ $('kpSt').textContent='Escolha pelo menos uma parte.'; return }
      b.disabled=true; $('kpSt').textContent='A gerar…';
      try{ var nome=await gerarPdf(R, o); A.closeModal(); A.toast('PDF gerado: '+nome) }catch(e){ console.error(e); $('kpSt').textContent='Não foi possível gerar o PDF: '+(e.message||e); b.disabled=false } } });
}
async function imagem(src){ return new Promise(function(res){ var i=new Image(); i.onload=function(){ var c=document.createElement('canvas'); c.width=i.width; c.height=i.height; c.getContext('2d').drawImage(i,0,0); res({d:c.toDataURL('image/png'), w:i.width, h:i.height}) }; i.onerror=function(){ res(null) }; i.src=src }) }
async function gerarPdf(R, o){
  if(!(window.jspdf&&window.jspdf.jsPDF)) await loadJs(LIB);
  var ops=[]; R.maqs.forEach(function(m){ m.ops.forEach(function(p){ ops.push(p.op) }) }); await lerFotos(ops);
  var doc=new window.jspdf.jsPDF({orientation:'l', unit:'mm', format:'a4', compress:true}), logo=await imagem('assets/logo.png'), pg=0;
  var T={fg:cor('--fg'), muted:cor('--muted'), faint:cor('--faint'), line:cor('--line'), ok:cor('--ok'), bad:cor('--bad'), warn:cor('--warn'), info:cor('--info'), seg:cor('--c-seg'), s2:cor('--surface-2')};
  var nova=function(){ if(pg++) doc.addPage() };
  var txt=function(s, x, y, tam, est, c, al){ doc.setFont('helvetica', est||'normal'); doc.setFontSize(tam); doc.setTextColor.apply(doc, c||T.fg); doc.text(String(s), x, y, al? {align:al} : undefined) };
  var caixa=function(x, y, w, h, fill, line){ if(fill){ doc.setFillColor.apply(doc, fill) } if(line){ doc.setDrawColor.apply(doc, line) } doc.rect(x, y, w, h, fill&&line? 'FD' : fill? 'F' : 'S') };
  var cabe=function(t, w){ while(doc.getTextWidth(t)>w && t.length>3) t=t.slice(0,-2)+'…'; return t };
  var atual=fdt(R.atualizado);
  /* 1) uma página por máquina, como o "Indicadores de Operadores" */
  R.maqs.filter(function(m){ return o.maqs.indexOf(m.id)>=0 }).map(function(m){ return Object.assign({}, m, {ops:m.ops.filter(function(p){ return p.rec })}) }).filter(function(m){ return m.ops.length }).forEach(function(m){ nova();
    var n=m.ops.length, LN=60, rh=Math.max(8, Math.min(14, 110/Math.max(1,n))), hT=3*7+n*rh, y0=Math.max(18, (210-(10+4+10+6+hT+12))/2), x0=14, xL=60, W=283-xL;
    if(logo){ var lh=18, lw=logo.w*lh/logo.h; doc.addImage(logo.d,'PNG', x0, y0+2, Math.min(lw,40), Math.min(lw,40)*logo.h/logo.w) }
    doc.setLineWidth(0.3); caixa(xL, y0, W, 10, null, T.fg); txt('UPTIME '+nomeMaq(m.id), xL+W/2, y0+7.5, 20, 'bold', T.fg, 'center');
    var y1=y0+14; caixa(xL, y1, 42, 10, null, T.fg); txt('Objetivo:', xL+21, y1+7.5, 18, 'bold', T.fg, 'center');
    caixa(xL+42, y1, W-42, 10, claro(T.ok,0.55), T.fg); txt(m.obj? milhar(m.obj)+' Fls/h' : 'por definir', xL+42+(W-42)/2, y1+7.5, 18, 'bold', T.fg, 'center');
    var y=y1+16, nP=R.ws.length+1, cw=(269-LN)/(nP*2), xN=x0+LN, h1=7;
    doc.setLineWidth(0.5); caixa(x0, y, 269, 3*h1+n*rh, null, T.fg); doc.setLineWidth(0.2);
    txt('Operadores', x0+LN/2, y+h1*1.5+2, 12, 'normal', T.fg, 'center');
    var xs=xN; R.ws.forEach(function(){ xs+=2*cw });
    caixa(xN, y, xs-xN, h1, null, T.fg); txt('Semanas', xN+(xs-xN)/2, y+5, 11, 'bold', T.fg, 'center');
    caixa(xs, y, 2*cw, 2*h1, null, T.fg); txt('Acumulado '+R.ano, xs+cw, y+h1+2, 11, 'bold', T.fg, 'center');
    R.ws.forEach(function(w, i){ caixa(xN+i*2*cw, y+h1, 2*cw, h1, null, T.fg); txt(String(w), xN+i*2*cw+cw, y+h1+5, 11, 'bold', T.fg, 'center') });
    for(var i=0;i<nP;i++){ caixa(xN+i*2*cw, y+2*h1, cw, h1, null, T.fg); txt('UpT - Fl/h', xN+i*2*cw+cw/2, y+2*h1+5, 9, 'normal', T.fg, 'center');
      caixa(xN+i*2*cw+cw, y+2*h1, cw, h1, claro(T.warn,0.8), T.fg); txt('V - Fl/h', xN+i*2*cw+1.5*cw, y+2*h1+5, 9, 'normal', T.fg, 'center') }
    var yr=y+3*h1; doc.setLineWidth(0.5); doc.setDrawColor.apply(doc, T.fg); doc.line(x0, yr, x0+269, yr); doc.line(xN, y, xN, y+3*h1+n*rh); doc.line(xs, y, xs, y+3*h1+n*rh); doc.setLineWidth(0.2);
    m.ops.forEach(function(p, j){ var yy=yr+j*rh; caixa(x0, yy, LN, rh, null, T.fg); doc.setFont('helvetica','normal'); doc.setFontSize(10.5); txt(cabe(nv(p.op), LN-3), x0+1.5, yy+rh/2+1.6, 10.5, 'normal', T.fg);
      R.ws.map(function(w){ return p.w[w] }).concat([p.ac]).forEach(function(x, i){ var xc=xN+i*2*cw;
        caixa(xc, yy, cw, rh, null, T.fg); caixa(xc+cw, yy, cw, rh, claro(T.warn,0.8), T.fg);
        if(x && x.up!=null){ txt(milhar(x.up), xc+cw/2, yy+rh/2+1.8, 12, 'bold', m.obj? (x.up>=m.obj? T.ok : T.bad) : T.fg, 'center') }
        if(x && x.v!=null){ txt(milhar(x.v), xc+1.5*cw, yy+rh/2+1.8, 11, 'normal', T.fg, 'center') } }) });
    var yf=yr+n*rh+6; txt('Responsável: '+(respDe(m.id)||''), x0, yf, 8.5, 'normal', T.fg); txt('Atualizado a:  '+atual, 283, yf, 8.5, 'normal', T.fg, 'right');
  });
  /* 2) TV · Operadores em destaque: pódio da semana, do mês e do ano, no formato do slide das TVs
     (fundo claro, logótipo Hinojosa, faixas SEMANA / MÊS / ANO, cartões brancos com a fotografia redonda) — João, 10/12/2026 */
  if(o.top){ nova();
    var BR=cor('--brand'), BG=cor('--bg');
    var circ={}, lst=[R.top.sem, R.top.mes, R.top.ano];
    for(var a=0;a<lst.length;a++) for(var b=0;b<lst[a].length;b++){ var op=lst[a][b] && lst[a][b].p.op; if(op && !(op in circ)) circ[op]=await redonda(fotoDe(op)) }
    caixa(0, 0, 297, 210, BG);
    txt('Operadores em destaque', 16, 23, 28, 'bold', T.fg);
    var dt=String(R.atualizado||''), dia=dt? (+dt.slice(8,10))+' de '+MESES[+dt.slice(5,7)-1] : atual;
    txt(R.ano+'  ·  Uptime acumulado vs Objetivo  ·  Atualizado '+dia, 16, 31, 11, 'bold', T.muted);
    if(logo){ var lw=58, lh=lw*logo.h/logo.w; doc.addImage(logo.d, 'PNG', 281-lw, 10, lw, lh);
      doc.setDrawColor.apply(doc, BR); doc.setLineWidth(0.6); doc.line(281-lw, 12+lh+3, 281, 12+lh+3);
      txt('Hinojosa Packaging Graphicsleader', 281, 12+lh+8, 9, 'bold', T.fg, 'right') }
    var secs=[['SEMANA '+R.sem, R.top.sem], ['MÊS · '+MESES[R.mes-1].toUpperCase(), R.top.mes], ['ANO '+R.ano, R.top.ano]], y=42, cw3=80, gap=(265-3*cw3)/2, chh=41;
    secs.forEach(function(sx){
      txt(sx[0], 16, y+5, 14, 'bold', BR); doc.setDrawColor.apply(doc, T.faint); doc.setLineWidth(0.35); doc.line(16, y+7.5, 281, y+7.5);
      var yc=y+10;
      [0,1,2].forEach(function(k){ var x=16+k*(cw3+gap), c=sx[1][k];
        doc.setFillColor(255,255,255); doc.roundedRect(x, yc, cw3, chh, 4, 4, 'F');
        txt(String(k+1), x+cw3-5, yc+9, 17, 'bold', BR, 'right');
        var r=15.5, cx=x+5+r, cy=yc+chh/2;
        doc.setDrawColor.apply(doc, T.muted); doc.setLineWidth(0.9);
        var ft=c && circ[c.p.op];
        if(ft){ try{ doc.addImage(ft, 'PNG', cx-r, cy-r, 2*r, 2*r) }catch(e){} } else { doc.setFillColor.apply(doc, T.s2); doc.circle(cx, cy, r, 'F'); txt(c? 'FOTO' : '', cx, cy+1.5, 7, 'bold', T.faint, 'center') }
        doc.circle(cx, cy, r+0.4, 'S');
        var tx=cx+r+6, tw=x+cw3-tx-7;
        if(!c){ txt('—', tx, cy+2, 14, 'normal', T.faint); return }
        var nm=nv(c.p.op), fz=12.5, wn=x+cw3-tx-3; doc.setFont('helvetica','bold'); doc.setFontSize(fz); while(doc.getTextWidth(nm)>wn && fz>9.5){ fz-=0.5; doc.setFontSize(fz) }  /* nome inteiro: encolhe a letra antes de cortar */
        txt(cabe(nm, wn), tx, yc+14, fz, 'bold', T.fg);
        doc.setFontSize(8.5); txt(cabe(nomeMaq(c.p.maq), tw+6), tx, yc+20, 8.5, 'normal', T.muted);
        txt(pct(c.r), tx, yc+29.5, 17, 'bold', T.ok);
        txt('UpT '+milhar(c.up)+' · Obj '+milhar(c.p.obj)+' Fl/h', tx, yc+35.5, 7, 'normal', T.faint) });
      y+=10+chh+5 }) }
  /* 3) TV · Operadores em destaque */
  if(o.dest){ nova();
    txt('Acima do objetivo', 14, 20, 22, 'bold', T.fg); txt('Semana '+R.sem+' · '+R.ano+'  ·  Uptime acumulado acima do objetivo', 14, 27, 10, 'normal', T.muted);
    txt(String(R.dest.length), 268, 22, 28, 'bold', T.ok, 'right'); txt('operador'+(R.dest.length===1?'':'es')+' a verde', 283, 27, 8, 'normal', T.muted, 'right');
    var L=R.dest.slice(0,16), cols=4, cw2=66, ch=38, gx=(269-cols*cw2)/(cols-1);
    if(!L.length) txt('Ninguém acima do objetivo nesta altura do ano.', 148.5, 100, 12, 'normal', T.muted, 'center');
    L.forEach(function(x, i){ var cx=14+(i%cols)*(cw2+gx), cy=34+Math.floor(i/cols)*(ch+4), f=fotoDe(x.p.op), top=i<3;
      caixa(cx, cy, cw2, ch, top? claro(T.ok,0.88) : [255,255,255], top? T.ok : T.line);
      if(f){ try{ doc.addImage(f, 'JPEG', cx+2, cy+4, 30, 30) }catch(e){} } else { caixa(cx+2, cy+4, 30, 30, T.s2); txt('FOTO', cx+17, cy+20, 7, 'bold', T.faint, 'center') }
      var tx=cx+35, tw=cw2-37; txt(pad(i+1), tx, cy+9, 10, 'bold', T.faint); doc.setFontSize(10); txt(cabe(nv(x.p.op), tw), tx, cy+17, 10, 'bold', T.fg);
      txt(nomeMaq(x.p.maq), tx, cy+23, 8, 'bold', T.info); txt('+'+fmt((x.r-1)*100,1)+'%', tx, cy+33, 16, 'bold', T.ok) });
    if(R.dest.length>L.length) txt('… e mais '+(R.dest.length-L.length)+'.', 283, 204, 8, 'normal', T.muted, 'right');
    txt('Indicadores de Operadores · Atualizado '+atual+' · Uptime acumulado vs objetivo', 14, 204, 8, 'normal', T.faint) }
  var nome='W'+pad(R.sem)+'_'+R.ano+' Indicadores de Operadores.pdf';
  if(window.showSaveFilePicker){ try{ var h=await window.showSaveFilePicker({id:'flow-kpis', suggestedName:nome, types:[{description:'PDF', accept:{'application/pdf':['.pdf']}}]}), w=await h.createWritable(); await w.write(doc.output('blob')); await w.close(); return nome }
    catch(e){ if(e && e.name==='AbortError') throw new Error('cancelado') } }
  doc.save(nome); return nome;
}
})();
