// Prepress › MM novo (pedido do João, 22/12/2026): lista dos MM (8000…) já produzidos, tirada das bases de dados anuais de produção
// (BD!_AAAA.xlsx, folha "SAP Document Export", coluna "Material (OF)"). Um MM é novo se não foi produzido em nenhum dos anos lidos.
// Lê os ficheiros em streaming (são grandes: ~200 MB) e grava %LOCALAPPDATA%\FLOW\historico\mm_produzidos.csv  (MM;último ano;n.º OF).
// Com --enviar, entra no FLOW (Edge escondido, conta guardada; ver mm_produzidos.ps1) e junta a lista a prep/_mmconh (Prepress.juntarProduzidos).
// Depois disso a lista mantém-se sozinha: kpi_fiori.mjs junta, todas as semanas, os MM produzidos na semana importada. Os dados da empresa nunca entram no Git.
// Uso: node scripts/mm_produzidos.mjs "…\BD!2024Final.xlsx" "…\BD!_2025.xlsx" "…\BD!_2026.xlsx" [--enviar]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';

const ENVIAR = process.argv.includes('--enviar'), FICHS = process.argv.slice(2).filter(a => a !== '--enviar');
if (!FICHS.length || FICHS.some(f => !fs.existsSync(f))) { console.error('Uso: node scripts/mm_produzidos.mjs "BD!_AAAA.xlsx" […]'); process.exit(1); }
const log = (...m) => console.log(new Date().toISOString().slice(11, 19), ...m);

function entradas(fd, tam) {
  const n = Math.min(tam, 65557), b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, tam - n);
  const e = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])); if (e < 0) throw new Error('Não é um ficheiro .xlsx válido.');
  const nE = b.readUInt16LE(e + 10), cdTam = b.readUInt32LE(e + 12), cdOff = b.readUInt32LE(e + 16), cd = Buffer.alloc(cdTam); fs.readSync(fd, cd, 0, cdTam, cdOff);
  const L = {}; let p = 0;
  for (let i = 0; i < nE; i++) { const met = cd.readUInt16LE(p + 10), comp = cd.readUInt32LE(p + 20), unc = cd.readUInt32LE(p + 24), nl = cd.readUInt16LE(p + 28), xl = cd.readUInt16LE(p + 30), cl = cd.readUInt16LE(p + 32), loc = cd.readUInt32LE(p + 42);
    L[cd.toString('utf8', p + 46, p + 46 + nl)] = { met, comp, unc, loc }; p += 46 + nl + xl + cl; }
  return L;
}
function abrir(fd, z) { const h = Buffer.alloc(30); fs.readSync(fd, h, 0, 30, z.loc); const ini = z.loc + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
  const s = fs.createReadStream(null, { fd, start: ini, end: ini + z.comp - 1, autoClose: false }); return z.met === 8 ? s.pipe(zlib.createInflateRaw()) : s; }
async function texto(fd, z) { const c = []; for await (const x of abrir(fd, z)) c.push(x); return Buffer.concat(c).toString('utf8'); }
const xmlTxt = s => s.replace(/<rPh[\s\S]*?<\/rPh>/g, '').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
function colIdx(l) { let n = 0; for (const ch of l) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; }
const reC = /<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;

const MM = {};   // mm -> {ano, ofs:Set}
for (const FICH of FICHS) {
  const ano = +((/20\d\d/.exec(path.basename(FICH)) || [])[0] || 0);
  const fd = fs.openSync(FICH, 'r'), Z = entradas(fd, fs.fstatSync(fd).size);
  const wbx = await texto(fd, Z['xl/workbook.xml']), rels = await texto(fd, Z['xl/_rels/workbook.xml.rels']);
  const alvoDe = id => 'xl/' + new RegExp('Id="' + id + '"[^>]*Target="([^"]+)"').exec(rels)[1].replace(/^\/?xl\//, '');
  const folhas = [...wbx.matchAll(/<sheet [^>]*>/g)].map(m => ({ nome: xmlTxt((/name="([^"]*)"/.exec(m[0]) || [])[1] || ''), id: (/r:id="([^"]+)"/.exec(m[0]) || [])[1] }));
  /* a folha do export do SAP; sem ela, a maior folha do livro */
  let f = folhas.find(x => x.nome === 'SAP Document Export');
  if (!f) f = folhas.map(x => Object.assign(x, { t: (Z[alvoDe(x.id)] || {}).unc || 0 })).sort((a, b) => b.t - a.t)[0];
  const alvo = alvoDe(f.id);
  const SS = []; if (Z['xl/sharedStrings.xml']) (await texto(fd, Z['xl/sharedStrings.xml'])).replace(/<si>([\s\S]*?)<\/si>/g, (m, x) => { SS.push(xmlTxt(x)); return ''; });
  log(path.basename(FICH), '· ano', ano, '· folha', f.nome);
  let cM = -1, cO = -1, n = 0, resto = '';
  const val = (at, ct) => { const vv = /<v>([\s\S]*?)<\/v>/.exec(ct); if (/t="s"/.test(at)) return vv ? SS[+vv[1]] : ''; if (/t="inlineStr"/.test(at)) return xmlTxt(ct); return vv ? xmlTxt(vv[1]) : ''; };
  for await (const ch of abrir(fd, Z[alvo])) { resto += ch.toString('utf8'); let p;
    while ((p = resto.indexOf('</row>')) >= 0) { const x = resto.slice(resto.indexOf('<row'), p); resto = resto.slice(p + 6); let m; reC.lastIndex = 0;
      if (cM < 0) { while ((m = reC.exec(x))) { const t = String(val(m[2], m[3] || '')).trim().toLowerCase(); if (t === 'material (of)') cM = colIdx(m[1]); if (t === 'ordem') cO = colIdx(m[1]); } if (++n > 20 && cM < 0) throw new Error('Sem a coluna "Material (OF)" em ' + FICH); continue; }
      let mm = '', of = '';
      while ((m = reC.exec(x))) { const i = colIdx(m[1]); if (i === cM) mm = String(val(m[2], m[3] || '')).trim(); else if (i === cO) of = String(val(m[2], m[3] || '')).trim(); }
      if (/^[1-9]\d{9}$/.test(mm)) { const r = MM[mm] || (MM[mm] = { ano: 0, ofs: new Set() }); if (ano > r.ano) r.ano = ano; if (of) r.ofs.add(of); }
      if (++n % 200000 === 0) log(n, 'linhas'); } }
  fs.closeSync(fd); log(n, 'linhas ·', Object.keys(MM).length, 'MM até agora');
}
const dir = path.join(process.env.LOCALAPPDATA || '.', 'FLOW', 'historico'); fs.mkdirSync(dir, { recursive: true });
const dest = path.join(dir, 'mm_produzidos.csv');
fs.writeFileSync(dest, 'MM;Ultimo ano;OF\r\n' + Object.keys(MM).sort().map(k => k + ';' + MM[k].ano + ';' + MM[k].ofs.size).join('\r\n') + '\r\n');
log('Gravado', dest, '·', Object.keys(MM).length, 'MM');

/* ---------- --enviar: junta a lista no FLOW ---------- */
if (ENVIAR) {
  const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(f => fs.existsSync(f));
  const PERFIL = path.join(process.env.LOCALAPPDATA, 'FLOW', 'edge-kpi'), sleep = ms => new Promise(r => setTimeout(r, ms)), port = 9300 + Math.floor(Math.random() * 500);
  const pr = spawn(EDGE, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + PERFIL, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  try {
    let pg; for (let i = 0; i < 80 && !pg; i++) { try { pg = (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find(t => t.type === 'page'); } catch (e) {} if (!pg) await sleep(500); }
    const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; }); let id = 0; const esp = {};
    ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && esp[d.id]) { esp[d.id](d); delete esp[d.id]; } };
    const send = (method, params = {}) => new Promise(r => { const i = ++id; esp[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'erro'); return r.result?.result?.value; };
    const esperar = async (e, ms) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await ev(e)) return true; } catch (x) {} await sleep(1000); } return false; };
    await send('Page.navigate', { url: 'https://flow-graphicsleader.web.app/#prepress' });
    await esperar("!!document.getElementById('lgE') || !!(window.App && App.S && App.S.booted && App.S.uid)", 90000);
    if (await ev("!!document.getElementById('lgE')")) await ev('(function(){ document.getElementById("lgE").value=' + JSON.stringify(process.env.FLOW_EMAIL || '') + '; document.getElementById("lgP").value=' + JSON.stringify(process.env.FLOW_PASS || '') + '; document.getElementById("lgF").requestSubmit(); return 1 })()');
    if (!await esperar('!!(window.Prepress && Prepress.juntarProduzidos && App.S.booted && App.S.uid)', 120000)) throw new Error('FLOW: sem a Preparação (login?).');
    await sleep(4000);
    const m = {}; Object.keys(MM).forEach(k => { m[k] = String(MM[k].ano || ''); });
    log('FLOW:', await ev('Prepress.juntarProduzidos(' + JSON.stringify(m) + ').then(function(x){ return JSON.stringify(x) })'));
    ws.close();
  } finally { pr.kill(); }
}
