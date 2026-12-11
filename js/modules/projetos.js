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
    submit:function(v){ var o=Object.assign({}, A.clean(x), v, {donoUids:uidsDe(v.dono), editado:true});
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
    submit:function(v){ var o=Object.assign({}, A.clean(x), v, {proj:pid, respUids:uidsDe(v.responsavel), editado:true});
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

/* ---------- importar PDCA existentes (Excel) ----------
   Um ou vários ficheiros. Em cada folha procura a linha de cabeçalhos com a coluna da ação (Ação, Acción, Action, Tarefa, Medida…)
   e lê responsável, início, prazo, estado, fase e observações. Projeto de cada ação: a coluna "Projeto", se existir; senão o campo
   "Projeto:" escrito por cima da tabela; senão o nome do ficheiro (ou ficheiro · folha, quando há várias folhas com ações).
   Os ids são fixos (ficheiro + folha + linha): importar de novo atualiza, mas o que foi alterado no FLOW (editado) fica como está. */
function xdata(v){ if(v instanceof Date) return isNaN(v)? '' : v.getFullYear()+'-'+('0'+(v.getMonth()+1)).slice(-2)+'-'+('0'+v.getDate()).slice(-2);   /* data local: toISOString recuava um dia no horário de verão */ if(typeof v==='number' && v>20000 && v<80000) return new Date(Math.round((v-25569)*864e5)).toISOString().slice(0,10);
  var t=String(v||'').trim(), m=/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/.exec(t); if(m) return (m[3].length===2?'20'+m[3]:m[3])+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[1]).slice(-2); m=/^(\d{4})-(\d{2})-(\d{2})/.exec(t); return m? m[0] : '' }
var CAB={acao:/^(acao|acoes|accion|acciones|action|actions|tarefa|tarefas|medida|medidas|atividade|actividad|o que|what)/, resp:/^(responsavel|responsaveis|responsable|resp|owner|quem|who|lider)/,
  ini:/^(data (de )?inicio|inicio|fecha inicio|start|data abertura|abertura)/, fim:/^(prazo|data (de )?fim|fim|data limite|fecha (tope|fin|limite)|deadline|due|quando|when|data prevista|previsto)/,
  est:/^(estado|status|situacao|estado da acao|concluido|realizado|feito)/, pct:/^(%|percent|avanco|progresso|realizacao|% realiz)/, fase:/^(fase|etapa|pdca|phase|step)/,
  proj:/^(projeto|projecto|proyecto|project|nome do projeto)$/, obs:/^(obs|observ|comentario|notas|notes|evidencia)/, feita:/^(data (de )?(conclusao|fecho|realizacao)|fecha (cierre|realiz)|closed)/};
function nCab(x){ return String(x==null?'':x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9% ]+/g,' ').replace(/\s+/g,' ').trim() }
function faseDe(v){ var t=nCab(v); if(!t) return ''; if(/^p\b|plan/.test(t)) return 'P'; if(/^d\b|^do\b|exec|implement|fazer|hacer/.test(t)) return 'D'; if(/^c\b|check|verif|control|compro/.test(t)) return 'C'; if(/^a\b|^act|agir|actuar|normaliz|padron|estandar/.test(t)) return 'A'; return '' }
function estadoDe(v, pct, feita){ var t=nCab(v), n=typeof pct==='number'? (pct<=1? pct*100 : pct) : parseFloat(String(pct||'').replace(',','.'));
  if(/feit|realiz|conclu|fechad|cerrad|termin|done|closed|complet|^ok$|^sim$|^si$|^x$/.test(t) || n>=100 || feita) return 'Feita';
  if(/curso|andamento|inici|progress|parcial|ongoing|proceso/.test(t) || n>0) return 'Em curso'; return 'Por fazer' }
function lerFolha(aoa){ var h=-1, c={};
  for(var i=0;i<Math.min(60,aoa.length);i++){ var n=(aoa[i]||[]).map(nCab); if(n.some(function(x){ return CAB.acao.test(x) }) && n.filter(Boolean).length>=2){ h=i; n.forEach(function(x,j){ if(x && c[x]==null) c[x]=j }); break } }
  if(h<0) return null;
  var col=function(re){ var k=Object.keys(c).filter(function(x){ return re.test(x) })[0]; return k==null? -1 : c[k] }, K={}; Object.keys(CAB).forEach(function(k){ K[k]=col(CAB[k]) });
  /* campos escritos por cima da tabela: "Projeto: …", "Objetivo: …", "Responsável: …" (no mesmo campo ou na célula ao lado) */
  var topo={}; for(var r=0;r<h;r++) (aoa[r]||[]).forEach(function(v, j){ var t=String(v||''), m=/^\s*([^:]{3,30}):\s*(.*)$/.exec(t), k=nCab(m? m[1] : t), val=m && m[2].trim()? m[2].trim() : String((aoa[r]||[])[j+1]||'').trim(); if(!val) return;
    if(/^(projeto|projecto|proyecto|project|nome do projeto|titulo)$/.test(k) && !topo.nome) topo.nome=val; else if(/^(objetivo|objectivo|objective|meta)$/.test(k) && !topo.objetivo) topo.objetivo=val;
    else if(/^(responsavel|lider|lider do projeto|owner|dono)/.test(k) && !topo.dono) topo.dono=val; else if(/^(equipa|equipo|team)$/.test(k) && !topo.equipa) topo.equipa=val; else if(/^(area|setor|seccao)$/.test(k) && !topo.area) topo.area=val });
  var g=function(a,k){ return K[k]<0? '' : a[K[k]] }, s=function(a,k){ var v=g(a,k); return String(v==null?'':v).replace(/\s+/g,' ').trim() }, L=[];
  for(var r2=h+1;r2<aoa.length;r2++){ var a=aoa[r2]||[], ac=s(a,'acao'); if(!ac || ac.length<3) continue; var fd=xdata(g(a,'feita'));
    L.push({linha:r2+1, acao:ac, responsavel:s(a,'resp'), inicio:xdata(g(a,'ini')), fim:xdata(g(a,'fim')), estado:estadoDe(g(a,'est'), g(a,'pct'), fd), fase:faseDe(g(a,'fase')), proj:s(a,'proj'), obs:s(a,'obs'), feitaEm:fd}) }
  return {L:L, topo:topo, cols:Object.keys(K).filter(function(k){ return K[k]>=0 })} }
function importarForm(){
  var G=null;
  A.showModal('<h2>Importar PDCA existentes</h2><p class="muted" style="margin:0">Escolha um ou vários Excel de PDCA. Em cada folha procuro a tabela de ações (coluna Ação / Acción / Tarefa / Medida) e leio responsável, início, prazo, estado, fase e observações. Cada ficheiro passa a um projeto, ou vários se houver uma coluna “Projeto”. Pode importar de novo: as ações alteradas no FLOW ficam como estão.</p>'+
    '<label class="fld">Ficheiros Excel<input type="file" id="pmF" accept=".xlsx,.xls,.xlsm,.csv" multiple></label><div id="pmL" class="small"></div>'+
    '<div class="foot"><span class="err" id="pmE"></span><button class="btn" id="pmX">Fechar</button><button class="btn primary" id="pmOk" disabled>Importar</button></div>',
  function(){ $('pmX').onclick=A.closeModal;
    $('pmF').onchange=async function(e){ var fs=[].slice.call(e.target.files||[]); if(!fs.length) return; $('pmL').textContent='A ler…'; G={};
      try{ await A.loadX() }catch(err){ $('pmL').textContent='Não foi possível carregar o leitor de Excel.'; return }
      for(var i=0;i<fs.length;i++){ var f=fs[i], base=f.name.replace(/\.[^.]+$/,''), wb;
        try{ wb=XLSX.read(await f.arrayBuffer(),{type:'array', cellDates:true}) }catch(err){ G['erro|'+f.name]={erro:'Não foi possível ler '+f.name}; continue }
        var folhas=wb.SheetNames.map(function(n){ return {n:n, x:lerFolha(XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:true,defval:''}))} }).filter(function(y){ return y.x && y.x.L.length });
        if(!folhas.length){ G['erro|'+f.name]={erro:f.name+': não encontrei uma tabela com a coluna da ação.'}; continue }
        folhas.forEach(function(y){ y.x.L.forEach(function(a){ var nome=a.proj || y.x.topo.nome || (folhas.length>1? base+' · '+y.n : base), k=A.norm(nome);
          var gr=G[k]=G[k]||{nome:nome, topo:{}, L:[], fontes:{}}; Object.keys(y.x.topo).forEach(function(t){ if(!gr.topo[t]) gr.topo[t]=y.x.topo[t] }); gr.fontes[f.name+' · '+y.n]=1;
          a.id=A.idKey('imp_'+A.norm(base)+'_'+A.norm(y.n)+'_'+a.linha); gr.L.push(a) }) }) }
      var grupos=Object.keys(G).filter(function(k){ return !G[k].erro }), erros=Object.keys(G).filter(function(k){ return G[k].erro }).map(function(k){ return G[k].erro });
      var ops=projetos().slice().sort(function(a,b){ return String(a.nome).localeCompare(String(b.nome)) });
      $('pmL').innerHTML=(grupos.length? '<table class="t"><thead><tr><th>Projeto</th><th class="n">Ações</th><th>Importar para</th></tr></thead><tbody>'+grupos.map(function(k){ var gr=G[k], ab=gr.L.filter(function(a){ return a.estado!=='Feita' }).length,
          ex=ops.filter(function(p){ return A.norm(p.nome)===k })[0];
          return '<tr><td><input data-pmn="'+esc(k)+'" value="'+esc(gr.nome)+'" style="width:100%"><div class="small muted">'+esc(Object.keys(gr.fontes).join(', '))+'</div></td><td class="n">'+gr.L.length+'<div class="small muted">'+ab+' em aberto</div></td>'+
            '<td><select data-pmp="'+esc(k)+'"><option value="">Novo projeto</option>'+ops.map(function(p){ return '<option value="'+esc(p.id)+'"'+(ex&&ex.id===p.id?' selected':'')+'>'+esc(p.nome)+'</option>' }).join('')+'<option value="-">Não importar</option></select></td></tr>' }).join('')+'</tbody></table>' : '')+
        (erros.length? '<p style="color:var(--bad)">'+erros.map(esc).join('<br>')+'</p>' : '')+
        (grupos.length? '<p class="muted">Sem coluna “Fase”, as ações entram em D · Executar. Mude depois a fase de cada ação ou do projeto em “Editar”.</p>' : '');
      $('pmOk').disabled=!grupos.length };
    $('pmOk').onclick=async function(){ var b=this; b.disabled=true; var nP=0, nA=0, nS=0;
      try{ for(var k in G){ var gr=G[k]; if(gr.erro) continue; var sel=document.querySelector('[data-pmp="'+CSS.escape(k)+'"]'), dest=sel? sel.value : ''; if(dest==='-') continue;
          var nome=(document.querySelector('[data-pmn="'+CSS.escape(k)+'"]')||{}).value||gr.nome, pid=dest, L=gr.L;
          var dI=L.map(function(a){ return a.inicio }).filter(Boolean).sort(), dF=L.map(function(a){ return a.fim }).filter(Boolean).sort(), fs0=L.filter(aberta), fase=fs0.length? 'PDCA'.charAt(Math.min.apply(null, fs0.map(function(a){ return 'PDCA'.indexOf(a.fase||'D') }))) : 'A';
          if(!pid){ pid=A.idKey('pj_'+A.norm(nome)); var ant=A.get('proj', pid);
            var o=Object.assign({estado:'Em curso', fase:fase, inicio:dI[0]||A.today(), fim:dF[dF.length-1]||'', notas:{}, docs:[]}, gr.topo, {nome:nome}, ant? A.clean(ant) : {}, {importadoDe:Object.keys(gr.fontes), importadoEm:A.nowIso()});
            if(!ant || !ant.editado){ o.donoUids=uidsDe(o.dono||''); await A.put('proj', pid, o); nP++ } }
          for(var i=0;i<L.length;i+=20){ await Promise.all(L.slice(i,i+20).map(function(a){ var d=A.get('proj_acoes', a.id); if(d && d.editado){ nS++; return null } nA++;
            var x={proj:pid, fase:a.fase||'D', acao:a.acao, responsavel:a.responsavel, respUids:uidsDe(a.responsavel), inicio:a.inicio||a.fim||'', fim:a.fim||a.inicio||'', estado:a.estado, obs:a.obs, origem:'importação', linha:a.linha, importadoEm:A.nowIso()};
            if(a.estado==='Feita') x.feitaEm=a.feitaEm||a.fim||A.today(); return A.put('proj_acoes', a.id, x) })); $('pmE').textContent='A gravar… '+nA+' ações' } }
        A.closeModal(); A.toast(nA+' ações importadas'+(nP? ' em '+nP+' projeto'+(nP>1?'s':'') : '')+(nS? ' ('+nS+' alteradas no FLOW ficaram como estavam)' : '')+'.') }
      catch(err){ $('pmE').textContent=err&&err.user? err.message : 'Não foi possível gravar ('+nA+' gravadas).'; b.disabled=false } };
  });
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
        acts:escreve()? '<button class="btn" id="pjImp">Importar PDCA (Excel)</button><button class="btn primary" id="pjNovo">+ Novo projeto</button>' : ''})+
      A.tabs('pjEst',[['Em curso','Em curso'],['meus','Os meus'],['Concluído','Concluídos'],['todos','Todos']], est)+
      (meus.length? '<div class="panel" style="margin-bottom:14px"><h2>As minhas ações em aberto</h2>'+meus.map(function(a){ var p=A.get('proj', a.proj)||{};
        return '<a class="pj-minha" href="'+link(a.proj)+'"><span class="pill'+(atrasada(a)?' bad':' mute')+'">'+(a.fim? fdate(a.fim) : 'sem prazo')+'</span> <b>'+esc(p.nome||'Projeto')+'</b> · '+esc(a.acao)+'</a>' }).join('')+'</div>' : '')+
      (P.length? '<div class="tiles">'+tiles+'</div>' : '<div class="panel empty">Ainda não há projetos '+(est==='todos'?'':'nesta lista')+'. '+(escreve()?'Carregue em “+ Novo projeto”.':'')+'</div>');
  },
  bind:function(r){ if($('pjNovo')) $('pjNovo').onclick=function(){ projForm(null) }; if($('pjImp')) $('pjImp').onclick=importarForm }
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
      o.editado=true; if(aberta(a)){ o.estado='Feita'; o.feitaEm=A.today() } else { o.estado='Em curso'; delete o.feitaEm }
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

window.Projetos={projetos:projetos, acoes:acoes, atrasada:atrasada, FASES:FASES, lerFolha:lerFolha};
})();
