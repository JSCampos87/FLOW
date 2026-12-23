/* Gestão de produção › Planeamento da impressão (#planeamento, pedido do João, 22/12/2026).
   O Excel "Planeamento AAAA.xlsx" (uma folha por semana) passa para o FLOW:
   - Semana: uma pilha por máquina de impressão (R908, CD2, XL105). Arrastam-se os blocos dos clientes para a máquina e
     preenche-se com milhares de folhas e o n.º de entradas (setups). A pilha enche até à capacidade = uptime × horas disponíveis.
     "Fechar planeamento" congela a semana (ex.: fechado com 2,2 milhões de folhas 3B).
   - Contratos logísticos (Contratos Logísticos.xlsx, importado no ecrã): ciclo de produção de cada cliente. Um bloco planeado antes
     do ciclo (ex.: Cerealis de 3 em 3 semanas) fica assinalado: cada setup a mais custa dinheiro.
   - Planeado vs programado vs executado: planeado = blocos da semana; programado = OF dos planos de impressão da Preparação do plano
     (prepress.js › Prepress.programado, com data e hora); executado = tiragem e entradas do SAP/Fiori (factos dos Indicadores).
   - Relatório semanal (planeado vs executado + lote médio e entradas por cliente): enviado à segunda-feira, a seguir à leitura do Fiori
     (scripts/kpi_fiori.mjs chama Planeamento.autoRelatorio), para os destinatários escolhidos no ecrã. Nunca repete a mesma semana.
   Regras de contagem iguais aos Indicadores: entrada = uma OF numa máquina na semana; lote médio = folhas ÷ entradas.
   R908 (S6): cada folha = 2 folhas 3B; o total 3B soma R908 × 2 + restantes (como o TOTAL 3b do Excel).

   Dados (coleção flow_plan, vivo):
   plan/<ano>-W<ss>  {tipo:'sem', ano, sem, ate, maqs:{<máq>:{up, h}}, blocos:[{id, maq, nome, fl (milhares), ent, op:'O'|'P', es:'E'|'S'}],
                      estado:'aberto'|'fechado', fechado:{em, por, fl, fl3b, ent, porMaq}, origem}
   plan/_cat         {tipo:'cat', blocos:{<chave>:{nome, cor:1..8, alias:[…], contrato}}}   catálogo de blocos (clientes do SAP de cada bloco)
   plan/_contratos   {tipo:'contratos', linhas:[{kam, grupo, cliente, ltCintas, ltCxs, envioPO, tipo, ciclo, qMin, qEnt, stock, outros, tol}], ficheiro, em}
   plan/_cfg         {tipo:'cfg', dest:[emails], auto:true, env:{<ano>-W<ss>:{em, n}}}
   Os dados da empresa (planos, contratos) entram pelos botões "Importar"; nunca estão no código (o site é público). */
(function(){
var A=window.App; if(!A) return;
var S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, C='var(--c-gp)', COL='plan', MOD='Gestão de produção';
var MAQS=[{id:'R908', nome:'R908', up:4000, h:160, f3b:2}, {id:'CD2', nome:'CD2', up:2400, h:40, f3b:1}, {id:'XL105', nome:'XL105', up:4000, h:152, f3b:1}];
var E={ano:null, sem:null, sel:null, q:'', cmpA:null};
var MES=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
function pad(n){ return ('0'+n).slice(-2) }
function wkId(a, s){ return a+'-W'+pad(s) }
function milhar(v){ return v==null || !isFinite(v)? '–' : String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g,' ') }
function kfl(v){ return v==null || !isFinite(v)? '–' : milhar(v)+'k' }
function quem(){ return S.names[S.uid]||S.email||'' }
function nivel(){ return A.NIVEL_R[S.nivel]||0 }
function acesso(){ return !!S.admin || nivel()>=2 || A.can('planeamento') }
function podeEditar(){ return !!S.admin || S.nivel==='master' || (nivel()>=2 && S.nivel!=='diretor') || (S.caps||[]).indexOf('planeamento')>=0 }
function podeReabrir(){ return !!S.admin || S.nivel==='master' || S.nivel==='gestor' }
A.TOOLOK.planeamento=acesso;
function KC(){ return window.KPICore }
function nomeCli(v){ return v? (A.canon? A.canon('cliente', v) : v) : '' }
function semAc(s){ return String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'') }
function chave(s){ return semAc(s).replace(/[^a-z0-9]+/g,'') }
function num(v){ if(v==null || v==='') return null; if(typeof v==='number') return v; var n=parseFloat(String(v).replace(/\s/g,'').replace(',','.')); return isFinite(n)? n : null }

/* ---------- semanas (como os Indicadores: WEEKNUM(data;2) do Excel, semana à segunda, semana 1 = a que tem o 1 de janeiro) ---------- */
function ymd(d){ return d.toISOString().slice(0,10) }
function semDe(dt){ var K=KC(); if(K && K.semanaExcel) return {ano:+dt.slice(0,4), sem:K.semanaExcel(dt)};
  var d=new Date(dt+'T00:00:00Z'), j=new Date(Date.UTC(d.getUTCFullYear(),0,1)), off=(j.getUTCDay()+6)%7; return {ano:d.getUTCFullYear(), sem:Math.floor(((d-j)/864e5+off)/7)+1} }
function datasSem(a, s, ate){ var j=new Date(Date.UTC(a,0,1)), off=(j.getUTCDay()+6)%7, seg=new Date(j.getTime()+((s-1)*7-off)*864e5), dom=new Date(seg.getTime()+((ate||s)-s)*7*864e5+6*864e5);
  var ini=ymd(seg), fim=ymd(dom); if(ini<a+'-01-01') ini=a+'-01-01'; if(fim>a+'-12-31') fim=a+'-12-31'; return {ini:ini, fim:fim} }
function nSem(a){ return semDe(a+'-12-31').sem }
function txtDatas(a, s, ate){ var d=datasSem(a, s, ate), f=function(x){ return (+x.slice(8,10))+' '+MES[+x.slice(5,7)-1] }; return f(d.ini)+' – '+f(d.fim) }
function hoje(){ return semDe(A.today()) }
function anterior(a, s){ return s>1? {ano:a, sem:s-1} : {ano:a-1, sem:nSem(a-1)} }
function seguinte(a, s){ return s<nSem(a)? {ano:a, sem:s+1} : {ano:a+1, sem:1} }
function idx(a, s){ return a*54+s }

/* ---------- dados ---------- */
function docs(){ return A.list(COL) }
function semanas(){ return docs().filter(function(d){ return d.tipo==='sem' }) }
function docSem(a, s){ return A.get(COL, wkId(a, s)) || semanas().filter(function(d){ return d.ano===a && d.sem<s && d.ate>=s })[0] || null }
function cat(){ return (A.get(COL,'_cat')||{}).blocos||{} }
function contratos(){ return (A.get(COL,'_contratos')||{}).linhas||[] }
function cfg(){ return A.get(COL,'_cfg')||{} }
function gravar(id, novo){ var ant=A.get(COL, id); return A.put(COL, id, Object.assign({}, ant? A.clean(ant) : {}, novo)) }
function maqsDe(d){ var L=MAQS.slice(), v={}; L.forEach(function(m){ v[m.id]=1 });
  Object.keys((d&&d.maqs)||{}).concat(((d&&d.blocos)||[]).map(function(b){ return b.maq })).forEach(function(k){ if(k && !v[k]){ v[k]=1; L.push({id:k, nome:k, up:0, h:0, f3b:1}) } }); return L }
function maqDef(id){ return MAQS.filter(function(m){ return m.id===id })[0] || {id:id, nome:id, up:0, h:0, f3b:1} }
/* uptime e horas da semana: os da própria semana; senão os da semana planeada mais recente antes dela; senão os de omissão */
function parMaq(d, a, s, m){ var x=d && d.maqs && d.maqs[m]; if(x && (x.up!=null || x.h!=null)) return {up:+x.up||0, h:+x.h||0};
  var L=semanas().filter(function(y){ return idx(y.ano,y.sem)<idx(a,s) && y.maqs && y.maqs[m] }).sort(function(p,q){ return idx(q.ano,q.sem)-idx(p.ano,p.sem) })[0];
  if(L) return {up:+L.maqs[m].up||0, h:+L.maqs[m].h||0}; var o=maqDef(m); return {up:o.up, h:o.h} }

/* nome do bloco sem o que muda de semana para semana: "Cerealis Wk51" → Cerealis, "Lactogal (2 planos)" → Lactogal, "Novadelta 16 past." → Novadelta */
function limpo(n){ return String(n||'').replace(/\s*\(.*?\)\s*/g,' ').replace(/\s+(wk|sem|w)\s*\d+.*$/i,'').replace(/\s*[-–]\s*(reclama\w*|quebra.*|reimpress\w*|repeti\w*|urgen\w*)$/i,'')
  .replace(/\s+\d+\s*(past\.?|k|mil)?\s*$/i,'').replace(/\s+/g,' ').trim() }
function chaveBloco(n){ return chave(limpo(n)) || chave(n) }
var STOP={ciclo:1, pack:1, packs:1, cintas:1, caixas:1, tiras:1, ensaio:1, novo:1, nova:1, cerv:1};
function aliasDe(n){ var c=cat()[chaveBloco(n)]; if(c && c.alias && c.alias.length) return c.alias.map(chave).filter(Boolean);
  var l=limpo(n), o=[chave(l)], w=semAc(l).split(/[^a-z0-9]+/).filter(Boolean); if(w[0] && w[0].length>=4 && !STOP[w[0]]) o.push(w[0]); return o.filter(function(x){ return x.length>=3 }) }
/* clientes do SAP que o bloco agrupa (catálogo de blocos): mostrados ao passar o rato */
function clientesDe(n){ var c=cat()[chaveBloco(n)]; return c && c.alias && c.alias.length? c.alias.slice() : [] }
/* sem clientes no catálogo: os clientes do SAP (Impressão, factos já carregados) que o FLOW liga ao bloco pelo nome */
var SAPC={F:null, l:[]};
function sapClis(){ var K=window.KPI, c=K && K.carr(); if(!(c && c.ok && c.F)) return []; if(SAPC.F===c.F) return SAPC.l; var o={};
  c.F.forEach(function(f){ var k=KC(); if(k && k.maqInfo(f.maq).setor!=='Impressão') return; var n=nomeCli(f.cli); if(n) o[n]=1 }); SAPC={F:c.F, l:Object.keys(o).sort()}; return SAPC.l }
function cliAuto(n){ var al=aliasDe(n); return sapClis().filter(function(c){ return bate(c, al)>0 }).slice(0,10) }
function cliTxt(n){ var l=clientesDe(n); if(l.length) return '\nClientes: '+l.join(', '); l=cliAuto(n); return l.length? '\nClientes no SAP: '+l.join(', ') : '\nSem clientes do SAP ligados (ligue-os em Blocos)' }
function bate(txt, aliases){ var k=chave(txt); if(!k) return 0; var best=0;
  aliases.forEach(function(a){ if(a.length<4) return; if(k.indexOf(a)>=0 || (k.length>=4 && a.indexOf(k)>=0)) best=Math.max(best, a.length) }); return best }
function corDe(n){ var c=cat()[chaveBloco(n)]; if(c && c.cor) return c.cor; var k=chaveBloco(n), h=0; for(var i=0;i<k.length;i++) h=(h*31+k.charCodeAt(i))>>>0; return h%8+1 }

/* ---------- contratos e ciclo ---------- */
function cicloDe(txt){ var t=semAc(txt).trim(), m; if(!t || /^n\/?a$|^-$/.test(t)) return null;
  if((m=t.match(/(\d+)\s*em\s*(\d+)\s*sem/))) return {n:+m[2], txt:'de '+m[2]+' em '+m[2]+' semanas'};
  if(/quinzen/.test(t)) return {n:2, txt:'quinzenal'};
  if(/semanal|conserva/.test(t)) return {n:1, txt:'semanal'};
  if(/mensal|1\s*x\s*mes|\bmes\b|mensa/.test(t)) return {n:4, mes:true, txt:'mensal'};
  return null }
function contratoDe(n){ var c=cat()[chaveBloco(n)], L=contratos(); if(!L.length) return null;
  if(c && c.contrato){ var x=L.filter(function(r){ return r.cliente===c.contrato })[0]; if(x) return x }
  var al=aliasDe(n), best=null, bv=0; L.forEach(function(r){ var v=Math.max(bate(r.cliente, al), bate(r.grupo, al)); if(v>bv){ bv=v; best=r } }); return best }
function cicloBloco(n){ var r=contratoDe(n); if(!r) return null; var c=cicloDe(r.ciclo) || cicloDe(r.tipo); if(c) c.contrato=r; return c }
/* última semana (antes de a/s) em que o bloco foi planeado */
function ultimaVez(n, a, s){ var k=chaveBloco(n), me=idx(a,s), best=null;
  semanas().forEach(function(d){ var i=idx(d.ano, d.sem); if(i>=me || (best && idx(best.ano,best.sem)>=i)) return; if((d.blocos||[]).some(function(b){ return chaveBloco(b.nome)===k && (+b.fl||0)>0 })) best={ano:d.ano, sem:d.sem} });
  return best }
function avisoCiclo(n, a, s){ var c=cicloBloco(n); if(!c || c.n<=1) return null; var u=ultimaVez(n, a, s); if(!u) return null;
  var dist=idx(a,s)-idx(u.ano,u.sem); if(u.ano!==a) dist=(nSem(u.ano)-u.sem)+s;
  var mesmoMes=c.mes && datasSem(a,s).ini.slice(0,7)===datasSem(u.ano,u.sem).ini.slice(0,7);
  if(dist<c.n || mesmoMes) return {txt:'Antes do ciclo: '+c.txt+' (última vez na semana '+u.sem+(u.ano!==a? ' de '+u.ano : '')+')', c:c, u:u}; return null }

/* ---------- contas da semana ---------- */
function contas(d, a, s){ var M=maqsDe(d), r={maq:{}, fl:0, fl3b:0, ent:0, entSem:0};
  M.forEach(function(m){ var p=parMaq(d, a, s, m.id), cap=p.up*p.h/1000, bl=((d&&d.blocos)||[]).filter(function(b){ return b.maq===m.id }), fl=bl.reduce(function(t,b){ return t+(+b.fl||0) },0);
    var ent=bl.reduce(function(t,b){ return t+(+b.ent||0) },0), nec=p.up? fl*1000/p.up : 0;
    r.maq[m.id]={up:p.up, h:p.h, cap:cap, fl:fl, ent:ent, nec:nec, ocup:cap? fl/cap : null, bl:bl, f3b:m.f3b||1};
    r.fl+=fl; r.fl3b+=fl*(m.f3b||1); r.ent+=ent; r.entSem+=bl.filter(function(b){ return b.ent==null || b.ent==='' }).length });
  return r }

/* ---------- ecrã: semana ---------- */
function blocoDef(nome, a, s){ var k=chaveBloco(nome), best=null;
  semanas().forEach(function(d){ if(idx(d.ano,d.sem)>=idx(a,s)) return; (d.blocos||[]).forEach(function(b){ if(chaveBloco(b.nome)===k && (!best || idx(d.ano,d.sem)>best.i)) best={i:idx(d.ano,d.sem), b:b} }) });
  return best? {fl:best.b.fl, ent:best.b.ent, maq:best.b.maq} : {fl:'', ent:''} }
function paleta(a, s){ var o={}, me=idx(a,s);
  Object.keys(cat()).forEach(function(k){ o[k]={nome:cat()[k].nome||k, n:0, ult:0} });
  semanas().forEach(function(d){ var i=idx(d.ano,d.sem); if(i>me+26 || i<me-60) return; (d.blocos||[]).forEach(function(b){ var k=chaveBloco(b.nome); if(!k) return; var x=o[k]=o[k]||{nome:limpo(b.nome)||b.nome, n:0, ult:0}; x.n++; if(i>x.ult) x.ult=i }) });
  return Object.keys(o).map(function(k){ return Object.assign({k:k}, o[k]) }).sort(function(p,q){ return q.n-p.n || (p.nome<q.nome? -1 : 1) }) }
function estadoPill(d){ if(!d || !(d.blocos||[]).length) return '<span class="pill">Por planear</span>';
  return d.estado==='fechado'? '<span class="pill ok" title="Fechado por '+esc((d.fechado&&d.fechado.por)||'')+(d.fechado&&d.fechado.em? ' em '+esc(A.fdate? A.fdate(d.fechado.em.slice(0,10)) : d.fechado.em.slice(0,10)) : '')+'">Fechado</span>' : '<span class="pill warn">Em planeamento</span>' }
function navSemana(pref){ var a=E.ano, s=E.sem, d=docSem(a, s), anos={}; semanas().forEach(function(x){ anos[x.ano]=1 }); anos[hoje().ano]=1; anos[hoje().ano+1]=1; anos[a]=1;
  return '<div class="filters pl-nav"><button type="button" class="btn sm" data-plw="-1" aria-label="Semana anterior">‹</button>'+
    '<select id="'+pref+'Ano" aria-label="Ano">'+Object.keys(anos).sort().map(function(x){ return '<option'+(+x===a?' selected':'')+'>'+x+'</option>' }).join('')+'</select>'+
    '<select id="'+pref+'Sem" aria-label="Semana">'+Array.apply(null, {length:nSem(a)}).map(function(_, i){ var w=i+1, x=A.get(COL, wkId(a,w));
      return '<option value="'+w+'"'+(w===s?' selected':'')+'>Semana '+w+' · '+txtDatas(a,w)+(x && (x.blocos||[]).length? (x.estado==='fechado'? ' · fechada' : ' · planeada') : '')+'</option>' }).join('')+'</select>'+
    '<button type="button" class="btn sm" data-plw="1" aria-label="Semana seguinte">›</button>'+(a===hoje().ano && s===hoje().sem? '' : '<button type="button" class="btn sm ghost" data-plw="0">Esta semana</button>')+estadoPill(d)+'</div>' }
function pilha(m, x, esc2, maxV, ed, a, s){
  var H=360, acc=0, cap=x.cap, blocos=x.bl.map(function(b){ var v=+b.fl||0, h=maxV? v/maxV*H : 0, ini=acc; acc+=v; var exc=cap>0 && acc>cap+1e-9, parc=exc && ini<cap-1e-9, av=avisoCiclo(b.nome, a, s);
    /* só a parte acima da capacidade fica tracejada */
    return '<div class="pl-b c'+corDe(b.nome)+(exc? (parc? ' parc' : ' exc') : '')+(E.sel==='b:'+b.id?' sel':'')+'" data-plb="'+esc2(b.id)+'"'+(ed?' draggable="true"':'')+' tabindex="0" style="height:'+Math.max(h, v>0? 3 : 0).toFixed(1)+'px'+(parc? ';--cut:'+((cap-ini)/v*100).toFixed(1)+'%' : '')+'" title="'+esc2(b.nome+' · '+milhar(v)+'k folhas'+(b.ent!==''&&b.ent!=null? ' · '+b.ent+' entradas' : '')+(exc? ' · acima da capacidade' : '')+(av? ' · '+av.txt : '')+cliTxt(b.nome))+'">'+
      (h>=16? '<b>'+esc2(limpo(b.nome)||b.nome)+'</b><small>'+milhar(v)+'k'+(av?' ⚠':'')+'</small>' : '')+'</div>' }).join('');
  var capY=maxV? Math.min(cap/maxV*H, H) : 0;
  return '<div class="pl-pilha" data-plm="'+esc2(m.id)+'" style="height:'+H+'px">'+(cap>0? '<i class="pl-cap" style="bottom:'+capY.toFixed(1)+'px"><span>capacidade '+milhar(cap)+'k</span></i>' : '')+'<div class="pl-st">'+blocos+'</div></div>' }
function colunaMaq(m, x, maxV, ed, a, s){
  var oc=x.ocup, cl=oc==null? '' : oc>1.0001? 'bad' : oc>=0.9? 'ok' : 'warn', saldo=x.h-x.nec;
  return '<section class="pl-maq" data-plm="'+esc(m.id)+'"><header><div class="pl-mh"><h3>'+esc(m.nome)+'</h3><span class="pill '+cl+'">'+(oc==null? '–' : fmt(oc*100,0)+'%')+'</span></div>'+
    '<div class="pl-par"><label>Uptime<input class="mono" data-plup="'+esc(m.id)+'" inputmode="numeric" value="'+esc(x.up||'')+'"'+(ed?'':' disabled')+'></label><label>H disp.<input class="mono" data-plh="'+esc(m.id)+'" inputmode="numeric" value="'+esc(x.h||'')+'"'+(ed?'':' disabled')+'></label></div>'+
    '<div class="pl-res small"><span>Plano <b class="mono">'+milhar(x.fl)+'k</b></span><span>Capac. <b class="mono">'+milhar(x.cap)+'k</b></span><span title="Horas necessárias ÷ disponíveis">Horas <b class="mono">'+milhar(x.nec)+' / '+milhar(x.h)+'</b>'+(saldo<0? ' <em class="pl-neg">'+milhar(saldo)+' h</em>' : '')+'</span>'+(m.f3b>1? '<span>3B <b class="mono">'+milhar(x.fl*m.f3b)+'k</b></span>' : '')+'</div></header>'+
    pilha(m, x, esc, maxV, ed, a, s)+
    '<table class="pl-l"><thead><tr><th>Trabalho</th><th class="n" title="Milhares de folhas">Folhas (k)</th><th class="n" title="N.º de entradas (setups)">#Entra</th><th title="O/P">O/P</th><th title="E/S">E/S</th>'+(ed?'<th></th>':'')+'</tr></thead><tbody>'+
    x.bl.map(function(b){ var av=avisoCiclo(b.nome, a, s);
      return '<tr data-plr="'+esc(b.id)+'"'+(ed?' draggable="true"':'')+'><td class="pl-tn"><div class="pl-nm"><i class="pl-dot c'+corDe(b.nome)+'"></i>'+(ed? '<input data-plf="nome" value="'+esc(b.nome)+'" title="'+esc(b.nome+cliTxt(b.nome))+'">' : '<span title="'+esc(b.nome+cliTxt(b.nome))+'">'+esc(b.nome)+'</span>')+'</div>'+(av? '<div class="pl-av" title="'+esc(av.txt)+'">⚠ antes do ciclo ('+esc(av.c.n===1? 'semanal' : av.c.mes? 'mensal' : av.c.n+' em '+av.c.n+' sem.')+', última na S'+av.u.sem+')</div>' : '')+'</td>'+
        '<td class="n">'+(ed? '<input class="mono" data-plf="fl" inputmode="decimal" value="'+esc(b.fl==null?'':b.fl)+'">' : milhar(b.fl))+'</td><td class="n">'+(ed? '<input class="mono" data-plf="ent" inputmode="numeric" value="'+esc(b.ent==null?'':b.ent)+'">' : esc(b.ent==null?'':b.ent))+'</td>'+
        '<td>'+(ed? '<select data-plf="op"><option></option><option'+(b.op==='O'?' selected':'')+'>O</option><option'+(b.op==='P'?' selected':'')+'>P</option></select>' : esc(b.op||''))+'</td>'+
        '<td>'+(ed? '<select data-plf="es"><option></option><option'+(b.es==='E'?' selected':'')+'>E</option><option'+(b.es==='S'?' selected':'')+'>S</option></select>' : esc(b.es||''))+'</td>'+
        (ed? '<td><button type="button" class="btn sm ghost" data-plx="'+esc(b.id)+'" aria-label="Tirar '+esc(b.nome)+'">×</button></td>' : '')+'</tr>' }).join('')+
    '</tbody><tfoot><tr><td><b>Total</b></td><td class="n mono"><b>'+milhar(x.fl)+'</b></td><td class="n mono"><b>'+(x.ent||'')+'</b></td><td colspan="'+(ed?3:2)+'"></td></tr></tfoot></table>'+
    (ed? '<p class="small muted pl-drop">Arraste para aqui um bloco'+(E.sel && E.sel.slice(0,2)==='n:'? ' — ou clique para pôr <b>'+esc(E.sel.slice(2))+'</b>' : '')+'</p>' : '')+'</section>' }
function abaSemana(){
  factosAno(Math.min(E.ano, hoje().ano));   /* clientes do SAP para os avisos ao passar o rato */
  var a=E.ano, s=E.sem, d=docSem(a, s), fech=d && d.estado==='fechado', ed=podeEditar() && !fech, R=contas(d, a, s), M=maqsDe(d);
  var maxV=Math.max.apply(null, M.map(function(m){ var x=R.maq[m.id]; return Math.max(x.cap, x.fl) }).concat([1]))*1.06;
  var pal=paleta(a, s), q=chave(E.q), vazio=!d || !(d.blocos||[]).length, ant=anterior(a, s), dAnt=A.get(COL, wkId(ant.ano, ant.sem));
  var avisos=[]; ((d&&d.blocos)||[]).forEach(function(b){ var av=avisoCiclo(b.nome, a, s); if(av) avisos.push('<li><b>'+esc(limpo(b.nome))+'</b> ('+esc(b.maq)+'): '+esc(av.txt)+'</li>') });
  return navSemana('pl')+
    A.kpis([{v:milhar(R.fl3b*1000), l:'Total folhas 3B', s:milhar(R.fl*1000)+' folhas (R908 conta a dobrar no 3B)'}, {v:R.ent||'–', l:'Entradas planeadas', s:R.entSem? R.entSem+(R.entSem===1? ' bloco' : ' blocos')+' sem n.º de entradas' : 'setups da semana'},
      {v:R.ent? milhar(R.fl*1000/R.ent) : '–', l:'Lote médio planeado', s:'folhas ÷ entradas'}].concat(M.filter(function(m){ return R.maq[m.id].cap>0 || R.maq[m.id].fl>0 }).map(function(m){ var x=R.maq[m.id];
        return {v:x.ocup==null? '–' : fmt(x.ocup*100,0)+'%', l:'Ocupação '+m.nome, s:milhar(x.fl)+'k de '+milhar(x.cap)+'k', cls:x.ocup>1.0001? 'bad' : x.ocup>=0.9? 'ok' : 'warn'} })))+
    (fech? '<div class="banner">Planeamento fechado'+(d.fechado? ' por '+esc(d.fechado.por||'')+' com <b>'+milhar((d.fechado.fl3b||0)*1000)+'</b> folhas 3B ('+milhar((d.fechado.fl||0)*1000)+' folhas, '+(d.fechado.ent||0)+' entradas)' : '')+'. '+(podeReabrir()? 'Para mudar, reabra.' : 'Só um gestor o pode reabrir.')+'</div>' : '')+
    (avisos.length? '<div class="banner warn"><b>Fora do ciclo do contrato</b> (setups a mais):<ul class="pl-avl">'+avisos.join('')+'</ul></div>' : '')+
    '<div class="pl-grid">'+
      (ed? '<aside class="panel pl-pal"><div class="ph"><h2>Blocos</h2><button type="button" class="btn sm" id="plNovo">Novo</button></div><input type="search" id="plQ" placeholder="Procurar cliente…" value="'+esc(E.q)+'">'+
        '<div class="pl-chips">'+pal.filter(function(p){ return !q || p.k.indexOf(q)>=0 }).slice(0,80).map(function(p){ var c=cicloBloco(p.nome);
          return '<button type="button" class="pl-chip'+(E.sel==='n:'+p.nome?' sel':'')+'" draggable="true" data-pln="'+esc(p.nome)+'" title="'+esc(p.nome+(c? ' · contrato: '+c.txt : '')+(p.n? ' · '+p.n+' semanas planeadas' : '')+cliTxt(p.nome))+'"><i class="pl-dot c'+corDe(p.nome)+'"></i>'+esc(p.nome)+(clientesDe(p.nome).length>1? '<small>'+clientesDe(p.nome).length+' cl.</small>' : '')+(c? '<small>'+esc(c.n===1? 'sem.' : c.mes? 'mês' : c.n+' sem.')+'</small>' : '')+'</button>' }).join('')+
        (pal.length? '' : '<p class="small muted">Ainda sem blocos. Importe o Excel de planeamento ou crie um bloco novo.</p>')+'</div>'+
        '<p class="small muted">Arraste um bloco para a máquina (ou clique no bloco e depois na máquina). Depois escreva as folhas (milhares) e as entradas.</p></aside>' : '')+
      '<div class="pl-maqs">'+M.map(function(m){ return colunaMaq(m, R.maq[m.id], maxV, ed, a, s) }).join('')+'</div>'+
    '</div>'+
    '<div class="filters" style="margin-top:12px">'+
      (ed && vazio && dAnt && (dAnt.blocos||[]).length? '<button class="btn" id="plCopia">Copiar a semana '+ant.sem+'</button>' : '')+
      (ed && !vazio? '<button class="btn primary" id="plFecha">Fechar planeamento</button>' : '')+
      (fech && podeReabrir()? '<button class="btn" id="plReabre">Reabrir</button>' : '')+
    '</div>'+
    '<p class="small muted">O/P e E/S vêm do Excel de planeamento e ficam como estão. Folhas em milhares, como no Excel. Capacidade = uptime × horas disponíveis. A parte acima da capacidade fica tracejada.</p>' }

/* ---------- escrita da semana ---------- */
function novoId(){ return 'b'+Date.now().toString(36)+Math.random().toString(36).slice(2,6) }
async function mudarSemana(fn){ var a=E.ano, s=E.sem, d=docSem(a, s), id=d? d.id : wkId(a, s),  base=d? A.clean(d) : {tipo:'sem', ano:a, sem:s, blocos:[], maqs:{}, estado:'aberto', origem:'flow'};
  if(base.estado==='fechado') return A.toast('Semana fechada.');
  base.blocos=(base.blocos||[]).map(function(b){ return Object.assign({}, b) }); base.maqs=Object.assign({}, base.maqs||{});
  /* a semana guarda o uptime e as horas que estavam em uso (copiados da última semana planeada) */
  maqsDe(base).forEach(function(m){ if(!base.maqs[m.id]) base.maqs[m.id]=parMaq(base, a, s, m.id) });
  if(fn(base)===false) return;
  try{ await A.put(COL, id, base) }catch(e){ A.toast('Não foi possível guardar.') } }
function porBloco(nome, maq, antesDe){ var def=blocoDef(nome, E.ano, E.sem);
  return mudarSemana(function(d){ var b={id:novoId(), maq:maq, nome:nome, fl:def.fl!=null? def.fl : '', ent:def.ent!=null? def.ent : '', op:'P', es:'E'}, i=antesDe? d.blocos.findIndex(function(x){ return x.id===antesDe }) : -1;
    if(i>=0) d.blocos.splice(i, 0, b); else d.blocos.push(b); E.foco=b.id }) }
function moverBloco(id, maq, antesDe){ return mudarSemana(function(d){ var i=d.blocos.findIndex(function(x){ return x.id===id }); if(i<0) return false; var b=d.blocos.splice(i,1)[0]; b.maq=maq;
  var j=antesDe && antesDe!==id? d.blocos.findIndex(function(x){ return x.id===antesDe }) : -1; if(j>=0) d.blocos.splice(j, 0, b); else d.blocos.push(b) }) }
function editarBloco(id){ var d=docSem(E.ano, E.sem), b=d && (d.blocos||[]).filter(function(x){ return x.id===id })[0]; if(!b) return; var ed=podeEditar() && d.estado!=='fechado', M=maqsDe(d), av=avisoCiclo(b.nome, E.ano, E.sem), c=cicloBloco(b.nome);
  if(!ed){ A.showModal('<h2>'+esc(b.nome)+'</h2><p>'+milhar(b.fl)+'k folhas · '+esc(b.ent==null?'':b.ent)+' entradas · '+esc(b.maq)+'</p>'+(c? '<p class="small">Contrato: '+esc(c.txt)+' ('+esc(c.contrato.cliente)+')</p>' : '')+(clientesDe(b.nome).length? '<p class="small">Clientes: '+esc(clientesDe(b.nome).join(', '))+'</p>' : '')+'<div class="foot"><button class="btn" id="plX">Fechar</button></div>', function(){ $('plX').onclick=A.closeModal }); return }
  A.openForm({title:b.nome, intro:(c? 'Contrato '+esc(c.contrato.cliente)+': ciclo '+esc(c.txt)+'.' : 'Sem contrato logístico ligado a este bloco.')+(av? ' <b>'+esc(av.txt)+'.</b>' : '')+(clientesDe(b.nome).length? ' Clientes: '+esc(clientesDe(b.nome).join(', '))+'.' : ''),
    fields:[{k:'nome', l:'Trabalho', req:1}, {k:'maq', l:'Máquina', t:'select', o:M.map(function(m){ return [m.id, m.nome] }), req:1}, {k:'fl', l:'Folhas (milhares)', t:'number'}, {k:'ent', l:'N.º de entradas', t:'number'},
      {k:'op', l:'O/P', t:'select', o:[['O','O'],['P','P']]}, {k:'es', l:'E/S', t:'select', o:[['E','E'],['S','S']]}],
    values:b, del:function(){ return mudarSemana(function(x){ x.blocos=x.blocos.filter(function(y){ return y.id!==id }) }) },
    submit:function(v){ return mudarSemana(function(x){ var y=x.blocos.filter(function(z){ return z.id===id })[0]; if(!y) return false; y.nome=v.nome.trim(); y.maq=v.maq; y.fl=num(v.fl)==null? '' : num(v.fl); y.ent=num(v.ent)==null? '' : num(v.ent); y.op=v.op||''; y.es=v.es||'' }) }}) }
function fechar(){ var a=E.ano, s=E.sem, d=docSem(a, s), R=contas(d, a, s), M=maqsDe(d), av=(d.blocos||[]).filter(function(b){ return avisoCiclo(b.nome, a, s) });
  A.showModal('<h2>Fechar o planeamento da semana '+s+'</h2><p>Fecha com <b>'+milhar(R.fl3b*1000)+'</b> folhas 3B ('+milhar(R.fl*1000)+' folhas) e <b>'+R.ent+'</b> entradas.</p>'+
    '<ul>'+M.filter(function(m){ return R.maq[m.id].fl>0 }).map(function(m){ var x=R.maq[m.id]; return '<li>'+esc(m.nome)+': '+milhar(x.fl)+'k de '+milhar(x.cap)+'k ('+(x.ocup==null? '–' : fmt(x.ocup*100,0)+'%')+')</li>' }).join('')+'</ul>'+
    (av.length? '<div class="banner warn">'+av.length+' bloco'+(av.length===1?'':'s')+' antes do ciclo do contrato: '+esc(av.map(function(b){ return limpo(b.nome) }).join(', '))+'.</div>' : '')+
    '<p class="small muted">Na segunda-feira a seguir, depois da leitura do Fiori, o FLOW compara com o programado e o executado e envia o relatório.</p>'+
    '<div class="foot"><button class="btn" id="plFx">Cancelar</button><button class="btn primary" id="plFok">Fechar planeamento</button></div>', function(){ $('plFx').onclick=A.closeModal;
      $('plFok').onclick=async function(){ this.disabled=true; var por={}; M.forEach(function(m){ var x=R.maq[m.id]; if(x.fl || x.cap) por[m.id]={fl:x.fl, cap:x.cap, ent:x.ent} });
        try{ await gravar(d.id || wkId(a, s), {tipo:'sem', estado:'fechado', fechado:{em:A.nowIso(), por:quem(), fl:R.fl, fl3b:R.fl3b, ent:R.ent, porMaq:por}}); A.closeModal();
          A.toast('Planeamento da semana '+s+' fechado com '+milhar(R.fl3b*1000)+' folhas 3B.') }catch(e){ A.toast('Não foi possível fechar.'); this.disabled=false } } }) }

/* ---------- ecrã: ano ---------- */
function factosAno(a){ var K=window.KPI, c=K && K.carr(); if(c && c.ok && c.a===a) return c.F; if(K && E.carr!==a){ E.carr=a; K.carregarAno(a).then(function(){ E.carr=null; if(location.hash==='#planeamento') A.render() }).catch(function(){ E.carr=null }) } return null }
function exec(F, a, s, ate){ var o={fl:0, ofs:{}, maq:{}}; (F||[]).forEach(function(f){ if(f.anoSem!==a || f.sem<s || f.sem>(ate||s)) return; var K=KC(); if(K && K.maqInfo(f.maq).setor!=='Impressão') return;
  var q=+f.qOut||0; o.fl+=q; var m=o.maq[f.maq]=o.maq[f.maq]||{fl:0, ofs:{}}; m.fl+=q; if(f.of){ o.ofs[f.maq+'|'+f.of]=1; m.ofs[f.of]=1 } }); o.ent=Object.keys(o.ofs).length; return o }
function abaAno(){ var a=E.ano, F=factosAno(a), L=[], hj=hoje();
  for(var s=1; s<=nSem(a); s++){ var d=A.get(COL, wkId(a,s)); if(!d && !(F && a*54+s<=idx(hj.ano,hj.sem))) continue; var R=contas(d, a, s), x=F? exec(F, a, s, d && d.ate) : null; L.push({id:String(s), s:s, d:d, R:R, x:x}); if(d && d.ate) s=d.ate }
  var M=MAQS;
  return '<div class="filters"><select id="plAnoA" aria-label="Ano">'+[a-1, a, a+1].map(function(x){ return '<option'+(x===a?' selected':'')+'>'+x+'</option>' }).join('')+'</select>'+(F? '' : '<span class="small muted">A carregar o executado do SAP…</span>')+'</div>'+
    A.table(L, [{l:'Semana', v:function(r){ return '<b>'+r.s+(r.d&&r.d.ate? '–'+r.d.ate : '')+'</b> <small class="muted">'+esc(txtDatas(a, r.s, r.d&&r.d.ate))+'</small>' }},
      {l:'Estado', v:function(r){ return estadoPill(r.d) }}].concat(M.map(function(m){ return {l:m.nome, n:1, v:function(r){ var x=r.R.maq[m.id]; if(!x || !x.fl) return '';
        return '<span class="mono">'+milhar(x.fl)+'k</span> <small class="'+(x.ocup>1.0001?'pl-neg':'muted')+'">'+(x.ocup==null? '' : fmt(x.ocup*100,0)+'%')+'</small>' }} }),
      [{l:'Total 3B', n:1, v:function(r){ return r.R.fl3b? '<b class="mono">'+milhar(r.R.fl3b)+'k</b>' : '' }}, {l:'Planeado', n:1, v:function(r){ return r.R.fl? '<span class="mono">'+milhar(r.R.fl)+'k</span>' : '' }},
       {l:'Entradas plan.', n:1, v:function(r){ return r.R.ent? '<span class="mono">'+r.R.ent+'</span>' : '' }},
       {l:'Executado', n:1, v:function(r){ return r.x && r.x.fl? '<span class="mono">'+milhar(r.x.fl/1000)+'k</span>' : '' }},
       {l:'Entradas exec.', n:1, v:function(r){ return r.x && r.x.ent? '<span class="mono">'+r.x.ent+'</span>' : '' }},
       {l:'Exec. ÷ plan.', n:1, v:function(r){ if(!r.x || !r.x.fl || !r.R.fl) return ''; var p=r.x.fl/1000/r.R.fl; return '<span class="mono '+(p<0.9||p>1.1? 'pl-neg' : '')+'">'+fmt(p*100,0)+'%</span>' }}]), {click:1, max:60, empty:'Sem semanas planeadas em '+a+'. Use “Importar Excel”.'}) }

/* ---------- planeado vs programado vs executado ---------- */
function comparar(a, s){
  var d=docSem(a, s), ate=(d && d.ate)||s, dt=datasSem(a, s, ate), F=factosAno(a), R={}, n=function(o){ return Object.keys(o).length };
  var linha=function(k, nome){ return R[k]=R[k]||{k:k, nome:nome, pl:{fl:0, ent:0, sem:0, maq:{}}, pg:{fl:0, ofs:{}}, ex:{fl:0, ofs:{}}, cli:{}, planeado:false} };
  ((d&&d.blocos)||[]).forEach(function(b){ var k=chaveBloco(b.nome), r=linha(k, limpo(b.nome)||b.nome); r.planeado=true; r.pl.fl+=(+b.fl||0)*1000; r.pl.maq[b.maq]=(r.pl.maq[b.maq]||0)+(+b.fl||0)*1000;
    if(b.ent===''||b.ent==null) r.pl.sem++; else r.pl.ent+=+b.ent });
  var plan=Object.keys(R), C2=cat(), memo={};
  var achar=function(cli){ if(cli in memo) return memo[cli]; var best=null, bv=0;
    plan.forEach(function(k){ var v=bate(cli, aliasDe(R[k].nome)); if(v>bv){ bv=v; best=k } });
    if(!best) Object.keys(C2).forEach(function(k){ var v=bate(cli, aliasDe(C2[k].nome||k)); if(v>bv){ bv=v; best=k } });
    return memo[cli]=best };
  var rowCli=function(cli){ var k=achar(cli), nm=k? ((R[k]&&R[k].nome) || (C2[k]&&C2[k].nome) || k) : (cli||'(sem cliente)'); if(!k) k='cli:'+chave(cli); var r=linha(k, nm); r.cli[cli]=1; return r };
  var ex={fl:0, ofs:{}, maq:{}}, pg={fl:0, ofs:{}, maq:{}, n:0};
  if(F) F.forEach(function(f){ if(f.anoSem!==a || f.sem<s || f.sem>ate) return; var K=KC(); if(K && K.maqInfo(f.maq).setor!=='Impressão') return;
    var q=+f.qOut||0, r=rowCli(nomeCli(f.cli)); r.ex.fl+=q; ex.fl+=q; var m=ex.maq[f.maq]=ex.maq[f.maq]||{fl:0, ofs:{}}; m.fl+=q;
    if(f.of){ r.ex.ofs[f.maq+'|'+f.of]=1; ex.ofs[f.maq+'|'+f.of]=1; m.ofs[f.of]=1 } });
  var P=(window.Prepress && Prepress.programado)? Prepress.programado(dt.ini, dt.fim) : [];
  P.forEach(function(x){ var r=rowCli(nomeCli(x.cli)); r.pg.fl+=x.fl; r.pg.ofs[x.maq+'|'+x.of]=1; pg.fl+=x.fl; pg.ofs[x.maq+'|'+x.of]=1; pg.n++; var m=pg.maq[x.maq]=pg.maq[x.maq]||{fl:0, ofs:{}}; m.fl+=x.fl; m.ofs[x.of]=1 });
  var rows=Object.keys(R).map(function(k){ var r=R[k], ee=n(r.ex.ofs), pe=n(r.pg.ofs);
    return {k:k, nome:r.nome, planeado:r.planeado, cli:Object.keys(r.cli).filter(Boolean), pl:r.pl, plLote:r.pl.ent? r.pl.fl/r.pl.ent : null, pgFl:r.pg.fl, pgEnt:pe, exFl:r.ex.fl, exEnt:ee, exLote:ee? r.ex.fl/ee : null,
      dEnt:r.planeado && !r.pl.sem? ee-r.pl.ent : null, pFl:r.pl.fl? r.ex.fl/r.pl.fl : null} })
    .sort(function(p,q){ return (q.planeado-p.planeado) || (q.pl.fl-p.pl.fl) || (q.exFl-p.exFl) });
  var Rc=contas(d, a, s), tot={plFl:Rc.fl*1000, plEnt:Rc.ent, pgFl:pg.fl, pgEnt:n(pg.ofs), exFl:ex.fl, exEnt:n(ex.ofs)};
  var maqs=maqsDe(d).map(function(m){ var x=Rc.maq[m.id], e=ex.maq[m.id], p=pg.maq[m.id]; return {id:m.id, nome:m.nome, plFl:(x? x.fl : 0)*1000, cap:(x? x.cap : 0)*1000, pgFl:p? p.fl : 0, pgEnt:p? n(p.ofs) : 0, exFl:e? e.fl : 0, exEnt:e? n(e.ofs) : 0} });
  var fora=rows.filter(function(r){ return !r.planeado && (r.exEnt || r.pgEnt) });
  var mais=rows.filter(function(r){ return r.dEnt>0 });
  return {a:a, s:s, ate:ate, dt:dt, d:d, F:!!F, rows:rows, tot:tot, maqs:maqs, fora:fora, mais:mais, nProg:P.length, progSemFl:P.filter(function(x){ return !x.fl }).length} }
function pctTxt(v){ return v==null || !isFinite(v)? '–' : fmt(v*100,0)+'%' }
function dEntTxt(v){ return v==null? '' : v>0? '<b class="pl-neg">+'+v+'</b>' : v<0? '<span class="muted">'+v+'</span>' : '<span class="muted">0</span>' }
function abaCmp(){ var a=E.ano, s=E.sem, X=comparar(a, s), d=X.d;
  var head=navSemana('plc');
  if(!X.F) return head+'<div class="panel empty">A carregar o executado do SAP de '+a+'…</div>';
  var cfgx=cfg(), env=(cfgx.env||{})[wkId(a,s)];
  return head+
    A.kpis([{v:milhar(X.tot.plFl), l:'Planeado (folhas)', s:d && d.estado==='fechado'? 'fechado' : d && (d.blocos||[]).length? 'ainda em planeamento' : 'sem planeamento'},
      {v:milhar(X.tot.pgFl), l:'Programado (planos de impressão)', s:X.tot.pgEnt+' OF'+(X.progSemFl? ' · '+X.progSemFl+' sem folhas lidas do SAP' : '')},
      {v:milhar(X.tot.exFl), l:'Executado (SAP)', s:X.tot.exEnt+' entradas · '+pctTxt(X.tot.plFl? X.tot.exFl/X.tot.plFl : null)+' do planeado', cls:X.tot.plFl && Math.abs(X.tot.exFl/X.tot.plFl-1)>0.1? 'warn' : ''},
      {v:X.mais.length, l:'Clientes com setups a mais', s:X.mais.reduce(function(t,r){ return t+r.dEnt },0)+' entradas acima do planeado', cls:X.mais.length? 'bad' : 'ok'},
      {v:X.fora.length, l:'Fora do planeamento', s:'clientes que entraram sem bloco planeado', cls:X.fora.length? 'warn' : ''}])+
    '<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>Por máquina</h2></div>'+A.table(X.maqs.filter(function(m){ return m.plFl||m.exFl||m.pgFl }).map(function(m){ return Object.assign({}, m) }), [
      {l:'Máquina', v:function(m){ return '<b>'+esc(m.nome)+'</b>' }}, {l:'Capacidade', n:1, v:function(m){ return '<span class="mono">'+milhar(m.cap)+'</span>' }},
      {l:'Planeado', n:1, v:function(m){ return '<span class="mono">'+milhar(m.plFl)+'</span>' }}, {l:'Programado', n:1, v:function(m){ return '<span class="mono">'+milhar(m.pgFl)+'</span> <small class="muted">'+m.pgEnt+' OF</small>' }},
      {l:'Executado', n:1, v:function(m){ return '<span class="mono">'+milhar(m.exFl)+'</span> <small class="muted">'+m.exEnt+' entradas</small>' }}, {l:'Exec. ÷ plan.', n:1, v:function(m){ return '<span class="mono">'+pctTxt(m.plFl? m.exFl/m.plFl : null)+'</span>' }}])+'</div>'+
    '<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>Por cliente</h2><span class="small muted">Entradas = OF diferentes por máquina · lote = folhas ÷ entradas</span></div>'+
      A.table(X.rows.map(function(r){ return Object.assign({id:r.k}, r) }), [
        {l:'Cliente / bloco', v:function(r){ return '<b>'+esc(r.nome)+'</b>'+(r.planeado? '' : ' <span class="pill warn">fora do plano</span>')+(r.cli.length && (r.cli.length>1 || chave(r.cli[0])!==chave(r.nome))? '<div class="small muted">'+esc(r.cli.join(', ').slice(0,90))+'</div>' : '') }},
        {l:'Plan. folhas', n:1, v:function(r){ return r.pl.fl? '<span class="mono">'+milhar(r.pl.fl)+'</span>' : '' }}, {l:'Plan. entradas', n:1, v:function(r){ return r.planeado? '<span class="mono">'+(r.pl.sem && !r.pl.ent? '–' : r.pl.ent)+'</span>' : '' }},
        {l:'Prog. folhas', n:1, v:function(r){ return r.pgFl? '<span class="mono">'+milhar(r.pgFl)+'</span>' : '' }}, {l:'Prog. OF', n:1, v:function(r){ return r.pgEnt? '<span class="mono">'+r.pgEnt+'</span>' : '' }},
        {l:'Exec. folhas', n:1, v:function(r){ return r.exFl? '<span class="mono">'+milhar(r.exFl)+'</span>' : '' }}, {l:'Exec. entradas', n:1, v:function(r){ return r.exEnt? '<span class="mono">'+r.exEnt+'</span>' : '' }},
        {l:'Setups a mais', n:1, v:function(r){ return dEntTxt(r.dEnt) }}, {l:'Lote plan.', n:1, v:function(r){ return r.plLote? '<span class="mono">'+milhar(r.plLote)+'</span>' : '' }},
        {l:'Lote exec.', n:1, v:function(r){ return r.exLote? '<span class="mono'+(r.plLote && r.exLote<r.plLote*0.85? ' pl-neg' : '')+'">'+milhar(r.exLote)+'</span>' : '' }},
        {l:'Exec. ÷ plan.', n:1, v:function(r){ return r.pFl==null? '' : '<span class="mono">'+pctTxt(r.pFl)+'</span>' }}], {max:300, empty:'Sem planeamento, programação ou execução nesta semana.'})+'</div>'+
    (X.fora.length && podeEditar()? '<div class="panel" style="margin-bottom:14px"><div class="ph"><h2>Ligar ao bloco certo</h2><span class="small muted">Se um cliente do SAP pertence a um bloco planeado (ex.: Jealsa → Ciclo Sardinhas), escolha-o: fica no catálogo para as próximas semanas.</span></div>'+
      X.fora.filter(function(r){ return r.cli.length }).slice(0,30).map(function(r){ return '<div class="filters" style="margin:0 0 6px"><b style="min-width:220px">'+esc(r.cli[0])+'</b><select data-plal="'+esc(r.cli[0])+'"><option value="">— é um cliente à parte —</option>'+
        paleta(a, s).map(function(p){ return '<option value="'+esc(p.nome)+'">'+esc(p.nome)+'</option>' }).join('')+'</select></div>' }).join('')+'</div>' : '')+
    '<div class="filters"><button class="btn" id="plPrev">Pré-visualizar o relatório</button>'+(podeEditar()? '<button class="btn primary" id="plEnv">Enviar o relatório agora</button>' : '')+
      '<span class="small muted">'+(env? 'Enviado a '+env.n+' pessoa'+(env.n===1?'':'s')+' em '+esc(String(env.em).slice(0,16).replace('T',' ')) : (cfgx.dest||[]).length? 'Envio automático à segunda-feira para '+(cfgx.dest||[]).length+((cfgx.dest||[]).length===1? ' pessoa' : ' pessoas') : 'Sem destinatários: use “Destinatários”')+'</span></div>' }

/* ---------- relatório semanal (email) ---------- */
/* ---------- relatório semanal (email): sóbrio, com destaques ---------- */
var COR={tx:'#14212b', mu:'#5a6771', ln:'#e3e8e5', ac:'#1f6b4a', bg:'#f4f7f5', zb:'#fafbfa', bad:'#b3261e', badBg:'#fbeceb', ok:'#1e7d4f', okBg:'#e6f2ea', cel:'#e4ebe7'};
var TD='padding:6px 8px;border-bottom:1px solid '+COR.ln+';font:13px Arial,sans-serif;color:'+COR.tx+';', TH='padding:7px 8px;border-bottom:2px solid '+COR.tx+';font:600 11px Arial,sans-serif;text-transform:uppercase;letter-spacing:.04em;color:'+COR.mu+';text-align:left;';
function tabEmail(cab, linhas, nums){ return '<table cellspacing="0" cellpadding="0" style="border-collapse:collapse;width:100%;margin:6px 0 20px">'+
  '<tr>'+cab.map(function(c, i){ return '<th style="'+TH+(nums && nums[i]? 'text-align:right;' : '')+'">'+c+'</th>' }).join('')+'</tr>'+
  linhas.map(function(l, j){ return '<tr'+(j%2? ' style="background:'+COR.zb+'"' : '')+'>'+l.map(function(c, i){ return '<td style="'+TD+(nums && nums[i]? 'text-align:right;font-family:Consolas,Menlo,monospace;white-space:nowrap;' : '')+'">'+(c==null? '' : c)+'</td>' }).join('')+'</tr>' }).join('')+
  (linhas.length? '' : '<tr><td colspan="'+cab.length+'" style="'+TD+'color:'+COR.mu+'">Sem dados.</td></tr>')+'</table>' }
/* bom: true verde, false vermelho, null neutro */
function chip(txt, bom){ return '<span style="display:inline-block;padding:1px 7px;border-radius:10px;font:600 11px Arial,sans-serif;white-space:nowrap;background:'+(bom==null? COR.cel : bom? COR.okBg : COR.badBg)+';color:'+(bom==null? COR.mu : bom? COR.ok : COR.bad)+'">'+txt+'</span>' }
function tiles(L){ return '<table cellspacing="0" cellpadding="0" style="width:100%;border-collapse:separate;border-spacing:8px 0;margin:0 0 6px"><tr>'+L.map(function(t){
  return '<td style="width:'+Math.floor(100/L.length)+'%;vertical-align:top;background:'+COR.bg+';border-top:3px solid '+(t.cor||COR.ac)+';padding:10px 12px">'+
    '<div style="font:600 11px Arial,sans-serif;text-transform:uppercase;letter-spacing:.05em;color:'+COR.mu+'">'+t.l+'</div><div style="font:700 24px Arial,sans-serif;color:'+COR.tx+';margin:4px 0 3px">'+t.v+'</div><div style="font:12px Arial,sans-serif;color:'+COR.mu+'">'+(t.s||'')+'</div></td>' }).join('')+'</tr></table>' }
function secao(n, tit, sub, quebra){ return '<div style="'+(quebra? 'page-break-before:always;' : '')+'margin:30px 0 8px;border-left:4px solid '+COR.ac+';padding-left:10px">'+
  '<div style="font:600 11px Arial,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:'+COR.ac+'">'+n+'</div><h2 style="font:700 19px Arial,sans-serif;margin:2px 0 0;color:'+COR.tx+'">'+tit+'</h2>'+
  (sub? '<div style="font:12px Arial,sans-serif;color:'+COR.mu+';margin-top:2px">'+sub+'</div>' : '')+'</div>' }
function subt(t, nota){ return '<h3 style="font:600 15px Arial,sans-serif;margin:18px 0 0;color:'+COR.tx+'">'+t+'</h3>'+(nota? '<div style="font:12px Arial,sans-serif;color:'+COR.mu+'">'+nota+'</div>' : '') }
function f3b(maq){ return maqDef(maq).f3b||1 }
/* contrato (Contratos logísticos) de um cliente do SAP: pelo catálogo de blocos, pelo nome do cliente e, por fim, pelo grupo */
function contratoCli(c){ var C2=cat(), L=contratos(), kc=chave(c); if(!L.length) return null;
  var bl=Object.keys(C2).filter(function(k){ return (C2[k].alias||[]).some(function(al){ return chave(al)===kc }) })[0]; if(bl){ var r0=contratoDe(C2[bl].nome||bl); if(r0) return r0 }
  var best=null, bv=0; L.forEach(function(r){ var v=bate(c, [chave(r.cliente)]); if(v>bv){ bv=v; best=r } }); if(best) return best;
  L.forEach(function(r){ var v=r.grupo? bate(c, [chave(r.grupo)]) : 0; if(v>bv){ bv=v; best=r } }); return best }
/* últimas 10 semanas por cliente (Impressão), com as 8 anteriores para medir o intervalo; entradas antes do ciclo do contrato ficam marcadas */
function grelhaCiclos(a, s, KF, F0){ var W=[], w={ano:a, sem:s}, VIS=10, ANT=8; for(var i=0;i<VIS+ANT;i++){ W.unshift(w); w=anterior(w.ano, w.sem) }
  var pos={}; W.forEach(function(x, i){ pos[wkId(x.ano, x.sem)]=i }); var K=KC(), M={};
  [[KF, a], [F0, a-1]].forEach(function(p){ (p[0]||[]).forEach(function(f){ if(f.anoSem!==p[1]) return; var k=wkId(f.anoSem, f.sem); if(!(k in pos)) return; if(K && K.maqInfo(f.maq).setor!=='Impressão') return;
    var c=nomeCli(f.cli); if(!c || !f.of) return; var r=M[c]=M[c]||{nome:c, w:{}}; (r.w[pos[k]]=r.w[pos[k]]||{})[f.maq+'|'+f.of]=1 }) });
  var mesDe=function(i){ return datasSem(W[i].ano, W[i].sem).ini.slice(0,7) };
  var rows=Object.keys(M).map(function(c){ var r=M[c], ct=contratoCli(c), cy=ct? (String(ct.ciclo||'').trim()? cicloDe(ct.ciclo) : cicloDe(ct.tipo)) : null, ent=[], fora={}, prev=null;
    for(var i=0;i<W.length;i++){ var n=r.w[i]? Object.keys(r.w[i]).length : 0; ent.push(n); if(!n) continue;
      if(cy && cy.n>1 && prev!=null && (cy.mes? mesDe(i)===mesDe(prev) : i-prev<cy.n)) fora[i]=1; prev=i }
    var vis=ent.slice(ANT), nFora=Object.keys(fora).filter(function(i){ return i>=ANT }).length;
    return {nome:c, k:c, ct:ct, cy:cy, ent:vis, fora:Object.keys(fora).filter(function(i){ return i>=ANT }).map(function(i){ return i-ANT }), nFora:nFora, nVis:vis.filter(Boolean).length} }).filter(function(r){ return r.nVis });
  return {W:W.slice(ANT), rows:rows} }
function relatorio(a, s){ var X=comparar(a, s), d=X.d, LT=window.KPILote, KF=factosAno(a), F0=LT && LT.histSync && LT.histSync(a-1), wk=wkId(a, s);
  var red=function(t){ return '<b style="color:'+COR.bad+'">'+t+'</b>' }, grn=function(t){ return '<b style="color:'+COR.ok+'">'+t+'</b>' };
  var pct=function(v){ return (v>0?'+':'')+fmt(v*100,0)+'%' }, var1=function(a1, b1){ return b1? (a1-b1)/b1 : null };
  var ex3b=X.maqs.reduce(function(t, m){ return t+m.exFl*f3b(m.id) },0), pl3b=contas(d, a, s).fl3b*1000;
  var con=[], T=null, T0=null, L=null, L0=null, mp0={}, sem4='', Ly=null, Ly0=null, my0={};
  /* semana */
  con.push((X.tot.plFl? 'Na semana '+s+' a impressão fez <b>'+milhar(ex3b)+'</b> folhas 3B, '+pctTxt(pl3b? ex3b/pl3b : null)+' do planeado,' : 'A semana '+s+' não tinha planeamento no FLOW: a impressão fez <b>'+milhar(ex3b)+'</b> folhas 3B,')+
    ' com <b>'+X.tot.exEnt+'</b> entradas'+(X.tot.plEnt? ' para '+X.tot.plEnt+' planeadas' : '')+' ('+milhar(X.tot.exFl)+' folhas físicas).');
  con.push(X.mais.length? red(X.mais.length+(X.mais.length===1? ' cliente entrou' : ' clientes entraram')+' mais vezes do que o planeado')+': '+X.mais.slice(0,5).map(function(r){ return esc(r.nome)+' (+'+r.dEnt+')' }).join(', ')+'.' : 'Nenhum cliente entrou mais vezes do que o planeado.');
  if(X.fora.length) con.push(X.fora.length+(X.fora.length===1? ' cliente entrou' : ' clientes entraram')+' sem estar no planeamento (urgências): '+X.fora.slice(0,5).map(function(r){ return esc(r.nome) }).join(', ')+'.');
  var an='', pAno='';
  if(LT && KF){ var o={ano:a, col:'sem', setor:'Impressão', maq:[], ver:'cli'}, per=[], w={ano:a, sem:s};
    for(var i=0;i<4;i++){ if(w.ano===a) per.unshift(wkId(w.ano, w.sem)); w=anterior(w.ano, w.sem) }
    var limpa=function(l){ l.rows=l.rows.filter(function(r){ return r.fl>0 && !/^\(sem /.test(r.nome) }); return l };
    L=limpa(LT.calcular(KF, Object.assign({}, o, {per:per})));
    if(F0){ L0=LT.calcular(F0, Object.assign({}, o, {ano:a-1, per:per.map(function(k){ return (a-1)+k.slice(4) })})); L0.rows.forEach(function(r){ mp0[r.k]=r }) }
    T=L.tot; T0=L0 && L0.tot; sem4='últimas '+L.per.length+' semanas (S'+(+per[0].slice(6))+'–S'+(+per[per.length-1].slice(6))+')';
    var nCli=L.rows.length, nCli0=L0? L0.rows.filter(function(r){ return r.fl>0 && !/^\(sem /.test(r.nome) }).length : null;
    /* comparação com o ano anterior só no acumulado do ano: em 4 semanas os ciclos dos clientes podem estar desfasados (ex.: Cerealis entrou toda na S51 em 2025) */
    var perY=[], perY0=[]; for(var j=1;j<=s;j++){ perY.push(wkId(a, j)); perY0.push(wkId(a-1, j)) }
    Ly=limpa(LT.calcular(KF, Object.assign({}, o, {per:perY}))); if(F0){ Ly0=limpa(LT.calcular(F0, Object.assign({}, o, {ano:a-1, per:perY0}))); Ly0.rows.forEach(function(r){ my0[r.k]=r }) }
    var myY={}; Ly.rows.forEach(function(r){ myY[r.k]=r }); var Ty=Ly.tot, Ty0=Ly0 && Ly0.tot;
    con.push('Nas '+sem4+': <b>'+milhar(T.fl)+'</b> folhas, <b>'+T.ent+'</b> entradas, lote médio <b>'+milhar(T.lote)+'</b>, '+nCli+' clientes.');
    if(Ty0 && Ty0.ent){ var dl=var1(Ty.lote, Ty0.lote), de=var1(Ty.ent, Ty0.ent), df=var1(Ty.fl, Ty0.fl);
      con.push('Acumulado do ano (S1–S'+s+') face ao mesmo período de '+(a-1)+': lote médio <b>'+milhar(Ty.lote)+'</b> '+(dl>=0? grn(pct(dl)) : red(pct(dl)))+' ('+milhar(Ty0.lote)+'), entradas <b>'+milhar(Ty.ent)+'</b> '+(de<=0? grn(pct(de)) : red(pct(de)))+' ('+milhar(Ty0.ent)+'), folhas '+pct(df)+', clientes '+Ly.rows.length+' ('+Ly0.rows.length+' em '+(a-1)+').');
      con.push(dl<0 && df>=-0.05? 'No ano, o volume mantém-se mas o lote baixou: há mais setups para as mesmas folhas.' : dl<0? 'No ano, o lote baixou e o volume também: menos folhas repartidas por mais entradas.' : 'No ano, o lote subiu: menos setups por folha produzida.');
      var pior=Ly.rows.filter(function(r){ var r0=my0[r.k]; return r0 && r.ent>=10 && r0.ent>=10 && r.lote<r0.lote }).sort(function(p,q){ return (p.lote/my0[p.k].lote)-(q.lote/my0[q.k].lote) }).slice(0,3);
      if(pior.length) con.push('Maiores quedas de lote no ano face a '+(a-1)+': '+pior.map(function(r){ return esc(r.nome)+' ('+milhar(my0[r.k].lote)+' → '+red(milhar(r.lote))+')' }).join(', ')+'.');
    } else con.push('Sem histórico de '+(a-1)+' para comparar o acumulado do ano.');
    var baixo=L.rows.filter(function(r){ return r.ent>=4 && r.lote<T.lote*0.5 }).sort(function(p,q){ return q.ent-p.ent }).slice(0,3);
    if(baixo.length) con.push('Muitas entradas com lote baixo nas '+sem4+' (menos de metade da média): '+baixo.map(function(r){ return esc(r.nome)+' ('+r.ent+' entradas, lote '+milhar(r.lote)+')' }).join(', ')+'.');
    var dChip=function(v, v0, inv){ if(!v0) return ''; var x=v/v0-1; return Math.abs(x)<0.005? chip('0%', null) : chip(pct(x), inv? x<0 : x>0) };
    var cab=['Cliente','Folhas','Entradas','Lote médio','Lote no ano'].concat(Ly0? ['Lote ano '+(a-1),'Δ lote ano'] : []), num1=[0,1,1,1,1].concat(Ly0? [1,1] : []);
    var lin=function(r){ var y=myY[r.k], y0=my0[r.k]; return ['<b>'+esc(r.nome)+'</b>', milhar(r.fl), r.ent, milhar(r.lote), y? milhar(y.lote) : '–'].concat(Ly0? [y0? milhar(y0.lote) : '–', y && y0? dChip(y.lote, y0.lote) : ''] : []) };
    var tab=function(tit, nota, l){ return subt(tit, nota)+tabEmail(cab, l.map(lin), num1) };
    an+=secao('2 · Lote médio e entradas', 'Clientes nas '+sem4, 'Lote médio = folhas físicas ÷ entradas. A comparação com '+(a-1)+' é feita no acumulado do ano: em 4 semanas os ciclos dos clientes podem estar desfasados.')+
      tab('Top 10 por volume', 'Mais folhas produzidas.', L.rows.slice().sort(function(p,q){ return q.fl-p.fl }).slice(0,10))+
      tab('Top 10 por entradas', 'Mais setups.', L.rows.slice().sort(function(p,q){ return q.ent-p.ent || q.fl-p.fl }).slice(0,10))+
      tab('Top 10 lotes médios mais baixos', 'Clientes com 3 ou mais entradas: onde cada setup rende menos folhas.', L.rows.filter(function(r){ return r.ent>=3 }).sort(function(p,q){ return p.lote-q.lote }).slice(0,10));
    var esc2=(cfg().clientes||[]).map(function(n){ return semAc(n).trim() }).filter(Boolean);
    if(esc2.length){ var sel=L.rows.filter(function(r){ var t=semAc(r.nome); return esc2.some(function(n){ return t.indexOf(n)>=0 }) });
      an+=tab('Clientes acompanhados', 'Escolhidos em Planeamento › Destinatários.', sel.sort(function(p,q){ return q.fl-p.fl })) }
    /* ciclos dos contratos nas últimas 10 semanas */
    var G=grelhaCiclos(a, s, KF, F0), comCt=G.rows.filter(function(r){ return r.cy }).length, foraR=G.rows.filter(function(r){ return r.nFora }).sort(function(p,q){ return q.nFora-p.nFora });
    con.push(foraR.length? red(foraR.reduce(function(t,r){ return t+r.nFora },0)+' entradas fora do ciclo do contrato')+' nas últimas 10 semanas: '+foraR.slice(0,6).map(function(r){ return esc(r.nome)+' ('+r.fora.map(function(i){ return 'S'+G.W[i].sem }).join(', ')+')' }).join(', ')+'.'
      : 'Nas últimas 10 semanas todas as entradas respeitam os ciclos dos contratos ('+comCt+' clientes com ciclo definido).');
    var CEL='padding:4px 0;text-align:center;font:12px Consolas,Menlo,monospace;border-bottom:1px solid '+COR.ln+';width:30px;';
    var grade=G.rows.map(function(r){ var y=myY[r.k]||{fl:0, ent:0, lote:null}; return {r:r, y:y} }).sort(function(p,q){ return q.y.fl-p.y.fl }), nGrade=grade.length; grade=grade.slice(0,30);
    pAno=secao('3 · Acumulado do ano e ciclos', 'Top 30 clientes de '+a+' até à semana '+s, 'Cada quadrado é uma semana com entradas (o número é o nº de entradas). '+red('Vermelho')+' = entrada antes do tempo definido no contrato (ex.: de 2 em 2 semanas e voltou na semana seguinte).', true)+
      tiles([{l:'Folhas no ano', v:milhar(Ty.fl), s:Ty0? 'vs '+milhar(Ty0.fl)+' em '+(a-1)+' '+dChip(Ty.fl, Ty0.fl) : ''},
        {l:'Entradas (setups)', v:milhar(Ty.ent), s:Ty0? 'vs '+milhar(Ty0.ent)+' '+dChip(Ty.ent, Ty0.ent, true) : ''},
        {l:'Lote médio', v:milhar(Ty.lote), s:Ty0? 'vs '+milhar(Ty0.lote)+' '+dChip(Ty.lote, Ty0.lote) : ''},
        {l:'Fora do ciclo (10 sem.)', v:String(foraR.reduce(function(t,r){ return t+r.nFora },0)), s:foraR.length+' clientes', cor:foraR.length? COR.bad : COR.ac}])+
      '<table cellspacing="0" cellpadding="0" style="border-collapse:collapse;width:100%;margin:10px 0 20px"><tr><th style="'+TH+'">Cliente</th><th style="'+TH+'">Ciclo</th>'+
        G.W.map(function(x){ return '<th style="'+TH+'text-align:center;padding:7px 0">S'+x.sem+'</th>' }).join('')+
        '<th style="'+TH+'text-align:right">Folhas ano</th><th style="'+TH+'text-align:right">Entradas</th><th style="'+TH+'text-align:right">Ent. '+(a-1)+'</th><th style="'+TH+'text-align:right">Lote médio</th><th style="'+TH+'text-align:right">Lote '+(a-1)+'</th></tr>'+
      grade.map(function(g, j){ var r=g.r, y=g.y, y0=my0[r.k];
        return '<tr'+(j%2? ' style="background:'+COR.zb+'"' : '')+'><td style="'+TD+'"><b>'+esc(r.nome)+'</b></td><td style="'+TD+'color:'+COR.mu+';font-size:12px;white-space:nowrap">'+(r.cy? esc(r.cy.txt) : '–')+'</td>'+
          r.ent.map(function(n, i){ var f=r.fora.indexOf(i)>=0; return '<td style="'+CEL+'">'+(n? '<span style="display:inline-block;min-width:20px;padding:2px 0;border-radius:3px;'+(f? 'background:'+COR.badBg+';color:'+COR.bad+';font-weight:700' : 'background:'+COR.cel+';color:'+COR.tx)+'">'+n+'</span>' : '')+'</td>' }).join('')+
          '<td style="'+TD+'text-align:right;font-family:Consolas,Menlo,monospace;white-space:nowrap">'+milhar(y.fl)+'</td><td style="'+TD+'text-align:right;font-family:Consolas,Menlo,monospace;white-space:nowrap">'+(y.ent||'')+'</td><td style="'+TD+'text-align:right;white-space:nowrap">'+(y0? '<span style="font-family:Consolas,Menlo,monospace;color:'+COR.mu+'">'+y0.ent+'</span> '+dChip(y.ent, y0.ent, true) : '')+'</td>'+
          '<td style="'+TD+'text-align:right;font-family:Consolas,Menlo,monospace;white-space:nowrap">'+(y.lote? milhar(y.lote) : '')+'</td><td style="'+TD+'text-align:right;white-space:nowrap">'+(y0 && y.lote? '<span style="font-family:Consolas,Menlo,monospace;color:'+COR.mu+'">'+milhar(y0.lote)+'</span> '+dChip(y.lote, y0.lote) : '')+'</td></tr>' }).join('')+'</table>'+
      '<div style="font:12px Arial,sans-serif;color:'+COR.mu+'">Ciclos lidos dos Contratos logísticos (Planeamento › Contratos). Clientes sem ciclo aparecem com «–». Top 30 clientes por volume no ano com entradas nas últimas 10 semanas'+(nGrade>30? ' (de '+nGrade+')' : '')+'. As conclusões contam todos.</div>';
  }
  /* cabeçalho e indicadores da semana */
  var head='<div style="border-bottom:2px solid '+COR.tx+';padding-bottom:10px;margin-bottom:14px"><div style="font:600 11px Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:'+COR.ac+'">FLOW · Gestão de produção · Impressão</div>'+
    '<h1 style="font:700 22px Arial,sans-serif;margin:4px 0 2px;color:'+COR.tx+'">Semana '+s+(X.ate>s? '–'+X.ate : '')+' de '+a+' · planeado, executado e lote médio</h1>'+
    '<div style="font:13px Arial,sans-serif;color:'+COR.mu+'">'+esc(txtDatas(a, s, X.ate))+' · planeamento '+(d && d.estado==='fechado'? 'fechado'+(d.fechado && d.fechado.por? ' por '+esc(d.fechado.por) : '') : d && (d.blocos||[]).length? 'não fechado' : 'inexistente')+' · executado do Fiori (exportação dos indicadores de produção)</div></div>';
  var pE=pl3b? ex3b/pl3b : null;
  var tl=tiles([{l:'Folhas 3B executadas', v:milhar(ex3b), s:pl3b? 'planeado '+milhar(pl3b)+' '+chip(pctTxt(pE), pE>=0.95) : milhar(X.tot.exFl)+' folhas físicas', cor:pl3b && pE<0.9? COR.bad : COR.ac},
    {l:'Entradas (setups)', v:String(X.tot.exEnt||0), s:X.tot.plEnt? 'planeadas '+X.tot.plEnt+' '+chip((X.tot.exEnt-X.tot.plEnt>0?'+':'')+(X.tot.exEnt-X.tot.plEnt), X.tot.exEnt<=X.tot.plEnt) : ''},
    {l:'Lote médio no ano', v:Ly? milhar(Ly.tot.lote) : '–', s:(T? '4 sem.: '+milhar(T.lote)+' ' : '')+(Ly0 && Ly0.tot.lote? chip(pct(Ly.tot.lote/Ly0.tot.lote-1)+' vs '+(a-1), Ly.tot.lote>=Ly0.tot.lote) : '')},
    {l:'Setups a mais', v:String(X.mais.reduce(function(t,r){ return t+r.dEnt },0)), s:X.mais.length+' clientes · '+X.fora.length+' fora do plano', cor:X.mais.length? COR.bad : COR.ac}]);
  var concl=secao('1 · Conclusões', 'O essencial da semana')+'<div style="background:'+COR.bg+';padding:12px 16px 12px 14px;margin:8px 0 0"><ul style="margin:0;padding-left:18px">'+con.map(function(c){ return '<li style="margin:4px 0;font:14px/1.45 Arial,sans-serif;color:'+COR.tx+'">'+c+'</li>' }).join('')+'</ul></div>';
  var plx=secao('4 · Planeado vs executado', 'Semana '+s+' por máquina e por cliente', 'Programado = planos de impressão importados na Preparação do plano.', true)+
    tabEmail(['', 'Folhas', 'Entradas', 'Lote médio'], [['<b>Planeado</b>', milhar(X.tot.plFl), X.tot.plEnt||'–', X.tot.plEnt? milhar(X.tot.plFl/X.tot.plEnt) : '–'], ['<b>Programado</b>', milhar(X.tot.pgFl), X.tot.pgEnt||'–', X.tot.pgEnt? milhar(X.tot.pgFl/X.tot.pgEnt) : '–'],
      ['<b>Executado</b>', milhar(X.tot.exFl)+' '+chip(pctTxt(X.tot.plFl? X.tot.exFl/X.tot.plFl : null), null), X.tot.exEnt, X.tot.exEnt? milhar(X.tot.exFl/X.tot.exEnt) : '–']], [0,1,1,1])+
    subt('Por máquina')+tabEmail(['Máquina','Capacidade','Planeado','Programado','Executado','Entradas','Exec. ÷ plan.'], X.maqs.filter(function(m){ return m.plFl||m.exFl||m.pgFl }).map(function(m){ var p=m.plFl? m.exFl/m.plFl : null;
      return ['<b>'+esc(m.nome)+'</b>'+(f3b(m.id)>1? ' <span style="color:'+COR.mu+';font-size:11px">×'+f3b(m.id)+' 3B</span>' : ''), milhar(m.cap), milhar(m.plFl), milhar(m.pgFl), milhar(m.exFl), m.exEnt, p==null? '–' : chip(pctTxt(p), p>=0.95)] }), [0,1,1,1,1,1,1])+
    subt('Por cliente', 'Setups a mais a vermelho.')+tabEmail(['Cliente / bloco','Plan. folhas','Plan. ent.','Prog. folhas','Exec. folhas','Exec. ent.','Setups a mais','Lote plan.','Lote exec.'], X.rows.filter(function(r){ return !/^\(sem /.test(r.nome) }).map(function(r){
      return ['<b>'+esc(r.nome)+'</b>'+(r.planeado? '' : ' '+chip('fora do plano', null)), r.pl.fl? milhar(r.pl.fl) : '', r.planeado? (r.pl.sem && !r.pl.ent? '–' : r.pl.ent) : '', r.pgFl? milhar(r.pgFl) : '', r.exFl? milhar(r.exFl) : '', r.exEnt||'',
        r.dEnt>0? red('+'+r.dEnt) : r.dEnt==null? '' : r.dEnt, r.plLote? milhar(r.plLote) : '', r.exLote? (r.plLote && r.exLote<r.plLote*0.85? red(milhar(r.exLote)) : milhar(r.exLote)) : ''] }), [0,1,1,1,1,1,1,1,1]);
  var h='<div style="font:14px Arial,sans-serif;color:'+COR.tx+';max-width:1000px">'+head+tl+concl+an+pAno+plx+
    '<p style="color:'+COR.mu+';font:12px Arial,sans-serif;margin-top:22px;border-top:1px solid '+COR.ln+';padding-top:8px">Entrada = uma OF numa máquina na semana (setup). Lote médio = folhas físicas ÷ entradas. Folhas 3B = folhas equivalentes (R908 conta a dobrar). '+
    'Executado do Fiori, pela mesma exportação dos indicadores de produção; planeado em FLOW › Gestão de produção › Planeamento. <a style="color:'+COR.ac+'" href="https://flow-graphicsleader.web.app/#planeamento">Abrir no FLOW</a></p></div>';
  var txt='Semana '+s+' de '+a+'. Planeado '+milhar(pl3b)+' folhas 3B / '+X.tot.plEnt+' entradas; executado '+milhar(ex3b)+' folhas 3B / '+X.tot.exEnt+' entradas.';
  return {assunto:'FLOW · Planeado vs executado e lote médio · semana '+s+' de '+a, html:h, texto:txt+' '+con.map(function(c){ return c.replace(/<[^>]+>/g,'') }).join(' '), X:X} }
async function enviar(a, s, auto){ var c=cfg(), dest=(c.dest||[]).filter(Boolean); if(!dest.length) throw Object.assign(new Error('Sem destinatários: escolha-os em “Destinatários”.'), {user:1});
  if(!A.mail || !A.mail.ok()) throw Object.assign(new Error('O envio de emails não está configurado (Configuração › Email).'), {user:1});
  if(window.KPILote && KPILote.histAsync){ try{ await KPILote.histAsync(a-1) }catch(e){} }
  var r=relatorio(a, s); await A.mail.send(dest, '', r.assunto, r.texto, [], {html:r.html});
  var env=Object.assign({}, c.env||{}); env[wkId(a,s)]={em:A.nowIso(), n:dest.length, auto:!!auto, por:quem()};
  await gravar('_cfg', {tipo:'cfg', env:env}); return dest.length }
/* chamado pelo scripts/kpi_fiori.mjs depois de importar a semana do Fiori: {de:'aaaa-mm-dd'} ou 'aaaa-Www'. Envia uma vez por semana. */
async function autoRelatorio(arg){ var a, s;
  if(arg && arg.de){ var w=semDe(arg.de); a=w.ano; s=w.sem } else { var m=/^(\d{4})-W(\d{2})$/.exec(String(arg||'')); if(!m) return {ok:false, motivo:'semana inválida'}; a=+m[1]; s=+m[2] }
  for(var i=0;i<120 && !(S.booted && S.db && S.uid && window.KPI && A.list('utilizadores').length); i++) await new Promise(function(r){ setTimeout(r, 500) });
  await new Promise(function(r){ setTimeout(r, 3000) });   /* a coleção plan chega pelo onSnapshot */
  var c=cfg(); if(c.auto===false) return {ok:false, motivo:'envio automático desligado'}; if(!(c.dest||[]).length) return {ok:false, motivo:'sem destinatários'};
  if((c.env||{})[wkId(a,s)]) return {ok:true, ja:true, semana:wkId(a,s)};
  await window.KPI.carregarAno(a);
  try{ var n=await enviar(a, s, true); return {ok:true, enviados:n, semana:wkId(a,s)} }catch(e){ return {ok:false, motivo:e.message} } }
async function previa(){ if(window.KPILote && KPILote.histAsync){ try{ await KPILote.histAsync(E.ano-1) }catch(e){} } var r=relatorio(E.ano, E.sem);
  A.showModal('<h2>'+esc(r.assunto)+'</h2><iframe class="pl-prev" title="Pré-visualização"></iframe><div class="foot"><button class="btn" id="plPx">Fechar</button></div>', function(box){ $('plPx').onclick=A.closeModal; box.querySelector('iframe').srcdoc=r.html }) }

/* ---------- destinatários, catálogo, contratos, importação ---------- */
function utilizadores(){ var v={}; return A.list('utilizadores').filter(function(u){ var e=String(u.email||'').trim().toLowerCase(); if(!e || !u.nivel || u.nivel==='pendente' || u.nivel==='posto' || u.bloqueado || v[e]) return false; v[e]=1; return true })
  .map(function(u){ return {email:String(u.email).trim().toLowerCase(), nome:u.nome||S.names[u.id]||u.email} }).sort(function(p,q){ return p.nome<q.nome? -1 : 1 }) }
function destinatarios(){ var c=cfg(), dest=(c.dest||[]).map(function(e){ return String(e).toLowerCase() }), U=utilizadores(), extra=dest.filter(function(e){ return !U.some(function(u){ return u.email===e }) });
  A.showModal('<h2>Destinatários do relatório semanal</h2><p class="muted" style="margin:0 0 8px">Planeado vs executado e lote médio por cliente. Sai à segunda-feira, depois da leitura do Fiori.</p>'+
    '<label class="fld check"><input type="checkbox" id="plAuto"'+(c.auto===false?'':' checked')+'> Enviar automaticamente</label>'+
    '<label class="fld full"><span>Colar nomes (separados por vírgulas): marca as pessoas</span><textarea id="plNomes" rows="2" placeholder="Nome Apelido, Nome Apelido…"></textarea></label><p class="small" id="plNm"></p>'+
    '<input type="search" id="plDq" placeholder="Procurar…" style="margin:6px 0">'+
    '<div class="pl-dest">'+U.map(function(u){ var on=dest.indexOf(u.email)>=0; return '<label class="'+(on?'on':'')+'"><input type="checkbox" value="'+esc(u.email)+'"'+(on?' checked':'')+'>'+esc(u.nome)+' <small class="muted">'+esc(u.email)+'</small></label>' }).join('')+'</div>'+
    '<label class="fld full"><span>Outros emails (um por linha)</span><textarea id="plExtra" rows="2">'+esc(extra.join('\n'))+'</textarea></label>'+
    '<label class="fld full"><span>Clientes acompanhados no relatório (separados por vírgulas; basta parte do nome)</span><textarea id="plCli" rows="2" placeholder="Cerealis, Nestlé, Lactogal…">'+esc((c.clientes||[]).join(', '))+'</textarea></label>'+
    '<div class="foot"><span class="err" id="plDe"></span><button class="btn" id="plDx">Cancelar</button><button class="btn primary" id="plDok">Guardar</button></div>', function(box){
      $('plDx').onclick=A.closeModal;
      $('plDq').oninput=function(){ var q=semAc(this.value); box.querySelectorAll('.pl-dest label').forEach(function(l){ l.hidden=q && semAc(l.textContent).indexOf(q)<0 }) };
      box.querySelectorAll('.pl-dest input').forEach(function(i){ i.onchange=function(){ i.parentNode.classList.toggle('on', i.checked) } });
      $('plNomes').onchange=function(){ var sem=[], ok=0; this.value.split(/[,;\n]+/).map(function(x){ return x.trim() }).filter(Boolean).forEach(function(n){ var w=semAc(n).split(/\s+/).filter(Boolean);
        var hit=[].filter.call(box.querySelectorAll('.pl-dest label'), function(l){ var t=semAc(l.textContent); return w.every(function(p){ return t.indexOf(p)>=0 }) });
        if(hit.length===1){ var i=hit[0].querySelector('input'); i.checked=true; hit[0].classList.add('on'); ok++ } else sem.push(n+(hit.length>1? ' (várias pessoas)' : '')) });
        $('plNm').innerHTML=ok+' marcados.'+(sem.length? ' <b>Sem correspondência:</b> '+esc(sem.join(', '))+' — confirme se têm conta no FLOW com email, ou escreva o email em “Outros emails”.' : '') };
      $('plDok').onclick=async function(){ var L=[].filter.call(box.querySelectorAll('.pl-dest input'), function(i){ return i.checked }).map(function(i){ return i.value });
        $('plExtra').value.split(/[\s,;]+/).map(function(x){ return x.trim().toLowerCase() }).filter(function(x){ return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(x) }).forEach(function(x){ if(L.indexOf(x)<0) L.push(x) });
        this.disabled=true; try{ await gravar('_cfg', {tipo:'cfg', dest:L, auto:$('plAuto').checked, clientes:$('plCli').value.split(/[,;\n]+/).map(function(x){ return x.trim() }).filter(Boolean)}); A.closeModal(); A.toast(L.length+' destinatários guardados.') }catch(e){ $('plDe').textContent='Não foi possível guardar.'; this.disabled=false } } }) }
function catalogo(){ var C2=cat(), P=paleta(E.ano, E.sem), L=contratos(), F=factosAno(E.ano), sapCli={};
  if(F) F.forEach(function(f){ var K=KC(); if(K && K.maqInfo(f.maq).setor!=='Impressão') return; var c=nomeCli(f.cli); if(c) sapCli[c]=(sapCli[c]||0)+1 });
  var semBloco=Object.keys(sapCli).filter(function(c){ return !P.some(function(p){ return bate(c, aliasDe(p.nome)) }) }).sort(function(p,q){ return sapCli[q]-sapCli[p] }).slice(0,40);
  A.showModal('<h2>Blocos de clientes</h2><p class="muted" style="margin:0 0 8px">Cada bloco do planeamento junta um ou mais clientes do SAP. Os “Clientes do SAP” ligam o planeado ao executado (ex.: Ciclo Sardinhas = Jealsa, Frinsa, Poveira). O contrato dá o ciclo de entrada.</p>'+
    '<datalist id="plCl">'+Object.keys(sapCli).sort().map(function(c){ return '<option value="'+esc(c)+'">' }).join('')+'</datalist>'+
    '<div class="tw" style="max-height:52vh"><table class="t pl-cat"><thead><tr><th>Bloco</th><th>Cor</th><th>Clientes do SAP (separados por vírgulas)</th><th>Contrato logístico</th><th>Ciclo</th></tr></thead><tbody>'+
    P.map(function(p){ var c=C2[p.k]||{}, cc=cicloBloco(p.nome);
      return '<tr data-plk="'+esc(p.k)+'" data-pln="'+esc(p.nome)+'"><td><i class="pl-dot c'+corDe(p.nome)+'"></i><b>'+esc(p.nome)+'</b></td><td><select data-c="cor">'+[1,2,3,4,5,6,7,8].map(function(i){ return '<option value="'+i+'"'+(corDe(p.nome)===i?' selected':'')+'>'+i+'</option>' }).join('')+'</select></td>'+
        '<td><input data-c="alias" list="plCl" value="'+esc((c.alias||[]).join(', '))+'" placeholder="'+esc(aliasDe(p.nome).join(', '))+' (automático)"></td>'+
        '<td><select data-c="contrato"><option value="">'+(contratoDe(p.nome) && !c.contrato? 'auto: '+esc(contratoDe(p.nome).cliente.slice(0,28)) : '—')+'</option>'+L.map(function(r){ return '<option value="'+esc(r.cliente)+'"'+(c.contrato===r.cliente?' selected':'')+'>'+esc(r.cliente.slice(0,40))+'</option>' }).join('')+'</select></td>'+
        '<td class="small">'+(cc? esc(cc.txt) : '–')+'</td></tr>' }).join('')+'</tbody></table></div>'+
    (semBloco.length? '<p class="small"><b>Clientes do SAP (Impressão, '+E.ano+') sem bloco:</b> '+esc(semBloco.join(', '))+'</p>' : '')+
    '<div class="foot"><span class="err" id="plCe"></span><button class="btn" id="plCx">Cancelar</button><button class="btn primary" id="plCok">Guardar</button></div>', function(box){
      $('plCx').onclick=A.closeModal;
      $('plCok').onclick=async function(){ var o=Object.assign({}, C2);
        box.querySelectorAll('tr[data-plk]').forEach(function(tr){ var k=tr.dataset.plk, x=Object.assign({}, o[k]||{}), al=tr.querySelector('[data-c=alias]').value.split(',').map(function(v){ return v.trim() }).filter(Boolean);
          x.nome=tr.dataset.pln; x.cor=+tr.querySelector('[data-c=cor]').value; x.alias=al; x.contrato=tr.querySelector('[data-c=contrato]').value; o[k]=x });
        this.disabled=true; try{ await gravar('_cat', {tipo:'cat', blocos:o}); A.closeModal(); A.toast('Catálogo de blocos guardado.') }catch(e){ $('plCe').textContent='Não foi possível guardar.'; this.disabled=false } } }) }
async function ligarAlias(cli, bloco){ if(!bloco) return; var C2=Object.assign({}, cat()), k=chaveBloco(bloco), x=Object.assign({nome:limpo(bloco)||bloco}, C2[k]||{}), al=(x.alias&&x.alias.length? x.alias.slice() : aliasDe(bloco).slice());
  if(al.map(chave).indexOf(chave(cli))<0) al.push(cli); x.alias=al; C2[k]=x; try{ await gravar('_cat', {tipo:'cat', blocos:C2}); A.toast(cli+' passa a contar em '+x.nome+'.') }catch(e){ A.toast('Não foi possível guardar.') } }
/* Contratos Logísticos.xlsx: cabeçalho com "Cliente" e "Ciclo"; a coluna "Cliente" pode ter o grupo à esquerda (célula juntada); Lead Time em 2 colunas */
function lerContratos(aoa){ var h=aoa.findIndex(function(r){ return r.some(function(c){ return /^cliente$/i.test(String(c).trim()) }) && r.some(function(c){ return /ciclo/i.test(String(c)) }) }); if(h<0) return null;
  var H=aoa[h].map(function(c){ return semAc(c).trim() }), col=function(re){ return H.findIndex(function(c){ return re.test(c) }) };
  var cC=col(/^cliente$/), cg=-1, cc=cC; if(cC>=0 && !H[cC+1]){ cg=cC; cc=cC+1 } var lt=col(/lead\s*time/);
  var M={kam:col(/^kam/), envioPO:col(/envio/), tipo:col(/tipo/), ciclo:col(/ciclo/), qMin:col(/minima/), qEnt:col(/quantidade entrega/), stock:col(/stock/), outros:col(/^outros/), tol:col(/toleran/)};
  var out=[], kam='', grupo='';
  aoa.slice(h+1).forEach(function(r){ var cli=String(r[cc]||'').trim(); if(!cli || /^cintas|^cxs/i.test(cli)) return; var k=M.kam>=0? String(r[M.kam]||'').trim() : '';
    if(k) kam=k; var g=cg>=0? String(r[cg]||'').trim() : ''; if(g) grupo=g; else if(k) grupo='';
    var o={kam:kam, grupo:g||grupo, cliente:cli, ltCintas:lt>=0? String(r[lt]||'').trim() : '', ltCxs:lt>=0? String(r[lt+1]||'').trim() : ''};
    Object.keys(M).forEach(function(x){ if(x!=='kam' && M[x]>=0) o[x]=String(r[M[x]]==null? '' : r[M[x]]).trim() }); out.push(o) });
  return out }
function abrirContratos(){ var L=contratos(), D=A.get(COL,'_contratos')||{};
  A.showModal('<h2>Contratos logísticos</h2><p class="muted" style="margin:0 0 8px">Ciclo de produção, quantidades e tolerâncias de cada cliente. Dão o ritmo de entrada em máquina: um bloco planeado antes do ciclo fica assinalado.'+(D.ficheiro? ' Último ficheiro: '+esc(D.ficheiro)+(D.em? ' ('+esc(D.em.slice(0,10))+')' : '')+'.' : '')+'</p>'+
    (podeEditar()? '<div class="filters"><label class="btn">Importar o Excel dos contratos<input type="file" id="plCf" accept=".xlsx,.xls,.csv" hidden></label><span class="small" id="plCs"></span></div>' : '')+
    (L.length? '<div class="tw" style="max-height:56vh">'+A.table(L.map(function(r, i){ return Object.assign({id:'c'+i}, r) }), [{l:'Cliente', v:function(r){ return '<b>'+esc(r.cliente)+'</b>'+(r.grupo? '<div class="small muted">'+esc(r.grupo)+'</div>' : '') }},
      {l:'KAM / CS', v:function(r){ return esc(r.kam||'') }}, {l:'Ciclo', v:function(r){ var c=cicloDe(r.ciclo)||cicloDe(r.tipo); return esc(r.ciclo||'')+(c? ' <span class="pill">'+esc(c.txt)+'</span>' : '') }}, {l:'Tipo', v:function(r){ return esc(r.tipo||'') }},
      {l:'Lead time', v:function(r){ return esc([r.ltCintas, r.ltCxs].filter(Boolean).join(' / ')) }}, {l:'Qtd. mínima', v:function(r){ return esc(r.qMin||'') }}, {l:'Tolerâncias', v:function(r){ return esc(r.tol||'') }}, {l:'Outros', v:function(r){ return '<small>'+esc(r.outros||'')+'</small>' }}], {max:200})+'</div>' : '<div class="empty">Ainda sem contratos. Importe o Excel “Contratos Logísticos”.</div>')+
    '<div class="foot"><button class="btn" id="plKx">Fechar</button></div>', function(box){ $('plKx').onclick=A.closeModal;
      var f=$('plCf'); if(f) f.onchange=async function(){ var fi=f.files[0]; if(!fi) return; $('plCs').textContent='A ler…';
        try{ await A.loadX(); var wb=XLSX.read(await fi.arrayBuffer(), {type:'array'}), aoa=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {header:1, defval:''}), R=lerContratos(aoa);
          if(!R || !R.length){ $('plCs').textContent='Não encontrei o cabeçalho com “Cliente” e “Ciclo produção”.'; return }
          await A.put(COL, '_contratos', {tipo:'contratos', linhas:R, ficheiro:fi.name, em:A.nowIso(), por:quem()}); A.closeModal(); A.toast(R.length+' contratos importados.'); abrirContratos() }catch(e){ $('plCs').textContent='Não foi possível ler: '+(e.message||e) } } }) }
/* Excel "Planeamento AAAA.xlsx": uma folha por semana ("Sem 05", "Sem 51-52"). Por máquina (colunas A, F, K, P): Uptime, H disp e a tabela
   O/P | Trabalho | Nº folhas (milhares) | #Entra | E/S. Ignora as linhas de contas do fundo (3b, base, exc, def, TOTAL). */
function mapMaq(n){ var t=String(n||'').toUpperCase().replace(/\s+/g,''); if(!t) return ''; if(/^XL/.test(t)) return 'XL105'; if(/^R?908|^R900$/.test(t)) return 'R908'; if(/^CD2$|^CD102$/.test(t)) return 'CD2'; return t }
function lerPlaneamento(wb){ var out=[];
  wb.SheetNames.forEach(function(nm){ var m=/^\s*sem\s*(\d{1,2})(?:\s*-\s*(\d{1,2}))?/i.exec(nm); if(!m) return; var s=+m[1], ate=m[2]? +m[2] : null;
    var a=XLSX.utils.sheet_to_json(wb.Sheets[nm], {header:1, defval:'', raw:true}), cols=[];
    for(var c=0;c<40;c++){ if(a.some(function(r){ return String(r[c]).trim()==='Uptime' })) cols.push(c) }
    var h=a.findIndex(function(r){ return r.some(function(x){ return String(x).trim()==='Trabalho' }) }), maqs={}, blocos=[];
    cols.forEach(function(c){ var nmq=mapMaq((a[0]||[])[c]) || ({0:'R908', 10:'CD2', 15:'XL105'})[c] || '', up=null, hd=null;   /* folha sem o nome da máquina no topo: a posição de sempre */
      a.slice(0, h>0? h : 30).forEach(function(r){ var t=String(r[c]).trim(); if(t==='Uptime') up=num(r[c+1]); if(/^h\s*disp/i.test(t)) hd=num(r[c+1]) });
      var bl=[];
      if(h>=0 && String(a[h][c+1]).trim()==='Trabalho') for(var i=h+1;i<a.length;i++){ var r=a[i], tag=String(r[c]).trim(), nome=r[c+1];
        if(/^(base|exc|def)$/i.test(tag)) break; if(typeof nome!=='string') continue; nome=nome.trim(); if(!nome || /^(3b|total.*)$/i.test(nome)) continue;
        var fl=num(r[c+2]), ent=num(r[c+3]); bl.push({id:'x'+s+'_'+c+'_'+i, maq:nmq||('M'+c), nome:nome, fl:fl==null? '' : Math.round(fl*1000)/1000, ent:ent==null? '' : ent, op:/^[OP]$/i.test(tag)? tag.toUpperCase() : '', es:/^[ES]$/i.test(String(r[c+4]).trim())? String(r[c+4]).trim().toUpperCase() : ''}) }
      if(!nmq && !bl.length) return;
      if(nmq || bl.length) maqs[nmq||('M'+c)]={up:up||0, h:hd||0}; blocos=blocos.concat(bl) });
    out.push({sem:s, ate:ate, folha:nm, maqs:maqs, blocos:blocos}) });
  return out.sort(function(p,q){ return p.sem-q.sem }) }
function importarExcel(){ var ed=podeEditar(); if(!ed) return;
  A.showModal('<h2>Importar o Excel de planeamento</h2><p class="muted" style="margin:0 0 8px">O ficheiro “Planeamento AAAA.xlsx”: uma folha por semana (“Sem 05”), com a tabela O/P | Trabalho | Nº folhas | #Entra | E/S de cada máquina. Os blocos passam para o FLOW; o Excel fica como está.</p>'+
    '<div class="form"><label class="fld"><span>Ficheiro</span><input type="file" id="plIf" accept=".xlsx,.xlsm,.xls"></label><label class="fld"><span>Ano</span><input id="plIa" inputmode="numeric" value="'+E.ano+'"></label>'+
    '<label class="fld check full"><input type="checkbox" id="plIs"> Substituir as semanas que já existem no FLOW</label><label class="fld check full"><input type="checkbox" id="plIc" checked> Marcar como fechadas as semanas que já passaram</label></div>'+
    '<div id="plIr" class="small"></div><div class="foot"><span class="err" id="plIe"></span><button class="btn" id="plIx">Cancelar</button><button class="btn primary" id="plIok" disabled>Importar</button></div>', function(){
      var L=null; $('plIx').onclick=A.closeModal;
      $('plIf').onchange=async function(){ var fi=this.files[0]; if(!fi) return; var y=/20\d\d/.exec(fi.name); if(y) $('plIa').value=y[0]; $('plIr').textContent='A ler…';
        try{ await A.loadX(); var wb=XLSX.read(await fi.arrayBuffer(), {type:'array'}); L=lerPlaneamento(wb);
          var nb=L.reduce(function(t,w){ return t+w.blocos.length },0), fl=L.reduce(function(t,w){ return t+w.blocos.reduce(function(u,b){ return u+(+b.fl||0) },0) },0), ex=L.filter(function(w){ return A.get(COL, wkId(+$('plIa').value, w.sem)) }).length;
          $('plIr').innerHTML=L.length? '<b>'+L.length+'</b> semanas ('+esc(L[0].folha)+' a '+esc(L[L.length-1].folha)+'), <b>'+nb+'</b> blocos, '+milhar(fl*1000)+' folhas. Máquinas: '+esc(Object.keys(L.reduce(function(o,w){ Object.keys(w.maqs).forEach(function(k){ o[k]=1 }); return o },{})).join(', '))+'.'+(ex? ' '+ex+' semanas já estão no FLOW.' : '') : 'Não encontrei folhas “Sem NN”.';
          $('plIok').disabled=!L.length }catch(e){ $('plIr').textContent='Não foi possível ler: '+(e.message||e) } };
      $('plIok').onclick=async function(){ var a=+$('plIa').value, subst=$('plIs').checked, fech=$('plIc').checked, hj=A.today(), b=this, n=0, salt=0; if(!(a>2000)) return; b.disabled=true;
        try{ for(var i=0;i<L.length;i++){ var w=L[i], id=wkId(a, w.sem), ant=A.get(COL, id); if(ant && !subst){ salt++; continue }
            var d={tipo:'sem', ano:a, sem:w.sem, maqs:w.maqs, blocos:w.blocos.map(function(x){ return Object.assign({}, x, {id:novoId()}) }), estado:'aberto', origem:'excel', folha:w.folha};
            if(w.ate) d.ate=w.ate;
            if(fech && datasSem(a, w.sem, w.ate).fim<hj && d.blocos.length){ var R=contas(d, a, w.sem); d.estado='fechado'; d.fechado={em:A.nowIso(), por:'Importado do Excel ('+quem()+')', fl:R.fl, fl3b:R.fl3b, ent:R.ent} }
            await A.put(COL, id, d); n++; b.textContent='A gravar '+n+'…' }
          A.closeModal(); A.toast(n+' semanas importadas'+(salt? ', '+salt+' já existiam (ficaram como estavam)' : '')+'.') }catch(e){ $('plIe').textContent='Parou na semana '+(L[n]&&L[n].sem)+': '+(e.message||'erro'); b.disabled=false } } }) }
function novoBloco(){ A.openForm({title:'Novo bloco', intro:'Nome do cliente ou do trabalho, como no planeamento (ex.: Cerealis, Ciclo Sardinhas, Cintas European).', fields:[{k:'nome', l:'Nome', req:1}],
  submit:function(v){ var n=v.nome.trim(), k=chaveBloco(n), C2=Object.assign({}, cat()); if(C2[k]) return Promise.resolve(); C2[k]={nome:limpo(n)||n, cor:corDe(n), alias:[], contrato:''}; return gravar('_cat', {tipo:'cat', blocos:C2}) }}) }

/* ---------- registo ---------- */
function html(){
  var h=hoje(); if(!E.ano){ E.ano=h.ano; E.sem=h.sem }
  if(E.sem>nSem(E.ano)) E.sem=nSem(E.ano);
  var aba=A.tab('pl','sem'), ed=podeEditar();
  var head=A.head({c:C, mod:MOD, title:'Planeamento da impressão', p:'Encha a semana de cada máquina com os blocos dos clientes, conforme o orçamentado e os contratos logísticos. Feche o planeamento; na segunda-feira seguinte o FLOW compara com o programado e o executado no SAP e envia o relatório.',
    acts:'<a class="btn ghost" href="#kpi-lote">Lote médio e entradas</a><button class="btn" id="plPrevT">Relatório semanal</button><button class="btn" id="plCont">Contratos</button><button class="btn" id="plCat">Blocos</button>'+(ed? '<button class="btn" id="plDest">Destinatários</button><button class="btn" id="plImp">Importar Excel</button>' : '')});
  if(!S.db) return head+'<div class="panel empty">Sem ligação à base de dados.</div>';
  return head+A.tabs('pl', [['sem','Semana'], ['ano','Ano'], ['cmp','Planeado vs executado']], aba)+(aba==='ano'? abaAno() : aba==='cmp'? abaCmp() : abaSemana()) }
function bind(r){
  var re=function(){ A.render() };
  r.querySelectorAll('[data-plw]').forEach(function(b){ b.onclick=function(){ var v=+b.dataset.plw, x=v<0? anterior(E.ano, E.sem) : v>0? seguinte(E.ano, E.sem) : hoje(); E.ano=x.ano; E.sem=x.sem; E.sel=null; re() } });
  ['pl','plc'].forEach(function(p){ if($(p+'Ano')) $(p+'Ano').onchange=function(){ E.ano=+this.value; re() }; if($(p+'Sem')) $(p+'Sem').onchange=function(){ E.sem=+this.value; E.sel=null; re() } });
  if($('plAnoA')) $('plAnoA').onchange=function(){ E.ano=+this.value; re() };
  if($('plImp')) $('plImp').onclick=importarExcel;
  if($('plCont')) $('plCont').onclick=abrirContratos;
  if($('plCat')) $('plCat').onclick=catalogo;
  if($('plDest')) $('plDest').onclick=destinatarios;
  if($('plNovo')) $('plNovo').onclick=novoBloco;
  if($('plFecha')) $('plFecha').onclick=fechar;
  if($('plReabre')) $('plReabre').onclick=async function(){ var d=docSem(E.ano, E.sem); if(!d) return; try{ await gravar(d.id, {estado:'aberto', reaberto:{em:A.nowIso(), por:quem(), fechadoAntes:d.fechado||null}}); A.toast('Semana reaberta.') }catch(e){ A.toast('Não foi possível reabrir.') } };
  if($('plCopia')) $('plCopia').onclick=function(){ var p=anterior(E.ano, E.sem), d=A.get(COL, wkId(p.ano, p.sem)); if(!d) return;
    mudarSemana(function(x){ x.blocos=(d.blocos||[]).map(function(b){ return Object.assign({}, b, {id:novoId()}) }); x.maqs=Object.assign({}, d.maqs||{}) }) };
  if($('plPrev')) $('plPrev').onclick=previa; if($('plPrevT')) $('plPrevT').onclick=previa;
  if($('plEnv')) $('plEnv').onclick=async function(){ var b=this; b.disabled=true; b.textContent='A enviar…'; try{ var n=await enviar(E.ano, E.sem, false); A.toast('Relatório enviado a '+n+' pessoas.'); re() }catch(e){ A.toast(e.message||'Não foi possível enviar.'); b.disabled=false; b.textContent='Enviar o relatório agora' } };
  r.querySelectorAll('[data-plal]').forEach(function(s){ s.onchange=function(){ ligarAlias(s.dataset.plal, s.value) } });
  var q=$('plQ'); if(q) q.oninput=function(){ E.q=q.value; clearTimeout(q._t); q._t=setTimeout(function(){ re(); var n=$('plQ'); if(n){ n.focus(); n.setSelectionRange(n.value.length, n.value.length) } }, 200) };
  /* parâmetros da máquina */
  r.querySelectorAll('[data-plup],[data-plh]').forEach(function(i){ i.onchange=function(){ var m=i.dataset.plup||i.dataset.plh, v=num(i.value); mudarSemana(function(d){ var x=Object.assign({}, d.maqs[m]||parMaq(d, E.ano, E.sem, m)); if(i.dataset.plup) x.up=v||0; else x.h=v||0; d.maqs[m]=x }) } });
  /* edição na tabela */
  r.querySelectorAll('tr[data-plr] [data-plf]').forEach(function(i){ i.onchange=function(){ var id=i.closest('tr').dataset.plr, f=i.dataset.plf, v=i.value;
    mudarSemana(function(d){ var b=d.blocos.filter(function(x){ return x.id===id })[0]; if(!b) return false; if(f==='fl'||f==='ent'){ var n=num(v); b[f]=n==null? '' : n } else b[f]=String(v).trim() }) } });
  r.querySelectorAll('[data-plx]').forEach(function(b){ b.onclick=function(){ var id=b.dataset.plx; mudarSemana(function(d){ d.blocos=d.blocos.filter(function(x){ return x.id!==id }) }) } });
  if(E.foco){ var fi=r.querySelector('tr[data-plr="'+E.foco+'"] [data-plf="fl"]'); E.foco=null; if(fi){ fi.focus(); fi.select() } }
  /* arrastar: blocos da paleta (n:nome) e blocos já postos (b:id), para uma máquina ou para cima de outro bloco (fica antes dele) */
  var fech=(docSem(E.ano, E.sem)||{}).estado==='fechado', ed=podeEditar() && !fech;
  r.querySelectorAll('[data-pln]').forEach(function(c){ if(!c.classList.contains('pl-chip')) return; c.ondragstart=function(e){ e.dataTransfer.setData('text/plain', 'n:'+c.dataset.pln); e.dataTransfer.effectAllowed='copyMove' };
    c.onclick=function(){ E.sel=E.sel==='n:'+c.dataset.pln? null : 'n:'+c.dataset.pln; re() } });
  r.querySelectorAll('.pl-b[data-plb], tr[data-plr]').forEach(function(b){ var id=b.dataset.plb||b.dataset.plr;
    if(ed) b.ondragstart=function(e){ e.dataTransfer.setData('text/plain', 'b:'+id); e.dataTransfer.effectAllowed='move'; e.stopPropagation() };
    if(b.classList.contains('pl-b')){ b.onclick=function(e){ e.stopPropagation(); if(E.sel && E.sel.slice(0,2)==='n:' && ed){ var n=E.sel.slice(2); E.sel=null; var m=b.closest('[data-plm]').dataset.plm; porBloco(n, m, id); return } editarBloco(id) };
      b.onkeydown=function(e){ if(e.key==='Enter') editarBloco(id) } } });
  if(ed) r.querySelectorAll('section.pl-maq').forEach(function(s){ var m=s.dataset.plm;
    s.ondragover=function(e){ e.preventDefault(); s.classList.add('drop') }; s.ondragleave=function(e){ if(!s.contains(e.relatedTarget)) s.classList.remove('drop') };
    s.ondrop=function(e){ e.preventDefault(); s.classList.remove('drop'); var t=e.dataTransfer.getData('text/plain')||'', alvo=e.target.closest('[data-plb],[data-plr]'), antes=alvo? (alvo.dataset.plb||alvo.dataset.plr) : null;
      if(t.slice(0,2)==='n:') porBloco(t.slice(2), m, antes); else if(t.slice(0,2)==='b:') moverBloco(t.slice(2), m, antes) };
    s.onclick=function(e){ if(!E.sel || E.sel.slice(0,2)!=='n:' || e.target.closest('input,select,button,a,.pl-b')) return; var n=E.sel.slice(2); E.sel=null; porBloco(n, m) } });
  A.bindRows(r, function(id){ if(A.tab('pl','sem')==='ano'){ E.sem=+id; S.tabs.pl='sem'; re() } });
}
A.register('planeamento', {html:html, bind:bind});

window.Planeamento={ir:function(a, s){ E.ano=a; E.sem=s }, comparar:comparar, relatorio:relatorio, autoRelatorio:autoRelatorio, lerPlaneamento:lerPlaneamento, lerContratos:lerContratos, limpo:limpo, cicloDe:cicloDe, contas:contas, semDe:semDe, datasSem:datasSem};
})();
