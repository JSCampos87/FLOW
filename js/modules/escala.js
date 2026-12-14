/* Gestão de produção › Escala de fim de semana (#escala, pedido do João, 14/12/2026).
   Substitui o Excel "Gestão de equipas fim de semana" que a supervisão envia todas as semanas.
   Grelha linha (máquina / área) × turno (sexta 22-06h, sábado 06-14h / 14-22h / 22-06h, domingo 06-14h / 14-22h / 22-06h).
   O supervisor escolhe as pessoas da lista (ou escreve, ex.: "TT Nelson Santos"), um clique numa pessoa põe-na a verde
   (destaque, como no Excel), gera o PDF com o mesmo aspeto e envia-o por email a todos, com a escala também no corpo do email.
   Sem ligação às horas extra (João, 14/12/2026). Várias pessoas por máquina e turno (ex.: colagem = operador + 3 ajudantes):
   a portaria tem de saber quem está planeado, por segurança e evacuação.
   Escala padrão: a primeira escala enviada (ou "Guardar como escala padrão") é o ponto de partida das semanas sem escala.
   Acesso (João, 14/12/2026): só Janete Gomes, Mónica Asensi, Jorge Oliveira e Valério Pinto (e o master) — config/escala.uids, escolhidos pelo master.
   Dados: coleção escala, um documento por fim de semana "w2026-50" {semana, sexta, piquete, tel, c:{"<linha>|<turno>":[{n, v}]}, obs:{<turno>}, envios:[…]}.
   O modelo (linhas por setor), os destinatários e o texto da legenda ficam em escala/_config, que a supervisão altera. */
(function(){
var A=App, S=A.S, esc=A.esc, C='var(--c-gp)', MOD='Gestão de produção';
var NIV={posto:1, operador:1, supervisor:2, gestor:3, diretor:3, master:9};
var TURNOS=[{k:'sex-N', d:0, h:'22-06h'}, {k:'sab-M', d:1, h:'06-14h'}, {k:'sab-T', d:1, h:'14-22h'}, {k:'sab-N', d:1, h:'22-06h'},
  {k:'dom-M', d:2, h:'06-14h'}, {k:'dom-T', d:2, h:'14-22h'}, {k:'dom-N', d:2, h:'22-06h'}];
var DIAS=['Sexta-feira', 'Sábado', 'Domingo'];
/* modelo por omissão = o Excel da semana 50 de 2026 */
var MODELO=[{s:'Impressão', c:'--c-imp', l:['R908', 'CD2', 'XL105', 'Volteador']},
  {s:'Corte e Vinco', c:'--c-cv', l:['PCV', 'B145', 'B142', 'B106', 'B104', 'B142E', 'AUX']},
  {s:'Colagem', c:'--c-col', l:['BMaster', 'BVision']},
  {s:'Contracolagem', c:'--c-emb', l:['IOBOX']},
  {s:'Embalamento', c:'--c-log', l:['Embalamento']},
  {s:'Apoio', c:'--c-ofi', l:['Aplicações', 'Logística interna', 'Qualidade']}];
var E={sem:null, gerir:false};

var PADRAO=['Janete Gomes','Mónica Asensi','Jorge Oliveira','Valério Pinto'];
function nrm(s){ return ' '+String(s==null?'':s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim()+' ' }
function mesmoNome(a, b){ var p=nrm(b).trim().split(' '); return p.length>1 && nrm(a).indexOf(' '+p[0]+' ')>=0 && nrm(a).indexOf(' '+p[p.length-1]+' ')>=0 }
function users(){ return A.list('utilizadores').filter(function(u){ return u.email && u.nivel && u.nivel!=='pendente' && u.nivel!=='posto' }) }
function master(){ return !!(S.admin || S.nivel==='master') }
function cfgAc(){ return A.cfg('escala')||{} }
function uidsAcesso(){ var c=cfgAc(); return c.uids? c.uids : users().filter(function(u){ return PADRAO.some(function(n){ return mesmoNome(u.nome||'', n) }) }).map(function(u){ return u.id }) }
function pode(){ return master() || (!!S.uid && uidsAcesso().indexOf(S.uid)>=0) }
A.TOOLOK.escala=pode;
/* lida a pedido (não em COLS): só quem tem acesso pode ler a coleção */
var SUB=null;
function ligar(){ if(SUB || !S.db) return; SUB=S.db.collection('escala').onSnapshot(function(snap){ S.data.escala=snap.docs.map(function(d){ var x=d.data()||{}; x.id=d.id; return x }); A.render() },
  function(){ SUB=null; A.toast('Sem permissão para ler a escala (o master tem de gravar quem a prepara).') }) }
function pad(n){ return ('0'+n).slice(-2) }
function ymd(d){ return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()) }
function dmy(s){ return s.slice(8,10)+'-'+s.slice(5,7)+'-'+s.slice(0,4) }
function addDias(s, n){ var d=new Date(s+'T12:00:00'); d.setDate(d.getDate()+n); return ymd(d) }
function semIso(s){ var d=new Date(Date.UTC(+s.slice(0,4), +s.slice(5,7)-1, +s.slice(8,10))), w=d.getUTCDay()||7; d.setUTCDate(d.getUTCDate()+4-w);
  var a=d.getUTCFullYear(); return [a, Math.ceil(((d-Date.UTC(a,0,1))/864e5+1)/7)] }
/* fim de semana a preparar: de segunda a quinta é o desta semana; de sexta a domingo, o que está a decorrer */
function sextaAlvo(){ var d=new Date(), w=(d.getDay()+6)%7; d.setDate(d.getDate()+(4-w)); return ymd(d) }
function sextaDe(sem){ var a=+sem.slice(0,4), w=+sem.slice(6), j=new Date(a,0,4), seg=new Date(j); seg.setDate(j.getDate()-((j.getDay()+6)%7)+(w-1)*7); seg.setDate(seg.getDate()+4); return ymd(seg) }
function semDe(sexta){ var w=semIso(sexta); return w[0]+'-W'+pad(w[1]) }
function idDe(sem){ return 'w'+sem.slice(0,4)+'-'+sem.slice(6) }
function cfg(){ return A.get('escala','_config')||{} }
function modelo(){ var m=cfg().grupos; return Array.isArray(m) && m.length? m : MODELO }
function doc(sem){ return A.get('escala', idDe(sem)) }
function nomes(){ var s={}; (A.operadores? A.operadores() : []).forEach(function(o){ s[o.nome]=1 });
  A.list('escala').forEach(function(d){ Object.keys(d.c||{}).forEach(function(k){ (d.c[k]||[]).forEach(function(p){ if(p.n) s[p.n]=1 }) }) });
  return Object.keys(s).sort(function(a,b){ return a.localeCompare(b,'pt') }) }
function quem(){ return S.names[S.uid]||S.email||'' }

function padraoEsc(){ return cfg().padrao||null }
function clone(o){ return JSON.parse(JSON.stringify(o||{})) }
/* semana ainda sem escala: parte da escala padrão (sem verdes) */
function base(sem){ var P=padraoEsc(), c=P? clone(P.c) : {}; Object.keys(c).forEach(function(k){ c[k].forEach(function(p){ p.v=0 }) });
  return {semana:sem, sexta:sextaDe(sem), c:c, obs:{}, piquete:'', tel:(P&&P.tel)||cfg().tel||''} }
/* as escritas vão em fila e cada uma parte da última versão (a gravada ou a que acabou de ser enviada), para não se perder
   um nome quando se escrevem vários seguidos antes de a base de dados responder */
var FILA=Promise.resolve(), ULT={};
function gravar(sem, muda){ var id=idDe(sem);
  FILA=FILA.catch(function(){}).then(function(){ var d=doc(sem), u=ULT[id], antigo=u && (!d || (d.alteradoEm||'')<=(u.alteradoEm||''))? u : (d||base(sem));
    var novo=Object.assign({}, A.clean(antigo)); muda(novo); novo.alteradoEm=new Date().toISOString(); ULT[id]=novo; return A.put('escala', id, Object.assign({}, novo)) });
  return FILA }
function guardarPadrao(d){ var antigo=cfg(), c=clone(d.c); Object.keys(c).forEach(function(k){ c[k].forEach(function(p){ p.v=0 }) });
  return A.put('escala', '_config', Object.assign({}, A.clean(antigo), {padrao:{c:c, tel:d.tel||'', de:d.semana, em:new Date().toISOString()}})) }
function celula(d, k){ return ((d&&d.c)||{})[k]||[] }
function vista(sem){ return doc(sem) || (padraoEsc()? Object.assign(base(sem), {_padrao:true}) : null) }

/* ---------- ecrã ---------- */
function grelha(d, ed, sexta){
  var cab1='<tr><th rowspan="2"></th>'+DIAS.map(function(n, i){ var span=TURNOS.filter(function(t){ return t.d===i }).length;
    return '<th colspan="'+span+'" class="es-dia">'+esc(dmy(addDias(sexta, i)))+'<br><b>'+esc(n)+'</b></th>' }).join('')+'</tr>';
  var cab2='<tr>'+TURNOS.map(function(t){ return '<th class="es-h">'+t.h+'</th>' }).join('')+'</tr>';
  var corpo=modelo().map(function(g){ return '<tr class="es-g" style="--c:var('+esc(g.c||'--c-gp')+')"><th colspan="'+(TURNOS.length+1)+'">'+esc(g.s)+'</th></tr>'+g.l.map(function(l){
    return '<tr style="--c:var('+esc(g.c||'--c-gp')+')">'+
      '<th class="es-l">'+esc(l)+'</th>'+TURNOS.map(function(t){ var k=l+'|'+t.k, P=celula(d, k);
        return '<td data-k="'+esc(k)+'">'+P.map(function(p, i){ return '<span class="es-p'+(p.v?' v':'')+'"'+(ed?' data-v="'+i+'" title="Clique: pôr / tirar a verde"':'')+'>'+esc(p.n)+
          (ed?'<button type="button" data-x="'+i+'" aria-label="Tirar">×</button>':'')+'</span>' }).join('')+
          (ed?'<input class="es-in" list="esNomes" placeholder="+" aria-label="Acrescentar pessoa em '+esc(l)+' '+t.h+'">':'')+'</td>' }).join('')+'</tr>' }).join('') }).join('');
  var obs='<tr><th class="es-l">Observações</th>'+TURNOS.map(function(t){ var v=((d&&d.obs)||{})[t.k]||'';
    return '<td>'+(ed? '<textarea class="es-obs" data-o="'+t.k+'" rows="2">'+esc(v)+'</textarea>' : esc(v))+'</td>' }).join('')+'</tr>';
  return '<div class="tw"><table class="es-t"><thead>'+cab1+cab2+'</thead><tbody>'+corpo+obs+'</tbody></table></div>' }

function pessoasTotal(d){ var s={}; Object.keys((d&&d.c)||{}).forEach(function(k){ d.c[k].forEach(function(p){ s[p.n]=1 }) }); return Object.keys(s).length }

A.register('escala',{
  html:function(){
    if(!pode()) return A.head({c:C, mod:MOD, title:'Escala de fim de semana'})+'<div class="panel empty">A escala de fim de semana é preparada pela supervisão indicada pelo master. Recebe-a por email.</div>';
    ligar();
    var sem=E.sem||(E.sem=semDe(sextaAlvo())), sexta=sextaDe(sem), d=vista(sem), ed=pode(), c=cfg(), ult=(d&&d.envios||[]).slice(-1)[0];
    if(E.gerir && ed) return gerir();
    var acts=(ed?'<button class="btn" id="esCopia">Copiar a semana anterior</button><button class="btn ghost" id="esPad">Guardar como escala padrão</button><button class="btn ghost" id="esGerir">Linhas, destinatários e acessos</button>':'')+
      '<button class="btn" id="esPdf">PDF</button>'+(ed?'<button class="btn pri" id="esEnviar">Enviar a todos</button>':'');
    return A.head({c:C, mod:MOD, title:'Escala de fim de semana', p:'Quem trabalha em cada máquina e turno no fim de semana. '+(ed?'Em cada máquina e turno ponha <b>todas</b> as pessoas (ex.: colagem = operador + ajudantes), para a portaria saber quem está na fábrica: escreva o nome e Enter, e continue a escrever o seguinte (ou vários separados por vírgula). Clique num nome para o pôr a verde. "Enviar a todos" gera o PDF e manda o email.':'Escala preparada pela supervisão.'), acts:acts})+
      '<div class="es-top panel"><div class="es-sem"><button class="btn sm" id="esAnt" aria-label="Semana anterior">‹</button><input type="week" id="esSem" value="'+esc(sem)+'"><button class="btn sm" id="esSeg" aria-label="Semana seguinte">›</button>'+
        '<span class="small muted">Sexta '+esc(dmy(sexta))+' a domingo '+esc(dmy(addDias(sexta,2)))+'</span></div>'+
        '<label class="es-piq">Supervisor em piquete <input id="esPiq" value="'+esc((d&&d.piquete)||'')+'" list="esNomes"'+(ed?'':' disabled')+'></label>'+
        '<label class="es-piq">Telefone <input id="esTel" value="'+esc((d&&d.tel)||c.tel||'')+'" inputmode="tel"'+(ed?'':' disabled')+'></label>'+
        '<span class="small muted">'+(d&&d._padrao? '<b>Escala padrão</b> (ainda sem alterações nesta semana) · ' : '')+(d? pessoasTotal(d)+' pessoas' : 'Ainda sem escala')+(ult? ' · enviada a '+esc(A.fdate(ult.em.slice(0,10)))+' '+esc(ult.em.slice(11,16))+' por '+esc(ult.por||'') : '')+
        (d&&ult&&d.alteradoEm>ult.em? ' · <b class="warn-t">alterada depois do envio</b>' : '')+'</span></div>'+
      '<datalist id="esNomes">'+nomes().map(function(n){ return '<option value="'+esc(n)+'">' }).join('')+'</datalist>'+
      grelha(d, ed, sexta)+
      (c.legenda? '<p class="small muted"><span class="es-p v">Verde</span> '+esc(c.legenda)+'</p>' : '');
  },
  bind:function(r){
    var sem=E.sem, q=function(id){ return r.querySelector('#'+id) }, re=function(){ A.render() };
    var erro=function(e){ A.toast('Não foi possível gravar'+(e&&e.code==='permission-denied'? ': sem permissão.' : ': '+(e&&e.message||e))) };
    if(q('esGerir')) q('esGerir').onclick=function(){ E.gerir=true; re() };
    if(E.gerir){ return bindGerir(r) }
    q('esAnt').onclick=function(){ E.sem=semDe(addDias(sextaDe(sem),-7)); re() };
    q('esSeg').onclick=function(){ E.sem=semDe(addDias(sextaDe(sem),7)); re() };
    q('esSem').onchange=function(){ if(/^\d{4}-W\d{2}$/.test(this.value)){ E.sem=this.value; re() } };
    q('esPdf').onclick=function(){ pdf(sem).then(function(x){ x.doc.save(x.nome) }).catch(function(e){ A.toast('PDF: '+(e&&e.message||e)) }) };
    if(!pode()) return;
    if(E.foco){ var fi=r.querySelector('td[data-k="'+E.foco.replace(/"/g,'\\"')+'"] .es-in'); if(fi) fi.focus() }
    q('esPiq').onchange=function(){ var v=this.value.trim(); gravar(sem, function(o){ o.piquete=v }).catch(erro) };
    q('esTel').onchange=function(){ var v=this.value.trim(); gravar(sem, function(o){ o.tel=v }).catch(erro) };
    r.querySelectorAll('.es-in').forEach(function(inp){ var k=inp.closest('td').dataset.k;
      var juntar=function(){ var V=inp.value.split(/[,;\n]+/).map(function(x){ return x.trim().replace(/\s+/g,' ') }).filter(Boolean); if(!V.length) return; inp.value=''; E.foco=k;
        gravar(sem, function(o){ o.c=Object.assign({}, o.c); var L=(o.c[k]||[]).slice(); V.forEach(function(v){ if(!L.some(function(p){ return p.n===v })) L.push({n:v, v:0}) }); o.c[k]=L }).catch(erro) };
      /* depois de gravar o ecrã é redesenhado: o cursor volta à mesma célula para escrever logo a pessoa seguinte */
      inp.onfocus=function(){ E.foco=k };
      inp.onblur=function(){ setTimeout(function(){ var a=document.activeElement; if(!a || !a.classList || !a.classList.contains('es-in')) E.foco=null }, 0) };
      inp.onkeydown=function(e){ if(e.key==='Enter'){ e.preventDefault(); juntar() } };
      inp.onchange=juntar });
    r.querySelectorAll('.es-p[data-v]').forEach(function(s){ var k=s.closest('td').dataset.k, i=+s.dataset.v;
      s.onclick=function(e){ if(e.target.closest('[data-x]')) return;
        gravar(sem, function(o){ o.c=Object.assign({}, o.c); var L=(o.c[k]||[]).map(function(p){ return Object.assign({}, p) }); if(L[i]) L[i].v=L[i].v? 0 : 1; o.c[k]=L }).catch(erro) } });
    r.querySelectorAll('[data-x]').forEach(function(b){ var k=b.closest('td').dataset.k, i=+b.dataset.x;
      b.onclick=function(){ gravar(sem, function(o){ o.c=Object.assign({}, o.c); var L=(o.c[k]||[]).slice(); L.splice(i,1); if(L.length) o.c[k]=L; else delete o.c[k] }).catch(erro) } });
    r.querySelectorAll('.es-obs').forEach(function(t){ t.onchange=function(){ var v=t.value.trim(), k=t.dataset.o; gravar(sem, function(o){ o.obs=Object.assign({}, o.obs); o.obs[k]=v }).catch(erro) } });
    q('esCopia').onclick=function(){ var ant=doc(semDe(addDias(sextaDe(sem),-7)));
      if(!ant || !Object.keys(ant.c||{}).length){ A.toast('A semana anterior não tem escala.'); return }
      var atual=doc(sem); if(atual && Object.keys(atual.c||{}).length && !confirm('Esta semana já tem pessoas. Substituir pela escala da semana anterior?')) return;
      gravar(sem, function(o){ o.c=JSON.parse(JSON.stringify(ant.c)); Object.keys(o.c).forEach(function(k){ o.c[k].forEach(function(p){ p.v=0 }) }); o.piquete=o.piquete||''; o.tel=o.tel||ant.tel||'' })
        .then(function(){ A.toast('Escala copiada. Ajuste o que mudou e marque a verde.') }).catch(erro) };
    q('esEnviar').onclick=function(){ enviar(sem, this) };
    q('esPad').onclick=function(){ var d=vista(sem); if(!d || !pessoasTotal(d)){ A.toast('A escala está vazia.'); return }
      if(padraoEsc() && !confirm('Substituir a escala padrão por esta?')) return;
      guardarPadrao(Object.assign({semana:sem}, d)).then(function(){ A.toast('Escala padrão gravada: as semanas sem escala começam assim.') }).catch(erro) };
  }
});

/* ---------- linhas e destinatários (supervisão) ---------- */
function gerir(){ var c=cfg(), txt=modelo().map(function(g){ return g.s+': '+g.l.join(', ') }).join('\n');
  return A.head({c:C, mod:MOD, title:'Escala · linhas e destinatários', acts:'<button class="btn" id="esVolta">Voltar</button>'})+
    '<div class="panel stack"><label class="f full"><span>Linhas da escala: uma linha por setor, "Setor: máquina, máquina, …"</span><textarea id="esMod" rows="8" class="mono">'+esc(txt)+'</textarea></label>'+
    '<label class="f full"><span>Enviar para (emails separados por vírgula; ex.: a lista de distribuição da fábrica)</span><input id="esPara" value="'+esc((c.para||[]).join(', '))+'"></label>'+
    '<label class="f full"><span>Cc</span><input id="esCc" value="'+esc((c.cc||[]).join(', '))+'"></label>'+
    '<label class="f full"><span>O que quer dizer o verde (aparece no ecrã, no PDF e no email)</span><input id="esLeg" value="'+esc(c.legenda||'')+'" placeholder="Ex.: alteração face à escala habitual"></label>'+
    '<label class="f"><span>Telefone do piquete por omissão</span><input id="esTelD" value="'+esc(c.tel||'')+'"></label>'+
    '<div class="row"><button class="btn pri" id="esGrava">Gravar</button><button class="btn ghost" id="esRepor">Repor o modelo do Excel</button></div></div>'+
    (master()? acessosHtml() : '') }
function acessosHtml(){ var U=users().slice().sort(function(a,b){ return String(a.nome||a.email).localeCompare(String(b.nome||b.email)) }), cur=uidsAcesso(), c=cfgAc();
  return '<div class="panel" style="margin-top:12px"><h2>Quem prepara e envia a escala</h2><p class="small muted" style="margin:2px 0 8px">Só estas pessoas (e o master) veem a escala, geram o PDF e enviam o email. '+(c.uids? '' : '<b class="warn-t">Ainda por gravar:</b> enquanto não gravar, a base de dados só deixa o master.')+'</p>'+
    '<div class="hx-row">'+U.map(function(u){ return '<button type="button" class="hx-c'+(cur.indexOf(u.id)>=0?' on':'')+'" data-eu="'+esc(u.id)+'">'+esc(u.nome||u.email)+'</button>' }).join('')+'</div>'+
    '<div style="margin-top:10px"><button class="btn primary" id="esAc">Gravar quem prepara a escala</button></div></div>' }
function bindGerir(r){ var q=function(id){ return r.querySelector('#'+id) }, lista=function(v){ return v.split(/[\s,;]+/).map(function(x){ return x.trim() }).filter(Boolean) };
  q('esVolta').onclick=function(){ E.gerir=false; A.render() };
  r.querySelectorAll('[data-eu]').forEach(function(b){ b.onclick=function(){ b.classList.toggle('on') } });
  if(q('esAc')) q('esAc').onclick=function(){ var u=[].map.call(r.querySelectorAll('[data-eu].on'), function(x){ return x.dataset.eu });
    A.put('config','escala', Object.assign({}, A.clean(cfgAc()), {uids:u, nomes:u.map(function(id){ return S.names[id] || (A.get('utilizadores',id)||{}).nome || id })})).then(function(){ A.toast('Gravado.') }).catch(function(){ A.toast('Não foi possível gravar.') }) };
  q('esRepor').onclick=function(){ q('esMod').value=MODELO.map(function(g){ return g.s+': '+g.l.join(', ') }).join('\n') };
  q('esGrava').onclick=function(){
    var cores={}; MODELO.forEach(function(g){ cores[g.s.toLowerCase()]=g.c }); var outras=['--c-man','--c-qual','--c-seg','--c-proj'], oi=0;
    var G=q('esMod').value.split('\n').map(function(l){ var m=l.split(':'); if(m.length<2) return null; var s=m[0].trim(), L=m.slice(1).join(':').split(',').map(function(x){ return x.trim() }).filter(Boolean);
      return s && L.length? {s:s, c:cores[s.toLowerCase()]||outras[oi++%outras.length], l:L} : null }).filter(Boolean);
    if(!G.length){ A.toast('Escreva pelo menos uma linha "Setor: máquina".'); return }
    var antigo=cfg(), novo=Object.assign({}, A.clean(antigo), {grupos:G, para:lista(q('esPara').value), cc:lista(q('esCc').value), legenda:q('esLeg').value.trim(), tel:q('esTelD').value.trim()});
    A.put('escala', '_config', novo).then(function(){ A.toast('Gravado.'); E.gerir=false; A.render() }).catch(function(e){ A.toast('Não foi possível gravar: '+(e&&e.message||e)) }) } }

/* ---------- cores reais (PDF e email não leem variáveis CSS) ---------- */
function rgb(v){ var el=document.createElement('span'); el.style.color='var('+v+')'; document.body.appendChild(el); var m=getComputedStyle(el).color.match(/\d+(\.\d+)?/g)||[0,0,0]; el.remove(); return m.slice(0,3).map(Number) }
function mistura(c, a){ return c.map(function(x){ return Math.round(x*a+255*(1-a)) }) }
function hex(c){ return '#'+c.map(function(x){ return ('0'+x.toString(16)).slice(-2) }).join('') }

/* ---------- PDF (A4 deitado, como o Excel) ---------- */
async function jspdf(){ if(window.jspdf&&window.jspdf.jsPDF) return; await new Promise(function(res,rej){ var sc=document.createElement('script'); sc.src='https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'; sc.onload=res; sc.onerror=function(){ rej(new Error('sem ligação para gerar o PDF')) }; document.head.appendChild(sc) }) }
async function pdf(sem){
  await jspdf(); var d=vista(sem)||{c:{}, obs:{}}, sexta=sextaDe(sem), c=cfg(), w=semIso(sexta);
  var P=new window.jspdf.jsPDF({orientation:'l', unit:'mm', format:'a4', compress:true}), M=10, W=297-2*M;
  var gp=rgb('--c-gp'), fg=rgb('--fg'), mu=rgb('--muted'), li=rgb('--line'), ok=rgb('--st-good');
  var x0=M, wG=2.5, wL=30, wT=(W-wG-wL)/TURNOS.length, y=M;
  P.setFillColor.apply(P, gp); P.rect(M, y, W, 9, 'F'); P.setTextColor(255,255,255); P.setFont('helvetica','bold'); P.setFontSize(13);
  P.text('GESTÃO DE EQUIPAS FIM DE SEMANA · '+w[0], M+W/2, y+6.2, {align:'center'}); y+=12;
  P.setTextColor.apply(P, fg); P.setFontSize(10); P.setFont('helvetica','normal');
  P.text('Supervisor em piquete'+(d.tel? ' ('+d.tel+')' : '')+':', M, y+4); P.setFont('helvetica','bold'); P.text(d.piquete||'—', M+62, y+4);
  P.setFont('helvetica','normal'); P.text('Semana '+w[1], M+W, y+4, {align:'right'}); y+=8;
  /* cabeçalho dos dias e turnos */
  var xT=x0+wG+wL; P.setFontSize(8.5);
  DIAS.forEach(function(n, i){ var L=TURNOS.filter(function(t){ return t.d===i }), xi=xT+TURNOS.indexOf(L[0])*wT, wi=L.length*wT;
    P.setFillColor.apply(P, mistura(gp,.18)); P.rect(xi, y, wi, 10, 'F'); P.setDrawColor.apply(P, mu); P.rect(xi, y, wi, 10);
    P.setFont('helvetica','normal'); P.text(dmy(addDias(sexta,i)), xi+wi/2, y+4, {align:'center'}); P.setFont('helvetica','bold'); P.text(n.toUpperCase(), xi+wi/2, y+8.2, {align:'center'}) });
  y+=10; TURNOS.forEach(function(t, i){ var xi=xT+i*wT; P.setFillColor.apply(P, mu); P.rect(xi, y, wT, 5.5, 'F'); P.setTextColor(255,255,255); P.text(t.h, xi+wT/2, y+3.9, {align:'center'}) });
  P.setTextColor.apply(P, fg); y+=5.5;
  var LH=4.3, lh=LH, G=modelo(), alt=function(l){ return Math.max(6, Math.max.apply(null, TURNOS.map(function(t){ return celula(d, l+'|'+t.k).length }))*LH+1.8) };
  var hB=4.2, total=G.reduce(function(s,g){ return s+hB+g.l.reduce(function(a,l){ return a+alt(l) },0) },0)+12, esc2=Math.min(1, (210-M-y)/total);
  lh*=esc2; var fs=Math.max(6, 8.5*Math.min(1, esc2+.1));
  /* nome que não cabe na coluna: letra mais pequena (nunca em duas linhas, para caber no verde) */
  var cabe=function(t, max, f){ P.setFontSize(f); while(P.getTextWidth(t)>max && f>5){ f-=.3; P.setFontSize(f) } };
  G.forEach(function(g){ var cg=rgb(g.c||'--c-gp'), hb=hB*Math.max(esc2,.8), hg=g.l.reduce(function(a,l){ return a+alt(l)*esc2 },0);
    P.setFillColor.apply(P, cg); P.rect(x0, y, W, hb, 'F'); P.setTextColor(255,255,255); P.setFont('helvetica','bold'); P.setFontSize(7.5);
    P.text(g.s.toUpperCase(), x0+2, y+hb*.72); y+=hb;
    P.setFillColor.apply(P, cg); P.rect(x0, y, wG, hg, 'F');
    g.l.forEach(function(l){ var h=alt(l)*esc2;
      P.setFillColor.apply(P, mistura(cg,.12)); P.rect(x0+wG, y, wL, h, 'F'); P.setDrawColor.apply(P, li); P.rect(x0+wG, y, wL, h);
      P.setTextColor.apply(P, fg); P.setFont('helvetica','bold'); P.setFontSize(fs); P.text(l, x0+wG+2, y+Math.min(h/2+1.3, 4.4));
      TURNOS.forEach(function(t, i){ var xi=xT+i*wT; P.setDrawColor.apply(P, li); P.rect(xi, y, wT, h);
        celula(d, l+'|'+t.k).forEach(function(p, j){ var yy=y+1+j*lh;
          if(p.v){ P.setFillColor.apply(P, ok); P.rect(xi+.4, yy, wT-.8, lh, 'F'); P.setTextColor(255,255,255) } else P.setTextColor.apply(P, fg);
          P.setFont('helvetica', p.v?'bold':'normal'); cabe(p.n, wT-2, fs); P.text(p.n, xi+wT/2, yy+lh*.72, {align:'center'}); P.setFontSize(fs) }) });
      y+=h });
    P.setDrawColor.apply(P, mu); P.rect(x0, y-hg-hb, W, hg+hb) });
  /* observações */
  var ho=10; P.setFillColor.apply(P, mistura(mu,.15)); P.rect(x0, y, wG+wL, ho, 'F'); P.setDrawColor.apply(P, mu); P.rect(x0, y, W, ho);
  P.setTextColor.apply(P, fg); P.setFont('helvetica','bold'); P.setFontSize(8); P.text('Observações', x0+2, y+5.8);
  P.setFont('helvetica','normal'); P.setFontSize(7); TURNOS.forEach(function(t, i){ var v=(d.obs||{})[t.k]; if(v) P.text(P.splitTextToSize(v, wT-2).slice(0,3), xT+i*wT+1, y+3.2) });
  y+=ho+4; P.setFontSize(7.5); P.setTextColor.apply(P, mu);
  P.text((c.legenda? 'Verde: '+c.legenda+'   ·   ' : '')+'TT = trabalho temporário   ·   Gerado no FLOW em '+A.fdate(A.today? A.today() : ymd(new Date())), M, Math.min(y, 205));
  return {doc:P, nome:'Escala_fim_de_semana_W'+pad(w[1])+'_'+w[0]+'.pdf'} }

/* ---------- email: PDF em anexo e a escala no corpo ---------- */
function corpoHtml(sem){ var d=vista(sem)||{c:{}}, sexta=sextaDe(sem), c=cfg(), ok=hex(rgb('--st-good')), li=hex(rgb('--line')), gp=hex(rgb('--c-gp')),
    td='border:1px solid '+li+';padding:3px 6px;font:12px Arial,sans-serif;text-align:center;vertical-align:top';
  var h='<p style="font:14px Arial,sans-serif">Bom dia,<br>Segue a escala do fim de semana de '+esc(dmy(sexta))+' a '+esc(dmy(addDias(sexta,2)))+'.'+
    (d.piquete? '<br><b>Supervisor em piquete:</b> '+esc(d.piquete)+(d.tel? ' ('+esc(d.tel)+')' : '') : '')+'</p>'+
    '<table style="border-collapse:collapse"><tr><th style="'+td+'"></th>'+TURNOS.map(function(t){ return '<th style="'+td+';background:'+gp+';color:#fff">'+DIAS[t.d].slice(0,3)+' '+t.h+'</th>' }).join('')+'</tr>';
  modelo().forEach(function(g){ var cg=hex(rgb(g.c||'--c-gp')), tem=g.l.filter(function(l){ return TURNOS.some(function(t){ return celula(d, l+'|'+t.k).length }) });
    if(!tem.length) return;
    h+='<tr><td colspan="'+(TURNOS.length+1)+'" style="'+td+';text-align:left;background:'+cg+';color:#fff;font-weight:bold">'+esc(g.s)+'</td></tr>';
    tem.forEach(function(l){ h+='<tr><td style="'+td+';text-align:left;font-weight:bold">'+esc(l)+'</td>'+TURNOS.map(function(t){
      return '<td style="'+td+'">'+celula(d, l+'|'+t.k).map(function(p){ return p.v? '<span style="background:'+ok+';color:#fff;padding:0 3px">'+esc(p.n)+'</span>' : esc(p.n) }).join('<br>')+'</td>' }).join('')+'</tr>' }) });
  return h+'</table>'+(c.legenda? '<p style="font:12px Arial,sans-serif">Verde: '+esc(c.legenda)+'</p>' : '')+'<p style="font:12px Arial,sans-serif;color:#666">Enviado pelo FLOW · Gestão de produção › Escala de fim de semana</p>' }
function corpoTxt(sem){ var d=vista(sem)||{c:{}}, sexta=sextaDe(sem), L=['Escala do fim de semana de '+dmy(sexta)+' a '+dmy(addDias(sexta,2))+'.'];
  if(d.piquete) L.push('Supervisor em piquete: '+d.piquete+(d.tel? ' ('+d.tel+')' : ''));
  TURNOS.forEach(function(t){ var linhas=[]; modelo().forEach(function(g){ g.l.forEach(function(l){ var P=celula(d, l+'|'+t.k); if(P.length) linhas.push('  '+l+': '+P.map(function(p){ return p.n }).join(', ')) }) });
    if(linhas.length) L.push('', DIAS[t.d]+' '+t.h, linhas.join('\n')) });
  L.push('', 'A escala completa segue em PDF.'); return L.join('\n') }
async function enviar(sem, b){
  var c=cfg(), d=doc(sem); if(!d && padraoEsc()){ await gravar(sem, function(){}); d=doc(sem)||ULT[idDe(sem)] }
  if(!d || !Object.keys(d.c||{}).length){ A.toast('A escala está vazia.'); return }
  if(!(c.para||[]).length){ A.toast('Indique primeiro os destinatários em "Linhas e destinatários".'); return }
  if(!A.mail || !A.mail.ok()){ A.toast('O envio de emails não está configurado (Configuração › Email).'); return }
  var sexta=sextaDe(sem), w=semIso(sexta), novo=(d.envios||[]).length>0;
  if(!confirm((novo? 'Reenviar a escala alterada' : 'Enviar a escala')+' a '+c.para.length+' destinatário(s)'+((c.cc||[]).length? ' + '+c.cc.length+' em cc' : '')+'?')) return;
  b.disabled=true; var t0=b.textContent; b.textContent='A enviar…';
  try{
    var x=await pdf(sem), b64=x.doc.output('datauristring').split(',')[1];
    var assunto=(novo? '[Alteração] ' : '')+'Escala de fim de semana · Semana '+w[1]+' ('+dmy(addDias(sexta,1))+' e '+dmy(addDias(sexta,2))+')';
    await A.mail.send(c.para, c.cc||[], assunto, corpoTxt(sem), [{name:x.nome, mime:'application/pdf', b64:b64}], {html:corpoHtml(sem)});
    await gravar(sem, function(o){ o.envios=(o.envios||[]).concat([{em:new Date().toISOString(), por:quem(), para:c.para.length+(c.cc||[]).length}]) });
    if(!padraoEsc()) await guardarPadrao(Object.assign({semana:sem}, doc(sem)||ULT[idDe(sem)]||d)).catch(function(){});
    A.toast('Escala enviada.');
  }catch(e){ A.toast('Não foi possível enviar: '+(e&&e.message||e)) }
  b.disabled=false; b.textContent=t0 }

window.Escala={pdf:pdf, semDe:semDe, sextaDe:sextaDe};
})();
