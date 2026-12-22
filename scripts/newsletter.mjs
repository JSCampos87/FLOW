// Newsletter semanal do FLOW: imagens dos ecrãs, vídeo de 30 s e ficheiros para o ecrã Configuração › Newsletter.
// Uso:
//   node scripts/newsletter.mjs login              abre o Edge do perfil da newsletter: entre no FLOW uma vez (fica guardado)
//   node scripts/newsletter.mjs <pasta-da-edicao>  ex.: node scripts/newsletter.mjs 2026-W52
// A pasta fica em %LOCALAPPDATA%\FLOW\newsletter\<id>\ (fora do Git: as imagens têm dados da fábrica) e tem de ter o edicao.json:
//   {id, semana, titulo, assunto, intro, itens:[{titulo, texto, curto, setor, rota}]}   (rota = o que vem depois do # no FLOW, ex.: prepress)
// Gera: shot_<i>.png (ecrã), img_<i>.jpg (para o email), slides/*.png, capa.jpg, flow-novidades-<id>.mp4 e pronto.json.
// O vídeo: H.264 (main, yuv420p), 1280×720, 30 fps, faststart e som mudo AAC: abre no Outlook, Gmail, telemóvel e Teams.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCAL = process.env.LOCALAPPDATA;
const BASE = path.join(LOCAL, 'FLOW', 'newsletter');
const PERFIL = path.join(LOCAL, 'FLOW', 'edge-newsletter');
const SITE = 'https://flow-graphicsleader.web.app/';
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(p => fs.existsSync(p));
function ffmpeg() {
  const links = path.join(LOCAL, 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe'); if (fs.existsSync(links)) return links;
  const pk = path.join(LOCAL, 'Microsoft', 'WinGet', 'Packages');
  for (const d of fs.existsSync(pk) ? fs.readdirSync(pk).filter(n => /^Gyan\.FFmpeg/i.test(n)) : []) {
    for (const s of fs.readdirSync(path.join(pk, d))) { const f = path.join(pk, d, s, 'bin', 'ffmpeg.exe'); if (fs.existsSync(f)) return f; }
  }
  return 'ffmpeg';
}
const FF = ffmpeg();
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const url = p => pathToFileURL(p).href;

if (process.argv[2] === 'login') {
  fs.mkdirSync(PERFIL, { recursive: true });
  spawn(EDGE, ['--user-data-dir=' + PERFIL, '--no-first-run', SITE], { detached: true, stdio: 'ignore' }).unref();
  console.log('Entre no FLOW na janela do Edge que abriu e feche-a no fim. Fica guardado no perfil ' + PERFIL);
  process.exit(0);
}

const arg = process.argv[2];
if (!arg) { console.error('Indique a pasta da edição (ex.: 2026-W52) ou "login".'); process.exit(1); }
const DIR = path.isAbsolute(arg) ? arg : path.join(BASE, arg);
const ed = JSON.parse(fs.readFileSync(path.join(DIR, 'edicao.json'), 'utf8'));
ed.id = ed.id || path.basename(DIR);
fs.mkdirSync(path.join(DIR, 'slides'), { recursive: true });

function edge(args) { execFileSync(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--force-device-scale-factor=1', ...args], { stdio: 'ignore', timeout: 120000 }); }
function foto(alvo, png, w, h, perfil, espera) {
  edge([...(perfil ? ['--user-data-dir=' + PERFIL] : []), '--window-size=' + w + ',' + h, '--virtual-time-budget=' + (espera || 4000), '--screenshot=' + png, alvo]);
  if (!fs.existsSync(png)) throw new Error('Sem imagem: ' + alvo);
}
function ff(args) { execFileSync(FF, ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' }); }

// 1. imagens dos ecrãs do FLOW: Edge sem janela com o perfil da newsletter, pelo protocolo de depuração (espera mesmo pelos dados)
async function ecras(lista) {
  if (!lista.length) return;
  const PORTA = 9339, pr = spawn(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--remote-debugging-port=' + PORTA, '--user-data-dir=' + PERFIL, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
  const dorme = ms => new Promise(r => setTimeout(r, ms));
  try {
    let alvos = null; for (let k = 0; k < 40 && !alvos; k++) { try { alvos = await (await fetch('http://127.0.0.1:' + PORTA + '/json/list')).json(); } catch (e) { await dorme(250); } }
    const pg = (alvos || []).find(t => t.type === 'page'); if (!pg) throw new Error('O Edge não abriu (feche as janelas do perfil da newsletter).');
    const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('sem ligação ao Edge')); });
    let id = 0; const esp = {}; ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && esp[m.id]) { esp[m.id](m); delete esp[m.id]; } };
    const cmd = (method, params) => new Promise(r => { const i = ++id; esp[i] = r; ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
    const val = async expr => ((await cmd('Runtime.evaluate', { expression: expr, returnByValue: true })).result || {}).result?.value;
    await cmd('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await cmd('Page.navigate', { url: SITE });
    let ok = false; for (let k = 0; k < 60 && !ok; k++) { await dorme(500); ok = await val('!!(window.App && App.S && App.S.db && App.S.uid && App.S.booted)'); }
    if (!ok) throw new Error('Sem sessão no FLOW: corra "node scripts/newsletter.mjs login", entre no FLOW e feche a janela.');
    await dorme(5000);
    for (const x of lista) { console.log('Ecrã ' + x.n + ': #' + x.rota); await val('location.hash=' + JSON.stringify('#' + x.rota)); await dorme(4000);
      /* aba a mostrar (ex.: Gráficos, Indicadores): ecrãs com nomes e dados de saúde mostram-se só pelos indicadores */
      if (x.aba) { await val('(function(t){var b=[].slice.call(document.querySelectorAll(".tabs [role=tab]")).filter(function(e){return e.textContent.trim()===t})[0]; if(b) b.click(); return !!b})(' + JSON.stringify(x.aba) + ')'); await dorme(3500); }
      await val('(function(){var s=document.getElementById("nlHide")||document.head.appendChild(document.createElement("style")); s.id="nlHide"; s.textContent="#toast,.toast{display:none!important}"})()');
      const r = await cmd('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(x.png, Buffer.from(r.result.data, 'base64')); }
    ws.close();
  } finally { pr.kill(); }
}
await ecras(ed.itens.map((it, i) => ({ n: i + 1, rota: it.rota, aba: it.aba, png: path.join(DIR, 'shot_' + (i + 1) + '.png') })).filter(x => x.rota && !fs.existsSync(x.png)));
ed.itens.forEach((it, i) => {
  const png = path.join(DIR, 'shot_' + (i + 1) + '.png');
  if (fs.existsSync(png)) { ff(['-i', png, '-vf', 'scale=1168:-2', '-q:v', '4', path.join(DIR, 'img_' + (i + 1) + '.jpg')]); it.img = 'img_' + (i + 1) + '.jpg'; it.shot = png; }
});

// 2. diapositivos do vídeo (HTML com as cores e letras do FLOW, 1280×720)
const A = f => url(path.join(ROOT, 'assets', f));
const CSS = `@import url('https://fonts.googleapis.com/css2?family=Barlow:wght@400;600;700&family=Barlow+Condensed:wght@600;700&display=swap');
*{box-sizing:border-box;margin:0}body{width:1280px;height:720px;overflow:hidden;font-family:Barlow,"Segoe UI",sans-serif;color:#14212b;background:#f3f5f3}
.h{font-family:"Barlow Condensed","Arial Narrow",sans-serif}.logo{position:absolute;left:56px;top:44px;height:46px}
.tag{display:inline-block;padding:6px 14px;border-radius:20px;background:#e2f0e7;color:#0f4426;font:700 18px Barlow;letter-spacing:.06em;text-transform:uppercase}
.num{display:inline-flex;align-items:center;justify-content:center;width:54px;height:54px;border-radius:50%;background:#176b3a;color:#fff;font:700 28px "Barlow Condensed"}
.bar{position:absolute;left:0;bottom:0;height:10px;background:#176b3a}`;
function pagina(nome, corpo) { const f = path.join(DIR, 'slides', nome + '.html'); fs.writeFileSync(f, '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' + CSS + '</style></head><body>' + corpo + '</body></html>'); return f; }
const n = ed.itens.length, slides = [];
const intro = (play) => `<img class="logo" src="${A('logo.png')}">
  <div style="position:absolute;left:56px;top:170px;width:470px"><div class="tag">${esc(ed.semana || '')}</div>
  <h1 class="h" style="font-size:104px;line-height:.95;margin:22px 0 18px;color:#0f4426">Novidades<br>do FLOW</h1>
  <p style="font-size:28px;color:#5a6771">${n} novidades que chegaram ao FLOW esta semana</p></div>
  <img src="${A('banner.jpg')}" style="position:absolute;right:-230px;bottom:20px;width:1000px;mix-blend-mode:multiply">
  ${play ? '<div style="position:absolute;left:560px;top:280px;width:160px;height:160px;border-radius:50%;background:rgba(15,68,38,.88);display:flex;align-items:center;justify-content:center"><div style="width:0;height:0;border-left:58px solid #fff;border-top:36px solid transparent;border-bottom:36px solid transparent;margin-left:14px"></div></div>' : ''}
  <div class="bar" style="width:100%"></div>`;
slides.push(pagina('00_intro', intro(false)));
const capaHtml = pagina('capa', intro(true));
ed.itens.forEach((it, i) => {
  const curto = it.curto || (String(it.texto || '').length > 150 ? String(it.texto).slice(0, 147).replace(/\s+\S*$/, '') + '…' : it.texto || '');
  slides.push(pagina(String(i + 1).padStart(2, '0') + '_item', `<img src="${A('logo.png')}" style="position:absolute;left:48px;top:36px;height:30px">
    <div style="position:absolute;left:48px;top:120px;width:410px"><div style="display:flex;align-items:center;gap:14px"><span class="num">${i + 1}</span><span class="tag">${esc(it.setor || '')}</span></div>
    <h2 class="h" style="font-size:52px;line-height:1.02;margin:26px 0 18px">${esc(it.titulo)}</h2><p style="font-size:24px;line-height:1.4;color:#33414b">${esc(curto)}</p></div>
    ${it.shot ? `<div style="position:absolute;left:480px;top:122px;width:768px;height:480px;border-radius:16px;overflow:hidden;box-shadow:0 18px 50px rgba(20,33,43,.22);border:1px solid #dde3df;background:#fff"><img src="${url(it.shot)}" style="width:100%;display:block"></div>` : ''}
    <div class="bar" style="width:${Math.round((i + 1) / n * 100)}%"></div>`));
});
slides.push(pagina('99_fim', `<img src="${A('banner.jpg')}" style="position:absolute;left:0;top:70px;width:1280px">
  <div style="position:absolute;left:0;right:0;bottom:70px;text-align:center"><p class="h" style="font-size:46px;color:#0f4426">Experimenta já no FLOW</p>
  <p style="font-size:24px;color:#5a6771;margin-top:8px">Tens uma ideia? Carrega em <b>Sugestão</b>, no topo de qualquer ecrã.</p></div><div class="bar" style="width:100%"></div>`));
const pngs = slides.map(f => { const p = f.replace(/\.html$/, '.png'); foto(url(f), p, 1280, 720, false, 3000); return p; });
foto(url(capaHtml), capaHtml.replace(/\.html$/, '.png'), 1280, 720, false, 3000);
ff(['-i', capaHtml.replace(/\.html$/, '.png'), '-vf', 'scale=1168:-2', '-q:v', '4', path.join(DIR, 'capa.jpg')]);

// 3. vídeo de 30 s: intro 3,5 s + novidades + fim 4 s, com transições de 0,5 s
const T = 30, X = 0.5, di = 3.5, df = 4, dItem = Math.max(3, Math.min(6, (T - X - di - df) / n));
const dur = pngs.map((p, i) => i === 0 ? di : i === pngs.length - 1 ? df : dItem);
const inputs = [], fil = [];
pngs.forEach((p, i) => { inputs.push('-loop', '1', '-t', String(dur[i] + X), '-i', p); fil.push(`[${i}:v]scale=1280:720,setsar=1,format=yuv420p,fps=30[v${i}]`); });
// cada entrada dura dur+X; a cadeia tem L segundos e a transição seguinte começa em L-X
let ult = 'v0', L = dur[0] + X;
for (let i = 1; i < pngs.length; i++) { const t = i === 1 || i === pngs.length - 1 ? 'fade' : 'smoothleft'; fil.push(`[${ult}][v${i}]xfade=transition=${t}:duration=${X}:offset=${(L - X).toFixed(2)}[x${i}]`); L += dur[i]; ult = 'x' + i; }
const total = L;
const video = 'flow-novidades-' + ed.id + '.mp4';
ff([...inputs, '-f', 'lavfi', '-t', String(total), '-i', 'anullsrc=r=44100:cl=stereo', '-filter_complex', fil.join(';'), '-map', '[' + ult + ']', '-map', pngs.length + ':a',
  '-t', String(total), '-c:v', 'libx264', '-profile:v', 'main', '-level', '3.1', '-pix_fmt', 'yuv420p', '-r', '30', '-crf', '24', '-preset', 'slow', '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart', path.join(DIR, video)]);

// 4. pronto.json para o ecrã Newsletter
const pronto = { id: ed.id, semana: ed.semana, titulo: ed.titulo, assunto: ed.assunto || ed.titulo, intro: ed.intro, capa: 'capa.jpg', video,
  itens: ed.itens.map(it => ({ titulo: it.titulo, texto: it.texto, setor: it.setor || '', img: it.img || '' })) };
fs.writeFileSync(path.join(DIR, 'pronto.json'), JSON.stringify(pronto, null, 2));
const mb = f => (fs.statSync(path.join(DIR, f)).size / 1048576).toFixed(1);
console.log(`Pronto: ${DIR}\n  vídeo ${video} (${total.toFixed(1)} s, ${mb(video)} MB) · ${n} novidades\n  No FLOW: Configuração › Newsletter › escolher todos os ficheiros desta pasta.`);
