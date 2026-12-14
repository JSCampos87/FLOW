/* Horas extra (pedido João, 11/12/2026): registo muito rápido das horas extra das equipas, para os supervisores não perderem tempo fora da fábrica.
   Substitui o Excel "Registo Diário" (folha BD) na parte das horas extra (HE, HE_LE limpeza, HE_RA resposta a avaria).
   Ecrã #horas-extra, no setor Gestão de produção (antes em Indicadores), ao lado do Registo de horas e da Escala de fim de semana.
   Registar: dia (Hoje / Ontem / último sábado / domingo) → tipo → horas → tocar nas pessoas → "Registar". Um documento por pessoa e dia.
   Pessoas: dos dados mestre (operadores), filtradas pelos setores da equipa (lembrados neste browser) e com as mais registadas por mim primeiro.
   Quem acede: master e as pessoas em flow_config/horasextra.uids (escolhidas pelo master neste ecrã; à partida Carlos Oliveira, Valério Pinto,
   Janete Gomes, Mónica Asensi e Jorge Guedes). São dados de pessoas: a coleção flow_hext só é lida por quem acede (firestore.rules) e não entra
   no carregamento geral (COLS); este módulo subscreve-a quando o ecrã abre. */
(function(){
var A=App, S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, fdate=A.fdate, C='var(--c-gp)', MOD='Gestão de produção';
var TIPOS=[['HE','Hora extra'],['HE_LE','Limpeza de espaço'],['HE_RA','Resposta a avaria']];
var HORAS=[8,4,3,2,1];
var PADRAO=['Carlos Oliveira','Valério Pinto','Janete Gomes','Mónica Asensi','Jorge Guedes'];
var DIAS=['dom','seg','ter','qua','qui','sex','sáb'];

/* ---------- acesso e dados ---------- */
function nrm(s){ return ' '+String(s==null?'':s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,' ').trim()+' ' }
function mesmoNome(a, b){ var p=nrm(b).trim().split(' '); return p.length>1 && nrm(a).indexOf(' '+p[0]+' ')>=0 && nrm(a).indexOf(' '+p[p.length-1]+' ')>=0 }
function users(){ return A.list('utilizadores').filter(function(u){ return u.email && u.nivel && u.nivel!=='pendente' && u.nivel!=='posto' }) }
function cfg(){ return A.cfg('horasextra') }
function master(){ return !!(S.admin || S.nivel==='master') }
/* sem configuração gravada: as 5 pessoas do pedido, pelo nome da conta */
function uidsPadrao(){ return users().filter(function(u){ return PADRAO.some(function(n){ return mesmoNome(u.nome||'', n) }) }).map(function(u){ return u.id }) }
function uidsAcesso(){ var c=cfg(); return c.uids? c.uids : uidsPadrao() }
function acesso(){ return master() || (!!S.uid && uidsAcesso().indexOf(S.uid)>=0) }
A.TOOLOK['horas-extra']=acesso;

var SUB=null, ERRO=false;
function ligar(){ if(SUB || !S.db) return; SUB=S.db.collection('hext').onSnapshot(function(snap){ S.data.hext=snap.docs.map(function(d){ var x=d.data()||{}; x.id=d.id; return x }); ERRO=false; A.render() },
  function(){ ERRO=true; SUB=null; A.render() }) }
function regs(){ return A.list('hext') }
function canonOp(n){ return A.canon? A.canon('operador', n) : n }
function chave(n){ return A.norm(canonOp(n)) }

/* ---------- datas ---------- */
function iso(d){ return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2) }
function hoje(){ return A.today() }
function menos(n){ var d=new Date(Date.parse(hoje()+'T12:00')); d.setDate(d.getDate()-n); return iso(d) }
function ultimo(dow){ var d=new Date(Date.parse(hoje()+'T12:00')); while(d.getDay()!==dow) d.setDate(d.getDate()-1); return iso(d) }
function diaTxt(s){ var d=new Date(Date.parse(s+'T12:00')); return DIAS[d.getDay()]+' '+fdate(s).slice(0,5) }
function segunda(s){ var d=new Date(Date.parse(s+'T12:00')); d.setDate(d.getDate()-(d.getDay()+6)%7); return iso(d) }

/* ---------- estado do formulário (fica entre renders; setores e tipo lembrados neste browser) ---------- */
function mem(){ try{ return JSON.parse(localStorage.getItem('flow_hext_'+(S.uid||''))||'{}') }catch(e){ return {} } }
function memGuardar(o){ try{ localStorage.setItem('flow_hext_'+(S.uid||''), JSON.stringify(Object.assign(mem(), o))) }catch(e){} }
var F={dia:null, tipo:null, horas:8, sel:{}, q:'', setores:null, extra:false, subst:'', obs:''};
function iniciar(){ var m=mem(); if(!F.dia) F.dia=hoje(); if(!F.tipo) F.tipo=m.tipo||'HE'; if(!F.setores) F.setores=m.setores||[] }

/* pessoas: operadores ativos dos dados mestre; frequentes (registadas por mim nos últimos 90 dias) primeiro */
function pessoas(){
  var freq={}, lim=menos(90); regs().forEach(function(r){ if(r.por===S.uid && r.data>=lim){ var k=chave(r.nome); freq[k]=(freq[k]||0)+1 } });
  var L=A.operadores().map(function(o){ return {nome:o.nome, setor:o.setor||'', id:o.id, f:freq[chave(o.nome)]||0} });
  return L.sort(function(a,b){ return (b.f>0)-(a.f>0) || String(a.nome).localeCompare(String(b.nome)) }) }
function setoresTodos(){ var o={}; A.operadores().forEach(function(x){ if(x.setor) o[x.setor]=1 }); return Object.keys(o).sort() }
function jaTem(nome, dia){ var k=chave(nome); return regs().filter(function(r){ return r.data===dia && chave(r.nome)===k }) }

/* ---------- vista ---------- */
function chip(on, attr, txt, extra){ return '<button type="button" class="hx-c'+(on?' on':'')+'" '+attr+'>'+txt+(extra||'')+'</button>' }
function registar(){
  iniciar();
  var sab=ultimo(6), dom=ultimo(0), dias=[[hoje(),'Hoje'],[menos(1),'Ontem']].concat(sab!==hoje() && sab!==menos(1)? [[sab,'Sábado '+fdate(sab).slice(0,5)]] : []).concat(dom!==hoje() && dom!==menos(1)? [[dom,'Domingo '+fdate(dom).slice(0,5)]] : []);
  var outro=dias.every(function(d){ return d[0]!==F.dia });
  var q=nrm(F.q).trim(), P=pessoas().filter(function(p){ return (!F.setores.length || F.setores.indexOf(p.setor)>=0 || F.sel[p.nome]) && (!q || nrm(p.nome).indexOf(' '+q)>=0 || nrm(p.nome).indexOf(q)>=0) });
  var nSel=Object.keys(F.sel).length;
  return '<div class="panel hx-reg">'+
    '<div class="hx-l">1 · Dia</div><div class="hx-row">'+dias.map(function(d){ return chip(F.dia===d[0], 'data-dia="'+d[0]+'"', esc(d[1])) }).join('')+
      '<input type="date" id="hxDia" class="hx-date'+(outro?' on':'')+'" value="'+(outro? F.dia : '')+'" max="'+hoje()+'" title="Outro dia"></div>'+
    '<div class="hx-l">2 · Tipo</div><div class="hx-row">'+TIPOS.map(function(t){ return chip(F.tipo===t[0], 'data-tipo="'+t[0]+'"', esc(t[1])) }).join('')+'</div>'+
    '<div class="hx-l">3 · Horas por pessoa</div><div class="hx-row">'+HORAS.map(function(h){ return chip(F.horas===h, 'data-h="'+h+'"', h+' h') }).join('')+
      '<input type="text" inputmode="decimal" id="hxH" class="hx-num'+(HORAS.indexOf(F.horas)<0?' on':'')+'" value="'+(HORAS.indexOf(F.horas)<0 && F.horas? fmt(F.horas,1) : '')+'" placeholder="outra" title="Outro valor (ex.: 2,5)"></div>'+
    '<div class="hx-l">4 · Pessoas <span class="small muted">'+(nSel? nSel+' escolhida'+(nSel>1?'s':'') : 'toque para escolher')+'</span></div>'+
    '<div class="hx-row">'+setoresTodos().map(function(s){ return chip(F.setores.indexOf(s)>=0, 'data-set="'+esc(s)+'"', esc(s)) }).join('')+'</div>'+
    '<input type="search" id="hxQ" class="hx-q" placeholder="Procurar nome…" value="'+esc(F.q)+'">'+
    '<div class="hx-pp">'+(P.length? P.slice(0,160).map(function(p){ var j=jaTem(p.nome, F.dia), h=j.reduce(function(s,r){ return s+(+r.horas||0) },0);
        return chip(!!F.sel[p.nome], 'data-p="'+esc(p.nome)+'" data-ps="'+esc(p.setor)+'"', esc(p.nome), (j.length? '<small class="hx-ja" title="Já tem registo neste dia">já '+fmt(h,1)+' h</small>' : '')) }).join('') :
      '<span class="small muted">Ninguém com este filtro.'+(q? ' <button type="button" class="btn sm" id="hxOutra">Registar «'+esc(F.q)+'»</button>' : '')+'</span>')+'</div>'+
    '<button type="button" class="hx-mais" id="hxMais">'+(F.extra? '− ' : '+ ')+'Substituição e observações</button>'+
    (F.extra? '<div class="hx-ex"><label class="fld">Substitui (quem faltou)<input id="hxSub" list="hxOps" value="'+esc(F.subst)+'" placeholder="opcional"></label><label class="fld">Observações<input id="hxObs" value="'+esc(F.obs)+'" placeholder="opcional (ex.: Prodout, encomenda urgente)"></label>'+
      '<datalist id="hxOps">'+A.operadores().map(function(o){ return '<option value="'+esc(o.nome)+'">' }).join('')+'</datalist></div>' : '')+
    '<button type="button" class="btn primary hx-go" id="hxGo"'+(nSel && F.horas>0?'':' disabled')+'>'+(nSel? 'Registar '+nSel+' pessoa'+(nSel>1?'s':'')+' · '+fmt(F.horas,1)+' h · '+esc(diaTxt(F.dia)) : 'Escolha as pessoas')+'</button></div>';
}
function recentes(){
  var ini=menos(13), L=regs().filter(function(r){ return r.data>=ini }).sort(function(a,b){ return String(b.data).localeCompare(String(a.data)) || String(a.nome).localeCompare(String(b.nome)) });
  if(!L.length) return '<div class="panel empty small">Sem horas extra nos últimos 14 dias.</div>';
  var G={}; L.forEach(function(r){ (G[r.data]=G[r.data]||[]).push(r) });
  return '<div class="panel"><h2>Últimos 14 dias</h2>'+Object.keys(G).sort().reverse().map(function(d){ var R=G[d], t=R.reduce(function(s,r){ return s+(+r.horas||0) },0);
    return '<div class="hx-dia"><b>'+esc(diaTxt(d))+'</b> <span class="small muted">'+R.length+' pessoa'+(R.length>1?'s':'')+' · '+fmt(t,1)+' h</span></div>'+R.map(function(r){ var meu=r.por===S.uid || master();
      return '<div class="hx-r"><span><b>'+esc(r.nome)+'</b> <span class="small muted">'+esc(r.setor||'')+'</span></span><span class="pill mute">'+esc(r.motivo)+'</span><b class="mono">'+fmt(r.horas,1)+' h</b>'+
        '<span class="small muted hx-o">'+esc([r.subst? 'subst. '+r.subst : '', r.obs, r.porNome? 'por '+String(r.porNome).split(' ')[0] : ''].filter(Boolean).join(' · '))+'</span>'+
        (meu? '<button class="btn ghost sm" data-ed="'+esc(r.id)+'" title="Alterar">✎</button><button class="btn ghost sm" data-del="'+esc(r.id)+'" title="Apagar">✕</button>' : '')+'</div>' }).join('') }).join('')+'</div>';
}
function resumo(){
  var mes=F.mes||hoje().slice(0,7), L=regs().filter(function(r){ return String(r.data).slice(0,7)===mes });
  var meses=Array.from(new Set(regs().map(function(r){ return String(r.data).slice(0,7) }).concat([hoje().slice(0,7)]))).sort().reverse();
  var P={}, St={}, T={}; L.forEach(function(r){ var k=canonOp(r.nome), h=+r.horas||0; var p=P[k]=P[k]||{n:k, s:r.setor||'', h:0, d:0, t:{}}; p.h+=h; p.d++; p.t[r.motivo]=(p.t[r.motivo]||0)+h; St[r.setor||'–']=(St[r.setor||'–']||0)+h; T[r.motivo]=(T[r.motivo]||0)+h });
  var tot=L.reduce(function(s,r){ return s+(+r.horas||0) },0), rows=Object.keys(P).map(function(k){ return P[k] }).sort(function(a,b){ return b.h-a.h });
  return '<div class="filters"><select id="hxMes">'+meses.map(function(m){ return '<option value="'+m+'"'+(m===mes?' selected':'')+'>'+['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'][+m.slice(5)-1]+' '+m.slice(0,4)+'</option>' }).join('')+'</select>'+
      '<button class="btn" id="hxXls">Exportar Excel ('+esc(mes)+')</button><button class="btn" id="hxXlsA">Exportar o ano</button></div>'+
    A.kpis([{v:fmt(tot,1)+' h', l:'Horas extra no mês'},{v:rows.length, l:'Pessoas'},{v:L.length, l:'Registos'}].concat(TIPOS.map(function(t){ return {v:fmt(T[t[0]]||0,1)+' h', l:t[1]} })))+
    '<div class="grid2"><div class="panel"><h2>Por pessoa</h2>'+(rows.length? '<table class="t"><thead><tr><th>Pessoa</th><th>Setor</th><th class="n">Dias</th><th class="n">Horas</th></tr></thead><tbody>'+
      rows.map(function(p){ return '<tr><td>'+esc(p.n)+'</td><td>'+esc(p.s)+'</td><td class="n">'+p.d+'</td><td class="n"><b>'+fmt(p.h,1)+'</b></td></tr>' }).join('')+'</tbody></table>' : '<div class="empty small">Sem registos.</div>')+'</div>'+
    '<div class="panel"><h2>Por setor</h2>'+Charts.hbars({rows:Object.keys(St).sort(function(a,b){ return St[b]-St[a] }).map(function(s){ return {l:s, v:St[s], c:C} }), unit:'h', dec:1, empty:'Sem registos.'})+'</div></div>';
}
/* ---------- indicadores (para reduzir as horas extra) ----------
   calc(): números do ano até hoje (ou do ano inteiro, se já passou). Limite anual por pessoa: flow_config/horasextra.limiteAno (150 h por omissão:
   art. 228.º do Código do Trabalho para médias e grandes empresas; confirmar com os RH se a convenção coletiva tem outro valor). */
var MESES=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'], SEMANA=['seg','ter','qua','qui','sex','sáb','dom'];
function limite(){ return +cfg().limiteAno||150 }
function calc(R, ano, lim, hojeS){
  var L=R.filter(function(r){ return String(r.data).slice(0,4)===ano && +r.horas>0 }), h=function(r){ return +r.horas||0 }, soma=function(X){ return X.reduce(function(s,r){ return s+h(r) },0) };
  var tot=soma(L), P={}, St={}, M=MESES.map(function(){ return {} }), W=[0,0,0,0,0,0,0], Sb={}, Ob={}, sub=0;
  L.forEach(function(r){ var k=canonOp(r.nome), x=h(r), d=new Date(Date.parse(r.data+'T12:00')), m=+String(r.data).slice(5,7)-1, s=r.setor||'–';
    var p=P[k]=P[k]||{n:k, s:s, h:0, d:0}; p.h+=x; p.d++;
    var t=St[s]=St[s]||{s:s, h:0, p:{}}; t.h+=x; t.p[k]=1;
    M[m][r.motivo]=(M[m][r.motivo]||0)+x; W[(d.getDay()+6)%7]+=x;
    if(r.subst){ sub+=x; var q=canonOp(r.subst); Sb[q]=(Sb[q]||0)+x }
    var o=String(r.obs||'').trim().replace(/\s+/g,' '); if(o){ var ko=o.toLowerCase(); (Ob[ko]=Ob[ko]||{t:o, h:0}).h+=x } });
  var pes=Object.keys(P).map(function(k){ return P[k] }).sort(function(a,b){ return b.h-a.h }), set=Object.keys(St).map(function(k){ var t=St[k]; t.np=Object.keys(t.p).length; return t }).sort(function(a,b){ return b.h-a.h });
  var top10=pes.slice(0,10).reduce(function(s,p){ return s+p.h },0), fds=W[5]+W[6];
  /* mesmo período do ano anterior, para comparar */
  var ant=String(+ano-1), corte=hojeS.slice(0,4)===ano? hojeS.slice(5) : '12-31', La=R.filter(function(r){ return String(r.data).slice(0,4)===ant && String(r.data).slice(5)<=corte }), totA=soma(La);
  /* últimas 12 semanas (até hoje, ou até ao fim do ano escolhido) */
  var fim=hojeS.slice(0,4)===ano? hojeS : ano+'-12-31', seg0=segunda(fim), sem=[];
  for(var i=11;i>=0;i--){ var a=new Date(Date.parse(seg0+'T12:00')); a.setDate(a.getDate()-7*i); var ai=iso(a), b=new Date(a); b.setDate(b.getDate()+6); var bi=iso(b);
    sem.push({l:fdate(ai).slice(0,5), v:soma(R.filter(function(r){ return r.data>=ai && r.data<=bi }))}) }
  var mesesDec=hojeS.slice(0,4)===ano? +hojeS.slice(5,7) - 1 + (+hojeS.slice(8,10))/31 : 12;
  return {ano:ano, Ob:Object.keys(Ob).map(function(k){ return Ob[k] }).sort(function(a,b){ return b.h-a.h }), L:L, tot:tot, pes:pes, set:set, M:M, W:W, sub:sub, Sb:Sb, top10:top10, fds:fds, totA:totA, ant:ant, sem:sem, lim:lim,
    proj:pes.map(function(p){ return {n:p.n, s:p.s, h:p.h, prev:mesesDec>0? p.h/mesesDec*12 : p.h} }).filter(function(p){ return p.h>=lim*0.8 || (hojeS.slice(0,4)===ano && p.prev>=lim) }), mesesDec:mesesDec} }
function indicadores(){
  var anos=Array.from(new Set(regs().map(function(r){ return String(r.data).slice(0,4) }).concat([hoje().slice(0,4)]))).sort().reverse(), ano=F.ano||hoje().slice(0,4);
  var K=calc(regs(), ano, limite(), hoje()), pc=function(a,b){ return b? Math.round(a/b*100)+'%' : '–' };
  var filt='<div class="filters"><select id="hxAno">'+anos.map(function(a){ return '<option'+(a===ano?' selected':'')+'>'+a+'</option>' }).join('')+'</select><span class="small muted">'+(ano===hoje().slice(0,4)? 'Do início do ano até hoje' : 'Ano completo')+'</span></div>';
  if(!K.L.length) return filt+'<div class="panel empty">Sem horas extra registadas em '+ano+'. '+(master()? 'Importe o histórico em Configuração › Importar do Excel.' : '')+'</div>';
  var semanas=Math.max(1, K.mesesDec*4.345), var_=K.totA? (K.tot-K.totA)/K.totA : null;
  /* leituras automáticas: onde está o peso das horas extra */
  var dicas=[];
  if(K.pes.length>=10) dicas.push('<b>'+pc(K.top10,K.tot)+'</b> das horas estão em <b>10 pessoas</b> ('+K.pes.length+' fizeram horas extra). Rever a carga destas pessoas reduz mais depressa.');
  if(K.set[0]) dicas.push('O setor <b>'+esc(K.set[0].s)+'</b> tem <b>'+pc(K.set[0].h,K.tot)+'</b> das horas'+(K.set[1]? '; com '+esc(K.set[1].s)+' chega a <b>'+pc(K.set[0].h+K.set[1].h,K.tot)+'</b>' : '')+'.');
  if(K.sub) dicas.push('<b>'+pc(K.sub,K.tot)+'</b> das horas são para <b>substituir quem faltou</b>: reduzir ausências ou ter polivalência baixa as horas extra.');
  if(K.fds) dicas.push('<b>'+pc(K.fds,K.tot)+'</b> das horas são ao <b>fim de semana</b>, as mais caras.');
  if(K.proj.length) dicas.push('<b>'+K.proj.length+' pessoa'+(K.proj.length>1?'s':'')+'</b> perto ou acima do limite de <b>'+K.lim+' h/ano</b> (ou a caminho, ao ritmo atual).');
  var tipos=TIPOS.map(function(t){ return {name:t[1], vals:K.M.map(function(m){ return m[t[0]]||0 })} }).filter(function(s){ return s.vals.some(Boolean) });
  return filt+A.kpis([{v:fmt(K.tot,0)+' h', l:'Horas extra '+ano, s:K.totA? (var_>0?'+':'')+Math.round(var_*100)+'% vs mesmo período de '+K.ant : '', cls:var_>0.05?'bad':var_!=null&&var_<-0.05?'ok':''},
      {v:fmt(K.tot/semanas,0)+' h', l:'Por semana (média)'},{v:K.pes.length, l:'Pessoas com horas extra', s:fmt(K.tot/K.pes.length,1)+' h por pessoa'},
      {v:pc(K.top10,K.tot), l:'Nas 10 pessoas com mais horas'},{v:pc(K.sub,K.tot), l:'Para substituir ausências'},{v:pc(K.fds,K.tot), l:'Ao fim de semana'},{v:K.proj.length, l:'Perto do limite ('+K.lim+' h/ano)', cls:K.proj.length?'warn':''}])+
    '<div class="panel" style="margin-bottom:14px"><h2>Onde atuar</h2><ul class="hx-dicas">'+dicas.map(function(d){ return '<li>'+d+'</li>' }).join('')+'</ul></div>'+
    '<div class="grid2"><div class="panel"><h2>Por mês e tipo</h2>'+Charts.bars({cats:MESES, series:tipos, unit:'h', dec:0, stacked:true})+'</div>'+
      '<div class="panel"><h2>Últimas 12 semanas</h2>'+Charts.bars({cats:K.sem.map(function(s){ return s.l }), series:[{name:'Horas extra', color:C, vals:K.sem.map(function(s){ return s.v })}], unit:'h', dec:0})+'</div></div>'+
    '<div class="grid2" style="margin-top:14px"><div class="panel"><h2>Quem faz mais horas</h2><p class="small muted" style="margin:2px 0 8px">Top 15 em '+ano+'. Vermelho = acima do limite anual; laranja = acima de 80%.</p>'+
        Charts.hbars({rows:K.pes.slice(0,15).map(function(p){ return {l:p.n, v:p.h, s:'('+esc(p.s)+' · '+p.d+' dias)', c:p.h>=K.lim? 'var(--st-crit)' : p.h>=K.lim*0.8? 'var(--st-warn)' : C} }), unit:'h', dec:0})+'</div>'+
      '<div class="panel"><h2>Por setor</h2><table class="t"><thead><tr><th>Setor</th><th class="n">Horas</th><th class="n">%</th><th class="n">Pessoas</th><th class="n">h/pessoa</th></tr></thead><tbody>'+
        K.set.map(function(s){ return '<tr><td><b>'+esc(s.s)+'</b></td><td class="n">'+fmt(s.h,0)+'</td><td class="n">'+pc(s.h,K.tot)+'</td><td class="n">'+s.np+'</td><td class="n">'+fmt(s.h/s.np,1)+'</td></tr>' }).join('')+'</tbody></table></div></div>'+
    '<div class="grid2" style="margin-top:14px"><div class="panel"><h2>Por dia da semana</h2>'+Charts.bars({cats:SEMANA, series:[{name:'Horas extra', color:C, vals:K.W}], unit:'h', dec:0})+'</div>'+
      '<div class="panel"><h2>Ausências que mais geram horas extra</h2><p class="small muted" style="margin:2px 0 8px">Horas extra feitas a substituir cada pessoa (coluna “Substituição”).</p>'+
        Charts.hbars({rows:Object.keys(K.Sb).sort(function(a,b){ return K.Sb[b]-K.Sb[a] }).slice(0,10).map(function(n){ return {l:n, v:K.Sb[n], c:'var(--st-warn)'} }), unit:'h', dec:0, empty:'Sem substituições registadas.'})+'</div></div>'+
    '<div class="panel" style="margin-top:14px"><h2>Causas (observações)</h2><p class="small muted" style="margin:2px 0 8px">Horas extra por texto das observações (ex.: resposta a avaria, redução de capacidade, cliente). Escrever sempre a causa ajuda a reduzir.'+
      (K.Ob.length? ' Sem observação: <b>'+pc(K.tot-K.Ob.reduce(function(s,o){ return s+o.h },0),K.tot)+'</b> das horas.' : '')+'</p>'+
      Charts.hbars({rows:K.Ob.slice(0,12).map(function(o){ return {l:o.t, v:o.h, c:C} }), unit:'h', dec:0, empty:'Sem observações escritas.'})+'</div>'+
    (K.proj.length? '<div class="panel" style="margin-top:14px"><h2>Perto do limite anual ('+K.lim+' h)</h2><table class="t"><thead><tr><th>Pessoa</th><th>Setor</th><th class="n">Horas '+ano+'</th><th class="n">% do limite</th>'+(ano===hoje().slice(0,4)?'<th class="n">Ao ritmo atual, no fim do ano</th>':'')+'</tr></thead><tbody>'+
      K.proj.map(function(p){ return '<tr><td>'+esc(p.n)+'</td><td>'+esc(p.s)+'</td><td class="n"><b>'+fmt(p.h,0)+'</b></td><td class="n" style="color:'+(p.h>=K.lim?'var(--bad)':'var(--warn)')+'">'+pc(p.h,K.lim)+'</td>'+(ano===hoje().slice(0,4)?'<td class="n">'+fmt(p.prev,0)+' h</td>':'')+'</tr>' }).join('')+'</tbody></table></div>' : '');
}
function config(){
  if(!master()) return '';
  var U=users().slice().sort(function(a,b){ return String(a.nome||a.email).localeCompare(String(b.nome||b.email)) }), cur=uidsAcesso(), c=cfg();
  return '<div class="panel"><h2>Quem regista horas extra</h2><p class="small muted" style="margin:2px 0 8px">Só estas pessoas (e o master) veem e registam horas extra. '+(c.uids? '' : '<b style="color:var(--warn)">Ainda por gravar:</b> enquanto não gravar, a base de dados só deixa o master registar.')+'</p>'+
    '<div class="hx-row">'+U.map(function(u){ return chip(cur.indexOf(u.id)>=0, 'data-u="'+esc(u.id)+'"', esc(u.nome||u.email)) }).join('')+'</div>'+
    '<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="btn primary" id="hxCfg">Gravar quem regista</button><button class="btn" id="hxImp">Importar do Excel (folha BD)</button></div>'+
    '<label class="fld" style="max-width:340px;margin-top:12px">Limite anual de horas extra por pessoa<input id="hxLim" type="text" inputmode="decimal" value="'+limite()+'"><small>150 h é o limite do art. 228.º do Código do Trabalho para médias e grandes empresas; confirme com os RH se a convenção coletiva tem outro.</small></label></div>';
}
A.register('horas-extra',{
  html:function(){
    if(!acesso()) return A.head({c:C, mod:MOD, title:'Horas extra'})+'<div class="panel empty">O registo de horas extra é só para os supervisores indicados pelo master.</div>';
    ligar();
    var t=A.tab('hx','reg');
    var corpo=ERRO? '<div class="panel empty">Sem acesso aos registos de horas extra. '+(master()? 'Grave “Quem regista” no separador Configuração e publique o firestore.rules.' : 'Peça ao master para o incluir em “Quem regista”.')+'</div>'
      : t==='res'? resumo() : t==='ind'? indicadores() : t==='cfg'? config() : '<div class="hx-grid">'+registar()+recentes()+'</div>';
    return A.head({c:C, mod:MOD, title:'Horas extra', p:'Registo rápido das horas extra das equipas: dia, tipo, horas, tocar nas pessoas e registar.'})+
      A.tabs('hx',[['reg','Registar'],['ind','Indicadores'],['res','Resumo do mês']].concat(master()? [['cfg','Configuração']] : []), t)+corpo;
  },
  bind:function(r){ if(!acesso()) return;
    var re=function(){ A.render() };
    r.querySelectorAll('[data-dia]').forEach(function(b){ b.onclick=function(){ F.dia=b.dataset.dia; re() } });
    if($('hxDia')) $('hxDia').onchange=function(){ if(this.value){ F.dia=this.value; re() } };
    r.querySelectorAll('[data-tipo]').forEach(function(b){ b.onclick=function(){ F.tipo=b.dataset.tipo; memGuardar({tipo:F.tipo}); re() } });
    r.querySelectorAll('[data-h]').forEach(function(b){ b.onclick=function(){ F.horas=+b.dataset.h; re() } });
    if($('hxH')) $('hxH').onchange=function(){ var v=parseFloat(String(this.value).replace(',','.')); if(v>0 && v<=16){ F.horas=Math.round(v*4)/4; re() } else if(this.value) A.toast('Horas entre 0,25 e 16.') };
    r.querySelectorAll('[data-set]').forEach(function(b){ b.onclick=function(){ var s=b.dataset.set, i=F.setores.indexOf(s); if(i>=0) F.setores.splice(i,1); else F.setores.push(s); memGuardar({setores:F.setores}); re() } });
    r.querySelectorAll('[data-p]').forEach(function(b){ b.onclick=function(){ var n=b.dataset.p; if(F.sel[n]) delete F.sel[n]; else F.sel[n]={setor:b.dataset.ps}; re() } });
    var q=$('hxQ'); if(q){ q.oninput=function(){ F.q=q.value; clearTimeout(F.tq); F.tq=setTimeout(function(){ re(); var x=$('hxQ'); if(x){ x.focus(); x.setSelectionRange(x.value.length, x.value.length) } }, 250) } }
    if($('hxOutra')) $('hxOutra').onclick=function(){ var n=F.q.trim(); if(n){ F.sel[n]={setor:''}; F.q=''; re() } };
    if($('hxMais')) $('hxMais').onclick=function(){ F.extra=!F.extra; re() };
    if($('hxSub')) $('hxSub').oninput=function(){ F.subst=this.value };
    if($('hxObs')) $('hxObs').oninput=function(){ F.obs=this.value };
    if($('hxGo')) $('hxGo').onclick=function(){ var b=this, N=Object.keys(F.sel); if(!N.length || !(F.horas>0)) return;
      var dup=N.filter(function(n){ return jaTem(n, F.dia).length });
      if(dup.length && b.dataset.ok!=='1'){ b.dataset.ok='1'; b.textContent='Confirmar: '+dup.length+' já tem registo neste dia'; return }
      b.disabled=true;
      Promise.all(N.map(function(n){ var o=A.operadores().filter(function(x){ return chave(x.nome)===chave(n) })[0];
        return A.add('hext', {data:F.dia, nome:o? o.nome : n, opId:o? o.id : '', setor:F.sel[n].setor || (o&&o.setor) || '', motivo:F.tipo, horas:F.horas, subst:(F.subst||'').trim(), obs:(F.obs||'').trim(), por:S.uid||'', porNome:S.names[S.uid]||''}) }))
      .then(function(){ A.toast(N.length+' registo'+(N.length>1?'s':'')+' de horas extra gravado'+(N.length>1?'s':'')+'.'); F.sel={}; F.subst=''; F.obs=''; F.q=''; re() })
      .catch(function(e){ b.disabled=false; A.toast('Não foi possível gravar'+(e&&e.code==='permission-denied'? ': sem permissão.' : '.')) }) };
    r.querySelectorAll('[data-del]').forEach(function(b){ b.onclick=function(){ if(b.dataset.ok!=='1'){ b.dataset.ok='1'; b.textContent='Apagar?'; return } A.del('hext', b.dataset.del).catch(function(){ A.toast('Não foi possível apagar.') }) } });
    r.querySelectorAll('[data-ed]').forEach(function(b){ b.onclick=function(){ var x=A.get('hext', b.dataset.ed); if(!x) return;
      A.openForm({title:'Horas extra · '+x.nome, values:x, fields:[{k:'data',l:'Dia',t:'date',req:1},{k:'motivo',l:'Tipo',t:'select',o:TIPOS,req:1},{k:'horas',l:'Horas',t:'number',req:1},{k:'setor',l:'Setor'},{k:'subst',l:'Substitui'},{k:'obs',l:'Observações',full:1}],
        validate:function(v){ if(!(v.horas>0 && v.horas<=16)) return 'Horas entre 0,25 e 16.' },
        submit:function(v){ return A.put('hext', x.id, Object.assign({}, A.clean(x), v)) } }) } });
    if($('hxAno')) $('hxAno').onchange=function(){ F.ano=this.value; re() };
    if($('hxLim')) $('hxLim').onchange=function(){ var v=parseFloat(String(this.value).replace(',','.')); if(!(v>0)) return; A.put('config','horasextra', Object.assign({}, A.clean(cfg()), {limiteAno:v})).then(function(){ A.toast('Limite gravado.') }).catch(function(){ A.toast('Não foi possível gravar.') }) };
    if($('hxMes')) $('hxMes').onchange=function(){ F.mes=this.value; re() };
    if($('hxXls')) $('hxXls').onclick=function(){ exportar(F.mes||hoje().slice(0,7)) };
    if($('hxXlsA')) $('hxXlsA').onclick=function(){ exportar((F.mes||hoje()).slice(0,4)) };
    r.querySelectorAll('[data-u]').forEach(function(b){ b.onclick=function(){ b.classList.toggle('on') } });
    if($('hxCfg')) $('hxCfg').onclick=function(){ var u=[].map.call(r.querySelectorAll('[data-u].on'), function(x){ return x.dataset.u });
      A.put('config','horasextra', Object.assign({}, A.clean(cfg()), {uids:u, nomes:u.map(function(id){ return S.names[id] || (A.get('utilizadores',id)||{}).nome || id })})).then(function(){ A.toast('Gravado.') }).catch(function(){ A.toast('Não foi possível gravar.') }) };
    if($('hxImp')) $('hxImp').onclick=importar;
  }
});

/* Excel no formato da folha BD do Registo Diário, para continuar a usar o mesmo ficheiro / enviar aos RH */
async function exportar(per){
  try{ await A.loadX() }catch(e){ A.toast('Não foi possível carregar o leitor de Excel.'); return }
  var L=regs().filter(function(r){ return String(r.data).indexOf(per)===0 }).sort(function(a,b){ return String(a.data).localeCompare(String(b.data)) || String(a.nome).localeCompare(String(b.nome)) });
  var aoa=[['Colaborador','Setor','Data inicio','Data fim','Motivo','Dias','Horas','Substituição','Observações','Mês','Registado por']].concat(L.map(function(r){ return [r.nome, r.setor||'', r.data, r.dataFim||r.data, r.motivo, 1, +r.horas||0, r.subst||'', r.obs||'', +String(r.data).slice(5,7), r.porNome||''] }));
  var ws=XLSX.utils.aoa_to_sheet(aoa); ws['!cols']=[{wch:24},{wch:9},{wch:11},{wch:11},{wch:8},{wch:5},{wch:6},{wch:22},{wch:30},{wch:5},{wch:18}];
  var wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'BD'); XLSX.writeFile(wb, 'Horas_extra_'+per+'.xlsx');
}
/* importar o histórico da folha BD (só as linhas HE…); ids fixos, por isso importar de novo não duplica */
function importar(){
  A.showModal('<h2>Importar horas extra do Excel</h2><p class="muted" style="margin:0">Escolha o Registo Diário. Leio a folha BD (Colaborador, Setor, Data inicio, Motivo, Horas, Substituição, Observações) e importo só as horas extra (HE, HE_LE, HE_RA). Pode importar de novo sem duplicar.</p>'+
    '<label class="fld">Ficheiro<input type="file" id="hiF" accept=".xlsx,.xlsm,.xls"></label><div id="hiL" class="small"></div><div class="foot"><span class="err" id="hiE"></span><button class="btn" id="hiX">Fechar</button><button class="btn primary" id="hiOk" disabled>Importar</button></div>',
  function(){ var L=[]; $('hiX').onclick=A.closeModal;
    $('hiF').onchange=async function(e){ var f=e.target.files[0]; if(!f) return; $('hiL').textContent='A ler…';
      try{ await A.loadX(); var wb=XLSX.read(await f.arrayBuffer(),{type:'array', cellDates:true}), n=wb.SheetNames.filter(function(x){ return /^bd$/i.test(x.trim()) })[0]||wb.SheetNames[0], a=XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:true,defval:''});
        var h=a.findIndex(function(r){ return r.some(function(v){ return /^colaborador$/i.test(String(v).trim()) }) }); if(h<0) throw 0;
        var c={}; a[h].forEach(function(v,j){ c[A.norm(v)]=j }); var d=function(v){ if(v instanceof Date) return iso(v); var m=/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/.exec(String(v||'')); return m? m[3]+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[1]).slice(-2) : /^\d{4}-\d{2}-\d{2}/.test(String(v))? String(v).slice(0,10) : '' };
        L=[]; for(var i=h+1;i<a.length;i++){ var r=a[i], mot=String(r[c.motivo]||'').trim().toUpperCase(), nome=String(r[c.colaborador]||'').trim(), dt=d(r[c.datainicio]), hr=parseFloat(String(r[c.horas]).replace(',','.'));
          if(!nome || mot.indexOf('HE')!==0 || !dt || !(hr>0)) continue;
          L.push({id:A.idKey('imp_'+A.norm(nome)+'_'+dt+'_'+mot+'_'+(i+1)), data:dt, dataFim:d(r[c.datafim])||dt, nome:nome, setor:String(r[c.setor]||'').trim(), motivo:mot, horas:hr, subst:String(r[c.substituicao]||'').trim(), obs:String(r[c.observacoes]||'').trim(), origem:'importação'}) }
        $('hiL').innerHTML='<b>'+L.length+'</b> registos de horas extra encontrados ('+(L.length? L[0].data+' a '+L[L.length-1].data : '')+').'; $('hiOk').disabled=!L.length }
      catch(err){ $('hiL').textContent='Não encontrei a folha BD com a coluna “Colaborador”.' } };
    $('hiOk').onclick=async function(){ var b=this; b.disabled=true; var n=0;
      try{ for(var i=0;i<L.length;i+=25){ await Promise.all(L.slice(i,i+25).map(function(x){ var id=x.id; delete x.id; return A.put('hext', id, x) })); n=Math.min(L.length, i+25); $('hiE').textContent='A gravar… '+n+' de '+L.length }
        A.closeModal(); A.toast(L.length+' registos importados.') }catch(e){ $('hiE').textContent='Parou em '+n+' de '+L.length+' (sem permissão ou sem ligação).'; b.disabled=false } };
  });
}
window.HorasExtra={calc:calc};
})();
