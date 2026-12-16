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
   O modelo (linhas por setor), os destinatários e o texto da legenda ficam em escala/_config, que a supervisão altera.
   Pessoa em falta (sugestão do Valério, 14/12/2026): escrever "?" (ou "? ajudante") põe na célula um lugar a laranja {n:'Em falta…', f:1}, sem colaborador;
   o primeiro nome escrito depois nessa célula ocupa esse lugar e fica com o aspeto normal. Aparece a laranja no ecrã, no PDF e no email.
   Pesquisa de colaboradores: lista própria (não o datalist) que encontra o nome por qualquer palavra, sem acentos.
   Turno extra: além dos 7 turnos fixos, cada semana pode ter turnos extra {extras:[{k, d, h}]} (dia 0-2 = sexta a domingo), com os horários
   06h–14h, 14h–22h e 22h–06h sugeridos (ou outro). */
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
  {s:'Contracolagem', c:'--c-iob', l:['IOBOX']},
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
  A.list('escala').forEach(function(d){ Object.keys(d.c||{}).forEach(function(k){ (d.c[k]||[]).forEach(function(p){ if(p.n && !p.f) s[p.n]=1 }) }) });
  return Object.keys(s).sort(function(a,b){ return a.localeCompare(b,'pt') }) }
function quem(){ return S.names[S.uid]||S.email||'' }
/* turnos da semana: os fixos + os extra dessa semana, por dia e hora de início */
function turnos(d){ var X=((d&&d.extras)||[]).map(function(x){ return {k:x.k, d:+x.d, h:x.h, x:1} });
  return TURNOS.concat(X).sort(function(a,b){ return a.d-b.d || (parseInt(a.h,10)-parseInt(b.h,10)) }) }
var HORARIOS=['06-14h','14-22h','22-06h'];
function hTxt(h){ var m=/^(\d{1,2})-(\d{1,2})h$/.exec(h); return m? m[1]+'h–'+m[2]+'h' : h }
function eFalta(v){ return /^\s*(\?|falta\b|em falta\b)/i.test(v) }
function falta(v){ var nota=v.replace(/^\s*(\?|em falta|falta)\s*[:·-]?\s*/i,'').trim(); return {n:'Em falta'+(nota? ' · '+nota : ''), v:0, f:1} }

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
function grelha(d, ed, sexta){ var T=turnos(d);
  var cab1='<tr><th rowspan="2"></th>'+DIAS.map(function(n, i){ var span=T.filter(function(t){ return t.d===i }).length;
    return '<th colspan="'+span+'" class="es-dia">'+esc(dmy(addDias(sexta, i)))+'<br><b>'+esc(n)+'</b></th>' }).join('')+'</tr>';
  var cab2='<tr>'+T.map(function(t){ return '<th class="es-h'+(t.x?' x':'')+'">'+esc(t.h)+(t.x? ' <small>extra</small>'+(ed?'<button type="button" data-tx="'+esc(t.k)+'" aria-label="Tirar o turno extra" title="Tirar o turno extra">×</button>':'') : '')+'</th>' }).join('')+'</tr>';
  var corpo=modelo().map(function(g){ return '<tr class="es-g" style="--c:var('+esc(g.c||'--c-gp')+')"><th colspan="'+(T.length+1)+'">'+esc(g.s)+'</th></tr>'+g.l.map(function(l){
    return '<tr style="--c:var('+esc(g.c||'--c-gp')+')">'+
      '<th class="es-l">'+esc(l)+'</th>'+T.map(function(t){ var k=l+'|'+t.k, P=celula(d, k);
        return '<td data-k="'+esc(k)+'"'+(ed && E.sel===k? ' class="sel"' : '')+'>'+P.map(function(p, i){ return '<span class="es-p'+(p.f?' f':p.v?' v':'')+'"'+(ed? (p.f? ' data-falta title="Pessoa em falta: escreva o nome por baixo para preencher"' : ' data-v="'+i+'" draggable="true" title="Clique: pôr / tirar a verde · arraste para outra célula"') : '')+'>'+esc(p.n)+
          (ed?'<button type="button" data-x="'+i+'" aria-label="Tirar">×</button>':'')+'</span>' }).join('')+
          (ed?'<input class="es-in" autocomplete="off" placeholder="+ nome ou ?" aria-label="Acrescentar pessoa em '+esc(l)+' '+t.h+'">':'')+'</td>' }).join('')+'</tr>' }).join('') }).join('');
  var obs='<tr><th class="es-l">Observações</th>'+T.map(function(t){ var v=((d&&d.obs)||{})[t.k]||'';
    return '<td>'+(ed? '<textarea class="es-obs" data-o="'+t.k+'" rows="2">'+esc(v)+'</textarea>' : esc(v))+'</td>' }).join('')+'</tr>';
  return '<div class="tw"><table class="es-t"><thead>'+cab1+cab2+'</thead><tbody>'+corpo+obs+'</tbody></table></div>' }

function pessoasTotal(d){ var s={}; Object.keys((d&&d.c)||{}).forEach(function(k){ d.c[k].forEach(function(p){ if(!p.f) s[p.n]=1 }) }); return Object.keys(s).length }
function faltas(d){ var n=0; Object.keys((d&&d.c)||{}).forEach(function(k){ d.c[k].forEach(function(p){ if(p.f) n++ }) }); return n }

A.register('escala',{
  /* a coleção escala é lida à parte (ligar) e redesenha sozinha; das outras só interessam os utilizadores */
  deps:['utilizadores'],
  html:function(){
    if(!pode()) return A.head({c:C, mod:MOD, title:'Escala de fim de semana'})+'<div class="panel empty">A escala de fim de semana é preparada pela supervisão indicada pelo master. Recebe-a por email.</div>';
    ligar();
    var sem=E.sem||(E.sem=semDe(sextaAlvo())), sexta=sextaDe(sem), d=vista(sem), ed=pode(), c=cfg(), ult=(d&&d.envios||[]).slice(-1)[0];
    if(E.gerir && ed) return gerir();
    var nf=faltas(d), acts=(ed?'<button class="btn" id="esExtra">+ Turno extra</button><button class="btn" id="esCopia">Copiar a semana anterior</button><button class="btn ghost" id="esPad">Guardar como escala padrão</button><button class="btn ghost" id="esGerir">Linhas, destinatários e acessos</button>':'')+
      '<button class="btn" id="esPdf">PDF</button>'+(ed?'<button class="btn pri" id="esEnviar">Enviar a todos</button>':'');
    return A.head({c:C, mod:MOD, title:'Escala de fim de semana', p:'Quem trabalha em cada máquina e turno no fim de semana. '+(ed?'Em cada máquina e turno ponha <b>todas</b> as pessoas (ex.: colagem = operador + ajudantes), para a portaria saber quem está na fábrica: escreva parte do nome e escolha-o na lista (ou Enter), e continue a escrever o seguinte. Clique num nome para o pôr a verde. Falta alguém ou é preciso reforço? Escreva <b>?</b> (ou <b>? ajudante</b>): fica um lugar <span class="es-p f">a laranja</span> até escrever o nome. "Enviar a todos" gera o PDF e manda o email.':'Escala preparada pela supervisão.'), acts:acts})+
      '<div class="es-top panel"><div class="es-sem"><button class="btn sm" id="esAnt" aria-label="Semana anterior">‹</button><input type="week" id="esSem" value="'+esc(sem)+'"><button class="btn sm" id="esSeg" aria-label="Semana seguinte">›</button>'+
        '<span class="small muted">Sexta '+esc(dmy(sexta))+' a domingo '+esc(dmy(addDias(sexta,2)))+'</span></div>'+
        '<label class="es-piq">Supervisor em piquete <input id="esPiq" value="'+esc((d&&d.piquete)||'')+'" list="esNomes"'+(ed?'':' disabled')+'></label>'+
        '<label class="es-piq">Telefone <input id="esTel" value="'+esc((d&&d.tel)||c.tel||'')+'" inputmode="tel"'+(ed?'':' disabled')+'></label>'+
        '<span class="small muted">'+(d&&d._padrao? '<b>Escala padrão</b> (ainda sem alterações nesta semana) · ' : '')+(d? pessoasTotal(d)+' pessoas' : 'Ainda sem escala')+(nf? ' · <b class="warn-t">'+nf+' em falta</b>' : '')+(ult? ' · enviada a '+esc(A.fdate(ult.em.slice(0,10)))+' '+esc(ult.em.slice(11,16))+' por '+esc(ult.por||'') : '')+
        (d&&ult&&d.alteradoEm>ult.em? ' · <b class="warn-t">alterada depois do envio</b>' : '')+'</span></div>'+
      '<datalist id="esNomes">'+nomes().map(function(n){ return '<option value="'+esc(n)+'">' }).join('')+'</datalist>'+
      (ed? '<div class="es-pal panel" id="esPal">'+palHtml(d)+'</div>' : '')+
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
    q('esPiq').onchange=function(){ var v=this.value.trim(); gravar(sem, function(o){ o.piquete=v }).catch(erro) };
    q('esTel').onchange=function(){ var v=this.value.trim(); gravar(sem, function(o){ o.tel=v }).catch(erro) };
    r.querySelectorAll('.es-in').forEach(function(inp){ var k=inp.closest('td').dataset.k;
      var juntar=function(){ var V=inp.value.split(/[,;\n]+/).map(function(x){ return x.trim().replace(/\s+/g,' ') }).filter(Boolean); if(!V.length) return; inp.value=''; E.foco=k; E.txt=null; juntarEm(sem, k, V, erro) };
      autoc(inp, juntar);
      /* depois de gravar o ecrã é redesenhado: o cursor volta à mesma célula (com o que estava escrito) para escrever logo a pessoa seguinte */
      inp.onfocus=function(){ E.foco=k; if(E.sel!==k){ E.sel=k; marcaSel(r) } };
      inp.addEventListener('input', function(){ E.txt={k:k, v:inp.value} });
      /* sair da célula (Tab, clique) só grava se o texto for exatamente um nome conhecido; meio nome nunca entra sozinho (João, 16/12/2026) */
      inp.onblur=function(){ var v=inp.value.trim(), ex=v && !eFalta(v) && nomes().filter(function(n){ return nrm(n)===nrm(v) })[0];
        if(ex){ inp.value=ex; juntar() }
        setTimeout(function(){ var a=document.activeElement; if(!a || !a.classList || !a.classList.contains('es-in')){ E.foco=null; E.txt=null } }, 0) };
      var kd=inp.onkeydown; inp.onkeydown=function(e){ if(kd && kd(e)===false) return; if(e.key==='Enter'){ e.preventDefault(); juntar() } } });
    if(E.foco){ var fi=r.querySelector('td[data-k="'+E.foco.replace(/"/g,'\\"')+'"] .es-in');
      if(fi){ fi.focus(); if(E.txt && E.txt.k===E.foco && E.txt.v && !fi.value){ fi.value=E.txt.v; fi.setSelectionRange(fi.value.length, fi.value.length); fi.dispatchEvent(new Event('input')) } } }
    /* célula escolhida (clique no espaço livre), largar nomes arrastados, barra das pessoas habituais */
    r.querySelectorAll('.es-t td[data-k]').forEach(function(td){ var k=td.dataset.k;
      td.addEventListener('click', function(e){ if(e.target.closest('button,.es-p,input')) return; var i=td.querySelector('.es-in'); if(i) i.focus() });
      td.addEventListener('dragover', function(e){ e.preventDefault(); td.classList.add('drop') });
      td.addEventListener('dragleave', function(){ td.classList.remove('drop') });
      td.addEventListener('drop', function(e){ e.preventDefault(); td.classList.remove('drop'); var x=null; try{ x=JSON.parse(e.dataTransfer.getData('text/x-escala')||'null') }catch(_){}
        if(!x || !x.n) return; E.sel=k; if(x.de){ if(x.de!==k) moverPara(sem, x.de, x.i, k, erro) } else juntarEm(sem, k, [x.n], erro) }) });
    r.querySelectorAll('.es-p[data-v]').forEach(function(s){ s.addEventListener('dragstart', function(e){ var k=s.closest('td').dataset.k, i=+s.dataset.v, p=celula(vista(sem), k)[i]; if(!p) return;
      e.dataTransfer.setData('text/x-escala', JSON.stringify({n:p.n, de:k, i:i})); e.dataTransfer.effectAllowed='move' }) });
    var pal=q('esPal'); if(pal){
      pal.onclick=function(e){ var b=e.target.closest('[data-n]'); if(!b || b.disabled) return; if(!E.sel){ A.toast('Clique primeiro numa célula da grelha.'); return } E.foco=E.sel; juntarEm(sem, E.sel, [b.dataset.n], erro) };
      pal.addEventListener('dragstart', function(e){ var b=e.target.closest('[data-n]'); if(b){ e.dataTransfer.setData('text/x-escala', JSON.stringify({n:b.dataset.n})); e.dataTransfer.effectAllowed='copy' } }) }
    r.querySelectorAll('.es-p[data-v]').forEach(function(s){ var k=s.closest('td').dataset.k, i=+s.dataset.v;
      s.onclick=function(e){ if(e.target.closest('[data-x]')) return;
        gravar(sem, function(o){ o.c=Object.assign({}, o.c); var L=(o.c[k]||[]).map(function(p){ return Object.assign({}, p) }); if(L[i]) L[i].v=L[i].v? 0 : 1; o.c[k]=L }).catch(erro) } });
    r.querySelectorAll('.es-p[data-falta]').forEach(function(s){ s.onclick=function(e){ if(e.target.closest('[data-x]')) return; var i=s.closest('td').querySelector('.es-in'); if(i) i.focus() } });
    r.querySelectorAll('[data-tx]').forEach(function(b){ b.onclick=function(){ var k=b.dataset.tx, d=vista(sem), tem=Object.keys((d&&d.c)||{}).some(function(c){ return c.split('|').pop()===k && d.c[c].length });
      if(tem && !confirm('Tirar este turno extra e as pessoas que tem?')) return;
      gravar(sem, function(o){ o.extras=(o.extras||[]).filter(function(x){ return x.k!==k }); o.c=Object.assign({}, o.c); Object.keys(o.c).forEach(function(c){ if(c.split('|').pop()===k) delete o.c[c] }); if(o.obs){ o.obs=Object.assign({}, o.obs); delete o.obs[k] } }).catch(erro) } });
    q('esExtra').onclick=function(){ turnoExtra(sem, erro) };
    r.querySelectorAll('[data-x]').forEach(function(b){ var k=b.closest('td').dataset.k, i=+b.dataset.x;
      b.onclick=function(){ gravar(sem, function(o){ o.c=Object.assign({}, o.c); var L=(o.c[k]||[]).slice(); L.splice(i,1); if(L.length) o.c[k]=L; else delete o.c[k] }).catch(erro) } });
    r.querySelectorAll('.es-obs').forEach(function(t){ t.onchange=function(){ var v=t.value.trim(), k=t.dataset.o; gravar(sem, function(o){ o.obs=Object.assign({}, o.obs); o.obs[k]=v }).catch(erro) } });
    q('esCopia').onclick=function(){ var ant=doc(semDe(addDias(sextaDe(sem),-7)));
      if(!ant || !Object.keys(ant.c||{}).length){ A.toast('A semana anterior não tem escala.'); return }
      var atual=doc(sem); if(atual && Object.keys(atual.c||{}).length && !confirm('Esta semana já tem pessoas. Substituir pela escala da semana anterior?')) return;
      gravar(sem, function(o){ o.c=JSON.parse(JSON.stringify(ant.c)); o.extras=JSON.parse(JSON.stringify(ant.extras||[])); Object.keys(o.c).forEach(function(k){ o.c[k].forEach(function(p){ p.v=0 }) }); o.piquete=o.piquete||''; o.tel=o.tel||ant.tel||'' })
        .then(function(){ A.toast('Escala copiada. Ajuste o que mudou e marque a verde.') }).catch(erro) };
    q('esEnviar').onclick=function(){ enviar(sem, this) };
    q('esPad').onclick=function(){ var d=vista(sem); if(!d || !pessoasTotal(d)){ A.toast('A escala está vazia.'); return }
      if(padraoEsc() && !confirm('Substituir a escala padrão por esta?')) return;
      guardarPadrao(Object.assign({semana:sem}, d)).then(function(){ A.toast('Escala padrão gravada: as semanas sem escala começam assim.') }).catch(erro) };
  }
});

/* ---------- pessoas habituais (João, 16/12/2026): barra por cima da grelha para clicar ou arrastar, em vez de escrever ----------
   Com uma célula escolhida: as pessoas mais escaladas nessa máquina (mais peso no mesmo turno), de todas as escalas gravadas e da padrão.
   Quem já está noutra máquina nesse turno fica a cinzento (não pode estar em dois sítios). Sem célula: as pessoas mais escaladas. */
function habituais(){ var F={}, conta=function(c){ Object.keys(c||{}).forEach(function(k){ var p=k.split('|'), l=p[0], t=p[1];
    (c[k]||[]).forEach(function(o){ if(!o.n || o.f) return; var a=F[l]=F[l]||{}, x=a[o.n]=a[o.n]||{n:0, t:{}}; x.n++; x.t[t]=(x.t[t]||0)+1 }) }) };
  A.list('escala').forEach(function(x){ if(x.id!=='_config') conta(x.c) }); var P=padraoEsc(); if(P) conta(P.c); return F }
function pessoa(n){ return nrm(n).trim().split(' ').length>=2 }
function chip(n, oc){ var num=A.opNumDe && A.opNumDe(n);
  return '<button type="button" class="es-ch'+(oc?' oc':'')+'" data-n="'+esc(n)+'"'+(oc? ' disabled title="'+esc(oc)+'"' : ' draggable="true" title="Clique: pôr na célula escolhida · ou arraste"')+'>'+esc(n)+(num? '<small>'+esc(num)+'</small>' : '')+'</button>' }
function palHtml(d){ var F=habituais(), k=E.sel;
  if(k){ var p=k.split('|'), l=p[0], t=p[1], noTurno={}, tt=turnos(d).filter(function(x){ return x.k===t })[0]||{};
    Object.keys((d&&d.c)||{}).forEach(function(c){ if(c.split('|')[1]!==t) return; d.c[c].forEach(function(o){ if(!o.f) noTurno[o.n]=c.split('|')[0] }) });
    var L=Object.keys(F[l]||{}).filter(pessoa).map(function(n){ var o=F[l][n]; return {n:n, s:o.n+2*(o.t[t]||0)} }).sort(function(a,b){ return b.s-a.s || a.n.localeCompare(b.n,'pt') }).slice(0,16);
    return '<div class="es-palh"><b>'+esc(l)+'</b> · '+esc(DIAS[tt.d]||'')+' '+esc(hTxt(tt.h||''))+' <span class="small muted">Pessoas habituais nesta máquina: clique para pôr na célula escolhida, ou arraste para outra.</span></div>'+
      (L.length? '<div class="es-chips">'+L.map(function(x){ var oc=noTurno[x.n]; return chip(x.n, oc? (oc===l? 'Já está nesta célula' : 'Já está em '+oc+' neste turno') : '') }).join('')+'</div>'
        : '<div class="small muted">Ainda sem histórico nesta máquina: escreva o nome na célula.</div>') }
  var tot={}; Object.keys(F).forEach(function(l){ Object.keys(F[l]).forEach(function(n){ tot[n]=(tot[n]||0)+F[l][n].n }) });
  var G=Object.keys(tot).filter(pessoa).sort(function(a,b){ return tot[b]-tot[a] || a.localeCompare(b,'pt') }).slice(0,20);
  return '<div class="es-palh"><span class="small muted">Clique numa célula para ver as pessoas habituais dessa máquina. Pode arrastar um nome daqui para a grelha, ou de uma célula para outra.</span></div>'+
    (G.length? '<div class="es-chips">'+G.map(function(n){ return chip(n, '') }).join('')+'</div>' : '') }
/* acrescentar nomes a uma célula: "?" = lugar em falta; um nome ocupa o primeiro lugar em falta */
function juntarEm(sem, k, V, erro){ return gravar(sem, function(o){ o.c=Object.assign({}, o.c); var L=(o.c[k]||[]).slice();
  V.forEach(function(v){ if(eFalta(v)){ L.push(falta(v)); return } if(L.some(function(p){ return p.n===v && !p.f })) return;
    var i=L.findIndex(function(p){ return p.f }); if(i>=0) L[i]={n:v, v:0}; else L.push({n:v, v:0}) }); o.c[k]=L }).catch(erro) }
/* arrastar uma pessoa de uma célula para outra (mantém o verde) */
function moverPara(sem, de, i, para, erro){ return gravar(sem, function(o){ o.c=Object.assign({}, o.c); var L1=(o.c[de]||[]).slice(), p=L1[i]; if(!p) return;
  L1.splice(i,1); if(L1.length) o.c[de]=L1; else delete o.c[de];
  var L2=(o.c[para]||[]).slice(); if(!L2.some(function(x){ return x.n===p.n && !x.f })){ var j=L2.findIndex(function(x){ return x.f }); if(j>=0) L2[j]=p; else L2.push(p) } o.c[para]=L2 }).catch(erro) }
function marcaSel(r){ r.querySelectorAll('.es-t td.sel').forEach(function(t){ t.classList.remove('sel') });
  if(E.sel){ var td=r.querySelector('td[data-k="'+E.sel.replace(/"/g,'\\"')+'"]'); if(td) td.classList.add('sel') }
  var pal=r.querySelector('#esPal'); if(pal) pal.innerHTML=palHtml(vista(E.sem)) }


/* ---------- pesquisa de colaboradores: lista por baixo da célula, por qualquer parte do nome ---------- */
function procura(q){ var t=nrm(q).trim().split(' ').filter(Boolean); if(!t.length) return [];
  return nomes().filter(function(n){ var m=nrm(n); return t.every(function(w){ return m.indexOf(' '+w)>=0 }) }).slice(0, 8) }
function autoc(inp, juntar){ var box=null, L=[], ativo=-1;
  var fechar=function(){ if(box){ box.remove(); box=null } ativo=-1 };
  var escolher=function(i){ var v=inp.value; if(i===L.length) inp.value='? '+(v.replace(/^\s*\?\s*/,'')); else inp.value=L[i]; fechar(); juntar() };
  var desenhar=function(){ var v=inp.value.trim(); L=eFalta(v)? [] : procura(v); if(!v){ fechar(); return }
    if(!box){ box=document.createElement('div'); box.className='es-ac'; box.setAttribute('role','listbox'); inp.parentNode.appendChild(box) }
    box.innerHTML=L.map(function(n, i){ return '<div role="option" data-i="'+i+'"'+(i===ativo?' class="on"':'')+'>'+esc(n)+(A.opNumDe && A.opNumDe(n)? '<small>– '+esc(A.opNumDe(n))+'</small>' : '')+'</div>' }).join('')+
      '<div role="option" data-i="'+L.length+'" class="es-acf'+(ativo===L.length?' on':'')+'">Assinalar em falta (laranja)'+(v && !eFalta(v)? ': '+esc(v) : '')+'</div>';
    box.querySelectorAll('[data-i]').forEach(function(o){ o.onmousedown=function(e){ e.preventDefault(); escolher(+o.dataset.i) } }) };
  inp.addEventListener('input', function(){ ativo=-1; desenhar() });
  inp.addEventListener('blur', function(){ setTimeout(fechar, 150) });
  inp.onkeydown=function(e){ if(!box) return;
    if(e.key==='ArrowDown' || e.key==='ArrowUp'){ e.preventDefault(); var n=L.length+1; ativo=(ativo+(e.key==='ArrowDown'?1:-1)+n)%n; desenhar(); return false }
    if(e.key==='Escape'){ fechar(); return false }
    if(e.key==='Enter' && ativo>=0){ e.preventDefault(); escolher(ativo); return false } } }

/* ---------- turno extra (horários sugeridos) ---------- */
function turnoExtra(sem, erro){ var sel={d:1, h:'06-14h'};
  A.showModal('<h2>Turno extra</h2><p class="muted" style="margin:0">Acrescenta uma coluna a esta semana (ex.: sexta de manhã).</p>'+
    '<div class="hx-l">Dia</div><div class="hx-row">'+DIAS.map(function(n, i){ return '<button type="button" class="hx-c'+(i===sel.d?' on':'')+'" data-xd="'+i+'">'+n+'</button>' }).join('')+'</div>'+
    '<div class="hx-l">Horário</div><div class="hx-row">'+HORARIOS.map(function(h){ return '<button type="button" class="hx-c'+(h===sel.h?' on':'')+'" data-eh="'+h+'">'+hTxt(h)+'</button>' }).join('')+
      '<input id="esXo" class="hx-num" placeholder="outro (ex.: 08-17h)" style="width:150px"></div>'+
    '<div class="foot"><span class="err" id="esXe"></span><button class="btn" id="esXx">Cancelar</button><button class="btn primary" id="esXok">Acrescentar</button></div>',
  function(){ var $=A.$;
    document.querySelectorAll('[data-xd]').forEach(function(b){ b.onclick=function(){ sel.d=+b.dataset.xd; document.querySelectorAll('[data-xd]').forEach(function(x){ x.classList.toggle('on', x===b) }) } });
    document.querySelectorAll('[data-eh]').forEach(function(b){ b.onclick=function(){ sel.h=b.dataset.eh; $('esXo').value=''; document.querySelectorAll('[data-eh]').forEach(function(x){ x.classList.toggle('on', x===b) }) } });
    $('esXo').oninput=function(){ document.querySelectorAll('[data-eh]').forEach(function(x){ x.classList.remove('on') }) };
    $('esXx').onclick=A.closeModal;
    $('esXok').onclick=function(){ var o=$('esXo').value.trim(), h=sel.h;
      if(o){ var m=/^(\d{1,2})\s*h?\s*[-–a]\s*(\d{1,2})\s*h?$/i.exec(o); if(!m){ $('esXe').textContent='Escreva o horário como 08-17h.'; return } h=pad(+m[1])+'-'+pad(+m[2])+'h' }
      if(turnos(vista(sem)).some(function(t){ return t.d===sel.d && t.h===h })){ $('esXe').textContent='Esse turno já está na escala.'; return }
      A.closeModal(); gravar(sem, function(x){ x.extras=(x.extras||[]).concat([{k:'x'+Date.now().toString(36), d:sel.d, h:h}]) }).catch(erro) } }) }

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
  var gp=rgb('--c-gp'), fg=rgb('--fg'), mu=rgb('--muted'), li=rgb('--line'), ok=rgb('--st-good'), lj=rgb('--st-warn'), T=turnos(d);
  var x0=M, wG=2.5, wL=30, wT=(W-wG-wL)/T.length, y=M;
  P.setFillColor.apply(P, gp); P.rect(M, y, W, 9, 'F'); P.setTextColor(255,255,255); P.setFont('helvetica','bold'); P.setFontSize(13);
  P.text('GESTÃO DE EQUIPAS FIM DE SEMANA · '+w[0], M+W/2, y+6.2, {align:'center'}); y+=12;
  P.setTextColor.apply(P, fg); P.setFontSize(10); P.setFont('helvetica','normal');
  P.text('Supervisor em piquete'+(d.tel? ' ('+d.tel+')' : '')+':', M, y+4); P.setFont('helvetica','bold'); P.text(d.piquete||'—', M+62, y+4);
  P.setFont('helvetica','normal'); P.text('Semana '+w[1], M+W, y+4, {align:'right'}); y+=8;
  /* cabeçalho dos dias e turnos */
  var xT=x0+wG+wL; P.setFontSize(8.5);
  DIAS.forEach(function(n, i){ var L=T.filter(function(t){ return t.d===i }), xi=xT+T.indexOf(L[0])*wT, wi=L.length*wT;
    P.setFillColor.apply(P, mistura(gp,.18)); P.rect(xi, y, wi, 10, 'F'); P.setDrawColor.apply(P, mu); P.rect(xi, y, wi, 10);
    P.setFont('helvetica','normal'); P.text(dmy(addDias(sexta,i)), xi+wi/2, y+4, {align:'center'}); P.setFont('helvetica','bold'); P.text(n.toUpperCase(), xi+wi/2, y+8.2, {align:'center'}) });
  y+=10; T.forEach(function(t, i){ var xi=xT+i*wT; P.setFillColor.apply(P, t.x? lj : mu); P.rect(xi, y, wT, 5.5, 'F'); if(t.x) P.setTextColor.apply(P, fg); else P.setTextColor(255,255,255); P.text(t.h+(t.x?' (extra)':''), xi+wT/2, y+3.9, {align:'center'}) });
  P.setTextColor.apply(P, fg); y+=5.5;
  var LH=4.3, lh=LH, G=modelo(), alt=function(l){ return Math.max(6, Math.max.apply(null, T.map(function(t){ return celula(d, l+'|'+t.k).length }))*LH+1.8) };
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
      T.forEach(function(t, i){ var xi=xT+i*wT; P.setDrawColor.apply(P, li); P.rect(xi, y, wT, h);
        celula(d, l+'|'+t.k).forEach(function(p, j){ var yy=y+1+j*lh;
          if(p.f){ P.setFillColor.apply(P, lj); P.rect(xi+.4, yy, wT-.8, lh, 'F'); P.setTextColor.apply(P, fg) }
          else if(p.v){ P.setFillColor.apply(P, ok); P.rect(xi+.4, yy, wT-.8, lh, 'F'); P.setTextColor(255,255,255) } else P.setTextColor.apply(P, fg);
          P.setFont('helvetica', p.v||p.f?'bold':'normal'); cabe(p.n, wT-2, fs); P.text(p.n, xi+wT/2, yy+lh*.72, {align:'center'}); P.setFontSize(fs) }) });
      y+=h });
    P.setDrawColor.apply(P, mu); P.rect(x0, y-hg-hb, W, hg+hb) });
  /* observações */
  var ho=10; P.setFillColor.apply(P, mistura(mu,.15)); P.rect(x0, y, wG+wL, ho, 'F'); P.setDrawColor.apply(P, mu); P.rect(x0, y, W, ho);
  P.setTextColor.apply(P, fg); P.setFont('helvetica','bold'); P.setFontSize(8); P.text('Observações', x0+2, y+5.8);
  P.setFont('helvetica','normal'); P.setFontSize(7); T.forEach(function(t, i){ var v=(d.obs||{})[t.k]; if(v) P.text(P.splitTextToSize(v, wT-2).slice(0,3), xT+i*wT+1, y+3.2) });
  y+=ho+4; P.setFontSize(7.5); P.setTextColor.apply(P, mu);
  P.text((c.legenda? 'Verde: '+c.legenda+'   ·   ' : '')+(faltas(d)? 'Laranja: pessoa em falta / reforço por preencher   ·   ' : '')+'TT = trabalho temporário   ·   Gerado no FLOW em '+A.fdate(A.today? A.today() : ymd(new Date())), M, Math.min(y, 205));
  return {doc:P, nome:'Escala_fim_de_semana_W'+pad(w[1])+'_'+w[0]+'.pdf'} }

/* ---------- email: PDF em anexo e a escala no corpo ---------- */
function corpoHtml(sem){ var d=vista(sem)||{c:{}}, sexta=sextaDe(sem), c=cfg(), T=turnos(d), lj=hex(rgb('--st-warn')), ok=hex(rgb('--st-good')), li=hex(rgb('--line')), gp=hex(rgb('--c-gp')),
    td='border:1px solid '+li+';padding:3px 6px;font:12px Arial,sans-serif;text-align:center;vertical-align:top';
  var h='<p style="font:14px Arial,sans-serif">Bom dia,<br>Segue a escala do fim de semana de '+esc(dmy(sexta))+' a '+esc(dmy(addDias(sexta,2)))+'.'+
    (d.piquete? '<br><b>Supervisor em piquete:</b> '+esc(d.piquete)+(d.tel? ' ('+esc(d.tel)+')' : '') : '')+'</p>'+
    '<table style="border-collapse:collapse"><tr><th style="'+td+'"></th>'+T.map(function(t){ return '<th style="'+td+';background:'+(t.x? lj+';color:#000' : gp+';color:#fff')+'">'+DIAS[t.d].slice(0,3)+' '+t.h+(t.x?' (extra)':'')+'</th>' }).join('')+'</tr>';
  modelo().forEach(function(g){ var cg=hex(rgb(g.c||'--c-gp')), tem=g.l.filter(function(l){ return T.some(function(t){ return celula(d, l+'|'+t.k).length }) });
    if(!tem.length) return;
    h+='<tr><td colspan="'+(T.length+1)+'" style="'+td+';text-align:left;background:'+cg+';color:#fff;font-weight:bold">'+esc(g.s)+'</td></tr>';
    tem.forEach(function(l){ h+='<tr><td style="'+td+';text-align:left;font-weight:bold">'+esc(l)+'</td>'+T.map(function(t){
      return '<td style="'+td+'">'+celula(d, l+'|'+t.k).map(function(p){ return p.f? '<span style="background:'+lj+';color:#000;padding:0 3px;font-weight:bold">'+esc(p.n)+'</span>' : p.v? '<span style="background:'+ok+';color:#fff;padding:0 3px">'+esc(p.n)+'</span>' : esc(p.n) }).join('<br>')+'</td>' }).join('')+'</tr>' }) });
  return h+'</table>'+(c.legenda? '<p style="font:12px Arial,sans-serif">Verde: '+esc(c.legenda)+'</p>' : '')+(faltas(d)? '<p style="font:12px Arial,sans-serif">Laranja: pessoa em falta / reforço por preencher.</p>' : '')+'<p style="font:12px Arial,sans-serif;color:#666">Enviado pelo FLOW · Gestão de produção › Escala de fim de semana</p>' }
function corpoTxt(sem){ var d=vista(sem)||{c:{}}, sexta=sextaDe(sem), L=['Escala do fim de semana de '+dmy(sexta)+' a '+dmy(addDias(sexta,2))+'.'];
  if(d.piquete) L.push('Supervisor em piquete: '+d.piquete+(d.tel? ' ('+d.tel+')' : ''));
  turnos(d).forEach(function(t){ var linhas=[]; modelo().forEach(function(g){ g.l.forEach(function(l){ var P=celula(d, l+'|'+t.k); if(P.length) linhas.push('  '+l+': '+P.map(function(p){ return p.f? '['+p.n.toUpperCase()+']' : p.n }).join(', ')) }) });
    if(linhas.length) L.push('', DIAS[t.d]+' '+t.h+(t.x?' (extra)':''), linhas.join('\n')) });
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
