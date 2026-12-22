/* Início, dados mestre (máquinas, operadores) e perfis. */
(function(){
var A=App, S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, C='var(--c-cfg)';

var TDESC={'kpi-chapas':'Chapas consumidas por máquina (Fiori, CTP) face à lista técnica e ao ano anterior.','kpi-lote':'Entradas em máquina e lote médio por cliente ou cortante, semana a semana ou mês a mês.',planeamento:'Planeamento semanal da impressão por blocos de clientes, contratos logísticos e planeado vs executado.',newsletter:'Novidades da semana por email a todos os utilizadores, com imagens dos ecrãs e vídeo de 30 s.',temporarios:'Pedidos de trabalhadores temporários: registo, envio à ETT, confirmação e horas por setor.',equipamentos:'Empilhadores, porta-paletes e stackers: receção e inspeção trimestral com fotografias e assinatura.',entregas:'Camiões do dia a partir do SAP, sequência por distância, mapa, pedido SAP e email.',requisicoes:'Correias com foto: pedir ao armazém e seguir a entrega.',verniz:'Armazenamento das reservas de verniz por máquina: cortante, posição/cor e SAP.',cauchos:'Requisição de cauchos e tiragem por máquina e corpo.',intervencoes:'Avarias, estado por corpo, rolos, densidades.','ficha-imp':'Corpos, anilox, rolos com esquema e consumíveis (MM).','offset-print':'App Offset Print: densidades, garras, anilox, consumíveis, rolagem e troca de rolos.',aguas:'Osmose e molhas: álcool, condutividade, pH.',
  'intervencoes-cv':'Mapeamento e limpeza do cofre de corte.',cargas:'Mapa de entregas → equipas por turno, distribuição pelos uptimes.',specs:'Biblioteca de specs por MM (SAP), criar MM em falta e PDFs de paletização.',
  incidencias:'FII internas e FIQ de clientes, com histórico desde 2024.',fornecedores:'Não conformidades de fornecedores, custos e créditos.',cartolina:'Até 20 medições de gramagem e espessura por receção, com relatório.',ensaios:'Deslizamento de verniz e cartolina, características e rebentamento, com objetivo e gráfico.',laboratorio:'Todos os ensaios numa tabela: cartolina, deslizamento, rebentamento, força de vincos, COBB.',
  escala:'Quem trabalha em cada máquina e turno no fim de semana; PDF e email para todos.','horas-extra':'Registo rápido das horas extra das equipas e indicadores.',email:'Envio automático de emails (Apps Script) e destinatários de cada serviço.',painel:'Números-chave de todas as ferramentas.',kpi:'Uptime, velocidade, TMS, lotes e paragens por máquina, operador, cliente e cortante; PDF semanal.','kpi-sap':'Importar o Excel do SAP e corrigir incongruências.','kpi-horas':'Horas disponíveis e trabalhadas por operador e turno.','ind-qualidade':'FII, FIQ e fornecedores: tendências, Pareto, custos.'};
var EST={ativo:'Ativo',piloto:'Piloto',desenvolvimento:'Em desenvolvimento','por-ligar':'Por ligar'};
function lsGet(k,d){try{var v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}}
function lsSet(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
window.addEventListener('hashchange',function(){ var h=location.hash.slice(1); if(A.TOOLS[h] && A.sectorOf(h) && A.sectorOf(h).id!=='config'){ var r=lsGet('flow_recent',[]).filter(function(x){return x!==h}); r.unshift(h); lsSet('flow_recent',r.slice(0,6)) } });
var EXT='<svg class="ext" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></svg>';
var ARR='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
function items(s){
  return s.tools.filter(function(id){ return !A.toolOk || A.toolOk(id) }).map(function(id){ return {n:A.TOOLS[id],href:'#'+id,est:'ativo',d:TDESC[id]||(A.APPS[id]&&A.APPS[id].d)} })
    .concat(A.extTools(s.id).map(function(f){ var off=!f.url||f.estado==='por-ligar'; return {n:f.nome,href:off?'':f.url,ext:1,off:off,est:f.estado||'ativo',d:f.descricao,f:f} }));
}
function modCard(s){
  var it=items(s), act=it.filter(function(i){return !i.off}).length;
  var list=it.length? it.slice(0,6).map(function(i){
      return '<li>'+(i.off?'<div class="tool">':'<a class="tool" href="'+esc(i.href)+'"'+(i.ext?' target="_blank" rel="noopener"':'')+'>')+'<span class="tn">'+esc(i.n)+'</span><span class="pill '+esc(i.est)+'">'+(EST[i.est]||i.est)+'</span>'+(i.ext&&!i.off?EXT:'')+(i.off?'</div>':'</a>')+'</li>' }).join('')+(it.length>6?'<li class="tool none">+ '+(it.length-6)+' outras</li>':'')
    : '<li class="tool none">Setor novo — ainda sem ferramentas</li>';
  var ok=!A.setorOk || A.setorOk(s);
  if(!ok) list=it.length? it.slice(0,6).map(function(i){ return '<li><div class="tool"><span class="tn">'+esc(i.n)+'</span></div></li>' }).join('') : list;
  return '<article class="mod'+(ok?'':' lock')+'" style="--c:'+s.c+'"><a class="mod-head" href="#'+s.id+'" aria-label="Abrir '+esc(s.nome)+'">'+A.ico(s.id)+'<span><h3>'+esc(s.nome)+(ok?'':' <span class="pill mute">'+A.LOCK+'Sem acesso</span>')+'</h3><div class="desc">'+esc(s.desc)+'</div></span><span class="go">'+ARR+'</span></a>'+
    '<ul class="tools">'+list+'</ul><div class="mod-foot"><span>'+(it.length? act+' ativa'+(act===1?'':'s')+' · '+it.length+' no total' : 'Em preparação')+'</span>'+(it.length?'':'<span class="pill novo">Novo</span>')+'</div></article>';
}
function toolCard(i, s){
  return (i.off?'<div class="hcard" style="--c:'+s.c+';opacity:.75">':'<a class="hcard" href="'+esc(i.href)+'"'+(i.ext?' target="_blank" rel="noopener"':'')+' style="--c:'+s.c+'">')+
    '<span class="eyebrow">'+(i.ext?(i.off?'Por ligar':'App externa ↗'):esc(s.nome))+'</span><h3>'+esc(i.n)+'</h3><p>'+esc(i.d||'')+'</p>'+
    (i.ext&&S.admin&&!i.f.def?'<span><button class="btn sm ghost" data-edext="'+esc(i.f.id)+'" style="padding-left:0">Editar</button></span>':'')+(i.off?'</div>':'</a>');
}
A.register('inicio',{
  html:function(){
    var h=new Date().getHours(), nome=(S.names[S.uid]||'').split(' ')[0], q=(S._hq||'').toLowerCase().trim();
    var rec=lsGet('flow_recent',[]).filter(function(x){return A.TOOLS[x] && A.sectorOf(x)});
    var nT=0; A.SECTORS.forEach(function(s){ nT+=items(s).filter(function(i){return !i.off}).length });
    var secs=A.SECTORS.filter(function(s){ return !q || (s.nome+' '+items(s).map(function(i){return i.n}).join(' ')).toLowerCase().indexOf(q)>=0 });
    var semMaq=!A.list('maquinas').length, semOp=!A.list('operadores').length;
    return '<div class="hero-img"><img src="assets/banner.jpg" alt="FLOW · Graphicsleader: do escritório à expedição"></div>'+
      '<section class="band"><div class="band-in"><div><div class="eb">'+esc(new Date().toLocaleDateString('pt-PT',{weekday:'long',day:'numeric',month:'long'}))+' · Graphicsleader</div>'+
      '<h1>'+(h<6||h>=20?'Boa noite':h<13?'Bom dia':'Boa tarde')+(nome&&S.mode!=='local'?', '+esc(nome):'')+'.</h1><p>Todas as ferramentas da fábrica num só sítio, organizadas por setor. Escolha o setor no topo ou procure aqui.</p></div>'+
      '<div class="stats"><div class="stat"><b>'+A.SECTORS.length+'</b><span>setores</span></div><div class="stat"><b>'+nT+'</b><span>ferramentas ativas</span></div></div>'+
      '<div class="quick"><input id="hq" type="search" placeholder="Procurar setor ou ferramenta…" value="'+esc(S._hq||'')+'">'+'<a class="qa" href="#posto" style="margin-left:4px"><i style="background:var(--brand)"></i>Modo posto (tablet)</a><button class="qa" type="button" onclick="OF.pesquisa()" style="border:0;cursor:pointer"><i style="background:var(--c-emb)"></i>Abrir OF / MM</button><a class="qa" href="#dados"><i style="background:var(--c-cfg)"></i>Dados mestre</a>'+(rec.length?'<span class="lbl" style="margin-left:8px">Recentes</span>'+rec.map(function(x){ var s=A.sectorOf(x); return '<a class="qa" href="#'+x+'"><i style="background:'+s.c+'"></i>'+esc(A.TOOLS[x])+'</a>' }).join(''):'')+'</div></div></section>'+
      (A.inicioExtra? A.inicioExtra() : '')+
      (S.mode==='local'?'<div class="banner">Modo local — os registos ficam guardados apenas neste browser. Para dados partilhados, abra o FLOW no claude.ai ou ligue um servidor (ver docs/ARQUITETURA.md).</div>':'')+
      (S.live&&S.admin&&(semMaq||semOp)? '<div class="banner">Falta configurar '+(semMaq&&semOp?'máquinas e operadores':semMaq?'as máquinas':'os operadores')+' — <a href="#dados">abrir Dados mestre</a>.</div>' : '')+
      '<div class="ph" style="margin:4px 0 12px"><h2 style="font-size:22px">Setores</h2><span class="small muted">Clique num setor para ver as suas ferramentas.</span></div>'+
      (secs.length?'<div class="mods">'+secs.map(modCard).join('')+'</div>':'<div class="panel empty">Nada encontrado.</div>');
  },
  bind:function(r){ var i=$('hq'); i.addEventListener('input',function(){ S._hq=i.value; A.render() }) }
});
/* setor (ou ferramenta) a que a conta não tem acesso: mostra o que existe e deixa pedir acesso */
A.register('__semacesso',{
  html:function(){
    var s=A.sectorOf(S.route), it=s&&s!==A.CFG? items(s) : [];
    return '<section class="shero" style="--c:'+(s?s.c:'var(--c-cfg)')+'">'+(s&&s!==A.CFG?A.ico(s.id,'lg'):'')+'<div><h1>'+esc(s?s.nome:'Sem acesso')+'</h1><p>'+esc(s&&s.desc||'')+'</p></div></section>'+
      '<div class="panel semacesso"><div class="sa-ic">'+A.LOCK+'</div><div><h2>Ainda não tem acesso a '+esc(s?s.nome:'esta área')+'</h2>'+
      '<p class="muted">Pode ver o que existe aqui. Para usar, peça acesso: o pedido chega ao responsável do FLOW, que o ativa na sua conta.</p>'+
      (it.length?'<ul class="sa-list">'+it.map(function(i){ return '<li><b>'+esc(i.n)+'</b>'+(i.d?'<span class="small muted">'+esc(i.d)+'</span>':'')+'</li>' }).join('')+'</ul>':'')+
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><a class="btn" href="#inicio">Voltar ao início</a>'+(A.pedirAcesso&&s?'<button class="btn primary" type="button" id="saPed">Pedir acesso a '+esc(s.nome)+'</button>':'')+'</div></div></div>';
  },
  bind:function(){ var s=A.sectorOf(S.route); if($('saPed')) $('saPed').onclick=function(){ var b=this; b.disabled=true; A.pedirAcesso(s).then(function(){ b.textContent='Pedido enviado'; A.toast('Pedido enviado. Vai ser avisado quando estiver ativo.') }).catch(function(){ b.disabled=false; A.toast('Não foi possível enviar.') }) } }
});
A.register('__setor',{
  html:function(){
    var s=A.sectorOf(S.route), it=items(s);
    return '<section class="shero" style="--c:'+s.c+'">'+A.ico(s.id,'lg')+'<div><h1>'+esc(s.nome)+'</h1><p>'+esc(s.desc)+'</p></div><div class="acts">'+(S.admin?'<button class="btn" id="exAdd">+ Ferramenta externa</button>':'')+'</div></section>'+
      (it.length? '<div class="home">'+it.map(function(i){ return toolCard(i,s) }).join('')+'</div>'
        : '<div class="panel empty"><b style="display:block;font-family:var(--f-display);font-size:20px;color:var(--fg)">Ainda não há ferramentas neste setor</b>As ferramentas de '+esc(s.nome)+' vão aparecer aqui.</div>');
  },
  bind:function(r){ var s=A.sectorOf(S.route); if($('exAdd')) $('exAdd').onclick=function(){ extForm(null,s.id) }; r.querySelectorAll('[data-edext]').forEach(function(b){ b.onclick=function(e){ e.preventDefault(); e.stopPropagation(); extForm(A.get('ferramentas',b.dataset.edext)) } }) }
});
function extForm(f, sid){
  if(!S.admin){ A.toast('Só um editor altera ferramentas.'); return }
  var edit=!!f;
  A.openForm({title:edit?'Editar ferramenta externa':'Nova ferramenta externa', intro:'Ferramentas que vivem fora do FLOW (outra app, SharePoint, Excel online…). Aparecem no setor com ↗.',
    fields:[{k:'nome',l:'Nome',req:1},{k:'url',l:'Endereço (URL)',ph:'https://…',full:1},{k:'descricao',l:'Descrição',t:'textarea',rows:2},
      {k:'setor',l:'Setor',t:'select',req:1,o:A.SECTORS.map(function(s){return [s.id,s.nome]}),def:sid},{k:'estado',l:'Estado',t:'select',o:Object.keys(EST).map(function(k){return [k,EST[k]]}),req:1},{k:'ordem',l:'Ordem',t:'number'}],
    values:Object.assign({setor:(f&&f.modulos&&f.modulos[0])||sid},f||{estado:'ativo',ordem:10}),
    del: edit? function(){ return A.del('ferramentas',f.id) } : null,
    submit:function(x){ var o={nome:x.nome,url:x.url,descricao:x.descricao,modulos:[x.setor],estado:x.estado,ordem:x.ordem||10}; if(edit) return A.put('ferramentas',f.id,o); return A.add('ferramentas',o) }});
}
A.register('ferramentas',{
  html:function(){
    var all=A.list('ferramentas').slice().sort(function(a,b){ return ((a.modulos||[])[0]||'').localeCompare((b.modulos||[])[0]||'')||(a.ordem||99)-(b.ordem||99) });
    return A.head({c:'var(--c-cfg)',mod:'Configuração',title:'Ferramentas externas',p:'Apps que vivem fora do FLOW e aparecem no setor respetivo (PCV Ferramentas, Auditorias PCM, Contador de Folhas…).',acts:S.admin?'<button class="btn primary" id="exNew">+ Ferramenta</button>':''})+
      A.table(all,[{l:'Setor',v:function(f){ var s=A.SECTORS.filter(function(x){return x.id===(f.modulos||[])[0]})[0]; return s?'<span style="display:inline-flex;gap:6px;align-items:center"><i style="width:8px;height:8px;border-radius:2px;background:'+s.c+'"></i>'+esc(s.nome)+'</span>':'–' }},
        {l:'Ferramenta',v:function(f){return '<b>'+esc(f.nome)+'</b><div class="small muted">'+esc(f.descricao||'')+'</div>'}},{l:'Estado',v:function(f){return '<span class="pill '+(f.estado==='ativo'?'ok':f.estado==='por-ligar'?'mute':'info')+'">'+esc(EST[f.estado]||f.estado)+'</span>'}},
        {l:'Endereço',v:function(f){return f.url?'<a href="'+esc(f.url)+'" target="_blank" rel="noopener" class="small">abrir ↗</a>':'<span class="muted small">por indicar</span>'}}],{click:S.admin,empty:'Sem ferramentas externas.'});
  },
  bind:function(r){ if($('exNew')) $('exNew').onclick=function(){extForm(null,'impressao')}; A.bindRows(r,function(id){ extForm(A.get('ferramentas',id)) }) }
});

/* ---------- dados mestre ---------- */
/* estado: máquinas ativa/parada/obsoleta, operadores ativo/inativo/saiu. "ativo" (true/false) continua a ser o que filtra as listas (A.maquinas, A.operadores). */
var MAQ_EST=[['ativa','Ativa'],['parada','Parada (temporariamente)'],['obsoleta','Obsoleta (já não existe)']], OP_EST=[['ativo','Ativo'],['inativo','Inativo (baixa, férias, ausência)'],['saiu','Já não disponível (saiu da empresa / do setor)']];
function maqEstado(m){ return !m? 'ativa' : m.estado || (m.ativo===false? 'parada' : 'ativa') }
function opEstado(o){ return !o? 'ativo' : o.estado || (o.ativo===false? 'inativo' : 'ativo') }
var EST_PILL={ativa:['ok','Ativa'],parada:['warn','Parada'],obsoleta:['mute','Obsoleta'],ativo:['ok','Ativo'],inativo:['warn','Inativo'],saiu:['mute','Já não disponível']};
function estPill(e){ var p=EST_PILL[e]||['mute',e]; return '<span class="pill '+p[0]+'">'+esc(p[1])+'</span>' }
var ORD={ativa:0,ativo:0,parada:1,inativo:1,obsoleta:2,saiu:2};
/* fotografias das máquinas (PowerPoint "Carteles maquinas" e pasta "fotos máquinas"): assets/maquinas/<ficheiro>.jpg.
   Cada foto tem os nomes que lhe correspondem (normalizados). Procura pelo nome oficial, pelo modelo e pelos outros nomes:
   primeiro nome igual; depois nome que contém um destes (só os com 5 ou mais letras, para "B142" não apanhar "B142E"). */
var MAQ_FOTOS={r908:['r908','roland908','manrolandr908lttv'], r900:['r900','roland900'], xl105:['xl105'], cd2:['cd2','heidelbergcd1022'], cd6:['cd6','heidelbergcd6'],
  b145:['b145','spanthera'], b142:['b142','bobstsp142er'], b142e:['b142e','bobstsp142e'], b106:['b106','sprintera'], b104:['b104','bobstsp104er'],
  bvision:['bvision','visionfold'], bmaster:['bmaster','masterfold'], quantum1600:['quantum'], iobox1450:['iobox'], pasc165:['pasc165','c165','pasaban'],
  ctp:['aim16000nii','avalonn1690','avalon','ctpagfa','ctpscreen','platestacker','thermalplaterecorder'], topsetter:['topsetter'],
  jan:['jan','jans','janelas','heiberschroederjanelas'], qrs:['qrs','qr','heiberschroederqrs'], volteador:['volteador','aupasys','pileturner'],
  hcstamp:['hcstamp','stamp'], tunkers:['tunkers','trunkers'], guil:['gui137a','gui137e','guilhotine','polar137']};
function maqFoto(m){ if(!m) return ''; var L=[m.nome, m.modelo].concat(m.aliases||[]).map(A.norm).filter(Boolean), ks=Object.keys(MAQ_FOTOS), k, i;
  for(i=0;i<L.length;i++) for(k=0;k<ks.length;k++) if(MAQ_FOTOS[ks[k]].indexOf(L[i])>=0) return 'assets/maquinas/'+ks[k]+'.jpg';
  for(i=0;i<L.length;i++) for(k=0;k<ks.length;k++) if(MAQ_FOTOS[ks[k]].some(function(x){ return x.length>=5 && L[i].indexOf(x)>=0 })) return 'assets/maquinas/'+ks[k]+'.jpg';
  return '' }
A.maqFoto=function(nome){ var c=A.canon('maquina',nome), m=A.list('maquinas').filter(function(x){ return A.norm(x.nome)===A.norm(c) })[0]; return maqFoto(m||{nome:nome}) };
/* ficha só de consulta (quem não é editor): os mesmos dados, sem alterar */
function fichaVer(titulo, foto, L){
  A.showModal('<h2>'+esc(titulo)+'</h2>'+(foto? '<div class="maq-foto" style="margin:4px 0 10px">'+foto+'</div>' : '')+
    '<dl class="detail">'+L.filter(function(x){ return x[1]!=null && x[1]!=='' }).map(function(x){ return '<div><dt>'+esc(x[0])+'</dt><dd>'+esc(x[1])+'</dd></div>' }).join('')+'</dl>'+
    '<p class="small muted" style="margin:8px 0 0">Só de consulta. Para corrigir, fale com o responsável do FLOW.</p><div class="foot"><button class="btn" id="fvX">Fechar</button></div>',
  function(){ $('fvX').onclick=A.closeModal });
}
function lbl(L,v){ var x=L.filter(function(o){ return o[0]===v })[0]; return x? x[1] : v }
function maqForm(m){
  if(!S.admin){ if(!m){ A.toast('Só um editor altera os dados mestre.'); return } var f=maqFoto(m);
    fichaVer(m.nome, f? '<img src="'+esc(f)+'" alt="'+esc(m.nome)+'">' : '', [['Modelo',m.modelo],['Setor',m.setor],['Ano',m.ano],['Velocidade nominal (un./h)',m.velocidade],['Formato máximo',m.formatoMax],['Formato mínimo',m.formatoMin],['N.º de corpos',m.corpos],['Torre de verniz',m.verniz?'Sim':''],['Estado',lbl(MAQ_EST,maqEstado(m))],['Outros nomes',(m.aliases||[]).join(', ')]]); return }
  var edit=!!m;
  A.openForm({title:edit?'Editar máquina':'Nova máquina', values:Object.assign({aliasesTxt:((m&&m.aliases)||[]).join(', ')}, m||{setor:'Impressão',corpos:6,verniz:true}, {estado:maqEstado(m)}),
    fields:(maqFoto(m)? [{t:'html',html:'<div class="maq-foto"><img src="'+esc(maqFoto(m))+'" alt="'+esc(m.nome)+'"></div>'}] : []).concat([{k:'nome',l:'Nome oficial',req:1,ph:'ex. XL105'},{k:'modelo',l:'Modelo'},{k:'setor',l:'Setor',t:'select',o:A.SETORES,req:1},{k:'velocidade',l:'Velocidade nominal (un./h)',t:'number',help:'Base do cálculo da performance no OEE'},
      {k:'corpos',l:'N.º de corpos de impressão',t:'number',help:'Para as posições dos cauchos'},{k:'verniz',l:'Tem torre de verniz',t:'check'},{k:'torres',l:'N.º de torres de verniz',t:'number',help:'Ex.: 2 na Roland 908 (9 CI e 10 CI). Vazio = 1 se tiver torre'},{k:'estado',l:'Estado',t:'select',req:1,o:MAQ_EST,help:'Parada ou obsoleta: deixa de aparecer nas listas de escolha; o histórico mantém-se.'},
      {k:'aliasesTxt',l:'Outros nomes usados',full:1,help:'Separados por vírgulas, ex.: R908, Roland 908. Os registos com estes nomes passam a contar como esta máquina.'}]),
    del: edit? function(){ return A.del('maquinas',m.id) } : null,
    submit:function(x){ x.aliases=String(x.aliasesTxt||'').split(',').map(function(s){return s.trim()}).filter(Boolean); delete x.aliasesTxt; x.ativo=x.estado==='ativa';
      /* mudou o nome oficial (ex.: Trunkers → Tunkers): o antigo fica nos outros nomes, para os registos antigos continuarem a contar nesta máquina */
      if(edit && m.nome && A.norm(m.nome)!==A.norm(x.nome) && !x.aliases.some(function(t){ return A.norm(t)===A.norm(m.nome) })) x.aliases.push(m.nome);
      if(edit) return A.put('maquinas',m.id,Object.assign({},A.clean(m),x)); return A.add('maquinas',x) }});
}
function opForm(o){
  if(!S.admin){ if(!o){ A.toast('Só um editor altera os dados mestre.'); return } var a=anosCasa(o.admissao);
    fichaVer(o.nome, '', [['N.º de colaborador',o.numero],['Nome completo',o.nomeCompleto],['Setor',o.setor],['Função',o.funcao],['Turno',o.turno],['Máquinas',o.maquina],['Data de admissão',o.admissao? A.fdate(o.admissao) : ''],['Anos de casa',a==null?'':String(a)],['Estado',lbl(OP_EST,opEstado(o))]]);
    if(A.lerFotosOp) A.lerFotosOp([o.nome]).then(function(){ var f=A.fotoOp(o.nome), h=document.querySelector('#modal h2'); if(f && h) h.insertAdjacentHTML('afterend','<div style="margin:4px 0 10px"><img src="'+f+'" alt="" style="width:96px;height:96px;border-radius:50%;object-fit:cover"></div>') });
    return }
  var edit=!!o;
  var tem=String((o&&o.maquina)||'').split(',').map(function(x){ return A.norm(A.canon('maquina',x.trim())) }).filter(Boolean);
  var maqs=A.list('maquinas').filter(function(m){ return maqEstado(m)!=='obsoleta' }).sort(function(a,b){ return String(a.setor).localeCompare(String(b.setor)) || String(a.nome).localeCompare(String(b.nome)) });
  var turnos={}; A.list('operadores').forEach(function(x){ if(x.turno) turnos[x.turno]=1 }); ['06–14h','14–22h','22–06h','Normal (08–17h)'].forEach(function(t){ turnos[t]=1 });
  var fotoNova=null;
  /* ficha do operador: a mesma identificação em todo o FLOW (n.º de colaborador = n.º do SAP, nome abreviado, nome completo, fotografia) */
  A.openForm({title:edit?'Ficha do operador':'Novo operador', values:Object.assign({}, o||{setor:'Impressão'}, {estado:opEstado(o), aliasesTxt:((o&&o.aliases)||[]).join(', ')}),
    fields:[{t:'html',html:'<div style="display:flex;gap:14px;align-items:center;grid-column:1/-1"><button type="button" class="kop-foto" id="opFotoB" style="width:72px;height:72px;font-size:13px" title="Pôr ou mudar a fotografia">Foto</button><span class="small muted">Fotografia usada no Uptime por operador, nos PDFs e nos quadros das TV. Fica na base de dados do FLOW, não no site.</span></div>'},
      {k:'nome',l:'Nome abreviado',req:1,help:'Como aparece em todo o FLOW, ex.: Jose Modesto.'},{k:'numero',l:'N.º de colaborador',help:'É o n.º do SAP: liga os registos da produção a esta pessoa.'},
      {k:'nomeCompleto',l:'Nome completo',full:1,ph:'como no SAP, ex.: Jose Modesto Pais de Oliveira'},
      {k:'aliasesTxt',l:'Outros nomes usados',full:1,help:'Separados por vírgulas. Os registos com estes nomes passam a contar como esta pessoa.'},{k:'setor',l:'Setor',t:'select',o:A.SETORES},{k:'funcao',l:'Função',ph:'ex. Operador, Ajudante, Supervisor'},
      {k:'turno',l:'Turno',list:'dlTurno',ph:'ex. 06–14h'},{k:'admissao',l:'Data de admissão',t:'date',help:'Dá os anos de casa.'},
      {k:'estado',l:'Estado',t:'select',req:1,o:OP_EST,help:'Inativo ou já não disponível: deixa de aparecer nas listas de escolha (turnos, registos); o histórico mantém-se.'},
      {k:'obs',l:'Observações',ph:'ex. baixa até 15/12, formação na XL105',full:1},
      {t:'html',html:'<datalist id="dlTurno">'+Object.keys(turnos).map(function(t){ return '<option value="'+esc(t)+'">' }).join('')+'</datalist>'+
        '<div class="sep" style="margin-top:4px">Máquinas a que está alocado</div><div class="chips" id="opMaq">'+(maqs.length? maqs.map(function(m){ var on=tem.indexOf(A.norm(m.nome))>=0;
          return '<label class="chip'+(on?' on':'')+'"><input type="checkbox" value="'+esc(m.nome)+'"'+(on?' checked':'')+'>'+esc(m.nome)+'<small>'+esc(m.setor||'')+'</small></label>' }).join('') : '<span class="small muted">Ainda sem máquinas nos dados mestre.</span>')+'</div>'}],
    after:function(box){ box.querySelectorAll('#opMaq input').forEach(function(i){ i.onchange=function(){ i.parentNode.classList.toggle('on',i.checked) } });
      var fb=$('opFotoB'), mostra=function(f){ if(f) fb.innerHTML='<img src="'+f+'" alt="">' };
      if(edit && A.lerFotosOp) A.lerFotosOp([o.nome]).then(function(){ if(!fotoNova) mostra(A.fotoOp(o.nome)) });
      fb.onclick=function(){ var i=document.createElement('input'); i.type='file'; i.accept='image/*'; i.onchange=async function(){ var f=i.files[0]; if(!f) return; try{ fotoNova=await A.reduzirFoto(f); mostra(fotoNova) }catch(e){ A.toast('Não foi possível ler a fotografia.') } }; i.click() } },
    validate:function(x){ var n=A.numN(x.numero), d=n && A.list('operadores').filter(function(y){ return (!o || y.id!==o.id) && A.numN(y.numero)===n })[0];
      return d? 'O n.º '+x.numero+' já é de «'+d.nome+'». Cada pessoa tem um só n.º.' : '' },
    del: edit? function(){ return A.del('operadores',o.id) } : null,
    submit:async function(x){ x.maquina=[].slice.call(document.querySelectorAll('#opMaq input:checked')).map(function(i){ return i.value }).join(', '); x.ativo=x.estado==='ativo';
      var al=String(x.aliasesTxt||'').split(',').map(function(t){ return t.trim() }).filter(Boolean); delete x.aliasesTxt;
      /* mudou o nome abreviado: o antigo fica nos outros nomes, para os registos antigos continuarem a contar nesta pessoa */
      if(edit && o.nome && A.norm(o.nome)!==A.norm(x.nome) && !al.some(function(t){ return A.norm(t)===A.norm(o.nome) })) al.push(o.nome);
      x.aliases=al;
      if(edit) await A.put('operadores',o.id,Object.assign({},A.clean(o),x)); else await A.add('operadores',x);
      if(fotoNova) await A.gravarFotoOp(x.nome, fotoNova) }});
}
/* ---------- Ligar ao SAP: cada pessoa dos registos da produção ("Nome Completo (00000673)") fica com uma ficha única nos dados mestre ----------
   1) já há ficha com o n.º: guarda o nome completo; 2) há uma ficha sem n.º com o mesmo nome (primeiro nome igual e o último nome dela no nome
   do SAP, ou um alias): junta-lhe o n.º e o nome completo; 3) não há: cria a ficha com o nome abreviado (primeiro + último nome).
   Nada é apagado; tudo se revê antes de gravar. */
var STOPN=['de','da','do','dos','das','e'];
function palavras(t){ return String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().split(/[^a-z0-9]+/).filter(function(w){ return w && STOPN.indexOf(w)<0 }) }
function abreviar(t){ var w=String(t||'').trim().split(/\s+/).filter(function(x){ return STOPN.indexOf(x.toLowerCase())<0 }); return w.length>1? w[0]+' '+w[w.length-1] : w.join(' ') }
async function ligarSap(){
  var K=window.KPI; if(!K){ A.toast('Os indicadores de produção não estão disponíveis.'); return }
  A.toast('A ler os registos do SAP…'); var P={};
  /* só nomes de pessoas (o SAP também traz códigos de utilizador, ex.: "E00639") */
  var anos=K.anosDisp(); for(var i=0;i<anos.length;i++){ await K.carregarAno(anos[i]); (K.carr().F||[]).forEach(function(f){ var n=A.numN(f.opNum); if(!n || !/[a-zà-ú]{2,}\s+[a-zà-ú]/i.test(f.op||'')) return; P[n]={num:n, nome:String(f.op).trim()} }) }
  var ops=A.list('operadores'), usados={}, L=[], alvo={};
  Object.keys(P).forEach(function(n){ var s=P[n], r=ops.filter(function(o){ return A.numN(o.numero)===n })[0];
    if(r){ usados[r.id]=1; alvo[n]=r; if(A.norm(r.nomeCompleto)!==A.norm(s.nome)) L.push({tipo:'completo', r:r, s:s, txt:'«'+r.nome+'» (n.º '+r.numero+'): nome completo «'+s.nome+'»'}); return }
    var a=palavras(s.nome), via=A.canon('operador', s.nome), c=ops.filter(function(o){ return !A.numN(o.numero) && A.norm(o.nome)===A.norm(via) });
    if(!c.length) c=ops.filter(function(o){ var b=palavras(o.nome); return !A.numN(o.numero) && b.length && a.length && a[0]===b[0] && (b.length===1 || a.indexOf(b[b.length-1])>0) });
    if(c.length===1 && !usados[c[0].id]){ usados[c[0].id]=1; alvo[n]=c[0]; L.push({tipo:'juntar', r:c[0], s:s, txt:'«'+c[0].nome+'» fica com o n.º '+n+' e o nome completo «'+s.nome+'»'+(palavras(c[0].nome).length===1?' (só tem um nome: confirme que é a mesma pessoa)':'')}); return }
    L.push({tipo:'novo', s:s, duv:c.length>1, txt:'Nova ficha «'+abreviar(s.nome)+'» (n.º '+n+', '+s.nome+')'+(c.length>1? ' — atenção: pode ser '+c.map(function(o){ return '«'+o.nome+'»' }).join(' ou ') : '')}) });
  /* nome abreviado = nome do ficheiro da fotografia (pasta Fotos Operadores), quando é diferente do da ficha */
  var nomes=[]; Object.keys(P).forEach(function(n){ nomes.push(P[n].nome); if(alvo[n]) nomes.push(alvo[n].nome) }); await A.lerFotosOp(nomes);
  Object.keys(P).forEach(function(n){ var s=P[n], r=alvo[n], cu=A.curtoFotoOp(s.nome) || (r && A.curtoFotoOp(r.nome)); if(!cu) return;
    if(r && A.norm(cu)!==A.norm(r.nome)) L.push({tipo:'abrev', r:r, s:s, curto:cu, txt:'«'+r.nome+'» passa a «'+cu+'» (nome da fotografia; o antigo fica nos outros nomes)'});
    L.forEach(function(x){ if(x.tipo==='novo' && x.s===s){ x.curto=cu; x.txt=x.txt.replace('«'+abreviar(s.nome)+'»','«'+cu+'»') } }) });
  if(!L.length){ A.toast('Todos os operadores do SAP já estão ligados aos dados mestre.'); return }
  var ord={juntar:0, novo:1, abrev:2, completo:3}; L.sort(function(a,b){ return ord[a.tipo]-ord[b.tipo] || a.txt.localeCompare(b.txt,'pt') });
  var tit={juntar:'Juntar a uma ficha que já existe', novo:'Criar ficha nova', abrev:'Nome abreviado igual ao da fotografia', completo:'Acrescentar o nome completo'};
  A.showModal('<h2>Ligar os operadores do SAP aos dados mestre</h2><p class="muted" style="margin:-6px 0 0">O n.º do SAP passa a identificar cada pessoa: os indicadores, o Uptime por operador, as fotografias e as outras ferramentas mostram o mesmo nome abreviado. Desmarque o que não estiver certo; nada é apagado.</p>'+
    '<div style="max-height:56vh;overflow:auto;margin-top:10px">'+['juntar','novo','abrev','completo'].map(function(t){ var g=L.filter(function(x){ return x.tipo===t }); if(!g.length) return '';
      return '<div class="sep">'+tit[t]+' ('+g.length+')</div>'+g.map(function(x){ var k=L.indexOf(x); return '<label style="display:flex;gap:8px;align-items:flex-start;padding:3px 0"><input type="checkbox" data-ls="'+k+'"'+(x.duv?'':' checked')+'><span class="small">'+esc(x.txt)+'</span></label>' }).join('') }).join('')+'</div>'+
    '<p class="small muted" id="lsSt"></p><div class="foot"><button class="btn" id="lsX">Cancelar</button><button class="btn primary" id="lsOk">Gravar</button></div>',
  function(box){ $('lsX').onclick=A.closeModal;
    $('lsOk').onclick=async function(){ var b=this, sel=L.filter(function(x,k){ return box.querySelector('[data-ls="'+k+'"]').checked }), feitos=0, ch={}, novos=[]; b.disabled=true;
      /* uma escrita por ficha, com todas as mudanças dela juntas */
      sel.forEach(function(x){ if(x.tipo==='novo'){ novos.push({nome:x.curto||abreviar(x.s.nome), nomeCompleto:x.s.nome, numero:x.s.num, estado:'ativo', ativo:true, fonte:'SAP'}); return }
        var c=ch[x.r.id]=ch[x.r.id]||{r:x.r, v:{}}; if(x.tipo==='completo' || x.tipo==='juntar') c.v.nomeCompleto=x.s.nome; if(x.tipo==='juntar') c.v.numero=x.s.num;
        if(x.tipo==='abrev'){ c.v.nome=x.curto; var al=(x.r.aliases||[]).slice(); if(!al.some(function(t){ return A.norm(t)===A.norm(x.r.nome) })) al.push(x.r.nome); c.v.aliases=al } });
      var ids=Object.keys(ch), tot=ids.length+novos.length;
      try{ for(var i=0;i<ids.length;i++){ $('lsSt').textContent='A gravar '+(feitos+1)+' de '+tot+'…'; var c=ch[ids[i]]; await A.put('operadores', c.r.id, Object.assign({}, A.clean(c.r), c.v)); feitos++ }
        for(i=0;i<novos.length;i++){ $('lsSt').textContent='A gravar '+(feitos+1)+' de '+tot+'…'; await A.add('operadores', novos[i]); feitos++ }
        A.closeModal(); A.toast(feitos+' fichas de operadores atualizadas.') }
      catch(e){ $('lsSt').textContent='Parou com erro ('+feitos+' gravadas): '+esc(e&&e.message||e); b.disabled=false } } });
}
function opImport(){
  if(!S.admin){ A.toast('Só um editor altera os dados mestre.'); return }
  A.openForm({title:'Carregar lista de operadores', intro:'Cole uma linha por pessoa: <b>Nome; Setor; N.º; Função</b> (só o nome é obrigatório). Pode copiar diretamente de uma folha Excel — as colunas separadas por tabulação também funcionam.',
    fields:[{k:'txt',l:'Lista',t:'textarea',rows:10,req:1,ph:'Ana Silva; Impressão; 1234; Operador\nRui Costa; Impressão; 1250; Ajudante'}],
    submit:async function(x){
      var ex={}; A.list('operadores').forEach(function(o){ ex[o.nome.toLowerCase()]=1 });
      var lines=x.txt.split(/\r?\n/).map(function(l){return l.split(/\t|;/).map(function(c){return c.trim()})}).filter(function(c){return c[0]});
      var n=0; for(var i=0;i<lines.length;i++){ var c=lines[i]; if(ex[c[0].toLowerCase()]) continue; var setor=A.SETORES.filter(function(s){return s.toLowerCase()===(c[1]||'').toLowerCase()})[0]||c[1]||'';
        await A.add('operadores',{nome:c[0], setor:setor, numero:c[2]||'', funcao:c[3]||'', ativo:true}); ex[c[0].toLowerCase()]=1; n++ }
      A.toast(n+' operadores adicionados.');
    }, ok:'Carregar', done:'Lista carregada.'});
}
/* ---------- lista de colaboradores dos RH (N.º · Nome · Centro · Posto · Descrição do posto) ----------
   Junta com os operadores que já existem (pelo n.º, depois pelo nome), deduz setor e máquina a partir do posto
   e manda as dúvidas para o sino do master (flow_sugestoes, tipo "dados"). Nada é apagado. */
var POSTO_SETOR=[[/^PIMP/,'Impressão'],[/^PCVI/,'Corte e Vinco'],[/^PCOL/,'Colagem'],[/^PCCO/,'Contracolagem'],[/^PACEMB/,'Embalamento'],[/^PLOG05/,'Supply Chain'],[/^PLOG/,'Logística'],
  [/^PGUI/,'Guilhotinas'],[/^PCORT/,'Pasaban'],[/^PMAN/,'Manutenção'],[/^PDPL02/,'Supply Chain'],[/^PDPL/,'Produção'],[/^PMFEQ/,'Produção']];
var POSTO_MAQ=[[/CD ?6/i,'CD6'],[/CD ?2/i,'CD2'],[/XL ?105/i,'XL105'],[/Roland ?900/i,'R900'],[/142 ?E/i,'B142E'],[/SP ?142/i,'B142'],[/SP ?104/i,'B104'],[/Spa?n?thera|Spantera/i,'B145'],
  [/Sprintera/i,'B106'],[/Master ?Fold/i,'BMASTER'],[/Vision/i,'BVISION'],[/IOBOX/i,'IOBOX'],[/C ?165/i,'C165']];
function rhLinhas(rows){
  return rows.map(function(c){ c=c.map(function(x){ return String(x==null?'':x).trim() });
    var iP=c.findIndex(function(x){ return /^P[A-Z]{2,}\d{1,3}$/.test(x) }); if(iP<0) return null;
    var iN=c.findIndex(function(x,i){ return i<iP && /^\d{1,6}$/.test(x) }), nome='';
    for(var i=(iN>=0?iN+1:0); i<iP; i++){ if(c[i] && /[a-zà-ú]/i.test(c[i]) && !/^COO/i.test(c[i]) && c[i]!=='TT'){ nome=c[i]; break } }
    if(!nome) return null;
    var centro=c.slice(0,iP).filter(function(x){ return /^COO/i.test(x) })[0]||'';
    return {numero:iN>=0?c[iN]:'', nome:nome.replace(/\s+/g,' '), centro:centro, posto:c[iP], postoDesc:c[iP+1]||''} }).filter(Boolean);
}
/* lista de horários dos RH: cabeçalho "Cód.Funcionário" + "Nome Abreviado". Só atualiza o n.º dos operadores que já existem. */
function rhHorarios(rows){
  for(var h=0;h<Math.min(rows.length,10);h++){ var c=(rows[h]||[]).map(function(x){ return A.norm(String(x==null?'':x)) }), iC=c.findIndex(function(x){ return /cod.*func|n.*funcion/.test(x) }), iN=c.findIndex(function(x){ return /nome/.test(x) });
    if(iC<0||iN<0) continue;
    return rows.slice(h+1).map(function(r){ var n=String(r[iC]==null?'':r[iC]).replace(/\D/g,''), nome=String(r[iN]==null?'':r[iN]).trim().replace(/\s+/g,' '); return n&&nome? {numero:String(+n), nome:nome} : null }).filter(Boolean) }
  return [] }
function rhNumeros(H){
  var ops=A.list('operadores'), plano=[], duv=[], fora=[], usados={};
  var w=function(s){ return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').split(/[^a-z]+/).filter(function(x){ return x.length>1 && ['de','da','do','dos','das'].indexOf(x)<0 }) };
  H.forEach(function(h){
    if(ops.some(function(o){ return String(o.numero||'')===h.numero })) return;   /* já tem este n.º */
    var ex=ops.filter(function(o){ return A.norm(o.nome)===A.norm(h.nome) && !usados[o.id] });
    if(ex.length!==1){ var a=w(h.nome); ex=ops.filter(function(o){ var b=w(o.nome); return !usados[o.id] && a.length && b.length && a[0]===b[0] && a[a.length-1]===b[b.length-1] }) }
    if(ex.length!==1){ if(ex.length>1) duv.push('«'+h.nome+'» (n.º '+h.numero+') pode ser '+ex.map(function(o){ return '«'+o.nome+'»' }).join(' ou ')+'. Não mudei nada.'); else fora.push(h.nome+' ('+h.numero+')'); return }
    var o=ex[0]; usados[o.id]=1;
    if(o.numero && String(o.numero)!==h.numero){ duv.push('«'+o.nome+'» tem o n.º '+o.numero+' nos dados mestre e '+h.numero+' na lista de horários («'+h.nome+'»). Não mudei; confirme qual está certo.'); return }
    plano.push({op:'put', id:o.id, o:Object.assign({}, A.clean(o), {numero:h.numero}), n:o.nome+' → '+h.numero}) });
  if(fora.length) duv.push(fora.length+' pessoas da lista de horários não estão nos dados mestre (não foram criadas): '+fora.join(', ')+'.');
  return {plano:plano, duv:duv, numeros:true};
}
function rhPlano(L){
  var ops=A.list('operadores'), duv=[], semMaq={}, usados={}, plano=[];
  var w=function(s){ return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').split(/[^a-z]+/).filter(function(x){ return x.length>1 && ['de','da','do','dos','das'].indexOf(x)<0 }) };
  L.forEach(function(r){
    var ps=POSTO_SETOR.filter(function(p){ return p[0].test(r.posto) })[0], mq=POSTO_MAQ.filter(function(p){ return p[0].test(r.postoDesc) })[0];
    var setor=ps? ps[1] : '', maq=mq? A.canon('maquina',mq[1]) : '';
    if(!ps) duv.push('Posto '+r.posto+' ('+r.postoDesc+') de '+r.nome+': em que setor fica? Ficou sem setor.');
    if(mq && !A.known('maquina',mq[1])) (semMaq[mq[1]]=semMaq[mq[1]]||[]).push(r.nome);
    var ex=r.numero? ops.filter(function(o){ return String(o.numero||'')===r.numero })[0] : null, como='n.º';
    if(!ex){ ex=ops.filter(function(o){ return A.norm(o.nome)===A.norm(r.nome) })[0]; como='nome' }
    if(!ex){ var a=w(r.nome); var cand=ops.filter(function(o){ var b=w(o.nome); return !usados[o.id] && b.length && a.length && a[0]===b[0] && a[a.length-1]===b[b.length-1] && (!o.numero || !r.numero) });
      if(cand.length===1){ ex=cand[0]; como='parecido'; duv.push('Juntei «'+r.nome+'» (n.º '+(r.numero||'–')+') com o operador que já existia «'+ex.nome+'». Se não for a mesma pessoa, corrija em Dados mestre › Operadores.') }
      else if(cand.length>1) duv.push('«'+r.nome+'» (n.º '+(r.numero||'–')+') pode ser '+cand.map(function(o){ return '«'+o.nome+'»' }).join(' ou ')+'. Carreguei como pessoa nova; se for repetida, elimine a duplicada.') }
    var novo={numero:r.numero, centro:r.centro, posto:r.posto, postoDesc:r.postoDesc};
    if(setor) novo.setor=setor; if(maq) novo.maquina=maq;
    if(ex){ usados[ex.id]=1; var o=Object.assign({},A.clean(ex));
      Object.keys(novo).forEach(function(k){ if(k==='setor' && o.setor) return; /* o setor já definido manda (ex.: equipas do Embalamento) */ if(k==='maquina' && o.maquina && A.norm(o.maquina).indexOf(A.norm(maq))>=0) return; if(k==='maquina' && o.maquina){ o.maquina=o.maquina+', '+maq; return } o[k]=novo[k] });
      if(!o.estado) o.estado=o.ativo===false?'inativo':'ativo';
      if(o.estado==='saiu') duv.push('«'+ex.nome+'» está como "já não disponível" mas aparece na lista dos RH (posto '+r.posto+'). Voltou?');
      if(JSON.stringify(o)!==JSON.stringify(A.clean(ex))) plano.push({op:'put', id:ex.id, o:o, n:r.nome, como:como}) }
    else plano.push({op:'add', o:Object.assign({nome:r.nome, estado:'ativo', ativo:true}, novo), n:r.nome});
  });
  Object.keys(semMaq).forEach(function(m){ duv.push('A máquina «'+m+'» aparece nos postos de '+semMaq[m].length+(semMaq[m].length===1?' colaborador (':' colaboradores (')+semMaq[m].slice(0,4).join(', ')+(semMaq[m].length>4?'…':'')+') mas não está nos dados mestre. Crie-a em Qualidade dos dados › “+ Máquina” (ativa).') });
  var fora=ops.filter(function(o){ return !usados[o.id] && (o.estado||'ativo')==='ativo' && o.ativo!==false });
  if(fora.length && L.length>=30) duv.push(fora.length+' operadores ativos não aparecem na lista dos RH: '+fora.map(function(o){ return o.nome }).join(', ')+'. Saíram? Se sim, marque-os como “já não disponível” em Dados mestre › Operadores.');
  return {plano:plano, duv:duv};
}
function rhImport(){
  if(!A.master()){ A.toast('Só o nível master carrega a lista de colaboradores.'); return }
  A.showModal('<h2>Carregar colaboradores</h2><p class="muted" style="margin:0">Ficheiro Excel dos RH ou cole as linhas copiadas do Excel, com as colunas <b>N.º · Nome · Centro · Posto · Descrição do posto</b>. Também aceita a lista de horários (<b>Cód.Funcionário · Nome Abreviado</b>): aí só preenche o n.º de funcionário de quem já existe. Junta com os operadores que já existem (pelo n.º e pelo nome), preenche setor e máquina a partir do posto e <b>não apaga ninguém</b>. As dúvidas chegam ao seu sino.</p>'+
    '<label class="fld">Ficheiro Excel<input type="file" id="rhF" accept=".xlsx,.xls,.csv"></label>'+
    '<label class="fld">ou cole aqui<textarea id="rhT" rows="6" placeholder="19&#9;Joaquim Ferreira&#9;COO&#9;PIMP03&#9;IMP CT Heidelb. CD6"></textarea></label><div id="rhS" class="small"></div>'+
    '<div class="foot"><button class="btn" id="rhX">Fechar</button><button class="btn primary" id="rhOk" disabled>Carregar</button></div>',
  function(){
    var P=null; $('rhX').onclick=A.closeModal;
    var ver=function(rows){ var L=rhLinhas(rows);
      if(!L.length){ var Hh=rhHorarios(rows); if(Hh.length){ P=rhNumeros(Hh);
          $('rhS').innerHTML='<b>'+Hh.length+'</b> funcionários na lista de horários · <b>'+P.plano.length+'</b> operadores ficam com o n.º de funcionário · <b style="color:var(--warn)">'+P.duv.length+'</b> dúvidas para o sino'+
            (P.plano.length?'<ul style="margin:6px 0 0;padding-left:18px">'+P.plano.slice(0,8).map(function(p){ return '<li>'+esc(p.n)+'</li>' }).join('')+(P.plano.length>8?'<li>…</li>':'')+'</ul>':'');
          $('rhOk').disabled=!P.plano.length && !P.duv.length; return }
        $('rhS').textContent='Não encontrei linhas com n.º, nome e posto (ex.: PIMP03), nem a lista de horários (Cód.Funcionário · Nome Abreviado).'; $('rhOk').disabled=true; return }
      P=rhPlano(L); var c=function(op){ return P.plano.filter(function(p){ return p.op===op }).length };
      $('rhS').innerHTML='<b>'+L.length+'</b> colaboradores lidos · <b>'+c('add')+'</b> novos · <b>'+c('put')+'</b> a atualizar · <b style="color:var(--warn)">'+P.duv.length+'</b> dúvidas para o sino'+(P.duv.length?'<ul style="margin:6px 0 0;padding-left:18px">'+P.duv.slice(0,6).map(function(d){ return '<li>'+esc(d)+'</li>' }).join('')+(P.duv.length>6?'<li>…</li>':'')+'</ul>':'');
      $('rhOk').disabled=!P.plano.length && !P.duv.length };
    $('rhT').oninput=function(){ ver(this.value.split(/\r?\n/).map(function(l){ return l.split('\t') })) };
    $('rhF').onchange=async function(e){ var f=e.target.files[0]; if(!f) return; $('rhS').textContent='A ler…';
      try{ await A.loadX(); var wb=XLSX.read(await f.arrayBuffer(),{type:'array'}), rows=[]; wb.SheetNames.forEach(function(n){ rows=rows.concat(XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,defval:''})) }); ver(rows) }
      catch(err){ $('rhS').textContent='Não foi possível ler o ficheiro.' } };
    $('rhOk').onclick=async function(){ this.disabled=true; $('rhS').textContent='A gravar…';
      try{ for(var i=0;i<P.plano.length;i++){ var p=P.plano[i]; if(p.op==='add') await A.add('operadores',p.o); else await A.put('operadores',p.id,p.o) }
        for(var j=0;j<P.duv.length;j++) await S.db.collection('sugestoes').add({tipo:'dados', uid:S.uid, nome:'Lista de colaboradores', email:'', texto:P.duv[j], em:A.nowIso(), lida:false, ecra:'dados'});
        A.closeModal(); A.toast(P.plano.length+' operadores gravados'+(P.duv.length?' · '+P.duv.length+' dúvidas no sino':'')+'.') }
      catch(err){ $('rhS').textContent='Parou com erro: '+esc(err&&err.message||err); this.disabled=false } };
  });
}
/* nível master: conta beta ou e-mail listado em FLOW_CONFIG.masters (modo local = tudo) */
A.master=function(){ var M=((window.FLOW_CONFIG||{}).masters||[]).map(function(x){return String(x).toLowerCase()}), u=S.user||{};
  return S.mode==='local' || (!!u.conta && M.indexOf(String(u.conta).toLowerCase())>=0) || (!!S.email && M.indexOf(S.email)>=0) };
/* ficheiro de dados mestre: Excel com uma folha por coleção; a coluna id liga cada linha ao registo.
   Ao carregar: linha com id = atualiza (só se mudou), sem id = novo, "apagar" = sim elimina. Linhas que faltam no ficheiro ficam como estão. */
var DM=[['maquinas','Máquinas',['id','nome','modelo','setor','ano','formatoMax','velocidade','corpos','verniz','torres','estado','ativo','aliases']],
        ['operadores','Operadores',['id','nome','numero','temFoto','admissao','anosCasa','setor','maquina','turno','funcao','formacao','obs','estado','ativo']]];
/* colunas calculadas: saem no ficheiro para a equipa ver, mas não se gravam ao carregar (pedido João, 10/12/2026) */
var DM_CALC={temFoto:1, anosCasa:1}, DM_DATA={admissao:1};
/* anos completos desde a data de admissão (AAAA-MM-DD) */
function anosCasa(d){ var m=/^(\d{4})-(\d{2})-(\d{2})/.exec(d||''); if(!m) return null; var h=new Date(), a=h.getFullYear()-(+m[1]); if(h.getMonth()+1<+m[2] || (h.getMonth()+1===+m[2] && h.getDate()<+m[3])) a--; return a<0? null : a }
/* data vinda do Excel: n.º de série, Date, "dd/mm/aaaa" ou "aaaa-mm-dd" → AAAA-MM-DD */
function dmData(v){ if(v instanceof Date){ if(isNaN(v)) return ''; v=new Date(v.getTime()+12*36e5) }  /* +12 h: o Excel às vezes dá 23:59 do dia anterior */
  if(v instanceof Date) return v.getFullYear()+'-'+('0'+(v.getMonth()+1)).slice(-2)+'-'+('0'+v.getDate()).slice(-2);
  if(typeof v==='number' && v>1000 && v<80000) return new Date(Math.round((v-25569)*864e5)).toISOString().slice(0,10);
  var t=String(v==null?'':v).trim(), m=/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/.exec(t); if(m) return (m[3].length===2?'20'+m[3]:m[3])+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[1]).slice(-2);
  m=/^(\d{4})-(\d{2})-(\d{2})/.exec(t); return m? m[0] : t }
var DM_BOOL={verniz:1,ativo:1,formacao:1}, DM_NUM={ano:1,velocidade:1,corpos:1,torres:1}, DM_ARR={aliases:1};
function dmCel(k,v){ if(v==null) return ''; if(Array.isArray(v)) return v.join(', '); if(typeof v==='boolean') return v?'Sim':'Não'; return v }
function dmVal(k,v,old){ var s=String(v==null?'':v).trim();
  if(DM_ARR[k]||Array.isArray(old)) return s? s.split(',').map(function(x){return x.trim()}).filter(Boolean) : [];
  if(DM_BOOL[k]||typeof old==='boolean') return /^(s|sim|x|1|true|verdadeiro)$/i.test(s);
  if(s==='') return null;
  if(DM_DATA[k]) return dmData(v);
  if(DM_NUM[k]||typeof old==='number'){ var n=A.num(s); return n==null? s : n }
  return s }
async function dmExport(){
  if(!A.master()){ A.toast('Só o nível master exporta os dados mestre.'); return }
  await A.loadX(); var wb=XLSX.utils.book_new();
  /* temFoto: lê as fotografias dos operadores (coleção op_fotos) antes de escrever o ficheiro */
  A.toast('A preparar o ficheiro…'); var OPS=A.list('operadores'); if(A.lerFotosOp) await A.lerFotosOp(OPS.map(function(o){ return o.nome })).catch(function(){});
  var calc=function(k,o){ if(k==='temFoto') return A.fotoOp && A.fotoOp(o.nome)? 'Sim' : 'Não'; if(k==='anosCasa'){ var a=anosCasa(o.admissao); return a==null? '' : a } };
  DM.forEach(function(d){ var docs=A.list(d[0]).slice().sort(A.by('nome')), cols=d[2].slice();
    docs.forEach(function(o){ Object.keys(o).forEach(function(k){ if(cols.indexOf(k)<0 && k.charAt(0)!=='_') cols.push(k) }) });
    var aoa=[cols.concat(['apagar'])].concat(docs.map(function(o){ return cols.map(function(k){ return DM_CALC[k]? calc(k,o) : dmCel(k,o[k]) }).concat(['']) }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), d[1]) });
  XLSX.writeFile(wb, 'FLOW_Dados_mestre_'+A.today()+'.xlsx'); A.toast('Ficheiro de dados mestre descarregado.');
}
function dmImport(){
  if(!A.master()){ A.toast('Só o nível master carrega os dados mestre.'); return }
  A.showModal('<h2>Carregar dados mestre</h2><p class="muted" style="margin:0">Use o ficheiro descarregado em “Exportar dados mestre”, corrigido. Linhas com <b>id</b> atualizam o registo; linhas sem id são novas; escreva <b>sim</b> na coluna <b>apagar</b> para eliminar. O que não estiver no ficheiro não é alterado.</p>'+
    '<label class="fld">Ficheiro Excel<input type="file" id="dmF" accept=".xlsx,.xls"></label><div id="dmS" class="small"></div>'+
    '<div class="foot"><button class="btn" id="dmX">Fechar</button><button class="btn primary" id="dmOk" disabled>Carregar</button></div>',
  function(){
    var plano=null; $('dmX').onclick=A.closeModal;
    $('dmF').onchange=async function(e){ var f=e.target.files[0]; if(!f) return; $('dmS').textContent='A ler…';
      try{ await A.loadX(); var wb=XLSX.read(await f.arrayBuffer(),{type:'array',cellDates:true}); plano=[];
        DM.forEach(function(d){ var ws=wb.Sheets[d[1]]; if(!ws) return; var rows=XLSX.utils.sheet_to_json(ws,{defval:''});
          rows.forEach(function(r){ var id=String(r.id||'').trim(), old=id? A.get(d[0],id) : null, del=/^(s|sim|x|1)$/i.test(String(r.apagar||'').trim());
            if(!String(r.nome||'').trim() && !del) return;
            if(del){ if(old) plano.push({op:'del',col:d[0],id:id,n:old.nome}); return }
            var o={}; Object.keys(r).forEach(function(k){ if(k==='id'||k==='apagar'||k.charAt(0)==='_'||DM_CALC[k]) return; var v=dmVal(k,r[k],old&&old[k]); if(v!==null) o[k]=v });
            if(!old){ plano.push({op:'add',col:d[0],o:o,n:o.nome}); return }
            var novo=Object.assign({},A.clean(old),o); Object.keys(old).forEach(function(k){ if(k in r && old[k]!=='' && old[k]!=null && dmVal(k,r[k],old[k])===null) delete novo[k] });
            if(JSON.stringify(novo)!==JSON.stringify(A.clean(old))) plano.push({op:'put',col:d[0],id:id,o:novo,n:o.nome}) }) });
        var c=function(op){ return plano.filter(function(p){return p.op===op}).length };
        $('dmS').innerHTML=plano.length? '<b>'+c('put')+'</b> a atualizar · <b>'+c('add')+'</b> novos · <b style="color:var(--bad)">'+c('del')+'</b> a eliminar'+(c('del')?': '+esc(plano.filter(function(p){return p.op==='del'}).map(function(p){return p.n}).join(', ')):'') : 'Nada mudou em relação ao que está guardado.';
        $('dmOk').disabled=!plano.length }
      catch(err){ $('dmS').textContent='Não foi possível ler o ficheiro.'; plano=null } };
    $('dmOk').onclick=async function(){ this.disabled=true; $('dmS').textContent='A gravar…';
      try{ for(var i=0;i<plano.length;i++){ var p=plano[i]; if(p.op==='add') await A.add(p.col,p.o); else if(p.op==='put') await A.put(p.col,p.id,p.o); else await A.del(p.col,p.id) }
        A.closeModal(); A.toast(plano.length+' alterações gravadas.') }
      catch(err){ $('dmS').textContent='Parou com erro: '+esc(err&&err.message||err); this.disabled=false } };
  });
}
/* tabela das máquinas (dados mestre): usada em Configuração › Dados mestre e na página #maquinas, aberta a todos */
function maqTabela(){ return A.table(A.list('maquinas').slice().sort(function(a,b){ return ORD[maqEstado(a)]-ORD[maqEstado(b)] || String(a.nome).localeCompare(String(b.nome)) }),[{l:'Máquina',v:function(m){ var f=maqFoto(m); return (f?'<img class="maq-mini" src="'+esc(f)+'" alt="" loading="lazy">':'')+'<b>'+esc(m.nome)+'</b>'}},{l:'Modelo',v:function(m){return '<span class="small">'+esc(m.modelo||'–')+'</span>'}},{l:'Setor',v:function(m){return esc(m.setor||'–')}},{l:'Ano',n:1,v:function(m){return m.ano||'–'}},{l:'Formato máx.',v:function(m){return '<span class="mono small">'+esc(m.formatoMax||'–')+'</span>'}},{l:'Velocidade',n:1,v:function(m){return m.velocidade?fmt(m.velocidade,0)+'/h':'–'}},{l:'Corpos',n:1,v:function(m){return m.corpos||'–'}},{l:'Verniz',v:function(m){return m.verniz===false?'Não':'Sim'}},{l:'Estado',v:function(m){return estPill(maqEstado(m))}}],{click:1,max:2000,empty:'Ainda sem máquinas.'}) }
/* filtro da pesquisa: esconde as linhas já desenhadas (sem acentos nem maiúsculas); fica guardado em S._dmQ */
function bindPesquisa(r){ var q=$('dmQ'); if(!q) return; var fil=function(){ var t=A.norm(q.value), n=0, tot=0; S._dmQ=q.value;
    r.querySelectorAll('tr[data-row]').forEach(function(tr){ tot++; var ok=!t || A.norm(tr.textContent).indexOf(t)>=0; tr.hidden=!ok; if(ok) n++ });
    $('dmN').textContent=t? n+' de '+tot : '' };
  q.oninput=fil; if(q.value) fil() }
/* Máquinas: consulta dos dados mestre das máquinas para todos (pedido João, 11/12/2026). Só leitura; quem edita continua em Dados mestre. */
A.register('maquinas',{
  html:function(){ return A.head({c:'var(--c-ind)', mod:'Indicadores', title:'Máquinas', p:'Dados mestre das máquinas: modelo, setor, ano, formato, velocidade, corpos e verniz. Toque numa máquina para ver a ficha.',
      acts:S.admin? '<a class="btn" href="#dados">Editar em Dados mestre</a>' : ''})+
    '<div class="filters"><input type="search" id="dmQ" placeholder="Procurar máquina, modelo, setor…" value="'+esc(S._dmQ||'')+'" style="font-size:16px"><span class="small muted" id="dmN"></span></div>'+
    '<div class="panel">'+maqTabela()+'</div>' },
  bind:function(r){ A.bindRows(r,function(id){ maqForm(A.get('maquinas',id)) }); bindPesquisa(r) }
});
A.register('dados',{
  html:function(){
    var t=A.tab('dm','maq');
    var body = t==='maq'? maqTabela()
      : A.table(A.list('operadores').slice().sort(function(a,b){ return ORD[opEstado(a)]-ORD[opEstado(b)] || String(a.nome).localeCompare(String(b.nome)) }),[{l:'Nome',v:function(o){return '<b>'+esc(o.nome)+'</b>'+(o.nomeCompleto&&A.norm(o.nomeCompleto)!==A.norm(o.nome)?'<div class="small muted">'+esc(o.nomeCompleto)+'</div>':'')}},{l:'N.º',v:function(o){return esc(o.numero||'–')}},{l:'Setor',v:function(o){return esc(o.setor||'–')}},{l:'Máquina',v:function(o){return esc(o.maquina||'–')}},{l:'Turno',v:function(o){return '<span class="mono small">'+esc(o.turno||'–')+'</span>'}},{l:'Anos de casa',n:1,v:function(o){ var a=anosCasa(o.admissao); return a==null?'–':a }},{l:'Função',v:function(o){return esc(o.funcao||'–')+(o.formacao?' <span class="pill info">formação</span>':'')+(o.obs?' <span class="pill mute">'+esc(o.obs)+'</span>':'')}},{l:'Estado',v:function(o){return estPill(opEstado(o))}}],{click:1,max:2000,empty:'Ainda sem operadores. Use “Carregar lista”.'});
    return A.head({c:C,mod:'Configuração',title:'Dados mestre',p:'Máquinas e operadores partilhados por todas as ferramentas desta app.'+(S.admin?'':' Só os editores podem alterar.'),
        acts:(A.master()?'<button class="btn" id="dmExp">Exportar dados mestre</button><button class="btn" id="dmImp">Carregar dados mestre</button>':'')+(A.master()&&t==='op'?'<button class="btn" id="dRh">Carregar colaboradores</button><button class="btn" id="dSap" title="Junta os operadores dos registos do SAP (indicadores de produção) aos dados mestre pelo n.º de colaborador">Ligar ao SAP</button>':'')+(S.admin?(t==='maq'?'<button class="btn primary" id="dNew">+ Máquina</button>':'<button class="btn" id="dImp">Carregar lista</button><button class="btn primary" id="dNew">+ Operador</button>'):'')})+
      (S.mode==='local'?'<div class="banner" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">Modo local: os dados vivem só neste browser. <button class="btn sm" id="bkExp">Exportar cópia</button><label class="btn sm">Repor cópia<input type="file" id="bkImp" accept=".json" hidden></label></div>':'')+
      A.tabs('dm',[['maq','Máquinas ('+A.list('maquinas').length+')'],['op','Operadores ('+A.list('operadores').length+')']],t)+
      '<div class="filters"><input type="search" id="dmQ" placeholder="'+(t==='maq'?'Procurar máquina, modelo, setor…':'Procurar nome, n.º, setor, máquina, turno…')+'" value="'+esc(S._dmQ||'')+'" style="font-size:16px"><span class="small muted" id="dmN"></span></div>'+body;
  },
  bind:function(r){
    var t=A.tab('dm','maq');
    if($('dNew')) $('dNew').onclick=function(){ t==='maq'?maqForm():opForm() };
    if($('dImp')) $('dImp').onclick=opImport;
    if($('dRh')) $('dRh').onclick=rhImport;
    if($('dSap')) $('dSap').onclick=function(){ ligarSap().catch(function(e){ A.toast('Não foi possível ler os registos do SAP.') }) };
    if($('dmExp')) $('dmExp').onclick=function(){ dmExport().catch(function(){ A.toast('Não foi possível exportar.') }) };
    if($('dmImp')) $('dmImp').onclick=dmImport;
    if($('bkExp')) $('bkExp').onclick=function(){ var b=new Blob([S.store.exportar()],{type:'application/json'}), a=document.createElement('a'); a.href=URL.createObjectURL(b); a.download='flow-backup-'+A.today()+'.json'; a.click() };
    if($('bkImp')) $('bkImp').onchange=function(e){ var f=e.target.files[0]; if(!f) return; f.text().then(function(t){ try{ S.store.importar(t); A.toast('Cópia de segurança reposta.') }catch(x){ A.toast('Ficheiro inválido.') } }) };
    A.bindRows(r,function(id){ t==='maq'? maqForm(A.get('maquinas',id)) : opForm(A.get('operadores',id)) });
    /* pesquisa: filtra as linhas já desenhadas (sem acentos nem maiúsculas); fica guardada ao mudar de separador */
    var q=$('dmQ'), fil=function(){ var t=A.norm(q.value), n=0, tot=0; S._dmQ=q.value;
      r.querySelectorAll('tr[data-row]').forEach(function(tr){ tot++; var ok=!t || A.norm(tr.textContent).indexOf(t)>=0; tr.hidden=!ok; if(ok) n++ });
      $('dmN').textContent=t? n+' de '+tot : '' };
    if(q){ q.oninput=fil; if(q.value) fil() }
  }
});

/* ---------- perfis ---------- */
async function setRole(uid, role, on){
  var p=JSON.parse(JSON.stringify(A.cfg('perfis').users||{})), r=p[uid]||[];
  if(on && r.indexOf(role)<0) r.push(role); if(!on) r=r.filter(function(x){return x!==role});
  if(r.length) p[uid]=r; else delete p[uid];
  await A.put('config','perfis',{users:p});
}
A.register('perfis',{
  html:function(){
    var users=A.cfg('perfis').users||{}; A.names(Object.keys(users).concat(S.uid?[S.uid]:[])).then(function(ch){ if(ch && S.route==='perfis') A.render() });
    return A.head({c:C,mod:'Configuração',title:'Perfis',p:'Quem faz o quê. Enquanto um perfil não tiver pessoas, a ação fica aberta a todos os que podem escrever. Os editores da app podem fazer tudo.'})+
      (S.nivel?'<div class="banner">Com o login por e-mail, as permissões dão-se em <a href="#utilizadores">Configuração › Utilizadores</a>. Esta página deixa de contar.</div>':'')+(S.admin?'':'<div class="banner">Só os editores da app alteram perfis.</div>')+
      '<div class="grid2">'+Object.keys(A.ROLES).map(function(r){ var u=A.roleUsers(r);
        return '<div class="panel"><div class="ph"><h2>'+esc(A.ROLES[r])+'</h2><span class="small muted">'+(u.length? u.length+' pessoa'+(u.length>1?'s':'') : 'aberto a todos')+'</span></div>'+
          '<p class="small muted" style="margin:0 0 10px">'+{stock:'Dá entrada de cauchos em stock e elimina reservas de verniz.',tecnico:'Edita e elimina intervenções técnicas e altera os limites das águas.',qualidade:'Elimina incidências FII/FIQ, controlos de cartolina e ensaios.',logistica:'Edita o mapa de entregas: camiões, recebedores e códigos de transporte.'}[r]||''+'</p>'+
          (u.length?'<div style="display:grid;gap:6px;margin-bottom:10px">'+u.map(function(id){ return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 10px;background:var(--surface-2);border-radius:8px"><span>'+esc(A.uname(id))+'</span>'+(S.admin?'<button class="btn sm ghost" data-rm="'+esc(id)+'|'+r+'">Remover</button>':'')+'</div>' }).join('')+'</div>':'')+
          (S.admin?'<div style="position:relative"><input class="psearch" data-role="'+r+'" placeholder="Procurar pessoa para adicionar…" style="width:100%;border:1px solid var(--line);border-radius:8px;padding:8px 10px"><div class="pres" style="display:grid;gap:4px;margin-top:6px"></div></div>':'')+'</div>' }).join('')+'</div>';
  },
  bind:function(r){
    r.querySelectorAll('[data-rm]').forEach(function(b){ b.onclick=async function(){ var p=b.dataset.rm.split('|'); try{ await setRole(p[0],p[1],false); A.toast('Removido.') }catch(e){ A.toast('Não foi possível alterar.') } } });
    r.querySelectorAll('.psearch').forEach(function(inp){
      var box=inp.nextElementSibling, tm;
      var run=async function(){ if(!S.user||!S.user.search){ box.innerHTML='<span class="small muted">Pesquisa de pessoas indisponível.</span>'; return }
        try{ var hits=await S.user.search(inp.value.trim()); box.innerHTML=(hits||[]).slice(0,6).map(function(h){ return '<button class="btn sm" style="justify-content:flex-start" data-add="'+esc(h.id)+'">+ '+esc(h.name||'Sem nome')+'</button>' }).join('')||'<span class="small muted">Ninguém encontrado.</span>';
          box.querySelectorAll('[data-add]').forEach(function(b){ b.onclick=async function(){ S.names[b.dataset.add]=b.textContent.slice(2); try{ await setRole(b.dataset.add, inp.dataset.role, true); A.toast('Adicionado.') }catch(e){ A.toast('Não foi possível alterar.') } } });
        }catch(e){ box.innerHTML='<span class="small muted">Pesquisa indisponível.</span>' } };
      inp.addEventListener('focus',run); inp.addEventListener('input',function(){ clearTimeout(tm); tm=setTimeout(run,250) });
    });
  }
});

/* =============== EMAIL (transversal a todo o FLOW) ===============
   Um Google Apps Script próprio do FLOW (scripts/email-apps-script.gs) envia os emails de todos os serviços.
   URL e token ficam em config/email (base de dados), nunca no código: o site é público.
   A.mail.send(to, cc, assunto, texto, anexos) — usado pelo relatório PDF de qualidade; as requisições leem o mesmo config/email. */
var SCRIPT_GH='https://github.com/jscampos87/FLOW/blob/main/scripts/email-apps-script.gs';
function mcfg(){ return A.cfg('email')||{} }
function lista(v){ return (Array.isArray(v)? v : String(v||'').split(/[\s,;]+/)).map(function(x){return String(x).trim()}).filter(Boolean) }
/* assinatura de todos os emails do FLOW: banner FLOW · Graphicsleader (assets/assinatura-email.png), embutido no corpo em HTML (cid:flowsig).
   Os emails só em texto passam a HTML com o mesmo texto; quem já manda HTML recebe a assinatura no fim. extra.semAssinatura desliga-a. */
var SIG=null;
function sigB64(){ if(!SIG) SIG=fetch('assets/assinatura-email.png').then(function(r){ if(!r.ok) throw 0; return r.blob() }).then(function(b){ return new Promise(function(res){ var f=new FileReader(); f.onload=function(){ res(String(f.result).split(',')[1]) }; f.onerror=function(){ res(null) }; f.readAsDataURL(b) }) }).catch(function(){ SIG=null; return null });
  return SIG }
function textoHtml(t){ return '<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.5;color:#1d2327">'+esc(String(t||'').replace(/\n-- ?\n[\s\S]*$/,'')).replace(/(https?:\/\/[^\s<]+)/g,'<a href="$1">$1</a>').replace(/\n/g,'<br>')+'</div>' }
async function comAssinatura(message, extra){
  extra=Object.assign({}, extra||{}); if(extra.semAssinatura){ delete extra.semAssinatura; return extra }
  var b64=null; try{ b64=await sigB64() }catch(e){} if(!b64) return extra;
  var img='<p style="margin:24px 0 0"><img src="cid:flowsig" width="553" height="110" alt="FLOW · Graphicsleader" style="display:block;width:553px;max-width:100%;height:auto;border:0"></p>';
  extra.html=(extra.html||textoHtml(message))+img;
  extra.inline=(extra.inline||[]).filter(function(x){ return x.cid!=='flowsig' }).concat([{cid:'flowsig', mime:'image/png', b64:b64}]);
  return extra }
A.mail={
  cfg:mcfg,
  ok:function(){ var c=mcfg(); return !!(c.scriptUrl&&c.token) },
  /* extra (opcional, Apps Script versão 3): {html, inline:[{cid, mime, b64}]} — corpo em HTML com imagens embutidas (ex.: assinatura) */
  send:async function(to, cc, subject, message, attachments, extra){
    var c=mcfg(); if(!c.scriptUrl||!c.token) throw new Error('Envio de emails não configurado (Configuração › Email).');
    extra=await comAssinatura(message, extra);
    var r=await fetch(c.scriptUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(Object.assign({token:c.token,to:lista(to),cc:lista(cc),subject:subject,message:message,attachments:attachments||[]}, extra||{}))});
    var j=null; try{ j=await r.json() }catch(e){}
    if(!r.ok||!j||!j.ok) throw new Error((j&&j.err)||('HTTP '+r.status));
    return j;
  },
  /* tradução pelo mesmo Apps Script (versão 2): devolve a lista de textos traduzidos de português para lang */
  traduzir:async function(textos, lang){
    var c=mcfg(); if(!c.scriptUrl||!c.token) throw new Error('Apps Script não configurado (Configuração › Email)');
    var r=await fetch(c.scriptUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({token:c.token,acao:'traduzir',de:'pt',para:lang,textos:textos})});
    var j=null; try{ j=await r.json() }catch(e){}
    if(j&&j.ok&&Array.isArray(j.textos)) return j.textos;
    if(j&&j.err==='sem destinatários') throw new Error('o Apps Script ainda é a versão antiga — atualize-o para a versão 2');
    throw new Error((j&&j.err)||('HTTP '+r.status));
  },
  /* análise de causas (5 porquês + Ishikawa) sugerida pelo Claude, pelo mesmo Apps Script (versão 4, chave nas Propriedades do script) */
  analise:async function(caso){
    var c=mcfg(); if(!c.scriptUrl||!c.token) throw new Error('Apps Script não configurado (Configuração › Email)');
    var r=await fetch(c.scriptUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({token:c.token,acao:'analise',caso:caso})});
    var j=null; try{ j=await r.json() }catch(e){}
    if(j&&j.ok&&j.analise) return j;
    if(j&&j.err==='sem destinatários') throw new Error('o Apps Script ainda não tem a versão 4 (análise de causas)');
    throw new Error((j&&j.err)||('HTTP '+r.status));
  },
  /* versão 5 (Segurança): ler um formulário em papel pela fotografia e sugerir medidas para um acidente */
  pedir:async function(o, campo){
    var c=mcfg(); if(!c.scriptUrl||!c.token) throw new Error('Apps Script não configurado (Configuração › Email)');
    var r=await fetch(c.scriptUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(Object.assign({token:c.token},o))});
    var j=null; try{ j=await r.json() }catch(e){}
    if(j&&j.ok&&j[campo]) return j[campo];
    if(j&&j.err==='sem destinatários') throw new Error('o Apps Script ainda não tem a versão mais recente (atualize-o: Configuração › Email)');
    throw new Error((j&&j.err)||('HTTP '+r.status));
  },
  ler:function(formulario, campos, imagem){ return A.mail.pedir({acao:'ler', formulario:formulario, campos:campos, imagem:imagem}, 'campos') },
  acoes:function(caso){ return A.mail.pedir({acao:'acoes', caso:caso}, 'sugestao') }
};
function mailForm(){
  if(!S.admin){ A.toast('Só um editor configura o envio de emails.'); return }
  var c=mcfg();
  A.openForm({title:'Ligação ao Apps Script', intro:'Cole o URL da implementação (termina em <b>/exec</b>) e o mesmo TOKEN que escreveu no script. Fica guardado na base de dados, não no código público.',
    values:{scriptUrl:c.scriptUrl||'', token:c.token||''},
    fields:[{k:'scriptUrl',l:'URL do Apps Script',req:1,full:1,ph:'https://script.google.com/macros/s/…/exec'},{k:'token',l:'Token',req:1,full:1}],
    validate:function(x){ if(!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(x.scriptUrl)) return 'O URL tem de ser do tipo https://script.google.com/macros/s/…/exec'; if(x.token.length<16) return 'Use um token com pelo menos 16 caracteres.' },
    submit:function(x){ return A.put('config','email',Object.assign({},A.clean(c),x)) }});
}
function reqForm(){
  if(!S.admin){ A.toast('Só um editor altera os destinatários.'); return }
  var c=mcfg();
  A.openForm({title:'Requisições de materiais', values:{requisicoes:c.requisicoes||((window.FLOW_CONFIG||{}).requisicoes||{}).email||''},
    fields:[{k:'requisicoes',l:'Destinatário das requisições (comprador)',req:1,full:1,ph:'nome@graphicsleader.pt'}],
    submit:function(x){ return A.put('config','email',Object.assign({},A.clean(c),x)) }});
}
async function verificar(){
  var c=mcfg(), el=$('emV'); if(!c.scriptUrl){ el.textContent='Sem URL configurado.'; return }
  el.textContent='A verificar…';
  try{ var j=await (await fetch(c.scriptUrl)).json(); el.innerHTML=j&&j.ok? '<span style="color:var(--ok)">Ligação OK</span> · '+esc(j.servico||'')+(j.versao>=2?' · versão '+esc(j.versao)+' (anexos e tradução)':' · <span style="color:var(--warn)">versão antiga: atualize o script (anexos e tradução)</span>')+' · quota restante hoje: '+esc(j.restante)+(/PCV/i.test(j.servico||'')?' · <span style="color:var(--warn)">este é o script do PCV, não o do FLOW</span>':'') : '<span style="color:var(--bad)">Resposta inesperada.</span>' }
  catch(e){ el.innerHTML='<span style="color:var(--bad)">Não foi possível contactar o script: '+esc(e.message||e)+'</span>'; return }
  /* token: pedido sem destinatários — com o token certo o script responde "sem destinatários" e não envia nada */
  try{ var k=await (await fetch(c.scriptUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({token:c.token,to:[],subject:'',message:''})})).json(), er=String((k&&k.err)||'');
    el.innerHTML+='<br>'+(/sem destinat/.test(er)? '<span style="color:var(--ok)">Token correto.</span>' :
      /TROCAR|por definir/.test(er)? '<span style="color:var(--bad)">O script implementado ainda tem o TOKEN por definir.</span> No Apps Script: escreva o token na linha const TOKEN › Guardar › Implementar › Gerir implementações › lápis › Versão: Nova versão › Implementar.' :
      /token/.test(er)? '<span style="color:var(--bad)">Token diferente do script.</span> Copie o valor da linha <span class="mono">const TOKEN = \'…\'</span> (sem as aspas) e cole-o em “Alterar ligação”. Se mudou o token no script, implemente uma Nova versão.' :
      '<span style="color:var(--warn)">Resposta do token: '+esc(er||'desconhecida')+'</span>') }
  catch(e){ el.innerHTML+='<br><span style="color:var(--warn)">Não foi possível testar o token.</span>' }
}
function teste(){
  A.openForm({title:'Enviar email de teste', intro:'Envia um email com um pequeno anexo, para confirmar também que o script aceita anexos (necessário para o relatório PDF de qualidade).',
    values:{para:''}, fields:[{k:'para',l:'Para',req:1,full:1,ph:'nome@graphicsleader.pt'}], ok:'Enviar teste', done:'Email de teste enviado.',
    submit:async function(x){
      var b64=btoa(unescape(encodeURIComponent('Teste de anexo do FLOW · '+new Date().toLocaleString('pt-PT'))));
      var j; try{ j=await A.mail.send(x.para,'','[FLOW] Teste de envio de email','Se recebeu este email, o envio automático do FLOW está a funcionar.\n\nEnviado de Configuração › Email.',[{name:'teste-flow.txt',mime:'text/plain',b64:b64}]) }
      catch(e){ throw A.uerr('Falhou: '+(e.message||e)) }
      A.put('config','email',Object.assign({},A.clean(mcfg()),{ultimoTeste:{em:A.nowIso(),para:x.para,anexos:!!j.anexos}})).catch(function(){});
      if(!j.anexos) setTimeout(function(){ A.toast('Email enviado, mas SEM anexo: o script ainda é a versão antiga. Atualize-o.') },300);
    }});
}
A.register('email',{
  html:function(){
    var c=mcfg(), ok=A.mail.ok(), rq=A.cfg('relqualidade')||{}, rp=A.cfg('relproducao')||{}, t=c.ultimoTeste;
    var pill=function(b,s,n){ return '<span class="pill '+(b?'ok':'warn')+'">'+(b?s:n)+'</span>' };
    var svc=[
      {id:'rq',n:'Requisições de materiais',d:'Email ao comprador com as linhas para o SAP.',to:c.requisicoes||'',ed:S.admin},
      {id:'rel',n:'Relatório de qualidade FII / FIQ (PDF)',d:'Mailing list do PDF de indicadores.'+(rq.lista&&rq.auto!==false?' Envio automático ao gerar.':''),to:[rq.lista,rq.cc&&'cc: '+rq.cc].filter(Boolean).join(' · '),ed:S.admin||A.can('qualidade')},
      {id:'prod',n:'Indicadores de produção (PDF)',d:'Mailing list do PDF de produção (Indicadores › PDF de produção).'+(rp.lista&&rp.auto!==false?' Envio marcado por defeito ao gerar.':''),to:[rp.lista,rp.cc&&'cc: '+rp.cc].filter(Boolean).join(' · '),ed:S.admin||A.can('producao')||(A.NIVEL_R[S.nivel]||0)>=2&&S.nivel!=='diretor'}
    ];
    return A.head({c:C,mod:'Configuração',title:'Email',p:'Envio automático de emails de todo o FLOW, por um Google Apps Script. Uma única ligação serve todos os serviços; cada serviço tem os seus destinatários.'})+
      (S.admin?'':'<div class="banner">Só os editores da app alteram a ligação.</div>')+
      '<div class="grid2"><div class="panel"><div class="ph"><h2>Ligação</h2>'+pill(ok,'Configurado','Por configurar')+'</div>'+
        '<dl class="detail"><div><dt>URL do Apps Script</dt><dd class="mono small" style="word-break:break-all">'+esc(c.scriptUrl||'–')+'</dd></div><div><dt>Token</dt><dd>'+(c.token?'definido (oculto)':'–')+'</dd></div>'+
        '<div><dt>Último teste</dt><dd>'+(t? esc(new Date(t.em).toLocaleString('pt-PT'))+' → '+esc(t.para)+(t.anexos?' · com anexo':' · <span style="color:var(--warn)">sem anexo (script antigo)</span>') : '–')+'</dd></div></dl>'+
        '<p id="emV" class="small muted" style="margin:8px 0"></p>'+
        '<div style="display:flex;gap:8px;flex-wrap:wrap">'+(S.admin?'<button class="btn primary" id="emCfg">'+(ok?'Alterar ligação':'Configurar ligação')+'</button>':'')+(ok?'<button class="btn" id="emVer">Verificar ligação</button><button class="btn" id="emTst">Enviar email de teste</button>':'')+'</div></div>'+
      '<div class="panel"><h2 style="margin-bottom:8px">Instalação (uma vez, ~5 min)</h2><ol style="margin:0;padding-left:20px;display:grid;gap:6px">'+
        '<li>Com a conta Google que vai enviar, abra <a href="https://script.google.com" target="_blank" rel="noopener">script.google.com</a> › <b>Novo projeto</b>, com o nome <b>FLOW Email</b>. Não altere o projeto do PCV.</li>'+
        '<li>Apague o que lá está e cole o ficheiro <a href="'+SCRIPT_GH+'" target="_blank" rel="noopener">scripts/email-apps-script.gs</a> (botão “Copy raw file”).</li>'+
        '<li>Na linha <span class="mono">const TOKEN</span>, troque <span class="mono">TROCAR_POR_UM_CODIGO_SECRETO</span> por um código seu (30 letras e números ao acaso). Guarde.</li>'+
        '<li>Escolha a função <b>teste</b> › <b>Executar</b> › autorize com a conta Google.</li>'+
        '<li><b>Implementar › Nova implementação</b> › tipo <b>Aplicação Web</b> · Executar como: <b>Eu</b> · Quem tem acesso: <b>Qualquer pessoa</b> › Implementar. Copie o URL (termina em /exec).</li>'+
        '<li>Aqui: <b>Configurar ligação</b> › cole o URL e o mesmo token › <b>Enviar email de teste</b>.</li></ol>'+
        '<p class="small muted" style="margin:10px 0 0">Para atualizar o script mais tarde: colar a versão nova › Guardar › Implementar › Gerir implementações › lápis › Versão: <b>Nova versão</b>. O URL mantém-se. Só envia para @graphicsleader.pt, @hinojosa.com e @hinojosagroup.com.</p></div></div>'+
      '<div class="panel" style="margin-top:14px"><h2 style="margin-bottom:8px">Destinatários por serviço</h2>'+
        A.table(svc,[{l:'Serviço',v:function(x){return '<b>'+esc(x.n)+'</b><div class="small muted">'+esc(x.d)+'</div>'}},{l:'Destinatários',v:function(x){return x.to?esc(x.to):'<span class="muted">por definir</span>'}},
          {l:'',v:function(x){return x.ed?'<button class="btn sm" data-svc="'+x.id+'">Alterar</button>':''}}])+'</div>';
  },
  bind:function(r){
    if($('emCfg')) $('emCfg').onclick=mailForm; if($('emVer')) $('emVer').onclick=verificar; if($('emTst')) $('emTst').onclick=teste;
    r.querySelectorAll('[data-svc]').forEach(function(b){ b.onclick=function(){ if(b.dataset.svc==='rq') reqForm(); else if(b.dataset.svc==='prod'){ if(window.KPI&&KPI.listaForm) KPI.listaForm(A.render) } else if(window.Q2&&Q2.listaForm) Q2.listaForm() } });
  }
});
})();
