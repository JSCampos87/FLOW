// Prepara o histórico da BD!_<ano>.xlsx (centenas de MB, demasiado para o browser) para importar no FLOW.
// Lê a folha "SAP Document Export" em streaming (precisa do "unzip" do Git Bash) e grava em data/ (fora do Git)
// ficheiros kpi_<ano>_W01-W08.json.gz, ... com {cab, linhas} (colunas A..T, tal como vêm do SAP).
// Depois: FLOW › Indicadores › Importar SAP e validar › "Carregar Excel do SAP" com cada .json.gz, por ordem.
// Uso: node scripts/kpi_preparar.mjs "C:\...\BD!_2026.xlsx" [semanasPorFicheiro=8]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const K = createRequire(import.meta.url)(path.join(ROOT, 'js', 'kpi-core.js'));
const [f, porF = '8'] = process.argv.slice(2);
if (!f) { console.log('Uso: node scripts/kpi_preparar.mjs <BD!_ano.xlsx> [semanas por ficheiro]'); process.exit(1); }
const N = +porF || 8;
const sh = (p) => execFileSync('unzip', ['-p', f, p], { maxBuffer: 1 << 30 }).toString('utf8');
// folha "SAP Document Export"
const wb = sh('xl/workbook.xml'), rels = sh('xl/_rels/workbook.xml.rels');
const folha = [...wb.matchAll(/<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)].find(m => /sap document export/i.test(m[1])) || [...wb.matchAll(/<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)][0];
const alvo = 'xl/' + new RegExp('Id="' + folha[2] + '"[^>]*Target="([^"]+)"').exec(rels)[1].replace(/^\/?xl\//, '');
console.log('folha', folha[1], '->', alvo);
let ss = []; try { ss = [...sh('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join('')); } catch (e) {}
const un = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
const COL = 'A B C D E F G H I J K L M N O P Q R S T'.split(' ');
let cab = null; const grupos = {}; let buf = '', n = 0;
const p = spawn('unzip', ['-p', f, alvo]); p.stdout.setEncoding('utf8');
p.stdout.on('data', d => { buf += d; let i;
  while ((i = buf.indexOf('</row>')) >= 0) { const row = buf.slice(buf.indexOf('<row'), i); buf = buf.slice(i + 6); n++;
    const r = {}; for (const c of row.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) { const t = (c[2].match(/t="(\w+)"/) || [])[1], inner = c[3] || '';
      let v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1]; if (t === 's' && v != null) v = ss[+v]; else if (t === 'inlineStr') v = (inner.match(/<t[^>]*>([\s\S]*?)<\/t>/) || [])[1];
      if (v != null) r[c[1]] = (t === 's' || t === 'str' || t === 'inlineStr') ? un(v) : (isNaN(+v) ? un(v) : +v); }
    const a = COL.map(k => r[k] ?? null);
    if (!cab) { cab = a; continue; }
    const s = K.segDe(a[10], a[11]); if (s == null) continue; const pe = K.periodo(s), g = Math.floor((pe.sem - 1) / N);
    const k = pe.anoSem + '|' + g; (grupos[k] = grupos[k] || []).push(a);
    if (n % 100000 === 0) console.log(n, 'linhas'); } });
p.on('close', () => {
  fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
  Object.keys(grupos).sort().forEach(k => { const [ano, g] = k.split('|').map(Number), w1 = g * N + 1, w2 = g * N + N;
    const nome = `kpi_${ano}_W${String(w1).padStart(2, '0')}-W${String(w2).padStart(2, '0')}.json.gz`;
    const gz = zlib.gzipSync(JSON.stringify({ cab, linhas: grupos[k] }), { level: 9 });
    fs.writeFileSync(path.join(ROOT, 'data', nome), gz);
    console.log(nome, grupos[k].length, 'linhas,', (gz.length / 1e6).toFixed(1), 'MB'); });
});
