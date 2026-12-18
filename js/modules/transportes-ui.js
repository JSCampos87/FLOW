/* Logística › Planeamento de transportes: ecrãs (Torre de controlo, Planeador, Carga 2D/3D, Fluxos, Regras, Frota, Indicadores).
   Os cálculos (SAP, regras, simulação, carga, otimizador) estão em transportes.js. */
(function(){
var A=App, S=A.S, $=A.$, esc=A.esc, fmt=A.fmt, fdate=A.fdate, I=window.Impressao, C='var(--c-log)', MOD='Logística', X=window.Transportes;
var fv=I.fv, F=I.F, selOpts=I.selOpts, bindFilters=I.bindFilters, hm=X.hm;
var E={sel:null, geo:{}, mv:null, abre:{}, carga:null, no:null, cen:null, mapas:{}, v3:null, geoP:''};
/* mapas guardados entre redesenhos: a página redesenha-se quando outros gravam dados (embalamento, configuração…);
   se o que o mapa mostra não mudou, volta a pôr-se o mesmo mapa em vez de o recriar (não pisca nem perde o zoom) */
function mapaGuardado(id, sig){ var el=$(id), c=E.mapas[id]; if(!el) return null;
  if(c && c.sig===sig){ el.replaceWith(c.el); setTimeout(function(){ c.m.invalidateSize() },0); return 'mesmo' }
  if(c){ try{ c.m.remove() }catch(e){} delete E.mapas[id] } return el }

/* ---------- bibliotecas (só carregadas quando se abrem) ---------- */
var LURL='https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/', T3='https://cdn.jsdelivr.net/npm/three@0.128.0/';
function js(src){ return new Promise(function(res,rej){ var s=document.createElement('script'); s.src=src; s.onload=res; s.onerror=rej; document.head.appendChild(s) }) }
function loadL(){ if(window.L) return Promise.resolve(); var l=document.createElement('link'); l.rel='stylesheet'; l.href=LURL+'leaflet.css'; document.head.appendChild(l); return js(LURL+'leaflet.js') }
function load3(){ if(window.THREE && THREE.OrbitControls) return Promise.resolve(); return (window.THREE? Promise.resolve() : js(T3+'build/three.min.js')).then(function(){ return js(T3+'examples/js/controls/OrbitControls.js') }) }
function ll(p){ return (+p.lon).toFixed(6)+','+(+p.lat).toFixed(6) }
async function rotaReal(pts){ try{ var j=await (await fetch('https://router.project-osrm.org/route/v1/driving/'+pts.map(ll).join(';')+'?overview=simplified&geometries=geojson')).json();
  if(j.code==='Ok'&&j.routes.length) return {km:j.routes[0].distance/1000, min:j.routes[0].duration/60, geo:j.routes[0].geometry} }catch(e){} return null }

/* ---------- ícones (traço, currentColor) ---------- */
var ICO={up:'<path d="m6 15 6-6 6 6"/>', dn:'<path d="m6 9 6 6 6-6"/>', x:'<path d="M6 6l12 12M18 6 6 18"/>', clock:'<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  lock:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', box:'<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>'};
function ic(n){ return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+ICO[n]+'</svg>' }
function ib(a, t, attrs, off){ return '<button type="button" class="tp-ib" data-ta="'+a+'" '+(attrs||'')+' title="'+esc(t)+'" aria-label="'+esc(t)+'"'+(off?' disabled':'')+'>'+ic({sobe:'up',desce:'dn',tira:'x',real:'clock',fixa:'lock',carga:'box'}[a]||'x')+'</button>' }
function pal(n){ return fmt(n,0)+' pal' }

/* ---------- ações ---------- */
function proxNome(p){ var u={}; p.viagens.forEach(function(v){ var m=/^[VC]0*(\d+)$/.exec(v.nome||''); if(m) u[+m[1]]=1 }); var n=1; while(u[n]) n++; return 'C'+('0'+n).slice(-2) }
/* «V01»/«C01» guardados no plano mostram-se como «Camião 1» */
function nomeV(v){ var m=/^[VC]0*(\d+)$/.exec((v&&v.nome)||''); return m? 'Camião '+m[1] : ((v&&v.nome)||'Camião') }
function tirar(p, ids){ var s={}; ids.forEach(function(i){ s[i]=1 }); p.viagens.forEach(function(v){ v.linhas=(v.linhas||[]).filter(function(i){ return !s[i] }) }) }
function idsDe(sel, ctx){ if(!sel) return []; if(sel.t==='ln') return [sel.id]; var s=ctx.st[sel.id]; return s? s.linhas.map(function(l){ return l.id }) : [] }
function atribuir(vid, ids){ if(!ids.length) return; E.sel=null; return X.mudar(function(p){ var v=p.viagens.filter(function(x){ return x.id===vid })[0]; if(!v) return false; tirar(p, ids); v.linhas=(v.linhas||[]).concat(ids); delete v.layout }) }
function novaViagem(ids){ E.sel=null; return X.mudar(function(p){ if(ids&&ids.length) tirar(p, ids); p.viagens.push({id:X.uid(), nome:proxNome(p), tipo:X.cfg().tipos[0].id, linhas:ids||[]}) }) }
/* sugere as viagens de um dia com as linhas ainda livres; extra = linhas já postas noutros dias nesta mesma ronda */
async function sugerirDia(d, refazer, extra){
  var p=X.docDia(d); if(refazer) p.viagens=p.viagens.filter(function(v){ return v.fix });
  var usados=Object.assign({}, extra||{}); p.viagens.forEach(function(v){ (v.linhas||[]).forEach(function(i){ usados[i]=1 }) });
  var ctx=X.contexto(d, p);
  var livres=Object.keys(ctx.st).filter(function(k){ return ctx.st[k].linhas.some(function(l){ return !usados[l.id] }) });
  /* só as linhas ainda livres de cada paragem */
  var st2={}; livres.forEach(function(k){ var s=ctx.st[k]; st2[k]=Object.assign({}, s, {linhas:s.linhas.filter(function(l){ return !usados[l.id] })}) }); ctx.st=Object.assign({}, ctx.st, st2);
  var r=X.sugerir(ctx, livres);
  r.viagens.forEach(function(v){ if(!v.camSap || p.viagens.some(function(x){ return x.nome===v.nome })) v.nome=proxNome(p); p.viagens.push(v); (v.linhas||[]).forEach(function(i){ usados[i]=1 }) });
  var sg=X.mapaSig(d); if(sg) p.mapaSap=sg;
  if(r.viagens.length || refazer || sg) await X.gravarDia(p);
  return {n:r.viagens.length, semLoc:r.semLoc||0, usados:usados} }
async function sugerirTudo(refazer, auto){
  X.aviso(auto? 'Dia ainda sem viagens: a sugerir…' : 'A calcular viagens…'); await new Promise(function(r){ setTimeout(r,30) });
  var r=await sugerirDia(X.dia(), refazer); X.aviso('');
  if(auto){ if(r.n) A.toast(r.n+' viagens sugeridas automaticamente para este dia. Reveja, ajuste e fixe as que estão bem.'); return }
  A.toast(r.n? r.n+' viagens sugeridas'+(r.semLoc? ' · '+r.semLoc+' locais sem localização ficaram por planear' : '')+'.' : (r.semLoc? 'Faltam localizações: carregue em «Localizar locais de entrega».' : 'Nada por planear neste dia.')) }
/* sugere os próximos dias de uma vez: cada dia só com as suas entregas (as atrasadas entram no primeiro) */
async function sugerirDias(nd){ var d0=X.dia(), ant=F.tpa, extra={}, tot=0, semLoc=0, dias=0;
  F.tpa='0';
  try{ for(var i=0;i<nd;i++){ var d=X.addDias(d0,i); X.aviso('A sugerir '+fdate(d)+' ('+(i+1)+'/'+nd+')…'); await new Promise(function(r){ setTimeout(r,30) });
      var r=await sugerirDia(d, false, extra); extra=r.usados; tot+=r.n; if(r.n) dias++; semLoc=Math.max(semLoc, r.semLoc) } }
  finally{ F.tpa=ant; X.aviso('') }
  A.toast(tot? tot+' viagens sugeridas em '+dias+' dia(s), de '+fdate(d0)+' a '+fdate(X.addDias(d0,nd-1))+(semLoc?' · há locais sem localização por planear':'')+'.' : 'Nada por planear nesses dias.'); A.render() }
async function rotasReais(){ var p=X.docDia(), ctx=X.contexto(p.data, p), n=0;
  for(var i=0;i<p.viagens.length;i++){ var v=p.viagens[i], r=X.simular(v, ctx), pts=[];
    r.orgs.forEach(function(o){ var Lc=X.local(o); if(Lc) pts.push(Lc) }); r.ent.forEach(function(e){ if(e.s.ponto&&e.s.ponto.lat!=null) pts.push(e.s.ponto) });
    if(pts.length<2) continue; X.aviso('Rota por estrada '+(i+1)+'/'+p.viagens.length+'…'); var q=await rotaReal(pts); if(q){ E.geo[v.id]=q.geo; v.kmReal=Math.round(q.km); v.minReal=Math.round(q.min); n++ } }
  await X.gravarDia(p); X.aviso(''); A.toast(n? 'Rotas por estrada calculadas ('+n+').' : 'Não foi possível calcular as rotas por estrada.') }
/* passa as viagens para o Mapa de entregas (pedido SAP, impressão e email já existentes) */
function paraMapaEntregas(btn){
  var p=X.docDia(), ctx=X.contexto(p.data, p), old=A.get('log_planos', p.data);
  if(old && (old.camioes||[]).length && btn.dataset.ok!=='1'){ btn.dataset.ok='1'; btn.textContent='Substituir o Mapa de entregas deste dia?'; return }
  var cams=p.viagens.filter(function(v){ return (v.linhas||[]).length }).map(function(v, i){ var r=X.simular(v, ctx);
    return {id:X.uid(), nome:'C'+('0'+(i+1)).slice(-2), estado:'Durante a Noite', local:r.orgs.map(function(o){ return (X.local(o)||{}).curto||o }).join(' + '), km:v.kmReal||Math.round(r.km), min:v.minReal||Math.round(r.min),
      entregas:r.ent.map(function(e){ var pt=e.s.ponto||{}, R=X.recs()[pt.rec]||{};
        return {id:X.uid(), cod:pt.rec||'', nome:e.s.cli, morada:pt.morada||R.morada||'', rua:R.rua||'', cp:R.cp||'', cidade:R.cidade||'', pais:R.pais||'', lat:pt.lat==null?null:pt.lat, lon:pt.lon==null?null:pt.lon,
          hora:hm(e.cheg).slice(0,5), notas:e.s.linhas.filter(function(l){ return (v.linhas||[]).indexOf(l.id)>=0 }).reduce(function(t,l){ return t+(l.pal||0) },0)+' paletes'+(pt.armazem?' · '+pt.armazem:'')} })} });
  return A.put('log_planos', p.data, Object.assign({}, old? A.clean(old) : {}, {data:p.data, camioes:cams, doPlaneador:true})).then(function(){ A.toast(cams.length+' camiões passados para o Mapa de entregas de '+fdate(p.data)+'.'); location.hash='#entregas' }) }
/* localiza (Nominatim, 1 pedido por segundo) os recebedores da mercadoria da SAP ainda sem coordenadas; guarda no recebedor (log_recx),
   que serve também o Mapa de entregas */
function semLocal(){ var sp=X.sap(), lim=X.addDias(A.today(),30), vistos={}, out=[];
  sp.linhas.forEach(function(l){ if(l.d>lim || vistos[l.cli]) return; vistos[l.cli]=1; X.pontos(l.cli).forEach(function(p){ if(p.lat==null && p.rec && out.indexOf(p.rec)<0) out.push(p.rec) }) }); return out }
async function nomi(q){ var r=await fetch('https://nominatim.openstreetmap.org/search?'+new URLSearchParams(Object.assign({format:'jsonv2',limit:'1','accept-language':'pt'},q))).then(function(x){ return x.ok? x.json() : [] }).catch(function(){ return [] });
  await new Promise(function(ok){ setTimeout(ok,1100) }); return r&&r[0]? r[0] : null }
async function localizarTodos(btn){ if(E.geoP) return; var cods=semLocal(), R=X.recs(), n=0, falha=0; if(!cods.length){ A.toast('Todos os locais de entrega dos próximos 30 dias já têm localização.'); return }
  var mostra=function(t){ E.geoP=t; var b=$('tpGeo'); if(b){ b.disabled=!!t; if(t) b.textContent=t } };
  for(var i=0;i<cods.length;i++){ var r=R[cods[i]]; if(!r) continue; mostra('A localizar '+(i+1)+'/'+cods.length+'…');
    var cc=String(r.pais||'PT').toLowerCase(), rua=String(r.rua||'').replace(/\b(apartado|apdo\.?|bp|cedex)\b.*$/i,'').trim(), q=[], g=null, k=0;
    if(rua&&(r.cp||r.cidade)) q.push({street:rua, postalcode:r.cp||'', city:r.cidade||'', countrycodes:cc});
    if(r.cp) q.push({postalcode:r.cp, countrycodes:cc});
    if(r.cidade) q.push({city:String(r.cidade).replace(/\bcedex\b.*$/i,'').trim(), countrycodes:cc});
    for(k=0;k<q.length && !g;k++) g=await nomi(q[k]);
    if(!g){ falha++; continue }
    var o=Object.assign({}, r, {lat:+(+g.lat).toFixed(6), lon:+(+g.lon).toFixed(6), geo:g.display_name||'', aprox:k>1, geoEm:A.nowIso()}); delete o.clientes; delete o.sap; delete o._k;
    try{ await A.put('log_recx', A.idKey(r.code), o); n++ }catch(e){ falha++ } }
  E.geoP=''; A.toast(n+' locais de entrega localizados'+(falha?' · '+falha+' sem resultado (corrija em Regras)':'')+'.'); A.render() }
function lerAgora(){ return A.put('log_sap','_pedido',{em:A.nowIso(), por:S.names[S.uid]||''}).then(function(){ A.toast('Pedido enviado: o PC com a tarefa «FLOW - logistica SAP» lê a SAP nos próximos 10 minutos.') }) }

/* ---------- Torre de controlo ---------- */
function torre(){ var sp=X.sap(), hoje=A.today(), L=sp.linhas, lt=sp.leitor||{};
  var planeadas={}; A.list('log_viagens').forEach(function(d){ (d.viagens||[]).forEach(function(v){ (v.linhas||[]).forEach(function(i){ planeadas[i]=d.id }) }) });
  var dias=[]; for(var i=0;i<14;i++) dias.push(X.addDias(hoje,i));
  var por={}, plan={}; L.forEach(function(l){ var d=l.d<hoje? hoje : l.d; if(dias.indexOf(d)<0) return; var o=planeadas[l.id]? plan : por; o[d]=(o[d]||0)+(l.pal||0) });
  var atr=L.filter(function(l){ return l.d<hoje && !planeadas[l.id] }), p7=L.filter(function(l){ return l.d>=hoje && l.d<=X.addDias(hoje,6) }).reduce(function(t,l){ return t+(l.pal||0) },0);
  var clis={}; L.filter(function(l){ return l.d<=X.addDias(hoje,14) }).forEach(function(l){ clis[l.cli]=(clis[l.cli]||0)+(l.pal||0) });
  var semLoc=Object.keys(clis).filter(function(c){ var ps=X.pontos(c); return !ps.length || ps.every(function(p){ return p.lat==null }) }), semRegra=Object.keys(clis).filter(function(c){ return !X.regra(c) });
  var vh=(A.get('log_viagens', hoje)||{}).viagens||[];
  var tr={}; sp.rem.forEach(function(r){ var k=r.tr||'(sem transporte)'; (tr[k]=tr[k]||{}); tr[k][r.nome]=1 });
  var quando=String(lt.lidoEm||lt.visto||''), estado=quando? 'Leitura da SAP: '+esc(lt.estado||'')+' · '+esc(fdate(quando.slice(0,10)))+' '+esc(quando.slice(11,16))+' (UTC)'+(lt.pc?' · PC '+esc(lt.pc):'') : 'Ainda sem leitura da SAP.';
  var nSem=semLocal().length;
  return '<p class="small muted" style="margin:0 0 10px">'+estado+' '+(X.podeEd()?'<button class="btn sm" id="tpLer">Ler a SAP agora</button>'+(nSem||E.geoP?' <button class="btn sm primary" id="tpGeo"'+(E.geoP?' disabled':'')+'>'+(E.geoP? esc(E.geoP) : 'Localizar '+nSem+' locais de entrega')+'</button>':''):'')+'</p>'+
    A.kpis([{v:fmt(L.length,0),l:'Linhas pendentes (SAP)'},{v:fmt(p7,0),l:'Paletes nos próximos 7 dias'},{v:atr.length,l:'Atrasadas por planear',cls:atr.length?'bad':''},
      {v:semLoc.length,l:'Clientes sem local de entrega',cls:semLoc.length?'warn':'',s:'nos próximos 14 dias'},{v:semRegra.length,l:'Clientes sem regras',cls:semRegra.length?'warn':''},{v:vh.length,l:'Viagens hoje'}])+
    espelho()+'<div class="panel"><div class="ph"><h2>Paletes por dia de entrega</h2><span class="small muted">próximos 14 dias · as atrasadas contam hoje</span></div>'+
      Charts.bars({cats:dias.map(function(d){ return fdate(d).slice(0,5) }), series:[{name:'Planeadas',vals:dias.map(function(d){ return plan[d]||0 }),color:'var(--ok)'},{name:'Por planear',vals:dias.map(function(d){ return por[d]||0 }),color:'var(--warn)'}], stacked:true, unit:' pal', dec:0, label:'Paletes por dia'})+'</div>'+
    '<div class="grid2"><div class="panel"><h2>Clientes sem local de entrega</h2>'+(semLoc.length? '<ul class="tp-lst">'+semLoc.sort(function(a,b){ return clis[b]-clis[a] }).slice(0,15).map(function(c){ return '<li><button class="lnk" data-regra="'+esc(c)+'">'+esc(c)+'</button> <span class="muted small">'+pal(clis[c])+'</span></li>' }).join('')+'</ul>' : '<p class="muted small">Todos os clientes dos próximos 14 dias têm local.</p>')+'</div>'+
    '<div class="panel"><h2>Transportes na SAP (ZSD_REMESSAS)</h2>'+(Object.keys(tr).length? '<ul class="tp-lst">'+Object.keys(tr).sort().map(function(k){ var n=Object.keys(tr[k]); return '<li><b class="mono">'+esc(k)+'</b> <span class="muted small">'+n.length+' cliente(s): '+esc(n.slice(0,4).join(', '))+(n.length>4?'…':'')+'</span></li>' }).join('')+'</ul>' : '<p class="muted small">Sem remessas lidas.</p>')+'</div></div>' }

/* ---------- espelho dos próximos dias (Torre de controlo): cada camião numa linha; tocar abre o detalhe ---------- */
function cidadeDe(pt){ var R=X.recs()[(pt||{}).rec]||{}; return R.cidade||'' }
var DSEM=['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
function diasEspelho(){ var o=[], d=X.amanha(); while(o.length<5){ if(X.util(d)) o.push(d); d=X.addDias(d,1) } return o }
/* vista de cima da carga, só para consulta */
function miniCarga(g, r){ var T=g.T, sc=560/T.L, nome={}; r.ent.forEach(function(e,i){ nome[i]=(i+1)+'. '+e.s.cli });
  return '<svg viewBox="-4 -4 '+(T.L*sc+8)+' '+(T.W*sc+8)+'" class="tp-mini" role="img" aria-label="Arrumação no camião, vista de cima"><rect width="'+(T.L*sc)+'" height="'+(T.W*sc)+'" fill="var(--surface)" stroke="var(--fg)"/>'+
    g.pos.map(function(p){ var sis=[]; p.n.forEach(function(u){ if(sis.indexOf(u.si)<0) sis.push(u.si) }); var hh=(p.dy*sc-1)/sis.length;
      return '<g transform="translate('+(p.x*sc)+','+(p.y*sc)+')">'+sis.map(function(si,k){ return '<rect y="'+(k*hh)+'" width="'+(p.dx*sc-1)+'" height="'+hh+'" fill="'+corHexSafe(si)+'" fill-opacity=".85"/>' }).join('')+
        '<text x="3" y="11" font-size="9" fill="#fff">'+sis.map(function(x){ return x+1 }).join('+')+'</text><title>'+esc(sis.map(function(x){ return nome[x]||'' }).join(' + ')+' · '+p.n.length+' nível(eis)')+'</title></g>' }).join('')+'</svg>' }
function detalheV(v, r, ctx, d){ var CF=ctx.CF, org=r.orgs.map(function(o){ return (X.local(o)||{}).curto||o }).join(' + ');
  var lin=['<tr><td class="mono">'+esc(v.saida||CF.saida)+'</td><td><b>Saída</b> de '+esc(org)+'</td><td></td><td class="r">–</td><td class="r">–</td><td></td><td class="r">'+CF.cargaMin+' min carga</td><td class="r">'+pal(r.carga.pal)+'</td></tr>'];
  r.ent.forEach(function(e,j){ var np=e.s.linhas.filter(function(l){ return (v.linhas||[]).indexOf(l.id)>=0 }).reduce(function(t,l){ return t+(l.pal||0) },0);
    lin.push('<tr'+(e.tarde?' class="tarde"':'')+'><td class="mono">'+hm(e.cheg)+'</td><td><i class="tp-dot" style="background:'+corHexSafe(j)+'"></i><b>'+esc(e.s.cli)+'</b>'+((e.s.ponto||{}).armazem?' · '+esc(e.s.ponto.armazem):'')+'</td><td>'+esc(cidadeDe(e.s.ponto))+'</td><td class="r">'+fmt(e.km,0)+' km</td><td class="r">'+X.dur(e.cond)+'</td><td>'+esc(e.jtxt||'sem horário')+(e.esp>5?' · espera '+Math.round(e.esp)+' min':'')+'</td><td class="r">'+Math.round(e.desc)+' min</td><td class="r">'+pal(np)+'</td></tr>') });
  if(r.volta) lin.push('<tr><td class="mono">'+hm(r.volta.cheg)+'</td><td><b>Regresso</b> a '+esc((X.local(r.volta.local)||{}).curto||r.volta.local)+'</td><td></td><td class="r">'+fmt(r.volta.km,0)+' km</td><td class="r">'+X.dur(r.volta.cond)+'</td><td></td><td></td><td></td></tr>');
  return '<div class="tp-esd">'+
    '<div class="tp-m"><span>'+fmt(v.kmReal||r.km,0)+' km'+(v.kmReal?'':' (estimados)')+'</span><span>condução '+X.dur(r.cond)+'</span><span>jornada '+X.dur(r.min)+(r.pausas?' com '+r.pausas+' pausa'+(r.pausas>1?'s':'')+' de 45 min':'')+'</span><span>'+fmt(r.carga.kg/1000,1)+' t</span><span>'+fmt(r.custo,0)+' €</span><span>'+fmt(r.co2,0)+' kg CO₂</span></div>'+
    (r.viol.length? '<ul class="tp-av">'+r.viol.map(function(x){ return '<li class="'+(x.dura?'bad':'warn')+'">'+esc(x.t)+'</li>' }).join('')+'</ul>' : '<p class="small" style="margin:6px 0">Sem avisos: cumpre horários, carga e jornada.</p>')+
    '<div class="tp-tw"><table class="tp-tt"><thead><tr><th>Hora</th><th>Ponto</th><th>Localidade</th><th class="r">Distância</th><th class="r">Condução</th><th>Horário do cliente</th><th class="r">Paragem</th><th class="r">Paletes</th></tr></thead><tbody>'+lin.join('')+'</tbody></table></div>'+
    '<div class="tp-esc"><div>'+miniCarga(r.plan, r)+'<p class="small muted" style="margin:4px 0 0">Vista de cima · cabine à esquerda · cada cor é um cliente (número = ordem de entrega).</p></div>'+
      '<div class="tp-esb"><button class="btn sm" data-esp="plan" data-d="'+d+'" data-v="'+v.id+'">Abrir no Planeador</button><button class="btn sm" data-esp="carga" data-d="'+d+'" data-v="'+v.id+'">Carga 2D / 3D</button></div></div></div>' }
function linhaV(v, i, r, ctx, d){ var cl={}; r.ent.forEach(function(e){ cl[e.s.cli]=1 }); var nc=Object.keys(cl).length, ab=E.abreV&&E.abreV[v.id], dura=r.viol.filter(function(x){ return x.dura }).length, av=r.viol.length;
  var rota=r.ent.map(function(e){ var c=cidadeDe(e.s.ponto); return '<b>'+esc(((e.s.linhas[0]||{}).nomeRec||e.s.cli).split(/[,(]/)[0].trim())+'</b>'+(c?' <span class="small muted">'+esc(c)+'</span>':'') }).join(' <span class="muted">→</span> ');
  return '<div class="tp-es'+(ab?' on':'')+'" style="--vc:'+X.corSer(i)+'"><button type="button" class="tp-esh" data-abrev="'+v.id+'" aria-expanded="'+(ab?'true':'false')+'">'+
    '<span class="tp-esn"><b>'+esc(nomeV(v))+(r.orgs.length? ' <span class="small muted">'+esc(r.orgs.join('+'))+'</span>' : '')+'</b><span class="small muted">'+esc(r.T.nome)+'</span></span>'+
    '<span class="tp-est mono">'+esc(v.saida||ctx.CF.saida)+' → '+(r.volta? hm(r.volta.cheg) : hm(r.fim))+'<span class="small muted">'+X.dur(r.min)+'</span></span>'+
    '<span class="tp-esr">'+rota+'</span>'+
    '<span class="tp-esm"><b>'+pal(r.carga.pal)+'</b> · '+Math.round(r.carga.area*100)+'%</span>'+
    '<span class="tp-esp">'+(v.longo?'<span class="pill mute">longo curso</span>':'')+(nc>1?'<span class="pill info">grupagem '+nc+'</span>':'')+(av?'<span class="pill '+(dura?'bad':'warn')+'">'+av+' aviso'+(av>1?'s':'')+'</span>':'<span class="pill ok">ok</span>')+'</span>'+
    '<span class="tp-esx" aria-hidden="true">'+ic(ab?'up':'dn')+'</span></button>'+(ab? detalheV(v, r, ctx, d) : '')+'</div>' }
/* ---------- email à PTG Portugalenses: só os camiões «C0x PTG» do dia (transportes nacionais e norte de Espanha por contrato).
   Transportadoras externas (Fernando Maganinho, XBS…) ficam fora. Um clique com pré-visualização; email em HTML; mailing list em config/logPtg.
   O envio fica gravado no plano do dia (ptgEnvio): se a SAP mudar depois, a Torre avisa e o botão envia uma «Atualização». ---------- */
function pcfg(){ return A.cfg('logPtg')||{} }
function mails(t){ return String(t||'').split(/[\s,;]+/).map(function(s){ return s.trim() }).filter(function(s){ return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s) }) }
function ehPtg(v){ return /^C\s*0*\d+\s+PTG\b/i.test(v.camSap||'') }
function curto(n){ return String(n||'').split(/[,(]/)[0].trim() }
function ptgDados(d){ var p=X.docDia(d), ant=F.tpa; F.tpa='0'; var ctx; try{ ctx=X.contexto(d,p) } finally{ F.tpa=ant }
  var vs=p.viagens.filter(function(v){ return (v.linhas||[]).length && ehPtg(v) }).sort(function(a,b){ return String(a.nome).localeCompare(String(b.nome)) });
  var cams=vs.map(function(v){ var r=X.simular(v, ctx);
    return {nome:nomeV(v), sap:v.camSap, org:r.orgs.map(function(o){ return (X.local(o)||{}).curto||o }).join(' + '), tipo:r.T.nome, saida:String(v.saida||ctx.CF.saida).slice(0,5), pal:r.carga.pal, kg:r.carga.kg, km:Math.round(v.kmReal||r.km), volta:r.volta? hm(r.volta.cheg).slice(0,5) : '',
      ent:r.ent.map(function(e){ var pt=e.s.ponto||{}, R=X.recs()[pt.rec]||{}, np=e.s.linhas.filter(function(l){ return (v.linhas||[]).indexOf(l.id)>=0 }).reduce(function(t,l){ return t+(l.pal||0) },0);
        return {hora:hm(e.cheg).slice(0,5), rec:pt.rec||'', pais:R.pais||pt.pais||'', nomeSap:(e.s.linhas[0]||{}).nomeRec||e.s.cli||'', cli:curto((e.s.linhas[0]||{}).nomeRec||e.s.cli), loc:cidadeDe(pt), morada:pt.morada||R.morada||'', pal:Math.round(np), est:e.s.linhas.some(function(l){ return l.estimado }), jan:e.jtxt||''} })} });
  var sig=cams.map(function(c){ return c.sap+':'+c.ent.map(function(e){ return e.cli+'/'+e.pal }).join(',') }).join('|');
  return {d:d, cams:cams, sig:sig, env:A.get('log_viagens', d)&&A.get('log_viagens', d).ptgEnvio||null} }
/* o que mudou desde o último envio (por camião: clientes que entraram ou saíram) */
function ptgDif(dd){ var ant={}, nov={}, out=[]; ((dd.env||{}).resumo||[]).forEach(function(c){ ant[c.sap]=c.cli||[] }); dd.cams.forEach(function(c){ nov[c.sap]=c.ent.map(function(e){ return e.cli }) });
  Object.keys(Object.assign({}, ant, nov)).sort().forEach(function(k){ var a=ant[k]||[], b=nov[k]||[], mais=b.filter(function(x){ return a.indexOf(x)<0 }), menos=a.filter(function(x){ return b.indexOf(x)<0 });
    if(!ant[k]) out.push(k+': camião novo'); else if(!nov[k]) out.push(k+': camião retirado'); else if(mais.length||menos.length) out.push(k+': '+(mais.length?'entra '+mais.join(', '):'')+(mais.length&&menos.length?'; ':'')+(menos.length?'sai '+menos.join(', '):'')) });
  return out }
function ptgTexto(dd, atual){ var dt=new Date(dd.d+'T12:00:00'), dia=DSEM[dt.getDay()]+', '+fdate(dd.d), tp=dd.cams.reduce(function(t,c){ return t+c.pal },0), L=[];
  L.push('Bom dia,', ''); L.push((atual? 'Atualização da distribuição dos camiões para ' : 'Segue a distribuição dos camiões para ')+dia+': '+dd.cams.length+' '+(dd.cams.length===1?'camião':'camiões')+', '+fmt(tp,0)+' paletes.');
  if(atual){ var df=ptgDif(dd); L.push('Esta versão substitui a enviada em '+fdate(dd.env.em.slice(0,10))+' às '+dd.env.em.slice(11,16)+'.'); if(df.length){ L.push('', 'O que mudou:'); df.forEach(function(x){ L.push('  - '+x) }) } }
  dd.cams.forEach(function(c){ L.push('', c.nome+' ('+c.sap+') · '+c.tipo+' · saída '+c.saida+' · '+fmt(c.pal,0)+' paletes · '+fmt(c.kg/1000,1)+' t');
    c.ent.forEach(function(e){ L.push('  '+e.hora+'  '+e.cli+(e.loc?' · '+e.loc:'')+' · '+e.pal+' pal'+(e.est?' (estimadas)':'')+(e.jan?' · receção '+e.jan:'')) }) });
  L.push('', 'Horas previstas de chegada calculadas pelo FLOW; o detalhe de cada camião segue no PDF em anexo.', '', 'Obrigado,', 'Logística · Graphicsleader');
  return L.join('\n') }
function ptgLista(depois){ var c=pcfg();
  A.openForm({title:'Mailing list da PTG Portugalenses', intro:'Quem recebe a distribuição dos camiões PTG. Separe os endereços por vírgula ou mudança de linha. O domínio da PTG tem de estar autorizado no Apps Script do email (lista DOMINIOS).',
    values:{to:c.to||'', cc:c.cc||'', assNome:c.assNome||'', assCargo:c.assCargo||'', assEmpresa:c.assEmpresa||'', assTel:c.assTel||''},
    fields:[{k:'to',l:'Para',t:'textarea',rows:3,req:1,full:1,ph:'planeamento@ptg…'},{k:'cc',l:'Cc',t:'textarea',rows:2,full:1,ph:'logistica@graphicsleader.pt'},
      {k:'assNome',l:'Assinatura · nome',ph:'quem envia'},{k:'assCargo',l:'Cargo'},{k:'assEmpresa',l:'Empresa',ph:'Hinojosa Packaging Graphicsleader'},{k:'assTel',l:'Telefone'}],
    validate:function(x){ if(!mails(x.to).length) return 'Indique pelo menos um destinatário.' },
    submit:function(x){ return A.put('config','logPtg',Object.assign({}, A.clean(c), {to:mails(x.to).join(', '), cc:mails(x.cc).join(', '), assNome:x.assNome||'', assCargo:x.assCargo||'', assEmpresa:x.assEmpresa||'', assTel:x.assTel||''})).then(function(){ if(depois) setTimeout(depois, 60) }) }}) }
/* corpo do email: com ar de email escrito à mão (Outlook), não de relatório. Saudação pela hora, frases simples, tabela limpa;
   a assinatura com o banner do FLOW junta-se no envio (A.mail.send) */
function saudacao(){ var h=new Date().getHours(); return h<13? 'Bom dia' : h<20? 'Boa tarde' : 'Boa noite' }
function quandoTxt(d){ var am=X.addDias(A.today(),1), dt=new Date(d+'T12:00:00'), n=DSEM[dt.getDay()].toLowerCase();
  return d===am? 'amanhã, '+n+' '+fdate(d).slice(0,5) : (d===A.today()? 'hoje' : n+', '+fdate(d).slice(0,5)) }
function ptgIntro(dd, atual, pedido){ var tp=dd.cams.reduce(function(t,c){ return t+c.pal },0), n=dd.cams.length;
  return saudacao()+',\n\n'+(atual? 'Houve alterações nas entregas de '+quandoTxt(dd.d)+'. Segue a distribuição atualizada' : 'Seguem as entregas de '+quandoTxt(dd.d))+': '+n+' '+(n===1?'camião':'camiões')+', '+fmt(tp,0)+' paletes ao todo.'+
    (pedido? ' O pedido SAP é o n.º '+pedido+'.' : '') }
function ptgHtml(dd, atual, pedido, intro){ var G='#176b3a', GS='#eef5f0', L='#d9e1dc', F='#1f2a30', M='#6b767d', FONTE='Aptos,Calibri,Segoe UI,Arial,sans-serif';
  var td='padding:8px 10px;border-bottom:1px solid '+L+';vertical-align:top;font-size:14px;color:'+F;
  var linhas=dd.cams.map(function(c){ return c.ent.map(function(e, k){ return '<tr>'+
      (k===0? '<td rowspan="'+c.ent.length+'" style="'+td+';border-left:3px solid '+G+';white-space:nowrap"><b>'+esc(c.nome)+'</b><br><span style="font-size:12px;color:'+M+'">'+esc(c.tipo)+' · '+fmt(c.pal,0)+' pal</span></td>' : '')+
      '<td style="'+td+'">'+(k+1)+'.ª entrega · <b>'+esc(e.cli)+'</b>'+(e.morada||e.loc? '<br><span style="font-size:12px;color:'+M+'">'+esc(e.morada||e.loc)+'</span>' : '')+'</td>'+
      '<td style="'+td+';white-space:nowrap;text-align:center"><b style="color:'+G+'">'+esc(e.hora)+'</b></td>'+
      '<td style="'+td+';white-space:nowrap;text-align:center">'+e.pal+(e.est?'*':'')+'</td>'+
      (k===0? '<td rowspan="'+c.ent.length+'" style="'+td+';white-space:nowrap">Carga '+esc(c.org||'PTG')+'<br><span style="font-size:12px;color:'+M+'">saída '+esc(c.saida)+'</span></td>' : '')+'</tr>' }).join('') }).join('');
  var dif=atual? ptgDif(dd) : [], est=dd.cams.some(function(c){ return c.ent.some(function(e){ return e.est }) });
  var par=function(t){ return '<p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:'+F+'">'+t+'</p>' };
  return '<div style="font-family:'+FONTE+';color:'+F+'">'+
    String(intro||'').split(/\n{2,}/).map(function(b){ return par(esc(b).replace(/\n/g,'<br>')) }).join('')+
    (dif.length? par('O que mudou:<br>'+dif.map(function(x){ return '· '+esc(x) }).join('<br>')) : '')+
    '<table cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:4px 0 12px;font-family:'+FONTE+';border-top:1px solid '+L+'">'+
    '<tr style="background:'+GS+'">'+[['Transporte','left'],['Cliente / local de entrega','left'],['Hora','center'],['Paletes','center'],['Carga','left']].map(function(h){ return '<th align="'+h[1]+'" style="padding:7px 10px;font-size:13px;font-weight:600;color:'+G+';border-bottom:1px solid '+L+'">'+h[0]+'</th>' }).join('')+'</tr>'+
    linhas+'</table>'+
    (est? '<p style="margin:0 0 12px;font-size:12px;color:'+M+'">* paletes estimadas</p>' : '')+
    par('As horas são previsões; qualquer dúvida, digam.')+
    assinatura(F, M, G)+'</div>' }
/* assinatura fixa do email à PTG (config/logPtg, editável na mailing list); sem ela, o nome de quem envia */
function assinatura(F, M, G){ var c=pcfg(), nome=c.assNome||S.names[S.uid]||'Logística';
  return '<p style="margin:0 0 12px;font-size:14px;line-height:1.45;color:'+F+'">Obrigado,</p><p style="margin:0 0 12px;font-size:13px;line-height:1.45;color:'+F+'"><b>'+esc(nome)+'</b>'+
    (c.assCargo? '<br>'+esc(c.assCargo) : '')+'<br><b style="color:'+G+'">'+esc(c.assEmpresa||'Hinojosa Packaging Graphicsleader')+'</b>'+(c.assTel? '<br><span style="color:'+M+'">Tel. '+esc(c.assTel)+'</span>' : '')+'</p>' }
/* ---------- pedido de transporte na SAP (ME21N), como os do Manuel: um pedido por dia, um item por entrega ----------
   intermédias: 150000221…224 (PT) / 150000226…229 (ES) pela posição; última ou única: código 15* do recebedor (Entregas.material).
   O PC com a tarefa «FLOW - logistica SAP» lê flow_log_sap/_pedme21 de 10 em 10 minutos e corre o pedido_me21n.vbs.
   «Ensaio» preenche e verifica na ME21N e fecha sem gravar; gravar só com autorização no próprio PC (me21n_gravar.ok) e logPtg.gravarSap. */
function ptgPedLinhas(dd){ var dt=dd.d.split('-').reverse().join('.'), out=[];
  dd.cams.forEach(function(c){ var cam={entregas:c.ent.map(function(e){ return {cod:e.rec, nome:e.nomeSap||e.cli, morada:e.morada, pais:e.pais} })};
    cam.entregas.forEach(function(e,i){ var m=window.Entregas? window.Entregas.material(cam, e, i) : {mat:'', txt:'', ult:true};
      out.push({cam:c.nome, sap:c.sap, cli:c.ent[i].cli, mat:m.mat||'', txt:m.ult? '' : String(m.txt||'').slice(0,40), ult:!!m.ult, data:dt}) }) });
  return out }
function ptgPedHtml(ls){ return '<table class="t" style="font-size:12px"><thead><tr><th>Camião</th><th>Cliente</th><th>Material</th><th>Texto breve</th></tr></thead><tbody>'+
  ls.map(function(l,k){ return '<tr><td class="small">'+esc(l.sap||l.cam)+'</td><td>'+esc(l.cli)+'</td><td><input class="mono" data-pm="'+k+'" value="'+esc(l.mat)+'" size="10" inputmode="numeric" aria-label="Material"></td><td class="small muted">'+esc(l.ult? 'texto do material (SAP)' : l.txt)+'</td></tr>' }).join('')+'</tbody></table>' }
function ptgPedRes(doc){ var r={}; try{ r=JSON.parse(doc.resultado||'{}') }catch(e){}
  var it=[].concat(r.itens||[]), tot=it.reduce(function(t,x){ return t+(parseFloat(String(x.preco||'0').replace(/\./g,'').replace(',','.'))||0) },0);
  var h=r.erro? '<div class="banner" style="border-color:var(--bad)">'+esc(r.erro)+'</div>' : '';
  if(r.numero) h+='<p><b>Pedido criado na SAP: '+esc(r.numero)+'</b></p>';
  else if(!r.erro) h+='<p class="small"><b>Ensaio feito na ME21N, nada foi gravado.</b> '+esc((r.verif||{}).msg||'')+'</p>';
  if(it.length) h+='<table class="t" style="font-size:12px"><thead><tr><th>Item</th><th>Material</th><th>Texto (SAP)</th><th class="n">Preço</th></tr></thead><tbody>'+it.map(function(x){ return '<tr><td>'+(x.n*10)+'</td><td class="mono">'+esc(x.mat)+'</td><td>'+esc(x.txt)+'</td><td class="n">'+esc(x.preco)+' €</td></tr>' }).join('')+
    '<tr><td colspan="3"><b>Total</b></td><td class="n"><b>'+fmt(tot,2)+' €</b></td></tr></tbody></table>';
  return h }
function ptgPedir(d, ls, modo){ var cur=A.get('log_sap','_pedme21'), ocup=cur&&(cur.estado==='pedido'||cur.estado==='a correr')&&(Date.now()-new Date(cur.em).getTime()<30*60000);
  if(ocup) return Promise.reject(new Error('Já há um pedido à espera do PC (feito às '+String(cur.em).slice(11,16)+' UTC).'));
  var em=new Date().toISOString();
  return A.put('log_sap','_pedme21',{em:em, por:S.names[S.uid]||'', d:d, modo:modo, estado:'pedido', linhas:JSON.stringify(ls.map(function(l){ return {mat:l.mat, txt:l.txt, data:l.data} }))}).then(function(){ return em }) }

function ptgDialog(d){ var dd=ptgDados(d), c=pcfg(), ls=ptgPedLinhas(dd), atual=!!dd.env, dt=fdate(d), assunto=(atual?'Atualização · ':'')+'Entregas dia '+dt.replace(/\//g,'-');
  if(!dd.cams.length){ A.toast('Sem camiões PTG neste dia.'); return }
  A.showModal('<h2>'+(atual?'Enviar atualização à PTG':'Enviar à PTG Portugalenses')+' · '+esc(dt)+'</h2>'+
    '<p class="small muted" style="margin:-6px 0 8px">Só os camiões «C0x PTG» da SAP ('+dd.cams.length+'). Transportadoras externas ficam fora. Para testar, ponha só o seu email em Para: segue como teste e não conta como enviado. <a href="#" id="ptL">Editar mailing list</a></p>'+
    (A.mail.ok()? '' : '<div class="banner">O envio de emails não está configurado (Configuração › Email).</div>')+
    '<label class="fld"><span>Para</span><input id="ptTo" value="'+esc(c.to||'')+'"></label><label class="fld"><span>Cc</span><input id="ptCc" value="'+esc(c.cc||'')+'"></label>'+
    '<label class="fld"><span>Assunto</span><input id="ptAs" value="'+esc(assunto)+'"></label>'+
    '<label class="fld"><span>N.º do pedido SAP</span><input id="ptPed" class="mono" inputmode="numeric" placeholder="4220…" value="'+esc((A.get('log_viagens', d)||{}).pedidoSap||'')+'"></label>'+
    '<details id="ptSapD" class="small" style="margin:0 0 8px"><summary><b>Pedido SAP (ME21N)</b> · '+ls.length+' itens, fornecedor 10001420 Portugalenses</summary><div style="max-height:30vh;overflow:auto;margin:6px 0">'+ptgPedHtml(ls)+'</div>'+
      '<p class="small muted" style="margin:4px 0">O PC com a SAP aberta faz o pedido em até 10 minutos. O ensaio preenche e verifica na ME21N, mostra os preços e fecha sem gravar: nada fica criado.</p>'+
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn sm" id="ptEns">Ensaiar na SAP (sem gravar)</button>'+(c.gravarSap? '<button type="button" class="btn sm primary" id="ptGrv">Criar pedido na SAP</button>' : '')+'</div><div id="ptSap" style="margin-top:6px"></div></details>'+
    '<label class="fld"><span>Abertura</span><textarea id="ptIn" rows="4">'+esc(ptgIntro(dd, atual, (A.get('log_viagens', d)||{}).pedidoSap||''))+'</textarea></label>'+
    '<div class="small muted" style="margin:4px 0">Pré-visualização</div><div id="ptPv" style="max-height:46vh;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:12px;background:#fff"></div><div id="ptS" class="small muted"></div>'+
    '<div class="foot"><button class="btn" id="ptX">Cancelar</button><button class="btn primary" id="ptOk"'+(A.mail.ok()?'':' disabled')+'>Enviar</button></div>',
  function(){ $('ptX').onclick=A.closeModal; $('ptL').onclick=function(e){ e.preventDefault(); ptgLista(function(){ ptgDialog(d) }) };
    var html=function(){ return ptgHtml(dd, atual, $('ptPed').value.trim(), $('ptIn').value) }, pv=function(){ $('ptPv').innerHTML=html() };
    var meu=null, seg=function(){ var el=$('ptSap'), doc=A.get('log_sap','_pedme21'); if(!el||!meu) return; if(!doc||doc.em!==meu){ setTimeout(seg,4000); return }
        if(doc.estado==='feito'||doc.estado==='erro'){ el.innerHTML=ptgPedRes(doc); var r={}; try{ r=JSON.parse(doc.resultado||'{}') }catch(e){}
          if(r.numero){ $('ptPed').value=r.numero; $('ptPed').dispatchEvent(new Event('input')) } meu=null; ['ptEns','ptGrv'].forEach(function(i){ if($(i)) $(i).disabled=false }); return }
        el.innerHTML='<span class="muted">'+(doc.estado==='a correr'? 'A preencher a ME21N no PC '+esc(doc.pc||'')+'…' : 'À espera do PC com a SAP aberta (até 10 min)…')+'</span>'; setTimeout(seg,4000) };
      var pedir=function(modo){ ls.forEach(function(l,k){ var v=String((document.querySelector('[data-pm="'+k+'"]')||{}).value||'').replace(/\D/g,''); l.mat=v });
        var bad=ls.map(function(l,k){ return /^\d{9,10}$/.test(l.mat)? 0 : k+1 }).filter(Boolean); if(bad.length){ $('ptSap').innerHTML='<span style="color:var(--bad)">Material em falta na'+(bad.length>1?'s linhas ':' linha ')+bad.join(', ')+'.</span>'; return }
        if(modo==='gravar' && !confirm('Criar o pedido na SAP (ME21N) com '+ls.length+' itens? Fica gravado.')) return;
        ['ptEns','ptGrv'].forEach(function(i){ if($(i)) $(i).disabled=true });
        ptgPedir(d, ls, modo).then(function(em){ meu=em; seg() }).catch(function(e){ ['ptEns','ptGrv'].forEach(function(i){ if($(i)) $(i).disabled=false }); $('ptSap').innerHTML='<span style="color:var(--bad)">'+esc(e.message||e)+'</span>' }) };
      $('ptEns').onclick=function(){ pedir('ensaio') }; if($('ptGrv')) $('ptGrv').onclick=function(){ pedir('gravar') };
      pv(); $('ptPed').addEventListener('input', function(){ $('ptIn').value=ptgIntro(dd, atual, $('ptPed').value.trim()); pv() }); $('ptIn').addEventListener('input', pv);
    $('ptOk').onclick=async function(){ var b=this, to=mails($('ptTo').value), cc=mails($('ptCc').value), ped=$('ptPed').value.trim(); if(!to.length){ $('ptS').textContent='Indique pelo menos um destinatário.'; return }
      b.disabled=true; $('ptS').textContent='A enviar…';
      try{ var txt=$('ptIn').value+'\n\n'+ptgTexto(dd, atual).split('\n').slice(3).join('\n');
        await A.mail.send(to, cc, $('ptAs').value, txt, [], {html:html()});
        /* teste (sem nenhum endereço da PTG no Para): segue, mas não conta como enviado à PTG */
        if(!to.some(function(x){ return /@portugalenses\.pt$/i.test(x) })){ A.closeModal(); A.toast('Email de teste enviado para '+to.join(', ')+'. Não conta como envio à PTG.'); return }
        var old=A.get('log_viagens', d), env={em:new Date().toISOString(), por:S.names[S.uid]||'', sig:dd.sig, n:((dd.env||{}).n||0)+1, to:to.join(', '), pedido:ped, resumo:dd.cams.map(function(x){ return {sap:x.sap, cli:x.ent.map(function(e){ return e.cli })} })};
        await A.put('log_viagens', d, Object.assign({}, old? A.clean(old) : {data:d, viagens:[]}, {ptgEnvio:env}, ped? {pedidoSap:ped} : {}));
        A.closeModal(); A.toast((atual?'Atualização enviada':'Distribuição enviada')+' à PTG ('+to.length+' destinatário'+(to.length>1?'s':'')+').') }
      catch(e){ b.disabled=false; $('ptS').innerHTML='<span style="color:var(--bad)">Não seguiu: '+esc(e.message||e)+'</span>' } } }) }
/* botão / estado no cabeçalho do dia na Torre */
function ptgBtn(d){ var dd=ptgDados(d); if(!dd.cams.length) return ''; var ed=X.podeEd();
  if(!dd.env) return ed? '<button class="btn sm primary" data-ptg="'+d+'">Enviar à PTG ('+dd.cams.length+')</button>' : '';
  var q=fdate(dd.env.em.slice(0,10)).slice(0,5)+' '+dd.env.em.slice(11,16);
  if(dd.env.sig===dd.sig) return '<span class="pill ok" title="'+esc('Para '+dd.env.to)+'">Enviado à PTG · '+esc(q)+' UTC</span>'+(ed?'<button class="btn sm ghost" data-ptg="'+d+'">Reenviar</button>':'');
  return '<span class="pill warn">Mudou desde o envio à PTG ('+esc(q)+' UTC)</span>'+(ed?'<button class="btn sm primary" data-ptg="'+d+'">Enviar atualização</button>':'') }
function espelhoDia(d){ var p=X.docDia(d), ant=F.tpa; F.tpa='0'; var ctx; try{ ctx=X.contexto(d,p) } finally{ F.tpa=ant }
  var vs=p.viagens.filter(function(v){ return (v.linhas||[]).length }), naV={}; p.viagens.forEach(function(v){ (v.linhas||[]).forEach(function(id){ naV[id]=1 }) });
  var livres=0; Object.keys(ctx.L).forEach(function(id){ if(!naV[id]) livres+=ctx.L[id].pal||0 });
  var dt=new Date(d+'T12:00:00'), tit=DSEM[dt.getDay()]+' '+fdate(d).slice(0,5), fat=[];
  var fatH=fat.length? '<p class="small muted tp-esln">Já faturado na SAP (saiu): '+fat.map(function(n){ return esc(n.split(/[,(]/)[0].trim()) }).join(', ')+'</p>' : '';
  if(!vs.length) return '<div class="tp-esdia"><div class="tp-esdh"><h3>'+esc(tit)+'</h3><span class="small muted">'+(livres? 'por organizar · '+pal(livres) : fat.length? 'tudo faturado' : 'sem entregas na SAP')+'</span>'+(livres&&X.podeEd()?'<button class="btn sm primary" data-orgd="'+d+'">Organizar este dia</button>':'')+'</div>'+fatH+'</div>';
  var sims=vs.map(function(v){ return X.simular(v, ctx) }), prop=[], lon=[], tp=0, km=0;
  vs.forEach(function(v,i){ (v.longo? lon : prop).push(i); if(!v.longo){ tp+=sims[i].carga.pal; km+=v.kmReal||sims[i].km } });
  var grp=prop.filter(function(i){ var c={}; sims[i].ent.forEach(function(e){ c[e.s.cli]=1 }); return Object.keys(c).length>1 }).length;
  return '<div class="tp-esdia"><div class="tp-esdh"><h3>'+esc(tit)+'</h3><span class="small muted">'+prop.length+' '+(prop.length===1?'camião':'camiões')+' · '+pal(tp)+' · '+fmt(km,0)+' km'+(grp?' · '+grp+' com grupagem':'')+(livres?' · <b>'+pal(livres)+' ainda por planear</b>':'')+'</span>'+ptgBtn(d)+'</div>'+fatH+
    '<div class="tp-esl">'+prop.map(function(i){ return linhaV(vs[i], i, sims[i], ctx, d) }).join('')+'</div>'+
    (lon.length? '<p class="small muted tp-esln">Longo curso, para transportadora: ida e volta não cabe em '+ctx.CF.maxH+' h de jornada, por isso não entra na grupagem.</p><div class="tp-esl">'+lon.map(function(i){ return linhaV(vs[i], i, sims[i], ctx, d) }).join('')+'</div>' : '')+'</div>' }
function espelho(){ var ds=diasEspelho();
  return '<div class="panel"><div class="ph"><h2>Plano dos próximos dias</h2><span class="small muted">o espelho do Mapa de entregas · toque num camião para ver o percurso, as distâncias, os avisos e a carga</span></div>'+
    '<p class="small muted" style="margin:0 0 8px">Organizei cada dia assim: juntei clientes diferentes no mesmo camião quando ficam no caminho e cabem, e ordenei as entregas pelo caminho mais curto. As horas contam autoestrada e estrada nacional, o regresso e as pausas do motorista (jornada máxima '+X.cfg().maxH+' h). Ajuste e fixe no Planeador.</p>'+
    ds.map(espelhoDia).join('')+'</div>' }
/* organiza sozinho o dia seguinte de trabalho se ainda não houver plano (uma vez por sessão, só depois de os dados chegarem) */
/* dias com Mapa de entregas na SAP (ZSD_REMESSAS) cujo plano gravado é de outro mapa: refaz as viagens não fixas, uma vez por sessão */
function sincMapas(){ if(E.sincA || !X.podeEd() || !S.got_log_viagens || !S.got_log_sap) return; var dias=[];
  for(var i=0;i<=10;i++){ var d=X.addDias(A.today(), i), doc=A.get('log_viagens', d), sg=X.mapaSig(d); E.sincD=E.sincD||{}; if(sg && doc && doc.mapaSap!==sg && !E.sincD[d+sg]){ E.sincD[d+sg]=1; dias.push(d) } }
  if(!dias.length) return; E.sincA=1;
  setTimeout(async function(){ var ant=F.tpa; F.tpa='0'; try{ for(var i=0;i<dias.length;i++){ var r=await sugerirDia(dias[i], true);
      A.toast('Mapa de entregas da SAP de '+fdate(dias[i])+' atualizado: refiz o plano com '+r.n+' '+(r.n===1?'camião':'camiões')+' (as viagens fixas ficaram).') } }
    finally{ F.tpa=ant; E.sincA=0 } }, 700) }
function autoAmanha(){ var d=X.amanha(); if(E.autoA || !X.podeEd() || !S.got_log_viagens || !S.got_log_sap || A.get('log_viagens', d) || !X.sap().linhas.length) return; E.autoA=1; E.auto=E.auto||{}; E.auto[d]=1;
  setTimeout(async function(){ if(A.get('log_viagens', d)) return; var ant=F.tpa; F.tpa='0'; var r; try{ r=await sugerirDia(d, false) } finally{ F.tpa=ant }
    if(r&&r.n) A.toast('Já organizei o dia '+fdate(d)+': '+r.n+' '+(r.n>1?'camiões':'camião')+'. Veja o plano na Torre de controlo.') }, 600) }

/* ---------- Planeador ---------- */
function cartaoViagem(v, i, r, ed, CF){ var T=r.T, oc=Math.round(r.carga.area*100);
  return '<div class="tp-v'+(E.sel?' alvo':'')+'" data-v="'+v.id+'" style="--vc:'+X.corSer(i)+'"><div class="tp-vh"><b>'+esc(nomeV(v))+'</b>'+(v.longo?' <span class="pill mute">longo curso</span>':'')+
    (ed? '<select data-vt="'+v.id+'" aria-label="Camião">'+selOpts(CF.tipos.map(function(t){ return [t.id, t.nome] }), v.tipo)+'</select><label class="small">Saída <input type="time" data-vs="'+v.id+'" value="'+esc(v.saida||CF.saida)+'"></label>' : '<span class="small">'+esc(T.nome)+' · saída '+esc(v.saida||CF.saida)+'</span>')+
    '<span class="tp-sp"></span>'+(v.fix?'<span class="pill info">fixa</span>':'')+(ed? ib('fixa', v.fix?'Desafixar (a sugestão pode mexer)':'Fixar (a sugestão não mexe)', 'data-v="'+v.id+'"')+ib('carga','Ver a carga (2D / 3D)','data-v="'+v.id+'"')+ib('tira','Apagar a viagem','data-v="'+v.id+'" data-tudo="1"') : ib('carga','Ver a carga','data-v="'+v.id+'"'))+'</div>'+
    '<div class="tp-m"><span><b>'+pal(r.carga.pal)+'</b></span><span title="Ocupação do chão">'+oc+'% chão</span><span>'+fmt(r.carga.kg/1000,1)+' t</span><span>'+fmt(v.kmReal||r.km,0)+' km'+(v.kmReal?'':' (est.)')+'</span><span>'+hm(r.min)+' h</span><span>'+fmt(r.custo,0)+' €</span><span>'+fmt(r.co2,0)+' kg CO₂</span></div>'+
    '<div class="tp-oc"><i style="width:'+Math.min(100,oc)+'%;background:'+(oc>95?'var(--bad)':oc>=75?'var(--ok)':'var(--warn)')+'"></i></div>'+
    (r.viol.length? '<div class="tp-pills">'+r.viol.map(function(x){ return '<span class="pill '+(x.dura?'bad':'warn')+'">'+esc(x.t)+'</span>' }).join('')+'</div>' : '')+
    '<ol class="tp-tl">'+r.cargas.map(function(c){ return '<li class="cg"><span class="mono">'+hm(c.cheg)+'</span> Carga em <b>'+esc((X.local(c.local)||{}).curto||c.local)+'</b></li>' }).join('')+
      r.ent.map(function(e, j){ var np=e.s.linhas.filter(function(l){ return (v.linhas||[]).indexOf(l.id)>=0 }).reduce(function(t,l){ return t+(l.pal||0) },0), re=(v.real||{})[e.k];
        return '<li class="'+(e.tarde?'tarde':'')+'"><span class="mono">'+hm(e.cheg)+'</span> <b>'+esc(e.s.cli)+'</b> <span class="small muted">'+esc((e.s.ponto||{}).nome||'')+' · '+pal(np)+(e.jtxt?' · janela '+esc(e.jtxt):'')+(e.esp>5?' · espera '+Math.round(e.esp)+' min':'')+' · descarga '+Math.round(e.desc)+' min'+(e.aprendido?' (aprendido)':'')+'</span>'+
          (re? ' <span class="pill ok">real '+esc(re.cheg||'')+'–'+esc(re.saida||'')+'</span>' : '')+(e.marcacao?' <span class="pill info">marcar</span>':'')+
          (ed? '<span class="tp-acts">'+ib('sobe','Antes','data-v="'+v.id+'" data-k="'+esc(e.k)+'"', j===0)+ib('desce','Depois','data-v="'+v.id+'" data-k="'+esc(e.k)+'"', j===r.ent.length-1)+ib('real','Registar chegada e saída','data-v="'+v.id+'" data-k="'+esc(e.k)+'"')+ib('tira','Tirar da viagem','data-v="'+v.id+'" data-k="'+esc(e.k)+'"')+'</span>' : '')+'</li>' }).join('')+
      (r.ent.length? '<li class="fim"><span class="mono">'+hm(r.fim)+'</span> Fim da última descarga</li>'+(r.volta? '<li class="cg"><span class="mono">'+hm(r.volta.cheg)+'</span> Regresso a <b>'+esc((X.local(r.volta.local)||{}).curto||r.volta.local)+'</b> <span class="small muted">'+fmt(r.volta.km,0)+' km · jornada '+hm(r.min)+' h'+(r.pausas? ' com '+r.pausas+' pausa'+(r.pausas>1?'s':'')+' de 45 min' : '')+'</span></li>' : '') : '<li class="muted small">Arraste para aqui locais ou linhas.</li>')+'</ol></div>' }
function planeador(){ var d=X.dia(), p=X.docDia(d), ctx=X.contexto(d,p), ed=X.podeEd(), q=X.nrm(fv('tpq','')), CF=ctx.CF;
  var naV={}; p.viagens.forEach(function(v,i){ (v.linhas||[]).forEach(function(id){ naV[id]=i }) });
  var livres=Object.keys(ctx.st).map(function(k){ var s=ctx.st[k]; return Object.assign({}, s, {lv:s.linhas.filter(function(l){ return naV[l.id]==null })}) }).filter(function(s){ return s.lv.length && (!q || X.nrm(s.cli+' '+(s.ponto&&s.ponto.nome||'')+' '+s.lv.map(function(l){ return l.desc+' '+l.enc }).join(' ')).indexOf(q)>=0) })
    .sort(function(a,b){ return (a.lv.some(function(l){ return l.atrasada })?0:1)-(b.lv.some(function(l){ return l.atrasada })?0:1) || b.lv.length-a.lv.length });
  var totPal=0; livres.forEach(function(s){ s.lv.forEach(function(l){ totPal+=l.pal||0 }) });
  var sims=p.viagens.map(function(v){ return X.simular(v, ctx) }), selTxt=E.sel? (E.sel.t==='st'? (ctx.st[E.sel.id]||{}).cli : 'uma linha') : '';
  var pool='<div class="panel tp-pool"><div class="ph"><h2>Por planear</h2><span class="small muted">'+livres.length+' locais · '+pal(totPal)+'</span></div>'+
    (livres.length? livres.map(function(s){ var np=s.lv.reduce(function(t,l){ return t+(l.pal||0) },0), at=s.lv.some(function(l){ return l.atrasada }), trs=X.transporteSap(s.cli), ab=E.abre[s.key], sel=E.sel&&E.sel.t==='st'&&E.sel.id===s.key;
      return '<div class="tp-st'+(sel?' on':'')+'" draggable="'+ed+'" data-st="'+esc(s.key)+'"><div class="tp-sth"><b>'+esc(s.cli)+'</b><span class="mono small">'+pal(np)+'</span></div>'+
        '<div class="small muted">'+(s.ponto? esc(s.ponto.nome||'')+(s.ponto.lat==null?' · <span class="pill warn">sem localização</span>':'') : '<span class="pill bad">sem local de entrega</span>')+'</div>'+
        (ed&&s.ponto&&X.pontos(s.cli).length>1? '<label class="small tp-lp">Recebedor <select data-sp="'+esc(s.key)+'">'+selOpts(X.pontos(s.cli).map(function(x){ return [x.id, x.nome+(x.rec?' ('+x.rec+')':'')] }), s.ponto.id)+'</select></label>' : '')+
        '<div class="tp-pills">'+(at?'<span class="pill bad">atrasada</span>':'')+(trs?'<span class="pill info" title="Transporte na SAP (ZSD_REMESSAS)">SAP '+esc(trs)+'</span>':'')+(s.regra&&s.regra.marcacao?'<span class="pill info">marcação</span>':'')+
          (s.ponto&&s.ponto.janelas?'<span class="pill mute" title="'+esc(X.janelasTxt(X.janelas(s.ponto.janelas)))+'">'+esc(String(s.ponto.janelas).slice(0,24))+'</span>':'')+
          '<button type="button" class="lnk small" data-abre="'+esc(s.key)+'">'+(ab?'fechar':s.lv.length+' linha'+(s.lv.length>1?'s':''))+'</button></div>'+
        (ab? '<div class="tp-lns">'+s.lv.map(function(l){ return '<div class="tp-ln" draggable="'+ed+'" data-ln="'+esc(l.id)+'"><span class="mono small">'+esc(l.transf?'':l.enc)+(l.parte?' · parte '+l.parte:'')+'</span> '+esc(l.desc||'')+
          '<div class="small muted">'+fmt(l.q,0)+' uds · '+pal(l.pal)+(l.resto?' (com resto)':'')+' · '+esc(fdate(l.d))+(l.lote?' · lote '+esc(l.lote):'')+(l.rem?' · remessa '+esc(l.rem):'')+'</div>'+
          (ed&&!l.transf? '<label class="small">Origem <select data-org="'+esc(l.id)+'">'+selOpts(CF.locais.map(function(x){ return [x.id, x.curto] }), l.org)+'</select></label>' : '')+'</div>' }).join('')+'</div>' : '')+'</div>' }).join('')
    : '<p class="muted small">'+(X.sap().linhas.length? 'Tudo planeado para este dia.' : 'Sem dados da SAP. O PC com a tarefa «FLOW - logistica SAP» envia-os de hora a hora.')+'</p>')+'</div>';
  var viagens=p.viagens.map(function(v,i){ return cartaoViagem(v, i, sims[i], ed, CF) }).join('');
  var tot=sims.reduce(function(t,r){ t.pal+=r.carga.pal; t.km+=r.km; t.c+=r.custo; t.oc+=r.carga.area; return t },{pal:0,km:0,c:0,oc:0});
  return A.kpis([{v:p.viagens.length,l:'Viagens'},{v:fmt(tot.pal,0),l:'Paletes planeadas'},{v:fmt(totPal,0),l:'Paletes por planear',cls:totPal?'warn':''},{v:p.viagens.length?fmt(tot.oc/p.viagens.length*100,0)+'%':'–',l:'Ocupação média do chão'},{v:fmt(tot.km,0),l:'Km (estimados)'},{v:fmt(tot.c,0)+' €',l:'Custo estimado'}])+
    '<div class="filters"><input type="date" data-f="tpd" value="'+esc(d)+'" aria-label="Dia"><select data-f="tpa" aria-label="Antecipar">'+selOpts([['0','Só entregas deste dia'],['1','+ 1 dia à frente'],['2','+ 2 dias'],['3','+ 3 dias'],['5','+ 5 dias']], fv('tpa','0'))+'</select>'+
      '<select data-f="tpr" aria-label="Atrasadas">'+selOpts([['1','Com as atrasadas'],['0','Sem as atrasadas']], fv('tpr','0'))+'</select><input type="search" data-f="tpq" value="'+esc(fv('tpq',''))+'" placeholder="Procurar cliente, artigo, encomenda…">'+
      (ed&&semLocal().length? '<button class="btn" id="tpGeo"'+(E.geoP?' disabled':'')+'>'+(E.geoP? esc(E.geoP) : 'Localizar '+semLocal().length+' locais de entrega')+'</button>' : '')+
      (ed? '<button class="btn primary" id="tpSug">Sugerir viagens</button><button class="btn" id="tp5d">Sugerir os próximos 5 dias</button><button class="btn" id="tpRef">Refazer as não fixas</button><button class="btn" id="tpNova">+ Viagem</button>' : '')+
      '<button class="btn" id="tpOsrm">Rotas por estrada</button>'+(ed?'<button class="btn" id="tpMapa">Passar ao Mapa de entregas</button>':'')+'<span class="small muted" id="tpSt" aria-live="polite"></span></div>'+
    (E.sel? '<div class="banner">Escolhido: <b>'+esc(selTxt||'')+'</b>. Toque numa viagem para o pôr lá, ou em «+ Viagem». <button class="btn sm" id="tpSelX">Cancelar</button></div>' : '')+
    '<div class="tp-plan">'+pool+'<div class="panel tp-mapw"><div id="tpMap" class="tp-map" aria-label="Mapa das viagens"></div><p class="small muted" style="margin:6px 0 0">Etiquetas escuras: armazéns. Números: entregas de cada viagem (cor da viagem). Cinzento: por planear. Tracejado = estimativa; «Rotas por estrada» desenha o caminho real.</p></div>'+
    '<div class="tp-vs">'+(viagens||'<div class="panel empty">Ainda sem viagens. '+(ed?'Carregue em «Sugerir viagens» ou arraste locais para «+ Viagem».':'')+'</div>')+'</div></div>' }
async function mapaPlano(){ var el=$('tpMap'); if(!el) return; try{ await loadL() }catch(e){ el.innerHTML='<p class="muted small">Sem mapa (sem internet?).</p>'; return } if(!$('tpMap')) return;
  var d=X.dia(), p=X.docDia(d), ctx=X.contexto(d,p), b=[], cor={};
  var sig=JSON.stringify([d, p.viagens, Object.keys(E.geo), Object.keys(ctx.st).map(function(k){ var s=ctx.st[k]; return [k, s.ponto&&s.ponto.lat, s.ponto&&s.ponto.lon, s.linhas.length] }), ctx.CF.locais]);
  el=mapaGuardado('tpMap', sig); if(!el||el==='mesmo') return; if(E.mapas.dPlano!==d){ E.mv=null; E.mapas.dPlano=d }
  var m=L.map(el), grp={}, liv=L.layerGroup().addTo(m); E.mapas.tpMap={sig:sig, el:el, m:m, grp:grp, liv:liv};
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18, attribution:'© OpenStreetMap'}).addTo(m);
  ctx.CF.locais.forEach(function(l){ b.push([l.lat,l.lon]); L.marker([l.lat,l.lon],{icon:L.divIcon({className:'', html:'<div class="tp-pinL">'+esc(l.curto)+'</div>', iconSize:[44,22], iconAnchor:[22,11]})}).addTo(m).bindPopup('<b>'+esc(l.nome)+'</b>'+(l.aprox?'<br><i>Posição aproximada: corrija em Fluxos</i>':'')) });
  p.viagens.forEach(function(v,i){ var r=X.simular(v, ctx), c=X.corHex(i), pts=[], g=L.layerGroup().addTo(m); grp[v.id]={g:g, b:pts};
    r.orgs.forEach(function(o){ var Lc=X.local(o); if(Lc) pts.push([Lc.lat,Lc.lon]) });
    r.ent.forEach(function(e, j){ cor[e.k]=i; var pt=e.s.ponto; if(!pt||pt.lat==null) return; pts.push([pt.lat,pt.lon]); b.push([pt.lat,pt.lon]);
      L.marker([pt.lat,pt.lon],{icon:L.divIcon({className:'', html:'<div class="tp-pin" style="background:'+c+'">'+(j+1)+'</div>', iconSize:[24,24], iconAnchor:[12,12]})}).addTo(g).bindPopup('<b>'+esc(nomeV(v))+' · '+(j+1)+'. '+esc(e.s.cli)+'</b><br>'+hm(e.cheg)+' · '+esc(pt.nome||'')) });
    if(E.geo[v.id]) L.geoJSON(E.geo[v.id],{style:{color:c, weight:4, opacity:.85}}).addTo(g); else if(pts.length>1) L.polyline(pts,{color:c, weight:3, opacity:.8, dashArray:'6 6'}).addTo(g) });
  var naV={}; p.viagens.forEach(function(v){ (v.linhas||[]).forEach(function(id){ naV[id]=1 }) });
  Object.keys(ctx.st).forEach(function(k){ var s=ctx.st[k], pt=s.ponto; if(!pt||pt.lat==null||cor[k]!=null) return; var lv=s.linhas.filter(function(l){ return !naV[l.id] }); if(!lv.length) return; b.push([pt.lat,pt.lon]);
    var np=lv.reduce(function(t,l){ return t+(l.pal||0) },0), mk=L.circleMarker([pt.lat,pt.lon],{radius:Math.min(16,5+Math.sqrt(np)*1.6), color:'#5a6771', weight:2, fillColor:'#8b979e', fillOpacity:.55}).addTo(liv);
    mk.bindPopup('<b>'+esc(s.cli)+'</b><br>'+pal(np)+' por planear'+(X.podeEd()? '<br><button class="btn sm" data-escolhe="1">Escolher para pôr numa viagem</button>' : ''));
    mk.on('popupopen',function(ev){ var bt=ev.popup.getElement().querySelector('[data-escolhe]'); if(bt) bt.onclick=function(){ E.sel={t:'st', id:k}; A.render() } }) });
  if(E.mv) m.setView(E.mv.c, E.mv.z); else if(b.length) m.fitBounds(b,{padding:[20,20], maxZoom:11}); else m.setView([41.08,-8.58], 9);
  m.on('moveend', function(){ if(!E.foco) E.mv={c:m.getCenter(), z:m.getZoom()} }); setTimeout(function(){ m.invalidateSize() },120) }
/* cursor (ou toque) num cartão de camião: o mapa mostra só a trajetória desse camião; ao sair, volta tudo */
function focoMapa(vid){ var c=E.mapas.tpMap; if(!c||!c.grp||(E.foco||null)===(vid||null)) return; var m=c.m;
  if(vid && c.grp[vid]){ if(!E.foco) E.antes={c:m.getCenter(), z:m.getZoom()}; E.foco=vid;
    Object.keys(c.grp).forEach(function(k){ if(k===vid) c.grp[k].g.addTo(m); else m.removeLayer(c.grp[k].g) }); m.removeLayer(c.liv);
    if(c.grp[vid].b.length) m.fitBounds(c.grp[vid].b,{padding:[30,30], maxZoom:12}) }
  else { E.foco=null; Object.keys(c.grp).forEach(function(k){ c.grp[k].g.addTo(m) }); c.liv.addTo(m); if(E.antes) m.setView(E.antes.c, E.antes.z); E.antes=null } }
function registarReal(vid, k){ var p=X.docDia(), v=p.viagens.filter(function(x){ return x.id===vid })[0]; if(!v) return; var re=(v.real||{})[k]||{};
  A.openForm({title:'Registar chegada e saída', intro:'O tempo de descarga real de cada local ensina o FLOW: com 3 registos passa a usar a mediana em vez do valor por omissão.', values:re,
    fields:[{k:'cheg',l:'Chegada (hh:mm)',ph:'09:15'},{k:'saida',l:'Saída (hh:mm)',ph:'09:55'},{k:'obs',l:'Observações',t:'textarea',rows:2}],
    validate:function(x){ if(x.cheg && X.minDe(x.cheg)==null) return 'Chegada em hh:mm.'; if(x.saida && X.minDe(x.saida)==null) return 'Saída em hh:mm.' },
    submit:function(x){ return X.mudar(function(q){ var y=q.viagens.filter(function(z){ return z.id===vid })[0]; if(!y) return false; y.real=y.real||{}; y.real[k]={cheg:x.cheg||'', saida:x.saida||'', obs:x.obs||'', por:S.names[S.uid]||'', em:A.nowIso()} }) }}) }

/* ---------- Carga 2D / 3D ---------- */
function carga(){ var d=X.dia(), p=X.docDia(d), ctx=X.contexto(d,p);
  if(!p.viagens.length) return '<div class="filters"><input type="date" data-f="tpd" value="'+esc(d)+'" aria-label="Dia"></div><div class="panel empty">Sem viagens neste dia. Planeie primeiro no separador Planeador.</div>';
  var vid=E.carga&&p.viagens.some(function(v){ return v.id===E.carga })? E.carga : p.viagens[0].id, vi=p.viagens.findIndex(function(v){ return v.id===vid }), v=p.viagens[vi], r=X.simular(v, ctx), g=r.plan, T=g.T, ed=X.podeEd();
  var nomeSt={}; r.ent.forEach(function(e,i){ nomeSt[i]=(i+1)+'. '+e.s.cli });
  var sc=900/T.L, W=T.L*sc, H=T.W*sc;
  var rects=g.pos.concat(g.fora).map(function(s){ var c=corHexSafe(s.si), mal=g.fora.indexOf(s)>=0 || g.col.some(function(cc){ return cc.indexOf(s.key)>=0 });
    var sis=[]; s.n.forEach(function(u){ if(sis.indexOf(u.si)<0) sis.push(u.si) });
    /* pilha com clientes diferentes (grupagem): uma faixa com a cor de cada cliente */
    var fx=sis.length>1? sis.map(function(si,k){ var hh=(s.dy*sc-1)/sis.length; return '<rect y="'+(k*hh)+'" width="'+(s.dx*sc-1)+'" height="'+hh+'" fill="'+corHexSafe(si)+'" fill-opacity=".85"/>' }).join('')+'<rect width="'+(s.dx*sc-1)+'" height="'+(s.dy*sc-1)+'" rx="3" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="4 3"/>' : '';
    return '<g class="tp-pal'+(mal?' mal':'')+'" data-pk="'+esc(s.key)+'" transform="translate('+(s.x*sc)+','+(s.y*sc)+')">'+(fx || '<rect width="'+(s.dx*sc-1)+'" height="'+(s.dy*sc-1)+'" rx="3" fill="'+c+'" fill-opacity="'+(s.n.every(function(u){ return u.resto })?'.45':'.85')+'"/>')+
      '<text x="5" y="14" font-size="11" fill="#fff" font-weight="600">'+sis.map(function(x){ return x+1 }).join('+')+'</text><text x="5" y="'+(s.dy*sc-6)+'" font-size="10" fill="#fff">'+s.n.length+'×'+(s.n.some(function(u){ return u.resto })?' R':'')+' '+s.h+'cm</text><title>'+esc(sis.map(function(x){ return nomeSt[x]||'' }).join(' + ')+' · '+s.n.length+' nível(eis) · '+s.h+' cm · '+fmt(s.kg,0)+' kg')+'</title></g>' }).join('');
  var leg=r.ent.map(function(e,i){ return '<span class="tp-lg"><i style="background:'+corHexSafe(i)+'"></i>'+esc((i+1)+'. '+e.s.cli)+'</span>' }).join('');
  var cgp=Math.round(g.cg*100);
  return '<div class="filters"><input type="date" data-f="tpd" value="'+esc(d)+'" aria-label="Dia"><select id="tpCv" aria-label="Viagem">'+selOpts(p.viagens.map(function(x){ return [x.id, nomeV(x)+' · '+X.tipo(x.tipo).nome] }), vid)+'</select>'+
      (ed? '<button class="btn" id="tpRot" disabled>Rodar a escolhida</button><button class="btn" id="tpRep">Repor a sugestão</button>' : '')+'<button class="btn primary" id="tp3d">Ver em 3D</button><span class="small muted" id="tpSt"></span></div>'+
    A.kpis([{v:pal(g.pal),l:'Paletes'},{v:g.pos.length,l:'Pilhas no chão'},{v:Math.round(g.area*100)+'%',l:'Chão ocupado'},{v:Math.round(g.vol*100)+'%',l:'Volume ocupado'},{v:fmt(g.kg,0)+' kg',l:'Peso',s:'máx. '+fmt(T.kg,0)+' kg',cls:g.kg>T.kg?'bad':''},
      {v:cgp+'%',l:'Centro de gravidade',s:'da frente para trás (ideal 35–60%)',cls:g.kg&&(cgp<30||cgp>65)?'warn':''}])+
    (g.fora.length||g.col.length? '<div class="banner">'+(g.fora.length? g.fora.length+' pilha(s) fora da caixa. ' : '')+(g.col.length? g.col.length+' sobreposição(ões). ' : '')+'Arraste para um sítio livre, rode, ou escolha um camião maior.</div>' : '')+
    '<div class="panel"><div class="ph"><h2>'+esc(T.nome)+' · '+T.L+'×'+T.W+'×'+T.H+' cm</h2><span class="small muted">vista de cima · frente (cabine) à esquerda · a última entrega vai à frente</span></div>'+
      '<div class="tp-cx"><svg id="tpSvg" viewBox="-30 -4 '+(W+34)+' '+(H+8)+'" class="tp-svg" data-sc="'+sc+'" data-l="'+T.L+'" data-w="'+T.W+'"><rect x="-30" y="0" width="26" height="'+H+'" rx="6" fill="var(--surface-2)" stroke="var(--line)"/><text x="-17" y="'+(H/2)+'" font-size="10" text-anchor="middle" fill="var(--muted)" transform="rotate(-90 -17 '+(H/2)+')">cabine</text>'+
        '<rect x="0" y="0" width="'+W+'" height="'+H+'" fill="var(--surface)" stroke="var(--fg)" stroke-width="1.5"/>'+rects+'</svg></div>'+
      '<div class="tp-lgs">'+leg+'</div><p class="small muted" style="margin:6px 0 0">'+(ed?'Arraste as pilhas para testar outra arrumação (fica guardada na viagem); toque numa e use «Rodar a escolhida». ':'')+'Cada cliente tem a sua cor; pilhas às faixas tracejadas juntam restos de clientes diferentes (grupagem). Pilhas claras = só restos. «2×» = 2 níveis, «R» = tem resto. Empilhar: no máximo '+ctx.CF.empilhar+' níveis; restos até '+ctx.CF.niveisRestos+' se couberem em altura.</p></div>'+
    '<div class="panel" id="tp3w" hidden><div class="ph"><h2>Vista 3D</h2><span class="small muted">arraste para rodar · roda do rato para aproximar</span></div><div id="tp3" class="tp-3d"></div></div>' }
function corHexSafe(i){ var v=X.corHex(i%8); return /^#/.test(v)? v : '#2a78d6' }
function bindCarga(){ var svg=$('tpSvg'); if(!svg) return; var d=X.dia(), p=X.docDia(d), vid=$('tpCv').value, v=p.viagens.filter(function(x){ return x.id===vid })[0], ctx=X.contexto(d,p), sim=X.simular(v, ctx), g=sim.plan, sc=+svg.dataset.sc, sel=null;
  $('tpCv').onchange=function(){ E.carga=this.value; A.render() };
  var todas=g.pos.concat(g.fora);
  var gravar=function(fn){ return X.mudar(function(q){ var y=q.viagens.filter(function(z){ return z.id===vid })[0]; if(!y) return false; y.layout=y.layout||{};
    /* a primeira mudança manual guarda a posição de todas as pilhas (as outras não saltam) */
    todas.forEach(function(s){ if(!y.layout[s.key]) y.layout[s.key]={x:s.x, y:s.y, r:!!s.r} }); fn(y.layout) }) };
  if($('tpRep')) $('tpRep').onclick=function(){ X.mudar(function(q){ var y=q.viagens.filter(function(z){ return z.id===vid })[0]; if(!y||!y.layout) return false; delete y.layout }) };
  if($('tpRot')) $('tpRot').onclick=function(){ if(!sel) return; var k=sel; gravar(function(Lo){ Lo[k].r=!Lo[k].r }) };
  var sig3=JSON.stringify([vid, g.T, g.pos.map(function(s){ return [s.x, s.y, s.dx, s.dy, s.si, s.n.map(function(u){ return [u.h, u.resto] })] })]);
  $('tp3d').onclick=function(){ E.v3={vid:vid, sig:null}; $('tp3w').hidden=false; ver3d(g, sig3) };
  /* a página redesenhou-se (outros gravaram dados): manter o 3D aberto; só se refaz se a carga mudou */
  if(E.v3 && E.v3.vid===vid){ if(E.v3.sig===sig3 && E.v3.panel && !E.v3.panel.querySelector('[data-morto]')){ $('tp3w').replaceWith(E.v3.panel) } else { $('tp3w').hidden=false; ver3d(g, sig3) } } else E.v3=null;
  if(!X.podeEd()) return;
  svg.querySelectorAll('[data-pk]').forEach(function(el){ el.style.cursor='grab';
    el.addEventListener('pointerdown', function(ev){ ev.preventDefault(); sel=el.dataset.pk; svg.querySelectorAll('.tp-pal').forEach(function(x){ x.classList.toggle('sel', x===el) }); if($('tpRot')) $('tpRot').disabled=false;
      var pt=svg.createSVGPoint(), M=svg.getScreenCTM().inverse(), s=todas.filter(function(x){ return x.key===sel })[0], ox=s.x, oy=s.y, sx=ev.clientX, sy=ev.clientY, moveu=false;
      el.setPointerCapture(ev.pointerId);
      var mv=function(e2){ pt.x=e2.clientX; pt.y=e2.clientY; var a=pt.matrixTransform(M); pt.x=sx; pt.y=sy; var b=pt.matrixTransform(M);
        var nx=Math.round((ox+(a.x-b.x)/sc)/5)*5, ny=Math.round((oy+(a.y-b.y)/sc)/5)*5; nx=Math.max(0, Math.min(+svg.dataset.l-s.dx, nx)); ny=Math.max(0, Math.min(+svg.dataset.w-s.dy, ny));
        if(nx!==s.x||ny!==s.y) moveu=true; s.x=nx; s.y=ny; el.setAttribute('transform','translate('+(nx*sc)+','+(ny*sc)+')') };
      var up=function(){ el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); if(moveu){ var k=sel, x=s.x, y=s.y; gravar(function(Lo){ Lo[k].x=x; Lo[k].y=y }) } };
      el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up) }) }) }
async function ver3d(g, sig){ var box=$('tp3'); if(!box) return; box.innerHTML='<p class="muted small">A carregar o 3D…</p>';
  try{ await load3() }catch(e){ box.innerHTML='<p class="muted small">Não foi possível carregar o 3D (sem internet?).</p>'; return }
  box=$('tp3'); if(!box) return;
  try{ desenha3d(box, g); E.v3={vid:E.v3&&E.v3.vid, sig:sig, panel:$('tp3w')} }catch(e){ console.error('FLOW: 3D', e); E.v3=null; box.innerHTML='<p class="muted small">Este computador não conseguiu desenhar o 3D (WebGL desligado ou sem placa gráfica). A vista 2D mostra a mesma arrumação.</p>' } }
function desenha3d(box, g){ box.innerHTML=''; var T=g.T, w=box.clientWidth||800, h=420, sc=new THREE.Scene(); sc.background=new THREE.Color(0xf3f5f3);
  var cam=new THREE.PerspectiveCamera(40, w/h, 1, 10000); cam.position.set(T.L*0.9, T.H*2.4, T.W*2.6);
  var rd=new THREE.WebGLRenderer({antialias:true}); rd.setSize(w,h); rd.setPixelRatio(Math.min(2, window.devicePixelRatio||1)); box.appendChild(rd.domElement);
  sc.add(new THREE.AmbientLight(0xffffff, .75)); var lz=new THREE.DirectionalLight(0xffffff, .55); lz.position.set(400, 900, 600); sc.add(lz);
  var grp=new THREE.Group(); grp.position.set(-T.L/2, 0, -T.W/2); sc.add(grp);
  var caixa=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(T.L, T.H, T.W)), new THREE.LineBasicMaterial({color:0x14212b})); caixa.position.set(T.L/2, T.H/2, T.W/2); grp.add(caixa);
  var chao=new THREE.Mesh(new THREE.PlaneGeometry(T.L, T.W), new THREE.MeshLambertMaterial({color:0xdde3df})); chao.rotation.x=-Math.PI/2; chao.position.set(T.L/2, 0, T.W/2); grp.add(chao);
  var cab=new THREE.Mesh(new THREE.BoxGeometry(40, T.H*0.9, T.W), new THREE.MeshLambertMaterial({color:0x8b979e})); cab.position.set(-24, T.H*0.45, T.W/2); grp.add(cab);
  g.pos.forEach(function(s){ var y=0;
    s.n.forEach(function(u){ var cor=new THREE.Color(corHexSafe(u.si)), bx=new THREE.Mesh(new THREE.BoxGeometry(s.dx-2, u.h-2, s.dy-2), new THREE.MeshLambertMaterial({color:cor, transparent:u.resto, opacity:u.resto? .6 : 1}));
      bx.position.set(s.x+s.dx/2, y+u.h/2, s.y+s.dy/2); grp.add(bx);
      var ed=new THREE.LineSegments(new THREE.EdgesGeometry(bx.geometry), new THREE.LineBasicMaterial({color:0xffffff})); ed.position.copy(bx.position); grp.add(ed); y+=u.h }) });
  var ctl=new THREE.OrbitControls(cam, rd.domElement); ctl.target.set(0, T.H/3, 0); ctl.update();
  var fora=0; (function anim(){ if(!document.body.contains(rd.domElement)){ if(++fora>3){ rd.dispose(); box.dataset.morto='1'; return } } else fora=0; requestAnimationFrame(anim); rd.render(sc, cam) })() }

/* ---------- Fluxos entre armazéns ---------- */
function fluxos(){ var d=X.dia(), p=X.docDia(d), ctx=X.contexto(d,p), CF=ctx.CF, ed=X.podeEd();
  var porOrg={}; Object.keys(ctx.L).forEach(function(id){ var l=ctx.L[id]; porOrg[l.org]=(porOrg[l.org]||0)+(l.pal||0) });
  var cen=E.cen&&E.cen.d===d? E.cen : null;
  return '<div class="filters"><input type="date" data-f="tpd" value="'+esc(d)+'" aria-label="Dia">'+(ed?'<button class="btn primary" id="tpCen">Comparar cenários</button>':'')+'<span class="small muted" id="tpSt"></span></div>'+
    '<div class="tp-nos">'+CF.locais.map(function(l){ return '<div class="tp-no'+(E.no===l.id?' on':'')+'" draggable="'+ed+'" data-no="'+l.id+'"><b>'+esc(l.curto)+'</b><span class="small muted">'+esc(l.nome)+'</span><span class="mono">'+pal(porOrg[l.id]||0)+' a sair</span>'+(l.aprox?'<span class="pill warn">posição a confirmar</span>':'')+'</div>' }).join('')+'</div>'+
    '<p class="small muted">'+(ed?'Arraste um armazém para cima de outro (ou toque num e depois noutro) para criar uma transferência: GLP → PTG, Aguda → GLP… A origem de cada linha muda-se no Planeador; a de cada cliente, em Regras. ':'')+'No mapa, arraste os armazéns para a posição certa.</p>'+
    '<div class="panel"><h2>Transferências de '+esc(fdate(d))+'</h2>'+((p.transf||[]).length? '<ul class="tp-lst">'+p.transf.map(function(t){ return '<li><b>'+esc((X.local(t.de)||{}).curto||t.de)+' → '+esc((X.local(t.para)||{}).curto||t.para)+'</b> · '+pal(t.pal)+(t.obs?' · '+esc(t.obs):'')+(ed?' <button class="btn sm ghost" data-trx="'+t.id+'">Tirar</button>':'')+'</li>' }).join('')+'</ul>' : '<p class="muted small">Sem transferências. Entram no Planeador como entregas ao armazém de destino.</p>')+'</div>'+
    (cen? '<div class="panel"><h2>Cenários para '+esc(fdate(d))+'</h2>'+A.table(cen.r.map(function(x,i){ return Object.assign({id:'c'+i},x) }),[{l:'Cenário',v:function(x){ return '<b>'+esc(x.n)+'</b>' }},{l:'Viagens',n:1,v:function(x){ return x.v }},{l:'Km',n:1,v:function(x){ return fmt(x.km,0) }},{l:'Custo',n:1,v:function(x){ return fmt(x.c,0)+' €' }},{l:'CO₂',n:1,v:function(x){ return fmt(x.co2,0)+' kg' }},{l:'Ocupação',n:1,v:function(x){ return fmt(x.oc,0)+'%' }}])+'<p class="small muted">Cada cenário é planeado do zero pelo otimizador, com as mesmas regras. Serve para decidir de onde sai a carga; não muda o plano.</p></div>' : '')+
    '<div class="panel"><div id="tpFlx" class="tp-map tall"></div></div>' }
async function mapaFluxos(){ var el=$('tpFlx'); if(!el) return; try{ await loadL() }catch(e){ return } if(!$('tpFlx')) return;
  var d=X.dia(), p=X.docDia(d), ctx=X.contexto(d,p), CF=ctx.CF, b=[], ed=X.podeEd();
  var sig=JSON.stringify([d, CF.locais, Object.keys(ctx.L).map(function(id){ var l=ctx.L[id]; return [id, l.org, l.pal, l.ponto&&l.ponto.lat, l.ponto&&l.ponto.lon] })]);
  el=mapaGuardado('tpFlx', sig); if(!el||el==='mesmo') return; var m=L.map(el); E.mapas.tpFlx={sig:sig, el:el, m:m};
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18, attribution:'© OpenStreetMap'}).addTo(m);
  var agg={}; Object.keys(ctx.L).forEach(function(id){ var l=ctx.L[id], pt=l.ponto; if(!pt||pt.lat==null) return; var k=l.org+'|'+(+pt.lat).toFixed(3)+','+(+pt.lon).toFixed(3); (agg[k]=agg[k]||{o:l.org, pt:pt, cli:l.cli, pal:0}).pal+=l.pal||0 });
  Object.keys(agg).forEach(function(k){ var a=agg[k], o=X.local(a.o); if(!o) return; b.push([a.pt.lat,a.pt.lon]);
    L.polyline([[o.lat,o.lon],[a.pt.lat,a.pt.lon]],{color:a.o==='GLP'?corHexSafe(0):a.o==='PTG'?corHexSafe(2):corHexSafe(1), weight:Math.min(10,1+Math.sqrt(a.pal)), opacity:.55}).addTo(m).bindPopup(esc(o.curto)+' → '+esc(a.cli)+': '+pal(a.pal));
    L.circleMarker([a.pt.lat,a.pt.lon],{radius:4, color:'#14212b', weight:1, fillOpacity:.7}).addTo(m) });
  CF.locais.forEach(function(l){ b.push([l.lat,l.lon]); var mk=L.marker([l.lat,l.lon],{draggable:ed, icon:L.divIcon({className:'', html:'<div class="tp-pinL">'+esc(l.curto)+'</div>', iconSize:[44,22], iconAnchor:[22,11]})}).addTo(m);
    if(ed) mk.on('dragend', function(){ var q=mk.getLatLng(); guardarLocal(l.id, {lat:+q.lat.toFixed(6), lon:+q.lng.toFixed(6), aprox:false}) }) });
  if(b.length) m.fitBounds(b,{padding:[20,20], maxZoom:11}); setTimeout(function(){ m.invalidateSize() },120) }
function guardarLocal(id, o){ var c=A.cfg('logFrota')||{}, ls=(c.locais||[]).filter(function(x){ return x.id!==id }), base=X.local(id)||{};
  ls.push(Object.assign({}, base, o)); return A.put('config','logFrota', Object.assign({}, A.clean(c), {locais:ls})).then(function(){ A.toast('Posição de '+(base.curto||id)+' guardada.') }) }
function transfForm(de, para){ if(de===para) return; A.openForm({title:'Transferência '+((X.local(de)||{}).curto||de)+' → '+((X.local(para)||{}).curto||para), values:{pal:10},
  fields:[{k:'pal',l:'Paletes',t:'number',req:1},{k:'obs',l:'O quê / observações',ph:'Ex.: completar carga da Lactogal'}],
  submit:function(x){ return X.mudar(function(p){ p.transf=(p.transf||[]).concat([{id:X.uid(), de:de, para:para, pal:+x.pal||1, obs:x.obs||''}]) }) }}) }
async function cenarios(){ var d=X.dia(), p=X.docDia(d), base=X.contexto(d,p), out=[];
  var corre=function(nome, org){ var q=JSON.parse(JSON.stringify(p)); q.viagens=[]; if(org){ q.origem={}; Object.keys(base.L).forEach(function(id){ if(!base.L[id].transf) q.origem[id]=org }) }
    var ctx=X.contexto(d,q), r=X.sugerir(ctx, Object.keys(ctx.st)), t={n:nome, v:r.viagens.length, km:0, c:0, co2:0, oc:0};
    r.viagens.forEach(function(v){ var s=X.simular(v, ctx); t.km+=s.km; t.c+=s.custo; t.co2+=s.co2; t.oc+=s.carga.area*100 }); t.oc=r.viagens.length? t.oc/r.viagens.length : 0; out.push(t) };
  X.aviso('A comparar…'); await new Promise(function(r){ setTimeout(r,30) });
  corre('Origens atuais', null); corre('Tudo a sair da PTG Pedroso', 'PTG'); corre('Tudo a sair da Graphicsleader', 'GLP');
  E.cen={d:d, r:out}; X.aviso(''); A.render() }

/* ---------- Regras dos clientes ---------- */
function regras(){ var sp=X.sap(), hoje=A.today(), q=X.nrm(fv('tprq','')), clis={};
  sp.linhas.forEach(function(l){ if(l.d>X.addDias(hoje,30)) return; var c=clis[l.cli]=clis[l.cli]||{cli:l.cli, pal:0, n:0}; c.pal+=l.pal||0; c.n++ });
  A.list('log_regras').forEach(function(r){ if(r.cliente && !clis[r.cliente]) clis[r.cliente]={cli:r.cliente, pal:0, n:0} });
  var rows=Object.keys(clis).map(function(k){ return clis[k] }).filter(function(c){ return !q || X.nrm(c.cli).indexOf(q)>=0 }).sort(function(a,b){ return b.pal-a.pal }).map(function(c){ return Object.assign({id:c.cli}, c) });
  return '<div class="filters"><input type="search" data-f="tprq" value="'+esc(fv('tprq',''))+'" placeholder="Procurar cliente…"><span class="small muted">Clientes com entregas nos próximos 30 dias e os que já têm regras. Toque num cliente para definir locais, horários e restrições.</span></div>'+
    A.table(rows,[{l:'Cliente',v:function(c){ return '<b>'+esc(c.cli)+'</b>' }},{l:'Paletes (30 dias)',n:1,v:function(c){ return fmt(c.pal,0) }},
      {l:'Locais de entrega',v:function(c){ var ps=X.pontos(c.cli); if(!ps.length) return '<span class="pill bad">sem local</span>'; return ps.map(function(p){ return esc(p.nome||'')+(p.armazem?' · '+esc(p.armazem):'')+(p.lat==null?' <span class="pill warn">sem localização</span>':'')+(p.auto?' <span class="pill mute">da SAP</span>':'') }).join('<br>') }},
      {l:'Horário',v:function(c){ return X.pontos(c.cli).map(function(p){ return '<span class="small">'+esc(p.janelas||'sem restrição')+(p.janelaDura?' <b>(obrigatório)</b>':'')+'</span>' }).join('<br>') }},
      {l:'Restrições',v:function(c){ var r=X.regra(c.cli)||{}, o=[]; if((r.veiculos||[]).length) o.push('só '+r.veiculos.map(function(t){ return X.tipo(t).nome }).join(', ')); if(r.empilhar) o.push('empilhar até '+r.empilhar); if(r.marcacao) o.push('marcação '+(r.antecedencia||24)+' h antes'); if(r.origem) o.push('sai de '+((X.local(r.origem)||{}).curto||r.origem)); return '<span class="small">'+esc(o.join(' · ')||'–')+'</span>' }},
      {l:'Estado',v:function(c){ var r=X.regra(c.cli), ps=X.pontos(c.cli); return !ps.length||ps.every(function(p){ return p.lat==null })? '<span class="pill bad">falta local</span>' : r? '<span class="pill ok">com regras</span>' : '<span class="pill warn">sem regras</span>' }}],
      {click:1, max:300, empty:'Sem clientes. Os dados vêm da SAP (ZSD_002).'}) }
var DIAS_TXT='Ex.: seg-sex 08:00-12:00 14:00-17:00; sab 08:00-11:00';
function regraForm(cli){ var r=X.regra(cli)||{}, CF=X.cfg(), R=X.recs();
  var ps=(r.pontos&&r.pontos.length? r.pontos : X.pontos(cli).map(function(p){ return Object.assign({}, p, {id:p.id==='auto'? X.uid() : p.id, auto:false}) })).map(function(p){ return Object.assign({}, p) });
  if(!ps.length) ps=[{id:X.uid(), nome:cli}];
  var linha=function(p){ return '<fieldset class="tp-pt" data-pt="'+esc(p.id)+'"><legend>Local de entrega</legend><div class="form">'+
    '<label class="fld"><span>Nome do local</span><input data-k="nome" value="'+esc(p.nome||'')+'"></label>'+
    '<label class="fld"><span>N.º recebedor SAP</span><input data-k="rec" list="tpRecL" value="'+esc(p.rec||'')+'"></label>'+
    '<label class="fld full"><span>Morada</span><input data-k="morada" value="'+esc(p.morada||'')+'"></label>'+
    '<label class="fld"><span>Armazém / cais dentro do local</span><input data-k="armazem" value="'+esc(p.armazem||'')+'" placeholder="Ex.: Armazém 2, cais 4"></label>'+
    '<label class="fld"><span>Descarga (min)</span><input data-k="descargaMin" type="number" value="'+esc(p.descargaMin||'')+'" placeholder="'+CF.descargaMin+'"></label>'+
    '<label class="fld full"><span>Horário de receção</span><input data-k="janelas" value="'+esc(p.janelas||'')+'" placeholder="'+DIAS_TXT+'"><small class="muted" data-jt>'+esc(X.janelasTxt(X.janelas(p.janelas||'')))+'</small></label>'+
    '<label class="fld check"><input type="checkbox" data-k="janelaDura"'+(p.janelaDura?' checked':'')+'> Horário obrigatório (se não, é preferência)</label>'+
    '<label class="fld"><span>Latitude</span><input data-k="lat" value="'+esc(p.lat==null?'':p.lat)+'"></label><label class="fld"><span>Longitude</span><input data-k="lon" value="'+esc(p.lon==null?'':p.lon)+'"></label>'+
    '<div class="fld full"><button type="button" class="btn sm" data-geo>Localizar pela morada</button> <button type="button" class="btn sm ghost" data-ptx>Tirar este local</button></div></div></fieldset>' };
  A.showModal('<h2>Regras · '+esc(cli)+'</h2><p class="muted small" style="margin:-6px 0 8px">O planeador cumpre estas regras ao sugerir viagens: horários, camiões aceites, empilhamento e de onde sai a carga. Um cliente pode ter vários locais e, dentro de cada local, armazéns diferentes.</p>'+
    '<div class="form"><label class="fld"><span>Sai normalmente de</span><select id="rgO"><option value="">Por omissão ('+esc((X.local(CF.origem)||{}).curto||CF.origem)+')</option>'+selOpts(CF.locais.map(function(l){ return [l.id,l.nome] }), r.origem||'')+'</select></label>'+
    '<label class="fld"><span>Empilhar no máximo</span><select id="rgE">'+selOpts([['','Por omissão ('+CF.empilhar+' níveis)'],['1','Não empilhar'],['2','2 níveis'],['3','3 níveis']], String(r.empilhar||''))+'</select></label>'+
    '<div class="fld full"><span>Camiões aceites (nenhum marcado = todos)</span><div class="tp-chk">'+CF.tipos.map(function(t){ return '<label><input type="checkbox" data-vt="'+t.id+'"'+((r.veiculos||[]).indexOf(t.id)>=0?' checked':'')+'> '+esc(t.nome)+'</label>' }).join('')+'</div></div>'+
    '<label class="fld check"><input type="checkbox" id="rgM"'+(r.marcacao?' checked':'')+'> Precisa de marcação prévia</label><label class="fld"><span>Antecedência da marcação (h)</span><input id="rgA" type="number" value="'+esc(r.antecedencia||24)+'"></label>'+
    '<label class="fld full"><span>Notas (documentos, troca de paletes, contactos…)</span><textarea id="rgN" rows="2">'+esc(r.notas||'')+'</textarea></label></div>'+
    '<div id="rgPs">'+ps.map(linha).join('')+'</div><button type="button" class="btn sm" id="rgMais">+ Outro local de entrega</button>'+
    '<datalist id="tpRecL">'+Object.keys(R).slice(0,6000).map(function(k){ return '<option value="'+esc(k)+'">'+esc(R[k].name+(R[k].cidade?' · '+R[k].cidade:''))+'</option>' }).join('')+'</datalist>'+
    '<div class="foot"><span class="err" id="rgErr"></span><button class="btn" id="rgX">Cancelar</button><button class="btn primary" id="rgOk">Guardar regras</button></div>',
  function(box){
    var liga=function(fs){ fs.querySelector('[data-k="janelas"]').addEventListener('input', function(){ fs.querySelector('[data-jt]').textContent=X.janelasTxt(X.janelas(this.value)) });
      fs.querySelector('[data-k="rec"]').addEventListener('change', function(){ var x=R[String(this.value).replace(/^0+/,'')]; if(!x) return; var g=function(k){ return fs.querySelector('[data-k="'+k+'"]') };
        if(!g('nome').value) g('nome').value=x.name; g('morada').value=x.morada||''; if(x.lat!=null){ g('lat').value=x.lat; g('lon').value=x.lon } });
      fs.querySelector('[data-ptx]').onclick=function(){ fs.remove() };
      fs.querySelector('[data-geo]').onclick=async function(){ var b=this, mo=fs.querySelector('[data-k="morada"]').value.trim(); if(!mo) return; b.disabled=true; b.textContent='A procurar…';
        try{ var j=await (await fetch('https://nominatim.openstreetmap.org/search?'+new URLSearchParams({format:'jsonv2',limit:'1',q:mo,'accept-language':'pt'}))).json();
          if(j&&j[0]){ fs.querySelector('[data-k="lat"]').value=(+j[0].lat).toFixed(6); fs.querySelector('[data-k="lon"]').value=(+j[0].lon).toFixed(6); b.textContent='Localizado' } else b.textContent='Não encontrado' }catch(e){ b.textContent='Sem ligação' } b.disabled=false } };
    box.querySelectorAll('.tp-pt').forEach(liga);
    $('rgMais').onclick=function(){ var t=document.createElement('div'); t.innerHTML=linha({id:X.uid()}); var fs=t.firstChild; $('rgPs').appendChild(fs); liga(fs) };
    $('rgX').onclick=A.closeModal;
    $('rgOk').onclick=function(){ var bt=this, pts=[].map.call(box.querySelectorAll('.tp-pt'), function(fs){ var o={id:fs.dataset.pt}; fs.querySelectorAll('[data-k]').forEach(function(i){ o[i.dataset.k]=i.type==='checkbox'? i.checked : i.value.trim() });
        o.lat=o.lat===''? null : +String(o.lat).replace(',','.'); o.lon=o.lon===''? null : +String(o.lon).replace(',','.'); o.descargaMin=o.descargaMin? +o.descargaMin : null; o.rec=String(o.rec||'').replace(/^0+/,''); return o });
      if(pts.some(function(p){ return (p.lat!=null&&isNaN(p.lat))||(p.lon!=null&&isNaN(p.lon)) })){ $('rgErr').textContent='Latitude e longitude têm de ser números.'; return }
      var ve=[].filter.call(box.querySelectorAll('[data-vt]'), function(c){ return c.checked }).map(function(c){ return c.dataset.vt });
      var novo={cliente:cli, origem:$('rgO').value, empilhar:$('rgE').value? +$('rgE').value : null, veiculos:ve, marcacao:$('rgM').checked, antecedencia:+$('rgA').value||24, notas:$('rgN').value.trim(), pontos:pts};
      bt.disabled=true; var ant=A.get('log_regras', X.ckDe(cli));
      A.put('log_regras', X.ckDe(cli), Object.assign({}, ant? A.clean(ant) : {}, novo)).then(function(){ A.closeModal(); A.toast('Regras de '+cli+' guardadas: o planeamento passa a cumpri-las.') }).catch(function(){ $('rgErr').textContent='Não foi possível gravar.'; bt.disabled=false }) } }) }

/* ---------- Frota e parâmetros ---------- */
function frota(){ var CF=X.cfg(), ed=X.podeEd();
  return '<div class="panel"><div class="ph"><h2>Camiões</h2>'+(ed?'<button class="btn sm" id="tpTipo">+ Tipo de camião</button>':'')+'</div>'+
    A.table(CF.tipos.map(function(t){ return Object.assign({}, t, {id:'t_'+t.id}) }),[{l:'Tipo',v:function(t){ return '<b>'+esc(t.nome)+'</b>' }},{l:'Caixa (C×L×A cm)',n:1,v:function(t){ return t.L+'×'+t.W+'×'+t.H }},
      {l:'Paletes EUR no chão',n:1,v:function(t){ return Math.max(Math.floor(t.L/120)*Math.floor(t.W/80), Math.floor(t.L/80)*Math.floor(t.W/120)) }},{l:'Carga máx.',n:1,v:function(t){ return fmt(t.kg,0)+' kg' }},
      {l:'€/km',n:1,v:function(t){ return fmt(t.custoKm,2) }},{l:'Fixo/viagem',n:1,v:function(t){ return fmt(t.custoFixo,0)+' €' }},{l:'Consumo',n:1,v:function(t){ return fmt(t.consumo,0)+' l/100 km' }}],{click:ed})+
    '<p class="small muted">Valores de referência do mercado europeu; ajuste aos preços das vossas transportadoras.</p></div>'+
    '<div class="panel"><div class="ph"><h2>Parâmetros do planeamento</h2>'+(ed?'<button class="btn sm" id="tpPar">Alterar</button>':'')+'</div><div class="tp-par">'+
      [['Saída por omissão',CF.saida],['Velocidade em estrada nacional',CF.velEN+' km/h (primeiros '+CF.kmEN+' km de cada troço)'],['Velocidade em autoestrada',CF.velAE+' km/h'],['Fator estrada/linha reta',CF.fator],['Carga em cada armazém',CF.cargaMin+' min'],['Descarga por omissão',CF.descargaMin+' min'],['Jornada máxima (com regresso)',CF.maxH+' h'],['Entregas por viagem (máx.)',CF.maxParagens],
       ['Empilhar paletes',CF.empilhar+' níveis'],['Restos de grupagem',CF.grupagem? 'empilham-se entre clientes, até '+CF.niveisRestos+' níveis' : 'não se misturam'],['Peso por palete (omissão)',CF.pesoPal+' kg'],['Altura da palete (omissão)',CF.alturaPal+' mm'],['Origem por omissão',(X.local(CF.origem)||{}).nome||CF.origem],['CO₂ por litro de gasóleo',CF.co2l+' kg']]
      .map(function(x){ return '<div><span class="muted small">'+esc(x[0])+'</span><b>'+esc(String(x[1]))+'</b></div>' }).join('')+'</div></div>'+
    '<div class="panel"><h2>Armazéns</h2>'+A.table(CF.locais.map(function(l){ return Object.assign({}, l, {id:'l_'+l.id}) }),[{l:'Armazém',v:function(l){ return '<b>'+esc(l.nome)+'</b>' }},{l:'Sigla',v:function(l){ return esc(l.curto) }},{l:'Posição',v:function(l){ return '<span class="mono small">'+(+l.lat).toFixed(4)+', '+(+l.lon).toFixed(4)+'</span>'+(l.aprox?' <span class="pill warn">a confirmar</span>':'') }}],{click:ed})+'<p class="small muted">Também se corrige arrastando o armazém no mapa do separador Fluxos.</p></div>' }
function guardarCfg(o){ var c=A.cfg('logFrota')||{}; return A.put('config','logFrota', Object.assign({}, A.clean(c), o)) }
function tipoForm(id){ var CF=X.cfg(), t=CF.tipos.filter(function(x){ return x.id===id })[0];
  A.openForm({title:t? t.nome : 'Novo tipo de camião', values:t||{L:1360,W:248,H:270,kg:24000,custoKm:1.1,custoFixo:80,consumo:30},
    fields:[{k:'nome',l:'Nome',req:1,full:1},{k:'L',l:'Comprimento interior (cm)',t:'number',req:1},{k:'W',l:'Largura interior (cm)',t:'number',req:1},{k:'H',l:'Altura interior (cm)',t:'number',req:1},{k:'kg',l:'Carga máxima (kg)',t:'number',req:1},
      {k:'custoKm',l:'Custo por km (€)',t:'number'},{k:'custoFixo',l:'Custo fixo por viagem (€)',t:'number'},{k:'consumo',l:'Consumo (l/100 km)',t:'number'}],
    del:t&&CF.tipos.length>1? function(){ return guardarCfg({tipos:CF.tipos.filter(function(x){ return x.id!==id })}) } : null,
    submit:function(x){ var n=Object.assign({id:t? t.id : X.uid()}, x); ['L','W','H','kg','custoKm','custoFixo','consumo'].forEach(function(k){ n[k]=+n[k]||0 });
      return guardarCfg({tipos:t? CF.tipos.map(function(y){ return y.id===id? n : y }) : CF.tipos.concat([n])}) }}) }
function parForm(){ var CF=X.cfg();
  A.openForm({title:'Parâmetros do planeamento', values:Object.assign({}, CF, {empilhar:String(CF.empilhar), niveisRestos:String(CF.niveisRestos)}), fields:[{k:'saida',l:'Hora de saída por omissão',ph:'07:00'},{k:'velEN',l:'Velocidade do camião em estrada nacional e cidade (km/h)',t:'number'},{k:'kmEN',l:'Km de estrada nacional no início de cada troço',t:'number',help:'O resto do troço conta como autoestrada.'},{k:'velAE',l:'Velocidade do camião em autoestrada (km/h)',t:'number'},{k:'fator',l:'Fator estrada / linha reta',t:'number',help:'Km por estrada ÷ km em linha reta (1,25 é habitual).'},
    {k:'cargaMin',l:'Tempo de carga em cada armazém (min)',t:'number'},{k:'descargaMin',l:'Descarga por omissão (min)',t:'number'},{k:'maxH',l:'Jornada máxima do motorista, com o regresso (h)',t:'number',help:'O planeador já soma 45 min de pausa a cada 4h30 de condução.'},{k:'maxParagens',l:'Entregas por viagem (máx.)',t:'number'},
    {t:'sep',l:'Carga'},{k:'empilhar',l:'Níveis de paletes (máx.)',t:'select',o:[['1','1 (não empilhar)'],['2','2'],['3','3']]},{k:'grupagem',l:'Restos de grupagem podem empilhar-se entre clientes',t:'check'},{k:'niveisRestos',l:'Níveis só com restos (máx.)',t:'select',o:[['2','2'],['3','3'],['4','4']]},
    {k:'pesoPal',l:'Peso por palete por omissão (kg)',t:'number'},{k:'alturaPal',l:'Altura da palete por omissão (mm)',t:'number'},{k:'origem',l:'Armazém de origem por omissão',t:'select',o:CF.locais.map(function(l){ return [l.id,l.nome] })},
    {k:'co2l',l:'CO₂ por litro de gasóleo (kg)',t:'number'}],
    submit:function(x){ var o={}; ['velEN','velAE','kmEN','fator','cargaMin','descargaMin','maxH','maxParagens','empilhar','niveisRestos','pesoPal','alturaPal','co2l'].forEach(function(k){ if(x[k]!=null&&x[k]!=='') o[k]=+x[k] }); o.saida=x.saida||'07:00'; o.grupagem=!!x.grupagem; o.origem=x.origem; return guardarCfg(o) }}) }
function localForm(id){ var l=X.local(id); if(!l) return;
  A.openForm({title:l.nome, values:l, fields:[{k:'nome',l:'Nome',req:1,full:1},{k:'curto',l:'Sigla',req:1},{k:'lat',l:'Latitude',t:'number',req:1},{k:'lon',l:'Longitude',t:'number',req:1}],
    submit:function(x){ return guardarLocal(id, {nome:x.nome, curto:x.curto, lat:+x.lat, lon:+x.lon, aprox:false}) }}) }

/* ---------- Indicadores ---------- */
function indicadores(){ var de=X.addDias(A.today(),-60), docs=A.list('log_viagens').filter(function(d){ return d.id>=de && d.id<=A.today() }).sort(function(a,b){ return a.id<b.id?-1:1 });
  var rows=docs.map(function(d){ var vs=(d.viagens||[]).filter(function(v){ return v.res }), t={id:d.id, v:vs.length, pal:0, km:0, c:0, co2:0, oc:0, ent:0, tarde:0, real:0};
    vs.forEach(function(v){ var r=v.res; t.pal+=r.pal||0; t.km+=v.kmReal||r.km||0; t.c+=r.custo||0; t.co2+=r.co2||0; t.oc+=r.area||0; t.ent+=r.paragens||0; t.tarde+=r.nTarde||0; t.real+=Object.keys(v.real||{}).length });
    t.oc=t.v? t.oc/t.v*100 : 0; return t }).filter(function(t){ return t.v });
  var T=rows.reduce(function(a,t){ a.v+=t.v; a.pal+=t.pal; a.km+=t.km; a.c+=t.c; a.co2+=t.co2; a.oc+=t.oc*t.v; a.ent+=t.ent; a.tarde+=t.tarde; return a },{v:0,pal:0,km:0,c:0,co2:0,oc:0,ent:0,tarde:0});
  return A.kpis([{v:T.v,l:'Viagens (60 dias)'},{v:fmt(T.pal,0),l:'Paletes'},{v:T.v?fmt(T.oc/T.v,0)+'%':'–',l:'Ocupação média do chão'},{v:T.pal?fmt(T.c/T.pal,1)+' €':'–',l:'Custo por palete'},{v:fmt(T.km,0),l:'Km'},{v:fmt(T.co2/1000,1)+' t',l:'CO₂ (estimado)'},
      {v:T.ent?fmt((T.ent-T.tarde)/T.ent*100,0)+'%':'–',l:'Entregas dentro da janela (planeado)',cls:T.tarde?'warn':''}])+
    '<div class="panel"><h2>Paletes por dia</h2>'+Charts.bars({cats:rows.map(function(t){ return fdate(t.id).slice(0,5) }), series:[{name:'Paletes',vals:rows.map(function(t){ return t.pal })}], unit:' pal', dec:0, empty:'Ainda sem planos gravados.'})+'</div>'+
    A.table(rows.slice().reverse(),[{l:'Dia',v:function(t){ return fdate(t.id) }},{l:'Viagens',n:1,v:function(t){ return t.v }},{l:'Paletes',n:1,v:function(t){ return fmt(t.pal,0) }},{l:'Ocupação',n:1,v:function(t){ return fmt(t.oc,0)+'%' }},
      {l:'Km',n:1,v:function(t){ return fmt(t.km,0) }},{l:'Custo',n:1,v:function(t){ return fmt(t.c,0)+' €' }},{l:'€/palete',n:1,v:function(t){ return t.pal? fmt(t.c/t.pal,1) : '–' }},{l:'CO₂',n:1,v:function(t){ return fmt(t.co2,0)+' kg' }},
      {l:'Fora da janela',n:1,v:function(t){ return t.tarde? '<span class="pill warn">'+t.tarde+'</span>' : '0' }},{l:'Registos reais',n:1,v:function(t){ return t.real }}],{click:1, empty:'Ainda sem planos gravados.'})+
    '<p class="small muted">Custo e CO₂ com os valores de Frota e parâmetros (CO₂: consumo × '+X.cfg().co2l+' kg por litro). Os registos reais (chegada e saída) ensinam os tempos de descarga.</p>' }

/* ---------- página ---------- */
A.register('transportes',{
  deps:['log_sap','log_viagens','log_regras','config','log_rec','log_recx','emb_mm','emb_mmx'],
  html:function(){ var t=A.tab('tp','plan'), body='';
    if(t==='torre') body=torre(); else if(t==='carga') body=carga(); else if(t==='fluxos') body=fluxos(); else if(t==='regras') body=regras(); else if(t==='frota') body=frota(); else if(t==='ind') body=indicadores(); else body=planeador();
    return A.head({c:C, mod:MOD, title:'Planeamento de transportes', p:'Da SAP às viagens: entregas por planear, rotas e horários que cumprem as regras de cada cliente, ocupação do camião em 2D e 3D, fluxos entre a Graphicsleader e os armazéns da PTG, e indicadores.'})+
      A.tabs('tp',[['torre','Torre de controlo'],['plan','Planeador'],['carga','Carga 2D / 3D'],['fluxos','Fluxos'],['regras','Regras dos clientes'],['frota','Frota e parâmetros'],['ind','Indicadores']],t)+body },
  bind:function(r){ var t=A.tab('tp','plan'), on=function(id,fn){ var el=$(id); if(el) el.onclick=fn };
    bindFilters(r);
    on('tpLer', lerAgora);
    on('tpGeo', function(){ localizarTodos(this) });
    autoAmanha(); sincMapas();
    r.querySelectorAll('[data-abrev]').forEach(function(b){ b.onclick=function(){ E.abreV=E.abreV||{}; E.abreV[b.dataset.abrev]=!E.abreV[b.dataset.abrev]; A.render() } });
    r.querySelectorAll('[data-esp]').forEach(function(b){ b.onclick=function(){ F.tpd=b.dataset.d; if(b.dataset.esp==='carga') E.carga=b.dataset.v; S.tabs.tp=b.dataset.esp; A.render() } });
    r.querySelectorAll('[data-ptg]').forEach(function(b){ b.onclick=function(){ ptgDialog(b.dataset.ptg) } });
    r.querySelectorAll('[data-orgd]').forEach(function(b){ b.onclick=async function(){ b.disabled=true; b.textContent='A organizar…'; var ant=F.tpa; F.tpa='0'; var x; try{ x=await sugerirDia(b.dataset.orgd, false) } finally{ F.tpa=ant } A.toast(x&&x.n? 'Organizei '+fdate(b.dataset.orgd)+': '+x.n+' '+(x.n===1?'camião':'camiões')+'.' : 'Nada para organizar nesse dia.') } });
    r.querySelectorAll('[data-regra]').forEach(function(b){ b.onclick=function(){ regraForm(b.dataset.regra) } });
    if(t==='plan'){
      on('tpSug', function(){ this.disabled=true; sugerirTudo(false) });
      on('tp5d', function(){ this.disabled=true; sugerirDias(5) });
      /* dia de hoje ou futuro ainda sem plano: sugere sozinho uma vez (só depois de os dados chegarem, para não apagar um plano que ainda não carregou) */
      var dA=X.dia(); E.auto=E.auto||{};
      if(X.podeEd() && S.got_log_viagens && S.got_log_sap && !E.auto[dA] && dA>=A.today() && !A.get('log_viagens', dA) && X.sap().linhas.length){ E.auto[dA]=1; setTimeout(function(){ if(!A.get('log_viagens', dA)) sugerirTudo(false, true) }, 400) }
      on('tpRef', function(){ if(this.dataset.ok!=='1'){ this.dataset.ok='1'; this.textContent='Confirmar: refazer as não fixas'; return } this.disabled=true; sugerirTudo(true) });
      on('tpNova', function(){ novaViagem(idsDe(E.sel, X.contexto(X.dia()))) });
      on('tpOsrm', function(){ this.disabled=true; rotasReais() });
      on('tpMapa', function(){ paraMapaEntregas(this) });
      on('tpSelX', function(){ E.sel=null; A.render() });
      r.querySelectorAll('[data-abre]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); E.abre[b.dataset.abre]=!E.abre[b.dataset.abre]; A.render() } });
      r.querySelectorAll('[data-sp]').forEach(function(s){ s.onclick=function(e){ e.stopPropagation() }; s.onchange=function(){ var ctx=X.contexto(X.dia()), st=ctx.st[s.dataset.sp], v=s.value; if(!st) return; X.mudar(function(p){ p.ponto=p.ponto||{}; st.linhas.forEach(function(l){ p.ponto[l.id]=v }) }) } });
      r.querySelectorAll('[data-org]').forEach(function(s){ s.onclick=function(e){ e.stopPropagation() }; s.onchange=function(){ var id=s.dataset.org, v=s.value; X.mudar(function(p){ p.origem=p.origem||{}; p.origem[id]=v }) } });
      r.querySelectorAll('[data-vt]').forEach(function(s){ s.onchange=function(){ var id=s.dataset.vt, v=s.value; X.mudar(function(p){ var x=p.viagens.filter(function(y){ return y.id===id })[0]; if(!x) return false; x.tipo=v; delete x.layout }) } });
      r.querySelectorAll('[data-vs]').forEach(function(s){ s.onchange=function(){ var id=s.dataset.vs, v=s.value; X.mudar(function(p){ var x=p.viagens.filter(function(y){ return y.id===id })[0]; if(!x) return false; x.saida=v }) } });
      /* tocar: escolher um local ou uma linha; depois tocar numa viagem */
      r.querySelectorAll('[data-st]').forEach(function(el){ el.onclick=function(){ E.sel=E.sel&&E.sel.id===el.dataset.st? null : {t:'st', id:el.dataset.st}; A.render() };
        el.addEventListener('dragstart', function(e){ e.dataTransfer.setData('text/x-tp', 'st:'+el.dataset.st) }) });
      r.querySelectorAll('[data-ln]').forEach(function(el){ el.onclick=function(e){ e.stopPropagation(); E.sel={t:'ln', id:el.dataset.ln}; A.render() };
        el.addEventListener('dragstart', function(e){ e.stopPropagation(); e.dataTransfer.setData('text/x-tp', 'ln:'+el.dataset.ln) }) });
      /* a página redesenhou-se com um camião em destaque: voltar a mostrar todos */
      if(E.foco) focoMapa(null);
      r.querySelectorAll('.tp-v').forEach(function(el){ var vid=el.dataset.v;
        el.addEventListener('mouseenter', function(){ focoMapa(vid) }); el.addEventListener('mouseleave', function(){ focoMapa(null) });
        el.addEventListener('focusin', function(){ focoMapa(vid) });
        /* no telemóvel não há cursor: tocar no cartão mostra só esse camião; tocar outra vez volta tudo */
        el.addEventListener('click', function(e){ if(E.sel || e.target.closest('button,select,input,label')) return; if(e.pointerType==='touch' || (window.matchMedia&&matchMedia('(hover: none)').matches)) focoMapa(E.foco===vid? null : vid) });
        el.addEventListener('click', function(e){ if(!E.sel || e.target.closest('button,select,input,label')) return; atribuir(vid, idsDe(E.sel, X.contexto(X.dia()))) });
        el.addEventListener('dragover', function(e){ e.preventDefault(); el.classList.add('over') }); el.addEventListener('dragleave', function(){ el.classList.remove('over') });
        el.addEventListener('drop', function(e){ e.preventDefault(); el.classList.remove('over'); var dd=(e.dataTransfer.getData('text/x-tp')||'').split(':'), t0=dd.shift(), id=dd.join(':'); if(!id) return; atribuir(vid, idsDe({t:t0, id:id}, X.contexto(X.dia()))) }) });
      r.querySelectorAll('[data-ta]').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); var a=b.dataset.ta, vid=b.dataset.v, k=b.dataset.k;
        if(a==='carga'){ E.carga=vid; S.tabs.tp='carga'; A.render(); return }
        if(a==='real'){ registarReal(vid, k); return }
        if(a==='tira' && b.dataset.tudo && b.dataset.ok!=='1'){ b.dataset.ok='1'; b.title='Confirmar: apagar a viagem'; b.classList.add('danger'); A.toast('Toque outra vez para apagar a viagem.'); return }
        X.mudar(function(p){ var v=p.viagens.filter(function(x){ return x.id===vid })[0]; if(!v) return false; var ctx=X.contexto(p.data, p);
          if(a==='fixa'){ v.fix=!v.fix; return }
          if(a==='tira'&&b.dataset.tudo){ p.viagens=p.viagens.filter(function(x){ return x.id!==vid }); return }
          if(a==='tira'){ v.linhas=(v.linhas||[]).filter(function(id){ var s=X.paragemDe(ctx,id); return !s||s.key!==k }); delete v.layout; return }
          var o=X.ordemParagens(v, ctx), i=o.indexOf(k), j=i+(a==='sobe'?-1:1); if(i<0||j<0||j>=o.length) return false; var tmp=o[i]; o[i]=o[j]; o[j]=tmp; v.ordem=o; delete v.layout }) } });
      mapaPlano();
    }
    if(t==='carga') bindCarga();
    if(t==='fluxos'){ on('tpCen', function(){ this.disabled=true; cenarios() });
      r.querySelectorAll('[data-trx]').forEach(function(b){ b.onclick=function(){ var id=b.dataset.trx; X.mudar(function(p){ p.transf=(p.transf||[]).filter(function(x){ return x.id!==id }); p.viagens.forEach(function(v){ v.linhas=(v.linhas||[]).filter(function(x){ return x!=='tr_'+id }) }) }) } });
      r.querySelectorAll('[data-no]').forEach(function(el){ el.addEventListener('dragstart', function(e){ e.dataTransfer.setData('text/x-no', el.dataset.no) });
        el.addEventListener('dragover', function(e){ e.preventDefault(); el.classList.add('over') }); el.addEventListener('dragleave', function(){ el.classList.remove('over') });
        el.addEventListener('drop', function(e){ e.preventDefault(); el.classList.remove('over'); var de=e.dataTransfer.getData('text/x-no'); if(de) transfForm(de, el.dataset.no) });
        /* toque: escolher a origem e depois o destino */
        el.addEventListener('click', function(){ if(E.no && E.no!==el.dataset.no){ var de=E.no; E.no=null; r.querySelectorAll('.tp-no').forEach(function(x){ x.classList.remove('on') }); transfForm(de, el.dataset.no) } else { E.no=E.no===el.dataset.no? null : el.dataset.no; r.querySelectorAll('.tp-no').forEach(function(x){ x.classList.toggle('on', x.dataset.no===E.no) }) } }) });
      mapaFluxos() }
    if(t==='frota'){ on('tpTipo', function(){ tipoForm(null) }); on('tpPar', parForm) }
    A.bindRows(r, function(id){ if(t==='regras') regraForm(id); else if(t==='frota'){ if(id.indexOf('t_')===0) tipoForm(id.slice(2)); else if(id.indexOf('l_')===0) localForm(id.slice(2)) } else if(t==='ind'){ F.tpd=id; S.tabs.tp='plan'; A.render() } });
  }
});
})();
