// Indicadores › histórico de anos anteriores (pedido do João, 22/12/2026): lote médio e entradas de 2024 / 2025 para comparar.
// Lê a base de dados anual "BD!_AAAA.xlsx" (folha "SAP Document Export", ~850 mil linhas, ~200 MB: grande demais para o browser),
// em streaming, calcula os factos com o MESMO js/kpi-core.js dos Indicadores e grava um resumo pequeno:
//   %LOCALAPPDATA%\FLOW\historico\kpi_hist_AAAA.json.gz   {ano, fonte, gerado, cols, rows:[[anoSem, sem, ano, mes, maq, of, cli, cort, mat, qOut, ht, setup], …]}
// Depois, em FLOW › Indicadores › Lote médio e entradas › "Histórico", escolhe-se esse ficheiro (fica em flow_kpi_hist/AAAA).
// Os dados da empresa nunca entram no Git (o site é público): o .xlsx e o .json.gz ficam fora do repositório.
// Uso: node --max-old-space-size=8000 scripts/kpi_historico.mjs "C:\...\KPIs Produção\BD!_2025.xlsx"
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const K = require(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'js', 'kpi-core.js'));
const FICH = process.argv[2];
if (!FICH || !fs.existsSync(FICH)) { console.error('Uso: node scripts/kpi_historico.mjs "caminho\\BD!_AAAA.xlsx"'); process.exit(1); }
const log = (...m) => console.log(new Date().toISOString().slice(11, 19), ...m);

/* ---------- zip: lê o diretório central e abre uma entrada em streaming ---------- */
function entradas(fd, tam) {
  const n = Math.min(tam, 65557), b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, tam - n);
  const e = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])); if (e < 0) throw new Error('Não é um ficheiro .xlsx válido.');
  const nE = b.readUInt16LE(e + 10), cdTam = b.readUInt32LE(e + 12), cdOff = b.readUInt32LE(e + 16), cd = Buffer.alloc(cdTam); fs.readSync(fd, cd, 0, cdTam, cdOff);
  const L = {}; let p = 0;
  for (let i = 0; i < nE; i++) { const met = cd.readUInt16LE(p + 10), comp = cd.readUInt32LE(p + 20), nl = cd.readUInt16LE(p + 28), xl = cd.readUInt16LE(p + 30), cl = cd.readUInt16LE(p + 32), loc = cd.readUInt32LE(p + 42);
    L[cd.toString('utf8', p + 46, p + 46 + nl)] = { met, comp, loc }; p += 46 + nl + xl + cl; }
  return L;
}
function abrir(fd, z) { const h = Buffer.alloc(30); fs.readSync(fd, h, 0, 30, z.loc); const ini = z.loc + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
  const s = fs.createReadStream(null, { fd, start: ini, end: ini + z.comp - 1, autoClose: false }); return z.met === 8 ? s.pipe(zlib.createInflateRaw()) : s; }
async function texto(fd, z) { const c = []; for await (const x of abrir(fd, z)) c.push(x); return Buffer.concat(c).toString('utf8'); }
const xmlTxt = s => s.replace(/<rPh[\s\S]*?<\/rPh>/g, '').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
function colIdx(l) { let n = 0; for (const ch of l) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; }

const fd = fs.openSync(FICH, 'r'), Z = entradas(fd, fs.fstatSync(fd).size);
/* folha "SAP Document Export" → ficheiro worksheets/sheetN.xml */
const wbx = await texto(fd, Z['xl/workbook.xml']), rels = await texto(fd, Z['xl/_rels/workbook.xml.rels']);
const sh = /<sheet [^>]*name="SAP Document Export"[^>]*r:id="([^"]+)"/.exec(wbx) || /<sheet [^>]*r:id="([^"]+)"[^>]*name="SAP Document Export"/.exec(wbx);
if (!sh) throw new Error('Não encontrei a folha "SAP Document Export".');
const alvo = 'xl/' + new RegExp('Id="' + sh[1] + '"[^>]*Target="([^"]+)"').exec(rels)[1].replace(/^\/?xl\//, '');
const SS = []; if (Z['xl/sharedStrings.xml']) (await texto(fd, Z['xl/sharedStrings.xml'])).replace(/<si>([\s\S]*?)<\/si>/g, (m, x) => { SS.push(xmlTxt(x)); return ''; });
log('Folha', alvo, '·', SS.length, 'textos partilhados');

/* ---------- linhas: só as colunas do export do SAP (até ao primeiro cabeçalho vazio) ---------- */
let cab = null, NC = 40; const linhas = []; let resto = '';
const reC = /<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
function linha(x) { const r = []; let m; reC.lastIndex = 0;
  while ((m = reC.exec(x))) { const i = colIdx(m[1]); if (i >= NC) continue; const at = m[2], ct = m[3] || ''; let v = '';
    const vv = /<v>([\s\S]*?)<\/v>/.exec(ct);
    if (/t="s"/.test(at)) v = vv ? SS[+vv[1]] : ''; else if (/t="inlineStr"/.test(at)) v = xmlTxt(ct); else if (/t="str"|t="e"/.test(at)) v = vv ? xmlTxt(vv[1]) : ''; else v = vv ? +vv[1] : '';
    r[i] = v; }
  return r; }
for await (const ch of abrir(fd, Z[alvo])) { resto += ch.toString('utf8'); let f;
  while ((f = resto.indexOf('</row>')) >= 0) { const i = resto.indexOf('<row'); const r = linha(resto.slice(i, f)); resto = resto.slice(f + 6);
    if (!cab) { cab = r.map(x => String(x == null ? '' : x)); const v = cab.findIndex(x => !x); NC = v > 0 ? v : cab.length; cab = cab.slice(0, NC); continue; }
    linhas.push(r); if (linhas.length % 100000 === 0) log(linhas.length, 'linhas'); } }
fs.closeSync(fd); log(linhas.length, 'linhas lidas; colunas:', cab.join(' | '));

/* ---------- factos: o mesmo cálculo dos Indicadores ---------- */
const N = K.normalizar(linhas, cab); if (!N.eventos.length) throw new Error((N.erros[0] || {}).msg || 'Sem eventos.');
log(N.eventos.length, 'eventos;', N.erros.length, 'linhas ignoradas');
linhas.length = 0;
const F = K.factos(N.eventos, [], { tolFimMin: 30, maxSegH: 8, regras: {} });
const G = {}, anos = {};
F.forEach(f => { anos[f.ano] = (anos[f.ano] || 0) + 1; const k = [f.anoSem, f.sem, f.ano, f.mes, f.maq, f.of, f.cli, f.cort, f.mat].join('\u0001');
  const g = G[k] || (G[k] = [f.anoSem, f.sem, f.ano, f.mes, f.maq, f.of || '', f.cli || '', f.cort || '', f.mat || '', 0, 0, 0]); g[9] += f.qOut || 0; g[10] += f.ht || 0; g[11] += f.setup || 0; });
const rows = Object.values(G).map(g => { g[9] = Math.round(g[9]); g[10] = Math.round(g[10] * 1000) / 1000; g[11] = Math.round(g[11] * 1000) / 1000; return g; });
const ano = +Object.keys(anos).sort((a, b) => anos[b] - anos[a])[0];
const imp = rows.filter(r => K.maqInfo(r[4]).setor === 'Impressão'), ent = new Set(imp.filter(r => r[5]).map(r => r[0] + '|' + r[1] + '|' + r[4] + '|' + r[5])).size, fl = imp.reduce((t, r) => t + r[9], 0);
const out = { ano, fonte: path.basename(FICH), gerado: new Date().toISOString(), cols: ['anoSem', 'sem', 'ano', 'mes', 'maq', 'of', 'cli', 'cort', 'mat', 'qOut', 'ht', 'setup'], rows };
const dir = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'FLOW', 'historico'); fs.mkdirSync(dir, { recursive: true });
const dest = path.join(dir, 'kpi_hist_' + ano + '.json.gz'); fs.writeFileSync(dest, zlib.gzipSync(JSON.stringify(out)));
log('Ano', ano, '·', rows.length, 'linhas de resumo · Impressão:', ent, 'entradas,', Math.round(fl).toLocaleString('pt-PT'), 'folhas, lote médio', ent ? Math.round(fl / ent).toLocaleString('pt-PT') : '–');
log('Gravado:', dest, '(' + Math.round(fs.statSync(dest).size / 1024) + ' KB). Importe-o em FLOW › Indicadores › Lote médio e entradas › Histórico.');
