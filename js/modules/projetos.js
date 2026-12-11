/* Projetos: todos os PDCA de projeto no mesmo sítio (pedido do João, 11/12/2026), para deixar de haver um Excel por projeto.
   #projetos: um botão por projeto, as minhas ações em aberto e "+ Novo projeto".
   #projeto-<id>: o PDCA do projeto (Planear · Executar · Verificar · Agir) com notas e ações por fase, gráfico de Gantt das ações,
   documentos (propostas, imagens, esquemas: links, de preferência para a pasta do projeto no SharePoint/OneDrive) e o link da pasta.
   Coleções: proj (um documento por projeto) e proj_acoes (uma ação por documento, campo proj = id do projeto).
   Sino: cada responsável vê as suas ações em atraso e as que acabam nos próximos 7 dias (A.alertasExtra).
   Os ficheiros não se guardam no FLOW (o site é público): ficam na pasta do projeto e aqui só o link. */
(function(){
var A=App, S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, fdate=A.fdate, C='var(--c-proj)', MOD='Projetos';
var FASES=[['P','Planear','Problema, objetivo, causas e plano'],['D','Executar','Pôr o plano em prática'],['C','Verificar','Medir os resultados face ao objetivo'],['A','Agir','Normalizar o que resultou ou corrigir']];
var COR={P:'var(--s1)', D:'var(--s3)', C:'var(--s7)', A:'var(--s4)'};
var ESTADOS=['Em curso','Em pausa','Concluído','Cancelado'], EST_AC=['Por fazer','Em curso','Feita'];
var DOCS=['Proposta','Imagem','Esquema','Documento','Apresentação','Folha de cálculo'];

/* ---------- utilidades ---------- */
function eu(){ return S.names[S.uid]||'' }
function users(){ return A.list('utilizadores').filter(function(u){ return u.email && u.nivel && u.nivel!=='pendente' && u.nivel!=='posto' }).sort(function(a,b){ return String(a.nome||a.email).localeCompare(String(b.nome||b.email)) }) }
function nomeU(u){ return u? (u.nome||String(u.email).split('@')[0]) : '' }
/* nomes com espaços (A.norm tira-os): «João Campos» encontra-se em «Jorge Guedes / João Pedro Campos» pelo primeiro e último nome */
function nrm(s){ return ' '+String(s==null?'':s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim()+' ' }
function temNome(txt, nome){ if(!txt||!nome) return false; var p=nrm(nome).trim().split(' ').filter(Boolean); if(!p.length) return false;
  /* cada pessoa da lista à parte ("Jorge Guedes / João Campos"), para o nome de uma não se juntar ao apelido de outra */
  return String(txt).split(/[\/,;+&]/).some(function(x){ var t=nrm(x); return t.indexOf(' '+p.join(' ')+' ')>=0 || (p.length>1 && t.indexOf(' '+p[0]+' ')>=0 && t.indexOf(' '+p[p.length-1]+' ')>=0) }) }
function uidsDe(txt){ return users().filter(function(u){ return temNome(txt, u.nome) }).map(function(u){ return u.id }) }
function minha(a){ return (a.respUids||[]).indexOf(S.uid)>=0 || temNome(a.responsavel, eu()) }
function escreve(){ return !!S.db && S.nivel!=='diretor' }
function projetos(){ return A.list('proj') }
function acoes(pid){ return A.list('proj_acoes').filter(function(a){ return !pid || a.proj===pid }) }
function aberta(a){ return a.estado!=='Feita' }
function atrasada(a){ return aberta(a) && a.fim && a.fim<A.today() }
function link(id){ return '#projeto-'+encodeURIComponent(id) }
function faseNome(f){ var x=FASES.filter(function(y){ return y[0]===f })[0]; return x? x[1] : '' }
function urlOk(u){ return /^https?:\/\//i.test(String(u||'').trim()) }
function eImagem(d){ return d.tipo==='Imagem' || /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(d.url||'') }
function datalist(box){ var dl=document.createElement('datalist'); dl.id='pjUsers'; dl.innerHTML=users().map(function(u){ return '<option value="'+esc(nomeU(u))+'">' }).join(''); box.appendChild(dl) }
function progresso(L){ return L.length? L.filter(function(a){ return !aberta(a) }).length/L.length : 0 }

/* ---------- formulários ---------- */
function projForm(p){
  var edit=!!(p&&p.id), x=Object.assign({estado:'Em curso', fase:'P', inicio:A.today(), dono:eu()}, p||{});
  A.openForm({title:edit? 'Editar projeto' : 'Novo projeto', values:x,
    intro:'A pasta do projeto (SharePoint ou OneDrive) guarda os ficheiros; no FLOW ficam o PDCA, as ações, o Gantt e os links.',
    fields:[{k:'nome',l:'Nome do projeto',req:1,full:1},{k:'objetivo',l:'Objetivo',t:'textarea',rows:2,full:1,ph:'O que queremos conseguir e como o medimos'},
      {k:'dono',l:'Responsável do projeto',req:1,list:'pjUsers'},{k:'equipa',l:'Equipa',list:'pjUsers',help:'Nomes separados por " / "'},
      {k:'area',l:'Área',t:'select',o:A.SETORES},{k:'estado',l:'Estado',t:'select',o:ESTADOS,req:1},
      {k:'inicio',l:'Início',t:'date',req:1},{k:'fim',l:'Fim previsto',t:'date'},
      {k:'fase',l:'Fase atual do PDCA',t:'select',o:FASES.map(function(f){ return [f[0], f[0]+' · '+f[1]] }),req:1},
      {k:'pasta',l:'Pasta do projeto (link)',t:'url',full:1,ph:'https://…sharepoint.com/…',help:'Onde ficam propostas, imagens, esquemas e Excel do projeto'}],
    after:datalist,
    validate:function(v){ if(v.pasta && !urlOk(v.pasta)) return 'O link da pasta tem de começar por https://'; if(v.fim && v.inicio && v.fim<v.inicio) return 'O fim não pode ser antes do início.' },
    del: edit && (S.admin || S.nivel==='master' || S.nivel==='gestor')? function(){ return A.del('proj', x.id).then(function(){ location.hash='#projetos' }) } : null,
    submit:function(v){ var o=Object.assign({}, A.clean(x), v, {donoUids:uidsDe(v.dono)});
      return edit? A.put('proj', x.id, o) : A.add('proj', Object.assign(o, {notas:{}, docs:[]})).then(function(id){ if(id) location.hash=link(id) }) } });
}
function acaoForm(pid, a, fase){
  var edit=!!(a&&a.id), p=A.get('proj', pid)||{}, x=Object.assign({fase:fase||p.fase||'P', estado:'Por fazer', inicio:A.today()}, a||{});
  A.openForm({title:edit? 'Ação do projeto' : 'Nova ação', values:x, intro:esc(p.nome||''),
    fields:[{k:'acao',l:'Ação',t:'textarea',rows:2,req:1},
      {k:'fase',l:'Fase',t:'select',o:FASES.map(function(f){ return [f[0], f[0]+' · '+f[1]] }),req:1},{k:'estado',l:'Estado',t:'select',o:EST_AC,req:1},
      {k:'responsavel',l:'Responsável',req:1,list:'pjUsers',help:'Recebe o aviso no sino do FLOW'},{k:'inicio',l:'Início',t:'date',req:1},{k:'fim',l:'Prazo',t:'date',req:1},
      {k:'obs',l:'Notas',t:'textarea',rows:2}],
    after:datalist,
    validate:function(v){ if(v.fim<v.inicio) return 'O prazo não pode ser antes do início.' },
    del: edit? function(){ return A.del('proj_acoes', x.id) } : null,
    submit:function(v){ var o=Object.assign({}, A.clean(x), v, {proj:pid, respUids:uidsDe(v.responsavel)});
      if(v.estado==='Feita' && x.estado!=='Feita') o.feitaEm=A.today(); if(v.estado!=='Feita') delete o.feitaEm;
      return edit? A.put('proj_acoes', x.id, o) : A.add('proj_acoes', o) } });
}
function notaForm(p, f){
  A.openForm({title:f+' · '+faseNome(f), values:{t:(p.notas||{})[f]||''}, intro:esc(FASES.filter(function(y){ return y[0]===f })[0][2]),
    fields:[{k:'t',l:'Notas desta fase',t:'textarea',rows:8,full:1,ph:'Ex.: análise de causas, resultados medidos, decisão tomada…'}],
    submit:function(v){ var n=Object.assign({}, p.notas||{}); n[f]=v.t; return A.put('proj', p.id, Object.assign({}, A.clean(p), {notas:n})) } });
}
function docForm(p, i){
  var edit=i!=null, d=edit? p.docs[i] : {tipo:'Proposta'};
  A.openForm({title:edit? 'Documento' : 'Acrescentar documento', values:d,
    intro:'Ponha o ficheiro na pasta do projeto e cole aqui o link. As imagens com link direto aparecem em miniatura.',
    fields:[{k:'titulo',l:'Título',req:1,full:1},{k:'tipo',l:'Tipo',t:'select',o:DOCS,req:1},{k:'fase',l:'Fase',t:'select',o:FASES.map(function(f){ return [f[0], f[0]+' · '+f[1]] })},
      {k:'url',l:'Link',t:'url',req:1,full:1,ph:'https://…'}],
    validate:function(v){ if(!urlOk(v.url)) return 'O link tem de começar por https://' },
    del: edit? function(){ var L=p.docs.slice(); L.splice(i,1); return A.put('proj', p.id, Object.assign({}, A.clean(p), {docs:L})) } : null,
    submit:function(v){ var L=(p.docs||[]).slice(), o=Object.assign({}, d, v, {em:d.em||A.nowIso(), por:d.por||eu()}); if(edit) L[i]=o; else L.push(o);
      return A.put('proj', p.id, Object.assign({}, A.clean(p), {docs:L})) } });
}

/* ---------- peças ---------- */
function nAc(n){ return n+(n===1?' ação':' ações') }
function pdcaMini(cur){ return '<span class="pj-mini">'+FASES.map(function(f){ return '<i class="'+(f[0]===cur?'on':'')+'" style="--f:'+COR[f[0]]+'">'+f[0]+'</i>' }).join('')+'</span>' }
function barra(v){ return '<div class="pj-bar"><i style="width:'+Math.round(v*100)+'%"></i></div>' }
function acaoLinha(a){ return '<div class="pj-ac'+(atrasada(a)?' late':'')+(aberta(a)?'':' done')+'" data-ac="'+esc(a.id)+'" tabindex="0">'+
    (escreve()? '<button class="pj-ck'+(aberta(a)?'':' on')+'" data-feita="'+esc(a.id)+'" title="'+(aberta(a)?'Marcar como feita':'Reabrir')+'">'+(aberta(a)?'':'✓')+'</button>' : '')+
    '<div><div>'+esc(a.acao)+'</div><div class="small muted">'+esc(a.responsavel||'–')+' · '+(a.fim? (atrasada(a)? '<b style="color:var(--bad)">atrasada · prazo '+fdate(a.fim)+'</b>' : 'prazo '+fdate(a.fim)) : 'sem prazo')+(a.estado==='Em curso'?' · em curso':'')+'</div></div></div>' }

/* Gantt: uma linha por ação, pela ordem das fases e do início. Escala: do início ao fim do projeto (alargada às ações), com os meses e a linha de hoje. */
function gantt(p, L){
  L=L.filter(function(a){ return a.inicio || a.fim }); if(!L.length) return '<div class="empty">Sem ações com datas. Acrescente ações com início e prazo para ver o Gantt.</div>';
  var ini=[p.inicio].concat(L.map(function(a){ return a.inicio||a.fim })).filter(Boolean).sort()[0], fim=[p.fim||ini].concat(L.map(function(a){ return a.fim||a.inicio })).filter(Boolean).sort().pop();
  var t0=Date.parse(ini), t1=Date.parse(fim)+864e5, span=Math.max(864e5, t1-t0), pos=function(d){ return Math.max(0, Math.min(100, (Date.parse(d)-t0)/span*100)) };
  var meses=[], d=new Date(t0); d.setDate(1); if(d.getTime()<t0) d.setMonth(d.getMonth()+1);
  while(d.getTime()<t1 && meses.length<36){ meses.push('<span style="left:'+pos(d.toISOString().slice(0,10)).toFixed(2)+'%">'+d.toLocaleDateString('pt-PT',{month:'short', year:'2-digit'})+'</span>'); d.setMonth(d.getMonth()+1) }
  var hoje=A.today(), lh=hoje>=ini && hoje<=fim? '<b class="pj-hoje" style="left:'+pos(hoje).toFixed(2)+'%" title="Hoje"></b>' : '';
  var ord=L.slice().sort(function(a,b){ var fa='PDCA'.indexOf(a.fase), fb='PDCA'.indexOf(b.fase); return fa!==fb? fa-fb : String(a.inicio||'').localeCompare(String(b.inicio||'')) });
  return '<div class="pj-g"><div class="pj-gr pj-gh"><div></div><div class="pj-gt">'+meses.join('')+lh+'</div></div>'+ord.map(function(a){ var s=a.inicio||a.fim, e=a.fim||a.inicio, l=pos(s), w=Math.max(0.8, pos(new Date(Date.parse(e)+864e5).toISOString().slice(0,10))-l);
    return '<div class="pj-gr" data-ac="'+esc(a.id)+'" tabindex="0"><div class="pj-gl"><b style="color:'+COR[a.fase]+'">'+esc(a.fase)+'</b> '+esc(a.acao)+'<small>'+esc(a.responsavel||'')+'</small></div>'+
      '<div class="pj-gt">'+lh+'<i class="'+(atrasada(a)?'late':'')+(aberta(a)?'':' done')+'" style="left:'+l.toFixed(2)+'%;width:'+w.toFixed(2)+'%;background:'+COR[a.fase]+'" title="'+esc(a.acao+' · '+fdate(s)+' → '+fdate(e)+' · '+(a.estado||''))+'"></i></div></div>' }).join('')+'</div>';
}

/* ---------- vista: lista de projetos ---------- */
A.register('projetos',{
  html:function(){
    var est=A.tab('pjEst','Em curso'), P=projetos().filter(function(p){ return est==='todos' || (est==='meus'? (p.donoUids||[]).indexOf(S.uid)>=0 || temNome(p.dono, eu()) || temNome(p.equipa, eu()) || acoes(p.id).some(minha) : (p.estado||'Em curso')===est) })
      .sort(function(a,b){ return String(a.nome).localeCompare(String(b.nome)) });
    var meus=acoes().filter(function(a){ return aberta(a) && minha(a) }).sort(A.by('fim'));
    var tiles=P.map(function(p){ var L=acoes(p.id), at=L.filter(atrasada).length, pr=progresso(L);
      return '<a class="tile pj-tile" href="'+link(p.id)+'" style="--c:'+COR[p.fase||'P']+'"><div class="pj-tt">'+pdcaMini(p.fase||'P')+(p.estado&&p.estado!=='Em curso'?'<span class="pill mute">'+esc(p.estado)+'</span>':'')+'</div>'+
        '<b>'+esc(p.nome)+'</b><span class="small muted">'+esc([p.dono, p.area].filter(Boolean).join(' · '))+'</span>'+barra(pr)+
        '<span class="small">'+nAc(L.length)+' · '+Math.round(pr*100)+'% feitas'+(at?' · <span class="pj-late">'+at+' atrasada'+(at>1?'s':'')+'</span>':'')+(p.fim?' · fim '+fdate(p.fim):'')+'</span></a>' }).join('');
    return A.head({c:C, mod:MOD, title:'Projetos', p:'Todos os PDCA de projeto no mesmo sítio: plano, ações, Gantt, documentos e a pasta de cada projeto.',
        acts:escreve()? '<button class="btn primary" id="pjNovo">+ Novo projeto</button>' : ''})+
      A.tabs('pjEst',[['Em curso','Em curso'],['meus','Os meus'],['Concluído','Concluídos'],['todos','Todos']], est)+
      (meus.length? '<div class="panel" style="margin-bottom:14px"><h2>As minhas ações em aberto</h2>'+meus.map(function(a){ var p=A.get('proj', a.proj)||{};
        return '<a class="pj-minha" href="'+link(a.proj)+'"><span class="pill'+(atrasada(a)?' bad':' mute')+'">'+(a.fim? fdate(a.fim) : 'sem prazo')+'</span> <b>'+esc(p.nome||'Projeto')+'</b> · '+esc(a.acao)+'</a>' }).join('')+'</div>' : '')+
      (P.length? '<div class="tiles">'+tiles+'</div>' : '<div class="panel empty">Ainda não há projetos '+(est==='todos'?'':'nesta lista')+'. '+(escreve()?'Carregue em “+ Novo projeto”.':'')+'</div>');
  },
  bind:function(r){ if($('pjNovo')) $('pjNovo').onclick=function(){ projForm(null) } }
});

/* ---------- vista: um projeto ---------- */
A.registerPrefix('projeto-',{
  html:function(){
    var p=A.get('proj', A.routeArg());
    if(!p) return A.head({c:C, mod:MOD, title:'Projeto', acts:'<a class="btn ghost" href="#projetos">Todos os projetos</a>'})+'<div class="panel empty">Projeto não encontrado (ou ainda a carregar).</div>';
    var L=acoes(p.id), at=L.filter(atrasada).length, pr=progresso(L), ed=escreve(), docs=p.docs||[];
    var acts='<a class="btn ghost" href="#projetos">Todos os projetos</a>'+(urlOk(p.pasta)? '<a class="btn" href="'+esc(p.pasta)+'" target="_blank" rel="noopener">Pasta do projeto ↗</a>' : '')+(ed? '<button class="btn" id="pjEd">Editar</button><button class="btn primary" id="pjAc">+ Ação</button>' : '');
    var pdca='<div class="pj-pdca">'+FASES.map(function(f){ var La=L.filter(function(a){ return a.fase===f[0] }).sort(A.by('fim')), nota=(p.notas||{})[f[0]]||'';
      return '<div class="pj-f'+(p.fase===f[0]?' on':'')+'" style="--f:'+COR[f[0]]+'"><div class="pj-fh"><b>'+f[0]+'</b><span>'+esc(f[1])+'</span>'+(p.fase===f[0]?'<em>fase atual</em>':'')+'</div>'+
        '<div class="pj-nota'+(nota?'':' vazia')+'"'+(ed?' data-nota="'+f[0]+'" role="button" tabindex="0" title="Editar as notas desta fase"':'')+'>'+(nota? esc(nota).replace(/\n/g,'<br>') : esc(f[2])+(ed?' · <u>escrever notas</u>':''))+'</div>'+
        '<div class="small muted" style="margin:6px 0 2px">'+nAc(La.length)+(La.length? ' · '+Math.round(progresso(La)*100)+'% feitas' : '')+'</div>'+
        La.map(acaoLinha).join('')+(ed? '<button class="btn ghost pj-add" data-addf="'+f[0]+'">+ ação em '+esc(f[1])+'</button>' : '')+'</div>' }).join('')+'</div>';
    var docHtml=docs.length? '<div class="pj-docs">'+docs.map(function(d,i){ var img=eImagem(d);
        return '<div class="pj-doc">'+(img? '<a href="'+esc(d.url)+'" target="_blank" rel="noopener" class="pj-th"><img src="'+esc(d.url)+'" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add(\'sem\');this.remove()"></a>' : '')+
          '<div><a href="'+esc(d.url)+'" target="_blank" rel="noopener"><b>'+esc(d.titulo)+'</b> ↗</a><div class="small muted"><span class="pill mute">'+esc(d.tipo||'Documento')+'</span>'+(d.fase?' '+esc(d.fase+' · '+faseNome(d.fase)):'')+(d.por?' · '+esc(d.por):'')+'</div></div>'+
          (ed? '<button class="btn ghost" data-doc="'+i+'" title="Editar">editar</button>' : '')+'</div>' }).join('')+'</div>'
      : '<div class="empty">Sem documentos. Ponha propostas, imagens e esquemas na pasta do projeto e acrescente aqui o link.</div>';
    return A.head({c:C, mod:MOD, title:p.nome, p:esc([p.dono? 'Responsável: '+p.dono : '', p.equipa? 'Equipa: '+p.equipa : '', p.area].filter(Boolean).join(' · ')), acts:acts})+
      (p.objetivo? '<div class="panel" style="margin-bottom:14px"><b>Objetivo.</b> '+esc(p.objetivo)+'</div>' : '')+
      A.kpis([{v:'<em style="font-style:normal;color:'+COR[p.fase||'P']+'">'+esc((p.fase||'P')+' · '+faseNome(p.fase||'P'))+'</em>', l:'Fase atual'},{v:Math.round(pr*100)+'%', l:'Ações feitas', s:nAc(L.length)},{v:at, l:'Ações atrasadas', cls:at?'bad':''},
        {v:p.fim? fdate(p.fim) : '–', l:'Fim previsto', s:p.inicio? 'início '+fdate(p.inicio) : '', cls:p.fim && p.fim<A.today() && p.estado==='Em curso'? 'warn' : ''},{v:esc(p.estado||'Em curso'), l:'Estado'}])+
      pdca+
      '<div class="panel" style="margin-top:14px"><h2>Gantt</h2>'+gantt(p, L)+'</div>'+
      '<div class="panel" style="margin-top:14px"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2 style="margin:0">Documentos</h2>'+(ed? '<button class="btn" id="pjDoc">+ Documento</button>' : '')+'</div>'+docHtml+'</div>';
  },
  bind:function(r){ var p=A.get('proj', A.routeArg()); if(!p) return;
    if($('pjEd')) $('pjEd').onclick=function(){ projForm(p) };
    if($('pjAc')) $('pjAc').onclick=function(){ acaoForm(p.id, null) };
    if($('pjDoc')) $('pjDoc').onclick=function(){ docForm(p, null) };
    r.querySelectorAll('[data-addf]').forEach(function(b){ b.onclick=function(){ acaoForm(p.id, null, b.dataset.addf) } });
    r.querySelectorAll('[data-nota]').forEach(function(b){ var go=function(){ notaForm(p, b.dataset.nota) }; b.onclick=go; b.onkeydown=function(e){ if(e.key==='Enter') go() } });
    r.querySelectorAll('[data-doc]').forEach(function(b){ b.onclick=function(){ docForm(p, +b.dataset.doc) } });
    r.querySelectorAll('[data-ac]').forEach(function(el){ var go=function(){ var a=A.get('proj_acoes', el.dataset.ac); if(a && escreve()) acaoForm(p.id, a) }; el.onclick=go; el.onkeydown=function(e){ if(e.key==='Enter') go() } });
    r.querySelectorAll('[data-feita]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); var a=A.get('proj_acoes', b.dataset.feita); if(!a) return; var o=Object.assign({}, A.clean(a));
      if(aberta(a)){ o.estado='Feita'; o.feitaEm=A.today() } else { o.estado='Em curso'; delete o.feitaEm }
      A.put('proj_acoes', a.id, o).catch(function(){ A.toast('Não foi possível guardar.') }) } });
  }
});

/* ---------- sino: as minhas ações de projeto ---------- */
var alx0=A.alertasExtra;
A.alertasExtra=function(add){ if(alx0) alx0(add); if(!S.uid) return;
  var mine=acoes().filter(function(a){ return aberta(a) && minha(a) }), at=mine.filter(atrasada), br=mine.filter(function(a){ return !atrasada(a) && a.fim && A.days(A.today(), a.fim)<=7 });
  var nome=function(a){ var p=A.get('proj', a.proj); return p? p.nome : 'projeto' };
  if(at.length>5) add('bad','Projetos',at.length+' ações de projeto a seu cargo com o prazo ultrapassado','#projetos','pj|at|'+at.length);
  else at.forEach(function(a){ add('bad','Projetos','Ação atrasada em «'+nome(a)+'» (prazo '+fdate(a.fim)+'): '+String(a.acao).slice(0,80), link(a.proj), 'pj|'+a.id+'|'+a.fim) });
  if(br.length) add('warn','Projetos',br.length+' ações de projeto a seu cargo com prazo nos próximos 7 dias','#projetos','pj|br|'+br.length);
};

window.Projetos={projetos:projetos, acoes:acoes, atrasada:atrasada, FASES:FASES};
})();
