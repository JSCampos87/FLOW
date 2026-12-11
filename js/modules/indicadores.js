/* Módulo Indicadores: painel transversal com os números-chave de todas as ferramentas da app. */
(function(){
var A=App, S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, I=window.Impressao, Q=window.Qualidade, C='var(--c-ind)';
/* Painel geral: um pouco de tudo (pedido do João, 11/12/2026): qualidade, impressão, produção, performance dos operadores, fornecedores e projetos.
   A produção e a performance usam os factos do ano (window.KPI.carregarAno), carregados uma vez por sessão. */
var A_CARR=null;
function factosAno(ano){ var K=window.KPI, c=K&&K.carr(); if(c && c.ok && c.a===ano) return c.F; if(K && A_CARR!==ano && !(c && c.a===ano)){ A_CARR=ano; K.carregarAno(ano).then(function(){ A_CARR=null; A.render() }).catch(function(){ A_CARR=null }) } return null }
function tit(t, cor, href){ return '<h2 style="font-size:18px;margin:6px 0 8px;color:'+cor+'">'+esc(t)+(href?' <a class="small" href="'+href+'" style="font-weight:400">ver tudo →</a>':'')+'</h2>' }
/* ano da produção: o atual, ou o último com dados do SAP (ex.: início de janeiro) */
function anoK(){ var a=new Date().getFullYear(), L=(window.KPI && KPI.anosDisp())||[]; return L.indexOf(a)>=0 || !L.length? a : L[L.length-1] }
function maqNome(id){ var K=window.KPICore; return K && K.maqInfo? K.maqInfo(id).nome : id }
function producao(anoN){
  var F=factosAno(anoN); if(!F) return tit('Produção','var(--c-imp)','#kpi')+'<div class="panel empty small">A carregar os indicadores de produção de '+anoN+'…</div>';
  var ob=window.KPI.objMap(anoN), ht=0, q=0, eq=0, htO=0, M={};
  F.forEach(function(f){ var o=+ob[f.maq]||0, m=M[f.maq]=M[f.maq]||{ht:0, eq:0, htO:0}; ht+=f.ht||0; q+=f.qOut||0; m.ht+=f.ht||0; if(o>0){ eq+=(f.qOut||0)/o; htO+=f.ht||0; m.eq+=(f.qOut||0)/o; m.htO+=f.ht||0 } });
  var up=htO>0? eq/htO : null;
  var rows=Object.keys(M).filter(function(k){ return M[k].htO>1 }).map(function(k){ var v=M[k].eq/M[k].htO*100; return {l:maqNome(k), v:v, s:'('+fmt(M[k].ht,0)+' h)', c:v<90?'var(--st-crit)':v<100?'var(--st-warn)':'var(--st-good)'} }).sort(function(a,b){ return b.v-a.v });
  return tit('Produção','var(--c-imp)','#kpi')+A.kpis([{v:fmt(q/1e6,1)+' M',l:'Folhas tiradas em '+anoN},{v:fmt(ht,0)+' h',l:'Horas de máquina'},{v:up==null?'–':fmt(up*100,0)+'%',l:'Uptime vs objetivo',s:'100% = ao ritmo do objetivo',cls:up!=null&&up<0.9?'warn':''},{v:Object.keys(M).length,l:'Máquinas com registos'}])+
    '<div class="panel" style="margin-bottom:14px"><h2>Uptime vs objetivo por máquina</h2><p class="small muted" style="margin:2px 0 8px">'+anoN+' · tiragem ÷ objetivo da máquina (horas trabalhadas)</p>'+Charts.hbars({rows:rows,unit:'%',dec:0,empty:'Sem máquinas com objetivo.'})+'</div>';
}
function performance(anoN){
  var O=window.Operador; if(!O || !(A.toolOk? A.toolOk('kpi-perf') : true)) return '';
  if(!factosAno(anoN)) return '';
  var R=O.avaliar({ano:anoN, tipo:'ano'}); if(!R || !R.linhas.length) return '';
  var N=R.c.niveis, cont=N.map(function(n,i){ return R.linhas.filter(function(l){ return l.nivel.i===i }).length });
  return tit('Performance dos operadores','var(--c-ind)','#kpi-perf')+'<div class="grid2" style="margin-bottom:14px">'+
    '<div class="panel"><h2>Top 5 em '+anoN+'</h2>'+A.table(R.linhas.slice(0,5).map(function(l,i){ return {id:l.op, i:i, l:l} }),[{l:'#',v:function(r){ return '<b>'+(r.i+1)+'</b>' }},
      {l:'Operador',v:function(r){ return '<a href="#operador-'+encodeURIComponent(r.l.op)+'">'+esc(r.l.op)+'</a>' }},{l:'Nível',v:function(r){ return '<span class="lvl lvl-'+(r.l.nivel.i%5)+'">'+esc(r.l.nivel.nome)+'</span>' }},
      {l:'Pontos',n:1,v:function(r){ return '<b>'+fmt(r.l.pts,0)+'</b>' }},{l:'Horas',n:1,v:function(r){ return fmt(r.l.ht,0) }}])+'</div>'+
    '<div class="panel"><h2>Operadores por nível</h2><p class="small muted" style="margin:2px 0 8px">'+R.linhas.length+' operadores avaliados em '+anoN+'</p>'+
      Charts.hbars({rows:N.map(function(n,i){ return {l:n.nome, v:cont[i], c:'var(--s'+[3,1,7,8,4][i%5]+')'} }).reverse(), unit:'op.'})+'</div></div>';
}
function fornecedores(ano){
  var F=window.Fornecedores; if(!F || !S.hist.ok) return '';
  var L=F.rfList(), ytd=L.filter(function(r){ return String(r.data||'').slice(0,4)===ano }), ab=L.filter(function(r){ return r.estado!=='Fechada' && A.days(r.data)<400 }), g={};
  ytd.forEach(function(r){ var k=r.fornecedor||'—'; g[k]=(g[k]||0)+1 });
  var rows=Object.keys(g).map(function(k){ return {l:k, v:g[k]} }).sort(function(a,b){ return b.v-a.v }).slice(0,8);
  return tit('Fornecedores','var(--c-qual)','#fornecedores')+A.kpis([{v:ytd.length,l:'Reclamações a fornecedores em '+ano},{v:ab.length,l:'Em aberto',cls:ab.length?'warn':''},{v:Object.keys(g).length,l:'Fornecedores reclamados em '+ano}])+
    (rows.length? '<div class="panel" style="margin-bottom:14px"><h2>Reclamações por fornecedor</h2><p class="small muted" style="margin:2px 0 8px">'+ano+' · os 8 com mais reclamações</p>'+Charts.hbars({rows:rows,unit:'rec.',color:'var(--s2)'})+'</div>' : '');
}
function projetos(){
  var P=window.Projetos; if(!P) return ''; var L=P.projetos().filter(function(p){ return (p.estado||'Em curso')==='Em curso' }); if(!L.length) return '';
  var ac=P.acoes().filter(function(a){ return L.some(function(p){ return p.id===a.proj }) }), at=ac.filter(P.atrasada).length, feitas=ac.filter(function(a){ return a.estado==='Feita' }).length;
  return tit('Projetos','var(--c-proj)','#projetos')+A.kpis([{v:L.length,l:'Projetos em curso'},{v:ac.length? fmt(feitas/ac.length*100,0)+'%' : '–',l:'Ações feitas',s:ac.length+' ações'},{v:at,l:'Ações atrasadas',cls:at?'bad':''}]);
}
A.register('painel',{
  html:function(){
    var ano=String(new Date().getFullYear()), anoAnt=String(+ano-1), hoje=A.today(), mmdd=hoje.slice(4);
    var inc=Q.incList(), d=function(i){return String(i.dataIncidencia||i.dataReclamacao||'')};
    var ytd=inc.filter(function(i){return d(i).slice(0,4)===ano}), ytdAnt=inc.filter(function(i){return d(i).slice(0,4)===anoAnt && d(i).slice(4)<=mmdd});
    var st=Q.incStats(ytd), stA=Q.incStats(ytdAnt);
    var cmp=function(a,b){ if(!b) return ''; var p=(a-b)/b*100; return (p>0?'▲ ':'▼ ')+fmt(Math.abs(p),0)+'% vs '+anoAnt };
    var abertas=inc.filter(function(i){return i.estado!=='Fechada'}).length;
    var ct=A.list('cartolinactrl').filter(function(c){return A.days(c.data)<=90}), ctOk=ct.filter(function(c){return c.resultado==='ok'}).length;
    var L=I.leituras().filter(function(r){return A.days(r.data)<=30}), n=0, o=0, porPonto={};
    L.forEach(function(r){ ['alcool','cond','ph'].forEach(function(p){ if(r[p]==null) return; n++; var out=I.outL(r.ponto,p,r[p]); if(out) o++; var k=r.ponto; porPonto[k]=porPonto[k]||{n:0,ok:0}; porPonto[k].n++; if(!out) porPonto[k].ok++ }) });
    var cau=A.list('cauchos'), c30=cau.filter(function(c){return c.montagem && A.days(c.montagem.d)<=30}).length;
    var it=A.list('intervencoes'), i30=it.filter(function(i){return A.days(i.data)<=30}).length;
    var vz=A.list('verniz').filter(function(v){return v.estado!=='esgotado'}), kg=vz.reduce(function(s,v){return s+(v.kg||0)},0);
    var mq=I.impMaq();
    var months=[], now=new Date(); for(var k=11;k>=0;k--){ var dt=new Date(now.getFullYear(),now.getMonth()-k,1); months.push(dt.getFullYear()+'-'+('0'+(dt.getMonth()+1)).slice(-2)) }
    var fg={}; A.list('cartolinactrl').filter(function(c){return A.days(c.data)<=365}).forEach(function(c){ var f=fg[c.fornecedor]=fg[c.fornecedor]||{n:0,ok:0}; f.n++; if(c.resultado==='ok') f.ok++ });
    return '<div class="head" style="--c:'+C+'"><div><div class="eyebrow">Indicadores</div><h1>Painel de indicadores</h1><p>Um pouco de tudo: qualidade, impressão, produção, performance dos operadores, fornecedores e projetos, calculado a partir dos registos do FLOW.</p></div></div>'+
      '<h2 style="font-size:18px;margin:0 0 8px;color:var(--c-qual)">Qualidade</h2>'+
      A.kpis([{v:st.fii,l:'FII em '+ano,s:cmp(st.fii,stA.fii)},{v:st.fic,l:'FIQ em '+ano,s:cmp(st.fic,stA.fic)},{v:abertas,l:'Melhorias por fechar',cls:abertas?'warn':''},
        {v:st.reproc!=null?fmt(st.reproc,1)+' h':'–',l:'Reprocessamento médio '+ano},{v:ct.length?fmt(ctOk/ct.length*100,0)+'%':'–',l:'Cartolina conforme (90 d)',s:ct.length+' controlos'}])+
      '<h2 style="font-size:18px;margin:6px 0 8px;color:var(--c-imp)">Impressão</h2>'+
      A.kpis([{v:n?fmt((n-o)/n*100,0)+'%':'–',l:'Águas dentro dos limites (30 d)',cls:n&&o/n>0.1?'warn':''},{v:c30,l:'Cauchos montados (30 d)'},{v:cau.filter(function(c){return c.estado==='stock'}).length,l:'Cauchos em stock'},
        {v:i30,l:'Intervenções técnicas (30 d)'},{v:fmt(kg,0)+' kg',l:'Verniz em reserva',s:vz.length+' reservas'}])+
      producao(anoK())+performance(anoK())+fornecedores(ano)+projetos()+
      '<div class="grid2">'+
        '<div class="panel"><h2>FII e FIQ por mês</h2><p class="small muted" style="margin:2px 0 8px">Últimos 12 meses</p>'+Charts.bars({cats:months.map(function(m){return m.slice(5)+'/'+m.slice(2,4)}),series:[{name:'FII · internas',color:'var(--s1)',vals:months.map(function(m){return inc.filter(function(i){return i.tipo==='FII'&&d(i).slice(0,7)===m}).length})},{name:'FIQ · externas',color:'var(--s2)',vals:months.map(function(m){return inc.filter(function(i){return i.tipo==='FIQ'&&d(i).slice(0,7)===m}).length})}],unit:'inc.'})+'</div>'+
        '<div class="panel"><h2>Águas dentro dos limites</h2><p class="small muted" style="margin:2px 0 8px">% de leituras conformes por ponto, últimos 30 dias</p>'+Charts.hbars({rows:I.pontos().map(function(p){var x=porPonto[p.id];return {l:p.nome,v:x?x.ok/x.n*100:0,s:x?'('+x.n+')':'',c:x&&x.ok/x.n<0.9?'var(--st-crit)':'var(--s3)'}}),unit:'%',dec:0,empty:'Sem medições nos últimos 30 dias.'})+'</div>'+
        '<div class="panel"><h2>Cauchos montados por máquina</h2><p class="small muted" style="margin:2px 0 8px">Últimos 90 dias</p>'+Charts.hbars({rows:mq.map(function(m){return {l:m.nome,v:cau.filter(function(c){return c.maquina===m.id&&c.montagem&&A.days(c.montagem.d)<=90}).length}}),unit:'un.',color:'var(--s2)'})+'</div>'+
        '<div class="panel"><h2>Conformidade da cartolina por fornecedor</h2><p class="small muted" style="margin:2px 0 8px">% de controlos conformes, últimos 12 meses (n.º de controlos)</p>'+Charts.hbars({rows:Object.keys(fg).map(function(f){return {l:f,v:fg[f].ok/fg[f].n*100,s:'('+fg[f].n+')',c:fg[f].ok/fg[f].n<0.9?'var(--st-crit)':'var(--s1)'}}).sort(function(a,b){return a.v-b.v}),unit:'%',dec:0,empty:'Sem controlos de cartolina.'})+'</div>'+
        '<div class="panel"><h2>Intervenções técnicas por máquina</h2><p class="small muted" style="margin:2px 0 8px">Últimos 90 dias</p>'+Charts.hbars({rows:mq.map(function(m){return {l:m.nome,v:it.filter(function(i){return i.maquina===m.id&&A.days(i.data)<=90}).length}}),color:'var(--s7)'})+'</div>'+
        '<div class="panel"><h2>Setor de origem das incidências</h2><p class="small muted" style="margin:2px 0 8px">FII + FIQ em '+ano+'</p>'+Charts.hbars({rows:A.SETORES.map(function(s){return {l:s,v:ytd.filter(function(i){return i.setorOrigem===s}).length}}).sort(function(a,b){return b.v-a.v}),color:'var(--s4)'})+'</div>'+
      '</div><p class="small muted" style="margin-top:14px">As Auditorias PCM e o PCV Ferramentas guardam os dados nas suas próprias apps e ainda não entram neste painel.</p>';
  },
  bind:function(r){ Charts.bind(r) }
});
})();
