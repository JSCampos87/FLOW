/* Segurança: comunicados de risco, acidentes de trabalho e PDCA de segurança (todas as ações, de todas as origens).
   Coleções: seg_riscos, seg_acoes (PDCA), seg_acidentes (dados de saúde: só supervisores+ e permissão "seguranca", ver firestore.rules).
   Comunicado de risco: Por validar → (supervisor valida, escolhe o responsável e envia o email com o PDF) → Atribuído →
     o responsável aceita (propõe a ação e a semana de fim: entra no PDCA) ou contesta (passa a outra pessoa) → Aceite → Fechado quando as ações estão realizadas.
   Acidente: notificação (anexo 1 do grupo, 4 horas) → investigação (5 dias) com medidas sugeridas → medidas no PDCA, com aviso a cada responsável.
   PDCA: as datas mudam-se com motivo (fica o histórico); atrasadas a vermelho; o sino avisa cada responsável das suas ações.
   Configuração (config/seguranca): cc dos comunicados, lista "Enviar a" do grupo, horas trabalhadas por ano (índices). */
(function(){
var A=App, S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, fdate=A.fdate, Seg=window.Seg;
var C='var(--c-seg)', MOD='Segurança';
var AREAS=['Impressoras','Corte e vinco','Colagem','Embalamento / paletização','Contracolagem','Onduladora','Volteador','IOBOX','Armazém de matéria-prima','Armazém de produto acabado','Instalações gerais','Manutenção','Administrativo','Outra'];
var ORIGENS=['Comunicado de risco','Acidente com baixa','Acidente sem baixa','Incidente','Acidente in itinere','EPH positivo','EPH negativo','EPH Safety Talk','Comité de segurança','Plano de prevenção','Outra'];
var PRIOR=['Trivial','Tolerável','Moderado','Importante','Intolerável'];
var ESTADOS_AC=['Pendente','Em curso','Realizado'];
var ASSIST=['Sem assistência','Primeiros socorros na empresa','Centro de saúde','Hospital'];

/* ---------- utilidades ---------- */
function eu(){ return S.names[S.uid]||'' }
function users(){ return A.list('utilizadores').filter(function(u){ return u.email && u.nivel && u.nivel!=='pendente' && u.nivel!=='posto' }).sort(function(a,b){ return String(a.nome||a.email).localeCompare(String(b.nome||b.email)) }) }
function userDe(uid){ return A.list('utilizadores').filter(function(u){ return u.id===uid })[0] }
function nomeU(u){ return u? (u.nome||String(u.email).split('@')[0]) : '' }
/* responsáveis: utilizadores do FLOW e, a seguir, as pessoas do mestre (operadores) que ainda não têm conta (pedido do João, 21/12/2026).
   id: o uid do utilizador, ou "op:<id>" para quem só está no mestre (pode não ter email). */
function pessoas(){ var us=users(), L=us.map(function(u){ return {id:u.id, uid:u.id, nome:nomeU(u), email:u.email} });
  A.operadores().forEach(function(o){ if(!o.nome || us.some(function(u){ return temNome(u.nome, o.nome) || temNome(o.nome, u.nome) })) return;
    L.push({id:'op:'+o.id, uid:'', nome:o.nome, email:o.email||'', numero:o.numero||''}) });
  var ja=function(n){ return L.some(function(p){ return temNome(p.nome, n) || temNome(n, p.nome) }) };
  /* contas do FLOW ainda por aprovar e nomes já usados como responsáveis no PDCA (ex.: «Jorge Guedes / João Campos») */
  A.list('utilizadores').forEach(function(u){ var n=nomeU(u); if(n && u.nivel!=='posto' && !ja(n)) L.push({id:u.id, uid:u.id, nome:n, email:u.email||''}) });
  acoes().forEach(function(a){ String(a.responsavel||'').split(/\s*[\/;,]\s*|\s+e\s+/).forEach(function(n){ n=n.trim(); if(n.length>3 && /\s/.test(n) && !ja(n)) L.push({id:'n:'+A.norm(n), uid:'', nome:n, email:''}) }) });
  return L.sort(function(a,b){ return a.nome.localeCompare(b.nome) }) }
/* pessoa escrita à mão (não está em nenhuma lista) */
function pessoaOutra(nome, email){ nome=String(nome||'').trim(); if(!nome) return null; var p=pessoas().filter(function(x){ return A.norm(x.nome)===A.norm(nome) })[0];
  return p? Object.assign({}, p, email? {email:email} : {}) : {id:'n:'+A.norm(nome), uid:'', nome:nome, email:String(email||'').trim()} }
function pessoaDe(id){ return pessoas().filter(function(p){ return p.id===id })[0] }
function opPessoa(p){ return [p.id, p.nome+(p.numero?' – '+p.numero:'')+' · '+(p.email||(p.uid?'sem email':'sem conta no FLOW'))] }
function dlPessoas(box){ if($('segUsers')) return; var dl=document.createElement('datalist'); dl.id='segUsers'; dl.innerHTML=pessoas().map(function(p){ return '<option value="'+esc(p.nome)+'">' }).join(''); box.appendChild(dl) }
function gestor(){ return S.nivel==='master' || A.can('seguranca') || (!S.nivel && S.admin) }
function supervisor(){ return gestor() || (S.nivel && (A.NIVEL_R[S.nivel]||0)>=2 && S.nivel!=='diretor') }
function veAcidentes(){ return gestor() || (S.nivel && (A.NIVEL_R[S.nivel]||0)>=2) || (!S.nivel && S.admin) }
/* uma ação é minha quando tem o meu uid ou o meu nome (o PDCA antigo só tem nomes, ex.: "Jorge Guedes / João Campos") */
function temNome(txt, nome){ if(!txt||!nome) return false; var t=A.norm(txt), p=A.norm(nome).split(' ').filter(Boolean); if(!p.length) return false;
  return t.indexOf(p.join(' '))>=0 || (p.length>1 && t.indexOf(p[0]+' '+p[p.length-1])>=0) }
function minha(a){ return (a.respUids||[]).indexOf(S.uid)>=0 || temNome(a.responsavel, eu()) }
function uidsDe(txt){ return users().filter(function(u){ return temNome(txt, u.nome) }).map(function(u){ return u.id }) }
function cfg(){ var c=A.cfg('seguranca')||{}; return {cc:c.cc||ccDef(), enviarA:c.enviarA||Seg.ENVIAR_DEF, horas:c.horas||{}, ccAcid:c.ccAcid||''} }
Seg.cfg=cfg;
/* por omissão: João Campos e Janete em cc dos comunicados */
function ccDef(){ return users().filter(function(u){ return /^jo[aã]o campos/i.test(u.nome||'') || /janet/i.test(u.nome||'') }).map(function(u){ return u.email }).join(', ') }
function lista(v){ return String(v||'').split(/[\s,;]+/).map(function(x){ return x.trim() }).filter(Boolean) }
function link(h){ return location.origin+location.pathname+'#'+h }
/* semanas ISO: input type=week "2026-W51" ↔ sexta-feira dessa semana */
function semanaDe(d){ var x=new Date(Date.UTC(+d.slice(0,4),+d.slice(5,7)-1,+d.slice(8,10))), dia=x.getUTCDay()||7; x.setUTCDate(x.getUTCDate()+4-dia); var a=x.getUTCFullYear(), s=Math.ceil(((x-Date.UTC(a,0,1))/864e5+1)/7); return a+'-W'+('0'+s).slice(-2) }
function dataDaSemana(w){ var m=/^(\d{4})-W(\d{2})$/.exec(w||''); if(!m) return ''; var j=new Date(Date.UTC(+m[1],0,4)), dia=j.getUTCDay()||7; j.setUTCDate(j.getUTCDate()-dia+1+(+m[2]-1)*7+4); return j.toISOString().slice(0,10) }
function semCurta(d){ return d? 'S'+semanaDe(d).slice(-2)+' · '+fdate(d) : '–' }
function somaDias(d,n){ var x=new Date(d+'T12:00:00Z'); x.setUTCDate(x.getUTCDate()+n); return x.toISOString().slice(0,10) }
function prox(col, pref){ var ano=A.today().slice(0,4), re=new RegExp('^'+pref+'-'+ano+'-(\\d+)$'), mx=0; A.list(col).forEach(function(r){ var m=re.exec(r.numero||''); if(m) mx=Math.max(mx,+m[1]) }); return pref+'-'+ano+'-'+('00'+(mx+1)).slice(-3) }
function hist(r, acao, nota){ return (r.hist||[]).concat([{em:A.nowIso(), uid:S.uid||'', nome:eu(), acao:acao, nota:nota||''}]) }
function err(e){ return e&&e.user? e.message : 'Não foi possível guardar.' }
function pillEstado(e){ var c={'Por validar':'warn','Atribuído':'info','Aceite':'info','Em curso':'info','Fechado':'ok','Realizado':'ok','Pendente':'warn','Atrasada':'bad','Rejeitado':'mute'}[e]||'mute'; return '<span class="pill '+c+'">'+esc(e)+'</span>' }
function pillPrio(p){ var c={Trivial:'mute','Tolerável':'ok',Moderado:'warn',Importante:'bad','Intolerável':'bad'}[p]; return p? '<span class="pill '+(c||'mute')+'">'+esc(p)+'</span>' : '–' }
function atrasada(a){ return a.estado!=='Realizado' && a.dataFim && a.dataFim<A.today() }
function F(k,d){ S._seg=S._seg||{}; return S._seg[k]!=null? S._seg[k] : d }
function bindF(r){ r.querySelectorAll('[data-sf]').forEach(function(el){ var ev=el.tagName==='INPUT'&&el.type!=='checkbox'?'input':'change';
  el.addEventListener(ev,function(){ S._seg=S._seg||{}; S._seg[el.dataset.sf]=el.type==='checkbox'? el.checked : el.value; clearTimeout(bindF.t); bindF.t=setTimeout(function(){ A.render(); var x=r.querySelector('[data-sf="'+el.dataset.sf+'"]'); if(x&&x.type==='search'){ x.focus(); x.setSelectionRange(x.value.length,x.value.length) } }, ev==='input'?250:0) }) }) }
function sel(k, itens, todos){ var v=F(k,''); return '<select data-sf="'+k+'"><option value="">'+esc(todos)+'</option>'+itens.map(function(o){ o=Array.isArray(o)?o:[o,o]; return '<option value="'+esc(o[0])+'"'+(String(o[0])===String(v)?' selected':'')+'>'+esc(o[1])+'</option>' }).join('')+'</select>' }
async function mail(to, cc, assunto, texto, anexos){
  if(!(A.mail&&A.mail.ok&&A.mail.ok())){ A.toast('Email não enviado: o envio não está configurado (Configuração › Email).'); return false }
  try{ await A.mail.send(to, cc, assunto, texto, anexos||[]); return true }catch(e){ A.toast('Email não enviado: '+(e&&e.message||e)); return false }
}

/* ======================= PDCA ======================= */
function acoes(){ return A.list('seg_acoes') }
Seg.acoesDe=function(ref){ return acoes().filter(function(a){ return a.ref===ref }).sort(A.by('dataInicio')) };
function acaoForm(a, base){
  var edit=!!(a&&a.id), x=Object.assign({estado:'Em curso', dataInicio:A.today()}, base||{}, a||{});
  var pode=!edit || gestor() || supervisor() || minha(x);
  if(!pode){ A.showModal('<h2>Ação do PDCA</h2><p>'+esc(x.acao)+'</p><p class="muted small">Só o responsável, os supervisores e a Segurança alteram esta ação.</p><div class="foot"><button class="btn" id="paX">Fechar</button></div>',function(){ $('paX').onclick=A.closeModal }); return }
  var dataAntes=x.dataFim||'';
  var hs=(x.datas||[]).map(function(h){ return fdate(h.de)+' → '+fdate(h.para)+' ('+esc(h.nome||'')+(h.motivo?': '+esc(h.motivo):'')+')' }).join('<br>');
  A.openForm({title:edit?'Ação do PDCA':'Nova ação no PDCA', values:Object.assign({}, x, {semanaFim:x.dataFim? semanaDe(x.dataFim) : ''}),
    intro:x.refNum? 'Origem: '+esc(x.origem)+' <span class="mono">'+esc(x.refNum)+'</span>' : '',
    fields:[{k:'acao',l:'Ação',t:'textarea',req:1,rows:3},
      {k:'origem',l:'Origem',t:'select',o:ORIGENS,req:1},{k:'prioridade',l:'Prioridade',t:'select',o:PRIOR},
      {k:'area',l:'Área afetada',t:'select',o:AREAS},{k:'maquina',l:'Máquina / local'},
      {k:'responsavel',l:'Responsável de realização',req:1,list:'segUsers',help:'Um ou vários nomes, separados por " / "'},{k:'estado',l:'Estado',t:'select',o:ESTADOS_AC,req:1},
      {k:'dataInicio',l:'Data de início',t:'date'},{k:'semanaFim',l:'Semana de fim (prazo)',t:'week',help:'O prazo fica na sexta-feira dessa semana'},
      {k:'motivoData',l:'Motivo da mudança de prazo',ph:'Só quando muda a semana de fim',full:1},
      {k:'colaborador',l:'Colaborador que comunicou'},{k:'posto',l:'Função',t:'select',o:['Operador','Auxiliar']},
      {k:'numSup',l:'Numeração do supervisor',ph:'Ex.: PCV_32'},{k:'custo',l:'Custo (€)',t:'number'},
      {k:'obs',l:'Observações',t:'textarea',rows:2}].concat(hs?[{t:'html',html:'<div class="small muted"><b>Mudanças de prazo:</b><br>'+hs+'</div>'}]:[])
      .concat(edit?[{t:'html',html:'<div class="sg-fo"><b>Evidências de formação</b> <span class="small muted">ficha assinada pelo formador e pelos formandos, para auditoria</span><div>'+formLista(x)+' <button type="button" class="btn sm" data-fnova="'+esc(x.id)+'">+ Ficha de formação</button></div></div>'}]:[]),
    after:function(box){ dlPessoas(box); bindFormLista(box) },
    validate:function(v){ var nf=dataDaSemana(v.semanaFim); if(edit && dataAntes && nf && nf!==dataAntes && !v.motivoData) return 'Escreva o motivo da mudança de prazo.' },
    del: edit && gestor()? function(){ return A.del('seg_acoes', x.id) } : null,
    submit:function(v){ var nf=dataDaSemana(v.semanaFim)||'', o=Object.assign({}, A.clean(x), v, {dataFim:nf, respUids:uidsDe(v.responsavel), editado:true});
      delete o.semanaFim; delete o.motivoData;
      if(edit && dataAntes && nf!==dataAntes) o.datas=(x.datas||[]).concat([{de:dataAntes, para:nf, em:A.nowIso(), nome:eu(), motivo:v.motivoData}]);
      if(v.estado==='Realizado' && x.estado!=='Realizado') o.realizadoEm=A.today();
      if(v.estado!=='Realizado') delete o.realizadoEm;
      return edit? A.put('seg_acoes', x.id, o) : A.add('seg_acoes', o) } });
}
/* ---------- evidência de formação (pedido do João, 21/12/2026) ----------
   Para auditoria: ficha de formação / sensibilização ligada a uma ação do PDCA, assinada com o dedo no telemóvel
   pelo formador e por cada formando. Ficha completa em seg_form/<id> (lida ao abrir); na ação fica o resumo formacoes [{id, data, tema, tipo, n}]. */
var TIPOS_FORM=['Sensibilização','Consciencialização','Reciclagem de informação','Reforço de formação','Formação','Instrução de trabalho / toolbox talk'];
function assinatura(el){ /* quadro para assinar com o dedo ou o rato; devolve {vazio(), png(), limpar()} */
  var cv=el.querySelector('canvas'), cx=cv.getContext('2d'), riscou=false, d=false, medido=false;
  var fit=function(){ var r=cv.getBoundingClientRect(); if(!r.width) return; medido=true; var img=riscou? cv.toDataURL() : null; cv.width=Math.round(r.width*2); cv.height=Math.round(r.height*2); cx.setTransform(2,0,0,2,0,0); cx.lineWidth=2.2; cx.lineCap=cx.lineJoin='round'; cx.strokeStyle='#111';
    if(img){ var im=new Image(); im.onload=function(){ cx.drawImage(im,0,0,r.width,r.height) }; im.src=img } };
  var pt=function(e){ var r=cv.getBoundingClientRect(); return [e.clientX-r.left, e.clientY-r.top] };
  cv.addEventListener('pointerdown', function(e){ if(!medido) fit(); d=true; riscou=true; cv.setPointerCapture(e.pointerId); var q=pt(e); cx.beginPath(); cx.moveTo(q[0],q[1]); cx.lineTo(q[0]+0.1,q[1]); cx.stroke(); e.preventDefault() });
  cv.addEventListener('pointermove', function(e){ if(!d) return; var q=pt(e); cx.lineTo(q[0],q[1]); cx.stroke(); e.preventDefault() });
  ['pointerup','pointercancel'].forEach(function(t){ cv.addEventListener(t, function(){ d=false }) });
  setTimeout(fit, 60); window.addEventListener('resize', function(){ if(document.body.contains(cv)) fit() });
  return { vazio:function(){ return !riscou }, limpar:function(){ cx.clearRect(0,0,cv.width,cv.height); riscou=false },
    png:function(){ if(!riscou) return ''; if(!medido) return cv.toDataURL('image/png'); var o=document.createElement('canvas'); o.width=Math.round(cv.width/2); o.height=Math.round(cv.height/2); o.getContext('2d').drawImage(cv,0,0,o.width,o.height); return o.toDataURL('image/png') } } }
function quadroAss(id, rot, png){ return '<div class="sg-ass" id="'+id+'"><div class="sg-ass-h"><span class="small">'+esc(rot)+'</span><button type="button" class="btn sm ghost" data-limpar>Limpar</button></div>'+
  (png? '<img alt="Assinatura" src="'+png+'"><canvas hidden></canvas>' : '<canvas aria-label="'+esc(rot)+': assine com o dedo"></canvas>')+'</div>' }
Seg.assinatura=assinatura; Seg.quadroAss=quadroAss; Seg.reduzImg=reduzImg;   /* também na receção de equipamentos (equipamentos.js) */
function formacoesDe(acao){ return (acao&&acao.formacoes)||[] }
async function formForm(acaoId, fid){
  var ac=A.get('seg_acoes', acaoId); if(!ac){ A.toast('Guarde primeiro a investigação: a medida ainda não está no PDCA.'); return }
  var f=fid? await S.db.doc('seg_form/'+fid).get().catch(function(){ return null }) : null; f=f||{data:A.today(), tipo:'Sensibilização', tema:ac.acao, formador:eu(), local:ac.maquina||'', duracao:'', conteudo:'', formandos:[]};
  var ro=!!(f.fechada);
  var linhaF=function(x,k){ return '<div class="sg-fr" data-f="'+k+'"><div class="sg-fr-c"><input data-fk="nome" list="segUsers" placeholder="Nome do formando" value="'+esc(x.nome||'')+'"'+(ro?' disabled':'')+'><input data-fk="numero" placeholder="N.º" value="'+esc(x.numero||'')+'" style="max-width:90px"'+(ro?' disabled':'')+'>'+(ro?'':'<button type="button" class="btn sm ghost" data-fdel="'+k+'" title="Tirar">×</button>')+'</div>'+quadroAss('fa'+k,'Assinatura do formando',x.ass)+'</div>' };
  A.showModal('<h2>Evidência de formação</h2><p class="muted small" style="margin:-6px 0 6px">Ação do PDCA: '+esc(ac.acao)+(ac.refNum?' · <span class="mono">'+esc(ac.refNum)+'</span>':'')+'</p>'+
    '<div class="form"><label class="fld">Tipo<select id="ffT"'+(ro?' disabled':'')+'>'+TIPOS_FORM.map(function(t){ return '<option'+(t===f.tipo?' selected':'')+'>'+esc(t)+'</option>' }).join('')+'</select></label>'+
    '<label class="fld">Data<input type="date" id="ffD" value="'+esc(f.data||'')+'"'+(ro?' disabled':'')+'></label>'+
    '<label class="fld full">Tema<input id="ffTe" value="'+esc(f.tema||'')+'"'+(ro?' disabled':'')+'></label>'+
    '<label class="fld">Formador<input id="ffF" list="segUsers" value="'+esc(f.formador||'')+'"'+(ro?' disabled':'')+'></label>'+
    '<label class="fld">Duração<input id="ffDu" placeholder="Ex.: 15 min" value="'+esc(f.duracao||'')+'"'+(ro?' disabled':'')+'></label>'+
    '<label class="fld full">Local<input id="ffL" value="'+esc(f.local||'')+'"'+(ro?' disabled':'')+'></label>'+
    '<label class="fld full">Conteúdo transmitido<textarea id="ffC" rows="4" placeholder="O que foi explicado: riscos, regras, procedimento, o que mudou, como fazer em segurança"'+(ro?' disabled':'')+'>'+esc(f.conteudo||'')+'</textarea></label></div>'+
    '<h3 style="margin:12px 0 4px;display:flex;gap:8px;align-items:center">Formandos'+(ro?'':' <button type="button" class="btn sm" id="ffAdd">+ Formando</button>')+'</h3><p class="small muted" style="margin:0 0 6px">Cada formando assina no quadro com o dedo (telemóvel ou tablet) ou com o rato. Quando todos tiverem assinado, a ação fica Realizado no PDCA.</p><div id="ffL2"></div>'+
    '<h3 style="margin:12px 0 4px">Formador</h3>'+quadroAss('ffAss','Assinatura do formador',f.assFormador)+
    '<div class="foot"><button class="btn" id="ffX">Fechar</button>'+(fid?'<button class="btn" id="ffPdf">PDF da ficha</button>':'')+(ro?'':'<button class="btn primary" id="ffOk">Guardar ficha</button>')+'</div>',
  function(box){ dlPessoas(box); var L=(f.formandos||[]).slice(), Q={};
    var ligar=function(el, k){ var q=assinatura(el); el.querySelector('[data-limpar]').onclick=function(){ var im=el.querySelector('img'); if(im){ im.remove(); el.querySelector('canvas').hidden=false; if(k!=null) L[k].ass=''; else f.assFormador=''; setTimeout(function(){ q=assinatura(el); Q[k==null?'F':k]=q },0) } else q.limpar() }; return q };
    var draw=function(){ $('ffL2').innerHTML=L.map(linhaF).join('')||'<p class="small muted">Ainda sem formandos.</p>';
      L.forEach(function(x,k){ Q[k]=ligar($('fa'+k), k) });
      box.querySelectorAll('[data-fdel]').forEach(function(b){ b.onclick=function(){ ler(); L.splice(+b.dataset.fdel,1); draw() } }) };
    var ler=function(){ box.querySelectorAll('.sg-fr').forEach(function(d){ var k=+d.dataset.f; d.querySelectorAll('[data-fk]').forEach(function(i){ L[k][i.dataset.fk]=i.value.trim() }); if(Q[k] && !Q[k].vazio()) L[k].ass=Q[k].png() }) };
    draw(); Q.F=ligar($('ffAss'), null);
    $('ffX').onclick=A.closeModal; if($('ffAdd')) $('ffAdd').onclick=function(){ ler(); L.push({nome:'',numero:''}); draw() };
    box.addEventListener('change', function(e){ var i=e.target; if(i.dataset && i.dataset.fk==='nome'){ var n=A.opNumDe? A.opNumDe(i.value) : ''; var nn=i.parentNode.querySelector('[data-fk="numero"]'); if(n && nn && !nn.value) nn.value=n } });
    if($('ffPdf')) $('ffPdf').onclick=function(){ pdfFormacao(ac, f) };
    if($('ffOk')) $('ffOk').onclick=async function(){ var b=this; ler(); var fo=L.filter(function(x){ return x.nome });
      if(!fo.length){ A.toast('Junte pelo menos um formando.'); return } if(!$('ffTe').value.trim()){ A.toast('Escreva o tema.'); return }
      var semAss=fo.filter(function(x){ return !x.ass }).length; b.disabled=true;
      var doc={acao:acaoId, ref:ac.ref||'', refNum:ac.refNum||'', tipo:$('ffT').value, data:$('ffD').value, tema:$('ffTe').value.trim(), formador:$('ffF').value.trim(), duracao:$('ffDu').value.trim(), local:$('ffL').value.trim(), conteudo:$('ffC').value.trim(),
        formandos:fo, assFormador:Q.F && !Q.F.vazio()? Q.F.png() : (f.assFormador||''), por:f.por||eu(), em:f.em||A.nowIso()};
      try{ var id=fid||A.idKey('fo_'+acaoId+'_'+Date.now().toString(36)); await A.put('seg_form', id, doc);
        var res={id:id, data:doc.data, tema:doc.tema, tipo:doc.tipo, n:fo.length, assinadas:fo.length-semAss}, cur=A.get('seg_acoes', acaoId)||ac;
        /* todos os formandos assinaram: a formação está dada, a ação fecha no PDCA (pedido do João, 21/12/2026) */
        var fecha=!semAss && cur.estado!=='Realizado', na=Object.assign({}, A.clean(cur), {formacoes:formacoesDe(cur).filter(function(x){ return x.id!==id }).concat([res])});
        if(fecha){ na.estado='Realizado'; na.realizadoEm=doc.data||A.today(); na.fechoPor='Ficha de formação assinada' }
        await A.put('seg_acoes', acaoId, na);
        A.closeModal(); A.toast('Ficha de formação guardada'+(semAss? ': faltam '+semAss+' assinatura'+(semAss>1?'s':'')+'. A ação fecha quando todos assinarem.' : fecha? ' com todas as assinaturas: ação fechada no PDCA (Realizado).' : ' com todas as assinaturas.')) }
      catch(e){ A.toast(err(e)); b.disabled=false } };
  });
}
function pdfFormacao(ac, f){
  var assImg=function(p){ return p? '<img src="'+p+'" style="height:14mm;max-width:100%">' : '' };
  var pg='<div class="pg">'+Seg.cab('Hinojosa Packaging Graphicsleader', 'Ficha de formação / sensibilização', ac.refNum||'')+
    '<table class="f"><tr><td class="l">Tipo</td><td>'+esc(f.tipo)+'</td><td class="l">Data</td><td>'+fdate(f.data)+'</td></tr><tr><td class="l">Tema</td><td colspan="3">'+esc(f.tema)+'</td></tr>'+
    '<tr><td class="l">Formador</td><td>'+esc(f.formador)+'</td><td class="l">Duração</td><td>'+esc(f.duracao)+'</td></tr><tr><td class="l">Local</td><td colspan="3">'+esc(f.local)+'</td></tr>'+
    '<tr><td class="l">Ação do PDCA</td><td colspan="3">'+esc(ac.acao)+(ac.origem?' <span class="note">('+esc(ac.origem)+')</span>':'')+'</td></tr></table>'+
    '<div class="sec">Conteúdo transmitido</div><div class="box" style="min-height:30mm">'+esc(f.conteudo||'')+'</div>'+
    '<div class="sec">Formandos</div><table class="f"><tr><th style="width:6%">#</th><th style="width:44%">Nome</th><th style="width:12%">N.º</th><th>Assinatura</th></tr>'+
      (f.formandos||[]).map(function(x,k){ return '<tr><td>'+(k+1)+'</td><td>'+esc(x.nome)+'</td><td>'+esc(x.numero||'')+'</td><td style="height:16mm">'+assImg(x.ass)+'</td></tr>' }).join('')+'</table>'+
    '<table class="f"><tr><td class="l">Assinatura do formador</td><td style="height:18mm">'+assImg(f.assFormador)+'</td></tr></table>'+Seg.rodape('Ficha de formação')+'</div>';
  Seg.pdf([pg], 'Ficha de formação').then(function(r){ return Seg.guardar(Seg.nomeFicheiro('Ficha de formacao '+(ac.refNum||'')+' '+fdate(f.data).replace(/\//g,'-')), r.bytes) }).catch(function(e){ A.toast('PDF: '+(e.message||e)) });
}
function formLista(ac){ var L=formacoesDe(ac); return L.length? L.map(function(x){ return '<button type="button" class="btn sm ghost" data-fo="'+esc(x.id)+'" data-ac="'+esc(ac.id)+'" title="Abrir a ficha">'+esc(x.tipo)+' · '+fdate(x.data)+' · '+x.n+' formando'+(x.n>1?'s':'')+(x.assinadas<x.n?' · faltam '+(x.n-x.assinadas)+' assinaturas':' ✓')+'</button>' }).join(' ') : '' }
function bindFormLista(root, aviso){ var ok=function(){ return !aviso || confirm(aviso) };
  root.querySelectorAll('[data-fo]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); if(!ok()) return; var a=b.dataset.ac, f=b.dataset.fo; A.closeModal(); setTimeout(function(){ formForm(a, f) },50) } });
  root.querySelectorAll('[data-fnova]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); if(!ok()) return; var a=b.dataset.fnova; A.closeModal(); setTimeout(function(){ formForm(a) },50) } }) }
/* ---------- indicadores do PDCA (sobre as ações filtradas, sem o filtro de estado) ---------- */
function pct(a,b){ return b? Math.round(a*100/b)+'%' : '–' }
function kpiBox(l){ return '<div class="kpis">'+l.map(function(k){ return '<div class="kpi'+(k[2]?' '+k[2]:'')+'"><b>'+k[0]+'</b><span>'+k[1]+'</span></div>' }).join('')+'</div>' }
function barra(c){ var t=c.n||1, seg=[['ok',c.r],['info',c.c],['warn',c.p],['bad',c.at]];
  return '<div class="sg-bar" title="Realizadas '+c.r+' · em curso '+c.c+' · pendentes '+c.p+' · atrasadas '+c.at+'">'+seg.map(function(x){ return x[1]? '<i style="width:'+(x[1]*100/t)+'%;background:var(--'+x[0]+')"></i>' : '' }).join('')+'</div>' }
function conta(l){ var c={n:l.length, r:0, c:0, p:0, at:0, alt:0};
  l.forEach(function(a){ if(a.estado==='Realizado') c.r++; else if(atrasada(a)) c.at++; else if(a.estado==='Pendente') c.p++; else c.c++; if((a.datas||[]).length) c.alt++ }); return c }
function grupo(l, chave, max){ var g={}; l.forEach(function(a){ (chave(a)||['(sem)']).forEach(function(k){ (g[k]=g[k]||[]).push(a) }) });
  return Object.keys(g).map(function(k){ return Object.assign({id:k, k:k}, conta(g[k])) }).sort(function(a,b){ return (b.at-a.at) || ((b.n-b.r)-(a.n-a.r)) || (b.n-a.n) }).slice(0, max||50) }
var COLS_IND=[{l:'Total',n:1,v:function(c){ return c.n }},{l:'Realizadas',n:1,v:function(c){ return c.r }},{l:'Em curso',n:1,v:function(c){ return c.c||'–' }},{l:'Pendentes',n:1,v:function(c){ return c.p||'–' }},
  {l:'Atrasadas',n:1,v:function(c){ return c.at? '<b style="color:var(--bad)">'+c.at+'</b>' : '–' }},{l:'% realizadas',n:1,v:function(c){ return pct(c.r,c.n) }},{l:'',v:barra}];
function tabelaInd(titulo, l, chave, rot, max, nota){ return '<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>'+titulo+'</h2>'+(nota?'<span class="small muted">'+nota+'</span>':'')+'</div>'+
  A.table(grupo(l, chave, max), [{l:rot, v:function(c){ return esc(c.k) }}].concat(COLS_IND), {empty:'Sem ações.'})+'</div>' }
function indPdca(l, ano){
  if(!l.length) return '<div class="panel empty">Sem ações com estes filtros.</div>';
  var c=conta(l), ab=c.n-c.r, hoje=A.today();
  var fech=l.filter(function(a){ return a.estado==='Realizado' && a.realizadoEm && a.dataInicio }), dFecho=fech.map(function(a){ return A.days(a.dataInicio, a.realizadoEm) }).filter(function(d){ return d>=0 });
  var noPrazo=fech.filter(function(a){ return a.dataFim }), ok=noPrazo.filter(function(a){ return a.realizadoEm<=a.dataFim }).length;
  var semPrazo=l.filter(function(a){ return a.estado!=='Realizado' && !a.dataFim }).length, semResp=l.filter(function(a){ return a.estado!=='Realizado' && !a.responsavel }).length;
  var idade=l.filter(function(a){ return a.estado!=='Realizado' && a.dataInicio }).map(function(a){ return A.days(a.dataInicio) });
  var atrDias=l.filter(atrasada).map(function(a){ return A.days(a.dataFim) });
  var h=kpiBox([[c.n,'Ações'],[c.r+' <small>('+pct(c.r,c.n)+')</small>','Realizadas','ok'],[c.c,'Em curso'],[c.p,'Pendentes',c.p?'warn':''],[c.at+' <small>('+pct(c.at,ab)+' das abertas)</small>','Atrasadas',c.at?'bad':''],
      [noPrazo.length? pct(ok,noPrazo.length) : '–','Realizadas dentro do prazo'],[dFecho.length? fmt(A.mean(dFecho),0)+' d' : '–','Tempo médio até fechar'],
      [idade.length? fmt(A.mean(idade),0)+' d' : '–','Idade média das abertas'],[atrDias.length? fmt(A.mean(atrDias),0)+' d' : '–','Atraso médio'],[c.alt,'Com o prazo alterado'],
      [semPrazo+' / '+semResp,'Abertas sem prazo / sem responsável',(semPrazo||semResp)?'warn':'']])+
    '<p class="small muted" style="margin:4px 0 14px">Os indicadores seguem os filtros acima (máquina, origem, prioridade, ano…). "Dentro do prazo" e "tempo até fechar" só contam as ações fechadas no FLOW (o Excel não traz a data de fecho).</p>';
  /* evolução mensal do ano */
  var y=ano||hoje.slice(0,4), meses=[], mesHoje=hoje.slice(0,7);
  for(var m=1;m<=12;m++){ (function(k){ var fim=k+'-31', ref=k===mesHoje? hoje : fim, futuro=k>mesHoje;
    var abertoEm=function(a){ return a.dataInicio && a.dataInicio<=fim && !(a.estado==='Realizado' && (!a.realizadoEm || a.realizadoEm<=fim)) };
    meses.push({id:k, mes:k, novas:l.filter(function(a){ return String(a.dataInicio||'').slice(0,7)===k }).length,
      fechadas:l.filter(function(a){ return a.estado==='Realizado' && String(a.realizadoEm||'').slice(0,7)===k }).length,
      prazo:l.filter(function(a){ return String(a.dataFim||'').slice(0,7)===k }).length,
      abertas:futuro? null : l.filter(abertoEm).length,
      atr:futuro? null : l.filter(function(a){ return abertoEm(a) && a.dataFim && a.dataFim<ref }).length}) })(y+'-'+('0'+m).slice(-2)) }
  h+='<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>'+y+' mês a mês</h2><span class="small muted">Abertas e atrasadas: como estavam no fim de cada mês</span></div>'+
    A.table(meses,[{l:'Mês',v:function(r){ return '<span class="mono">'+r.mes+'</span>' }},{l:'Novas',n:1,v:function(r){ return r.novas||'–' }},{l:'Fechadas no FLOW',n:1,v:function(r){ return r.fechadas||'–' }},
      {l:'Com prazo no mês',n:1,v:function(r){ return r.prazo||'–' }},{l:'Abertas no fim do mês',n:1,v:function(r){ return r.abertas==null?'':r.abertas }},{l:'Atrasadas no fim do mês',n:1,v:function(r){ return r.atr==null?'': r.atr? '<b style="color:var(--bad)">'+r.atr+'</b>' : '0' }}])+'</div>';
  /* carga das próximas semanas */
  var abertas=l.filter(function(a){ return a.estado!=='Realizado' }), sems=[{id:'atr', w:'Atrasadas', n:abertas.filter(atrasada).length, bad:1}];
  for(var i=0;i<8;i++){ (function(w){ sems.push({id:w, w:'S'+w.slice(-2)+' · até '+fdate(dataDaSemana(w)), n:abertas.filter(function(a){ return a.dataFim && !atrasada(a) && semanaDe(a.dataFim)===w }).length}) })(semanaDe(somaDias(hoje,i*7))) }
  var lim=dataDaSemana(semanaDe(somaDias(hoje,49)));
  sems.push({id:'dep', w:'Depois', n:abertas.filter(function(a){ return a.dataFim && a.dataFim>lim }).length},{id:'sem', w:'Sem prazo', n:semPrazo});
  h+='<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>Ações em aberto por semana de fim</h2></div>'+
    A.table(sems,[{l:'Semana',v:function(r){ return r.bad? '<b style="color:var(--bad)">'+r.w+'</b>' : esc(r.w) }},{l:'Ações',n:1,v:function(r){ return r.n||'–' }}])+'</div>';
  var pessoas=function(a){ var p=String(a.responsavel||'').split(/s*[/,;+]s*|s+es+/).map(function(x){ return x.trim() }).filter(Boolean); return p.length? p : null };
  h+=tabelaInd('Por origem', l, function(a){ return a.origem? [a.origem] : null }, 'Origem')+
    tabelaInd('Por prioridade', l, function(a){ return a.prioridade? [a.prioridade] : null }, 'Prioridade')+
    tabelaInd('Por responsável', l, pessoas, 'Responsável', 40, 'Ações partilhadas contam para cada pessoa')+
    tabelaInd('Por máquina', l, function(a){ return a.maquina? [String(a.maquina).trim()] : null }, 'Máquina', 40)+
    tabelaInd('Por área', l, function(a){ return a.area? [a.area] : null }, 'Área', 40);
  return h;
}
A.register('pdca',{
  html:function(){
    var todas=acoes(), ano=F('pAno', String(new Date().getFullYear())), q=A.norm(F('pQ','')), org=F('pOrg',''), est=F('pEst','abertas'), so=F('pMin',false),
      maq=F('pMaq',''), qa=A.norm(F('pAc','')), pri=F('pPri',''), sem=F('pSem',''), resp=A.norm(F('pResp',''));
    /* listas dos filtros a partir dos próprios dados (o Excel antigo traz máquinas, origens e prioridades livres) */
    var uniq=function(f){ return Array.from(new Set(todas.map(f).filter(Boolean))).sort(function(a,b){ return String(a).localeCompare(String(b),'pt') }) };
    var maqs=uniq(function(a){ return String(a.maquina||'').trim() }), orgs=uniq(function(a){ return a.origem }),
      pris=PRIOR.filter(function(x){ return todas.some(function(a){ return a.prioridade===x }) }).concat(uniq(function(a){ return PRIOR.indexOf(a.prioridade)<0? a.prioridade : '' })),
      sems=uniq(function(a){ return a.dataFim? semanaDe(a.dataFim) : '' }).reverse().map(function(w){ return [w, 'S'+w.slice(-2)+' · '+w.slice(0,4)+' (até '+fdate(dataDaSemana(w))+')'] });
    var nFil=[maq,F('pAc',''),pri,sem,F('pResp',''),org,F('pQ','')].filter(Boolean).length;
    var anos=Array.from(new Set(todas.map(function(a){ return String(a.dataInicio||'').slice(0,4) }).filter(Boolean))).sort().reverse();
    var base=todas.filter(function(a){
      if(ano && String(a.dataInicio||'').slice(0,4)!==ano && !(a.estado!=='Realizado' && String(a.dataInicio||'').slice(0,4)<ano)) return false;
      if(org && a.origem!==org) return false; if(so && !minha(a)) return false;
      if(maq && String(a.maquina||'').trim()!==maq) return false; if(pri && a.prioridade!==pri) return false;
      if(sem && (!a.dataFim || semanaDe(a.dataFim)!==sem)) return false;
      if(qa && A.norm(a.acao).indexOf(qa)<0) return false; if(resp && A.norm(a.responsavel).indexOf(resp)<0) return false;
      return !q || A.norm([a.acao,a.responsavel,a.maquina,a.area,a.colaborador,a.numSup,a.refNum,a.obs].join(' ')).indexOf(q)>=0 })
      .sort(function(a,b){ return (atrasada(b)?1:0)-(atrasada(a)?1:0) || String(a.dataFim||'9').localeCompare(String(b.dataFim||'9')) });
    var rows=base.filter(function(a){ return !(est==='abertas' && a.estado==='Realizado') && !(est==='atrasadas' && !atrasada(a)) && !(ESTADOS_AC.indexOf(est)>=0 && a.estado!==est) });
    var tp=A.tab('seg_p','lista');
    var ab=todas.filter(function(a){ return a.estado!=='Realizado' }), at=ab.filter(atrasada), mine=ab.filter(minha), feitas=todas.filter(function(a){ return a.estado==='Realizado' && String(a.realizadoEm||a.dataFim||'').slice(0,4)===String(new Date().getFullYear()) });
    return A.head({c:C,mod:MOD,title:'PDCA de segurança',p:'Todas as ações de segurança, de todas as origens: comunicados de risco, acidentes, EPH, comité de segurança e plano de prevenção. A vermelho as que passaram o prazo.',
        acts:(gestor()?'<button class="btn" id="pImp">Importar Excel do PDCA</button>':'')+(supervisor()?'<button class="btn primary" id="pNew">+ Ação</button>':'')})+
      A.kpis([{v:ab.length,l:'Ações em aberto'},{v:at.length,l:'Atrasadas',cls:at.length?'bad':''},{v:mine.length,l:'A meu cargo',cls:mine.some(atrasada)?'bad':mine.length?'warn':''},{v:feitas.length,l:'Realizadas este ano'}])+
      '<div class="filters"><input type="search" data-sf="pQ" placeholder="Procurar em tudo…" value="'+esc(F('pQ',''))+'">'+
        '<input type="search" data-sf="pAc" placeholder="Ação contém…" value="'+esc(F('pAc',''))+'">'+
        '<input type="search" data-sf="pResp" placeholder="Responsável…" value="'+esc(F('pResp',''))+'">'+
        sel('pMaq', maqs, 'Todas as máquinas')+sel('pOrg', orgs, 'Todas as origens')+sel('pPri', pris, 'Todas as prioridades')+sel('pSem', sems, 'Todas as semanas de fim')+
        sel('pAno', anos, 'Todos os anos')+
        (tp==='ind'?'':'<select data-sf="pEst">'+[['abertas','Em aberto'],['atrasadas','Atrasadas'],['Pendente','Pendentes'],['Em curso','Em curso'],['Realizado','Realizadas'],['','Todas']].map(function(o){ return '<option value="'+o[0]+'"'+(o[0]===est?' selected':'')+'>'+o[1]+'</option>' }).join('')+'</select>')+
        '<label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-sf="pMin"'+(so?' checked':'')+'> Só as minhas</label>'+(nFil?'<button class="btn sm ghost" id="pLimpa">Limpar filtros ('+nFil+')</button>':'')+'<span class="small muted" style="align-self:center">'+(tp==='ind'?base:rows).length+' ações</span></div>'+
      A.tabs('seg_p',[['lista','Ações'],['ind','Indicadores']],tp)+
      (tp==='ind'? indPdca(base, ano) : A.table(rows,[{l:'Origem',v:function(a){ return '<span class="small">'+esc(a.origem||'–')+'</span>'+(a.refNum?'<br><span class="small mono muted">'+esc(a.refNum)+'</span>':'') }},
        {l:'Máquina',v:function(a){ return esc(a.maquina||'–')+(a.area?'<br><span class="small muted">'+esc(a.area)+'</span>':'') }},
        {l:'Ação',v:function(a){ return esc(a.acao||'')+(a.obs?'<br><span class="small muted">'+esc(String(a.obs).slice(0,90))+'</span>':'') }},
        {l:'Prioridade',v:function(a){ return pillPrio(a.prioridade) }},{l:'Responsável',v:function(a){ return esc(a.responsavel||'–') }},
        {l:'Início',v:function(a){ return '<span class="mono small">'+(a.dataInicio?fdate(a.dataInicio):'–')+'</span>' }},
        {l:'Semana de fim',v:function(a){ return '<span class="mono small"'+(atrasada(a)?' style="color:var(--bad);font-weight:600"':'')+'>'+semCurta(a.dataFim)+'</span>'+((a.datas||[]).length?' <span class="pill mute" title="Prazo alterado">'+a.datas.length+'×</span>':'') }},
        {l:'Estado',v:function(a){ return pillEstado(atrasada(a)?'Atrasada':a.estado) }}],{click:1,max:600,empty:'Sem ações com estes filtros.'+(todas.length?'':' Importe o Excel do PDCA ou acrescente uma ação.')}));
  },
  bind:function(r){ bindF(r);
    A.bindRows(r,function(id){ var a=A.get('seg_acoes',id); if(a) acaoForm(a) });
    if($('pNew')) $('pNew').onclick=function(){ acaoForm(null) };
    if($('pImp')) $('pImp').onclick=importarPdca;
    if($('pLimpa')) $('pLimpa').onclick=function(){ ['pQ','pAc','pResp','pMaq','pOrg','pPri','pSem'].forEach(function(k){ delete S._seg[k] }); A.render() };
  }
});

/* importar o PDCA antigo (Excel do grupo: folhas "PDA 2026", "PDA 2025"…). Linhas já alteradas no FLOW não são substituídas. */
var MAP_ORIG=[[/comunicado|riesgo/,'Comunicado de risco'],[/con baja/,'Acidente com baixa'],[/sin baja/,'Acidente sem baixa'],[/itinere/,'Acidente in itinere'],[/incidente/,'Incidente'],[/eph.*posit/,'EPH positivo'],[/eph.*negat/,'EPH negativo'],[/safety/,'EPH Safety Talk'],[/comit/,'Comité de segurança'],[/plan/,'Plano de prevenção']];
var MAP_PRIO={trivial:'Trivial',tolerable:'Tolerável','toleravel':'Tolerável',moderado:'Moderado',importante:'Importante',intolerable:'Intolerável','intoleravel':'Intolerável'};
function xdata(v){ if(typeof v==='number' && v>20000 && v<80000) return new Date(Math.round((v-25569)*864e5)).toISOString().slice(0,10); var s=String(v||'').trim(), m=/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/.exec(s); if(m) return (m[3].length===2?'20'+m[3]:m[3])+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[1]).slice(-2); m=/^(\d{4})-(\d{2})-(\d{2})/.exec(s); return m? m[0] : '' }
function importarPdca(){
  A.showModal('<h2>Importar o PDCA de segurança</h2><p class="muted" style="margin:0">Escolha o Excel do plano de ação (PLANTILLA PDA). Lê a folha do ano escolhido, a partir da linha de cabeçalhos (Nº, Origen, Área, Máquina… Acción, Responsable, Fecha tope). Se importar de novo, as ações alteradas no FLOW mantêm-se.</p>'+
    '<label class="fld">Ficheiro Excel<input type="file" id="piF" accept=".xlsx,.xls"></label><label class="fld">Folha<select id="piS" disabled></select></label><div id="piM" class="small"></div>'+
    '<div class="foot"><button class="btn" id="piX">Fechar</button><button class="btn primary" id="piOk" disabled>Importar</button></div>',
  function(){ var wb=null, rows=null, folha='';
    $('piX').onclick=A.closeModal;
    var ler=function(){ folha=$('piS').value; var aoa=XLSX.utils.sheet_to_json(wb.Sheets[folha],{header:1,raw:true,defval:''}), h=-1, c={};
      for(var i=0;i<Math.min(40,aoa.length);i++){ var n=(aoa[i]||[]).map(function(x){ return A.norm(x) }); if(n.indexOf('accion')>=0 || n.some(function(x){ return /^acci[oó]n$/.test(x) })){ h=i; n.forEach(function(x,j){ c[x]=j }); break } }
      if(h<0){ rows=null; $('piM').innerHTML='<span style="color:var(--bad)">Não encontrei a linha de cabeçalhos (coluna "Acción") nesta folha.</span>'; $('piOk').disabled=true; return }
      var col=function(re){ var k=Object.keys(c).filter(function(x){ return re.test(x) })[0]; return k==null? -1 : c[k] };
      var K={n:col(/^n/),orig:col(/^origen/),area:col(/area afe/),maq:col(/^maquina/),posto:col(/^puesto/),colab:col(/^colaborador/),areaC:col(/area de lo/),prio:col(/^prioridad/),num:col(/numera/),pos:col(/safety/),acao:col(/^accion/),ini:col(/fecha inicio/),resp:col(/^responsable/),pend:col(/^pendiente/),cur:col(/^en curso/),done:col(/^realizado/),fim:col(/fecha tope/),custo:col(/^coste/),obs:col(/^observ/)};
      var g=function(a,k){ return K[k]<0? '' : a[K[k]] }, s=function(a,k){ return String(g(a,k)==null?'':g(a,k)).replace(/\s+/g,' ').trim() };
      rows=[]; for(var r=h+1;r<aoa.length;r++){ var a=aoa[r]||[], ac=s(a,'acao'); if(!ac) continue;
        var o=A.norm(s(a,'orig')), orig=(MAP_ORIG.filter(function(m){ return m[0].test(o) })[0]||[0,s(a,'orig')||'Outra'])[1];
        var est=s(a,'done')? 'Realizado' : s(a,'cur')? 'Em curso' : 'Pendente', resp=s(a,'resp');
        rows.push({id:A.idKey('pda_'+folha+'_'+(r+1)), origem:orig, area:s(a,'area'), maquina:s(a,'maq'), posto:s(a,'posto'), colaborador:s(a,'colab'), areaComunicante:s(a,'areaC'),
          prioridade:MAP_PRIO[A.norm(s(a,'prio'))]||s(a,'prio'), numSup:s(a,'num'), posSafety:s(a,'pos'), acao:ac, dataInicio:xdata(g(a,'ini')), responsavel:resp, respUids:uidsDe(resp),
          estado:est, dataFim:xdata(g(a,'fim')), custo:A.num(g(a,'custo')), obs:s(a,'obs'), folha:folha, linha:r+1, importadoEm:A.nowIso()}) }
      var ed=rows.filter(function(x){ var d=A.get('seg_acoes',x.id); return d && d.editado }).length;
      $('piM').innerHTML='<b>'+rows.length+'</b> ações na folha "'+esc(folha)+'": '+rows.filter(function(x){return x.estado!=='Realizado'}).length+' em aberto.'+(ed?' '+ed+' já alteradas no FLOW ficam como estão.':'');
      $('piOk').disabled=!rows.length };
    $('piF').onchange=async function(e){ var f=e.target.files[0]; if(!f) return; $('piM').textContent='A ler…';
      try{ await A.loadX(); wb=XLSX.read(await f.arrayBuffer(),{type:'array'}) }catch(err){ $('piM').textContent='Não foi possível ler o ficheiro.'; return }
      var ns=wb.SheetNames.filter(function(n){ return /pda|pdca|plan/i.test(n) }); if(!ns.length) ns=wb.SheetNames;
      var ano=String(new Date().getFullYear()), def=ns.filter(function(n){ return n.indexOf(ano)>=0 }).pop()||ns[ns.length-1];
      $('piS').innerHTML=ns.map(function(n){ return '<option'+(n===def?' selected':'')+'>'+esc(n)+'</option>' }).join(''); $('piS').disabled=false; $('piS').onchange=ler; ler() };
    $('piOk').onclick=async function(){ var b=this; b.disabled=true; var novos=rows.filter(function(x){ var d=A.get('seg_acoes',x.id); return !(d && d.editado) }), feitos=0;
      try{ for(var i=0;i<novos.length;i+=20){ await Promise.all(novos.slice(i,i+20).map(function(x){ return A.put('seg_acoes', x.id, A.clean(x)) })); feitos=Math.min(novos.length,i+20); $('piM').textContent='A gravar… '+feitos+' de '+novos.length }
        A.closeModal(); A.toast(feitos+' ações importadas da folha '+folha+'.') }
      catch(err){ $('piM').textContent=err&&err.user? err.message : 'Não foi possível gravar ('+feitos+' gravadas).'; b.disabled=false } };
  });
}

/* ======================= COMUNICADOS DE RISCO ======================= */
function riscos(){ return A.list('seg_riscos') }
function estadoR(r){ if(r.estado==='Aceite'){ var a=Seg.acoesDe(r.id); return a.length && a.every(function(x){ return x.estado==='Realizado' })? 'Fechado' : 'Em curso' } return r.estado||'Por validar' }
function souResp(r){ return r.resp && (r.resp.uid===S.uid || (!r.resp.uid && temNome(r.resp.nome, eu()))) }
var CAMPOS_RISCO=[{k:'maquina',l:'Máquina / Posto'},{k:'respArea',l:'Responsável (chefia da área)'},{k:'danos',l:'Podem ocorrer danos',opcoes:['Pessoais','Materiais','Pessoais e materiais']},
  {k:'comunicante',l:'Comunicante: nome (pode estar em branco)'},{k:'dataRisco',l:'Data do risco'},{k:'dataComunicacao',l:'Data da comunicação'},{k:'posto',l:'Posto de trabalho'},
  {k:'tipo',l:'Tipo de incidência',opcoes:Seg.TIPOS_RISCO},{k:'descricao',l:'Descrição do risco identificado'},{k:'acaoImediata',l:'Foi possível ação corretiva imediata',opcoes:['Sim','Não']},{k:'acaoImediataQual',l:'Em caso afirmativo, qual'}];
/* O comunicado de risco é sempre de um funcionário, nunca de uma chefia (sugestão Janette Gomes, 14/12/2026).
   Uma chefia (supervisor ou acima) só regista o comunicado de um funcionário: o comunicante é obrigatório (exceto o formulário em papel
   digitalizado, que pode ser anónimo) e não pode ser uma chefia: utilizadores supervisor, gestor, diretor ou master, ou operador com função de chefia. */
function souChefia(){ return !!(S.admin || (S.nivel && (A.NIVEL_R[S.nivel]||0)>=2)) }
function eChefia(nome){ if(!nome) return false;
  return users().some(function(u){ return (A.NIVEL_R[u.nivel]||0)>=2 && temNome(nome, u.nome) }) ||
    A.operadores().some(function(o){ return /supervis|chefe|respons|diret|gestor|encarreg/i.test(o.funcao||'') && temNome(nome, o.nome) }) }
function riscoForm(r, lido){
  var edit=!!(r&&r.id), chefia=souChefia(), x=Object.assign({dataComunicacao:A.today(), comunicante:edit||chefia?'':eu()}, r||{}), duv=[];
  if(lido && lido.campos){ CAMPOS_RISCO.forEach(function(c){ var o=lido.campos[c.k]; if(!o) return; if(o.duvida) duv.push(c.k);
    if(c.k==='danos'){ var d=A.norm(o.valor); x.danosPessoais=/pesso/.test(d); x.danosMateriais=/materi/.test(d) }
    else if(c.k==='tipo'){ var t=Seg.TIPOS_RISCO.filter(function(z){ return A.norm(z).slice(0,14)===A.norm(o.valor).slice(0,14) })[0]; x.tipo=t||''; if(!t && o.valor) duv.push('tipo') }
    else x[c.k]=o.valor }) }
  var foto=lido&&lido.img? lido.img.url : (x.foto||'');
  A.openForm({title:edit?'Comunicado de risco '+(x.numero||''):'Novo comunicado de risco', values:x, noFocus:!!lido,
    intro:(lido? (lido.erro? '<span style="color:var(--warn)">'+esc(lido.erro)+'</span>' : duv.length? '<span style="color:var(--warn)"><b>Confirme os campos a amarelo:</b> a letra não estava legível ou a leitura não é certa.</span>' : 'Lido da fotografia: confirme os campos antes de submeter.')+
      (foto?'<br><a href="#" id="crFoto"><img src="'+foto+'" alt="Fotografia do formulário" style="max-width:100%;max-height:180px;margin-top:8px;border:1px solid var(--line);border-radius:8px"></a>':'') : chefia&&!edit? '<b>O comunicado de risco é aberto pelo funcionário que identificou o risco, nunca por uma chefia.</b> Aqui regista o comunicado de um funcionário: indique o nome dele em Comunicante.' : 'Os mesmos campos do formulário em papel. O nome do comunicante pode ficar em branco (anónimo).'),
    fields:[{k:'maquina',l:'Máquina / Posto',req:1},{k:'respArea',l:'Responsável (chefia da área)'},
      {k:'danosPessoais',l:'Podem ocorrer danos pessoais',t:'check'},{k:'danosMateriais',l:'Podem ocorrer danos materiais',t:'check'},
      {t:'sep',l:'Comunicante'},{k:'comunicante',l:chefia&&!edit&&!lido? 'Nome do funcionário que comunicou' : 'Nome (pode ficar em branco)',req:chefia&&!edit&&!lido? 1 : 0,list:'segOps',help:chefia&&!edit? 'Um funcionário, nunca uma chefia.' : ''},{k:'posto',l:'Posto de trabalho'},{k:'dataRisco',l:'Data do risco',t:'date'},{k:'dataComunicacao',l:'Data da comunicação',t:'date',req:1},
      {t:'sep',l:'Risco'},{k:'tipo',l:'Tipo de incidência',t:'select',o:Seg.TIPOS_RISCO,req:1,full:1},{k:'descricao',l:'Descrição do risco identificado',t:'textarea',req:1,rows:4},
      {k:'acaoImediata',l:'Foi possível ação corretiva imediata?',t:'select',o:['Sim','Não']},{k:'acaoImediataQual',l:'Em caso afirmativo, qual?',t:'textarea',rows:2}],
    after:function(box){ if(!$('segOps')){ var dl=document.createElement('datalist'); dl.id='segOps'; dl.innerHTML=A.operadores().filter(function(o){ return !/supervis|chefe|respons|diret|gestor|encarreg/i.test(o.funcao||'') }).map(function(o){ return '<option value="'+esc(o.nome)+'">' }).join(''); box.appendChild(dl) }
      duv.forEach(function(k){ var el=$('f_'+(k==='danos'?'danosPessoais':k)); if(el){ var lb=el.closest('.fld'); lb.classList.add('duv'); var s=document.createElement('small'); s.textContent='Confirme: leitura duvidosa'; lb.appendChild(s) } });
      if($('crFoto')) $('crFoto').onclick=function(e){ e.preventDefault(); var w=window.open(); if(w) w.document.write('<img src="'+foto+'" style="max-width:100%">') } },
    del: edit && gestor()? function(){ return A.del('seg_riscos', x.id) } : null,
    ok: edit? 'Guardar' : 'Submeter',
    submit:async function(v){
      if(v.comunicante && eChefia(v.comunicante)) throw A.uerr('O comunicante tem de ser um funcionário, não uma chefia. O comunicado de risco é aberto por quem identificou o risco.');
      if(chefia && !edit && !lido && (!v.comunicante || temNome(v.comunicante, eu()))) throw A.uerr('Indique o funcionário que comunicou o risco: uma chefia não abre comunicados de risco.');
      if(edit) return A.put('seg_riscos', x.id, Object.assign({}, A.clean(x), v, {hist:hist(x,'Editou')}));
      var o=Object.assign({numero:prox('seg_riscos','CR'), estado:'Por validar', origemPapel:!!lido, registadoPor:eu(), registadoPorChefia:chefia}, v, {hist:hist({},lido?'Digitalizou o formulário em papel':'Submeteu')});
      if(lido && lido.img) o.foto=await miniatura(lido.img.url);
      var id=await A.add('seg_riscos', o); A.toast('Comunicado '+o.numero+' submetido: segue para validação do supervisor.');
      if(supervisor() && id) setTimeout(function(){ var n=A.get('seg_riscos',id); if(n) validarForm(n) }, 400) } });
}
/* fotografia guardada pequena (fica no registo para comparar com o papel) */
function miniatura(url){ return new Promise(function(res){ var im=new Image(); im.onload=function(){ var k=Math.min(1,900/Math.max(im.width,im.height)), c=document.createElement('canvas'); c.width=Math.round(im.width*k); c.height=Math.round(im.height*k); c.getContext('2d').drawImage(im,0,0,c.width,c.height); res(c.toDataURL('image/jpeg',0.6)) }; im.onerror=function(){ res('') }; im.src=url }) }
async function lerPapel(){
  var r=await Seg.foto('Identificação e comunicação interna de riscos', CAMPOS_RISCO); if(!r) return;
  A.closeModal(); riscoForm(null, r);
}
function pdfRisco(r){ Seg.gerar({titulo:r.numero, textos:Seg.doc.riscoTextos(r), rotulos:{maquina:'Máquina / Posto', posto:'Posto de trabalho', descricao:'Descrição do risco', acaoImediataQual:'Ação imediata'},
  paginas:function(l,tr){ return [Seg.doc.risco(r,l,tr)] }, nome:function(l){ return Seg.nomeFicheiro(r.numero+' - comunicado de risco'+(l==='pt'?'':' '+l.toUpperCase())) }}) }
async function enviarRisco(r, para, cc, nota, contestado){
  var p; try{ p=await Seg.pdf([Seg.doc.risco(r,'pt')], r.numero) }catch(e){ p=null }
  var txt='Olá '+String(para.nome||'').split(' ')[0]+',\n\n'+(contestado? 'O comunicado de risco '+r.numero+' passou para si (contestado por '+contestado+').' : 'Foi-lhe atribuído o comunicado de risco '+r.numero+'.')+
    '\n\nMáquina / posto: '+(r.maquina||'–')+'\nTipo: '+(r.tipo||'–')+'\nPrioridade: '+(r.prioridade||'–')+'\nDescrição: '+(r.descricao||'')+(nota?'\n\nNota: '+nota:'')+
    '\n\nNo FLOW, aceite e proponha a ação e a semana de fim, ou conteste se não for consigo:\n'+link('risco-'+r.id)+'\n\n'+eu()+' · FLOW Graphicsleader';
  if(!para.email){ cc=lista(Array.isArray(cc)? cc.join(',') : cc);
    if(!cc.length){ A.toast(para.nome+' não tem email no FLOW: o comunicado ficou atribuído, mas avise-o pessoalmente.'); return false }
    txt='(Enviado só em cópia: '+para.nome+' ainda não tem email no FLOW. Passe-lhe esta informação.)\n\n'+txt }
  var ok=await mail(para.email||cc, para.email? cc : '', '[FLOW] Comunicado de risco '+r.numero+' · '+(r.maquina||''), txt, p? [{name:r.numero+' - comunicado de risco.pdf', mime:'application/pdf', b64:p.b64}] : []);
  if(ok) A.toast(para.email? 'Email enviado a '+para.email+'.' : para.nome+' não tem email: enviado só às cópias.'); return ok;
}
function respDe(p){ var o={uid:p.uid||'', nome:p.nome, email:p.email||''}; if(/^op:/.test(p.id)) o.op=p.id.slice(3); return o }
function validarForm(r){
  var us=pessoas(), c=cfg();
  A.openForm({title:'Validar '+r.numero, intro:'Confirme a classificação e escolha quem fica responsável. Ao validar, o FLOW envia o email com o PDF ao responsável (e cópia aos endereços abaixo).',
    values:{prioridade:r.prioridade||'', area:r.area||'', areaComunicante:r.areaComunicante||'', funcao:r.funcao||'', numSup:r.numSup||'', resp:r.resp&&(r.resp.uid||(r.resp.op? 'op:'+r.resp.op : ''))||'', cc:(r.cc||[]).join(', ')||c.cc, enviar:true},
    fields:[{k:'prioridade',l:'Prioridade',t:'select',o:PRIOR,req:1,help:'Probabilidade × consequência'},{k:'area',l:'Área afetada',t:'select',o:AREAS,req:1},
      {k:'areaComunicante',l:'Área do comunicante',t:'select',o:AREAS},{k:'funcao',l:'Função do comunicante',t:'select',o:['Operador','Auxiliar']},{k:'numSup',l:'Numeração do supervisor',ph:'Ex.: PCV_32'},
      {t:'sep',l:'Responsável'},{k:'resp',l:'Responsável pelas ações',t:'select',o:us.map(opPessoa),full:1,help:'Utilizadores do FLOW, pessoas do mestre e nomes já usados no PDCA'},{k:'outro',l:'Ou escreva o nome (se não estiver na lista)',full:1},{k:'outroEmail',l:'Email dessa pessoa (opcional)',t:'email'},
      {k:'cc',l:'Cópia (cc)',full:1,help:'Endereços separados por vírgula'},{k:'nota',l:'Nota para o responsável',t:'textarea',rows:2},{k:'enviar',l:'Enviar o email com o PDF ao responsável',t:'check',full:1}],
    ok:'Validar e enviar',
    submit:async function(v){ var u=v.outro? pessoaOutra(v.outro, v.outroEmail) : pessoaDe(v.resp); if(!u) throw A.uerr('Escolha o responsável ou escreva o nome.');
      var o=Object.assign({}, A.clean(r), {prioridade:v.prioridade, area:v.area, areaComunicante:v.areaComunicante, funcao:v.funcao, numSup:v.numSup, estado:'Atribuído',
        resp:respDe(u), cc:lista(v.cc), validacao:{uid:S.uid||'', nome:eu(), em:A.nowIso()}, hist:hist(r,'Validou e atribuiu a '+u.nome, v.nota)});
      await A.put('seg_riscos', r.id, o);
      if(v.enviar) enviarRisco(Object.assign({id:r.id},o), o.resp, o.cc, v.nota) } });
}
function aceitarForm(r){
  A.openForm({title:'Aceitar '+r.numero, intro:'Proponha a ação e a semana em que fica feita. Entra no PDCA de segurança; o sino avisa quando o prazo se aproxima e fica a vermelho se passar.',
    values:{acao:'', responsavel:r.resp && !r.resp.uid && !souResp(r)? r.resp.nome : eu(), dataInicio:A.today(), semanaFim:semanaDe(somaDias(A.today(),14))},
    fields:[{k:'acao',l:'Ação proposta',t:'textarea',req:1,rows:3,ph:'O que vai ser feito para eliminar ou reduzir o risco'},{k:'responsavel',l:'Responsável de realização',req:1,list:'segUsers'},
      {k:'dataInicio',l:'Data de início',t:'date',req:1},{k:'semanaFim',l:'Semana de fim',t:'week',req:1},{k:'custo',l:'Custo previsto (€)',t:'number'},{k:'obs',l:'Observações',t:'textarea',rows:2}],
    after:dlPessoas,
    ok:'Aceitar',
    submit:async function(v){
      await A.add('seg_acoes',{origem:'Comunicado de risco', ref:r.id, refNum:r.numero, area:r.area||'', maquina:r.maquina||'', posto:r.funcao||'', colaborador:r.comunicante||'', areaComunicante:r.areaComunicante||'',
        prioridade:r.prioridade||'', numSup:r.numSup||'', acao:v.acao, dataInicio:v.dataInicio, responsavel:v.responsavel, respUids:uidsDe(v.responsavel).concat(S.uid?[S.uid]:[]).filter(function(x,i,a){ return a.indexOf(x)===i }),
        estado:'Em curso', dataFim:dataDaSemana(v.semanaFim), custo:v.custo, obs:v.obs||''});
      await A.put('seg_riscos', r.id, Object.assign({}, A.clean(r), {estado:'Aceite', aceiteEm:A.nowIso(), hist:hist(r,'Aceitou e propôs a ação', v.acao)})) } });
}
function contestarForm(r){
  A.openForm({title:'Contestar '+r.numero, intro:'Se este comunicado não é consigo, passe-o à pessoa certa. Ela recebe o email e fica responsável; o supervisor que validou fica em cópia.',
    fields:[{k:'novo',l:'Passar para',t:'select',o:pessoas().filter(function(u){ return u.id!==S.uid }).map(opPessoa),full:1},{k:'outro',l:'Ou escreva o nome (se não estiver na lista)',full:1},{k:'outroEmail',l:'Email dessa pessoa (opcional)',t:'email'},{k:'motivo',l:'Motivo',t:'textarea',req:1,rows:2}],
    ok:'Passar',
    submit:async function(v){ var u=v.outro? pessoaOutra(v.outro, v.outroEmail) : pessoaDe(v.novo); if(!u) throw A.uerr('Escolha a pessoa ou escreva o nome.');
      var de=(r.resp&&r.resp.nome)||eu(), o=Object.assign({}, A.clean(r), {resp:respDe(u), hist:hist(r,'Contestou e passou a '+u.nome, v.motivo)});
      await A.put('seg_riscos', r.id, o);
      var val=r.validacao&&userDe(r.validacao.uid); enviarRisco(Object.assign({id:r.id},o), o.resp, (r.cc||[]).concat(val&&val.email?[val.email]:[]), v.motivo, de) } });
}
function riscoDetalhe(id){
  var r=A.get('seg_riscos',id); if(!r){ A.toast('Comunicado não encontrado.'); return }
  var e=estadoR(r), acs=Seg.acoesDe(r.id), row=function(l,v){ return v==null||v===''? '' : '<div><dt>'+esc(l)+'</dt><dd>'+v+'</dd></div>' };
  var bts='<button class="btn" id="rdX">Fechar</button><button class="btn" id="rdPdf">PDF</button>';
  if(e==='Por validar' && supervisor()) bts+='<button class="btn" id="rdEd">Editar</button><button class="btn primary" id="rdVal">Validar e atribuir</button>';
  else if(e==='Atribuído' && souResp(r)) bts+='<button class="btn" id="rdCont">Contestar</button><button class="btn primary" id="rdAc">Aceitar e propor ação</button>';
  else if(e==='Atribuído' && supervisor()) bts+='<button class="btn" id="rdCont">Mudar responsável</button><button class="btn" id="rdRe">Reenviar email</button>'+(r.resp && !r.resp.uid? '<button class="btn primary" id="rdAc" title="'+esc(r.resp.nome)+' ainda não tem conta no FLOW">Aceitar por '+esc(String(r.resp.nome).split(' ')[0])+'</button>' : '');
  if((e==='Em curso'||e==='Fechado') && (souResp(r)||supervisor())) bts+='<button class="btn" id="rdMais">+ Ação</button>';
  if(gestor() && e!=='Por validar') bts+='<button class="btn" id="rdEd">Editar</button>';
  if(window.Projetos) bts=Projetos.botao('#risco-'+r.id, 'Comunicado '+r.numero)+bts;   /* levar a um projeto (PDCA) */
  A.showModal('<h2><span class="mono">'+esc(r.numero)+'</span> '+pillEstado(e)+' '+pillPrio(r.prioridade)+'</h2>'+
    '<dl class="detail">'+row('Máquina / posto',esc(r.maquina))+row('Posto de trabalho',esc(r.posto))+row('Comunicante',esc(r.comunicante||'(anónimo)'))+row('Data do risco',r.dataRisco&&fdate(r.dataRisco))+row('Comunicado a',fdate(r.dataComunicacao))+
      row('Danos',[r.danosPessoais?'Pessoais':'',r.danosMateriais?'Materiais':''].filter(Boolean).join(' e '))+row('Tipo',esc(r.tipo))+row('Área afetada',esc(r.area))+row('Responsável',r.resp?esc(r.resp.nome)+' <span class="small muted">'+esc(r.resp.email||'')+'</span>':'')+
      '<div class="full"><dt>Descrição</dt><dd>'+esc(r.descricao)+'</dd></div>'+(r.acaoImediata?'<div class="full"><dt>Ação imediata</dt><dd>'+esc(r.acaoImediata)+(r.acaoImediataQual?' — '+esc(r.acaoImediataQual):'')+'</dd></div>':'')+'</dl>'+
    (acs.length? '<h3 style="margin:10px 0 4px">Ações no PDCA</h3>'+acs.map(function(a){ return '<div class="small" style="display:flex;gap:8px;align-items:baseline;border-top:1px solid var(--line);padding:5px 0"><span style="flex:1">'+esc(a.acao)+' <span class="muted">· '+esc(a.responsavel||'')+'</span></span><span class="mono">'+semCurta(a.dataFim)+'</span>'+pillEstado(atrasada(a)?'Atrasada':a.estado)+'</div>' }).join('') : '')+
    (r.foto?'<details style="margin-top:8px"><summary class="small">Fotografia do formulário em papel</summary><img src="'+r.foto+'" alt="" style="max-width:100%;border:1px solid var(--line);border-radius:8px;margin-top:6px"></details>':'')+
    '<details style="margin-top:8px"><summary class="small">Histórico ('+(r.hist||[]).length+')</summary>'+(r.hist||[]).map(function(h){ return '<div class="small" style="padding:3px 0"><span class="mono muted">'+esc(String(h.em).slice(0,16).replace('T',' '))+'</span> <b>'+esc(h.nome||'')+'</b> '+esc(h.acao)+(h.nota?' — <i>'+esc(h.nota)+'</i>':'')+'</div>' }).join('')+'</details>'+
    '<div class="foot">'+bts+'</div>',
    function(){ $('rdX').onclick=A.closeModal; $('rdPdf').onclick=function(){ pdfRisco(r) };
      if($('rdVal')) $('rdVal').onclick=function(){ validarForm(r) }; if($('rdAc')) $('rdAc').onclick=function(){ aceitarForm(r) }; if($('rdCont')) $('rdCont').onclick=function(){ contestarForm(r) };
      if($('rdEd')) $('rdEd').onclick=function(){ riscoForm(r) };
      if($('rdRe')) $('rdRe').onclick=async function(){ this.disabled=true; await enviarRisco(r, r.resp, r.cc||[], 'Reenvio') };
      if($('rdMais')) $('rdMais').onclick=function(){ acaoForm(null,{origem:'Comunicado de risco', ref:r.id, refNum:r.numero, area:r.area, maquina:r.maquina, colaborador:r.comunicante, prioridade:r.prioridade, numSup:r.numSup, responsavel:(r.resp&&r.resp.nome)||eu()}) } });
}
function riscosHtml(){
  var t=A.tab('seg_r','todos'), q=A.norm(F('rQ','')), todos=riscos();
  var porVal=todos.filter(function(r){ return estadoR(r)==='Por validar' }), meus=todos.filter(function(r){ return estadoR(r)==='Atribuído' && souResp(r) });
  var rows=todos.filter(function(r){ var e=estadoR(r); if(t==='validar' && e!=='Por validar') return false; if(t==='meus' && !souResp(r)) return false; if(t==='curso' && e!=='Em curso' && e!=='Atribuído') return false;
      return !q || A.norm([r.numero,r.maquina,r.posto,r.descricao,r.comunicante,r.resp&&r.resp.nome,r.numSup].join(' ')).indexOf(q)>=0 }).sort(A.by('numero',-1));
  return A.head({c:C,mod:MOD,title:'Comunicados de risco',p:'O operador preenche (na app ou em papel); o supervisor valida e escolhe o responsável; o responsável aceita e propõe a ação, que segue no PDCA.',
      acts:'<button class="btn" id="crPapel">Ler formulário em papel</button><button class="btn primary" id="crNew">+ Novo comunicado</button>'+(gestor()?'<button class="btn" id="segCfg">Configurar</button>':'')})+
    A.kpis([{v:porVal.length,l:'Por validar',cls:porVal.length?'warn':''},{v:todos.filter(function(r){ return estadoR(r)==='Atribuído' }).length,l:'À espera do responsável'},{v:meus.length,l:'Atribuídos a mim',cls:meus.length?'bad':''},
      {v:todos.filter(function(r){ return estadoR(r)==='Em curso' }).length,l:'Com ações em curso'},{v:todos.filter(function(r){ return estadoR(r)==='Fechado' && String(r.dataComunicacao||'').slice(0,4)===A.today().slice(0,4) }).length,l:'Fechados este ano'}])+
    A.tabs('seg_r',[['todos','Todos'],['validar','Por validar ('+porVal.length+')'],['meus','Atribuídos a mim ('+meus.length+')'],['curso','Em curso']],t)+
    '<div class="filters"><input type="search" data-sf="rQ" placeholder="Procurar n.º, máquina, descrição, pessoa…" value="'+esc(F('rQ',''))+'"></div>'+
    A.table(rows,[{l:'N.º',v:function(r){ return '<b class="mono">'+esc(r.numero)+'</b>'+(r.origemPapel?' <span class="pill mute" title="Digitalizado do papel">papel</span>':'') }},{l:'Data',v:function(r){ return '<span class="mono small">'+fdate(r.dataComunicacao)+'</span>' }},
      {l:'Máquina / posto',v:function(r){ return esc(r.maquina||'–') }},{l:'Risco',v:function(r){ return '<span class="small">'+esc(String(r.descricao||'').slice(0,110))+'</span>' }},
      {l:'Comunicante',v:function(r){ return esc(r.comunicante||'(anónimo)') }},{l:'Prioridade',v:function(r){ return pillPrio(r.prioridade) }},{l:'Responsável',v:function(r){ return esc(r.resp&&r.resp.nome||'–') }},
      {l:'Estado',v:function(r){ var a=Seg.acoesDe(r.id), at=a.filter(atrasada).length; return pillEstado(estadoR(r))+(at?' <span class="pill bad">'+at+' atrasada'+(at>1?'s':'')+'</span>':'') }}],
      {click:1,max:500,empty:'Ainda sem comunicados. Use “+ Novo comunicado” ou “Ler formulário em papel”.'});
}
function riscosBind(r){ bindF(r);
  A.bindRows(r, riscoDetalhe);
  $('crNew').onclick=function(){ riscoForm(null) }; $('crPapel').onclick=lerPapel;
  if($('segCfg')) $('segCfg').onclick=cfgForm;
}
A.register('riscos',{html:riscosHtml, bind:riscosBind});
A.registerPrefix('risco-',{html:riscosHtml, bind:function(r){ riscosBind(r); var id=A.routeArg(); if(S._rAberto!==id && A.get('seg_riscos',id)){ S._rAberto=id; setTimeout(function(){ riscoDetalhe(id) },50) } }});

/* ======================= ACIDENTES ======================= */
function acidentes(){ return A.list('seg_acidentes') }
function prazoInv(a){ return a.prazoInv || (a.data? somaDias(a.data,5) : '') }
/* situação atual da baixa (pedido do João, 21/12/2026): de baixa até à data de regresso */
function situacaoBaixa(a){ if(a.baixa!=='Com baixa') return ''; var r=a.regresso||''; if(r && r<=A.today()) return 'Regressou'; if(r) return 'De baixa'; return a.importado? 'Por confirmar' : 'De baixa' }
function pillSituacao(a){ var s=situacaoBaixa(a), r=a.regresso||'';
  return s==='Regressou'? '<span class="pill ok">Regressou · '+fdate(r)+'</span>' : s==='De baixa'? '<span class="pill bad">De baixa'+(r?' · regressa '+fdate(r):'')+'</span>' : s? '<span class="pill warn" title="Indique a data de regresso em Editar">Por confirmar</span>' : '<span class="muted">–</span>' }
/* investigação: Realizada, Não aplicável (não é acidente verdadeiro, a pessoa já saiu…), Rascunho (guardada sem concluir) ou por fazer */
function estadoInv(a){ if(a.invNA) return 'Não aplicável'; if(a.invEm) return 'Realizada'; if(a.invRascunho) return 'Rascunho'; if(a.importado) return 'Por rever'; var p=prazoInv(a); return p && p<A.today()? 'Atrasada' : 'Por fazer' }
/* ---------- fotografias do acidente (pedido do João, 21/12/2026) ----------
   Cada fotografia (até 1600 px) fica em seg_afotos/<acidente>_<id>, lida só ao abrir (coleção reservada, como o acidente);
   no acidente fica a lista fotosAc [{id, nome, em, por, mini}] com uma miniatura pequena para mostrar sem ler a fotografia. */
function reduzImg(file, max, q){ return new Promise(function(res, rej){ var rd=new FileReader(); rd.onload=function(){ var im=new Image(); im.onload=function(){
  var k=Math.min(1, max/Math.max(im.width, im.height)), cv=document.createElement('canvas'); cv.width=Math.round(im.width*k); cv.height=Math.round(im.height*k);
  cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); res(cv.toDataURL('image/jpeg', q)) }; im.onerror=function(){ rej(new Error('Não foi possível ler a imagem '+file.name)) }; im.src=rd.result }; rd.onerror=rej; rd.readAsDataURL(file) }) }
function fotosBloco(){ return '<div class="sg-fotos"><b>Fotografias</b> <span class="small muted">da zona, da máquina, dos materiais ou da lesão: ficam só com o acidente (no telemóvel abre a câmara)</span><div class="sg-fg" id="fgL"></div>'+
  '<label class="btn sm"><input type="file" id="fgIn" accept="image/*" multiple hidden>+ Fotografias</label></div>' }
function verFoto(acid, f){ var mostrar=function(src){ var d=document.createElement('div'); d.className='sg-ver'; d.innerHTML='<img alt="'+esc(f.nome||'')+'" src="'+src+'"><span class="small">'+esc(f.nome||'')+' · tocar para fechar</span>'; d.onclick=function(){ d.remove() }; document.body.appendChild(d) };
  if(f.foto) return mostrar(f.foto);
  S.db.doc('seg_afotos/'+acid+'_'+f.id).get().then(function(d){ if(d && d.foto) mostrar(d.foto); else A.toast('Fotografia não encontrada.') }).catch(function(){ A.toast('Não foi possível abrir a fotografia.') }) }
function fotosGrelha(acid, L, tirar){ return (L||[]).map(function(f,k){ return '<span class="sg-ft"><img src="'+f.mini+'" alt="'+esc(f.nome||'Fotografia')+'" data-fv="'+k+'" title="'+esc(f.nome||'')+'">'+(tirar?'<button type="button" class="btn sm ghost" data-fx="'+k+'" title="Tirar">×</button>':'')+'</span>' }).join('') }
function fotosBind(box, acid, L0){ var st={L:(L0||[]).slice(), tirar:[]}, el=box.querySelector('#fgL'), inp=box.querySelector('#fgIn'); if(!el) return null;
  var draw=function(){ el.innerHTML=fotosGrelha(acid, st.L, 1);
    el.querySelectorAll('[data-fv]').forEach(function(i){ i.onclick=function(){ verFoto(acid, st.L[+i.dataset.fv]) } });
    el.querySelectorAll('[data-fx]').forEach(function(b){ b.onclick=function(){ var f=st.L.splice(+b.dataset.fx,1)[0]; if(f && !f.foto) st.tirar.push(f.id); draw() } }) };
  inp.onchange=async function(){ var fs=Array.prototype.slice.call(inp.files||[]); inp.value='';
    for(var i=0;i<fs.length;i++){ try{ var foto=await reduzImg(fs[i],1600,0.72); if(foto.length>900000) foto=await reduzImg(fs[i],1200,0.55);
      st.L.push({id:Date.now().toString(36)+Math.random().toString(36).slice(2,6), nome:fs[i].name, em:A.nowIso(), por:eu(), mini:await reduzImg(fs[i],220,0.6), foto:foto}); draw() }catch(e){ A.toast(e.message||String(e)) } } };
  draw();
  return { mudou:function(){ return st.tirar.length || st.L.some(function(f){ return f.foto }) },
    /* grava as novas, apaga as tiradas e devolve a lista para o acidente */
    gravar:async function(id){ for(var i=0;i<st.L.length;i++){ var f=st.L[i]; if(f.foto){ await A.put('seg_afotos', id+'_'+f.id, {ref:id, nome:f.nome, foto:f.foto}); delete f.foto } }
      for(var j=0;j<st.tirar.length;j++) await A.del('seg_afotos', id+'_'+st.tirar[j]).catch(function(){});
      st.tirar=[]; return st.L.map(function(f){ return {id:f.id, nome:f.nome||'', em:f.em||'', por:f.por||'', mini:f.mini} }) } } }
function acidForm(a){
  var fb=null, edit=!!(a&&a.id), x=Object.assign({data:A.today(), mando:eu(), fotos:'Não', baixa:'Sem baixa', assistencia:'Primeiros socorros na empresa'}, a||{});
  A.openForm({title:edit?'Acidente '+x.numero:'Reportar acidente', intro:edit?'':'Só os factos. O FLOW gera o parte interno do grupo (ES / PT / EN / FR) e conta 5 dias para a investigação.',
    values:x,
    fields:[{k:'data',l:'Data',t:'date',req:1},{k:'hora',l:'Hora do acidente',ph:'Ex.: 17h30',req:1},
      {k:'nome',l:'Nome da pessoa acidentada',req:1,list:'segOps'},{k:'empresa',l:'Empresa (se for de ETT)',ph:'Ex.: Randstad'},
      {k:'posto',l:'Posto de trabalho / setor',req:1},{k:'mando',l:'Chefia da pessoa acidentada',req:1},
      {k:'assistencia',l:'Local da assistência',t:'select',o:ASSIST,req:1},{k:'baixa',l:'Baixa médica',t:'select',o:['Sem baixa','Com baixa'],req:1},
      {k:'diasBaixa',l:'Dias de baixa (até agora)',t:'number'},{k:'regresso',l:'Data de regresso (em branco = ainda de baixa)',t:'date'},
      {k:'fotos',l:'Foram tiradas fotografias da zona / máquina / materiais?',t:'select',o:['Sim','Não']},{k:'testemunhas',l:'Testemunhas',ph:'Nomes, ou em branco se não houve'},
      {k:'descricao',l:'Descrição do ocorrido (só factos, sem opiniões)',t:'textarea',req:1,rows:5},{t:'html',html:fotosBloco()}],
    after:function(box){ var dl=document.createElement('datalist'); dl.id='segOps'; dl.innerHTML=A.operadores().map(function(o){ return '<option value="'+esc(o.nome)+'">' }).join(''); box.appendChild(dl); fb=fotosBind(box, x.id||'', x.fotosAc) },
    del: edit && gestor()? function(){ return A.del('seg_acidentes', x.id) } : null,
    ok: edit? 'Guardar' : 'Registar',
    submit:async function(v){
      if(edit){ var e2=Object.assign({}, A.clean(A.get('seg_acidentes',x.id)||x), v, {prazoInv:somaDias(v.data,5)}); if(fb && fb.mudou()){ e2.fotosAc=await fb.gravar(x.id); if(e2.fotosAc.length) e2.fotos='Sim' } return A.put('seg_acidentes', x.id, e2) }
      var o=Object.assign({numero:prox('seg_acidentes','AT'), prazoInv:somaDias(v.data,5), enviarA:cfg().enviarA}, v);
      var id=await A.add('seg_acidentes', o);
      if(id && fb && fb.mudou()){ o.fotosAc=await fb.gravar(id); if(o.fotosAc.length) o.fotos='Sim'; await A.put('seg_acidentes', id, o) } setTimeout(function(){ if(id) acidDetalhe(id) },400) } });
}
function notificar(a){
  var env=(a.enviarA&&a.enviarA.length? a.enviarA : cfg().enviarA).filter(function(e){ return e[1] }), para=env.map(function(e){ return e[1] });
  if(!para.length){ A.toast('Configure primeiro a lista "Enviar a" (botão Configurar).'); return }
  A.showModal('<h2>Enviar a notificação · '+esc(a.numero)+'</h2><p class="muted" style="margin:-6px 0 0">Vai o parte interno de notificação em espanhol (modelo do grupo), em PDF, para:</p><p class="small mono">'+para.map(esc).join('<br>')+'</p>'+
    '<label class="fld">Cópia (cc)<input id="anCc" value="'+esc(cfg().ccAcid||'')+'"></label><div class="foot"><button class="btn" id="anX">Cancelar</button><button class="btn primary" id="anOk">Enviar</button></div>',
    function(){ $('anX').onclick=A.closeModal; $('anOk').onclick=async function(){ this.disabled=true; this.textContent='A enviar…';
      var tr=null; try{ tr=(await Seg.traduzir(Seg.doc.notificacaoTextos(a),'es')).tr }catch(e){}
      var p; try{ p=await Seg.pdf([Seg.doc.notificacao(a,'es',tr)], a.numero) }catch(e){ A.toast('Não foi possível gerar o PDF.'); this.disabled=false; return }
      var ok=await mail(para, $('anCc').value, 'Notificación de accidente · Graphicsleader · '+fdate(a.data)+' '+(a.hora||''), 'Adjunto el parte interno de notificación de accidente ('+a.numero+').\n\nPlanta: Hinojosa Packaging Graphicsleader\nFecha: '+fdate(a.data)+' '+(a.hora||'')+'\n\n'+eu(), [{name:a.numero+' - Parte interno de notificacion.pdf', mime:'application/pdf', b64:p.b64}]);
      if(ok){ await A.put('seg_acidentes', a.id, Object.assign({}, A.clean(a), {notificadoEm:A.nowIso(), notificadoPor:eu()})); A.closeModal(); A.toast('Notificação enviada.') } else { this.disabled=false; this.textContent='Enviar' } } });
}
/* sugestão de medidas: Claude (Apps Script v5) ou, sem ele, regras simples pelas palavras do relato */
var REGRAS=[[/x-?ato|estilete|navalha|lamina/,['Substituir o x-ato por faca de segurança com lâmina retrátil','Rever a instrução de trabalho do corte manual e formar a equipa','Garantir luvas anticorte no posto']],
  [/ental|centra|aperta|prens|esmag/,['Rever a consignação / bloqueio de energias para intervenções na máquina (LOTO)','Colocar o rearme da segurança em local visível para quem intervém','Formar os operadores na intervenção com a máquina parada e consignada']],
  [/empilhad|porta.?palete|stacker/,['Rever a circulação e a sinalização das zonas de empilhadores','Verificar o cumprimento do cinto e da velocidade','Formação de reciclagem de condução']],
  [/queda|escorreg|trope|escada/,['Corrigir o piso / acesso e sinalizar o desnível','Rever a arrumação e limpeza da zona','Verificar o calçado de segurança']],
  [/quimic|tinta|solvente|verniz|olho/,['Rever a ficha de segurança do produto e o EPI obrigatório','Garantir lava-olhos e bacias de retenção na zona','Formar a equipa no manuseamento do produto']],
  [/costas|lombar|peso|carga|levant/,['Avaliar a movimentação manual de cargas no posto','Introduzir meios mecânicos de elevação','Formação em movimentação manual de cargas']]];
function sugerirLocal(a){ var t=A.norm([a.descricao,a.posto,(a.inv||{}).factos].join(' ')), m=[]; REGRAS.forEach(function(r){ if(r[0].test(t)) m=m.concat(r[1]) });
  if(!m.length) m=['Analisar o posto com o supervisor e o trabalhador e rever a avaliação de riscos','Rever a instrução de trabalho da tarefa','Partilhar o acidente na reunião de turno (Safety Talk)'];
  return {causas:[], medidas:m.slice(0,4).map(function(d,k){ return {descricao:d, prazoDias:k?30:14} })} }
/* espinha de peixe (Ishikawa, 6M): uma causa por linha em cada categoria; diagrama ao vivo; a causa raiz marca-se na lista */
var M6L={maoobra:'Mão de obra', metodo:'Método', maquina:'Máquina', material:'Material', ambiente:'Meio ambiente', medicao:'Medição'};
var M6A={maoobra:'Formação, experiência, atenção, fadiga, EPI', metodo:'Instrução de trabalho, procedimento, sequência', maquina:'Proteções, encravamentos, avarias, ferramentas',
  material:'Paletes, bobinas, produtos químicos, embalagem', ambiente:'Piso, iluminação, ruído, arrumação, temperatura', medicao:'Sensores, inspeções, controlo, sinalização'};
function espHtml(e, a){ e=e||{}; var c=e.c||{};
  return '<details class="fld full sg-esp"'+(Seg.espVazia(e)?'':' open')+'><summary><b>Análise de causas · espinha de peixe (6M)</b> <span class="small muted">opcional: organiza as causas por categoria e mostra o diagrama</span></summary>'+
    '<label class="fld">Efeito (o que aconteceu)<input id="es_efeito" value="'+esc(e.efeito||String(a.descricao||'').split(/[.\n]/)[0].slice(0,120))+'"></label>'+
    '<div class="sg-esp-g">'+Seg.M6.map(function(k){ return '<label class="fld">'+esc(M6L[k])+'<textarea data-m6="'+k+'" rows="3" placeholder="'+esc(M6A[k])+'">'+esc((c[k]||[]).join('\n'))+'</textarea></label>' }).join('')+'</div>'+
    '<label class="fld">Causa raiz<select id="es_raiz" data-v="'+esc(e.raiz||'')+'"></select></label><div id="es_svg" class="sg-esp-svg"></div>'+
    '<button type="button" class="btn sm" id="es_passar">Passar para "Causas"</button></details>' }
function lerEsp(){ var c={}, box=document.querySelector('.sg-esp'); if(!box) return null;
  box.querySelectorAll('[data-m6]').forEach(function(t){ var l=t.value.split('\n').map(function(x){ return x.replace(/^[-•*]\s*/,'').trim() }).filter(Boolean); if(l.length) c[t.dataset.m6]=l });
  var e={efeito:$('es_efeito').value.trim(), raiz:$('es_raiz').value, c:c}; return Seg.espVazia(e)? null : e }
function bindEsp(box){ var sel=$('es_raiz'); if(!sel) return; var guardada=sel.dataset.v||'';
  var desenhar=function(){ var e=lerEsp()||{efeito:$('es_efeito').value, c:{}}, v=sel.value||guardada, op='<option value="">—</option>';
    Seg.M6.forEach(function(k){ ((e.c||{})[k]||[]).forEach(function(x,j){ op+='<option value="'+k+'_'+j+'">'+esc(M6L[k]+' · '+x)+'</option>' }) });
    sel.innerHTML=op; sel.value=v; if(sel.value!==v) sel.value=''; e.raiz=sel.value; guardada=''; $('es_svg').innerHTML=Seg.espinha(e,'pt') };
  box.querySelectorAll('[data-m6], #es_efeito').forEach(function(t){ t.addEventListener('input', desenhar) }); sel.onchange=desenhar;
  $('es_passar').onclick=function(){ var e=lerEsp(); if(!e){ A.toast('Escreva primeiro as causas nas categorias.'); return }
    var l=[]; Seg.M6.forEach(function(k){ (e.c[k]||[]).forEach(function(x,j){ l.push('- '+M6L[k]+': '+x+(e.raiz===k+'_'+j?' (causa raiz)':'')) }) });
    var ta=$('iv_causas'), ja=ta.value.trim(); ta.value=(ja? ja+'\n' : '')+l.filter(function(x){ return ja.indexOf(x)<0 }).join('\n'); A.toast('Causas passadas para o campo "Causas".') };
  desenhar(); return desenhar }
/* árvore de causas (modelo do grupo, pedido do João 21/12/2026): ACIDENTE → 5 fatores → causa e dois "porquê?" */
var ARVL={atos:'Atos inseguros', condicoes:'Condições inseguras', pessoais:'Fatores pessoais', lideranca:'Fatores de liderança', organizacionais:'Fatores organizacionais'};
var ARVA={atos:'O que a pessoa fez (ex.: mão na zona de entalamento)', condicoes:'Estado da máquina, do posto ou da zona', pessoais:'Perceção do risco, formação, experiência, fadiga',
  lideranca:'Acompanhamento, exemplo, cumprimento dos procedimentos', organizacionais:'Procedimentos, organização e métodos de trabalho'};
function arvHtml(r){ r=r||{};
  return '<details class="fld full sg-esp sg-arv"'+(Seg.arvVazia(r)?'':' open')+'><summary><b>Análise de causas · árvore de causas</b> <span class="small muted">modelo pedido pelo grupo: em cada fator, a causa e, à direita, o porquê dela</span></summary>'+
    '<div class="sg-arv-g">'+Seg.ARV.map(function(k){ var v=r[k]||[]; return '<b class="small">'+esc(ARVL[k])+'</b>'+[0,1,2].map(function(j){
      return '<textarea data-arv="'+k+'" data-j="'+j+'" rows="2" aria-label="'+esc(ARVL[k]+' · nível '+(j+1))+'" placeholder="'+esc(j? 'Porquê?' : ARVA[k])+'">'+esc(v[j]||'')+'</textarea>' }).join('') }).join('')+'</div>'+
    '<div id="ar_svg" class="sg-esp-svg"></div></details>' }
function lerArv(){ var box=document.querySelector('.sg-arv'); if(!box) return null; var r={};
  Seg.ARV.forEach(function(k){ var v=[0,1,2].map(function(j){ var t=box.querySelector('[data-arv="'+k+'"][data-j="'+j+'"]'); return t? t.value.trim() : '' }); while(v.length && !v[v.length-1]) v.pop(); if(v.length) r[k]=v });
  return Seg.arvVazia(r)? null : r }
function bindArv(box){ var d=function(){ $('ar_svg').innerHTML=Seg.arvore(lerArv()||{},'pt') }; box.querySelectorAll('[data-arv]').forEach(function(t){ t.addEventListener('input', d) }); if($('ar_svg')) d() }
/* ---------- classificação do acidente (modelo do grupo: «Registo_Classif Acidentes Trabalho»), base dos indicadores ---------- */
var CLS=[
  ['sexo','Sexo',['Masculino','Feminino']],
  ['idade','Idade',['0 - 17 anos','De 18 a 29 anos','De 30 a 49 anos','De 50 a 64 anos','65 e mais anos']],
  ['habilitacao','Nível de habilitação',['Inferior ao 1.º ciclo do ensino básico','1.º ciclo do ensino básico','2.º ciclo do ensino básico','3.º ciclo do ensino básico','Ensino secundário','Ensino superior de índole profissional','Ensino superior politécnico','Ensino superior universitário','Outros']],
  ['vinculo','Vínculo contratual',['Contrato sem termo','Com contrato a termo certo','Com contrato a termo incerto','Outros']],
  ['horario','Horário praticado',['Horário normal','Horário de turno fixo','Horário de turno rotativo','Horário noturno','Outro horário']],
  ['local','Tipo de local',['Local de produção nas instalações (excluindo meios de transporte)','Fora das instalações da empresa (excluindo meios de transporte)','Nos meios de transporte','In itinere (no percurso casa/trabalho e vice-versa)']],
  ['area','Área funcional (secção do local do acidente)',['Área Administrativa','Serviços Sociais','Pré-Impressão','Corte Papel','Impressão','Estampagem','Contra-colagem','Corte / Vinco','Fecho / colagem','QR / Janelas','Embalamento','Expedição','Manutenção','Logística','IOBOX','Vira-Pilhas','In itinere']],
  ['experiencia','Experiência na atividade',['Habitualmente exercida','Ocasionalmente exercida','Outra (acidentes no trajeto)']],
  ['agente','Agente material',['Veículo','Equipamento','Escadas','Pavimento','Material manipulado','Outro']],
  ['tipo','Tipo de acidente',['Corte','Projeção de materiais','Esforço excessivo','Movimentos em falso','Entaladela','Exposição ou contacto c/ substâncias nocivas','Choque contra objetos','Atingido por objetos','Queda em altura','Queda ao mesmo nível','Outros','In itinere']],
  ['lesaoT','Tipo de lesão',['Luxação','Entorse / distensão','Ferida','Amputação','Fratura','Queimadura','Contusão','Esmagamento / compressão','Lesões provocadas no trajeto','Outro']],
  ['parte','Parte do corpo atingida',['Cabeça','Olho(s)','Face','Costas, incluindo coluna e vértebras','Braço, incluindo cotovelo','Mão(s) / dedo(s)','Tronco','Pescoço','Cóccix / nádegas','Ombros','Peito','Perna, incluindo joelho','Pé(s)','Múltiplas']],
  ['condicoes','Condições perigosas',['Limpeza deficiente','Arrumação deficiente','Equipamento mal concebido','Avaria no equipamento','Ausência de EPI','Inexistente','Outro']],
  ['atos','Atos inseguros',['Não utilização de EPI','EPI inadequados','Distração / imprudência','Falta de formação','Trabalhar c/ equipamento em movimento','Inexistente','Outro']]];
var ANTIG=['Até 1 ano','Mais de 1 até 2 anos','Mais de 2 até 5 anos','Mais de 5 até 10 anos','Mais de 10 até 15 anos','Mais de 15 anos'];
/* anos de casa à data do acidente (pela data de admissão) */
function anosCasa(a){ var c=(a.inv&&a.inv.cls)||{}, d=c.admissao; if(!d || !a.data) return null; return (new Date(a.data+'T12:00:00')-new Date(d+'T12:00:00'))/(365.25*864e5) }
function antigDe(a){ var n=anosCasa(a); if(n==null||n<0) return ((a.inv&&a.inv.cls)||{}).antig||''; return n<=1? ANTIG[0] : n<=2? ANTIG[1] : n<=5? ANTIG[2] : n<=10? ANTIG[3] : n<=15? ANTIG[4] : ANTIG[5] }
function horaDe(a){ var m=/(\d{1,2})\s*[h:]/.exec(a.hora||''); if(!m) return ((a.inv&&a.inv.cls)||{}).hora||''; var x=+m[1]; return x>=6&&x<14? '06:00 - 14:00' : x>=14&&x<22? '14:00 - 22:00' : '22:00 - 06:00' }
function perdidoDe(a){ if(a.baixa!=='Com baixa') return 'Sem baixa (inferior a 1 dia)'; var d=+a.diasBaixa||0; return d<=3? '1 a 3 dias' : d<=30? '4 a 30 dias' : 'Superior a 30 dias de baixa' }
function clsHtml(c, a){ c=c||{}; var op=A.operadores().filter(function(o){ return temNome(a.nome, o.nome) })[0]||{};
  var v=Object.assign({local:/itinere/i.test(a.posto||'')? CLS[5][2][3] : CLS[5][2][0]}, c);
  return '<details class="fld full sg-esp sg-cls" open><summary><b>Classificação do acidente</b> <span class="small muted">modelo do grupo (Registo e classificação de acidentes de trabalho): é a base dos indicadores</span></summary><div class="form">'+
    CLS.map(function(x){ return '<label class="fld">'+esc(x[1])+'<select data-cls="'+x[0]+'"><option value="">—</option>'+x[2].map(function(o){ return '<option'+(o===v[x[0]]?' selected':'')+'>'+esc(o)+'</option>' }).join('')+'</select></label>' }).join('')+
    '<label class="fld">Data de admissão<input type="date" data-cls="admissao" value="'+esc(v.admissao||op.admissao||'')+'"><small id="clsAnt" class="muted"></small></label></div></details>' }
function lerCls(box){ var c={}; box.querySelectorAll('[data-cls]').forEach(function(el){ if(el.value) c[el.dataset.cls]=el.value }); return c }
function bindCls(box, a){ var el=box.querySelector('[data-cls="admissao"]'); if(!el) return; var f=function(){ var x={data:a.data, inv:{cls:{admissao:el.value}}}, n=anosCasa(x);
  $('clsAnt').textContent=n==null||n<0? '' : fmt(n,1)+' anos de casa · '+antigDe(x) }; el.addEventListener('input', f); f() }
function naForm(a){
  A.openForm({title:'Investigação não aplicável · '+a.numero, intro:'Use quando se decide não avançar com a investigação: não foi um acidente de trabalho, a pessoa já não trabalha na empresa, etc. Deixa de contar como investigação por fazer.',
    values:Object.assign({motivo:'Não é um acidente de trabalho'}, a.invNA||{}),
    fields:[{k:'motivo',l:'Motivo',t:'select',o:['Não é um acidente de trabalho','A pessoa já não trabalha na empresa','Outro motivo'],req:1,full:1},{k:'nota',l:'Explicação',t:'textarea',rows:3,req:1,full:1}],
    ok:'Marcar como não aplicável',
    submit:function(v){ return A.put('seg_acidentes', a.id, Object.assign({}, A.clean(a), {invNA:{motivo:v.motivo, nota:v.nota, em:A.nowIso(), por:eu()}})) } });
}
function invForm(a){
  var i=Object.assign({factos:a.descricao||'', realizado:a.mando||eu(), medidas:[]}, a.inv||{}), so=!supervisor();
  var linhaM=function(x,k){ return '<div class="sg-m" data-m="'+k+'"><textarea rows="2" data-mk="descricao" placeholder="Medida">'+esc(x.descricao||'')+'</textarea><input data-mk="responsavel" list="segUsers" placeholder="Responsável" value="'+esc(x.responsavel||'')+'">'+
    '<label class="sg-md"><small>Definida em</small><input type="date" data-mk="inicio" value="'+esc(x.inicio||String(a.invEm||'').slice(0,10)||A.today())+'"></label>'+
    '<label class="sg-md"><small>Conclusão prevista</small><input type="date" data-mk="prazo" value="'+esc(x.prazo||'')+'"></label><input data-mk="verificacao" placeholder="Verificação" value="'+esc(x.verificacao||'')+'"><button type="button" class="btn sm ghost" data-mdel="'+k+'" title="Tirar">×</button>'+(A.get('seg_acoes', A.idKey('at_'+a.id+'_'+k))? '<div class="sg-m-fo small">'+formLista(A.get('seg_acoes', A.idKey('at_'+a.id+'_'+k)))+' <button type="button" class="btn sm ghost" data-fnova="'+esc(A.idKey('at_'+a.id+'_'+k))+'">+ Evidência de formação</button></div>' : '')+'</div>' };
  var o3=function(id,l,opts,v){ return '<label class="fld">'+esc(l)+'<select id="'+id+'"><option value="">—</option>'+opts.map(function(x){ return '<option'+(x===v?' selected':'')+'>'+esc(x)+'</option>' }).join('')+'</select></label>' };
  var tf=function(id,l,v,rows){ return '<label class="fld'+(rows?' full':'')+'">'+esc(l)+(rows?'<textarea id="'+id+'" rows="'+rows+'">'+esc(v||'')+'</textarea>':'<input id="'+id+'" value="'+esc(v||'')+'">')+'</label>' };
  A.showModal('<h2>Investigação · <span class="mono">'+esc(a.numero)+'</span></h2><p class="muted" style="margin:-6px 0 0">'+esc(a.nome)+' · '+fdate(a.data)+' '+esc(a.hora||'')+' · prazo '+fdate(prazoInv(a))+'. Os dados do acidente já vêm preenchidos; as medidas sugeridas revêem-se antes de guardar.</p>'+
    '<div class="form">'+tf('iv_dni','Documento de identificação',i.dni)+tf('iv_formacao','Formação recebida associada ao posto',i.formacao)+
      o3('iv_danos','Avaliação de danos',['Leve','Grave','Muito grave','Mortal'],i.danos)+o3('iv_potencial','Potencial lesivo',['Leve','Grave','Muito grave'],i.potencial)+
      o3('iv_repeticao','Possibilidade de repetição',['Baixa','Média','Alta'],i.repeticao)+o3('iv_recorrencia','Recorrência da causa',['Acidente prévio','Comunicado de risco','Não recorrente'],i.recorrencia)+
      o3('iv_revisao','Rever a avaliação de riscos?',['Sim','Não'],i.revisao)+tf('iv_corpo','Parte do corpo',i.corpo)+tf('iv_lesao','Descrição da lesão',i.lesao)+tf('iv_peca','Peça ou equipamento danificado',i.peca)+
      tf('iv_factos','Forma como se produziu (descrição dos factos)',i.factos,5)+tf('iv_causas','Causas',i.causas,3)+
      '<div class="fld full">'+fotosBloco()+'</div>'+espHtml(i.espinha, a)+arvHtml(i.arvore)+clsHtml(i.cls, a)+
      tf('iv_realizado','Realizado por',i.realizado)+tf('iv_revisto1','Revisto · chefe de produção',i.revisto1)+tf('iv_revisto2','Revisto · coordenador de segurança',i.revisto2)+'</div>'+
    '<h3 style="margin:12px 0 4px;display:flex;gap:8px;align-items:center">Medidas corretoras <button type="button" class="btn sm" id="ivSug">Sugerir causas e medidas</button><button type="button" class="btn sm ghost" id="ivAdd">+ Medida</button></h3>'+
    '<p class="small muted" id="ivSt" style="margin:0 0 4px">Cada medida com responsável entra no PDCA e a pessoa é avisada no sino.</p><div id="ivM">'+(i.medidas||[]).map(linhaM).join('')+'</div>'+
    '<label class="small" style="display:flex;gap:6px;align-items:center;margin-top:8px"><input type="checkbox" id="ivMail" checked> Avisar os responsáveis por email</label>'+
    '<div class="foot"><button class="btn" id="ivX">Cancelar</button>'+(so?'':(a.invEm? '' : '<button class="btn ghost" id="ivNA" title="Não avançar com a investigação">Não aplicável</button><button class="btn" id="ivRas" title="Guarda sem concluir: continua por fazer">Guardar rascunho</button>')+'<button class="btn primary" id="ivOk">Guardar investigação</button>')+'</div>',
  function(box){
    dlPessoas(box);
    var ms=function(){ return Array.prototype.map.call(box.querySelectorAll('.sg-m'),function(d){ var o={}; d.querySelectorAll('[data-mk]').forEach(function(el){ o[el.dataset.mk]=el.value.trim() }); return o }).filter(function(m){ return m.descricao }) };
    var desenhar=function(l){ $('ivM').innerHTML=l.map(linhaM).join(''); bindFormLista($('ivM'), 'A investigação fecha para abrir a ficha de formação. O que não foi guardado perde-se. Continuar?'); box.querySelectorAll('[data-mdel]').forEach(function(b){ b.onclick=function(){ var l2=ms(); l2.splice(+b.dataset.mdel,1); desenhar(l2) } }) };
    desenhar(i.medidas||[]);
    $('ivX').onclick=A.closeModal; $('ivAdd').onclick=function(){ desenhar(ms().concat([{inicio:A.today(), prazo:somaDias(A.today(),30)}])) };
    var redesEsp=bindEsp(box); bindArv(box);
    var ler=function(){ var o={}; ['dni','formacao','danos','potencial','repeticao','recorrencia','revisao','corpo','lesao','peca','factos','causas','realizado','revisto1','revisto2'].forEach(function(k){ o[k]=$('iv_'+k).value.trim() }); o.medidas=ms(); o.espinha=lerEsp(); o.arvore=lerArv(); o.cls=lerCls(box); return o };
    bindCls(box, a); var fb=fotosBind(box, a.id, a.fotosAc);
    var comFotos=async function(o){ if(fb && fb.mudou()){ o.fotosAc=await fb.gravar(a.id); if(o.fotosAc.length) o.fotos='Sim' } return o };
    if($('ivNA')) $('ivNA').onclick=function(){ A.closeModal(); setTimeout(function(){ naForm(a) },50) };
    if($('ivRas')) $('ivRas').onclick=async function(){ var b=this; b.disabled=true;
      try{ var o=await comFotos(Object.assign({}, A.clean(A.get('seg_acidentes',a.id)||a), {inv:ler(), invRascunho:A.nowIso(), invRascPor:eu()})); delete o.invNA; await A.put('seg_acidentes', a.id, o); A.closeModal(); A.toast('Rascunho guardado: a investigação continua por realizar e as medidas ainda não entram no PDCA.') }
      catch(e){ A.toast(err(e)); b.disabled=false } };
    $('ivSug').onclick=async function(){ var b=this; b.disabled=true; $('ivSt').textContent='A preparar sugestões…'; var cur=ler(), s=null, aviso='';
      var caso={posto:a.posto, descricao:a.descricao, factos:cur.factos, lesao:cur.lesao, parteCorpo:cur.corpo, assistencia:a.assistencia, baixa:a.baixa,
        anteriores:acidentes().filter(function(x){ return x.id!==a.id && x.inv }).slice(-5).map(function(x){ return {posto:x.posto, descricao:String(x.descricao||'').slice(0,300), medidas:(x.inv.medidas||[]).map(function(m){ return m.descricao })} })};
      if(A.mail&&A.mail.ok&&A.mail.ok()){ try{ s=await A.mail.acoes(caso) }catch(e){ aviso='Claude indisponível ('+(e&&e.message||e)+'): sugestões pelas palavras do relato. ' } } else aviso='Apps Script por configurar: sugestões pelas palavras do relato. ';
      if(!s) s=sugerirLocal(Object.assign({},a,{inv:cur}));
      if(s.causas && s.causas.length && !$('iv_causas').value.trim()) $('iv_causas').value=s.causas.map(function(c){ return '- '+c }).join('\n');
      /* espinha de peixe e avaliações sugeridas (Apps Script versão 7): só preenchem o que está vazio */
      var es=espDe(s.espinha); if(es && Seg.espVazia(lerEsp())){ var bx=box.querySelector('.sg-esp'); if(bx) bx.open=true; if(es.efeito) $('es_efeito').value=es.efeito;
        Seg.M6.forEach(function(k){ var ta=box.querySelector('[data-m6="'+k+'"]'); if(ta) ta.value=(es.c[k]||[]).join('\n') }); if(redesEsp){ redesEsp(); if(es.raiz){ $('es_raiz').value=es.raiz; redesEsp() } } }
      [['danos',s.danos],['potencial',s.potencial],['repeticao',s.repeticao]].forEach(function(p){ var el=$('iv_'+p[0]); if(el && !el.value && p[1]) el.value=p[1] });
      desenhar(cur.medidas.concat((s.medidas||[]).map(function(m){ return {descricao:m.descricao+(m.tipo?' ('+m.tipo+')':''), inicio:A.today(), prazo:somaDias(A.today(), Math.max(3, Math.min(120, m.prazoDias||30)))} })));
      $('ivSt').textContent=aviso+'Sugestões acrescentadas: reveja, escolha o responsável de cada uma e guarde.'; b.disabled=false };
    if(!a.inv && !so && A.mail && A.mail.ok && A.mail.ok()) setTimeout(function(){ if($('ivSug')) $('ivSug').click() }, 100);
    if($('ivOk')) $('ivOk').onclick=async function(){ var b=this, inv=ler(); b.disabled=true;
      try{
        var orig=a.baixa==='Com baixa'?'Acidente com baixa':'Acidente sem baixa', avisar=[];
        var fim=await comFotos(Object.assign({}, A.clean(A.get('seg_acidentes',a.id)||a), {inv:inv, invEm:a.invEm||A.nowIso(), invPor:eu()})); delete fim.invRascunho; delete fim.invRascPor; delete fim.invNA;
        await A.put('seg_acidentes', a.id, fim);
        /* medidas → PDCA (uma ação por medida, id fixo: guardar de novo atualiza em vez de duplicar) */
        for(var k=0;k<inv.medidas.length;k++){ var m=inv.medidas[k], id=A.idKey('at_'+a.id+'_'+k), ant=A.get('seg_acoes',id), uids=uidsDe(m.responsavel);
          if(!ant || ant.responsavel!==m.responsavel) avisar=avisar.concat(uids);
          await A.put('seg_acoes', id, Object.assign({}, ant? A.clean(ant) : {estado:'Em curso', dataInicio:A.today()}, {dataInicio:m.inicio||(ant&&ant.dataInicio)||A.today(), origem:orig, ref:a.id, refNum:a.numero, area:'', maquina:a.posto||'', colaborador:a.nome||'',
            acao:m.descricao, responsavel:m.responsavel||'', respUids:uids, dataFim:m.prazo||'', verificacao:m.verificacao||'', prioridade:(ant&&ant.prioridade)||'Importante'})) }
        var sobra=Seg.acoesDe(a.id).filter(function(x){ var mm=/_(\d+)$/.exec(x.id); return mm && +mm[1]>=inv.medidas.length && /^at_/.test(x.id) });
        for(var j=0;j<sobra.length;j++) await A.del('seg_acoes', sobra[j].id);
        if($('ivMail').checked && avisar.length){ var em=avisar.filter(function(x,n,l){ return l.indexOf(x)===n }).map(userDe).filter(function(u){ return u&&u.email }).map(function(u){ return u.email });
          if(em.length) mail(em, '', '[FLOW] Ações de segurança atribuídas · '+a.numero, 'Olá,\n\nNa investigação do acidente '+a.numero+' ('+fdate(a.data)+') ficaram ações de segurança a seu cargo:\n\n'+inv.medidas.filter(function(m){ return m.responsavel }).map(function(m){ return '- '+m.descricao+' · '+m.responsavel+' · definida em '+fdate(m.inicio)+' · conclusão prevista '+fdate(m.prazo) }).join('\n')+'\n\nAcompanhe no PDCA de segurança do FLOW:\n'+link('pdca')+'\n\n'+eu(), []) }
        A.closeModal(); A.toast('Investigação guardada: '+inv.medidas.length+' medidas no PDCA.') }
      catch(e){ A.toast(err(e)); b.disabled=false } };
  });
}
function acidDetalhe(id){
  var a=A.get('seg_acidentes',id); if(!a){ A.toast('Acidente não encontrado.'); return }
  var ei=estadoInv(a), acs=Seg.acoesDe(a.id), row=function(l,v){ return v==null||v===''? '' : '<div><dt>'+esc(l)+'</dt><dd>'+v+'</dd></div>' };
  A.showModal('<h2><span class="mono">'+esc(a.numero)+'</span> '+(a.baixa==='Com baixa'?'<span class="pill bad">Com baixa</span>':'<span class="pill warn">Sem baixa</span>')+' '+pillEstado(ei==='Realizada'?'Realizado':ei==='Não aplicável'?'Rejeitado':ei==='Atrasada'?'Atrasada':'Pendente').replace(/>[^<]+</,'>Investigação '+ei.toLowerCase()+'<')+'</h2>'+
    '<dl class="detail">'+row('Acidentado',esc((a.empresa?a.empresa+' – ':'')+a.nome))+row('Data',fdate(a.data)+' '+esc(a.hora||''))+row('Posto',esc(a.posto))+row('Chefia',esc(a.mando))+row('Assistência',esc(a.assistencia))+
      (a.baixa==='Com baixa'? row('Situação atual',pillSituacao(a)) : '')+row('Dias de baixa',a.diasBaixa!=null?fmt(a.diasBaixa,0):'')+row('Notificação ao grupo',a.notificadoEm?'Enviada '+fdate(a.notificadoEm)+' por '+esc(a.notificadoPor||''):'<span style="color:var(--warn)">Por enviar (prazo: 4 horas)</span>')+
      row('Investigação',a.invNA? 'Não aplicável · '+esc(a.invNA.motivo)+(a.invNA.nota?' — '+esc(a.invNA.nota):'')+' <span class="small muted">('+esc(a.invNA.por||'')+', '+fdate(a.invNA.em)+')</span>' : a.invEm?'Realizada '+fdate(a.invEm)+' por '+esc(a.invPor||'') : (a.invRascunho? 'Rascunho guardado '+fdate(a.invRascunho)+' por '+esc(a.invRascPor||'')+' · ' : '')+'Prazo '+fdate(prazoInv(a)))+'<div class="full"><dt>Descrição</dt><dd>'+esc(a.descricao)+'</dd></div></dl>'+
    ((a.fotosAc||[]).length? '<h3 style="margin:10px 0 4px">Fotografias ('+a.fotosAc.length+')</h3><div class="sg-fg" id="adFg">'+fotosGrelha(a.id, a.fotosAc)+'</div>' : '')+
    (a.inv && !Seg.espVazia(a.inv.espinha)? '<h3 style="margin:10px 0 4px">Espinha de peixe (6M)</h3><div class="sg-esp-svg">'+Seg.espinha(a.inv.espinha,'pt')+'</div>' : '')+
    (a.inv && !Seg.arvVazia(a.inv.arvore)? '<h3 style="margin:10px 0 4px">Árvore de causas</h3><div class="sg-esp-svg">'+Seg.arvore(a.inv.arvore,'pt')+'</div>' : '')+
    (acs.length? '<h3 style="margin:10px 0 4px">Medidas no PDCA</h3>'+acs.map(function(x){ return '<div class="small" style="display:flex;gap:8px;align-items:baseline;border-top:1px solid var(--line);padding:5px 0"><span style="flex:1">'+esc(x.acao)+' <span class="muted">· '+esc(x.responsavel||'')+'</span></span><span class="mono">'+semCurta(x.dataFim)+'</span>'+pillEstado(atrasada(x)?'Atrasada':x.estado)+'</div><div class="small" style="padding:0 0 6px">'+formLista(x)+' <button type="button" class="btn sm ghost" data-fnova="'+esc(x.id)+'">+ Evidência de formação</button></div>' }).join('') : '')+
    '<div class="foot">'+(window.Projetos? Projetos.botao('#acidente-'+a.id, 'Acidente '+a.numero) : '')+'<button class="btn" id="adX">Fechar</button>'+(supervisor()?'<button class="btn" id="adEd">Editar</button>':'')+'<button class="btn" id="adN">PDF notificação</button>'+(supervisor()?'<button class="btn" id="adEnv">Enviar notificação ao grupo</button>':'')+
      (a.inv?'<button class="btn" id="adIp">PDF investigação</button>':'')+(supervisor()?'<button class="btn primary" id="adInv">'+(a.invEm?'Abrir investigação':a.inv?'Continuar investigação':'Fazer investigação')+'</button>':'')+'</div>',
  function(box){ bindFormLista(box||document); $('adX').onclick=A.closeModal; if($('adFg')) $('adFg').querySelectorAll('[data-fv]').forEach(function(i){ i.onclick=function(){ verFoto(a.id, a.fotosAc[+i.dataset.fv]) } }); if($('adEd')) $('adEd').onclick=function(){ acidForm(a) };
    $('adN').onclick=function(){ Seg.gerar({titulo:a.numero+' · notificação', textos:Seg.doc.notificacaoTextos(a), rotulos:{posto:'Posto de trabalho',testemunhas:'Testemunhas',descricao:'Descrição do ocorrido'},
      paginas:function(l,tr){ return [Seg.doc.notificacao(a,l,tr)] }, nome:function(l){ return Seg.nomeFicheiro((a.empresa?a.empresa+' - ':'')+a.nome+' AT '+fdate(a.data).replace(/\//g,'-')+' notificacao '+l.toUpperCase()) }}) };
    if($('adEnv')) $('adEnv').onclick=function(){ notificar(a) };
    if($('adIp')) $('adIp').onclick=function(){ Seg.gerar({titulo:a.numero+' · investigação', textos:Seg.doc.investigacaoTextos(a), rotulos:Object.assign({posto:'Setor',formacao:'Formação',corpo:'Parte do corpo',lesao:'Lesão',peca:'Peça danificada',factos:'Descrição dos factos',causas:'Causas',espEfeito:'Espinha de peixe · efeito'},
      a.inv && a.inv.espinha && a.inv.espinha.c? [].concat.apply([], Seg.M6.map(function(k){ return (a.inv.espinha.c[k]||[]).map(function(x,j){ return ['e_'+k+'_'+j, 'Espinha · '+M6L[k]+' '+(j+1)] }) })).reduce(function(o,x){ o[x[0]]=x[1]; return o },{}) : {},
      a.inv && a.inv.arvore? [].concat.apply([], Seg.ARV.map(function(k){ return (a.inv.arvore[k]||[]).map(function(x,j){ return ['a_'+k+'_'+j, 'Árvore · '+ARVL[k]+' '+(j+1)] }) })).reduce(function(o,x){ o[x[0]]=x[1]; return o },{}) : {}),
      paginas:function(l,tr){ return [Seg.doc.investigacao(a,l,tr)] }, nome:function(l){ return Seg.nomeFicheiro('Investigacion de accidentes - '+a.nome+' '+l.toUpperCase()) }}) };
    if($('adInv')) $('adInv').onclick=function(){ invForm(a) } });
}
/* indicadores do modelo do grupo: uma tabela por variável (Designação · N.º · %), como no Excel «Registo_Classif Acidentes Trabalho» */
function classif(L){
  var anos=Array.from(new Set(L.map(function(a){ return String(a.data||'').slice(0,4) }).filter(Boolean))).sort().reverse(), ano=F('clsAno','')||anos[0]||A.today().slice(0,4);
  var X=L.filter(function(a){ return String(a.data).slice(0,4)===ano && !a.invNA }), n=X.length, cl=function(a){ return (a.inv&&a.inv.cls)||{} };
  var MES=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'], DIA=['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
  var V=[['Sexo',CLS[0][2],function(a){ return cl(a).sexo }],['Idade',CLS[1][2],function(a){ return cl(a).idade }],['Nível de habilitação',CLS[2][2],function(a){ return cl(a).habilitacao }],
    ['Vínculo contratual',CLS[3][2],function(a){ return cl(a).vinculo }],['Antiguidade ao serviço',ANTIG,antigDe],['Horário praticado',CLS[4][2],function(a){ return cl(a).horario }],
    ['Hora do acidente',['06:00 - 14:00','14:00 - 22:00','22:00 - 06:00'],horaDe],['Dia do acidente',DIA,function(a){ return a.data? DIA[new Date(a.data+'T12:00:00').getDay()] : '' }],
    ['Mês do acidente',MES,function(a){ return a.data? MES[+a.data.slice(5,7)-1] : '' }]].concat(CLS.slice(5).map(function(x){ return [x[1],x[2],function(a){ return cl(a)[x[0]] }] }))
    .concat([['Tempo perdido',['Sem baixa (inferior a 1 dia)','1 a 3 dias','4 a 30 dias','Superior a 30 dias de baixa'],perdidoDe]]);
  var tab=function(v){ var g={}, sem=0; X.forEach(function(a){ var k=v[2](a); if(k) g[k]=(g[k]||0)+1; else sem++ });
    var ls=v[1].map(function(o){ return {id:o, k:o, n:g[o]||0} });
    return '<div class="panel sg-cl"><div class="ph"><h2>'+esc(v[0])+'</h2>'+(sem?'<span class="small muted">'+sem+' sem classificação</span>':'')+'</div>'+
      A.table(ls,[{l:'Designação',v:function(r){ return esc(r.k) }},{l:'N.º',n:1,v:function(r){ return r.n||'–' }},{l:'%',n:1,v:function(r){ return r.n? pct(r.n,n-sem) : '–' }}])+'</div>' };
  var anosC=X.map(anosCasa).filter(function(x){ return x!=null }), cfx=X.filter(function(a){ return cl(a).horario==='Horário de turno fixo' }).length, crt=X.filter(function(a){ return cl(a).horario==='Horário de turno rotativo' }).length;
  var semCls=X.filter(function(a){ return !Object.keys(cl(a)).length }).length;
  return '<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>Classificação dos acidentes (modelo do grupo)</h2>'+sel('clsAno', anos.length? anos : [ano], 'Ano')+(supervisor()?'<button class="btn sm" id="clsImp" title="Folha «Registo AT» do Excel de classificação do grupo">Importar do Excel do grupo</button>':'')+'</div>'+
    (semCls? '<p class="small muted" style="margin:0 0 6px">'+semCls+' de '+n+' acidentes ainda sem classificação: preencha «Classificação do acidente» na investigação.</p>' : '')+
    kpiBox([[n,'Acidentes em '+ano+(L.some(function(a){ return a.invNA && String(a.data).slice(0,4)===ano })?' (sem os não aplicáveis)':'')],
      [anosC.filter(function(x){ return x>3 }).length+' de '+anosC.length,'Com mais de 3 anos de casa'],[anosC.filter(function(x){ return x>20 }).length+' de '+anosC.length,'Com mais de 20 anos de casa'],
      [cfx,'Em turno fixo'],[crt,'Em turno rotativo']])+
    '<div class="sg-cls-g">'+V.map(tab).join('')+'</div></div>'+mesesAnos(L);
}
/* acidentes por mês, ano a ano (folha «2026» do Excel do grupo) e dias de baixa por setor */
function mesesAnos(L){ var anos=Array.from(new Set(L.map(function(a){ return String(a.data||'').slice(0,4) }).filter(Boolean))).sort().reverse().slice(0,5);
  var M=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'], linhas=anos.map(function(y){ var r={id:y, ano:y, t:0}; M.forEach(function(m,k){ var c=L.filter(function(a){ return !a.invNA && String(a.data).slice(0,7)===y+'-'+('0'+(k+1)).slice(-2) }).length; r[k]=c; r.t+=c }); return r });
  var set={}; L.filter(function(a){ return !a.invNA && String(a.data).slice(0,4)===anos[0] }).forEach(function(a){ var k=((a.inv&&a.inv.cls&&a.inv.cls.area)||a.posto||'(não indicado)'); set[k]=set[k]||{n:0,d:0,cb:0}; set[k].n++; set[k].d+=(+a.diasBaixa||0); if(a.baixa==='Com baixa') set[k].cb++ });
  return '<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>Acidentes por mês, ano a ano</h2></div>'+A.table(linhas,[{l:'Ano',v:function(r){ return '<b>'+r.ano+'</b>' }}].concat(M.map(function(m,k){ return {l:m,n:1,v:function(r){ return r[k]||'–' }} })).concat([{l:'Total',n:1,v:function(r){ return '<b>'+r.t+'</b>' }}]))+'</div>'+
    (anos[0]? '<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>'+anos[0]+' por setor</h2></div>'+A.table(Object.keys(set).sort(function(a,b){ return set[b].d-set[a].d || set[b].n-set[a].n }).map(function(k){ return {id:k, k:k, n:set[k].n, cb:set[k].cb, d:set[k].d} }),
      [{l:'Setor',v:function(r){ return esc(r.k) }},{l:'Acidentes',n:1,v:function(r){ return r.n }},{l:'Com baixa',n:1,v:function(r){ return r.cb||'–' }},{l:'Dias de baixa',n:1,v:function(r){ return r.d||'–' }}])+'</div>' : '') }
/* ---------- aba Gráficos (pedido do João, 21/12/2026): os mesmos dados dos indicadores, para análise ---------- */
function graficos(){
  var L=acidentes().filter(function(a){ return !a.invNA }), anos=Array.from(new Set(L.map(function(a){ return String(a.data||'').slice(0,4) }).filter(Boolean))).sort();
  if(!anos.length || !window.Charts) return '<div class="panel empty">Ainda sem acidentes registados.</div>';
  var ano=F('clsAno','')||anos[anos.length-1], ant=String(+ano-1), X=L.filter(function(a){ return String(a.data).slice(0,4)===ano }), cl=function(a){ return (a.inv&&a.inv.cls)||{} }, h=cfg().horas;
  var M=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'], doMes=function(y,f){ return M.map(function(m,k){ return L.filter(function(a){ return String(a.data).slice(0,7)===y+'-'+('0'+(k+1)).slice(-2) && (!f||f(a)) }).reduce(function(s,a){ return s+(f&&f.soma? f.soma(a) : 1) },0) }) };
  var cb=function(a){ return a.baixa==='Com baixa' };
  var conta=function(f, ordem){ var g={}; X.forEach(function(a){ var k=f(a); if(k) g[k]=(g[k]||0)+1 }); var ks=ordem? ordem.filter(function(k){ return g[k] }) : Object.keys(g).sort(function(a,b){ return g[b]-g[a] }); return ks.map(function(k){ return {l:k, v:g[k], s:pct(g[k],X.length)} }) };
  var painel=function(t, nota, corpo){ return '<div class="panel sg-gr"><div class="ph"><h2>'+esc(t)+'</h2>'+(nota?'<span class="small muted">'+nota+'</span>':'')+'</div>'+corpo+'</div>' };
  var hb=function(t, f, ordem, cor){ return painel(t+' · '+ano, '', Charts.hbars({rows:conta(f, ordem), unit:'', color:cor||'var(--s1)', empty:'Sem dados classificados em '+ano+'.'})) };
  var DIA=['Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado','Domingo'], DS=['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
  var dias=function(a){ return +a.diasBaixa||0 }; dias.soma=dias;
  var porAno=anos.slice(-6);
  return '<div class="ph" style="margin:0 0 10px;display:flex;gap:10px;align-items:center"><span class="small muted">Ano em análise</span>'+sel('clsAno', anos.slice().reverse(), 'Ano')+'<span class="small muted">Sem os acidentes marcados como não aplicáveis. Passe o rato sobre as barras para ver os valores.</span></div>'+
    '<div class="sg-gr-g">'+
    painel('Acidentes por mês', ano+' comparado com '+ant, Charts.bars({cats:M, series:[{name:ano, vals:doMes(ano)},{name:ant, vals:doMes(ant)}], unit:'acid.', min:4, label:'Acidentes por mês'}))+
    painel('Com e sem baixa por ano', '', Charts.bars({cats:porAno, stacked:1, series:[{name:'Com baixa', vals:porAno.map(function(y){ return L.filter(function(a){ return String(a.data).slice(0,4)===y && cb(a) }).length })},{name:'Sem baixa', vals:porAno.map(function(y){ return L.filter(function(a){ return String(a.data).slice(0,4)===y && !cb(a) }).length })}], unit:'acid.', min:4, label:'Com e sem baixa por ano'}))+
    painel('Dias de baixa por mês', ano, Charts.bars({cats:M, series:[{name:'Dias de baixa', vals:doMes(ano, dias), color:'var(--s3)'}], unit:'dias', min:4, label:'Dias de baixa por mês'}))+
    painel('Índice de frequência (IF) por ano', 'acidentes com baixa × 1 000 000 ÷ horas trabalhadas', porAno.some(function(y){ return +h[y] })? Charts.bars({cats:porAno, dec:1, series:[{name:'IF', vals:porAno.map(function(y){ return +h[y]? L.filter(function(a){ return String(a.data).slice(0,4)===y && cb(a) }).length*1e6/h[y] : 0 }), color:'var(--s4)'}], label:'IF por ano'}) : '<div class="cht-empty">Indique as horas trabalhadas em “Configurar”.</div>')+
    hb('Por área funcional', function(a){ return cl(a).area || a.posto })+
    hb('Por tipo de acidente', function(a){ return cl(a).tipo })+
    hb('Por parte do corpo atingida', function(a){ return cl(a).parte })+
    hb('Por agente material', function(a){ return cl(a).agente })+
    hb('Por horário praticado', function(a){ return cl(a).horario }, CLS[4][2], 'var(--s2)')+
    hb('Por antiguidade (anos de casa)', antigDe, ANTIG, 'var(--s2)')+
    hb('Por hora do acidente', horaDe, ['06:00 - 14:00','14:00 - 22:00','22:00 - 06:00'], 'var(--s2)')+
    hb('Por dia da semana', function(a){ return a.data? DS[new Date(a.data+'T12:00:00').getDay()] : '' }, DIA, 'var(--s2)')+
    hb('Por idade', function(a){ return cl(a).idade }, CLS[1][2], 'var(--s2)')+
    hb('Por tempo perdido', perdidoDe, ['Sem baixa (inferior a 1 dia)','1 a 3 dias','4 a 30 dias','Superior a 30 dias de baixa'], 'var(--s2)')+
    hb('Atos inseguros', function(a){ return cl(a).atos })+
    hb('Condições perigosas', function(a){ return cl(a).condicoes })+
    '</div>';
}
/* ---------- importar a classificação do Excel do grupo (folha «Registo AT», pedido do João, 22/12/2026) ----------
   A folha tem uma coluna por acidente (AT 01, AT 02…) e um 1 na linha da opção; não traz nome nem data.
   Cada AT liga-se a um acidente do FLOW pelo mês e dia da semana (por ordem); quem importa confirma ou corrige antes de gravar. */
var CLS_VAR=[['horario','horario'],['hora','hora'],['sexo','sexo'],['antig','antiguidade'],['habilitacao','habilit'],['vinculo','vincul'],['local','tipodelocal'],
  ['area','depart'],['experiencia','experi'],['agente','agente'],['tipo','tipodeacidente'],['lesaoT','tipodelesao'],['parte','partedocorpo'],['condicoes','condic'],['atos','atosinseg'],['idade','idade']];
function clsKey(t){ return String(t==null?'':t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/cc/g,'c').replace(/ct/g,'t').replace(/[^a-z0-9]/g,'') }
function clsOpcoes(k){ if(k==='antig') return ANTIG; if(k==='hora') return ['06:00 - 14:00','14:00 - 22:00','22:00 - 06:00']; var x=CLS.filter(function(c){ return c[0]===k })[0]; return x? x[2] : [] }
function clsOpcao(k, t){ var o=clsOpcoes(k), q=clsKey(t); if(!q) return ''; return o.filter(function(v){ return clsKey(v)===q })[0] || o.filter(function(v){ var w=clsKey(v); return w.indexOf(q)===0 || q.indexOf(w)===0 })[0] || '' }
function clsLerFolha(rows){
  var h=-1, c0=-1; rows.some(function(r, i){ var j=r.findIndex(function(x){ return /^AT\s*0?1$/i.test(String(x).trim()) }); if(j>=0){ h=i; c0=j; return true } });
  if(h<0) return null;
  var ats=[]; for(var j=c0; j<rows[h].length && /^AT\s*\d+/i.test(String(rows[h][j]).trim()); j++) ats.push({n:String(rows[h][j]).trim(), col:j, cls:{}, mes:'', dia:''});
  var vc=c0-5, cur=null, MES=['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'], DIA=['domingo','segunda','terca','quarta','quinta','sexta','sabado'];
  rows.slice(h+1).forEach(function(r){ var t=String(r[vc]==null?'':r[vc]).trim(); if(!t || /^total/i.test(t)) return;
    if(String(r[vc-1]).trim() || String(r[vc+1]).trim()==='%'){ var q=clsKey(t); cur=/^mes$/.test(q)? 'mes' : /^diadoacidente/.test(q)? 'dia' : ((CLS_VAR.filter(function(v){ return q.indexOf(v[1])>=0 })[0]||[])[0]||null); return }
    if(!cur) return;
    ats.forEach(function(a){ if(String(r[a.col]).trim()!=='1') return; var q=clsKey(t);
      if(cur==='mes') a.mes=MES.indexOf(q)+1; else if(cur==='dia') a.dia=DIA.findIndex(function(d){ return q.indexOf(d)===0 });
      else { var o=clsOpcao(cur, t); if(o) a.cls[cur]=o } }) });
  return ats.filter(function(a){ return Object.keys(a.cls).length });
}
function clsImportar(){
  var anos=Array.from(new Set(acidentes().map(function(a){ return String(a.data||'').slice(0,4) }).filter(Boolean))).sort().reverse();
  var ATS=[], par=[];
  A.showModal('<h2>Importar a classificação do Excel do grupo</h2><p class="muted" style="margin:-6px 0 0">Escolha o Excel «Registo_Classif Acidentes Trabalho» do ano. Cada AT é ligado a um acidente do FLOW pelo mês e pelo dia da semana; confirme ou corrija a ligação antes de gravar.</p>'+
    '<div class="fg" style="display:flex;gap:10px;align-items:end;flex-wrap:wrap;margin:10px 0"><label class="fld">Ano<select id="ciAno">'+(anos.length? anos : [A.today().slice(0,4)]).map(function(y){ return '<option>'+y+'</option>' }).join('')+'</select></label>'+
    '<label class="btn">Escolher Excel<input type="file" id="ciF" hidden accept=".xls,.xlsx,.xlsm"></label><label class="small"><input type="checkbox" id="ciSub"> Substituir o que já está preenchido na investigação</label></div>'+
    '<div id="ciSt" class="small muted"></div><div id="ciL"></div><div class="foot"><button class="btn" id="ciX">Fechar</button><button class="btn primary" id="ciOk" disabled>Gravar classificação</button></div>', function(){
    var DIA=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
    var Lano=function(){ var y=$('ciAno').value; return acidentes().filter(function(a){ return String(a.data||'').slice(0,4)===y }).sort(function(a,b){ return String(a.data).localeCompare(String(b.data)) }) };
    var ligar=function(){ var L=Lano(), usados={}; par=ATS.map(function(t){ var dw=function(a){ return new Date(a.data+'T12:00:00').getDay() }, mm=function(a){ return +String(a.data).slice(5,7) };
        var a=L.filter(function(a){ return !usados[a.id] && mm(a)===t.mes && dw(a)===t.dia })[0] || L.filter(function(a){ return !usados[a.id] && mm(a)===t.mes })[0];
        if(a) usados[a.id]=1; return a? a.id : '' }); desenhar() };
    var desenhar=function(){ var L=Lano();
      $('ciL').innerHTML=ATS.length? '<div class="tw"><table class="t"><thead><tr><th>AT</th><th>No Excel</th><th>Acidente do FLOW</th><th>Classificação</th></tr></thead><tbody>'+ATS.map(function(t, i){
        return '<tr><td class="mono">'+esc(t.n)+'</td><td class="small">'+(t.mes? ['','jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'][t.mes] : '–')+' · '+(t.dia>=0? DIA[t.dia] : '–')+(t.cls.hora? '<br>'+esc(t.cls.hora) : '')+'</td>'+
          '<td><select data-ci="'+i+'"><option value="">— não importar —</option>'+L.map(function(a){ return '<option value="'+esc(a.id)+'"'+(a.id===par[i]?' selected':'')+'>'+esc(fdate(a.data)+' '+DIA[new Date(a.data+'T12:00:00').getDay()]+' · '+(a.nome||'')+' · '+(a.posto||''))+'</option>' }).join('')+'</select></td>'+
          '<td class="small muted">'+esc([t.cls.sexo, t.cls.idade, t.cls.area, t.cls.tipo, t.cls.parte].filter(Boolean).join(' · '))+'</td></tr>' }).join('')+'</tbody></table></div>' : '';
      $('ciL').querySelectorAll('[data-ci]').forEach(function(el){ el.onchange=function(){ par[+el.dataset.ci]=el.value } });
      var n=par.filter(Boolean).length; $('ciOk').disabled=!n; $('ciSt').textContent=ATS.length? ATS.length+' acidentes no Excel; '+n+' ligados a acidentes do FLOW de '+$('ciAno').value+' ('+L.length+' registados).' : '' };
    $('ciAno').onchange=ligar; $('ciX').onclick=A.closeModal;
    $('ciF').onchange=async function(e){ var f=e.target.files[0]; if(!f) return; $('ciSt').textContent='A ler…';
      try{ await A.loadX(); var wb=XLSX.read(await f.arrayBuffer(),{type:'array'}), nm=wb.SheetNames.filter(function(n){ return /registo\s*at/i.test(n) })[0]||wb.SheetNames[0];
        ATS=clsLerFolha(XLSX.utils.sheet_to_json(wb.Sheets[nm],{header:1,defval:'',raw:false}))||[];
        if(!ATS.length){ $('ciSt').textContent='Não encontrei a folha «Registo AT» com as colunas AT 01, AT 02…'; return } ligar() }catch(err){ $('ciSt').textContent='Não foi possível ler o ficheiro.' } };
    $('ciOk').onclick=async function(){ var b=this, sub=$('ciSub').checked, vistos={}, n=0; b.disabled=true; b.textContent='A gravar…';
      for(var i=0; i<ATS.length; i++){ var id=par[i]; if(!id || vistos[id]) continue; vistos[id]=1; var a=A.get('seg_acidentes', id); if(!a) continue;
        var inv=Object.assign({}, a.inv||{}), c=inv.cls||{}, cls=Object.assign({}, c, ATS[i].cls); if(!sub) Object.keys(c).forEach(function(k){ if(c[k]) cls[k]=c[k] });
        inv.cls=Object.assign(cls, {importadoAT:ATS[i].n}); await A.put('seg_acidentes', id, Object.assign({}, A.clean(a), {inv:inv})); n++ }
      A.closeModal(); A.toast(n+' acidentes com a classificação do Excel.') };
  });
}
function indicadores(){
  var L=acidentes(), anos=Array.from(new Set(L.map(function(a){ return String(a.data||'').slice(0,4) }).filter(Boolean))).sort().reverse(), h=cfg().horas;
  if(!anos.length) return '<div class="panel empty">Ainda sem acidentes registados.</div>';
  var lin=anos.map(function(y){ var x=L.filter(function(a){ return String(a.data).slice(0,4)===y }), cb=x.filter(function(a){ return a.baixa==='Com baixa' }), dias=x.reduce(function(s,a){ return s+(+a.diasBaixa||0) },0), hr=+h[y]||0;
    return {id:y, ano:y, n:x.length, cb:cb.length, sb:x.length-cb.length, dias:dias, if_:hr? cb.length*1e6/hr : null, ig:hr? dias*1e3/hr : null, inv:x.filter(function(a){ return a.invEm }).length} });
  var ano=A.today().slice(0,4), meses=[0,1,2,3,4,5,6,7,8,9,10,11].map(function(m){ var k=ano+'-'+('0'+(m+1)).slice(-2), x=L.filter(function(a){ return String(a.data).slice(0,7)===k }); return {id:k, mes:k, cb:x.filter(function(a){ return a.baixa==='Com baixa' }).length, sb:x.filter(function(a){ return a.baixa!=='Com baixa' }).length, dias:x.reduce(function(s,a){ return s+(+a.diasBaixa||0) },0)} });
  var porPosto={}; L.filter(function(a){ return String(a.data).slice(0,4)===ano }).forEach(function(a){ var k=a.posto||'–'; porPosto[k]=(porPosto[k]||0)+1 });
  var LA=L.filter(function(a){ return String(a.data).slice(0,4)===ano }), invOk=L.filter(function(a){ return a.invEm }), invPrazo=invOk.filter(function(a){ return String(a.invEm).slice(0,10)<=prazoInv(a) }).length;
  var cm=conta(acoes().filter(function(a){ return /^Acidente/.test(a.origem||'') }));
  var por=function(t,f,rot){ var g={}; LA.forEach(function(a){ var k=f(a)||'(não indicado)'; g[k]=(g[k]||0)+1 }); return '<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>'+ano+' '+t+'</h2></div>'+
    A.table(Object.keys(g).sort(function(a,b){ return g[b]-g[a] }).map(function(k){ return {id:k, k:k, n:g[k]} }),[{l:rot,v:function(r){ return esc(r.k) }},{l:'Acidentes',n:1,v:function(r){ return r.n }},{l:'%',n:1,v:function(r){ return pct(r.n,LA.length) }}],{empty:'Sem acidentes este ano.'})+'</div>' };
  var DS=['domingo','segunda','terça','quarta','quinta','sexta','sábado'];
  var turno=function(a){ var m=/(\d{1,2})\s*[h:]/.exec(a.hora||''); if(!m) return ''; var x=+m[1]; return x>=6&&x<14? 'Manhã (6–14h)' : x>=14&&x<22? 'Tarde (14–22h)' : 'Noite (22–6h)' };
  var segue='<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>Seguimento</h2></div>'+
      kpiBox([[invOk.length+' de '+L.filter(function(a){ return !a.invNA }).length,'Acidentes investigados'+(L.some(function(a){ return a.invNA })? ' ('+L.filter(function(a){ return a.invNA }).length+' não aplicáveis)' : '')],[pct(invPrazo,invOk.length),'Investigações dentro dos 5 dias'],[pct(L.filter(function(a){ return a.notificadoEm }).length,L.length),'Notificados ao grupo'],
       [cm.n,'Medidas de acidentes'],[cm.r+' ('+pct(cm.r,cm.n)+')','Medidas realizadas','ok'],[cm.c+cm.p,'Medidas em curso / pendentes'],[cm.at,'Medidas atrasadas',cm.at?'bad':'']])+'</div>';
  var detalhe=por('por tipo de assistência', function(a){ return a.assistencia }, 'Assistência')+
    por('por parte do corpo', function(a){ return a.inv&&a.inv.corpo }, 'Parte do corpo')+
    por('por gravidade (investigação)', function(a){ return a.inv&&a.inv.danos }, 'Gravidade')+
    por('por turno', turno, 'Turno')+
    por('por dia da semana', function(a){ return a.data? DS[new Date(a.data+'T12:00:00').getDay()] : '' }, 'Dia')+
    por('por empresa', function(a){ return a.empresa || 'Graphicsleader' }, 'Empresa');
  return segue+classif(L)+'<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>Por ano</h2><span class="small muted">IF = acidentes com baixa × 1 000 000 ÷ horas trabalhadas · IG = dias perdidos × 1 000 ÷ horas trabalhadas'+(gestor()?' · horas em “Configurar”':'')+'</span></div>'+
      A.table(lin,[{l:'Ano',v:function(r){ return '<b>'+r.ano+'</b>' }},{l:'Acidentes',n:1,v:function(r){ return r.n }},{l:'Com baixa',n:1,v:function(r){ return r.cb }},{l:'Sem baixa',n:1,v:function(r){ return r.sb }},{l:'Dias perdidos',n:1,v:function(r){ return fmt(r.dias,0) }},
        {l:'IF',n:1,v:function(r){ return r.if_==null?'–':fmt(r.if_,1) }},{l:'IG',n:1,v:function(r){ return r.ig==null?'–':fmt(r.ig,2) }},{l:'Investigados',n:1,v:function(r){ return r.inv+' de '+r.n }}])+'</div>'+
    '<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>'+ano+' por mês</h2></div>'+A.table(meses,[{l:'Mês',v:function(r){ return '<span class="mono">'+r.mes+'</span>' }},{l:'Com baixa',n:1,v:function(r){ return r.cb||'–' }},{l:'Sem baixa',n:1,v:function(r){ return r.sb||'–' }},{l:'Dias perdidos',n:1,v:function(r){ return r.dias||'–' }}])+'</div>'+
    '<div class="panel"><div class="ph"><h2>'+ano+' por posto</h2></div>'+A.table(Object.keys(porPosto).sort(function(a,b){ return porPosto[b]-porPosto[a] }).map(function(k){ return {id:k, p:k, n:porPosto[k]} }),[{l:'Posto',v:function(r){ return esc(r.p) }},{l:'Acidentes',n:1,v:function(r){ return r.n }}],{empty:'Sem acidentes este ano.'})+'</div>'+detalhe;
}
function acidHtml(){
  var head=A.head({c:C,mod:MOD,title:'Acidentes de trabalho',p:'Reportar o acidente (parte interno do grupo, 4 horas), investigar em 5 dias com medidas sugeridas, seguir as medidas no PDCA e acompanhar os indicadores.',
    acts:veAcidentes()? (gestor()?'<button class="btn" id="segCfg">Configurar</button>':'')+(gestor()?'<button class="btn" id="atImp" title="Relatórios antigos em PDF, fotografia ou Word: passam para o formato do FLOW">Importar antigos</button>':'')+(supervisor()?'<button class="btn primary" id="atNew">+ Reportar acidente</button>':'') : ''});
  if(!veAcidentes()) return head+'<div class="panel empty">Os acidentes têm dados de saúde: só os supervisores e a equipa de Segurança os veem. Para reportar um acidente, fale com o seu supervisor.</div>';
  var t=A.tab('seg_a','reg'), L=acidentes(), ano=A.today().slice(0,4), x=L.filter(function(a){ return String(a.data).slice(0,4)===ano }), cb=x.filter(function(a){ return a.baixa==='Com baixa' });
  var ult=L.filter(function(a){ return a.baixa==='Com baixa' }).map(function(a){ return a.data }).sort().pop(), dias=ult? A.days(ult) : null;
  var porInv=L.filter(function(a){ return !a.invEm && !a.invNA }), atr=porInv.filter(function(a){ return estadoInv(a)==='Atrasada' });
  var acA=acoes().filter(function(a){ return /^Acidente/.test(a.origem||'') && a.estado!=='Realizado' });
  return head+A.kpis([{v:cb.length,l:'Com baixa em '+ano,cls:cb.length?'bad':''},{v:x.length-cb.length,l:'Sem baixa em '+ano},{v:fmt(x.reduce(function(s,a){ return s+(+a.diasBaixa||0) },0),0),l:'Dias perdidos em '+ano},
      {v:L.filter(function(a){ return situacaoBaixa(a)==='De baixa' }).length,l:'De baixa agora',cls:L.some(function(a){ return situacaoBaixa(a)==='De baixa' })?'bad':''},{v:dias==null?'–':dias,l:'Dias sem acidentes com baixa'},{v:porInv.length,l:'Investigações por fazer',cls:atr.length?'bad':porInv.length?'warn':''},{v:acA.length,l:'Medidas em aberto',cls:acA.some(atrasada)?'bad':''}])+
    A.tabs('seg_a',[['reg','Registos'],['ind','Indicadores'],['gra','Gráficos']],t)+
    (t==='gra'? graficos() : t==='ind'? indicadores() : A.table(L.slice().sort(A.by('data',-1)),[{l:'N.º',v:function(a){ return '<b class="mono">'+esc(a.numero)+'</b>' }},{l:'Data',v:function(a){ return '<span class="mono small">'+fdate(a.data)+' '+esc(a.hora||'')+'</span>' }},
      {l:'Acidentado',v:function(a){ return esc((a.empresa?a.empresa+' – ':'')+a.nome) }},{l:'Posto',v:function(a){ return esc(a.posto||'–') }},
      {l:'Baixa',v:function(a){ return a.baixa==='Com baixa'?'<span class="pill bad">Com baixa'+(a.diasBaixa?' · '+a.diasBaixa+' d':'')+'</span>':'<span class="pill mute">Sem baixa</span>' }},
      {l:'Situação atual',v:pillSituacao},
      {l:'Notificação',v:function(a){ return a.importado && !a.notificadoEm? '<span class="pill mute">Histórico</span>' : a.notificadoEm?'<span class="pill ok">Enviada</span>':'<span class="pill warn">Por enviar</span>' }},
      {l:'Investigação',v:function(a){ var e=estadoInv(a); return e==='Realizada'?'<span class="pill ok">Realizada</span>' : e==='Não aplicável'? '<span class="pill mute" title="'+esc(a.invNA.motivo)+'">Não aplicável</span>' : '<span class="pill '+(e==='Atrasada'||(e==='Rascunho'&&prazoInv(a)<A.today())?'bad':'warn')+'">'+e+' · '+fdate(prazoInv(a))+'</span>' }},
      {l:'Medidas',n:1,v:function(a){ var s=Seg.acoesDe(a.id); return s.length? s.filter(function(m){ return m.estado==='Realizado' }).length+' de '+s.length : '–' }}],{click:1,empty:'Ainda sem acidentes registados.'}));
}
/* ---------- importar acidentes antigos (João, 16/12/2026) ----------
   PDF, fotografia ou Word (.docx: só o texto) → o Claude (Apps Script versão 7, ação acidimp) passa cada acidente para o formato do FLOW,
   com a investigação pré-preenchida: espinha de peixe, causas e medidas (as do documento ou sugeridas) e avaliações. Pré-visualização antes de gravar.
   Os importados não ficam com a notificação «por enviar» (Histórico) e a investigação fica «Por rever»: guardá-la põe as medidas no PDCA.
   O mesmo ficheiro não entra duas vezes (importado.hash); a mesma data e pessoa é assinalada como possível duplicado. */
var MAMMOTH='https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js';
function loadJs(u){ return new Promise(function(res,rej){ var sc=document.createElement('script'); sc.src=u; sc.onload=res; sc.onerror=function(){ rej(new Error('não foi possível carregar '+u)) }; document.head.appendChild(sc) }) }
function b64De(buf){ var b=new Uint8Array(buf), t='', k=0x8000; for(var i=0;i<b.length;i+=k) t+=String.fromCharCode.apply(null, b.subarray(i,i+k)); return btoa(t) }
async function hashBuf(buf){ var h=await crypto.subtle.digest('SHA-256', buf); return Array.from(new Uint8Array(h)).map(function(x){ return ('0'+x.toString(16)).slice(-2) }).join('') }
/* espinha devolvida pelo Claude ({efeito, maoobra:[…], …, raizCategoria, raiz}) → formato do FLOW ({efeito, c:{…}, raiz:'<cat>_<n>'}) */
function espDe(e){ if(!e) return null; var c={}; Seg.M6.forEach(function(k){ var l=(e[k]||[]).map(function(x){ return String(x).trim() }).filter(Boolean); if(l.length) c[k]=l });
  var raiz=''; if(e.raizCategoria && c[e.raizCategoria]){ var j=c[e.raizCategoria].indexOf(e.raiz); raiz=e.raizCategoria+'_'+(j>=0? j : 0) }
  var o={efeito:String(e.efeito||''), c:c, raiz:raiz}; return Seg.espVazia(o)? null : o }
function dataOk(d){ return /^\d{4}-\d{2}-\d{2}$/.test(d||'')? d : '' }
function acidDe(x, fich, hash){ var data=dataOk(x.data);
  return {data:data, hora:x.hora||'', nome:x.nome||'', empresa:x.empresa||'', posto:x.posto||'', mando:x.chefia||'', assistencia:ASSIST.indexOf(x.assistencia)>=0? x.assistencia : '',
    baixa:x.baixa||'Sem baixa', diasBaixa:+x.diasBaixa||0, regresso:dataOk(x.regresso), fotos:'', testemunhas:x.testemunhas||'', descricao:x.descricao||'',
    prazoInv:data? somaDias(data,5) : '', enviarA:cfg().enviarA,
    importado:{ficheiro:fich, hash:hash, em:A.nowIso(), por:eu(), duvidas:x.duvidas||[], investigacaoFeita:!!x.investigacaoFeita, causasDoc:!!x.causasDoDocumento, espinhaDoc:!!x.espinhaDoDocumento},
    inv:{corpo:x.corpo||'', lesao:x.lesao||'', peca:x.peca||'', danos:x.danos||'', potencial:x.potencial||'', repeticao:x.repeticao||'', factos:x.descricao||'',
      causas:(x.causas||[]).map(function(c){ return '- '+c }).join('\n'), espinha:espDe(x.espinha),
      medidas:(x.medidas||[]).map(function(m){ return {descricao:m.descricao+(m.tipo? ' ('+m.tipo+')' : '')+(m.doDocumento? '' : ' · sugerida'), responsavel:'', prazo:'', verificacao:''} }), realizado:''}} }
function importarAcid(){
  if(!(A.mail && A.mail.ok && A.mail.ok())){ A.toast('Configure primeiro o Apps Script (Configuração › Email): é ele que lê os relatórios.'); return }
  var P=[];
  A.showModal('<h2>Importar acidentes antigos</h2><p class="muted" style="margin:-6px 0 0">Escolha os relatórios (PDF, fotografias ou Word .docx). O Claude passa cada acidente para o formato do FLOW, com a investigação já pré-preenchida: espinha de peixe, causas e medidas (as do documento ou sugeridas). Revê aqui antes de gravar.</p>'+
    '<p class="small muted">Os relatórios têm dados de saúde: seguem para o Claude pelo Apps Script só para esta leitura. Um .doc antigo: guarde-o primeiro como PDF.</p>'+
    '<label class="btn">Escolher ficheiros<input type="file" id="aiF" multiple hidden accept=".pdf,.jpg,.jpeg,.png,.docx,.txt,application/pdf,image/*"></label>'+
    '<div id="aiSt" class="small muted" style="margin:8px 0"></div><div id="aiL"></div>'+
    '<div class="foot"><button class="btn" id="aiX">Fechar</button><button class="btn primary" id="aiOk" disabled>Importar selecionados</button></div>', function(){
    var st=function(t){ $('aiSt').innerHTML=t };
    var lista=function(){ $('aiL').innerHTML=P.length? '<div class="tw"><table class="t"><thead><tr><th></th><th>Ficheiro</th><th>Data</th><th>Acidentado</th><th>Posto</th><th>Baixa</th><th>Descrição</th><th>Investigação</th></tr></thead><tbody>'+
      P.map(function(p, i){ var r=p.rec; return '<tr><td><input type="checkbox" data-ai="'+i+'"'+(p.sel?' checked':'')+(r? '' : ' disabled')+'></td><td class="small">'+esc(p.fich)+
        (p.dup? '<div style="color:var(--warn)">'+esc(p.dup)+'</div>' : '')+(p.erro? '<div style="color:var(--bad)">'+esc(p.erro)+'</div>' : '')+'</td>'+
        (r? '<td class="mono small">'+(r.data? fdate(r.data) : '<span style="color:var(--bad)">sem data</span>')+'</td><td>'+esc(r.nome||'–')+'</td><td>'+esc(r.posto||'–')+'</td><td class="small">'+esc(r.baixa)+(r.diasBaixa? ' · '+r.diasBaixa+' d' : '')+'</td>'+
          '<td class="small">'+esc(String(r.descricao||'').slice(0,140))+'</td><td class="small">'+(r.importado.investigacaoFeita? 'No documento' : 'Sugerida')+
          (r.importado.duvidas.length? '<div class="muted">⚠ '+esc(r.importado.duvidas.slice(0,2).join(' · '))+'</div>' : '')+'</td>' : '<td colspan="6"></td>')+'</tr>' }).join('')+'</tbody></table></div>' : '';
      $('aiL').querySelectorAll('[data-ai]').forEach(function(c){ c.onchange=function(){ P[+c.dataset.ai].sel=c.checked; $('aiOk').disabled=!P.some(function(p){ return p.sel && p.rec }) } });
      $('aiOk').disabled=!P.some(function(p){ return p.sel && p.rec }) };
    $('aiX').onclick=A.closeModal;
    $('aiF').onchange=async function(){ var fl=[].slice.call(this.files||[]); this.value='';
      for(var i=0;i<fl.length;i++){ var f=fl[i]; st('A ler '+(i+1)+' de '+fl.length+': '+esc(f.name)+'…');
        try{ var buf=await f.arrayBuffer(), h=await hashBuf(buf), ja=acidentes().filter(function(a){ return a.importado && a.importado.hash===h })[0];
          if(ja){ P.push({fich:f.name, erro:'Já importado ('+ja.numero+').'}); lista(); continue }
          var nm=f.name.toLowerCase(), pedido={acao:'acidimp', ficheiro:f.name};
          if(/\.pdf$/.test(nm) || f.type==='application/pdf') pedido.pdf=b64De(buf);
          else if(/^image\//.test(f.type)) pedido.imagem={mime:f.type, b64:b64De(buf)};
          else if(/\.docx$/.test(nm)){ if(!window.mammoth) await loadJs(MAMMOTH); pedido.texto=(await window.mammoth.extractRawText({arrayBuffer:buf})).value }
          else if(/\.txt$/.test(nm)) pedido.texto=new TextDecoder().decode(buf);
          else { P.push({fich:f.name, erro:'Formato não suportado: guarde-o como PDF.'}); lista(); continue }
          var L=await A.mail.pedir(pedido, 'acidentes');
          if(!L || !L.length){ P.push({fich:f.name, erro:'Não encontrei nenhum acidente neste documento.'}); lista(); continue }
          L.forEach(function(x, k){ var r=acidDe(x, f.name, h), igual=r.data && acidentes().filter(function(a){ return a.data===r.data && A.norm(a.nome||'')===A.norm(r.nome||'') })[0];
            P.push({fich:f.name+(L.length>1? ' ('+(k+1)+')' : ''), rec:r, sel:!igual && !!r.data, dup:igual? 'Já existe '+igual.numero+' com a mesma data e pessoa.' : ''}) }) }
        catch(e){ P.push({fich:f.name, erro:String(e&&e.message||e)}) }
        lista() }
      st(P.filter(function(p){ return p.rec }).length+' acidente(s) lido(s). Reveja e importe os selecionados.') };
    $('aiOk').onclick=async function(){ var b=this; b.disabled=true; var usados={}, n=0;
      try{ for(var i=0;i<P.length;i++){ var p=P[i]; if(!p.sel || !p.rec) continue; var ano=String(p.rec.data||A.today()).slice(0,4);
          if(usados[ano]==null){ var re=new RegExp('^AT-'+ano+'-(\\d+)$'), mx=0; acidentes().forEach(function(a){ var m=re.exec(a.numero||''); if(m) mx=Math.max(mx,+m[1]) }); usados[ano]=mx }
          usados[ano]++; await A.add('seg_acidentes', Object.assign({numero:'AT-'+ano+'-'+('00'+usados[ano]).slice(-3)}, p.rec)); p.sel=false; n++ }
        A.closeModal(); A.toast(n+' acidente(s) importado(s). Abra cada um em «Investigação» para rever e guardar (as medidas passam ao PDCA).') }
      catch(e){ A.toast(err(e)); b.disabled=false } } }) }
function acidBind(r){ bindF(r); if(window.Charts) Charts.bind(r); A.bindRows(r, acidDetalhe); if($('atNew')) $('atNew').onclick=function(){ acidForm(null) }; if($('atImp')) $('atImp').onclick=importarAcid; if($('segCfg')) $('segCfg').onclick=cfgForm; if($('clsImp')) $('clsImp').onclick=clsImportar }
A.register('acidentes',{html:acidHtml, bind:acidBind});
A.registerPrefix('acidente-',{html:acidHtml, bind:function(r){ acidBind(r); var id=A.routeArg(); if(S._aAberto!==id && A.get('seg_acidentes',id)){ S._aAberto=id; setTimeout(function(){ acidDetalhe(id) },50) } }});

/* ======================= configuração ======================= */
function cfgForm(){
  var c=cfg(), env=c.enviarA, anos=[0,1,2].map(function(k){ return String(new Date().getFullYear()-k) });
  A.showModal('<h2>Configurar Segurança</h2><div class="form">'+
    '<label class="fld full">Cópia (cc) dos comunicados de risco<input id="scCc" value="'+esc(c.cc)+'"><small>Ex.: João Campos e Janete. Endereços separados por vírgula.</small></label>'+
    '<div class="sep">Notificação de acidentes · “Enviar a” (modelo do grupo)</div>'+env.map(function(e,k){ return '<label class="fld">'+esc(e[0])+'<input id="scE'+k+'" type="email" value="'+esc(e[1]||'')+'" placeholder="nome@hinojosa.es"></label>' }).join('')+
    '<label class="fld full">Cópia (cc) da notificação<input id="scCa" value="'+esc(c.ccAcid)+'"></label>'+
    '<div class="sep">Horas trabalhadas por ano (índices de frequência e gravidade)</div>'+anos.map(function(y){ return '<label class="fld">'+y+'<input id="scH'+y+'" inputmode="numeric" value="'+esc(c.horas[y]||'')+'"></label>' }).join('')+
    '</div><div class="foot"><button class="btn" id="scX">Cancelar</button><button class="btn primary" id="scOk">Guardar</button></div>',
  function(){ $('scX').onclick=A.closeModal; $('scOk').onclick=async function(){ this.disabled=true; var h=Object.assign({},c.horas); anos.forEach(function(y){ var v=A.num($('scH'+y).value); if(v) h[y]=v; else delete h[y] });
    try{ await A.put('config','seguranca',Object.assign({},A.clean(A.cfg('seguranca')||{}),{cc:$('scCc').value.trim(), ccAcid:$('scCa').value.trim(), enviarA:env.map(function(e,k){ return [e[0], $('scE'+k).value.trim()] }), horas:h})); A.closeModal(); A.toast('Guardado.') }
    catch(e){ A.toast(err(e)); this.disabled=false } } });
}

/* ======================= sino ======================= */
var alx0=A.alertasExtra;
A.alertasExtra=function(add){ if(alx0) alx0(add); if(!S.uid) return;
  var mine=acoes().filter(function(a){ return a.estado!=='Realizado' && minha(a) }), at=mine.filter(atrasada), ok=mine.filter(function(a){ return !atrasada(a) });
  if(at.length>5) add('bad','Segurança',at.length+' ações de segurança a seu cargo com o prazo ultrapassado','#pdca','seg|at|'+at.length);
  else at.forEach(function(a){ add('bad','Segurança','Ação de segurança atrasada (prazo '+fdate(a.dataFim)+'): '+String(a.acao).slice(0,80),'#pdca','seg|'+a.id+'|'+a.dataFim) });
  var brevemente=ok.filter(function(a){ return a.dataFim && A.days(A.today(), a.dataFim)<=14 });
  if(ok.length) add('warn','Segurança',ok.length+' ações de segurança em curso a seu cargo'+(brevemente.length?' ('+brevemente.length+' com prazo nos próximos 14 dias)':''),'#pdca','seg|curso|'+ok.length+'|'+brevemente.length);
  riscos().filter(function(r){ return estadoR(r)==='Atribuído' && souResp(r) }).forEach(function(r){ add('bad','Segurança','Comunicado de risco '+r.numero+' atribuído a si: aceite e proponha a ação, ou conteste','#risco-'+r.id,'seg|r|'+r.id+'|'+(r.resp&&r.resp.uid)) });
  if(supervisor()){ var pv=riscos().filter(function(r){ return estadoR(r)==='Por validar' }); if(pv.length) add('warn','Segurança',pv.length+' comunicado'+(pv.length>1?'s':'')+' de risco por validar','#riscos','seg|pv|'+pv.length) }
  if(veAcidentes()) acidentes().forEach(function(a){ var e=estadoInv(a);
    if(!a.notificadoEm && A.days(a.data)<=2) add('bad','Segurança','Acidente '+a.numero+' ('+a.nome+'): notificação ao grupo por enviar','#acidente-'+a.id,'seg|n|'+a.id);
    if(e!=='Realizada' && e!=='Não aplicável') add(e==='Atrasada'?'bad':'warn','Segurança','Investigação do acidente '+a.numero+' ('+a.nome+') '+(e==='Atrasada'?'atrasada':'até '+fdate(prazoInv(a))),'#acidente-'+a.id,'seg|i|'+a.id+'|'+e) });
};
})();
