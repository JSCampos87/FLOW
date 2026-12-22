/* Gestão de produção › Trabalho temporário (rota #temporarios; sugestão Valério Pinto, 22/12/2026).
   Substitui o Excel «2026_Necessidades TT» (folha BD!): cada pedido de temporários regista-se aqui, segue por estados
   (Pedido → Enviado à ETT → Confirmado → Concluído, ou Cancelado) e os indicadores (horas por setor e mês, TT médio) saem sozinhos.
   Otimizações face ao Excel: turno → horário, diurno/noturno e horas; setor → centro de custo; dias úteis e total de horas calculados;
   «Prolongar» copia o pedido para a semana seguinte; exportação no formato da folha BD! (para os RH e as ETT); importação do histórico.
   Dados: flow_rh_tt (tem motivos como baixa médica): só supervisores ou acima; subscrita quando o ecrã abre (não entra no COLS).
   Configuração em flow_config/tt: {etts:[{nome, email}]}. */
(function(){
var A=App, S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, fdate=A.fdate, C='var(--c-gp)', MOD='Gestão de produção';
var SETORES=[['Embalamento','PACEMB01','ACEMBGE AC/EMBAL GER'],['Janelas','PAPCPL01','CPLGE COL PELIC GER'],['IOBOX','PCCO01','CCO GERAL'],['Colagem','PCOL01','COLGE COLAGEM GERAL'],
  ['Pasaban','PCORT01','CORTADORA.GERAL'],['Corte e vinco','PCVIC01','CVIGE CORTE VINCOGER'],['PCV','PCVIP01','PCVGE PRÉ CVINCO GER'],['Estampagem','PEST01','ESTGE ESTAMP GERAL'],
  ['Impressão','PIMP01','IMPGE IMPRES GERAL'],['Manutenção','PMAN04','MAN EQUIP/APOIO GER'],['Pré-impressão','PPIM01','PIMGE PRÉ-IMP GERAL'],['Escolhas','PQUA04','QUAGER NÃO QUALIDADE'],
  ['Guilhotina','PRGUI01','RGUIGE GUILHOT.GERAL'],['Geral','PROD00','PRODUÇÃO GERAL']];
var TURNOS={M:['Manhã','06-14H','Diurno'], T:['Tarde','14-22H','Diurno'], N:['Noite','22-06H','Noturno']};
var MOTIVOS=['Formação','Baixa médica','Férias','Acréscimo de trabalho','Licença parental','Falta / ausência','Outro'];
var SUBST={'Baixa médica':1,'Férias':1,'Licença parental':1,'Falta / ausência':1,'Formação':1};
var ESTADOS=['Pedido','Enviado à ETT','Confirmado','Concluído','Cancelado'];
var ETT_DEF=['Adecco','Randstad','Beira Labor'];
var MESES=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

function eu(){ return S.names[S.uid]||'' }
function fv(k,d){ return window.Impressao? Impressao.fv(k,d) : d }
function acesso(){ return !!S.admin || (A.NIVEL_R[S.nivel]||0)>=2 }
function master(){ return !!(S.admin || S.nivel==='master') }
A.TOOLOK.temporarios=acesso;
function cfg(){ return A.cfg('tt')||{} }
function etts(){ var c=cfg().etts; return c&&c.length? c : ETT_DEF.map(function(n){ return {nome:n, email:''} }) }
var SUB=null, ERRO=false;
function ligar(){ if(SUB || !S.db) return; SUB=S.db.collection('rh_tt').onSnapshot(function(snap){ S.data.rh_tt=snap.docs.map(function(d){ var x=d.data()||{}; x.id=d.id; return x }); ERRO=false; A.render() },
  function(){ ERRO=true; SUB=null; A.render() }) }
function pedidos(){ return (S.data.rh_tt||[]) }
function err(e){ return e&&e.user? e.message : 'Não foi possível guardar.' }

/* ---------- contas ---------- */
function dt(s){ return new Date(s+'T12:00:00Z') }
function iso(d){ return d.toISOString().slice(0,10) }
function diasUteis(ini, fim, fds){ if(!ini||!fim||fim<ini) return 0; var n=0, d=dt(ini), f=dt(fim); while(d<=f){ var w=d.getUTCDay(); if(fds || (w>0&&w<6)) n++; d.setUTCDate(d.getUTCDate()+1) } return n }
function semana(d){ var x=dt(d), w=x.getUTCDay()||7; x.setUTCDate(x.getUTCDate()+4-w); var a=x.getUTCFullYear(); return Math.ceil(((x-Date.UTC(a,0,1))/864e5+1)/7) }
function totHoras(p){ return (+p.n||0)*(+p.dias||0)*(+p.horas||0) }
function ccDe(setor){ var s=SETORES.filter(function(x){ return A.norm(x[0])===A.norm(setor) })[0]; return s? {cc:s[1], ccd:s[2]} : {cc:'', ccd:''} }
function ativoEm(p, d){ return p.estado!=='Cancelado' && p.ini<=d && p.fim>=d }
/* horas de um pedido em cada mês (pelos dias úteis de cada mês) */
function horasPorMes(p){ var o={}; if(!p.ini||!p.fim) return o; var d=dt(p.ini), f=dt(p.fim), h=(+p.n||0)*(+p.horas||0);
  while(d<=f){ var w=d.getUTCDay(); if(p.fds || (w>0&&w<6)){ var k=iso(d).slice(0,7); o[k]=(o[k]||0)+h } d.setUTCDate(d.getUTCDate()+1) } return o }
function uteisMes(k){ var a=+k.slice(0,4), m=+k.slice(5,7), u=new Date(Date.UTC(a,m,0)).getUTCDate(); return diasUteis(k+'-01', k+'-'+('0'+u).slice(-2)) }
function pill(e){ var c={'Pedido':'warn','Enviado à ETT':'info','Confirmado':'ok','Concluído':'mute','Cancelado':'mute'}[e]||'mute'; return '<span class="pill '+c+'">'+esc(e||'Pedido')+'</span>' }
function estadoDe(p){ if(p.estado==='Confirmado' && p.fim && p.fim<A.today()) return 'Concluído'; return p.estado||'Pedido' }

/* ---------- formulário ---------- */
function form(p, base){
  var edit=!!(p&&p.id), x=Object.assign({n:1, turno:'M', horas:8, ini:A.today(), fim:A.today(), motivo:'Baixa médica', ett:etts()[0].nome, resp:eu(), estado:'Pedido'}, base||{}, p||{});
  A.openForm({title:edit? 'Pedido de temporários' : 'Novo pedido de temporários', intro:'O horário, o centro de custo, os dias úteis e o total de horas calculam-se sozinhos.',
    values:x,
    fields:[{k:'setor',l:'Setor / função',t:'select',o:SETORES.map(function(s){ return s[0] }),req:1},{k:'n',l:'N.º de trabalhadores',t:'number',req:1},
      {k:'ini',l:'Dia de início',t:'date',req:1},{k:'fim',l:'Dia de fim',t:'date',req:1},
      {k:'turno',l:'Turno',t:'select',o:[['M','Manhã (06-14h)'],['T','Tarde (14-22h)'],['N','Noite (22-06h)']],req:1},{k:'horas',l:'Horas por dia',t:'number'},
      {k:'fds',l:'Inclui sábados e domingos',t:'check'},{t:'html',html:'<div class="small muted" id="ttCalc"></div>'},
      {k:'motivo',l:'Fundamentação',t:'select',o:MOTIVOS,req:1},{k:'substitui',l:'Colaborador a substituir',list:'ttOps',help:'Obrigatório na baixa, férias, licença, falta e formação'},
      {k:'sugestao',l:'Sugestão de trabalhador (quando existe)'},{k:'ett',l:'Empresa de trabalho temporário',t:'select',o:etts().map(function(e){ return e.nome })},
      {k:'cliente',l:'Cliente (quando aplicável)'},{k:'encaminhar',l:'Pessoa a quem encaminhar',list:'ttOps'},
      {k:'resp',l:'Responsável do pedido'},{k:'obs',l:'Observações',t:'textarea',rows:2,full:1}],
    after:function(box){ var dl=document.createElement('datalist'); dl.id='ttOps'; dl.innerHTML=A.operadores().map(function(o){ return '<option value="'+esc(o.nome)+'">' }).join(''); box.appendChild(dl);
      var calc=function(){ var g=function(k){ var el=box.querySelector('[name="'+k+'"]')||box.querySelector('#f_'+k); return el? (el.type==='checkbox'? el.checked : el.value) : '' };
        var d=diasUteis(g('ini'), g('fim'), g('fds')), t=TURNOS[g('turno')]||TURNOS.M, h=(+g('n')||0)*d*(+g('horas')||0), c=ccDe(g('setor'));
        $('ttCalc').innerHTML=d+' dia'+(d===1?'':'s')+(g('fds')?'':' úteis')+' · '+t[1].toLowerCase()+' ('+t[2].toLowerCase()+') · <b>'+fmt(h,0)+' h</b> no total'+(c.cc?' · centro de custo <span class="mono">'+c.cc+'</span> '+esc(c.ccd):'') };
      box.addEventListener('input', calc); box.addEventListener('change', calc); calc() },
    validate:function(v){ if(v.fim<v.ini) return 'O dia de fim é antes do início.'; if(SUBST[v.motivo] && !String(v.substitui||'').trim()) return 'Indique o colaborador a substituir.'; if(!(+v.n>0)) return 'Indique o n.º de trabalhadores.' },
    del: edit? function(){ return A.del('rh_tt', x.id) } : null,
    submit:function(v){ var t=TURNOS[v.turno]||TURNOS.M, c=ccDe(v.setor);
      var o=Object.assign({}, edit? A.clean(x) : {estado:'Pedido', criadoPor:eu(), criadoEm:A.nowIso()}, v, {n:+v.n, horas:+v.horas||8, fds:!!v.fds, dias:diasUteis(v.ini, v.fim, v.fds), semana:semana(v.ini), horario:t[1], periodo:t[2], cc:c.cc, ccd:c.ccd});
      o.total=totHoras(o); return edit? A.put('rh_tt', x.id, o) : A.add('rh_tt', o) } });
}
function detalhe(id){
  var p=pedidos().filter(function(x){ return x.id===id })[0]; if(!p) return;
  var e=estadoDe(p), row=function(l,v){ return v==null||v===''? '' : '<div><dt>'+esc(l)+'</dt><dd>'+v+'</dd></div>' }, et=etts().filter(function(z){ return z.nome===p.ett })[0]||{};
  A.showModal('<h2>'+esc(p.setor)+' · '+p.n+' TT '+pill(e)+'</h2><dl class="detail">'+row('Período',fdate(p.ini)+' a '+fdate(p.fim)+' · semana '+p.semana+' · '+p.dias+' dia'+(p.dias===1?'':'s'))+row('Turno',esc((TURNOS[p.turno]||[''])[0]+' · '+(p.horario||'')+' · '+(p.periodo||'')))+
    row('Total de horas',fmt(totHoras(p),0)+' h')+row('Fundamentação',esc(p.motivo)+(p.substitui?' · substitui <b>'+esc(p.substitui)+'</b>':''))+row('ETT',esc(p.ett))+row('Sugestão',esc(p.sugestao))+row('Trabalhadores',esc(p.nomes))+
    row('Centro de custo',p.cc? '<span class="mono">'+esc(p.cc)+'</span> '+esc(p.ccd) : '')+row('Cliente',esc(p.cliente))+row('Responsável',esc(p.resp))+row('Encaminhar a',esc(p.encaminhar))+row('Observações',esc(p.obs))+
    ((p.hist||[]).length? '<div class="full"><dt>Histórico</dt><dd class="small">'+p.hist.map(function(h){ return esc(String(h.em).slice(0,16).replace('T',' '))+' · '+esc(h.nome)+' · '+esc(h.acao) }).join('<br>')+'</dd></div>' : '')+'</dl>'+
    '<div class="foot"><button class="btn" id="tdX">Fechar</button><button class="btn" id="tdE">Editar</button><button class="btn" id="tdP" title="Copia o pedido para a semana seguinte">Prolongar</button>'+
      (e==='Pedido'? '<button class="btn primary" id="tdS">Enviado à ETT'+(et.email?' (email)':'')+'</button>' : '')+(e==='Pedido'||e==='Enviado à ETT'? '<button class="btn primary" id="tdC">Confirmar trabalhadores</button>' : '')+
      (e!=='Cancelado'&&e!=='Concluído'? '<button class="btn ghost" id="tdK">Cancelar pedido</button>' : '')+'</div>',
  function(){ $('tdX').onclick=A.closeModal;
    var muda=async function(est, extra, acao){ try{ await A.put('rh_tt', p.id, Object.assign({}, A.clean(p), {estado:est}, extra||{}, {hist:(p.hist||[]).concat([{em:A.nowIso(), nome:eu(), acao:acao||est}])})); A.closeModal() }catch(x){ A.toast(err(x)) } };
    $('tdE').onclick=function(){ A.closeModal(); setTimeout(function(){ form(p) },50) };
    $('tdP').onclick=function(){ var d=dt(p.fim); d.setUTCDate(d.getUTCDate()+1); while(!p.fds && (d.getUTCDay()===0||d.getUTCDay()===6)) d.setUTCDate(d.getUTCDate()+1);
      var ini=iso(d), f=dt(ini); f.setUTCDate(f.getUTCDate()+Math.max(0, (dt(p.fim)-dt(p.ini))/864e5)); A.closeModal();
      setTimeout(function(){ var b=A.clean(p); ['id','estado','hist','nomes','criadoEm','criadoPor'].forEach(function(k){ delete b[k] }); form(null, Object.assign(b, {ini:ini, fim:iso(f), obs:'Prolongamento do pedido de '+fdate(p.ini)})) },50) };
    if($('tdS')) $('tdS').onclick=async function(){ this.disabled=true;
      if(et.email && A.mail && A.mail.ok && A.mail.ok()){ var t=TURNOS[p.turno]||TURNOS.M;
        try{ await A.mail.send(et.email, '', 'Pedido de trabalho temporário · Graphicsleader · '+p.setor+' · '+fdate(p.ini),
          'Bom dia,\n\nSolicitamos '+p.n+' trabalhador'+(p.n>1?'es':'')+' temporário'+(p.n>1?'s':'')+':\n\n- Função / setor: '+p.setor+'\n- Período: '+fdate(p.ini)+' a '+fdate(p.fim)+' ('+p.dias+' dias)\n- Turno: '+t[0]+' ('+t[1]+')\n'+(p.sugestao?'- Sugestão de trabalhador: '+p.sugestao+'\n':'')+'\nObrigado,\n'+eu()+'\nHinojosa Packaging Graphicsleader', []) ; A.toast('Email enviado a '+p.ett+'.') }
        catch(x){ A.toast('Email não enviado: '+(x&&x.message||x)) } }
      muda('Enviado à ETT') };
    if($('tdC')) $('tdC').onclick=function(){ A.closeModal(); setTimeout(function(){ A.openForm({title:'Confirmar trabalhadores', values:{nomes:p.nomes||p.sugestao||''}, fields:[{k:'nomes',l:'Nomes dos trabalhadores temporários',t:'textarea',rows:3,req:1,help:'Um por linha ou separados por vírgula'}], ok:'Confirmar',
      submit:function(v){ return A.put('rh_tt', p.id, Object.assign({}, A.clean(p), {estado:'Confirmado', nomes:v.nomes.split(/\n|,/).map(function(s){ return s.trim() }).filter(Boolean).join(', '), hist:(p.hist||[]).concat([{em:A.nowIso(), nome:eu(), acao:'Confirmado'}])})) } }) },50) };
    if($('tdK')) $('tdK').onclick=function(){ if(confirm('Cancelar este pedido?')) muda('Cancelado', null, 'Cancelado') };
  });
}

/* ---------- exportar (formato da folha BD!) e importar o histórico ---------- */
var COLX=['EMPRESA','Nº de Trabalhadores','Sugestão de Trabalhador (quando existente)','Dia inicio','Mês','Semana','Dia de fim','Núm. dias','Nº trabalhadores efectivos','Turno','Horário de Trabalho','Diurno/Nocturno','horas(h)','Função a Exercer e Setor de Laboração','Centros de Custo','Descritivo Centro Custo (selecionar na lista)','Fundamentação para a Contratação','Colaborador a substituir','Cliente (quando aplicável)','Resp','Pessoa a quem Encaminhar','Total Horas','Estado','Trabalhadores'];
async function exportar(L){ try{ await A.loadX() }catch(e){ A.toast('Sem ligação ao leitor de Excel.'); return }
  var rows=[COLX].concat(L.map(function(p){ var nd=Math.round((dt(p.fim)-dt(p.ini))/864e5)+1; return [p.ett, p.n, p.sugestao||'', p.ini, +p.ini.slice(5,7), p.semana, p.fim, nd, p.dias, p.turno, p.horario, p.periodo, p.horas, p.setor, p.cc, p.ccd, p.motivo, p.substitui||'', p.cliente||'', p.resp||'', p.encaminhar||'', totHoras(p), estadoDe(p), p.nomes||''] }));
  var wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'BD'); XLSX.writeFile(wb, 'Necessidades TT '+A.today()+'.xlsx') }
function importar(){
  A.showModal('<h2>Importar o Excel das necessidades TT</h2><p class="muted" style="margin:-6px 0 0">Escolha o «2026_Necessidades TT.xlsx». Lê a folha BD! (uma linha por pedido) e cria os pedidos que ainda não existem. Os pedidos já passados ficam «Concluído».</p>'+
    '<label class="fld">Ficheiro<input type="file" id="tiF" accept=".xlsx,.xls"></label><div id="tiS" class="small"></div><div class="foot"><button class="btn" id="tiX">Fechar</button><button class="btn primary" id="tiOk" disabled>Importar</button></div>',
  function(){ var L=[]; $('tiX').onclick=A.closeModal;
    $('tiF').onchange=async function(){ var f=this.files[0]; if(!f) return; $('tiS').textContent='A ler…';
      try{ await A.loadX(); var wb=XLSX.read(await f.arrayBuffer(),{type:'array'}), nm=wb.SheetNames.filter(function(n){ return /^BD/i.test(n) })[0]||wb.SheetNames[0], ws=wb.Sheets[nm], aoa=XLSX.utils.sheet_to_json(ws,{header:1, raw:true});
        var h=-1; aoa.some(function(r,i){ if((r||[]).some(function(c){ return /^EMPRESA$/i.test(String(c||'').trim()) })){ h=i; return true } }); if(h<0) throw new Error('Não encontrei o cabeçalho (EMPRESA, Nº de Trabalhadores…).');
        /* normalização própria: A.norm (mestre.js) tira os espaços e os cabeçalhos deixavam de bater */
        var cab=aoa[h].map(function(c){ return String(c==null?'':c).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim() }), ci=function(re){ return cab.findIndex(function(c){ return re.test(c) }) };
        var I={ett:ci(/^empresa/), n:ci(/^n.*de trabalhadores$/), sug:ci(/^sugestao/), ini:ci(/^dia inicio/), fim:ci(/^dia de fim/), ef:ci(/efectivos|efetivos/), tur:ci(/^turno/), hrs:ci(/^horas/), set:ci(/^funcao/), cc:ci(/^centros? de custo/), ccd:ci(/^descritivo/), mot:ci(/^fundamentacao/), sub:ci(/^colaborador a substituir/), cli:ci(/^cliente/), resp:ci(/^resp$/), enc:ci(/^pessoa a quem/)};
        var dX=function(v){ if(v instanceof Date) return iso(v); if(/^\d{4}-\d{2}-\d{2}/.test(String(v||''))) return String(v).slice(0,10); if(typeof v==='number' || /^\d{5}(\.\d+)?$/.test(String(v||'').trim())){ v=+v; return iso(new Date(Date.UTC(1899,11,30)+v*864e5)) } var m=/(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(v||'')); return m? m[3]+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[1]).slice(-2) : String(v||'').slice(0,10) };
        var ja={}; pedidos().forEach(function(p){ ja[[p.ini,p.fim,A.norm(p.setor),p.turno,p.n,A.norm(p.substitui||p.sugestao||'')].join('|')]=1 });
        var g=function(r,k){ return I[k]>=0? r[I[k]] : '' };
        var nl=function(v){ return +String(v==null?'':v).replace(',','.').trim() }, V=aoa.slice(h+1).filter(function(r){ return r && String(g(r,'ett')||'').trim() && nl(g(r,'n'))>0 && g(r,'ini') }), dup=0;
        L=V.map(function(r){ var ini=dX(g(r,'ini')), fim=dX(g(r,'fim'))||ini, tu=String(g(r,'tur')||'M').trim().toUpperCase().slice(0,1), t=TURNOS[tu]||TURNOS.M, set=String(g(r,'set')||'').trim();
          var o={ett:String(g(r,'ett')).trim().replace(/^RANSTAD$/i,'Randstad').replace(/^ADECCO$/i,'Adecco').replace(/^BEIRA LABOR$/i,'Beira Labor'), n:nl(g(r,'n')), sugestao:String(g(r,'sug')||'').trim(), ini:ini, fim:fim, dias:+g(r,'ef')||diasUteis(ini,fim), turno:tu, horas:+g(r,'hrs')||8,
            setor:set.charAt(0).toUpperCase()+set.slice(1).toLowerCase(), cc:String(g(r,'cc')||'').trim(), ccd:String(g(r,'ccd')||'').trim(), motivo:String(g(r,'mot')||'').trim()||'Outro', substitui:String(g(r,'sub')||'').trim(), cliente:String(g(r,'cli')||'').trim(),
            resp:String(g(r,'resp')||'').trim(), encaminhar:String(g(r,'enc')||'').trim(), semana:semana(ini), horario:t[1], periodo:t[2], estado:fim<A.today()? 'Concluído' : 'Confirmado', importado:f.name, criadoEm:A.nowIso(), criadoPor:eu()};
          o.total=totHoras(o); return o }).filter(function(o){ var k=ja[[o.ini,o.fim,A.norm(o.setor),o.turno,o.n,A.norm(o.substitui||o.sugestao||'')].join('|')]; if(k) dup++; return !k });
        $('tiS').innerHTML='<b>'+L.length+'</b> pedidos novos para importar ('+fmt(L.reduce(function(s,p){ return s+p.total },0),0)+' h).'+
          '<br><span class="muted">Folha «'+esc(nm)+'», cabeçalho na linha '+(h+1)+': '+V.length+' linhas com pedido'+(dup? ', '+dup+' já estão no FLOW (não se repetem)' : '')+(V.length? '' : '. Confirme que escolheu o Excel com a folha BD! preenchida (empresa, n.º de trabalhadores e dia de início)')+'.</span>'; $('tiOk').disabled=!L.length }
      catch(e){ $('tiS').textContent=e.message||String(e) } };
    $('tiOk').onclick=async function(){ var b=this; b.disabled=true; var k=0; try{ for(;k<L.length;k++){ await A.add('rh_tt', L[k]); if(k%20===0) b.textContent='A importar… '+k } A.closeModal(); A.toast(k+' pedidos importados.') }catch(e){ A.toast(err(e)+' ('+k+' importados)') } };
  });
}

/* ---------- indicadores ---------- */
function indicadores(L){
  var anos=Array.from(new Set(L.map(function(p){ return String(p.ini||'').slice(0,4) }).filter(Boolean))).sort().reverse(), ano=fv('ttAno','')||anos[0]; ano=ano||A.today().slice(0,4);
  var V=L.filter(function(p){ return p.estado!=='Cancelado' }), set={}, mesT={}, mot={}, ett={};
  V.forEach(function(p){ var hm=horasPorMes(p); Object.keys(hm).forEach(function(k){ if(k.slice(0,4)!==ano) return; var m=+k.slice(5,7)-1; (set[p.setor]=set[p.setor]||new Array(12).fill(0))[m]+=hm[k]; mesT[m]=(mesT[m]||0)+hm[k]; mot[p.motivo]=(mot[p.motivo]||0)+hm[k]; ett[p.ett]=(ett[p.ett]||0)+hm[k] }) });
  var linhas=Object.keys(set).sort().map(function(s){ var r={id:s, s:s, v:set[s]}; r.t=r.v.reduce(function(a,b){ return a+b },0); return r });
  var med=MESES.map(function(m,i){ var k=ano+'-'+('0'+(i+1)).slice(-2), u=uteisMes(k); return mesT[i]? mesT[i]/8/u : 0 });
  var tot={id:'_t', s:'Total', v:MESES.map(function(m,i){ return mesT[i]||0 })}; tot.t=tot.v.reduce(function(a,b){ return a+b },0);
  var ord=function(o){ return Object.keys(o).sort(function(a,b){ return o[b]-o[a] }).map(function(k){ return {l:k, v:o[k], s:fmt(o[k]/(tot.t||1)*100,0)+'%'} }) };
  return '<div class="ph" style="margin:0 0 10px;display:flex;gap:10px;align-items:center"><span class="small muted">Ano</span><select data-f="ttAno">'+(anos.length?anos:[ano]).map(function(y){ return '<option'+(y===ano?' selected':'')+'>'+y+'</option>' }).join('')+'</select><span class="small muted">Horas = trabalhadores × dias úteis × horas por dia, repartidas pelos meses. Sem os pedidos cancelados.</span></div>'+
    '<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>Horas TT por setor e mês · '+ano+'</h2></div>'+A.table(linhas.concat([tot]),[{l:'Setor',v:function(r){ return r.id==='_t'? '<b>Total</b>' : esc(r.s) }}].concat(MESES.map(function(m,i){ return {l:m,n:1,v:function(r){ return r.v[i]? (r.id==='_t'?'<b>':'')+fmt(r.v[i],0)+(r.id==='_t'?'</b>':'') : '–' }} })).concat([{l:'Total',n:1,v:function(r){ return '<b>'+fmt(r.t,0)+'</b>' }}]),{empty:'Sem pedidos neste ano.'})+'</div>'+
    '<div class="sg-gr-g">'+
      '<div class="panel sg-gr"><div class="ph"><h2>TT médio por mês</h2><span class="small muted">horas ÷ 8 ÷ dias úteis do mês</span></div>'+(window.Charts? Charts.bars({cats:MESES, dec:1, min:4, series:[{name:'TT médio', vals:med}], unit:'TT', label:'TT médio por mês'}) : '')+'</div>'+
      '<div class="panel sg-gr"><div class="ph"><h2>Horas por mês</h2></div>'+(window.Charts? Charts.bars({cats:MESES, min:4, series:[{name:'Horas', vals:tot.v, color:'var(--s3)'}], unit:'h', label:'Horas TT por mês'}) : '')+'</div>'+
      '<div class="panel sg-gr"><div class="ph"><h2>Por fundamentação</h2></div>'+(window.Charts? Charts.hbars({rows:ord(mot), unit:'h', color:'var(--s2)'}) : '')+'</div>'+
      '<div class="panel sg-gr"><div class="ph"><h2>Por empresa de trabalho temporário</h2></div>'+(window.Charts? Charts.hbars({rows:ord(ett), unit:'h', color:'var(--s2)'}) : '')+'</div>'+
    '</div>';
}
function cfgForm(){ var c=cfg();
  A.openForm({title:'Empresas de trabalho temporário', intro:'Uma por linha: «Nome; email». Com email, «Enviado à ETT» manda o pedido por email.', values:{l:etts().map(function(e){ return e.nome+(e.email?'; '+e.email:'') }).join('\n')},
    fields:[{k:'l',l:'Empresas',t:'textarea',rows:5,full:1}],
    submit:function(v){ var L=v.l.split('\n').map(function(s){ var p=s.split(';'); return {nome:(p[0]||'').trim(), email:(p[1]||'').trim()} }).filter(function(e){ return e.nome }); return A.put('config','tt', Object.assign({}, A.clean(c), {etts:L})) } });
}

A.register('temporarios',{
  html:function(){
    var head=A.head({c:C, mod:MOD, title:'Trabalho temporário', p:'Pedidos de trabalhadores temporários: registo, envio à ETT, confirmação e indicadores. Substitui o Excel «Necessidades TT».',
      acts:acesso()? (master()?'<button class="btn" id="ttCfg">ETT</button><button class="btn" id="ttImp">Importar Excel</button>':'')+'<button class="btn" id="ttExp">Exportar Excel</button><button class="btn primary" id="ttNew">+ Pedido</button>' : ''});
    if(!acesso()) return head+'<div class="panel empty">Os pedidos de temporários são dos supervisores e da gestão.</div>';
    ligar(); if(ERRO) return head+'<div class="panel empty">Sem acesso aos pedidos (regras da base de dados).</div>';
    var t=A.tab('tt','ped'), L=pedidos(), hoje=A.today(), mes=hoje.slice(0,7);
    var abertos=L.filter(function(p){ var e=estadoDe(p); return e==='Pedido'||e==='Enviado à ETT' }), hojeN=L.filter(function(p){ return ativoEm(p,hoje) && (p.estado==='Confirmado') }).reduce(function(s,p){ return s+(+p.n||0) },0);
    var hMes=L.filter(function(p){ return p.estado!=='Cancelado' }).reduce(function(s,p){ return s+(horasPorMes(p)[mes]||0) },0);
    var kp=A.kpis([{v:abertos.length,l:'Pedidos por confirmar',cls:abertos.some(function(p){ return p.ini<=hoje })?'bad':abertos.length?'warn':''},{v:hojeN,l:'TT a trabalhar hoje'},{v:fmt(hMes,0),l:'Horas TT este mês'},{v:fmt(hMes/8/(uteisMes(mes)||1),1),l:'TT médio este mês'}]);
    if(t==='ind') return head+kp+A.tabs('tt',[['ped','Pedidos'],['ind','Indicadores']],t)+indicadores(L);
    var fe=fv('ttE','abertos'), fs=fv('ttS',''), fq=A.norm(fv('ttQ',''));
    var F=L.filter(function(p){ var e=estadoDe(p); return (fe==='todos' || (fe==='abertos'? (e!=='Concluído'&&e!=='Cancelado') : e===fe)) && (!fs || p.setor===fs) && (!fq || A.norm([p.setor,p.substitui,p.sugestao,p.nomes,p.motivo,p.ett,p.resp].join(' ')).indexOf(fq)>=0) })
      .sort(function(a,b){ return String(b.ini).localeCompare(String(a.ini)) });
    S._ttF=F;
    return head+kp+A.tabs('tt',[['ped','Pedidos'],['ind','Indicadores']],t)+
      '<div class="filters"><select data-f="ttE">'+[['abertos','Em aberto e a decorrer'],['todos','Todos']].concat(ESTADOS.map(function(e){ return [e,e] })).map(function(o){ return '<option value="'+o[0]+'"'+(o[0]===fe?' selected':'')+'>'+o[1]+'</option>' }).join('')+'</select>'+
        '<select data-f="ttS"><option value="">Todos os setores</option>'+SETORES.map(function(s){ return '<option'+(s[0]===fs?' selected':'')+'>'+s[0]+'</option>' }).join('')+'</select><input type="search" data-f="ttQ" placeholder="Procurar pessoa, motivo, ETT…" value="'+esc(fv('ttQ',''))+'"></div>'+
      A.table(F,[{l:'Período',v:function(p){ return '<span class="mono small">'+fdate(p.ini)+(p.fim!==p.ini?' a '+fdate(p.fim):'')+'</span>' }},{l:'Setor',v:function(p){ return '<b>'+esc(p.setor)+'</b>' }},
        {l:'Turno',v:function(p){ return esc((TURNOS[p.turno]||[''])[0]) }},{l:'TT',n:1,v:function(p){ return p.n }},{l:'Motivo',v:function(p){ return esc(p.motivo)+(p.substitui?' <span class="muted small">· '+esc(p.substitui)+'</span>':'') }},
        {l:'ETT',v:function(p){ return esc(p.ett||'') }},{l:'Trabalhadores',v:function(p){ return esc(p.nomes||p.sugestao||'–') }},{l:'Horas',n:1,v:function(p){ return fmt(totHoras(p),0) }},{l:'Estado',v:function(p){ return pill(estadoDe(p)) }}],
        {click:1, empty:'Sem pedidos com estes filtros. Use «+ Pedido».'});
  },
  bind:function(r){ A.bindRows(r, detalhe); if(window.Impressao) Impressao.bindFilters(r); if(window.Charts) Charts.bind(r);
    if($('ttNew')) $('ttNew').onclick=function(){ form(null) }; if($('ttExp')) $('ttExp').onclick=function(){ exportar(S._ttF||pedidos()) };
    if($('ttImp')) $('ttImp').onclick=importar; if($('ttCfg')) $('ttCfg').onclick=cfgForm }
});
})();
