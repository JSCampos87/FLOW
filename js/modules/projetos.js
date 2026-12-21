/* Projetos: todos os PDCA de projeto no mesmo sítio (pedido do João, 11/12/2026), para deixar de haver um Excel por projeto.
   #projetos: um botão por projeto, as minhas ações em aberto, "+ Novo projeto" (vazio ou a partir de um modelo), importar PDCA de Excel
   e o separador Portefólio (todos os projetos num Gantt + carga de ações por pessoa).
   #projeto-<id>: o PDCA do projeto (Planear · Executar · Verificar · Agir) com notas e ações por fase, indicador do projeto (antes/depois),
   gráfico de Gantt (marcos e dependências), documentos (links para a pasta do projeto), modo reunião com ata, exportar Excel/PDF e resumo por e-mail.
   Coleções: proj (um documento por projeto) e proj_acoes (uma ação por documento, campo proj = id do projeto).
   Ação: prazos (histórico de mudanças de prazo com motivo), coment (comentários e evidências), depende (id da ação anterior), marco,
   origem/origemHref (FII/FIQ, comunicado de risco, acidente… que a originou; ver Projetos.botao).
   Projeto "restrito": só o responsável, a equipa, gestores e master editam (donoUids/equipaUids; regra em firestore.rules);
   o responsável de uma ação pode sempre atualizá-la.
   Sino: cada responsável vê as suas ações em atraso e as que acabam nos próximos 7 dias (A.alertasExtra).
   Os ficheiros não se guardam no FLOW (o site é público): ficam na pasta do projeto e aqui só o link. */
(function(){
var A=App, S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, fdate=A.fdate, C='var(--c-proj)', MOD='Projetos';
var FASES=[['P','Planear','Problema, objetivo, causas e plano'],['D','Executar','Pôr o plano em prática'],['C','Verificar','Medir os resultados face ao objetivo'],['A','Agir','Normalizar o que resultou ou corrigir']];
/* cores habituais do PDCA na empresa (pedido João, 11/12/2026): P vermelho, D laranja, C cinzento, A verde (concluído) */
var COR={P:'var(--st-crit)', D:'var(--st-warn)', C:'var(--muted)', A:'var(--st-good)'};
var ESTADOS=['Em curso','Em pausa','Concluído','Cancelado'], EST_AC=['Por fazer','Em curso','Feita'];
var DOCS=['Proposta','Imagem','Esquema','Documento','Apresentação','Folha de cálculo'];
var FOPT=FASES.map(function(f){ return [f[0], f[0]+' · '+f[1]] });
/* modelos de projeto: ações típicas por fase (as datas repartem-se pela duração do projeto: P 25%, D 45%, C 20%, A 10%) */
var MODELOS={
  'SMED (mudança rápida)':{P:['Filmar uma mudança de trabalho completa','Separar operações internas e externas','Definir o objetivo de tempo de mudança'],
    D:['Passar operações internas a externas','Preparar o carro / kit de mudança','Normalizar fixações e afinações','Formar a equipa no novo método'],
    C:['Medir o tempo de 10 mudanças','Comparar com o objetivo'], A:['Escrever a norma de mudança (instrução de trabalho)','Afixar a norma na máquina']},
  '5S':{P:['Escolher a área e fotografar o estado inicial','Auditoria 5S inicial'], D:['Separar: retirar o que não é preciso','Arrumar: um lugar identificado para cada coisa','Limpar e eliminar fontes de sujidade','Normalizar: quadro de limpeza e responsáveis'],
    C:['Auditoria 5S um mês depois','Fotografar o estado final'], A:['Plano de auditorias 5S mensais','Alargar a outra área']},
  'Redução de desperdício':{P:['Medir o desperdício atual por máquina e motivo','Pareto dos motivos','Análise de causas (5 porquês / Ishikawa)','Definir o objetivo'],
    D:['Ações sobre as causas principais','Formação dos operadores'], C:['Medir o desperdício durante um mês','Comparar com o objetivo'], A:['Normalizar o que resultou','Atualizar as instruções de trabalho']},
  'A3':{P:['Contexto e descrição do problema','Situação atual (dados)','Objetivo','Análise de causas raiz'], D:['Contramedidas','Plano de implementação'], C:['Seguimento dos resultados'], A:['Normalizar e partilhar o que se aprendeu']},
  '8D (reclamação)':{P:['D1 · Formar a equipa','D2 · Descrever o problema','D3 · Contenção imediata','D4 · Causa raiz'], D:['D5 · Escolher as ações corretivas','D6 · Implementar as ações corretivas'],
    C:['Verificar a eficácia (sem repetição em 3 meses)'], A:['D7 · Prevenir a repetição noutras máquinas e produtos','D8 · Fecho e reconhecimento da equipa']}};
var JAN={P:[0,.25], D:[.25,.7], C:[.7,.9], A:[.9,1]};

/* ---------- utilidades ---------- */
function eu(){ return S.names[S.uid]||'' }
function users(){ return A.list('utilizadores').filter(function(u){ return u.email && u.nivel && u.nivel!=='pendente' && u.nivel!=='posto' }).sort(function(a,b){ return String(a.nome||a.email).localeCompare(String(b.nome||b.email)) }) }
function nomeU(u){ return u? (u.nome||String(u.email).split('@')[0]) : '' }
/* nomes com espaços (A.norm tira-os): «João Campos» encontra-se em «Jorge Guedes / João Pedro Campos» pelo primeiro e último nome */
function nrm(s){ return ' '+String(s==null?'':s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,' ').trim()+' ' }
function temNome(txt, nome){ if(!txt||!nome) return false; var p=nrm(nome).trim().split(' ').filter(Boolean); if(!p.length) return false;
  /* cada pessoa da lista à parte ("Jorge Guedes / João Campos"), para o nome de uma não se juntar ao apelido de outra */
  return String(txt).split(/[\/,;+&]/).some(function(x){ var t=nrm(x); return t.indexOf(' '+p.join(' ')+' ')>=0 || (p.length>1 && t.indexOf(' '+p[0]+' ')>=0 && t.indexOf(' '+p[p.length-1]+' ')>=0) }) }
function uidsDe(txt){ return users().filter(function(u){ return temNome(txt, u.nome) }).map(function(u){ return u.id }) }
function pessoas(txt){ return String(txt||'').split(/[\/,;+&]/).map(function(x){ return x.trim() }).filter(Boolean) }
function minha(a){ return (a.respUids||[]).indexOf(S.uid)>=0 || temNome(a.responsavel, eu()) }
function escreve(){ return !!S.db && S.nivel!=='diretor' }
function chefe(){ return !!(S.admin || S.nivel==='master' || S.nivel==='gestor') }
/* projeto restrito: só responsável, equipa (pelas contas: é o que a regra do Firestore verifica), gestores e master */
function podeEd(p){ return escreve() && (!p || !p.restrito || chefe() || (p.donoUids||[]).concat(p.equipaUids||[]).indexOf(S.uid)>=0) }
function podeAc(p, a){ return podeEd(p) || (escreve() && !!a && (a.respUids||[]).indexOf(S.uid)>=0) }
function projetos(){ return A.list('proj') }
function acoes(pid){ return A.list('proj_acoes').filter(function(a){ return !pid || a.proj===pid }) }
function aberta(a){ return a.estado!=='Feita' }
function atrasada(a){ return aberta(a) && a.fim && a.fim<A.today() }
function link(id){ return '#projeto-'+encodeURIComponent(id) }
function faseNome(f){ var x=FASES.filter(function(y){ return y[0]===f })[0]; return x? x[1] : '' }
function urlOk(u){ return /^https?:\/\//i.test(String(u||'').trim()) }
function eImagem(d){ return d.tipo==='Imagem' || /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(d.url||'') }
/* nomes: utilizadores do FLOW e pessoas do mestre (operadores) ainda sem conta, para se poder atribuir tarefas a toda a gente */
function datalist(box){ var dl=document.createElement('datalist'); dl.id='pjUsers'; var ns=users().map(nomeU), vistos={};
  A.operadores().forEach(function(o){ if(o.nome) ns.push(o.nome) });
  A.list('utilizadores').forEach(function(u){ if(u.nivel!=='posto') ns.push(nomeU(u)) });   /* também contas ainda por aprovar */
  A.list('proj_acoes').concat(A.list('seg_acoes')).forEach(function(a){ String(a.responsavel||'').split(/\s*[\/;,]\s*/).forEach(function(n){ n=n.trim(); if(n.length>3 && /\s/.test(n)) ns.push(n) }) });
  dl.innerHTML=ns.filter(function(n){ var k=A.norm(n); if(!k || vistos[k]) return false; vistos[k]=1; return true }).map(function(n){ return '<option value="'+esc(n)+'">' }).join(''); box.appendChild(dl) }
function progresso(L){ return L.length? L.filter(function(a){ return !aberta(a) }).length/L.length : 0 }
function maisDias(d, n){ var x=new Date(Date.parse(d)+Math.round(n)*864e5); return x.toISOString().slice(0,10) }
function quando(iso){ return iso? fdate(String(iso).slice(0,10)) : '' }
function predOf(a){ return a && a.depende? A.get('proj_acoes', a.depende) : null }
/* em risco: a ação anterior ainda não acabou e o prazo dela já passou ou é depois do início desta */
function emRisco(a){ var d=predOf(a); return !!(d && aberta(d) && aberta(a) && (atrasada(d) || (d.fim && a.inicio && d.fim>=a.inicio))) }
function cssVars(){ var cs=getComputedStyle(document.documentElement); return ':root{'+['--f-body','--f-display','--f-mono','--fg','--muted','--line','--surface-2','--bad','--warn','--st-good','--c-proj','--st-crit','--st-warn','--bad-soft','--bg'].map(function(v){ return v+':'+cs.getPropertyValue(v) }).join(';')+'}' }
/* imprimir (PDF pelo "Guardar como PDF" do browser) num iframe escondido, como o mapa de entregas */
function imprimir(titulo, corpo, paisagem){
  var fontes=[].filter.call(document.querySelectorAll('link[rel=stylesheet]'),function(l){ return /fonts\.googleapis/.test(l.href) }).map(function(l){ return '<link rel="stylesheet" href="'+esc(l.href)+'">' }).join('');
  var css=cssVars()+'@page{size:A4 '+(paisagem?'landscape':'portrait')+';margin:10mm}body{margin:0;font:12.5px/1.45 var(--f-body);color:var(--fg)}h1{font:700 20px var(--f-display);margin:0 0 4px;color:var(--c-proj)}h2{font:600 15px var(--f-display);margin:16px 0 6px}'+
    'table{width:100%;border-collapse:collapse;margin-top:10px}th,td{text-align:left;border:1px solid var(--muted);padding:5px 7px;vertical-align:top}th{font-size:11px;color:var(--fg);background:var(--surface-2);text-transform:uppercase;letter-spacing:.03em}thead{display:table-header-group}'+
    'tbody tr:nth-child(even) td{background:var(--bg)}tr.atr td{background:var(--bad-soft)}td.c{text-align:center;white-space:nowrap}td.o{width:24%;font-size:11.5px}'+
    '.cab{display:flex;gap:14px;align-items:center;margin-bottom:8px}.pimg{height:64px;width:96px;object-fit:cover;border-radius:6px;margin:0}.res{margin-top:4px}'+
    '.cod{display:inline-block;min-width:34px;text-align:center;border:2px solid var(--f);border-radius:4px;font:700 11px var(--f-mono);padding:1px 3px;color:var(--fg)}tr{page-break-inside:avoid}td.e{white-space:nowrap}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}'+
    '.m{color:var(--muted)}.late{color:var(--bad);font-weight:600}.f{display:inline-block;width:18px;text-align:center;color:#fff;border-radius:4px;font:700 11px var(--f-mono)}.nota{background:var(--surface-2);padding:6px 8px;border-radius:6px;white-space:pre-wrap;margin:4px 0}img{height:30px;margin-bottom:8px}';
  var doc='<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><title>'+esc(titulo)+'</title>'+fontes+'<style>'+css+'</style></head><body><img src="'+esc(new URL('assets/logo.png',location.href).href)+'" alt="">'+corpo+'</body></html>';
  var fr=document.createElement('iframe'); fr.setAttribute('aria-hidden','true'); fr.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(fr);
  var x=fr.contentDocument; x.open(); x.write(doc); x.close();
  var feito=false, go=function(){ if(feito) return; feito=true; fr.contentWindow.focus(); fr.contentWindow.print(); setTimeout(function(){ fr.remove() },60000) };
  fr.onload=function(){ setTimeout(go,300) }; setTimeout(go,1500);
}
function fBadge(f){ return '<span class="f" style="background:'+COR[f]+'">'+esc(f)+'</span>' }
/* código PDCA da ação, como no Excel da equipa: P (planear), PD (a executar), PDC (a verificar), PDCA (concluída) */
var CODS=['P','PD','PDC','PDCA'];
function pdcaCod(a){ return a.estado==='Feita'? 'PDCA' : 'PDCA'.slice(0, Math.min(3, Math.max(0,'PDCA'.indexOf(a.fase||'P'))+1)) }
function deCod(c){ return {fase:c.slice(-1), estado:c==='PDCA'? 'Feita' : c==='P'? 'Por fazer' : 'Em curso'} }
function codBadge(a){ var c=pdcaCod(a); return '<span class="cod" style="--f:'+COR[c.slice(-1)]+'">'+c+'</span>' }
/* semanas ISO: "2026-W38" (valor do input week) ⇄ datas (início = segunda, fim = sexta) */
function semIso(d){ if(!/^\d{4}-\d{2}-\d{2}/.test(d||'')) return ''; var t=new Date(Date.UTC(+d.slice(0,4), +d.slice(5,7)-1, +d.slice(8,10))); t.setUTCDate(t.getUTCDate()+3-(t.getUTCDay()+6)%7);
  var y=t.getUTCFullYear(), w=1+Math.round((t-segunda(y,1))/6048e5); return y+'-W'+('0'+w).slice(-2) }
function semData(v, fim){ var m=/^(\d{4})-W(\d{1,2})$/.exec(v||''); if(!m) return ''; var d=segunda(+m[1], +m[2]); return isoD(fim? new Date(d.getTime()+4*864e5) : d) }
function semTxt(d){ var s=semIso(d); if(!s) return ''; return 'W'+(+s.slice(6))+(s.slice(0,4)!==String(new Date().getFullYear())? '/'+s.slice(2,4) : '') }

/* ---------- indicador do projeto (fase Verificar) ----------
   Manual: medições escritas no projeto. Uptime de máquina: tiragem ÷ objetivo por mês, dos dados de Produção (KPI), no ano atual. */
var KPIF=null;
function kpiAno(){ var K=window.KPI; if(!K) return null; var a=new Date().getFullYear(), L=(K.anosDisp&&K.anosDisp())||[]; return L.indexOf(a)>=0 || !L.length? a : L[L.length-1] }
function factos(){ var K=window.KPI, ano=kpiAno(); if(!ano) return null; var c=K.carr(); if(c && c.ok && c.a===ano) return c.F;
  if(KPIF!==ano && KPIF!=='erro'){ KPIF=ano; K.carregarAno(ano).then(function(){ KPIF=null; A.render() }).catch(function(){ KPIF='erro' }) } return null }
function maqOpts(){ var K=window.KPI, ano=kpiAno(), ob=K&&ano&&K.objMap? K.objMap(ano)||{} : {}, nome=function(id){ return window.KPICore && KPICore.maqInfo? KPICore.maqInfo(id).nome : id };
  return Object.keys(ob).filter(function(k){ return +ob[k]>0 }).map(function(k){ return [k, nome(k)] }).sort(function(a,b){ return String(a[1]).localeCompare(String(b[1])) }) }
function uptimePts(maq){ var F=factos(); if(!F) return null; var ano=kpiAno(), o=+(window.KPI.objMap(ano)||{})[maq]||0; if(!o) return [];
  var M={}; F.forEach(function(f){ if(f.maq!==maq) return; var k=f.ano+'-'+('0'+f.mes).slice(-2), m=M[k]=M[k]||{eq:0, ht:0}; m.eq+=(f.qOut||0)/o; m.ht+=f.ht||0 });
  return Object.keys(M).sort().filter(function(k){ return M[k].ht>1 }).map(function(k){ return {x:k+'-15', y:Math.round(M[k].eq/M[k].ht*1000)/10} }) }
function indPts(p){ var I=p.ind||{}; return I.fonte==='uptime'? uptimePts(I.maq) : (p.medicoes||[]).slice().sort(A.by('data')).map(function(m){ return {x:m.data, y:m.v} }) }
function indPainel(p, ed){
  var I=p.ind||{};
  if(!I.nome) return ed? '<div class="panel pj-ind-vazio small muted" style="margin-top:14px">Sem indicador. Em “Editar” escolha o que mede o sucesso do projeto (ex.: uptime de uma máquina, desperdício, tempo de mudança) para ver o antes e o depois na fase Verificar.</div>' : '';
  var pts=indPts(p), un=I.un||'', u=un==='%'? '%' : (un? ' '+esc(un) : '');
  if(pts===null) return '<div class="panel" style="margin-top:14px"><h2>Indicador · '+esc(I.nome)+'</h2><div class="empty small">A carregar os dados de Produção…</div></div>';
  var imp=I.impl||'', antes=pts.filter(function(x){ return !imp || x.x<imp }), dep=imp? pts.filter(function(x){ return x.x>=imp }) : [], ult=pts.length? pts[pts.length-1].y : null;
  var base=I.base!=null? I.base : (antes.length? A.mean(antes.map(function(x){ return x.y })) : null), meta=I.meta, sobe=I.sentido!=='descer';
  var prog=base!=null && meta!=null && ult!=null && meta!==base? (ult-base)/(meta-base) : null, ok=ult!=null && meta!=null && (sobe? ult>=meta : ult<=meta);
  var x0=pts.length? pts[0].x : null, x1=pts.length? pts[pts.length-1].x : null, flat=function(v){ return x0? [{x:x0, y:v},{x:x1, y:v}] : [] };
  var ser=[{name:imp? 'Antes de '+fdate(imp) : I.nome, color:'var(--s1)', pts:imp? antes.concat(dep.slice(0,1)) : pts}];
  if(dep.length) ser.push({name:'Depois', color:C, pts:dep});
  if(meta!=null) ser.push({name:'Meta', color:'var(--st-good)', pts:flat(meta)});
  if(I.base!=null) ser.push({name:'Base', color:'var(--muted)', pts:flat(I.base)});
  var med=I.fonte==='uptime'? '<p class="small muted" style="margin:6px 0 0">Uptime de '+esc(I.maqNome||I.maq||'')+' por mês ('+kpiAno()+'): tiragem ÷ objetivo da máquina, dos dados de Produção.</p>' :
    '<div class="pj-meds">'+(p.medicoes||[]).map(function(m,i){ return {m:m, i:i} }).sort(function(a,b){ return String(b.m.data).localeCompare(String(a.m.data)) }).slice(0,12).map(function(r){
      return '<button class="pill mute"'+(ed?' data-med="'+r.i+'"':' disabled')+' title="'+esc((r.m.por||'')+(r.m.nota?' · '+r.m.nota:''))+'">'+fdate(r.m.data)+' · '+fmt(r.m.v, 1)+u+'</button>' }).join('')+(ed? '<button class="btn ghost" id="pjMed">+ Medição</button>' : '')+'</div>';
  return '<div class="panel" style="margin-top:14px"><h2>Indicador · '+esc(I.nome)+'</h2>'+
    A.kpis([{v:base==null? '–' : fmt(base,1)+u, l:'Base', s:I.base!=null? 'definida no projeto' : 'média antes da implementação'},{v:ult==null? '–' : fmt(ult,1)+u, l:'Último valor', s:x1? fdate(x1) : '', cls:ult==null||meta==null? '' : ok? 'ok' : 'warn'},
      {v:meta==null? '–' : fmt(meta,1)+u, l:'Meta', s:sobe? 'quanto mais, melhor' : 'quanto menos, melhor'},{v:prog==null? '–' : Math.round(prog*100)+'%', l:'Caminho feito', s:'da base até à meta'}])+
    Charts.line({series:ser, unit:un, dec:1, h:200, label:I.nome, empty:I.fonte==='uptime'? 'Sem horas registadas desta máquina no ano.' : 'Ainda sem medições. Acrescente a primeira.'})+med+'</div>';
}
function medForm(p, i){
  var edit=i!=null, m=edit? p.medicoes[i] : {data:A.today()}, I=p.ind||{};
  A.openForm({title:edit? 'Medição' : 'Nova medição', values:m, intro:esc(I.nome+(I.un? ' ('+I.un+')' : '')),
    fields:[{k:'data',l:'Data',t:'date',req:1},{k:'v',l:'Valor',t:'number',req:1},{k:'nota',l:'Nota',full:1}],
    del: edit? function(){ var L=p.medicoes.slice(); L.splice(i,1); return A.put('proj', p.id, Object.assign({}, A.clean(p), {medicoes:L})) } : null,
    submit:function(v){ var L=(p.medicoes||[]).slice(), o=Object.assign({}, m, v, {por:m.por||eu()}); if(edit) L[i]=o; else L.push(o);
      return A.put('proj', p.id, Object.assign({}, A.clean(p), {medicoes:L})) } });
}

/* ---------- aviso por email ao responsável de uma ação nova (ou que mudou de responsável) ----------
   Usa o envio do FLOW (Configuração › Email, Apps Script). Não avisa quem atribui a ação a si próprio. Na importação não se enviam emails. */
function avisarResp(a, p){
  var ids=a.respUids||[], em=users().filter(function(u){ return ids.indexOf(u.id)>=0 && u.email && u.id!==S.uid }).map(function(u){ return u.email });
  if(!em.length) return;
  if(!(A.mail && A.mail.ok && A.mail.ok())){ A.toast('Ação guardada. Email não enviado: o envio não está configurado (Configuração › Email).'); return }
  var url=location.href.split('#')[0]+link(p.id);
  var txt='Olá,\n\nFoi aberta uma ação no projeto «'+p.nome+'» com '+(a.responsavel||'')+' como responsável:\n\n'+a.acao+'\n\n'+
    'Fase: '+a.fase+' · '+faseNome(a.fase)+'\nPrazo: '+(a.fim? fdate(a.fim) : 'sem prazo')+(a.obs? '\nObservações: '+a.obs : '')+'\nAberta por: '+(eu()||'FLOW')+'\n\n'+
    'Ver e atualizar a ação no FLOW: '+url+'\n\nQuando estiver feita, marque-a no FLOW. Se o prazo tiver de mudar, indique lá o motivo.';
  A.mail.send(em, '', '[FLOW] Nova ação · '+p.nome, txt).then(function(){ A.toast('Email enviado a '+em.join(', ')+'.') }).catch(function(e){ A.toast('Ação guardada. Email não enviado: '+(e&&e.message||e)) });
}

/* imagem do projeto: reduzida no browser (máx. 900 px, JPEG) e guardada no próprio projeto (campo img), para o cabeçalho e o botão da lista */
function imgReduzir(file){ return new Promise(function(res, rej){ var fr=new FileReader(); fr.onerror=rej; fr.onload=function(){ var im=new Image(); im.onerror=rej; im.onload=function(){
  var k=Math.min(1, 900/Math.max(im.width, im.height)), c=document.createElement('canvas'); c.width=Math.round(im.width*k); c.height=Math.round(im.height*k); c.getContext('2d').drawImage(im,0,0,c.width,c.height);
  res(c.toDataURL('image/jpeg',0.75)) }; im.src=fr.result }; fr.readAsDataURL(file) }) }

/* ---------- formulários ---------- */
function projForm(p){
  var edit=!!(p&&p.id), I=(p&&p.ind)||{}, x=Object.assign({estado:'Em curso', fase:'P', inicio:A.today(), dono:eu()}, p||{},
    {indNome:I.nome, indUn:I.un, indSentido:I.sentido||'subir', indBase:I.base, indMeta:I.meta, indFonte:I.fonte||'manual', indMaq:I.maq, indImpl:I.impl});
  var maqs=maqOpts(), img=x.img||'';
  A.openForm({title:edit? 'Editar projeto' : 'Novo projeto', values:x,
    intro:'A pasta do projeto (SharePoint ou OneDrive) guarda os ficheiros; no FLOW ficam o PDCA, as ações, o Gantt e os links.',
    fields:[{k:'nome',l:'Nome do projeto',req:1,full:1},{t:'html',html:'<div class="pj-imgf"><div id="pjImgV" class="pj-imgv">'+(x.img? '<img src="'+esc(x.img)+'" alt="">' : '<span>Sem imagem</span>')+'</div>'+
        '<div><b>Imagem do projeto</b><div class="small muted">Aparece no cabeçalho do projeto e no botão da lista (ex.: fotografia da máquina, layout).</div>'+
        '<label class="btn sm" style="margin-top:6px">Escolher imagem<input type="file" id="pjImgF" accept="image/*" hidden></label> <button type="button" class="btn ghost sm" id="pjImgX"'+(x.img?'':' hidden')+'>Remover</button></div></div>'},
      {k:'objetivo',l:'Objetivo',t:'textarea',rows:2,full:1,ph:'O que queremos conseguir e como o medimos'}]
      .concat(edit? [] : [{k:'modelo',l:'Começar a partir de um modelo',t:'select',o:Object.keys(MODELOS),ph:'— projeto vazio —',full:1,help:'Cria as ações típicas de cada fase, com prazos repartidos até ao fim previsto (ou 90 dias). Pode mudá-las depois.'}])
      .concat([{k:'dono',l:'Responsável do projeto',req:1,list:'pjUsers'},{k:'equipa',l:'Equipa',list:'pjUsers',help:'Nomes separados por " / "'},
      {k:'area',l:'Área',t:'select',o:A.SETORES},{k:'estado',l:'Estado',t:'select',o:ESTADOS,req:1},
      {k:'inicio',l:'Início',t:'date',req:1},{k:'fim',l:'Fim previsto',t:'date'},
      {k:'fase',l:'Fase atual do PDCA',t:'select',o:FOPT,req:1},
      {k:'pasta',l:'Pasta do projeto (link)',t:'url',full:1,ph:'https://…sharepoint.com/…',help:'Onde ficam propostas, imagens, esquemas e Excel do projeto'},
      {k:'restrito',l:'Só o responsável e a equipa editam este projeto (e gestores)',t:'check',full:1},
      {t:'sep',l:'Indicador do projeto (o que mostra que resultou)'},
      {k:'indNome',l:'Indicador',ph:'Ex.: desperdício na Heidelberg XL'},{k:'indUn',l:'Unidade',ph:'%, min, kg…'},
      {k:'indFonte',l:'Valores',t:'select',o:[['manual','Medições escritas no projeto'],['uptime','Uptime de máquina (Produção)']]},
      {k:'indMaq',l:'Máquina (uptime)',t:'select',o:maqs,help:maqs.length? '' : 'Abra Indicadores › Produção para carregar as máquinas'},
      {k:'indSentido',l:'Melhor quando',t:'select',o:[['subir','sobe'],['descer','desce']]},{k:'indImpl',l:'Data de implementação',t:'date',help:'Separa o antes e o depois no gráfico'},
      {k:'indBase',l:'Valor de base',t:'number',help:'Vazio = média antes da implementação'},{k:'indMeta',l:'Meta',t:'number'}]),
    after:function(box){ datalist(box);
      $('pjImgF').onchange=function(e){ var fl=e.target.files[0]; if(!fl) return; imgReduzir(fl).then(function(u){ img=u; $('pjImgV').innerHTML='<img src="'+u+'" alt="">'; $('pjImgX').hidden=false }).catch(function(){ A.toast('Não foi possível ler a imagem.') }) };
      $('pjImgX').onclick=function(){ img=''; $('pjImgV').innerHTML='<span>Sem imagem</span>'; this.hidden=true } },
    validate:function(v){ if(v.pasta && !urlOk(v.pasta)) return 'O link da pasta tem de começar por https://'; if(v.fim && v.inicio && v.fim<v.inicio) return 'O fim não pode ser antes do início.';
      if(v.indFonte==='uptime' && v.indNome && !v.indMaq) return 'Escolha a máquina do indicador.';
      if(v.restrito && !chefe() && uidsDe(v.dono).concat(uidsDe(v.equipa)).indexOf(S.uid)<0) return 'Com a edição restrita, tem de ser o responsável ou estar na equipa (senão deixa de poder editar).' },
    del: edit && chefe()? function(){ return A.del('proj', x.id).then(function(){ location.hash='#projetos' }) } : null,
    submit:function(v){ var ind=v.indNome? {nome:v.indNome, un:v.indUn, fonte:v.indFonte||'manual', maq:v.indFonte==='uptime'? v.indMaq : '', sentido:v.indSentido||'subir', impl:v.indImpl, base:v.indBase, meta:v.indMeta} : null;
      if(ind && ind.maq){ var mq=maqs.filter(function(m){ return m[0]===ind.maq })[0]; ind.maqNome=mq? mq[1] : ind.maq }
      var mod=v.modelo; ['indNome','indUn','indSentido','indBase','indMeta','indFonte','indMaq','indImpl','modelo'].forEach(function(k){ delete v[k] });
      var o=Object.assign({}, A.clean(x), v, {donoUids:uidsDe(v.dono), equipaUids:uidsDe(v.equipa), editado:true, ind:ind, img:img});
      ['indNome','indUn','indSentido','indBase','indMeta','indFonte','indMaq','indImpl'].forEach(function(k){ delete o[k] });
      if(edit) return A.put('proj', x.id, o);
      return A.add('proj', Object.assign(o, {notas:{}, docs:[], medicoes:[], modelo:mod||''})).then(function(id){ if(!id) return;
        var M=MODELOS[mod]; if(!M){ location.hash=link(id); return }
        var dur=v.fim? Math.max(7, A.days(v.inicio, v.fim)) : 90, L=[];
        FASES.forEach(function(f){ (M[f[0]]||[]).forEach(function(t){ L.push({proj:id, fase:f[0], acao:t, estado:'Por fazer', responsavel:v.dono, respUids:uidsDe(v.dono), inicio:maisDias(v.inicio, dur*JAN[f[0]][0]), fim:maisDias(v.inicio, dur*JAN[f[0]][1]), origem:'modelo '+mod}) }) });
        return Promise.all(L.map(function(a){ return A.add('proj_acoes', a) })).then(function(){ location.hash=link(id) }) }) } });
}
function historico(a){
  var H=[].concat((a.prazos||[]).map(function(z){ return {em:z.em, h:'<b>Prazo</b> '+fdate(z.de)+' → '+fdate(z.para)+' · '+esc(z.motivo||'')+' <span class="muted">('+esc(z.por||'')+')</span>'} }),
    (a.coment||[]).map(function(c){ return {em:c.em, h:esc(c.t||'')+(urlOk(c.url)? ' <a href="'+esc(c.url)+'" target="_blank" rel="noopener">evidência ↗</a>' : '')+' <span class="muted">('+esc(c.por||'')+')</span>'} }))
    .sort(function(x,y){ return String(y.em).localeCompare(String(x.em)) });
  return H.length? '<div class="pj-tl">'+H.map(function(z){ return '<div><span class="mono small muted">'+quando(z.em)+'</span> '+z.h+'</div>' }).join('')+'</div>' : '';
}
function acaoForm(pid, a, fase, pre){
  var edit=!!(a&&a.id), p=A.get('proj', pid)||{}, x=Object.assign({fase:fase||p.fase||'P', estado:'Por fazer', inicio:A.today()}, pre||{}, a||{});
  var outras=acoes(pid).filter(function(y){ return y.id!==x.id }).sort(function(u,w){ return ('PDCA'.indexOf(u.fase)-'PDCA'.indexOf(w.fase)) || String(u.inicio||'').localeCompare(String(w.inicio||'')) })
    .map(function(y){ return [y.id, y.fase+' · '+String(y.acao).slice(0,70)] });
  var hist=edit? historico(x) : '', so=edit && !podeEd(p);   /* só responsável da ação: muda estado, prazo e comentários */
  var F=[{k:'acao',l:'Ação',t:'textarea',rows:2,req:1},
      {k:'fase',l:'Fase',t:'select',o:FOPT,req:1},{k:'estado',l:'Estado',t:'select',o:EST_AC,req:1},
      {k:'responsavel',l:'Responsável',req:1,list:'pjUsers',help:'Recebe o aviso no sino do FLOW'},{k:'inicio',l:'Início',t:'date',req:1},{k:'fim',l:'Prazo',t:'date',req:1}]
    .concat(edit && x.fim? [{k:'motivoPrazo',l:'Motivo da mudança de prazo',full:1,help:'Obrigatório se mudar o prazo: fica no histórico da ação'}] : [])
    .concat([{k:'depende',l:'Só começa depois de',t:'select',o:outras,ph:'— não depende de outra —',full:1},{k:'marco',l:'Marco (data-chave, aparece como ◆ no Gantt)',t:'check',full:1},
      {k:'obs',l:'Notas',t:'textarea',rows:2},
      {t:'sep',l:'Comentário ou evidência'},{k:'novoComent',l:'Comentário',t:'textarea',rows:2,ph:'Ex.: ponto de situação, o que falta, resultado'},{k:'evid',l:'Link da evidência',t:'url',full:1,ph:'https://… (foto ou ficheiro na pasta do projeto)'}])
    .concat(hist? [{t:'html',html:'<div class="sep">Histórico</div>'+hist}] : []);
  A.openForm({title:edit? 'Ação do projeto' : 'Nova ação', values:x, intro:esc(p.nome||'')+(x.origemHref? ' · origem: <a href="'+esc(x.origemHref)+'">'+esc(x.origem||'ver')+'</a>' : ''),
    fields:F, after:function(box){ datalist(box); if(so) ['acao','fase','depende'].forEach(function(k){ var el=box.querySelector('#f_'+k); if(el) el.disabled=true }) },
    validate:function(v){ if(v.fim<v.inicio) return 'O prazo não pode ser antes do início.';
      if(edit && x.fim && v.fim!==x.fim && !v.motivoPrazo) return 'Escreva o motivo da mudança de prazo.';
      if(v.evid && !urlOk(v.evid)) return 'O link da evidência tem de começar por https://';
      for(var d=v.depende, n=0; d && n<50; n++){ if(d===x.id) return 'Dependência em círculo: esta ação não pode depender de uma que depende dela.'; var y=A.get('proj_acoes', d); d=y&&y.depende } },
    del: edit && podeEd(p)? function(){ return A.del('proj_acoes', x.id) } : null,
    submit:function(v){ var mot=v.motivoPrazo, com=v.novoComent, ev=v.evid; delete v.motivoPrazo; delete v.novoComent; delete v.evid;
      if(so){ v.acao=x.acao; v.fase=x.fase; v.depende=x.depende||'' }
      var o=Object.assign({}, A.clean(x), v, {proj:pid, respUids:uidsDe(v.responsavel), editado:true});
      if(edit && x.fim && v.fim!==x.fim) o.prazos=(x.prazos||[]).concat([{de:x.fim, para:v.fim, motivo:mot, por:eu(), em:A.nowIso()}]);
      if(com || ev) o.coment=(x.coment||[]).concat([{t:com||'', url:ev||'', por:eu(), em:A.nowIso()}]);
      if(v.estado==='Feita' && x.estado!=='Feita') o.feitaEm=A.today(); if(v.estado!=='Feita') delete o.feitaEm;
      var novoResp=!edit || String(o.respUids)!==String(x.respUids||[]);
      return (edit? A.put('proj_acoes', x.id, o) : A.add('proj_acoes', o)).then(function(r){ if(novoResp) avisarResp(o, p); return r }) } });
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
    fields:[{k:'titulo',l:'Título',req:1,full:1},{k:'tipo',l:'Tipo',t:'select',o:DOCS,req:1},{k:'fase',l:'Fase',t:'select',o:FOPT},
      {k:'url',l:'Link',t:'url',req:1,full:1,ph:'https://…'}],
    validate:function(v){ if(!urlOk(v.url)) return 'O link tem de começar por https://' },
    del: edit? function(){ var L=p.docs.slice(); L.splice(i,1); return A.put('proj', p.id, Object.assign({}, A.clean(p), {docs:L})) } : null,
    submit:function(v){ var L=(p.docs||[]).slice(), o=Object.assign({}, d, v, {em:d.em||A.nowIso(), por:d.por||eu()}); if(edit) L[i]=o; else L.push(o);
      return A.put('proj', p.id, Object.assign({}, A.clean(p), {docs:L})) } });
}

/* ---------- levar a um projeto (FII/FIQ, comunicado de risco, acidente…) ----------
   Projetos.botao(href, texto, ref) devolve o botão "Levar a projeto" e os links para as ações já criadas a partir daí
   (ref: chave única da origem quando o href não é único, ex. FII/FIQ: href #incidencias, ref inc:<id>).
   O clique é tratado aqui (delegado), por isso funciona dentro dos modais dos outros módulos. */
function ligadas(ref){ return acoes().filter(function(a){ return (a.origemRef||a.origemHref)===ref }) }
function botao(href, texto, ref){
  var L=ligadas(ref||href);
  return L.map(function(a){ var p=A.get('proj', a.proj); return '<a class="btn ghost" data-pjgo href="'+link(a.proj)+'" title="'+esc(a.acao)+'">Projeto: '+esc(p? p.nome : '?')+' ↗</a>' }).join('')+
    (escreve() && projetos().some(function(p){ return podeEd(p) && (p.estado||'Em curso')==='Em curso' })? '<button type="button" class="btn" data-pjorig="'+esc(href)+'" data-pjref="'+esc(ref||href)+'" data-pjtxt="'+esc(texto||'')+'">Levar a projeto</button>' : '') }
function ligarForm(href, texto, ref){
  var P=projetos().filter(function(p){ return podeEd(p) && (p.estado||'Em curso')==='Em curso' }).sort(function(a,b){ return String(a.nome).localeCompare(String(b.nome)) });
  A.openForm({title:'Levar a projeto', values:{acao:texto, fase:'P', inicio:A.today(), responsavel:eu(), estado:'Por fazer'},
    intro:'Cria uma ação num projeto, ligada a <a href="'+esc(href)+'">'+esc(texto||'origem')+'</a>. A ligação aparece nos dois lados.',
    fields:[{k:'proj',l:'Projeto',t:'select',o:P.map(function(p){ return [p.id, p.nome] }),req:1,full:1},{k:'fase',l:'Fase',t:'select',o:FOPT,req:1},{k:'estado',l:'Estado',t:'select',o:EST_AC,req:1},
      {k:'acao',l:'Ação',t:'textarea',rows:2,req:1},{k:'responsavel',l:'Responsável',req:1,list:'pjUsers'},{k:'inicio',l:'Início',t:'date',req:1},{k:'fim',l:'Prazo',t:'date',req:1}],
    after:datalist, validate:function(v){ if(v.fim<v.inicio) return 'O prazo não pode ser antes do início.' },
    submit:function(v){ var o=Object.assign({}, v, {respUids:uidsDe(v.responsavel), origem:texto||'', origemHref:href, origemRef:ref||href, editado:true});
      return A.add('proj_acoes', o).then(function(r){ avisarResp(o, A.get('proj', v.proj)||{nome:'', id:v.proj}); return r }) } });
}
document.addEventListener('click', function(e){ var t=e.target; if(!t || !t.closest) return;
  var b=t.closest('[data-pjorig]'); if(b){ e.preventDefault(); ligarForm(b.dataset.pjorig, b.dataset.pjtxt, b.dataset.pjref); return }
  if(t.closest('[data-pjgo]') && !$('modal').hidden) A.closeModal() });

/* ---------- peças ---------- */
function nAc(n){ return n+(n===1?' ação':' ações') }
function pdcaMini(cur){ return '<span class="pj-mini">'+FASES.map(function(f){ return '<i class="'+(f[0]===cur?'on':'')+'" style="--f:'+COR[f[0]]+'">'+f[0]+'</i>' }).join('')+'</span>' }
function barra(v){ return '<div class="pj-bar"><i style="width:'+Math.round(v*100)+'%"></i></div>' }
function acaoLinha(a, p){ var d=predOf(a), np=(a.prazos||[]).length, nc=(a.coment||[]).length, ck=podeAc(p, a);
  var extra=[a.marco? '◆ marco' : '', np? '<span class="pj-adia" title="'+esc((a.prazos||[]).map(function(z){ return fdate(z.de)+' → '+fdate(z.para)+': '+(z.motivo||'') }).join('\n'))+'">adiada '+np+'×</span>' : '',
    nc? nc+' coment.' : '', d && aberta(d) && aberta(a)? '<span class="'+(emRisco(a)?'pj-late':'')+'">à espera de «'+esc(String(d.acao).slice(0,40))+'»</span>' : '',
    a.origemHref? '<a href="'+esc(a.origemHref)+'" data-stop>'+esc(a.origem||'origem')+' ↗</a>' : ''].filter(Boolean);
  return '<div class="pj-ac'+(atrasada(a)?' late':'')+(aberta(a)?'':' done')+'" data-ac="'+esc(a.id)+'" tabindex="0">'+
    (ck? '<button class="pj-ck'+(aberta(a)?'':' on')+'" data-feita="'+esc(a.id)+'" title="'+(aberta(a)?'Marcar como feita':'Reabrir')+'">'+(aberta(a)?'':'✓')+'</button>' : '')+
    '<div><div>'+esc(a.acao)+'</div><div class="small muted">'+esc(a.responsavel||'–')+' · '+(a.fim? (atrasada(a)? '<b style="color:var(--bad)">atrasada · prazo '+fdate(a.fim)+'</b>' : 'prazo '+fdate(a.fim)) : 'sem prazo')+(a.estado==='Em curso'?' · em curso':'')+
    (extra.length? ' · '+extra.join(' · ') : '')+'</div></div></div>' }

/* Gantt: uma linha por ação, pela ordem das fases e do início. Escala: do início ao fim do projeto (alargada às ações), com os meses e a linha de hoje.
   Marcos: ◆ na data do prazo. Dependência: a barra fica tracejada a vermelho se a ação anterior ainda não acabou e já devia (ou acaba depois do início desta). */
function escala(ini, fim){ var t0=Date.parse(ini), t1=Date.parse(fim)+864e5, span=Math.max(864e5, t1-t0), pos=function(d){ return Math.max(0, Math.min(100, (Date.parse(d)-t0)/span*100)) };
  var meses=[], d=new Date(t0); d.setDate(1); if(d.getTime()<t0) d.setMonth(d.getMonth()+1);
  var passo=Math.max(1, Math.ceil(span/864e5/30/18));   /* no máximo ~18 rótulos */
  while(d.getTime()<t1 && meses.length<40){ meses.push('<span style="left:'+pos(d.toISOString().slice(0,10)).toFixed(2)+'%">'+d.toLocaleDateString('pt-PT',{month:'short', year:'2-digit'})+'</span>'); d.setMonth(d.getMonth()+passo) }
  var hoje=A.today(), lh=hoje>=ini && hoje<=fim? '<b class="pj-hoje" style="left:'+pos(hoje).toFixed(2)+'%" title="Hoje"></b>' : '';
  return {pos:pos, fimPos:function(e){ return pos(maisDias(e, 1)) }, cab:'<div class="pj-gr pj-gh"><div></div><div class="pj-gt">'+meses.join('')+lh+'</div></div>', lh:lh} }
function gantt(p, L){
  L=L.filter(function(a){ return a.inicio || a.fim }); if(!L.length) return '<div class="empty">Sem ações com datas. Acrescente ações com início e prazo para ver o Gantt.</div>';
  var ini=[p.inicio].concat(L.map(function(a){ return a.inicio||a.fim })).filter(Boolean).sort()[0], fim=[p.fim||ini].concat(L.map(function(a){ return a.fim||a.inicio })).filter(Boolean).sort().pop(), E=escala(ini, fim);
  var ord=L.slice().sort(function(a,b){ var fa='PDCA'.indexOf(a.fase), fb='PDCA'.indexOf(b.fase); return fa!==fb? fa-fb : String(a.inicio||'').localeCompare(String(b.inicio||'')) });
  return '<div class="pj-g">'+E.cab+ord.map(function(a){ var s=a.inicio||a.fim, e=a.fim||a.inicio, l=E.pos(s), w=Math.max(0.8, E.fimPos(e)-l), d=predOf(a), r=emRisco(a);
    var tt=a.acao+' · '+fdate(s)+' → '+fdate(e)+' · '+(a.estado||'')+(d? '\nDepois de: '+d.acao+(r? ' (ainda não acabou)' : '') : '');
    var bar=a.marco? '<i class="pj-mk'+(atrasada(a)?' late':'')+(aberta(a)?'':' done')+'" style="left:'+E.fimPos(e).toFixed(2)+'%;background:'+COR[a.fase]+'" title="'+esc(tt)+'"></i>'
      : '<i class="'+(atrasada(a)?'late':'')+(aberta(a)?'':' done')+(r?' risco':'')+'" style="left:'+l.toFixed(2)+'%;width:'+w.toFixed(2)+'%;background:'+COR[a.fase]+'" title="'+esc(tt)+'"></i>';
    return '<div class="pj-gr" data-ac="'+esc(a.id)+'" tabindex="0"><div class="pj-gl"><b style="color:'+COR[a.fase]+'">'+esc(a.fase)+'</b> '+(a.marco?'◆ ':'')+esc(a.acao)+'<small>'+esc(a.responsavel||'')+(d?' · depois de «'+esc(String(d.acao).slice(0,30))+'»':'')+'</small></div>'+
      '<div class="pj-gt">'+E.lh+bar+'</div></div>' }).join('')+'</div>';
}

/* ---------- importar PDCA existentes (Excel) ----------
   Um ou vários ficheiros. Em cada folha procura a linha de cabeçalhos com a coluna da ação (Ação, Acción, Action, Tarefa, Medida…)
   e lê responsável, início, prazo, estado, fase e observações. Projeto de cada ação: a coluna "Projeto", se existir; senão o campo
   "Projeto:" escrito por cima da tabela; senão o nome do ficheiro (ou ficheiro · folha, quando há várias folhas com ações).
   Os ids são fixos (ficheiro + folha + linha): importar de novo atualiza, mas o que foi alterado no FLOW (editado) fica como está. */
function xdata(v){ if(v instanceof Date) return isNaN(v)? '' : v.getFullYear()+'-'+('0'+(v.getMonth()+1)).slice(-2)+'-'+('0'+v.getDate()).slice(-2);   /* data local: toISOString recuava um dia no horário de verão */ if(typeof v==='number' && v>20000 && v<80000) return new Date(Math.round((v-25569)*864e5)).toISOString().slice(0,10);
  var t=String(v||'').trim(), m=/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/.exec(t); if(m) return (m[3].length===2?'20'+m[3]:m[3])+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[1]).slice(-2); m=/^(\d{4})-(\d{2})-(\d{2})/.exec(t); return m? m[0] : '' }
var CAB={acao:/^(acao|acoes|accion|acciones|action|actions|tarefa|tarefas|tarea|tareas|task|tasks|medida|medidas|atividade|actividad|o que|what)/, resp:/^(responsavel|responsaveis|responsable|resp|owner|quem|who|lider)/,
  ini:/^(data (de )?inicio|inicio|fecha (de )?inicio|start|data abertura|abertura|semana (de )?inicio|semana inicial|week start)/, fim:/^(prazo|data (de )?fim|fim|data limite|fecha (tope|fin|limite)|deadline|due|quando|when|data prevista|previsto|semana (de )?(fin|fim|final)|week end)/,
  est:/^(estado|status|situacao|estado da acao|concluido|realizado|feito)/, pct:/^(%|percent|avanco|progresso|realizacao|% realiz)/, fase:/^(fase|etapa|pdca|phase|step)/,
  proj:/^(projeto|projecto|proyecto|project|nome do projeto)$/, obs:/^(obs|observ|comentario|notas|notes|evidencia)/, feita:/^(data (de )?(conclusao|fecho|realizacao)|fecha (cierre|realiz)|closed)/,
  orig:/^(origen|origem|fonte|source|entidade|entidad)$/};
function nCab(x){ return String(x==null?'':x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9% ]+/g,' ').replace(/\s+/g,' ').trim() }
/* "Tarea rel. (Nº)" (referência a uma tarefa noutra folha) não é a coluna da ação */
function eAcao(x){ return CAB.acao.test(x) && !/\b(rel|relacionada|n|no|id|ref)\b/.test(x) }
function faseDe(v){ var t=nCab(v); if(!t) return ''; if(/^p\b|plan/.test(t)) return 'P'; if(/^d\b|^do\b|exec|implement|fazer|hacer/.test(t)) return 'D'; if(/^c\b|check|verif|control|compro/.test(t)) return 'C'; if(/^a\b|^act|agir|actuar|normaliz|padron|estandar/.test(t)) return 'A'; return '' }
function estadoDe(v, pct, feita){ var t=nCab(v), n=typeof pct==='number'? (pct<=1? pct*100 : pct) : parseFloat(String(pct||'').replace(',','.'));
  if(/feit|realiz|conclu|fechad|cerrad|termin|done|closed|complet|^ok$|^sim$|^si$|^x$/.test(t) || n>=100 || feita) return 'Feita';
  if(/curso|andamento|inici|progress|parcial|ongoing|proceso/.test(t) || n>0) return 'Em curso'; return 'Por fazer' }
/* semanas ISO ("W38", "S38", "Sem. 38"): segunda-feira (início) ou sexta (fim); o ano é o que deixa a semana mais perto da data de referência
   (a data "Actualizado el" do ficheiro, ou hoje) */
function segunda(ano, w){ var j4=new Date(Date.UTC(ano,0,4)), d=(j4.getUTCDay()+6)%7; return new Date(j4.getTime()-d*864e5+(w-1)*7*864e5) }
function isoD(d){ return d.toISOString().slice(0,10) }
function semanaNum(v){ var m=/^\s*(?:w|s|sem(?:ana)?\.?|week|kw)\s*(\d{1,2})\s*$/i.exec(String(v==null?'':v)); var w=m? +m[1] : 0; return w>=1 && w<=53? w : 0 }
function semanaData(v, ref, fim){ var w=semanaNum(v); if(!w) return ''; var r=Date.parse(ref||A.today()), y=new Date(r).getUTCFullYear(), best=null;
  [y-1, y, y+1].forEach(function(a){ var d=segunda(a, w); if(!best || Math.abs(d-r)<Math.abs(best-r)) best=d });
  return isoD(fim? new Date(best.getTime()+4*864e5) : best) }
/* estado escrito com as letras do PDCA: P (planeado), PD (a executar), PDC (a verificar), PDCA (fechada) */
function estadoPdca(v){ var t=String(v==null?'':v).replace(/[\s.\-]/g,'').toUpperCase(); if(!/^P(D(CA?)?)?$/.test(t)) return null;
  return {fase:t.slice(-1), estado:t==='PDCA'? 'Feita' : t==='P'? 'Por fazer' : 'Em curso'} }
/* por cima da tabela: título, "Projeto:", "Objetivo:"…, data "Actualizado el: …" e a legenda das siglas dos responsáveis (JC → João Campos) */
function lerTopo(aoa, h){
  var topo={}, sig={}, leg=false;
  for(var r=0;r<h;r++){ var row=aoa[r]||[], cel=row.map(function(v){ return String(v==null?'':v).trim() }), nz=cel.filter(Boolean);
    cel.forEach(function(t, j){ var m=/^\s*([^:]{3,30}):\s*(.*)$/.exec(t), k=nCab(m? m[1] : t), val=m && m[2].trim()? m[2].trim() : String(row[j+1]==null?'':row[j+1]).trim();
      var dt=/(actuali|atuali|update|revis)/.test(nCab(t)) && xdata((/(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})/.exec(t)||[])[1]||row[j+1]); if(dt && !topo.ref) topo.ref=dt;
      if(!val) return;
      if(/^(projeto|projecto|proyecto|project|nome do projeto|titulo)$/.test(k) && !topo.nome) topo.nome=val; else if(/^(objetivo|objectivo|objective|meta)$/.test(k) && !topo.objetivo) topo.objetivo=val;
      else if(/^(responsavel|lider|lider do projeto|owner|dono)/.test(k) && !topo.dono) topo.dono=val; else if(/^(equipa|equipo|team)$/.test(k) && !topo.equipa) topo.equipa=val; else if(/^(area|setor|seccao)$/.test(k) && !topo.area) topo.area=val });
    if(!topo.titulo && r<5){ var tt=nz.filter(function(t){ return t.length>=8 && t.indexOf(':')<0 && !/^(vers|graphicsleader\b)/i.test(t) && !/\|/.test(t) })[0]; if(tt) topo.titulo=tt.replace(/^(plan(o)? de acc?i[oó]n|plano de a[cç](ões|ao|ão)|pdca|action plan|cronograma)\s*[—–:\-]\s*/i,'').trim() }
    if(nz.length && /(legend|leyenda|siglas|responsab)/.test(nCab(nz[0])) && nz.length<=2){ leg=true; continue }
    if(leg){ if(nz.length===2 && nz[0].length<=15) sig[nz[0].toLowerCase()]=nz[1]; else if(nz.length) leg=false } }
  topo.sig=sig; return topo }
function nomeSig(txt, sig){ if(!txt || !Object.keys(sig).length) return txt; return pessoas(txt).map(function(p){ return sig[p.toLowerCase()]||p }).join(' / ') }
function lerFolha(aoa){ var h=-1, c={};
  for(var i=0;i<Math.min(60,aoa.length);i++){ var n=(aoa[i]||[]).map(nCab); if(n.some(eAcao) && n.filter(Boolean).length>=2){ h=i; n.forEach(function(x,j){ if(x && c[x]==null) c[x]=j }); break } }
  if(h<0) return lerCrono(aoa);
  var col=function(re, k0){ var k=Object.keys(c).filter(function(x){ return k0==='acao'? eAcao(x) : re.test(x) })[0]; return k==null? -1 : c[k] }, K={}; Object.keys(CAB).forEach(function(k){ K[k]=col(CAB[k], k) });
  var topo=lerTopo(aoa, h), ref=topo.ref||A.today();
  var g=function(a,k){ return K[k]<0? '' : a[K[k]] }, s=function(a,k){ var v=g(a,k); return String(v==null?'':v).replace(/\s+/g,' ').trim() }, L=[];
  var dt=function(a,k,fim){ var v=g(a,k); return xdata(v) || semanaData(v, ref, fim) };
  for(var r2=h+1;r2<aoa.length;r2++){ var a=aoa[r2]||[], ac=s(a,'acao'); if(!ac || ac.length<3) continue; var fd=xdata(g(a,'feita')), ep=estadoPdca(g(a,'est')), ob=s(a,'obs'), og=s(a,'orig');
    L.push({linha:r2+1, acao:ac, responsavel:nomeSig(s(a,'resp'), topo.sig), inicio:dt(a,'ini'), fim:dt(a,'fim',1), estado:ep? ep.estado : estadoDe(g(a,'est'), g(a,'pct'), fd), fase:faseDe(g(a,'fase')) || (ep? ep.fase : ''),
      proj:s(a,'proj'), obs:[ob, og? 'Origem: '+og : ''].filter(Boolean).join(' · '), feitaEm:fd}) }
  return {L:L, topo:topo, cols:Object.keys(K).filter(function(k){ return K[k]>=0 })} }
/* cronograma em grelha: uma linha por etapa e colunas por períodos de semanas ("W27-W31") ou semanas ("W38"), marcadas com ■ / x.
   Ano: da linha dos meses por cima ("Jul-26") ou da data de referência; a semana que volta a 1 passa para o ano seguinte.
   Cada etapa vira uma ação (fase D); com uma só coluna e nome de marco (FAT, SAT, PEM, entrega…) fica como marco;
   etapas que acabam antes da data "Actualizado el" do ficheiro entram como feitas. */
function lerCrono(aoa){
  var per=function(v){ var t=String(v==null?'':v).trim(), m=/^(?:w|s|sem\.?)?\s*(\d{1,2})\s*[-–a]\s*(?:w|s|sem\.?)?\s*(\d{1,2})$/i.exec(t); if(m) return [+m[1], +m[2]]; var w=semanaNum(t); return w? [w, w] : null };
  var h=-1, cols=[];
  for(var i=0;i<Math.min(40,aoa.length);i++){ var cs=[]; (aoa[i]||[]).forEach(function(v,j){ var p=per(v); if(p && p[0]<=53 && p[1]<=53) cs.push({j:j, a:p[0], b:p[1]}) }); if(cs.length>=3){ h=i; cols=cs; break } }
  if(h<0) return null;
  var topo=lerTopo(aoa, h), ref=topo.ref||A.today(), y0=null, up=aoa[h-1]||[], v0=up[cols[0].j];
  if(v0 instanceof Date) y0=v0.getFullYear(); else { var m=/[-\/ ](\d{2}|\d{4})\s*$/.exec(String(v0||'')); if(m) y0=m[1].length===2? 2000+(+m[1]) : +m[1] }
  if(!y0){ var d0=semanaData('W'+cols[0].a, ref); y0=+d0.slice(0,4); if(cols[0].a>=50 && d0.slice(5,7)==='01') y0-- }
  var y=y0, prev=0; cols.forEach(function(c){ if(c.a<prev) y++; c.ya=y; if(c.b<c.a) y++; c.yb=y; prev=c.b });
  var c0=cols[0].j, L=[];
  for(var r=h+1;r<aoa.length;r++){ var row=aoa[r]||[], nome=''; for(var j=0;j<c0;j++){ var t=String(row[j]==null?'':row[j]).trim(); if(t){ nome=t; break } } if(!nome || nome.length<3) continue;
    var mk=cols.filter(function(c){ var t=String(row[c.j]==null?'':row[c.j]).trim(); return t && !/^(0|no|não|-)$/i.test(t) }); if(!mk.length) continue;
    var ini=isoD(segunda(mk[0].ya, mk[0].a)), fim=isoD(new Date(segunda(mk[mk.length-1].yb, mk[mk.length-1].b).getTime()+4*864e5));
    L.push({linha:r+1, acao:nome, responsavel:'', inicio:ini, fim:fim, estado:topo.ref && fim<topo.ref? 'Feita' : 'Por fazer', fase:'D', proj:'', obs:'Cronograma', feitaEm:'',
      marco:mk.length===1 && /\b(fat|sat|pem|entrega|adjudica|descarga|arranque|go live|aceita|acepta)/i.test(nome)}) }
  return {L:L, topo:topo, cols:['cronograma']} }
function importarForm(){
  var G=null;
  A.showModal('<h2>Importar PDCA existentes</h2><p class="muted" style="margin:0">Escolha um ou vários Excel de PDCA. Em cada folha procuro a tabela de ações (coluna Ação / Acción / Tarea / Tarefa / Medida) e leio responsável (também por siglas, com a legenda), início e prazo (datas ou semanas W38), estado (também P / PD / PDC / PDCA), fase e observações; um cronograma em grelha (■ por semanas) entra como etapas no Gantt. Cada ficheiro passa a um projeto, ou vários se houver uma coluna “Projeto”. Pode importar de novo: as ações alteradas no FLOW ficam como estão.</p>'+
    '<label class="fld">Ficheiros Excel<input type="file" id="pmF" accept=".xlsx,.xls,.xlsm,.csv" multiple></label><div id="pmL" class="small"></div>'+
    '<div class="foot"><span class="err" id="pmE"></span><button class="btn" id="pmX">Fechar</button><button class="btn primary" id="pmOk" disabled>Importar</button></div>',
  function(){ $('pmX').onclick=A.closeModal;
    $('pmF').onchange=async function(e){ var fs=[].slice.call(e.target.files||[]); if(!fs.length) return; $('pmL').textContent='A ler…'; G={};
      try{ await A.loadX() }catch(err){ $('pmL').textContent='Não foi possível carregar o leitor de Excel.'; return }
      for(var i=0;i<fs.length;i++){ var f=fs[i], base=f.name.replace(/\.[^.]+$/,''), wb;
        try{ wb=XLSX.read(await f.arrayBuffer(),{type:'array', cellDates:true}) }catch(err){ G['erro|'+f.name]={erro:'Não foi possível ler '+f.name}; continue }
        var folhas=wb.SheetNames.map(function(n){ return {n:n, x:lerFolha(XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:true,defval:''}))} }).filter(function(y){ return y.x && y.x.L.length });
        if(!folhas.length){ G['erro|'+f.name]={erro:f.name+': não encontrei uma tabela com a coluna da ação.'}; continue }
        /* todas as folhas do ficheiro no mesmo projeto (plano de ações + cronograma), com o título da primeira folha; a coluna "Projeto" ou "Projeto:" separam */
        var tit=(folhas.filter(function(y){ return y.x.topo.titulo })[0]||{x:{topo:{}}}).x.topo.titulo;
        folhas.forEach(function(y){ y.x.L.forEach(function(a){ var nome=a.proj || y.x.topo.nome || tit || base, k=A.norm(nome);
          var gr=G[k]=G[k]||{nome:nome, topo:{}, L:[], fontes:{}}; ['nome','objetivo','dono','equipa','area'].forEach(function(t){ if(y.x.topo[t] && !gr.topo[t]) gr.topo[t]=y.x.topo[t] }); gr.fontes[f.name+' · '+y.n]=1;
          a.id=A.idKey('imp_'+A.norm(base)+'_'+A.norm(y.n)+'_'+a.linha); gr.L.push(a) }) }) }
      var grupos=Object.keys(G).filter(function(k){ return !G[k].erro }), erros=Object.keys(G).filter(function(k){ return G[k].erro }).map(function(k){ return G[k].erro });
      var ops=projetos().filter(podeEd).sort(function(a,b){ return String(a.nome).localeCompare(String(b.nome)) });
      $('pmL').innerHTML=(grupos.length? '<table class="t"><thead><tr><th>Projeto</th><th class="n">Ações</th><th>Importar para</th></tr></thead><tbody>'+grupos.map(function(k){ var gr=G[k], ab=gr.L.filter(function(a){ return a.estado!=='Feita' }).length,
          ex=ops.filter(function(p){ return A.norm(p.nome)===k })[0];
          return '<tr><td><input data-pmn="'+esc(k)+'" value="'+esc(gr.nome)+'" style="width:100%"><div class="small muted">'+esc(Object.keys(gr.fontes).join(', '))+'</div></td><td class="n">'+gr.L.length+'<div class="small muted">'+ab+' em aberto</div></td>'+
            '<td><select data-pmp="'+esc(k)+'"><option value="">Novo projeto</option>'+ops.map(function(p){ return '<option value="'+esc(p.id)+'"'+(ex&&ex.id===p.id?' selected':'')+'>'+esc(p.nome)+'</option>' }).join('')+'<option value="-">Não importar</option></select></td></tr>' }).join('')+'</tbody></table>' : '')+
        (erros.length? '<p style="color:var(--bad)">'+erros.map(esc).join('<br>')+'</p>' : '')+
        (grupos.length? '<p class="muted">Sem coluna “Fase” (nem estado P / PD / PDC / PDCA), as ações entram em D · Executar. Mude depois a fase de cada ação ou do projeto em “Editar”.</p>' : '');
      $('pmOk').disabled=!grupos.length };
    $('pmOk').onclick=async function(){ var b=this; b.disabled=true; var nP=0, nA=0, nS=0;
      try{ for(var k in G){ var gr=G[k]; if(gr.erro) continue; var sel=document.querySelector('[data-pmp="'+CSS.escape(k)+'"]'), dest=sel? sel.value : ''; if(dest==='-') continue;
          var nome=(document.querySelector('[data-pmn="'+CSS.escape(k)+'"]')||{}).value||gr.nome, pid=dest, L=gr.L;
          var dI=L.map(function(a){ return a.inicio }).filter(Boolean).sort(), dF=L.map(function(a){ return a.fim }).filter(Boolean).sort(), fs0=L.filter(aberta), fase=fs0.length? 'PDCA'.charAt(Math.min.apply(null, fs0.map(function(a){ return 'PDCA'.indexOf(a.fase||'D') }))) : 'A';
          if(!pid){ pid=A.idKey('pj_'+A.norm(nome)); var ant=A.get('proj', pid);
            var o=Object.assign({estado:'Em curso', fase:fase, inicio:dI[0]||A.today(), fim:dF[dF.length-1]||'', notas:{}, docs:[]}, gr.topo, {nome:nome}, ant? A.clean(ant) : {}, {importadoDe:Object.keys(gr.fontes), importadoEm:A.nowIso()});
            if(!ant || !ant.editado){ o.donoUids=uidsDe(o.dono||''); await A.put('proj', pid, o); nP++ } }
          for(var i=0;i<L.length;i+=20){ await Promise.all(L.slice(i,i+20).map(function(a){ var d=A.get('proj_acoes', a.id); if(d && d.editado){ nS++; return null } nA++;
            var x={proj:pid, fase:a.fase||'D', acao:a.acao, responsavel:a.responsavel, respUids:uidsDe(a.responsavel), inicio:a.inicio||a.fim||'', fim:a.fim||a.inicio||'', estado:a.estado, obs:a.obs, marco:!!a.marco, origem:'importação', linha:a.linha, importadoEm:A.nowIso()};
            if(a.estado==='Feita') x.feitaEm=a.feitaEm||a.fim||A.today(); return A.put('proj_acoes', a.id, x) })); $('pmE').textContent='A gravar… '+nA+' ações' } }
        A.closeModal(); A.toast(nA+' ações importadas'+(nP? ' em '+nP+' projeto'+(nP>1?'s':'') : '')+(nS? ' ('+nS+' alteradas no FLOW ficaram como estavam)' : '')+'.') }
      catch(err){ $('pmE').textContent=err&&err.user? err.message : 'Não foi possível gravar ('+nA+' gravadas).'; b.disabled=false } };
  });
}

/* ---------- exportar, resumo por e-mail ---------- */
function ordAcoes(L){ return L.slice().sort(function(a,b){ return ('PDCA'.indexOf(a.fase)-'PDCA'.indexOf(b.fase)) || String(a.fim||'').localeCompare(String(b.fim||'')) }) }
async function exportarXlsx(p){
  try{ await A.loadX() }catch(e){ A.toast('Não foi possível carregar o leitor de Excel.'); return }
  var L=ordAcoes(acoes(p.id)), I=p.ind||{};
  var info=[['Projeto',p.nome],['Objetivo',p.objetivo||''],['Responsável',p.dono||''],['Equipa',p.equipa||''],['Área',p.area||''],['Estado',p.estado||''],['Fase atual',(p.fase||'')+' · '+faseNome(p.fase)],
    ['Início',p.inicio||''],['Fim previsto',p.fim||''],['Pasta',p.pasta||''],['Indicador',I.nome? I.nome+(I.un?' ('+I.un+')':'')+' · base '+(I.base==null?'–':I.base)+' · meta '+(I.meta==null?'–':I.meta) : ''],[],['Exportado do FLOW em',A.today()]];
  FASES.forEach(function(f){ var n=(p.notas||{})[f[0]]; if(n) info.push([f[0]+' · '+f[1], n]) });
  var ac=[['Fase','Ação','Responsável','Início','Prazo','Estado','Feita em','Marco','Depois de','Adiamentos','Histórico de prazos','Comentários','Notas','Origem']].concat(L.map(function(a){ var d=predOf(a);
    return [a.fase, a.acao, a.responsavel||'', a.inicio||'', a.fim||'', a.estado||'', a.feitaEm||'', a.marco?'sim':'', d? d.acao : '', (a.prazos||[]).length||'',
      (a.prazos||[]).map(function(z){ return z.de+' → '+z.para+': '+(z.motivo||'') }).join('\n'), (a.coment||[]).map(function(c){ return String(c.em||'').slice(0,10)+' '+(c.por||'')+': '+(c.t||'')+(c.url?' '+c.url:'') }).join('\n'), a.obs||'', a.origem||''] }));
  var wb=XLSX.utils.book_new(), w1=XLSX.utils.aoa_to_sheet(info), w2=XLSX.utils.aoa_to_sheet(ac);
  w1['!cols']=[{wch:22},{wch:90}]; w2['!cols']=[{wch:5},{wch:60},{wch:22},{wch:11},{wch:11},{wch:10},{wch:11},{wch:6},{wch:30},{wch:6},{wch:40},{wch:50},{wch:40},{wch:20}];
  XLSX.utils.book_append_sheet(wb, w1, 'Projeto'); XLSX.utils.book_append_sheet(wb, w2, 'Ações');
  if((p.medicoes||[]).length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Data','Valor','Nota','Por']].concat(p.medicoes.map(function(m){ return [m.data, m.v, m.nota||'', m.por||''] }))), 'Indicador');
  XLSX.writeFile(wb, 'PDCA_'+String(p.nome).replace(/[^\wÀ-ÿ-]+/g,'_').slice(0,50)+'_'+A.today()+'.xlsx');
}
function tabelaAcoes(L){ return L.length? '<table><thead><tr><th></th><th>Ação</th><th>Responsável</th><th>Prazo</th><th>Estado</th></tr></thead><tbody>'+ordAcoes(L).map(function(a){
  return '<tr><td>'+fBadge(a.fase)+'</td><td>'+(a.marco?'◆ ':'')+esc(a.acao)+((a.prazos||[]).length? ' <span class="m">(adiada '+a.prazos.length+'×)</span>' : '')+'</td><td>'+esc(a.responsavel||'')+'</td><td class="'+(atrasada(a)?'late':'')+'">'+(a.fim? fdate(a.fim) : '–')+'</td><td class="e">'+esc(a.estado||'')+(a.feitaEm? '<br><span class="m">'+fdate(a.feitaEm)+'</span>' : '')+'</td></tr>' }).join('')+'</tbody></table>' : '<p class="m">Sem ações.</p>' }
function exportarPdf(p){
  var L=tabOrd(acoes(p.id)), I=p.ind||{}, pts=I.nome? indPts(p)||[] : [], ult=pts.length? pts[pts.length-1] : null, at=L.filter(atrasada).length;
  var c='<div class="cab">'+(p.img? '<img class="pimg" src="'+esc(p.img)+'" alt="">' : '')+'<div><h1>'+esc(p.nome)+'</h1><div class="m">'+esc([p.dono? 'Responsável: '+p.dono : '', p.equipa? 'Equipa: '+p.equipa : '', p.area, p.estado, (p.inicio? semTxt(p.inicio) : '')+(p.fim? ' → '+semTxt(p.fim) : '')].filter(Boolean).join(' · '))+'</div>'+
      '<div class="res"><b>'+L.length+'</b> ações · <b>'+L.filter(function(a){ return !aberta(a) }).length+'</b> concluídas · <b'+(at?' class="late"':'')+'>'+at+'</b> atrasadas · impresso em '+fdate(A.today())+'</div></div></div>'+
    (p.objetivo? '<div class="nota"><b>Objetivo.</b> '+esc(p.objetivo)+'</div>' : '')+
    (I.nome? '<div class="nota"><b>Indicador.</b> '+esc(I.nome)+' · base '+(I.base==null?'–':fmt(I.base,1))+' · meta '+(I.meta==null?'–':fmt(I.meta,1))+(ult? ' · último '+fmt(ult.y,1)+' ('+fdate(ult.x)+')' : '')+' '+esc(I.un||'')+'</div>' : '')+
    FASES.map(function(f){ var n=(p.notas||{})[f[0]]; return n? '<div class="nota"><b>'+esc(f[0]+' · '+f[1])+'.</b> '+esc(n)+'</div>' : '' }).join('')+
    '<table><thead><tr><th>N.º</th><th>PDCA</th><th>Ação</th><th>Responsável</th><th>Início</th><th>Fim previsto</th><th>Fim real</th><th>Observações</th></tr></thead><tbody>'+
    L.map(function(a,i){ return '<tr'+(atrasada(a)?' class="atr"':'')+'><td class="c">'+(i+1)+'</td><td>'+codBadge(a)+'</td><td>'+esc(a.acao)+((a.prazos||[]).length? ' <span class="m">(adiada '+a.prazos.length+'×)</span>' : '')+'</td><td>'+esc(a.responsavel||'')+'</td>'+
      '<td class="c">'+(semTxt(a.inicio)||'–')+'</td><td class="c'+(atrasada(a)?' late':'')+'">'+(semTxt(a.fim)||'–')+'</td><td class="c">'+(a.feitaEm? fdate(a.feitaEm) : '')+'</td><td class="o">'+esc(a.obs||'')+'</td></tr>' }).join('')+'</tbody></table>'+
    ((p.docs||[]).length? '<h2>Documentos</h2>'+p.docs.map(function(d){ return '<div>'+esc(d.titulo)+' <span class="m">('+esc(d.tipo||'')+') '+esc(d.url)+'</span></div>' }).join('') : '');
  imprimir('PDCA '+p.nome, c, true);
}
function emails(p, L){ var u={}; (p.donoUids||[]).concat(p.equipaUids||[]).forEach(function(id){ u[id]=1 }); L.forEach(function(a){ (a.respUids||[]).forEach(function(id){ u[id]=1 }) });
  return users().filter(function(x){ return u[x.id] && x.email }).map(function(x){ return x.email }) }
function resumoEmail(p){
  var L=acoes(p.id), ab=ordAcoes(L.filter(aberta)), at=ab.filter(atrasada), br=ab.filter(function(a){ return !atrasada(a) && a.fim && A.days(A.today(), a.fim)<=14 }), resto=ab.filter(function(a){ return at.indexOf(a)<0 && br.indexOf(a)<0 });
  var lin=function(a){ return '- ['+a.fase+'] '+a.acao+' · '+(a.responsavel||'?')+' · prazo '+(a.fim? fdate(a.fim) : '–') };
  var corpo='Ponto de situação do projeto '+p.nome+' ('+fdate(A.today())+')\n'+'Fase '+(p.fase||'')+' · '+faseNome(p.fase)+' · '+Math.round(progresso(L)*100)+'% das ações feitas\n\n'+
    (at.length? 'EM ATRASO ('+at.length+')\n'+at.map(lin).join('\n')+'\n\n' : '')+(br.length? 'PRÓXIMAS 2 SEMANAS ('+br.length+')\n'+br.map(lin).join('\n')+'\n\n' : '')+
    (resto.length? 'OUTRAS EM ABERTO ('+resto.length+')\n'+resto.slice(0,15).map(lin).join('\n')+(resto.length>15? '\n… e mais '+(resto.length-15) : '')+'\n\n' : '')+
    'Atualizem as vossas ações no FLOW: '+location.href.split('#')[0]+link(p.id);
  if(corpo.length>1800) corpo=corpo.slice(0,1750)+'\n…\nVer tudo no FLOW: '+location.href.split('#')[0]+link(p.id);   /* o mailto não aguenta textos muito longos */
  location.href='mailto:'+emails(p, L).join(';')+'?subject='+encodeURIComponent('Projeto '+p.nome+' · ponto de situação')+'&body='+encodeURIComponent(corpo);
}

/* ---------- modo reunião: uma ação em aberto de cada vez, decisão na hora, ata no fim ---------- */
function reuniao(p){
  var ids=ordAcoes(acoes(p.id).filter(aberta)).map(function(a){ return a.id }), i=0, reg=[], presentes='';
  if(!ids.length){ A.toast('Não há ações em aberto neste projeto.'); return }
  var gravar=function(a, o, txt){ var n=Object.assign({}, A.clean(a), o, {editado:true}); reg.push({acao:a.acao, resp:a.responsavel, txt:txt});
    return A.put('proj_acoes', a.id, n).then(function(){ A.toast('Registado.'); if(i<ids.length-1) i++; ver() }).catch(function(){ A.toast('Não foi possível guardar.') }) };
  var ver=function(){ var a=A.get('proj_acoes', ids[i]); if(!a){ i=Math.min(i+1, ids.length-1); }
    a=A.get('proj_acoes', ids[i])||{}; var d=predOf(a), hist=historico(a);
    A.showModal('<h2>Reunião · '+esc(p.nome)+' <span class="small muted">'+(i+1)+' de '+ids.length+'</span></h2>'+
      (i===0? '<label class="fld">Presentes<input id="rmPr" value="'+esc(presentes)+'" list="pjUsers" placeholder="Nomes separados por /"></label>' : '<p class="small muted" style="margin:0">Presentes: '+esc(presentes||'–')+'</p>')+
      '<div class="pj-reu"><div class="small" style="color:'+COR[a.fase]+';font-weight:700">'+esc(a.fase+' · '+faseNome(a.fase))+(a.marco?' · ◆ marco':'')+'</div><div class="pj-reu-t">'+esc(a.acao||'')+'</div>'+
        '<div class="small muted">'+esc(a.responsavel||'–')+' · '+(a.fim? (atrasada(a)? '<b style="color:var(--bad)">atrasada · prazo '+fdate(a.fim)+'</b>' : 'prazo '+fdate(a.fim)) : 'sem prazo')+' · '+esc(a.estado||'')+(d? ' · depois de «'+esc(d.acao)+'» ('+esc(d.estado||'')+')' : '')+'</div>'+
        (a.estado==='Feita'? '<div class="pill ok" style="margin-top:6px">Feita</div>' : '')+hist+'</div>'+
      '<div class="pj-reu-g"><label class="fld">Novo prazo<input type="date" id="rmD" value="'+esc(a.fim||'')+'"></label><label class="fld">Motivo<input id="rmM" placeholder="Porque muda o prazo"></label></div>'+
      '<label class="fld">Comentário<textarea id="rmC" rows="2" placeholder="Ponto de situação, decisão, o que falta"></textarea></label>'+
      '<div class="foot"><span class="err" id="rmE"></span><button class="btn" id="rmAnt"'+(i?'':' disabled')+'>← Anterior</button><button class="btn" id="rmSeg"'+(i<ids.length-1?'':' disabled')+'>Seguinte →</button>'+
        '<button class="btn" id="rmCom">Guardar comentário</button><button class="btn" id="rmPz">Guardar novo prazo</button>'+(a.estado!=='Feita'? '<button class="btn primary" id="rmOk">Feita</button>' : '')+'<button class="btn" id="rmFim">Terminar e gerar ata</button></div>',
    function(box){ datalist(box);
      var pr=function(){ if($('rmPr')) presentes=$('rmPr').value.trim() };
      $('rmAnt').onclick=function(){ pr(); i--; ver() }; $('rmSeg').onclick=function(){ pr(); i++; ver() };
      if($('rmOk')) $('rmOk').onclick=function(){ pr(); var c=$('rmC').value.trim(), o={estado:'Feita', feitaEm:A.today()}; if(c) o.coment=(a.coment||[]).concat([{t:c, url:'', por:eu(), em:A.nowIso()}]); gravar(a, o, 'Feita'+(c? ' · '+c : '')) };
      $('rmCom').onclick=function(){ pr(); var c=$('rmC').value.trim(); if(!c){ $('rmE').textContent='Escreva o comentário.'; return } gravar(a, {coment:(a.coment||[]).concat([{t:c, url:'', por:eu(), em:A.nowIso()}])}, c) };
      $('rmPz').onclick=function(){ pr(); var d2=$('rmD').value, m=$('rmM').value.trim(); if(!d2 || d2===a.fim){ $('rmE').textContent='Escolha o novo prazo.'; return } if(!m){ $('rmE').textContent='Escreva o motivo.'; return }
        if(a.inicio && d2<a.inicio){ $('rmE').textContent='O prazo não pode ser antes do início.'; return }
        var o={fim:d2, prazos:(a.prazos||[]).concat([{de:a.fim||'', para:d2, motivo:m, por:eu(), em:A.nowIso()}])}, c=$('rmC').value.trim(); if(c) o.coment=(a.coment||[]).concat([{t:c, url:'', por:eu(), em:A.nowIso()}]);
        gravar(a, o, 'Novo prazo '+fdate(d2)+' · '+m+(c? ' · '+c : '')) };
      $('rmFim').onclick=function(){ pr(); A.closeModal(); ata(p, reg, presentes) } });
  };
  ver();
}
function ata(p, reg, presentes){
  var L=acoes(p.id), ab=L.filter(aberta);
  imprimir('Ata '+p.nome+' '+A.today(), '<h1>Ata de reunião · '+esc(p.nome)+'</h1><div class="m">'+fdate(A.today())+(presentes? ' · Presentes: '+esc(presentes) : '')+' · Fase '+esc((p.fase||'')+' · '+faseNome(p.fase))+' · '+Math.round(progresso(L)*100)+'% das ações feitas</div>'+
    '<h2>Decisões da reunião</h2>'+(reg.length? '<table><thead><tr><th>Ação</th><th>Responsável</th><th>Decisão</th></tr></thead><tbody>'+reg.map(function(r){ return '<tr><td>'+esc(r.acao)+'</td><td>'+esc(r.resp||'')+'</td><td>'+esc(r.txt)+'</td></tr>' }).join('')+'</tbody></table>' : '<p class="m">Sem decisões registadas.</p>')+
    '<h2>Ações em aberto ('+ab.length+')</h2>'+tabelaAcoes(ab));
}

/* ---------- portefólio: todos os projetos num Gantt, filtros e carga de ações por pessoa ---------- */
var PF={};
function portefolio(){
  var ano=PF.ano||String(new Date().getFullYear()), Pall=projetos().filter(function(p){ return p.estado!=='Cancelado' });
  var anos=Array.from(new Set(Pall.map(function(p){ return String(p.inicio||'').slice(0,4) }).concat(Pall.map(function(p){ return String(p.fim||'').slice(0,4) })).concat([String(new Date().getFullYear())]).filter(Boolean))).sort().reverse();
  var areas=Array.from(new Set(Pall.map(function(p){ return p.area }).filter(Boolean))).sort(), donos=Array.from(new Set(Pall.map(function(p){ return p.dono }).filter(Boolean))).sort();
  var P=Pall.filter(function(p){ var a0=String(p.inicio||'0000'), a1=String(p.fim||'9999'); return (ano==='todos' || (a0.slice(0,4)<=ano && a1.slice(0,4)>=ano)) && (!PF.area || p.area===PF.area) && (!PF.dono || p.dono===PF.dono) })
    .sort(function(a,b){ return String(a.inicio||'').localeCompare(String(b.inicio||'')) });
  var sel=function(k, L, todos, v){ return '<select data-pf="'+k+'"><option value="">'+esc(todos)+'</option>'+L.map(function(x){ var y=Array.isArray(x)? x : [x,x]; return '<option value="'+esc(y[0])+'"'+(String(y[0])===String(v)?' selected':'')+'>'+esc(y[1])+'</option>' }).join('')+'</select>' };
  var filt='<div class="filters">'+sel('ano', [['todos','Todos os anos']].concat(anos), 'Ano', ano).replace('<option value="">Ano</option>','')+sel('area', areas, 'Todas as áreas', PF.area||'')+sel('dono', donos, 'Todos os responsáveis', PF.dono||'')+'</div>';
  if(!P.length) return filt+'<div class="panel empty">Sem projetos com estes filtros.</div>';
  var ini=ano==='todos'? P.map(function(p){ return p.inicio }).filter(Boolean).sort()[0] : ano+'-01-01', fim=ano==='todos'? P.map(function(p){ return p.fim||p.inicio }).filter(Boolean).sort().pop() : ano+'-12-31', E=escala(ini, fim);
  var rows=P.map(function(p){ var L=acoes(p.id), at=L.filter(atrasada).length, pr=progresso(L), s=p.inicio||ini, e=p.fim||L.map(function(a){ return a.fim }).filter(Boolean).sort().pop()||s, l=E.pos(s), w=Math.max(0.8, E.fimPos(e)-l), late=at || (p.fim && p.fim<A.today() && (p.estado||'Em curso')==='Em curso');
    var mk=L.filter(function(a){ return a.marco && a.fim }).map(function(a){ return '<i class="pj-mk'+(aberta(a)?'':' done')+'" style="left:'+E.fimPos(a.fim).toFixed(2)+'%;background:var(--fg)" title="'+esc('◆ '+a.acao+' · '+fdate(a.fim))+'"></i>' }).join('');
    return '<div class="pj-gr" data-href="'+link(p.id)+'" tabindex="0"><div class="pj-gl">'+pdcaMini(p.fase||'P')+' <b>'+esc(p.nome)+'</b><small>'+esc(p.dono||'')+' · '+Math.round(pr*100)+'% feitas'+(at? ' · <span class="pj-late">'+at+' atrasada'+(at>1?'s':'')+'</span>' : '')+(p.estado&&p.estado!=='Em curso'? ' · '+esc(p.estado) : '')+'</small></div>'+
      '<div class="pj-gt">'+E.lh+'<i class="pj-pf'+(late?' late':'')+(p.estado==='Concluído'?' done':'')+'" style="left:'+l.toFixed(2)+'%;width:'+w.toFixed(2)+'%;--f:'+COR[p.fase||'P']+'" title="'+esc(p.nome+' · '+fdate(s)+' → '+fdate(e))+'"><s style="width:'+Math.round(pr*100)+'%"></s></i>'+mk+'</div></div>' }).join('');
  /* carga: ações em aberto por pessoa (cada nome de "A / B" conta para os dois) nos projetos filtrados */
  var ids={}, G={}; P.forEach(function(p){ ids[p.id]=1 });
  acoes().filter(function(a){ return ids[a.proj] && aberta(a) }).forEach(function(a){ pessoas(a.responsavel||'(sem responsável)').forEach(function(n){ var g=G[n]=G[n]||{n:0, at:0, br:0}; g.n++; if(atrasada(a)) g.at++; else if(a.fim && A.days(A.today(), a.fim)<=14) g.br++ }) });
  var carga=Object.keys(G).sort(function(a,b){ return G[b].n-G[a].n }).slice(0,25).map(function(k){ var g=G[k]; return {l:k, v:g.n, s:'('+(g.at? g.at+' atrasada'+(g.at>1?'s':'')+', ' : '')+g.br+' nas próximas 2 sem.)', c:g.at? 'var(--st-crit)' : g.br>=3? 'var(--st-warn)' : 'var(--st-good)'} });
  var tot=P.length, atr=P.filter(function(p){ return acoes(p.id).some(atrasada) }).length;
  return filt+A.kpis([{v:tot, l:'Projetos'},{v:P.filter(function(p){ return (p.estado||'Em curso')==='Em curso' }).length, l:'Em curso'},{v:atr, l:'Com ações atrasadas', cls:atr?'bad':''},
      {v:FASES.map(function(f){ return f[0]+' '+P.filter(function(p){ return (p.fase||'P')===f[0] && (p.estado||'Em curso')==='Em curso' }).length }).join(' · '), l:'Em curso por fase'}])+
    '<div class="panel"><h2>Gantt dos projetos</h2><p class="small muted" style="margin:2px 0 8px">Barra = duração do projeto, parte cheia = ações feitas, contorno vermelho = ações atrasadas ou fim ultrapassado, ◆ = marcos.</p><div class="pj-g">'+E.cab+rows+'</div></div>'+
    '<div class="panel" style="margin-top:14px"><h2>Carga de ações por pessoa</h2><p class="small muted" style="margin:2px 0 8px">Ações em aberto nos projetos acima. Vermelho = tem ações atrasadas; laranja = 3 ou mais a acabar nas próximas 2 semanas.</p>'+
      Charts.hbars({rows:carga, unit:'ações', dec:0, empty:'Sem ações em aberto.'})+'</div>';
}

/* ---------- vista: lista de projetos ---------- */
A.register('projetos',{
  html:function(){
    var est=A.tab('pjEst','Em curso');
    var head=A.head({c:C, mod:MOD, title:'Projetos', p:'Todos os PDCA de projeto no mesmo sítio: plano, ações, Gantt, documentos e a pasta de cada projeto.',
        acts:escreve()? '<button class="btn" id="pjImp">Importar PDCA (Excel)</button><button class="btn primary" id="pjNovo">+ Novo projeto</button>' : ''})+
      A.tabs('pjEst',[['Em curso','Em curso'],['meus','Os meus'],['Concluído','Concluídos'],['todos','Todos'],['port','Portefólio']], est);
    if(est==='port') return head+portefolio();
    var P=projetos().filter(function(p){ return est==='todos' || (est==='meus'? (p.donoUids||[]).concat(p.equipaUids||[]).indexOf(S.uid)>=0 || temNome(p.dono, eu()) || temNome(p.equipa, eu()) || acoes(p.id).some(minha) : (p.estado||'Em curso')===est) })
      .sort(function(a,b){ return String(a.nome).localeCompare(String(b.nome)) });
    var meus=acoes().filter(function(a){ return aberta(a) && minha(a) }).sort(A.by('fim'));
    var tiles=P.map(function(p){ var L=acoes(p.id), at=L.filter(atrasada).length, pr=progresso(L);
      return '<a class="tile pj-tile" href="'+link(p.id)+'" style="--c:'+COR[p.fase||'P']+'">'+(p.img? '<span class="pj-ti"><img src="'+esc(p.img)+'" alt="" loading="lazy"></span>' : '')+'<div class="pj-tt">'+pdcaMini(p.fase||'P')+(p.estado&&p.estado!=='Em curso'?'<span class="pill mute">'+esc(p.estado)+'</span>':'')+'</div>'+
        '<b>'+esc(p.nome)+'</b><span class="small muted">'+esc([p.dono, p.area].filter(Boolean).join(' · '))+'</span>'+barra(pr)+
        '<span class="small">'+nAc(L.length)+' · '+Math.round(pr*100)+'% feitas'+(at?' · <span class="pj-late">'+at+' atrasada'+(at>1?'s':'')+'</span>':'')+(p.fim?' · fim '+fdate(p.fim):'')+'</span></a>' }).join('');
    return head+
      (meus.length? '<div class="panel" style="margin-bottom:14px"><h2>As minhas ações em aberto</h2>'+meus.map(function(a){ var p=A.get('proj', a.proj)||{};
        return '<a class="pj-minha" href="'+link(a.proj)+'"><span class="pill'+(atrasada(a)?' bad':' mute')+'">'+(a.fim? fdate(a.fim) : 'sem prazo')+'</span> <b>'+esc(p.nome||'Projeto')+'</b> · '+esc(a.acao)+(emRisco(a)? ' <span class="pj-late">· à espera de outra ação</span>' : '')+'</a>' }).join('')+'</div>' : '')+
      (P.length? '<div class="tiles">'+tiles+'</div>' : '<div class="panel empty">Ainda não há projetos '+(est==='todos'?'':'nesta lista')+'. '+(escreve()?'Carregue em “+ Novo projeto”.':'')+'</div>');
  },
  bind:function(r){ if($('pjNovo')) $('pjNovo').onclick=function(){ projForm(null) }; if($('pjImp')) $('pjImp').onclick=importarForm;
    r.querySelectorAll('[data-pf]').forEach(function(s){ s.onchange=function(){ PF[s.dataset.pf]=s.value; A.render() } });
    r.querySelectorAll('[data-href]').forEach(function(el){ var go=function(){ location.hash=el.dataset.href }; el.onclick=go; el.onkeydown=function(e){ if(e.key==='Enter') go() } }) }
});

/* ---------- vista em tabela (como o PDCA em Excel): uma linha por ação, editável na própria linha ----------
   Coluna PDCA: P / PD / PDC / PDCA é a fase e o estado ao mesmo tempo (PDCA = concluída), como no Excel da equipa.
   Início e fim previsto por semana (input week: o calendário mostra as semanas); fim real = data em que ficou feita.
   Responsável: escreve-se ou escolhe-se da lista (utilizadores do FLOW + nomes já usados nos projetos), por isso é fácil acrescentar alguém.
   Mudar o fim previsto pede o motivo (histórico); mudar o responsável ou acrescentar uma linha envia o email ao responsável. */
function respLista(){ var o={}; users().forEach(function(u){ o[nomeU(u)]=1 }); acoes().forEach(function(a){ pessoas(a.responsavel).forEach(function(n){ o[n]=1 }) });
  projetos().forEach(function(p){ pessoas(p.dono).concat(pessoas(p.equipa)).forEach(function(n){ o[n]=1 }) });
  return Object.keys(o).filter(Boolean).sort(function(a,b){ return a.localeCompare(b) }) }
function codSel(a, attr){ var c=pdcaCod(a); return '<select class="pj-fsel" '+attr+' style="--f:'+COR[c.slice(-1)]+'" title="P planear · PD executar · PDC verificar · PDCA concluída">'+
  CODS.map(function(k){ return '<option value="'+k+'"'+(k===c?' selected':'')+'>'+k+'</option>' }).join('')+'</select>' }
function tabOrd(L){ return L.slice().sort(function(a,b){ return ('PDCA'.indexOf(a.fase)-'PDCA'.indexOf(b.fase)) || ((a.linha||0)-(b.linha||0)) || String(a.inicio||'').localeCompare(String(b.inicio||'')) }) }
function tabela(p, L){
  var ed=podeEd(p), ord=tabOrd(L);
  var linha=function(a, i){ var ok=podeAc(p, a), so=!ed, cls=(atrasada(a)?' late':'')+(aberta(a)?'':' done'), d=function(k){ return 'data-tc="'+k+'" data-id="'+esc(a.id)+'"' };
    if(!ok) return '<tr class="'+cls+'"><td class="n">'+(i+1)+'</td><td>'+codBadge(a)+'</td><td>'+esc(a.acao)+'</td><td>'+esc(a.responsavel||'–')+'</td><td>'+(semTxt(a.inicio)||'–')+'</td><td>'+(semTxt(a.fim)||'–')+'</td><td>'+(a.feitaEm? fdate(a.feitaEm) : '–')+'</td><td>'+esc(a.obs||'')+'</td><td></td></tr>';
    return '<tr class="'+cls+'"><td class="n">'+(i+1)+'</td>'+
      '<td>'+codSel(a, d('pdca'))+'</td>'+
      '<td>'+(so? esc(a.acao) : '<textarea rows="2" '+d('acao')+'>'+esc(a.acao)+'</textarea>')+'</td>'+
      '<td><input list="pjResp" '+d('responsavel')+' value="'+esc(a.responsavel||'')+'" placeholder="escrever ou escolher"></td>'+
      '<td><input type="week" '+d('inicio')+' value="'+semIso(a.inicio)+'" title="'+(a.inicio? 'Segunda '+fdate(a.inicio) : '')+'"></td>'+
      '<td><input type="week" '+d('fim')+' value="'+semIso(a.fim)+'" title="'+(a.fim? 'Sexta '+fdate(a.fim) : '')+'">'+((a.prazos||[]).length? '<div class="small pj-adia">adiada '+a.prazos.length+'×</div>' : '')+'</td>'+
      '<td><input type="date" '+d('feitaEm')+' value="'+esc(a.feitaEm||'')+'" title="Data em que ficou feita (passa a PDCA)"></td>'+
      '<td><textarea rows="2" '+d('obs')+' placeholder="Observações">'+esc(a.obs||'')+'</textarea></td>'+
      '<td><button class="btn ghost sm" data-ac="'+esc(a.id)+'" title="Mais: histórico, comentários, evidência, dependência">⋯</button></td></tr>' };
  var nova=ed? '<tr class="pj-nova"><td class="n">+</td><td>'+codSel({fase:'P', estado:'Por fazer'},'id="tnF"')+'</td><td><textarea rows="2" id="tnA" placeholder="Escreva aqui uma nova ação…"></textarea></td><td><input list="pjResp" id="tnR" placeholder="escrever ou escolher"></td>'+
      '<td><input type="week" id="tnI" value="'+semIso(A.today())+'"></td><td><input type="week" id="tnP"></td><td></td><td><textarea rows="2" id="tnO" placeholder="Observações"></textarea></td>'+
      '<td><button class="btn primary sm" id="tnOk">Adicionar</button></td></tr>' : '';
  return '<datalist id="pjResp">'+respLista().map(function(n){ return '<option value="'+esc(n)+'">' }).join('')+'</datalist>'+
    '<div class="pj-tab-w"><table class="pj-tab"><thead><tr><th>N.º</th><th title="P planear · PD executar · PDC verificar · PDCA concluída">PDCA</th><th>Ação</th><th>Responsável</th><th>Início</th><th>Fim previsto</th><th>Fim real</th><th>Observações</th><th></th></tr></thead><tbody>'+
    ord.map(linha).join('')+nova+'</tbody></table></div>'+(L.length? '' : '<div class="empty small">Ainda sem ações. Escreva a primeira na última linha.</div>');
}
function bindTabela(r, p){
  var gravar=function(a, o){ var n=Object.assign({}, A.clean(a), o, {editado:true}); Object.keys(o).forEach(function(k){ if(o[k]===undefined) delete n[k] });
    return A.put('proj_acoes', a.id, n).then(function(){ return n }).catch(function(){ A.toast('Não foi possível guardar.'); A.render() }) };
  r.querySelectorAll('[data-tc]').forEach(function(el){ el.onchange=function(){ var a=A.get('proj_acoes', el.dataset.id); if(!a) return; var k=el.dataset.tc, v=el.value.trim(), o={};
    if(k==='acao'){ if(!v){ A.toast('A ação não pode ficar vazia.'); A.render(); return } o.acao=v }
    else if(k==='obs') o.obs=v;
    else if(k==='pdca'){ Object.assign(o, deCod(v)); if(o.estado==='Feita'){ if(!a.feitaEm) o.feitaEm=A.today() } else o.feitaEm=undefined }
    else if(k==='feitaEm'){ if(v){ o.feitaEm=v; o.estado='Feita'; o.fase='A' } else { o.feitaEm=undefined; o.estado='Em curso'; if(a.fase==='A') o.fase='C' } }
    else if(k==='inicio'){ var di=semData(v); if(di && a.fim && di>a.fim){ A.toast('O início não pode ser depois do fim previsto.'); A.render(); return } o.inicio=di }
    else if(k==='responsavel'){ o.responsavel=v; o.respUids=uidsDe(v) }
    else if(k==='fim'){ var df=semData(v, 1);
      if(!df){ A.toast('Escolha a semana do fim previsto.'); A.render(); return }
      if(a.inicio && df<a.inicio){ A.toast('O fim previsto não pode ser antes do início.'); A.render(); return }
      if(a.fim && df!==a.fim){
        A.openForm({title:'Mudar o fim previsto', intro:esc(a.acao)+'<br>'+semTxt(a.fim)+' → <b>'+semTxt(df)+'</b>', fields:[{k:'motivo',l:'Motivo da mudança',req:1,full:1,ph:'Fica no histórico da ação'}],
          submit:function(x){ return gravar(a, {fim:df, prazos:(a.prazos||[]).concat([{de:a.fim, para:df, motivo:x.motivo, por:eu(), em:A.nowIso()}])}) } });
        return }
      o.fim=df }
    gravar(a, o).then(function(n){ if(n && k==='responsavel' && v) avisarResp(n, p) }) } });
  var ok=$('tnOk'); if(ok) ok.onclick=function(){ var c=deCod($('tnF').value), v={fase:c.fase, estado:c.estado, acao:$('tnA').value.trim(), responsavel:$('tnR').value.trim(), inicio:semData($('tnI').value)||A.today(), fim:semData($('tnP').value, 1), obs:$('tnO').value.trim()};
    if(!v.acao || !v.responsavel || !v.fim){ A.toast('Falta preencher: '+[!v.acao?'ação':'', !v.responsavel?'responsável':'', !v.fim?'fim previsto':''].filter(Boolean).join(', ')+'.'); return }
    if(v.fim<v.inicio){ A.toast('O fim previsto não pode ser antes do início.'); return }
    var o=Object.assign(v, {proj:p.id, respUids:uidsDe(v.responsavel), editado:true}); if(v.estado==='Feita') o.feitaEm=A.today(); ok.disabled=true;
    A.add('proj_acoes', o).then(function(){ avisarResp(o, p) }).catch(function(){ ok.disabled=false; A.toast('Não foi possível guardar.') }) };
}

/* ---------- vista: um projeto ---------- */
A.registerPrefix('projeto-',{
  html:function(){
    var p=A.get('proj', A.routeArg());
    if(!p) return A.head({c:C, mod:MOD, title:'Projeto', acts:'<a class="btn ghost" href="#projetos">Todos os projetos</a>'})+'<div class="panel empty">Projeto não encontrado (ou ainda a carregar).</div>';
    var L=acoes(p.id), at=L.filter(atrasada).length, pr=progresso(L), ed=podeEd(p), docs=p.docs||[], nAb=L.filter(aberta).length, vista=A.tab('pjVista','tabela');
    var acts='<a class="btn ghost" href="#projetos">Todos os projetos</a>'+(urlOk(p.pasta)? '<a class="btn" href="'+esc(p.pasta)+'" target="_blank" rel="noopener">Pasta do projeto ↗</a>' : '')+
      (escreve() && nAb && L.some(function(a){ return podeAc(p, a) })? '<button class="btn" id="pjReu" title="Percorrer as ações em aberto e gerar a ata">Reunião</button>' : '')+
      '<button class="btn" id="pjMail" title="Abre um e-mail para a equipa com o ponto de situação">E-mail</button><button class="btn" id="pjXls">Excel</button><button class="btn" id="pjPdf">PDF</button>'+
      (ed? '<button class="btn" id="pjEd">Editar</button><button class="btn primary" id="pjAc">+ Ação</button>' : '');
    var pdca='<div class="pj-pdca">'+FASES.map(function(f){ var La=L.filter(function(a){ return a.fase===f[0] }).sort(A.by('fim')), nota=(p.notas||{})[f[0]]||'';
      return '<div class="pj-f'+(p.fase===f[0]?' on':'')+'" style="--f:'+COR[f[0]]+'"><div class="pj-fh"><b>'+f[0]+'</b><span>'+esc(f[1])+'</span>'+(p.fase===f[0]?'<em>fase atual</em>':'')+'</div>'+
        '<div class="pj-nota'+(nota?'':' vazia')+'"'+(ed?' data-nota="'+f[0]+'" role="button" tabindex="0" title="Editar as notas desta fase"':'')+'>'+(nota? esc(nota).replace(/\n/g,'<br>') : esc(f[2])+(ed?' · <u>escrever notas</u>':''))+'</div>'+
        '<div class="small muted" style="margin:6px 0 2px">'+nAc(La.length)+(La.length? ' · '+Math.round(progresso(La)*100)+'% feitas' : '')+'</div>'+
        La.map(function(a){ return acaoLinha(a, p) }).join('')+(ed? '<button class="btn ghost pj-add" data-addf="'+f[0]+'">+ ação em '+esc(f[1])+'</button>' : '')+'</div>' }).join('')+'</div>';
    var docHtml=docs.length? '<div class="pj-docs">'+docs.map(function(d,i){ var img=eImagem(d);
        return '<div class="pj-doc">'+(img? '<a href="'+esc(d.url)+'" target="_blank" rel="noopener" class="pj-th"><img src="'+esc(d.url)+'" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add(\'sem\');this.remove()"></a>' : '')+
          '<div><a href="'+esc(d.url)+'" target="_blank" rel="noopener"><b>'+esc(d.titulo)+'</b> ↗</a><div class="small muted"><span class="pill mute">'+esc(d.tipo||'Documento')+'</span>'+(d.fase?' '+esc(d.fase+' · '+faseNome(d.fase)):'')+(d.por?' · '+esc(d.por):'')+'</div></div>'+
          (ed? '<button class="btn ghost" data-doc="'+i+'" title="Editar">editar</button>' : '')+'</div>' }).join('')+'</div>'
      : '<div class="empty">Sem documentos. Ponha propostas, imagens e esquemas na pasta do projeto e acrescente aqui o link.</div>';
    var adiadas=L.filter(function(a){ return (a.prazos||[]).length }).length;
    return (p.img? '<div class="pj-hero"><img src="'+esc(p.img)+'" alt=""></div>' : '')+A.head({c:C, mod:MOD, title:p.nome, p:esc([p.dono? 'Responsável: '+p.dono : '', p.equipa? 'Equipa: '+p.equipa : '', p.area].filter(Boolean).join(' · '))+(p.restrito? ' <span class="pill mute" title="Só o responsável, a equipa e os gestores editam; cada responsável atualiza as suas ações">edição restrita à equipa</span>' : ''), acts:acts})+
      (p.objetivo? '<div class="panel" style="margin-bottom:14px"><b>Objetivo.</b> '+esc(p.objetivo)+'</div>' : '')+
      A.kpis([{v:'<em style="font-style:normal;color:'+COR[p.fase||'P']+'">'+esc((p.fase||'P')+' · '+faseNome(p.fase||'P'))+'</em>', l:'Fase atual'},{v:Math.round(pr*100)+'%', l:'Ações feitas', s:nAc(L.length)},{v:at, l:'Ações atrasadas', cls:at?'bad':''},
        {v:adiadas, l:'Ações adiadas', s:adiadas? L.reduce(function(s,a){ return s+(a.prazos||[]).length },0)+' mudanças de prazo' : '', cls:adiadas>L.length/3? 'warn' : ''},
        {v:p.fim? fdate(p.fim) : '–', l:'Fim previsto', s:p.inicio? 'início '+fdate(p.inicio) : '', cls:p.fim && p.fim<A.today() && p.estado==='Em curso'? 'warn' : ''},{v:esc(p.estado||'Em curso'), l:'Estado'}])+
      A.tabs('pjVista',[['tabela','Tabela'],['quadro','Quadro PDCA']], vista)+(vista==='quadro'? pdca : '<div class="panel">'+tabela(p, L)+'</div>')+indPainel(p, ed)+
      '<div class="panel" style="margin-top:14px"><h2>Gantt</h2>'+gantt(p, L)+'</div>'+
      '<div class="panel" style="margin-top:14px"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2 style="margin:0">Documentos</h2>'+(ed? '<button class="btn" id="pjDoc">+ Documento</button>' : '')+'</div>'+docHtml+'</div>';
  },
  bind:function(r){ var p=A.get('proj', A.routeArg()); if(!p) return;
    if($('pjEd')) $('pjEd').onclick=function(){ projForm(p) };
    if($('pjAc')) $('pjAc').onclick=function(){ acaoForm(p.id, null) };
    if($('pjDoc')) $('pjDoc').onclick=function(){ docForm(p, null) };
    if($('pjReu')) $('pjReu').onclick=function(){ reuniao(p) };
    if($('pjMail')) $('pjMail').onclick=function(){ resumoEmail(p) };
    if($('pjXls')) $('pjXls').onclick=function(){ exportarXlsx(p) };
    if($('pjPdf')) $('pjPdf').onclick=function(){ exportarPdf(p) };
    if($('pjMed')) $('pjMed').onclick=function(){ medForm(p, null) };
    r.querySelectorAll('[data-med]').forEach(function(b){ b.onclick=function(){ medForm(p, +b.dataset.med) } });
    r.querySelectorAll('[data-addf]').forEach(function(b){ b.onclick=function(){ acaoForm(p.id, null, b.dataset.addf) } });
    r.querySelectorAll('[data-nota]').forEach(function(b){ var go=function(){ notaForm(p, b.dataset.nota) }; b.onclick=go; b.onkeydown=function(e){ if(e.key==='Enter') go() } });
    r.querySelectorAll('[data-doc]').forEach(function(b){ b.onclick=function(){ docForm(p, +b.dataset.doc) } });
    r.querySelectorAll('[data-ac]').forEach(function(el){ var go=function(e){ if(e && e.target && e.target.closest && e.target.closest('a')) return; var a=A.get('proj_acoes', el.dataset.ac); if(a && podeAc(p, a)) acaoForm(p.id, a) };
      el.onclick=go; el.onkeydown=function(e){ if(e.key==='Enter') go() } });
    bindTabela(r, p);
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
  /* a ação anterior atrasou: avisa quem está à espera dela */
  var esp=mine.filter(emRisco); if(esp.length) add('warn','Projetos',esp.length+' ações suas à espera de outra ação que ainda não acabou','#projetos','pj|esp|'+esp.map(function(a){ return a.id }).join(',').slice(0,60));
};

window.Projetos={projetos:projetos, acoes:acoes, atrasada:atrasada, FASES:FASES, lerFolha:lerFolha, botao:botao, ligadas:ligadas, MODELOS:MODELOS};
})();
