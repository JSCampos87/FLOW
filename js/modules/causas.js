/* Análise de causas das FII e FIQ: 5 porquês e diagrama de Ishikawa (6M), com PDF combinado com a folha de rosto.
   - A análise fica guardada na própria incidência, no campo "analise":
     {porques:[{p,r}×5], raiz, ishikawa:{maoObra:[],metodo:[],maquina:[],materia:[],meio:[],medicao:[]}, principal, origem, sugeridaEm, por, em}
   - Ao abrir sem análise guardada, vem pré-preenchida com uma sugestão:
     1) do Claude, pelo Apps Script do FLOW (versão 4, A.mail.analise). Vão só dados técnicos: sem cliente nem nomes de pessoas;
     2) sem Apps Script ou sem chave: a partir do histórico de FII/FIQ com o mesmo defeito.
     O responsável revê e corrige por cima antes de guardar.
   - PDF: "Folha de rosto + 5 porquês" ou "Folha de rosto + 5 porquês + Ishikawa", com o nome "FIQ-2026-262 - ishikawa+5whys.pdf".
     Grava na pasta escolhida uma vez neste computador (a pasta do SharePoint sincronizada pelo OneDrive):
     escolhendo "Registos", vai sozinho para <ano>/Folhas de Rosto; sem acesso a pastas, descarrega o ficheiro.
   Q2.rostoOpcoes(i) abre a escolha (só folha de rosto / + 5 porquês / + Ishikawa); Q2.causas(i, modo) abre o editor. */
(function(){
var A=App, S=A.S, $=A.$, esc=A.esc, fdate=A.fdate, Q2=window.Q2;
var M6=[['maoObra','Mão de Obra'],['metodo','Método'],['maquina','Máquina'],['materia','Matéria-Prima'],['meio','Meio-Ambiente'],['medicao','Medição']];
var MODOS={'5whys':'Folha de rosto + 5 porquês', 'ishikawa+5whys':'Folha de rosto + 5 porquês + Ishikawa'};

function numDe(i){ return (Q2.numVis? Q2.numVis(i) : '')||i.numero||'' }
function podeEditar(){ return S.admin || A.can('qualidade') }
function vazia(){ var k={}; M6.forEach(function(m){ k[m[0]]=[] }); return {porques:[1,2,3,4,5].map(function(){ return {p:'',r:''} }), raiz:'', ishikawa:k, principal:''} }
function curto(v,n){ v=String(v==null?'':v).replace(/_x000[BDA]_/g,' ').replace(/\s+/g,' ').trim(); return v.length>n? v.slice(0,n-1)+'…' : v }

/* ---------- casos semelhantes (mesmo defeito; mais peso à mesma máquina e ao mesmo artigo) ---------- */
function semelhantes(i){
  var d=A.norm(i.defeito||''); if(!d) return [];
  return (A.list.inc? A.list.inc() : []).filter(function(x){ return x.id!==i.id && A.norm(x.defeito||'')===d && (x.causa||x.m6||x.acao) })
    .map(function(x){ return {x:x, s:(x.maqOrigem&&x.maqOrigem===i.maqOrigem?2:0)+(x.mm&&x.mm===i.mm?1:0)+(x.tipo===i.tipo?0.5:0)+(x.analise?0.5:0), d:String(x.dataIncidencia||x.dataReclamacao||'')} })
    .sort(function(a,b){ return b.s-a.s || (b.d>a.d?1:b.d<a.d?-1:0) }).slice(0,8).map(function(o){ return o.x });
}
/* o que segue para o Claude: só dados técnicos */
function caso(i, sem){
  return {tipo:i.tipo, defeito:i.defeito||'', pormenor:curto(i.defeitoDet,300), descricao:curto(i.descricao,1500), causaRegistada:curto(i.causa,1000), acaoRegistada:curto(i.acao,800),
    acoesReativas:curto(i.acoesReativas,600), setorOrigem:i.setorOrigem||'', maquina:i.maqOrigem||'', setorDetetado:i.setorDetetado||'', qtdAfetada:i.qtdAfetada, qtdRejeitada:i.qtdRejeitada, unidade:i.unidade||'',
    categoria6M:i.m6||'', semelhantes:sem.map(function(x){ return {defeito:x.defeito||'', maquina:x.maqOrigem||'', categoria6M:x.m6||'', causa:curto(x.causa,300), acao:curto(x.acao,250)} })};
}
function deClaude(r){
  var a=vazia(), q=Array.isArray(r.porques)? r.porques : [];
  a.porques=a.porques.map(function(v,k){ var o=q[k]||{}; return {p:String(o.pergunta||''), r:String(o.resposta||'')} });
  a.raiz=String(r.causaRaiz||''); M6.forEach(function(m){ a.ishikawa[m[0]]=((r.ishikawa||{})[m[0]]||[]).map(String).filter(Boolean).slice(0,6) });
  a.principal=M6.some(function(m){ return m[1]===r.principal })? r.principal : ''; return a;
}
/* sem o Claude: cadeia típica para a categoria 6M + causas dos casos semelhantes no Ishikawa */
var TIPICO={
  'Mão de Obra':['O operador não detetou o desvio durante o controlo em curso','A verificação depende da atenção do operador e não de um controlo definido'],
  'Método':['O procedimento / instrução de trabalho não previa este controlo','O risco deste defeito não estava refletido na instrução de trabalho'],
  'Máquina':['O equipamento não estava nas condições de afinação ou manutenção necessárias','O plano de manutenção / afinação não cobre este ponto'],
  'Matéria-Prima':['O material não cumpria a especificação e não foi detetado na receção','O controlo de receção não verifica esta característica'],
  'Meio-Ambiente':['As condições do ambiente (humidade / temperatura) estavam fora do habitual','Não há controlo das condições ambientais nesta fase'],
  'Medição':['O método ou instrumento de controlo não detetou o desvio','A frequência ou o critério de controlo não é adequado a este defeito']
};
var GEN={maoObra:'Formação / experiência no controlo deste defeito', metodo:'Instrução de trabalho sem este controlo (verificar)', maquina:'Afinação / desgaste do equipamento (verificar)',
  materia:'Lote de material fora de especificação (verificar)', meio:'Humidade / temperatura na fase de produção (verificar)', medicao:'Frequência de controlo insuficiente (verificar)'};
function heuristica(i, sem){
  var a=vazia(), cat=M6.filter(function(m){ return m[1]===i.m6 })[0], c=cat? cat[1] : 'Método', t=TIPICO[c], def=i.defeito||'o defeito';
  var prim=curto(i.causa,220)||(sem[0]&&curto(sem[0].causa,220))||'(descrever o que provocou o defeito — verificar)';
  a.porques=[{p:'Porque surgiu «'+def+'»?', r:prim},{p:'Porque é que isso aconteceu?', r:t[0]},{p:'Porque é que não foi detetado antes de seguir?', r:t[1]},
    {p:'Porque é que esse controlo não existia ou não funcionou?', r:'O risco não estava identificado no plano de controlo desta fase (verificar)'},
    {p:'Porque é que o risco não estava identificado?', r:sem.length? 'Já houve '+sem.length+' casos semelhantes ('+sem.slice(0,3).map(numDe).join(', ')+'), mas as ações não eliminaram a causa' : 'Não havia ocorrências anteriores que levassem a rever o plano de controlo'}];
  a.raiz=t[1]+(sem.length?' — com casos anteriores semelhantes.':'.'); a.principal=c;
  sem.forEach(function(x){ var m=M6.filter(function(k){ return k[1]===x.m6 })[0], s=curto(x.causa,70); if(m && s && a.ishikawa[m[0]].length<3 && a.ishikawa[m[0]].indexOf(s)<0) a.ishikawa[m[0]].push(s) });
  M6.forEach(function(m){ if(!a.ishikawa[m[0]].length) a.ishikawa[m[0]].push(GEN[m[0]]) });
  if(cat && i.causa){ var s=curto(i.causa,70); if(a.ishikawa[cat[0]].indexOf(s)<0) a.ishikawa[cat[0]].unshift(s) }
  return a;
}
async function sugerir(i){
  var sem=semelhantes(i), aviso='';
  if(A.mail && A.mail.ok && A.mail.ok()){
    try{ var j=await A.mail.analise(caso(i,sem)), a=deClaude(j.analise); a.origem='claude'; return {a:a, aviso:''} }
    catch(e){ aviso='Sugestão do Claude indisponível ('+(e&&e.message||e)+'). ' }
  } else aviso='Apps Script por configurar: ';
  var h=heuristica(i,sem); h.origem='historico'; return {a:h, aviso:aviso+'sugestão feita a partir de '+(sem.length? sem.length+' casos semelhantes do histórico' : 'casos típicos (sem casos semelhantes no histórico)')+'.'};
}

/* ---------- editor ---------- */
function form(a, so){
  var ro=so? ' readonly' : '';
  return '<h3 class="small" style="margin:6px 0 4px">5 porquês</h3><div class="form">'+a.porques.map(function(w,k){
      return '<label class="fld full">Porquê '+(k+1)+'<input id="cwP'+k+'" value="'+esc(w.p)+'"'+ro+' placeholder="Pergunta"><textarea id="cwR'+k+'" rows="2"'+ro+' placeholder="Resposta">'+esc(w.r)+'</textarea></label>' }).join('')+
    '<label class="fld full">Causa raiz<textarea id="cwRaiz" rows="2"'+ro+'>'+esc(a.raiz)+'</textarea></label></div>'+
    '<h3 class="small" style="margin:12px 0 4px">Ishikawa (6M) <span class="muted">· uma causa por linha</span></h3><div class="form">'+M6.map(function(m){
      return '<label class="fld">'+esc(m[1])+'<textarea id="cwI_'+m[0]+'" rows="3"'+ro+'>'+esc((a.ishikawa[m[0]]||[]).join('\n'))+'</textarea></label>' }).join('')+
    '<label class="fld full">Categoria da causa raiz<select id="cwPr"'+(so?' disabled':'')+'><option value="">—</option>'+M6.map(function(m){ return '<option'+(a.principal===m[1]?' selected':'')+'>'+esc(m[1])+'</option>' }).join('')+'</select></label></div>';
}
function ler(){
  var a=vazia();
  a.porques=a.porques.map(function(w,k){ return {p:$('cwP'+k).value.trim(), r:$('cwR'+k).value.trim()} });
  a.raiz=$('cwRaiz').value.trim(); a.principal=$('cwPr').value;
  M6.forEach(function(m){ a.ishikawa[m[0]]=$('cwI_'+m[0]).value.split('\n').map(function(s){ return s.trim() }).filter(Boolean) });
  return a;
}
function preenchida(a){ return a && (a.raiz || (a.porques||[]).some(function(w){ return w.r })) }
Q2.causas=function(i, modo){
  var so=!podeEditar(), guardada=preenchida(i.analise), a=guardada? i.analise : vazia(), origem=guardada? (i.analise.origem||'') : '', aviso='';
  var pdfBtn=modo? '<button class="btn primary" id="cwPdf">'+(so?'Gerar PDF':'Guardar e gerar PDF')+'</button>' : '';
  A.showModal('<h2>Análise de causas · <span class="mono">'+esc(numDe(i))+'</span></h2>'+
    '<p class="muted" style="margin:-6px 0 0">'+esc([i.defeito, i.maqOrigem||i.setorOrigem].filter(Boolean).join(' · '))+(modo?' · PDF: '+esc(MODOS[modo]):'')+'</p>'+
    '<p class="small" id="cwSt" style="margin:6px 0 0"></p><div id="cwF">'+form(a,so)+'</div>'+
    '<div class="foot">'+(so?'':'<button class="btn" id="cwSug" style="margin-right:auto">Nova sugestão</button>')+'<button class="btn" id="cwX">'+(so?'Fechar':'Cancelar')+'</button>'+(so?'':'<button class="btn'+(modo?'':' primary')+'" id="cwOk">Guardar</button>')+pdfBtn+'</div>',
    function(){
      var st=$('cwSt');
      var estado=function(){ st.innerHTML=guardada&&!origem? '' : origem==='claude'? '<span class="pill info">Sugerida pelo Claude</span> Reveja e corrija por cima antes de guardar.' :
        origem==='historico'? '<span class="pill mute">Sugestão do histórico</span> '+esc(aviso)+' Reveja e corrija por cima.' : '' };
      var pedir=async function(){
        st.textContent='A preparar a sugestão de análise…'; if($('cwSug')) $('cwSug').disabled=true;
        var r=await sugerir(i); if(!$('cwF')) return; a=r.a; origem=r.a.origem; aviso=r.aviso; $('cwF').innerHTML=form(a,so); estado(); if($('cwSug')) $('cwSug').disabled=false };
      var guardar=async function(){
        var x=ler(); if(!preenchida(x)){ A.toast('Escreva pelo menos uma resposta ou a causa raiz.'); return null }
        x.origem=origem||''; if(i.analise && i.analise.sugeridaEm) x.sugeridaEm=i.analise.sugeridaEm; else if(origem) x.sugeridaEm=A.nowIso();
        x.por=S.names[S.uid]||S.email||''; x.em=A.nowIso();
        var o=Object.assign({},A.clean(i),{analise:x}); delete o._k;
        await A.put('incidencias',i.id,o); S._incStamp=(S._incStamp||0)+1; i.analise=x; return x };
      $('cwX').onclick=A.closeModal; estado();
      if($('cwSug')) $('cwSug').onclick=pedir;
      if($('cwOk')) $('cwOk').onclick=async function(){ this.disabled=true; try{ if(await guardar()){ A.closeModal(); A.toast('Análise de causas guardada.') } }catch(e){ A.toast('Não foi possível guardar.') } this.disabled=false };
      if($('cwPdf')) $('cwPdf').onclick=async function(){ var b=this; b.disabled=true;
        try{ var x=so? a : await guardar(); if(!x){ b.disabled=false; return } A.closeModal(); await gerarPdf(Object.assign({},i,{analise:x}), modo) }
        catch(e){ A.toast('Não foi possível gerar o PDF: '+(e&&e.message||e)); b.disabled=false } };
      if(!guardada && !so) pedir();
    });
};

/* ---------- escolha no detalhe da incidência ---------- */
Q2.rostoOpcoes=function(i){
  var tem=preenchida(i.analise);
  A.showModal('<h2>Folha de rosto · <span class="mono">'+esc(numDe(i))+'</span></h2><p class="muted" style="margin:-6px 0 0">'+(tem? 'Já tem análise de causas guardada'+(i.analise.em?' ('+esc(fdate(String(i.analise.em).slice(0,10)))+')':'')+'.' : 'Ainda sem análise de causas: abre pré-preenchida com uma sugestão, que o responsável revê.')+'</p>'+
    '<div style="display:grid;gap:8px"><button class="btn" data-m=""><b>Só folha de rosto</b> — imprimir'+(i.tipo==='FIQ'?' (interna, cliente ou EN)':'')+'</button>'+
    '<button class="btn" data-m="5whys"><b>Folha de rosto + 5 porquês</b> — PDF</button><button class="btn" data-m="ishikawa+5whys"><b>Folha de rosto + 5 porquês + Ishikawa</b> — PDF</button>'+
    '<button class="btn" data-m="ver">Ver / editar a análise de causas</button></div>'+
    '<p class="small muted" style="margin:8px 0 0">O PDF fica gravado na pasta Folhas de Rosto (escolhida uma vez neste computador) como <span class="mono">'+esc(nomePdf(i,'ishikawa+5whys'))+'</span>.</p>'+
    '<div class="foot"><button class="btn" id="roX">Cancelar</button></div>',
    function(){ $('roX').onclick=A.closeModal; document.querySelectorAll('[data-m]').forEach(function(b){ b.onclick=function(){ var m=b.dataset.m; A.closeModal();
      if(!m) Q2.rosto(i.tipo,i); else if(m==='ver') Q2.causas(i); else Q2.causas(i,m) } }) });
};

/* ---------- páginas ---------- */
function cabec(i, tit){ var R=Q2.rs, fiq=i.tipo==='FIQ';
  return {eyebrow:'Qualidade · Análise de causas', titulo:tit+' — '+i.tipo, rodape:fiq?'Ficha de Incidência de Qualidade':'Ficha de Incidência Interna', num:[[i.tipo+' N.º',numDe(i)],['Data',fdate(fiq?(i.dataReclamacao||i.dataIncidencia):(i.dataIncidencia||i.dataReclamacao))]],
    topo:R.grid([R.cell('Defeito',i.defeito,3),R.cell('Origem',[i.setorOrigem,i.maqOrigem].filter(Boolean).join(' · '),3),R.cell('Artigo',i.artigo,4),R.cell('MM',i.mm,1,1),R.cell('OF',i.of,1,1)]) } }
function rodapeAn(a){ return '<p class="rs-note">'+(a.origem==='claude'?'Análise pré-preenchida com sugestão do Claude e revista pelo responsável.':a.origem==='historico'?'Análise pré-preenchida a partir do histórico e revista pelo responsável.':'')+(a.por?' Revista por '+esc(a.por)+(a.em?' em '+esc(fdate(String(a.em).slice(0,10))):'')+'.':'')+'</p>' }
function pagPorques(i){ var R=Q2.rs, a=i.analise, h=cabec(i,'5 Porquês');
  return R.pagina({eyebrow:h.eyebrow, titulo:h.titulo, rodape:h.rodape, num:h.num, corpo:h.topo+
    R.bloco('Problema', i.descricao||i.defeitoDet||i.defeito, 16)+
    '<div class="rs-b"><div class="rs-bh">5 porquês</div>'+a.porques.map(function(w,k){ return '<div class="rs-w"><b>'+(k+1)+'</b><div><i>'+esc(w.p||'Porquê?')+'</i><p>'+esc(w.r||' ')+'</p></div></div>' }).join('')+'</div>'+
    R.bloco('Causa raiz'+(a.principal?' · '+a.principal:''), a.raiz, 14)+R.bloco('Ações', [i.acoesReativas, i.acao].filter(Boolean).join('\n\n'), 18)+rodapeAn(a)+
    R.assin('Análise', ['Responsável da análise','Supervisor Qualidade'], null)});
}
function cor(v){ return getComputedStyle(document.documentElement).getPropertyValue(v).trim()||'#333' }
/* espinha de peixe em SVG com cores já resolvidas (o PDF desenha o SVG como imagem, sem variáveis CSS) */
function espinha(i){
  var a=i.analise, fg=cor('--fg'), mu=cor('--muted'), ln=cor('--line'), q=cor('--c-qual'), bad=cor('--bad'), f=(getComputedStyle(document.documentElement).getPropertyValue('--f-body').trim()||'sans-serif').replace(/"/g,"'");
  var W=780, H=400, Y=200, X1=620, s='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" font-family="'+esc(f)+'">';
  s+='<line x1="16" y1="'+Y+'" x2="'+X1+'" y2="'+Y+'" stroke="'+fg+'" stroke-width="3"/><polygon points="'+X1+','+(Y-7)+' '+(X1+12)+','+Y+' '+X1+','+(Y+7)+'" fill="'+fg+'"/>';
  var cab=curto(i.defeito||'Problema',60), pal=cab.split(' '), lin=[], l=''; pal.forEach(function(p){ if((l+' '+p).trim().length>16){ lin.push(l.trim()); l=p } else l+=' '+p }); lin.push(l.trim()); lin=lin.slice(0,4);
  s+='<rect x="'+(X1+16)+'" y="'+(Y-48)+'" width="'+(W-X1-20)+'" height="96" rx="6" fill="none" stroke="'+q+'" stroke-width="2"/>';
  lin.forEach(function(t,k){ s+='<text x="'+(X1+16+(W-X1-20)/2)+'" y="'+(Y-(lin.length-1)*8+k*16+4)+'" text-anchor="middle" font-size="13" font-weight="700" fill="'+fg+'">'+esc(t)+'</text>' });
  M6.forEach(function(m,k){
    var cima=k<3, bx=[220,410,600][k%3], top=cima? 36 : H-36, pr=a.principal===m[1], c=pr? bad : q;
    s+='<line x1="'+(bx-70)+'" y1="'+top+'" x2="'+bx+'" y2="'+Y+'" stroke="'+c+'" stroke-width="'+(pr?3:2)+'"/>';
    s+='<rect x="'+(bx-140)+'" y="'+(cima?top-26:top+2)+'" width="140" height="24" rx="5" fill="'+c+'"/><text x="'+(bx-70)+'" y="'+(cima?top-9:top+19)+'" text-anchor="middle" font-size="12.5" font-weight="700" fill="#fff">'+esc(m[1])+'</text>';
    (a.ishikawa[m[0]]||[]).slice(0,4).forEach(function(t,n){
      var fr=(n+1)/5, yy=cima? top+(Y-top)*fr : top-(top-Y)*fr, xx=bx-70+70*fr;
      s+='<line x1="'+(xx-14)+'" y1="'+yy+'" x2="'+xx+'" y2="'+yy+'" stroke="'+ln+'" stroke-width="1.5"/><text x="'+(xx-17)+'" y="'+(yy+3.5)+'" text-anchor="end" font-size="10" fill="'+(pr&&n===0?fg:mu)+'">'+esc(curto(t,28))+'</text>' });
  });
  return s+'</svg>';
}
function pagIshikawa(i){ var R=Q2.rs, a=i.analise, h=cabec(i,'Diagrama de Ishikawa');
  return R.pagina({eyebrow:h.eyebrow, titulo:h.titulo, rodape:h.rodape, num:h.num, corpo:h.topo+
    '<div class="rs-b"><div class="rs-bh">Causa e efeito (6M)</div><div class="rs-fb" style="padding:6px">'+espinha(i)+'</div></div>'+
    '<div class="rs-b"><div class="rs-bh">Causas possíveis por categoria</div><div class="rs-6m">'+M6.map(function(m){ var l=a.ishikawa[m[0]]||[];
      return '<div'+(a.principal===m[1]?' class="pr"':'')+'><div class="rs-l">'+esc(m[1])+(a.principal===m[1]?' · causa raiz':'')+'</div>'+(l.length?'<ul>'+l.map(function(t){ return '<li>'+esc(t)+'</li>' }).join('')+'</ul>':'<span class="rs-l nu">—</span>')+'</div>' }).join('')+'</div></div>'+
    R.bloco('Causa raiz'+(a.principal?' · '+a.principal:''), a.raiz, 12)+rodapeAn(a)});
}

/* ---------- PDF e gravação ---------- */
function nomePdf(i, modo){ return String(numDe(i)||'incidencia').replace(/[\\/:*?"<>|]/g,'-')+' - '+modo+'.pdf' }
function carregar(src, ok){ if(ok()) return Promise.resolve(); return new Promise(function(res,rej){ var sc=document.createElement('script'); sc.src=src; sc.onload=res; sc.onerror=function(){ rej(new Error('sem ligação à biblioteca de PDF')) }; document.head.appendChild(sc) }) }
async function gerarPdf(i, modo){
  A.toast('A gerar o PDF…');
  await carregar('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', function(){ return window.jspdf&&window.jspdf.jsPDF });
  await carregar('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', function(){ return window.html2canvas });
  var R=Q2.rs, pags=[R.html(i.tipo, i, 'pt'), pagPorques(i)]; if(modo==='ishikawa+5whys') pags.push(pagIshikawa(i));
  var fr=document.createElement('iframe'); fr.setAttribute('aria-hidden','true'); fr.style.cssText='position:fixed;left:-10000px;top:0;width:820px;height:1200px;border:0'; document.body.appendChild(fr);
  try{
    var d=fr.contentDocument; d.open(); d.write(R.documento(nomePdf(i,modo), pags.join(''))); d.close();
    await new Promise(function(res){ if(d.readyState==='complete') res(); else fr.onload=res; setTimeout(res,3000) });
    try{ await d.fonts.ready }catch(e){}
    await Promise.all(Array.prototype.map.call(d.images,function(im){ return im.complete? null : new Promise(function(r){ im.onload=im.onerror=r }) }));
    var doc=new window.jspdf.jsPDF({orientation:'p',unit:'mm',format:'a4',compress:true}), els=d.querySelectorAll('.rs');
    for(var k=0;k<els.length;k++){
      var cv=await window.html2canvas(els[k],{scale:2,backgroundColor:'#ffffff',logging:false}), w=186, h=cv.height*w/cv.width;
      if(h>273){ w=w*273/h; h=273 } if(k) doc.addPage(); doc.addImage(cv.toDataURL('image/jpeg',0.92),'JPEG',(210-w)/2,12,w,h);
    }
    var bytes=new Uint8Array(doc.output('arraybuffer'));
  } finally { fr.remove() }
  var nome=nomePdf(i,modo), ano=String(i.dataReclamacao||i.dataIncidencia||A.today()).slice(0,4);
  try{ await gravar(nome, bytes, ano) }
  catch(e){ if(e && e.name==='AbortError'){ descarregar(nome, bytes); return } A.toast('Não foi possível gravar na pasta ('+(e&&e.message||e)+'): o PDF foi descarregado.'); descarregar(nome, bytes) }
}
function descarregar(nome, bytes){ var u=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})), l=document.createElement('a'); l.href=u; l.download=nome; document.body.appendChild(l); l.click(); l.remove(); setTimeout(function(){ URL.revokeObjectURL(u) },30000) }
var IDB=null;
function idb(){ if(IDB) return IDB; IDB=new Promise(function(res){ try{ var r=indexedDB.open('flow_q',1); r.onupgradeneeded=function(){ r.result.createObjectStore('c') }; r.onsuccess=function(){ res(r.result) }; r.onerror=function(){ res(null) } }catch(e){ res(null) } }); return IDB }
/* pasta escolhida uma vez: "Folhas de Rosto" direta, ou "Registos" / "<ano>" e entra em <ano>/Folhas de Rosto */
async function gravar(nome, bytes, ano){
  if(!window.showDirectoryPicker){ descarregar(nome, bytes); A.toast('Este browser não grava em pastas: PDF descarregado. Mova-o para Registos/'+ano+'/Folhas de Rosto.'); return }
  var d=await idb(), h=d? await new Promise(function(res){ try{ var q=d.transaction('c').objectStore('c').get('pastaRostos'); q.onsuccess=function(){ res(q.result||null) }; q.onerror=function(){ res(null) } }catch(e){ res(null) } }) : null;
  if(h){ try{ if((await h.queryPermission({mode:'readwrite'}))!=='granted' && (await h.requestPermission({mode:'readwrite'}))!=='granted') h=null }catch(e){ h=null } }
  if(!h){ A.toast('Escolha a pasta Registos (ou Folhas de Rosto) do SharePoint sincronizada neste computador.');
    h=await window.showDirectoryPicker({id:'flow-rostos', mode:'readwrite'}); if(d) try{ d.transaction('c','readwrite').objectStore('c').put(h,'pastaRostos') }catch(e){} }
  var alvo=h, n=A.norm(h.name||'');
  if(/^\d{4}$/.test(h.name)) alvo=await h.getDirectoryHandle('Folhas de Rosto',{create:true});
  else if(n.indexOf('folhas de rosto')<0) alvo=await (await h.getDirectoryHandle(ano,{create:true})).getDirectoryHandle('Folhas de Rosto',{create:true});
  var w=await (await alvo.getFileHandle(nome,{create:true})).createWritable(); await w.write(bytes); await w.close();
  A.toast('PDF gravado em '+(alvo===h? h.name : h.name+(/^\d{4}$/.test(h.name)?'':'/'+ano)+'/Folhas de Rosto')+' como '+nome+'.');
}
})();
