/* Configuração › Newsletter (#newsletter, pedido do João, 22/12/2026).
   Newsletter semanal com as novidades do FLOW, por email, a todos os utilizadores registados com email (em BCC).
   A edição é preparada no PC pelo scripts/newsletter.mjs (imagens dos ecrãs e vídeo de 30 s) numa pasta
   %LOCALAPPDATA%\FLOW\newsletter\<AAAA-Wnn>\ com pronto.json, capa.jpg, img_1.jpg… e o vídeo .mp4.
   Aqui: escolher os ficheiros dessa pasta › pré-visualizar › «Enviar-me um teste» › «Enviar a todos».
   Envio pelo Apps Script (versão 8: bcc e até 15 imagens no corpo); o vídeo segue em anexo.
   Fica registado em config/newsletter {ultima, historico}. Só o master vê este ecrã.
   As cores do email são fixas (os clientes de email não leem as variáveis do flow.css): são as de css/flow.css. */
(function(){
var A=App, S=A.S, $=A.$, esc=A.esc, C='var(--c-cfg)', MOD='Configuração';
var K={brand:'#176b3a', deep:'#0f4426', soft:'#e2f0e7', fg:'#14212b', muted:'#5a6771', line:'#dde3df', bg:'#f3f5f3'};
var E={ed:null, files:{}, urls:{}, b64:{}};
function master(){ return S.nivel==='master' || !!S.admin }
A.TOOLOK.newsletter=master;
function cfg(){ return A.cfg('newsletter')||{} }
function destinatarios(){ var vistos={};
  return A.list('utilizadores').filter(function(u){ var e=String(u.email||'').trim().toLowerCase(); if(!e || !u.nivel || u.nivel==='pendente' || u.nivel==='posto' || u.bloqueado || vistos[e]) return false; vistos[e]=1; return true })
    .map(function(u){ return String(u.email).trim().toLowerCase() }).sort() }
function lerB64(f){ return new Promise(function(res, rej){ var r=new FileReader(); r.onload=function(){ res(String(r.result).split(',')[1]) }; r.onerror=rej; r.readAsDataURL(f) }) }
async function assetB64(p){ var r=await fetch(p); if(!r.ok) throw new Error(p); return lerB64(await r.blob()) }
function mb(n){ return (n/1048576).toFixed(1).replace('.',',')+' MB' }

/* corpo do email (tabelas e estilos inline: Outlook, Gmail e telemóvel) */
function corpo(ed, src){
  var f='font-family:Segoe UI,Arial,Helvetica,sans-serif;', it=ed.itens||[];
  return '<!DOCTYPE html><html><body style="margin:0;padding:0;background:'+K.bg+'">'+
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:'+K.bg+'"><tr><td align="center" style="padding:20px 10px">'+
  '<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="width:640px;max-width:100%;background:#fff;border:1px solid '+K.line+';border-radius:12px;overflow:hidden">'+
  /* cabeçalho com os logótipos */
  '<tr><td style="padding:20px 28px;border-bottom:3px solid '+K.brand+'"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>'+
    '<td><img src="'+src('logo')+'" width="190" alt="Hinojosa Packaging Graphicsleader" style="display:block;width:190px;height:auto;border:0"></td>'+
    '<td align="right" style="'+f+'font-size:13px;color:'+K.muted+'">Novidades do FLOW<br><b style="color:'+K.fg+';font-size:15px">'+esc(ed.semana||'')+'</b></td></tr></table></td></tr>'+
  /* título e introdução */
  '<tr><td style="padding:26px 28px 6px;'+f+'"><h1 style="margin:0 0 10px;font-size:26px;line-height:1.2;color:'+K.deep+'">'+esc(ed.titulo||'Novidades do FLOW')+'</h1>'+
    '<p style="margin:0;font-size:15px;line-height:1.55;color:'+K.fg+'">'+esc(ed.intro||'')+'</p></td></tr>'+
  /* capa do vídeo */
  (ed.capa? '<tr><td style="padding:18px 28px 4px"><img src="'+src('capa')+'" width="584" alt="Vídeo das novidades" style="display:block;width:100%;max-width:584px;height:auto;border:0;border-radius:10px">'+
    '<p style="margin:8px 0 0;'+f+'font-size:13px;color:'+K.muted+'">&#9654; Vídeo de 30 segundos em anexo: <b>'+esc(ed.video||'')+'</b></p></td></tr>' : '')+
  /* novidades */
  it.map(function(x, i){ return '<tr><td style="padding:22px 28px 4px;'+f+'">'+
    '<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:'+K.brand+';color:#fff;border-radius:14px;width:28px;height:28px;text-align:center;font-weight:700;font-size:14px">'+(i+1)+'</td>'+
    '<td style="padding-left:10px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:'+K.muted+'">'+esc(x.setor||'')+'</td></tr></table>'+
    '<h2 style="margin:10px 0 6px;font-size:19px;line-height:1.3;color:'+K.fg+'">'+esc(x.titulo||'')+'</h2>'+
    '<p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:'+K.fg+'">'+esc(x.texto||'')+'</p>'+
    (x.img? '<img src="'+src('img'+(i+1))+'" width="584" alt="'+esc(x.titulo||'')+'" style="display:block;width:100%;max-width:584px;height:auto;border:1px solid '+K.line+';border-radius:10px">' : '')+'</td></tr>' }).join('')+
  /* chamada */
  '<tr><td align="center" style="padding:28px 28px 8px;'+f+'"><a href="https://flow-graphicsleader.web.app" style="display:inline-block;background:'+K.brand+';color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:12px 26px;border-radius:9px">Abrir o FLOW</a>'+
    '<p style="margin:14px 0 0;font-size:13px;line-height:1.5;color:'+K.muted+'">Tens uma ideia para o FLOW? Carrega em <b>Sugestão</b>, no topo de qualquer ecrã. Muitas destas novidades nasceram assim.</p></td></tr>'+
  /* banner do FLOW */
  '<tr><td style="padding:22px 0 0"><img src="'+src('banner')+'" width="640" alt="FLOW" style="display:block;width:100%;max-width:640px;height:auto;border:0"></td></tr>'+
  '</table><p style="'+f+'font-size:11px;color:'+K.muted+';margin:12px 0 0">FLOW · Hinojosa Packaging Graphicsleader · email interno, enviado a todos os utilizadores do FLOW</p></td></tr></table></body></html>' }
function texto(ed){ return (ed.titulo||'Novidades do FLOW')+'\n\n'+(ed.intro||'')+'\n\n'+(ed.itens||[]).map(function(x, i){ return (i+1)+'. '+x.titulo+'\n'+x.texto }).join('\n\n')+'\n\nVídeo em anexo. https://flow-graphicsleader.web.app' }

/* ler os ficheiros da pasta da edição */
async function abrir(files){
  var F={}; [].slice.call(files).forEach(function(f){ F[f.name.toLowerCase()]=f });
  var j=F['pronto.json']; if(!j) throw new Error('Falta o pronto.json: escolha todos os ficheiros da pasta da edição.');
  var ed=JSON.parse(await j.text()), falta=[];
  (ed.itens||[]).forEach(function(x){ if(x.img && !F[x.img.toLowerCase()]) falta.push(x.img) });
  if(ed.capa && !F[ed.capa.toLowerCase()]) falta.push(ed.capa); if(ed.video && !F[ed.video.toLowerCase()]) falta.push(ed.video);
  if(falta.length) throw new Error('Faltam ficheiros: '+falta.join(', '));
  Object.keys(E.urls).forEach(function(k){ URL.revokeObjectURL(E.urls[k]) });
  E.ed=ed; E.files=F; E.urls={}; E.b64={};
  Object.keys(F).forEach(function(n){ if(/\.(jpe?g|png|mp4)$/.test(n)) E.urls[n]=URL.createObjectURL(F[n]) });
}
function previa(){ var ed=E.ed, u=function(n){ return E.urls[String(n||'').toLowerCase()]||'' };
  return corpo(ed, function(k){ return k==='logo'? 'assets/logo-graphicsleader.png' : k==='banner'? 'assets/banner.jpg' : k==='capa'? u(ed.capa) : u((ed.itens[+k.slice(3)-1]||{}).img) }) }
async function enviar(todos){
  var ed=E.ed, inline=[{cid:'logo', mime:'image/png', b64:await assetB64('assets/logo-graphicsleader.png')}, {cid:'banner', mime:'image/jpeg', b64:await assetB64('assets/banner.jpg')}];
  if(ed.capa) inline.push({cid:'capa', mime:'image/jpeg', b64:await lerB64(E.files[ed.capa.toLowerCase()])});
  for(var i=0; i<(ed.itens||[]).length; i++){ var x=ed.itens[i]; if(x.img) inline.push({cid:'img'+(i+1), mime:/png$/i.test(x.img)? 'image/png' : 'image/jpeg', b64:await lerB64(E.files[x.img.toLowerCase()])}) }
  var anexos=ed.video? [{name:ed.video, mime:'video/mp4', b64:await lerB64(E.files[ed.video.toLowerCase()])}] : [];
  var html=corpo(ed, function(k){ return 'cid:'+k }), eu=S.email, bcc=todos? destinatarios() : [];
  var r=await A.mail.send(eu, '', ed.assunto||ed.titulo||'Novidades do FLOW', texto(ed), anexos, {html:html, inline:inline, bcc:bcc, semAssinatura:true});
  if(todos){ var c=cfg(), reg={id:ed.id||'', titulo:ed.titulo||'', em:A.nowIso(), por:S.names[S.uid]||eu, n:r.bcc!=null? r.bcc : bcc.length, fora:r.bccFora||[]};
    await A.put('config', 'newsletter', Object.assign({}, A.clean(c), {ultima:reg, historico:[reg].concat(c.historico||[]).slice(0, 60)})) }
  return r }

A.register('newsletter',{
  html:function(){
    var head=A.head({c:C, mod:MOD, title:'Newsletter', p:'Novidades da semana por email a todos os utilizadores do FLOW (em BCC), com as imagens dos ecrãs e um vídeo de 30 segundos em anexo.'});
    if(!master()) return head+'<div class="panel empty">Só o master envia a newsletter.</div>';
    var c=cfg(), d=destinatarios(), ed=E.ed, h=(c.historico||[]);
    var tam=ed? Object.keys(E.files).reduce(function(s,n){ return s+(/\.(jpe?g|png|mp4)$/.test(n)? E.files[n].size : 0) },0) : 0;
    return head+(A.mail.ok()? '' : '<div class="banner">Configure primeiro o Apps Script em Configuração › Email (versão 8 ou mais recente).</div>')+
      '<div class="grid2"><div class="panel"><div class="ph"><h2>Edição</h2></div>'+
        '<p class="small muted" style="margin:0 0 10px">Escolha <b>todos</b> os ficheiros da pasta da edição (<span class="mono">%LOCALAPPDATA%\\FLOW\\newsletter\\'+esc(ed&&ed.id||'AAAA-Wnn')+'</span>): pronto.json, imagens e vídeo.</p>'+
        '<label class="btn'+(ed?'':' primary')+'">Escolher os ficheiros<input type="file" id="nlF" multiple hidden accept=".json,.jpg,.jpeg,.png,.mp4"></label>'+
        (ed? '<dl class="detail" style="margin-top:12px"><div><dt>Edição</dt><dd><b>'+esc(ed.titulo||'')+'</b> · '+esc(ed.semana||'')+'</dd></div><div><dt>Assunto</dt><dd>'+esc(ed.assunto||ed.titulo||'')+'</dd></div>'+
          '<div><dt>Novidades</dt><dd>'+(ed.itens||[]).length+'</dd></div><div><dt>Tamanho</dt><dd>'+mb(tam)+(tam>18e6? ' <span class="pill bad">acima do limite de 20 MB</span>' : '')+'</dd></div></dl>'+
          '<div class="acts" style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="nlTeste">Enviar-me um teste</button><button class="btn primary" id="nlTodos"'+(tam>18e6?' disabled':'')+'>Enviar a todos ('+d.length+')</button></div><p id="nlS" class="small muted"></p>' : '')+'</div>'+
      '<div class="panel"><div class="ph"><h2>Destinatários</h2><span class="pill info">'+d.length+' com email</span></div><p class="small muted" style="margin:0 0 8px">Todos os utilizadores registados com email (sem pendentes nem postos), em BCC: ninguém vê a lista. Os de fora dos domínios autorizados no Apps Script ficam de fora.</p>'+
        '<div class="small" style="max-height:180px;overflow:auto;columns:2">'+d.map(function(e){ return '<div>'+esc(e)+'</div>' }).join('')+'</div>'+
        (h.length? '<h3 style="margin:14px 0 6px">Enviadas</h3>'+A.table(h.slice(0,8),[{l:'Edição',v:function(x){ return esc(x.id||'')+' <span class="small muted">'+esc(x.titulo||'')+'</span>' }},{l:'Enviada',v:function(x){ return '<span class="mono small">'+esc(String(x.em||'').slice(0,16).replace('T',' '))+'</span>' }},{l:'Pessoas',n:1,v:function(x){ return x.n }}]) : '')+'</div></div>'+
      (ed? '<div class="panel" style="margin-top:14px"><div class="ph"><h2>Pré-visualização</h2></div>'+(ed.video? '<video controls preload="metadata" style="width:100%;max-width:640px;border-radius:10px;display:block;margin:0 auto 12px" src="'+E.urls[ed.video.toLowerCase()]+'"></video>' : '')+
        '<iframe id="nlP" title="Pré-visualização do email" style="width:100%;height:900px;border:1px solid var(--line);border-radius:10px;background:var(--surface)"></iframe></div>' : '');
  },
  bind:function(r){
    var st=function(t){ var e=$('nlS'); if(e) e.innerHTML=t };
    if($('nlF')) $('nlF').onchange=async function(){ try{ await abrir(this.files); A.render() }catch(e){ A.toast(e.message||String(e)) } };
    if($('nlP')) $('nlP').srcdoc=previa();
    var go=async function(todos, b){ b.disabled=true; st(todos? 'A enviar a todos…' : 'A enviar o teste…');
      try{ var x=await enviar(todos); st(todos? 'Enviada a '+(x.bcc!=null? x.bcc : destinatarios().length)+' pessoas.'+(x.bccFora&&x.bccFora.length? ' Ficaram de fora (domínio): '+esc(x.bccFora.join(', ')) : '') : 'Teste enviado para '+esc(S.email)+'.'); if(todos) A.toast('Newsletter enviada.') }
      catch(e){ st('<span style="color:var(--bad)">Não foi possível enviar: '+esc(e.message||String(e))+'</span>') } b.disabled=false };
    if($('nlTeste')) $('nlTeste').onclick=function(){ go(false, this) };
    if($('nlTodos')) $('nlTodos').onclick=function(){ var n=destinatarios().length; if(!confirm('Enviar a newsletter a '+n+' pessoas (BCC)?')) return; go(true, this) };
  }
});
})();
