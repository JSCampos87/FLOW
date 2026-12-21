/* Logística › Receção de equipamentos (rota #equipamentos, pedido do João 21/12/2026).
   Empilhadores e stackers do contrato de renting: cada equipamento novo é verificado à chegada e fica a evidência
   (lista de verificação, fotografias do equipamento e da chapa do n.º de série, horas de utilização, assinaturas a dedo, PDF).
   - log_eq       equipamentos (lista carregada no arranque): {tipo, marca, modelo, serie, interno, contrato, fornecedor, estado, horas, mini, rececoes:[{id, data, resultado, nok, por}]}
   - log_eqrec    ficha de cada receção, lida só ao abrir (tem as assinaturas): {eq, data, por, tecnico, horas, itens:{k:{r:'ok'|'nok'|'na', obs}}, resultado, obs, assRecebe, assTecnico, fotos:[ids]}
   - log_eqfotos  fotografias (até 1600 px), lidas só ao abrir: {ref, tipo:'equipamento'|'serie', foto}
   O n.º de série é lido da fotografia da chapa pelo Claude (Apps Script, A.mail.ler) e escrito na ficha para confirmar. */
(function(){
var A=App, S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, fdate=A.fdate, C='var(--c-log)', MOD='Logística';
var TIPOS=['Empilhador','Stacker','Porta-paletes elétrico','Outro'];
var ITENS=[
  ['tubos','Tubos hidráulicos','sem fugas, sem estarem babados de óleo'],
  ['geral','Estado geral do equipamento','chassis, garfos, carroçaria, pintura'],
  ['pneus','Pneus e rodas','desgaste, cortes, rodas e porcas'],
  ['mastro','Mastro','sem folgas, fissuras nem deformações'],
  ['correntes','Correntes de elevação','lubrificadas, sem elos partidos nem desgaste'],
  ['banco','Banco','fixo, em bom estado, regulação a funcionar'],
  ['espelhos','Espelhos','existem, sem partir e bem regulados'],
  ['capacidade','Placa de capacidade de carga','existe, legível e adequada ao uso'],
  ['conectores','Conectores elétricos das baterias','sem pontos de chamuscagem'],
  ['baterias','Estado de conservação das baterias','caixa, cabos, nível, sem sulfatação'],
  ['cinto','Cinto de segurança','existe, enrola e trava'],
  ['luzes','Luzes','faróis, luzes de trabalho e de marcha-atrás'],
  ['pirilampo','Pirilampos','luz rotativa / luz azul de aviso'],
  ['fechos','Fechos de abertura','capô, tampa da bateria e portas fecham e trancam'],
  ['travoes','Teste dos travões','serviço e estacionamento'],
  ['manetes','Teste das manetes','elevação, inclinação, deslocamento lateral'],
  ['buzina','Teste da buzina','']];
var RES=['Aceite','Aceite com reservas','Recusado'];
function eu(){ return S.names[S.uid]||'' }
function pode(){ return !!S.db && (A.can('logistica') || (A.NIVEL_R[S.nivel]||0)>=2) }
function lista(){ return A.list('log_eq').slice().sort(function(a,b){ return String(b.ultima||'').localeCompare(String(a.ultima||'')) || String(a.serie||'').localeCompare(String(b.serie||'')) }) }
function nome(e){ return [e.tipo, e.marca, e.modelo].filter(Boolean).join(' ')+(e.interno? ' · '+e.interno : '') }
function pillRes(r){ var c={'Aceite':'ok','Aceite com reservas':'warn','Recusado':'bad'}[r]||'mute'; return r? '<span class="pill '+c+'">'+esc(r)+'</span>' : '–' }
function err(e){ return e&&e.user? e.message : 'Não foi possível guardar.' }
function lerDoc(c, id){ return S.db.doc(c+'/'+id).get().catch(function(){ return null }) }
function verImg(src, leg){ var d=document.createElement('div'); d.className='sg-ver'; d.innerHTML='<img alt="'+esc(leg||'')+'" src="'+src+'"><span class="small">'+esc(leg||'')+' · tocar para fechar</span>'; d.onclick=function(){ d.remove() }; document.body.appendChild(d) }
async function verFoto(id, leg){ var d=await lerDoc('log_eqfotos', id); if(d && d.foto) verImg(d.foto, leg); else A.toast('Fotografia não encontrada.') }

/* ---------- ficha de receção ---------- */
function slot(id, rot, ajuda){ return '<div class="eq-slot"><b class="small">'+esc(rot)+'</b><div class="eq-ph" id="'+id+'P"><span class="small muted">'+esc(ajuda)+'</span></div>'+
  '<label class="btn sm"><input type="file" id="'+id+'" accept="image/*" capture="environment" hidden>Tirar / escolher fotografia</label></div>' }
function rececaoForm(eqId){
  if(!pode()){ A.toast('Só a Logística e os supervisores registam receções.'); return }
  var eq=eqId? A.get('log_eq', eqId) : null, x={data:A.today(), por:eu(), itens:{}}, F={}, Q={};
  var linha=function(it){ return '<div class="eq-it" data-it="'+it[0]+'"><div><b>'+esc(it[1])+'</b>'+(it[2]?'<small class="muted">'+esc(it[2])+'</small>':'')+'</div>'+
    '<div class="eq-seg" role="group" aria-label="'+esc(it[1])+'">'+[['ok','OK'],['nok','Não OK'],['na','N.A.']].map(function(o){ return '<button type="button" data-r="'+o[0]+'">'+o[1]+'</button>' }).join('')+'</div>'+
    '<input data-obs placeholder="Observação (obrigatória se Não OK)"></div>' };
  A.showModal('<h2>Receção de equipamento</h2><p class="muted" style="margin:-6px 0 6px">Verificação à chegada de um equipamento do contrato de renting. Fica a evidência com fotografias e assinaturas.</p>'+
    '<div class="form">'+
      '<label class="fld">Tipo<select id="eqT">'+TIPOS.map(function(t){ return '<option'+(eq&&eq.tipo===t?' selected':'')+'>'+t+'</option>' }).join('')+'</select></label>'+
      '<label class="fld">Data da receção<input type="date" id="eqD" value="'+x.data+'"></label>'+
      '<label class="fld">Marca<input id="eqMa" value="'+esc(eq&&eq.marca||'')+'" placeholder="Ex.: Linde, Toyota, Jungheinrich"></label>'+
      '<label class="fld">Modelo<input id="eqMo" value="'+esc(eq&&eq.modelo||'')+'"></label>'+
      '<label class="fld">N.º de série<input id="eqS" class="mono" value="'+esc(eq&&eq.serie||'')+'" placeholder="Lido da fotografia da chapa"><small id="eqSL" class="muted"></small></label>'+
      '<label class="fld">N.º interno / frota<input id="eqI" value="'+esc(eq&&eq.interno||'')+'" placeholder="Ex.: EMP-07"></label>'+
      '<label class="fld">Contrato de renting<input id="eqC" value="'+esc(eq&&eq.contrato||'')+'"></label>'+
      '<label class="fld">Fornecedor<input id="eqF" value="'+esc(eq&&eq.fornecedor||'')+'"></label>'+
      '<div class="fld full eq-slots">'+slot('eqFE','Fotografia do equipamento','O equipamento inteiro')+slot('eqFS','Fotografia do n.º de série','A chapa de identificação: o n.º passa para a ficha')+'</div>'+
    '</div>'+
    '<h3 style="margin:12px 0 4px">Verificações</h3><div class="eq-its">'+ITENS.map(linha).join('')+'</div>'+
    '<div class="form" style="margin-top:8px"><label class="fld">Horas de utilização (contador)<input type="number" id="eqH" min="0" step="0.1" placeholder="Se a máquina já foi usada"></label>'+
      '<label class="fld">Resultado<select id="eqR">'+RES.map(function(r){ return '<option>'+r+'</option>' }).join('')+'</select><small class="muted">Passa a «com reservas» se algum ponto não estiver OK</small></label>'+
      '<label class="fld">Técnico do fornecedor<input id="eqTe" placeholder="Nome de quem entregou"></label>'+
      '<label class="fld">Recebido por<input id="eqP" value="'+esc(x.por)+'"></label>'+
      '<label class="fld full">Observações<textarea id="eqO" rows="2"></textarea></label></div>'+
    '<div class="eq-ass">'+Seg.quadroAss('eqA1','Assinatura de quem recebe')+Seg.quadroAss('eqA2','Assinatura do técnico do fornecedor (opcional)')+'</div>'+
    '<div class="foot"><button class="btn" id="eqX">Cancelar</button><button class="btn primary" id="eqOk">Guardar receção</button></div>',
  function(box){
    $('eqX').onclick=A.closeModal;
    ['eqA1','eqA2'].forEach(function(k){ var el=$(k), q=Seg.assinatura(el); Q[k]=q; el.querySelector('[data-limpar]').onclick=function(){ q.limpar() } });
    box.querySelectorAll('.eq-it').forEach(function(d){ d.querySelectorAll('[data-r]').forEach(function(b){ b.onclick=function(){
      d.querySelectorAll('[data-r]').forEach(function(o){ o.classList.toggle('on', o===b) }); d.dataset.v=b.dataset.r; d.classList.toggle('nok', b.dataset.r==='nok');
      if(box.querySelector('.eq-it.nok') && $('eqR').value==='Aceite') $('eqR').value='Aceite com reservas' } }) });
    var foto=function(id, tipo){ $(id).onchange=async function(){ var f=this.files&&this.files[0]; this.value=''; if(!f) return;
      try{ var g=await Seg.reduzImg(f,1600,0.72); if(g.length>900000) g=await Seg.reduzImg(f,1200,0.55); F[tipo]={foto:g, mini:await Seg.reduzImg(f,240,0.6)};
        $(id+'P').innerHTML='<img src="'+F[tipo].mini+'" alt="'+esc(tipo)+'">'; $(id+'P').querySelector('img').onclick=function(){ verImg(F[tipo].foto, tipo) } }catch(e){ A.toast(e.message||String(e)); return }
      if(tipo==='serie') lerSerie(F.serie.foto) } };
    foto('eqFE','equipamento'); foto('eqFS','serie');
    /* n.º de série lido da chapa pelo Claude: escreve na ficha e pede para confirmar */
    var lerSerie=async function(dataUrl){ if(!(A.mail&&A.mail.ok&&A.mail.ok()&&A.mail.ler)){ $('eqSL').textContent='Escreva o n.º a partir da fotografia (leitura automática por configurar).'; return }
      $('eqSL').textContent='A ler o n.º de série da fotografia…';
      try{ var r=await A.mail.ler('Chapa de identificação de um empilhador ou stacker (placa do fabricante)', [{k:'serie',l:'Número de série (Serial No. / Fabr.-Nr. / N.º de série)'},{k:'marca',l:'Marca / fabricante'},{k:'modelo',l:'Modelo / tipo'},{k:'ano',l:'Ano de fabrico'}], {mime:'image/jpeg', b64:dataUrl.split(',')[1]});
        var v=function(k){ return r&&r[k]&&r[k].valor? String(r[k].valor).trim() : '' };
        if(v('serie')){ $('eqS').value=v('serie'); $('eqSL').textContent='Lido da fotografia'+(r.serie.duvida?' com dúvidas':'')+': confirme com a chapa.' } else $('eqSL').textContent='Não consegui ler o n.º: escreva-o a partir da fotografia.';
        if(v('marca') && !$('eqMa').value) $('eqMa').value=v('marca'); if(v('modelo') && !$('eqMo').value) $('eqMo').value=v('modelo') }
      catch(e){ $('eqSL').textContent='Leitura automática indisponível: escreva o n.º a partir da fotografia.' } };
    $('eqOk').onclick=async function(){ var b=this, itens={}, falta=[], semObs=[];
      box.querySelectorAll('.eq-it').forEach(function(d){ var k=d.dataset.it, r=d.dataset.v||'', o=d.querySelector('[data-obs]').value.trim(); if(!r) falta.push(k); if(r==='nok' && !o) semObs.push(k); itens[k]={r:r, obs:o} });
      var serie=$('eqS').value.trim();
      if(!serie){ A.toast('Falta o n.º de série.'); return }
      if(falta.length){ A.toast('Faltam '+falta.length+' verificações (OK, Não OK ou N.A.).'); return }
      if(semObs.length){ A.toast('Escreva a observação dos pontos que não estão OK.'); return }
      if(Q.eqA1.vazio()){ A.toast('Falta a assinatura de quem recebe.'); return }
      b.disabled=true; b.textContent='A guardar…';
      try{
        var id=eq? eq.id : A.idKey('eq_'+serie.toUpperCase().replace(/\s+/g,'')), ant=A.get('log_eq', id), rid=A.idKey('rc_'+id+'_'+Date.now().toString(36)), nok=Object.keys(itens).filter(function(k){ return itens[k].r==='nok' }).length, fids=[];
        for(var t in F){ var fid=A.idKey(rid+'_'+t); await A.put('log_eqfotos', fid, {ref:rid, eq:id, tipo:t, foto:F[t].foto}); fids.push({id:fid, tipo:t}) }
        var rec={eq:id, data:$('eqD').value, por:$('eqP').value.trim()||eu(), tecnico:$('eqTe').value.trim(), horas:$('eqH').value===''? null : +$('eqH').value, itens:itens, resultado:$('eqR').value, obs:$('eqO').value.trim(),
          assRecebe:Q.eqA1.png(), assTecnico:Q.eqA2.vazio()? '' : Q.eqA2.png(), fotos:fids, em:A.nowIso(),
          tipo:$('eqT').value, marca:$('eqMa').value.trim(), modelo:$('eqMo').value.trim(), serie:serie, interno:$('eqI').value.trim(), contrato:$('eqC').value.trim(), fornecedor:$('eqF').value.trim()};
        await A.put('log_eqrec', rid, rec);
        var e=Object.assign({}, ant? A.clean(ant) : {estado:'Em uso'}, {tipo:rec.tipo, marca:rec.marca, modelo:rec.modelo, serie:serie, interno:rec.interno, contrato:rec.contrato, fornecedor:rec.fornecedor, ultima:rec.data,
          rececoes:((ant&&ant.rececoes)||[]).concat([{id:rid, data:rec.data, resultado:rec.resultado, nok:nok, por:rec.por}])});
        if(rec.horas!=null) e.horas=rec.horas; if(F.equipamento) e.mini=F.equipamento.mini; if(F.equipamento) e.fotoEq=A.idKey(rid+'_equipamento'); if(F.serie) e.fotoSerie=A.idKey(rid+'_serie');
        await A.put('log_eq', id, e);
        A.closeModal(); A.toast('Receção guardada: '+rec.resultado+(nok? ' · '+nok+' ponto'+(nok>1?'s':'')+' por corrigir' : '')+'.'); setTimeout(function(){ detalhe(id) },300) }
      catch(x2){ A.toast(err(x2)); b.disabled=false; b.textContent='Guardar receção' } };
  });
}

/* ---------- PDF da ficha ---------- */
async function pdfRececao(rid){
  var r=await lerDoc('log_eqrec', rid); if(!r){ A.toast('Ficha não encontrada.'); return }
  var fotos=[]; for(var i=0;i<(r.fotos||[]).length;i++){ var f=await lerDoc('log_eqfotos', r.fotos[i].id); if(f&&f.foto) fotos.push({t:r.fotos[i].tipo, src:f.foto}) }
  var R={ok:'OK',nok:'Não OK',na:'N.A.'}, ass=function(p){ return p? '<img src="'+p+'" style="height:16mm;max-width:100%">' : '' };
  var pg='<div class="pg">'+Seg.cab('Logística · contrato de renting', 'Ficha de receção de equipamento', r.serie||'')+
    '<table class="f"><tr><td class="l">Equipamento</td><td>'+esc([r.tipo,r.marca,r.modelo].filter(Boolean).join(' '))+'</td><td class="l">N.º de série</td><td class="mono">'+esc(r.serie)+'</td></tr>'+
    '<tr><td class="l">N.º interno</td><td>'+esc(r.interno||'')+'</td><td class="l">Data</td><td>'+fdate(r.data)+'</td></tr>'+
    '<tr><td class="l">Contrato</td><td>'+esc(r.contrato||'')+'</td><td class="l">Fornecedor</td><td>'+esc(r.fornecedor||'')+'</td></tr>'+
    '<tr><td class="l">Horas de utilização</td><td>'+(r.horas!=null? fmt(r.horas,1)+' h' : '–')+'</td><td class="l">Resultado</td><td><b>'+esc(r.resultado)+'</b></td></tr></table>'+
    '<div class="sec">Verificações</div><table class="f"><tr><th style="width:44%">Ponto</th><th style="width:14%">Estado</th><th>Observação</th></tr>'+
      ITENS.map(function(it){ var v=(r.itens||{})[it[0]]||{}; return '<tr><td>'+esc(it[1])+(it[2]?'<br><span class="note">'+esc(it[2])+'</span>':'')+'</td><td><b>'+esc(R[v.r]||'')+'</b></td><td>'+esc(v.obs||'')+'</td></tr>' }).join('')+'</table>'+
    (r.obs? '<div class="sec">Observações</div><div class="box">'+esc(r.obs)+'</div>' : '')+
    (fotos.length? '<div class="sec">Fotografias</div><table class="f"><tr>'+fotos.map(function(f){ return '<td style="text-align:center"><img src="'+f.src+'" style="max-width:100%;max-height:62mm"><br><span class="note">'+(f.t==='serie'?'Chapa do n.º de série':'Equipamento')+'</span></td>' }).join('')+'</tr></table>' : '')+
    '<table class="f sig"><tr><th>Recebido por</th><th>Técnico do fornecedor</th></tr><tr><td>'+esc(r.por||'')+'<br>'+ass(r.assRecebe)+'</td><td>'+esc(r.tecnico||'')+'<br>'+ass(r.assTecnico)+'</td></tr></table>'+
    Seg.rodape('Ficha de receção de equipamento')+'</div>';
  try{ var p=await Seg.pdf([pg], 'Receção '+r.serie); await Seg.guardar(Seg.nomeFicheiro('Rececao '+(r.tipo||'')+' '+r.serie+' '+fdate(r.data).replace(/\//g,'-')), p.bytes) }catch(e){ A.toast('PDF: '+(e.message||e)) }
}

/* ---------- detalhe do equipamento ---------- */
function detalhe(id){
  var e=A.get('log_eq', id); if(!e){ A.toast('Equipamento não encontrado.'); return }
  A.showModal('<h2>'+esc(nome(e))+' <span class="pill '+(e.estado==='Devolvido'?'mute':'ok')+'">'+esc(e.estado||'Em uso')+'</span></h2>'+
    '<div class="eq-det">'+(e.mini? '<img src="'+e.mini+'" alt="Equipamento" id="edF">' : '')+'<dl class="detail">'+
      '<div><dt>N.º de série</dt><dd class="mono">'+esc(e.serie||'')+(e.fotoSerie?' <button class="btn sm ghost" id="edS">ver chapa</button>':'')+'</dd></div><div><dt>N.º interno</dt><dd>'+esc(e.interno||'–')+'</dd></div>'+
      '<div><dt>Contrato</dt><dd>'+esc(e.contrato||'–')+'</dd></div><div><dt>Fornecedor</dt><dd>'+esc(e.fornecedor||'–')+'</dd></div><div><dt>Horas (última leitura)</dt><dd>'+(e.horas!=null? fmt(e.horas,1)+' h' : '–')+'</dd></div></dl></div>'+
    '<h3 style="margin:10px 0 4px">Receções</h3>'+((e.rececoes||[]).slice().reverse().map(function(r){ return '<div class="small" style="display:flex;gap:8px;align-items:center;border-top:1px solid var(--line);padding:6px 0"><span class="mono">'+fdate(r.data)+'</span><span style="flex:1">'+esc(r.por||'')+(r.nok?' · <b style="color:var(--bad)">'+r.nok+' ponto'+(r.nok>1?'s':'')+' não OK</b>':'')+'</span>'+pillRes(r.resultado)+'<button class="btn sm" data-pdf="'+esc(r.id)+'">PDF</button></div>' }).join('')||'<p class="small muted">Sem receções.</p>')+
    '<div class="foot"><button class="btn" id="edX">Fechar</button>'+(pode()?'<button class="btn" id="edDv">'+(e.estado==='Devolvido'?'Voltou a uso':'Marcar como devolvido')+'</button><button class="btn primary" id="edN">Nova receção</button>':'')+'</div>',
  function(box){ $('edX').onclick=A.closeModal;
    if($('edF') && e.fotoEq) $('edF').onclick=function(){ verFoto(e.fotoEq, nome(e)) };
    if($('edS')) $('edS').onclick=function(){ verFoto(e.fotoSerie, 'Chapa do n.º de série') };
    box.querySelectorAll('[data-pdf]').forEach(function(b){ b.onclick=async function(){ b.disabled=true; b.textContent='…'; await pdfRececao(b.dataset.pdf); b.disabled=false; b.textContent='PDF' } });
    if($('edN')) $('edN').onclick=function(){ A.closeModal(); setTimeout(function(){ rececaoForm(e.id) },50) };
    if($('edDv')) $('edDv').onclick=async function(){ try{ await A.put('log_eq', e.id, Object.assign({}, A.clean(e), {estado:e.estado==='Devolvido'?'Em uso':'Devolvido', devolvidoEm:e.estado==='Devolvido'? '' : A.today()})); A.closeModal() }catch(x){ A.toast(err(x)) } } });
}

A.register('equipamentos',{
  html:function(){
    var L=lista(), uso=L.filter(function(e){ return e.estado!=='Devolvido' }), res=L.filter(function(e){ var r=(e.rececoes||[]).slice(-1)[0]; return r && r.resultado!=='Aceite' });
    return A.head({c:C, mod:MOD, title:'Receção de equipamentos', p:'Empilhadores e stackers do contrato de renting: verificação à chegada com fotografias, n.º de série lido da chapa, horas de utilização e assinatura a dedo. Fica a evidência em PDF.',
        acts:pode()?'<button class="btn primary" id="eqNew">+ Receção de equipamento</button>':''})+
      A.kpis([{v:uso.length,l:'Equipamentos em uso'},{v:L.reduce(function(s,e){ return s+(e.rececoes||[]).length },0),l:'Receções registadas'},{v:res.length,l:'Última receção com reservas ou recusada',cls:res.length?'warn':''}])+
      A.table(L,[{l:'',v:function(e){ return e.mini? '<img class="eq-mini" src="'+e.mini+'" alt="">' : '' }},{l:'Equipamento',v:function(e){ return '<b>'+esc(nome(e))+'</b>' }},{l:'N.º de série',v:function(e){ return '<span class="mono">'+esc(e.serie||'')+'</span>' }},
        {l:'Contrato',v:function(e){ return esc(e.contrato||'–') }},{l:'Horas',n:1,v:function(e){ return e.horas!=null? fmt(e.horas,1) : '–' }},
        {l:'Última receção',v:function(e){ var r=(e.rececoes||[]).slice(-1)[0]; return r? '<span class="mono small">'+fdate(r.data)+'</span> '+pillRes(r.resultado) : '–' }},
        {l:'Estado',v:function(e){ return '<span class="pill '+(e.estado==='Devolvido'?'mute':'ok')+'">'+esc(e.estado||'Em uso')+'</span>' }}],{click:1,empty:'Ainda sem equipamentos. Use «+ Receção de equipamento» quando chegar um empilhador ou stacker.'});
  },
  bind:function(r){ A.bindRows(r, detalhe); if($('eqNew')) $('eqNew').onclick=function(){ rececaoForm(null) } }
});
})();
