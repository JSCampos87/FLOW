// Indicadores › exportação semanal do Fiori «Reporting Operacional» (ZKPI-opreport) e importação no FLOW.
// Corre num Edge escondido (DevTools Protocol, sem dependências), com o perfil %LOCALAPPDATA%\FLOW\edge-kpi.
//   1) Fiori: entra com o utilizador SAP, mantém a visão e as máquinas por defeito, põe a Data = semana pedida,
//      «Iniciar», exporta para Excel (botão da tabela; demora ~10 min) e guarda o ficheiro em --saida.
//   2) FLOW: entra com a conta master, abre Indicadores › Importar SAP e validar (#kpi-sap), entrega o ficheiro
//      a «Carregar Excel do SAP» e carrega em «Guardar importação». É a mesma lógica de uma importação à mão.
// As palavras-passe chegam por variáveis de ambiente (kpi_fiori.ps1 decifra-as com DPAPI); nunca ficam no código.
// Uso: node kpi_fiori.mjs --de 2026-12-14 --ate 2026-12-20 --saida "C:\...\SAP_export_KPIs_Produção_W51.xlsx" [--so-exportar] [--so-importar] [--ensaio]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const A = {}; process.argv.slice(2).forEach((v, i, l) => { if (v.startsWith('--')) A[v.slice(2)] = (l[i + 1] && !l[i + 1].startsWith('--')) ? l[i + 1] : true; });
const FIORI = 'https://glpksapfe3.glpk.local/sap/bc/ui2/flp#ZKPI-opreport';
const FLOW = 'https://flow-graphicsleader.web.app/#kpi-sap';
const P = 'application-ZKPI-opreport-component---ListReport--';
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(f => fs.existsSync(f));
const PERFIL = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'FLOW', 'edge-kpi');
const log = (...m) => console.log(new Date().toISOString().slice(11, 19), ...m);
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function abrir(download) {
  fs.mkdirSync(PERFIL, { recursive: true });
  const port = 9300 + Math.floor(Math.random() * 500);
  const pr = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${PERFIL}`, '--ignore-certificate-errors', '--no-first-run', '--window-size=1600,1000', 'about:blank'], { stdio: 'ignore' });
  let pg;
  for (let i = 0; i < 80 && !pg; i++) { try { pg = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch (e) {} if (!pg) await sleep(500); }
  if (!pg) { pr.kill(); throw new Error('Edge não arrancou.'); }
  const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const esp = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && esp[d.id]) { esp[d.id](d); delete esp[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; esp[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');
  if (download) await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: download });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'erro no browser'); return r.result?.result?.value; };
  const esperar = async (expr, ms) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await ev(expr)) return true; } catch (e) {} await sleep(1000); } return false; };
  const shot = async f => { try { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(f, Buffer.from(r.result.data, 'base64')); } catch (e) {} };
  return { send, ev, esperar, shot, ir: url => send('Page.navigate', { url }), fechar: () => { try { ws.close(); } catch (e) {} pr.kill(); } };
}
const dmy = iso => { const [y, m, d] = iso.split('-').map(Number); return [y, m - 1, d]; };

async function exportar(de, ate, saida) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-kpi-'));
  const b = await abrir(tmp);
  try {
    await b.ir(FIORI); await sleep(4000);
    if (await b.ev(`!!document.querySelector('input[name="sap-password"]')`)) {
      log('Fiori: login');
      await b.ev(`(function(){ var u=document.querySelector('input[name="sap-user"]'), p=document.querySelector('input[name="sap-password"]'); u.value=${JSON.stringify(process.env.FIORI_USER || '')}; p.value=${JSON.stringify(process.env.FIORI_PASS || '')}; (document.querySelector('#LOGON_BUTTON')||document.querySelector('button[type=submit],input[type=submit]')).click(); return 1 })()`);
      await sleep(6000);
      if (await b.ev(`!!document.querySelector('input[name="sap-password"]')`)) throw new Error('Fiori recusou o login (palavra-passe mudou? corra kpi_fiori.ps1 -Conta).');
    }
    if (!await b.esperar(`!!(window.sap&&sap.ui.getCore().byId('${P}smartFilterBar-btnGo'))`, 180000)) throw new Error('Fiori: o Reporting Operacional não abriu.');
    await sleep(4000);
    const v = await b.ev(`(function(){ var d=sap.ui.getCore().byId('${P}smartFilterBar-filterItemControl_BASIC-Datum'); d.setDateValue(new Date(${dmy(de)})); d.setSecondDateValue(new Date(${dmy(ate)})); d.fireChange({value:d.getValue(), valid:true}); return d.getValue() })()`);
    log('Fiori: Data', v, '· Iniciar');
    await b.ev(`sap.ui.getCore().byId('${P}smartFilterBar-btnGo').firePress()`);
    const H = `(document.getElementById('${P}smartTable-header')||{}).innerText||''`;
    if (!await b.esperar(`/\\(\\d/.test(${H}) && !/\\(0\\)/.test(${H})`, 600000)) throw new Error('Fiori: a tabela não trouxe eventos (' + await b.ev(H) + ').');
    const n = (await b.ev(H)).replace(/\D/g, '');
    log('Fiori:', await b.ev(H), '· exportar para Excel');
    await b.ev(`(function(){ var m=sap.ui.getCore().byId('${P}smartTable-btnExcelExport'); if(m.getButtonMode&&m.getButtonMode()==='Split') m.fireDefaultAction(); else m.firePress(); return 1 })()`);
    const t = Date.now(); let f = null;
    while (Date.now() - t < 40 * 60000) { await sleep(5000); const l = fs.readdirSync(tmp).filter(x => /\.xlsx$/i.test(x)); if (l.length) { f = path.join(tmp, l[0]); break; } }
    if (!f) { await b.shot(saida + '.erro.png'); throw new Error('Fiori: a exportação não terminou em 40 min.'); }
    await sleep(2000);
    fs.mkdirSync(path.dirname(saida), { recursive: true });
    fs.copyFileSync(f, saida);
    log('Fiori: exportado', n, 'eventos em', Math.round((Date.now() - t) / 60000), 'min →', saida);
    return +n;
  } finally { b.fechar(); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {} }
}

async function importar(fich, ensaio) {
  const b = await abrir();
  try {
    await b.ir(FLOW);
    await b.esperar(`!!document.getElementById('lgE') || !!document.getElementById('ksF')`, 90000);
    if (await b.ev(`!!document.getElementById('lgE')`)) {
      log('FLOW: login');
      await b.ev(`(function(){ document.getElementById('lgE').value=${JSON.stringify(process.env.FLOW_EMAIL || '')}; document.getElementById('lgP').value=${JSON.stringify(process.env.FLOW_PASS || '')}; document.getElementById('lgF').requestSubmit(); return 1 })()`);
    }
    if (!await b.esperar(`!!document.getElementById('ksF')`, 120000)) throw new Error('FLOW: sem «Carregar Excel do SAP» (login ou permissão dos Indicadores).');
    await sleep(5000);
    const doc = await b.send('DOM.getDocument', { depth: 1 });
    const q = await b.send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#ksF' });
    await b.send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [fich] });
    if (!await b.esperar(`(function(){ var o=document.getElementById('kiOk'), e=document.getElementById('kiE'); return o&&!o.disabled || e&&e.textContent })()`, 600000)) throw new Error('FLOW: a leitura do ficheiro não terminou.');
    const erro = await b.ev(`document.getElementById('kiE').textContent`);
    if (erro) throw new Error('FLOW: ' + erro);
    const res = (await b.ev(`(document.getElementById('kiR').querySelector('table')||{}).innerText||''`)).replace(/\s+/g, ' ').trim();
    log('FLOW:', res);
    if (ensaio) { log('FLOW: ensaio, não gravado.'); return res; }
    await b.ev(`document.getElementById('kiOk').click()`);
    if (!await b.esperar(`!document.getElementById('kiOk')`, 900000)) throw new Error('FLOW: a gravação não terminou (' + await b.ev(`(document.getElementById('kiS')||{}).textContent||''`) + ').');
    await sleep(3000);
    const fim = await b.ev(`((document.querySelector('.modal h2')||{}).innerText||'')+' '+((document.querySelector('.toast')||{}).innerText||'')`);
    log('FLOW: importação guardada.', fim.trim());
    return res + ' · ' + fim.trim();
  } finally { b.fechar(); }
}

// 3) Planeamento (22/12/2026): depois de importar a semana, o FLOW compara planeado vs programado vs executado e envia o relatório
//    semanal (lote médio e entradas por cliente) aos destinatários do ecrã Planeamento. Uma vez por semana (o FLOW marca a semana enviada).
async function relatorio(de) {
  const b = await abrir();
  try {
    await b.ir(FLOW.replace('#kpi-sap', '#planeamento'));
    await b.esperar(`!!document.getElementById('lgE') || !!(window.App && App.S && App.S.booted && App.S.uid)`, 90000);
    if (await b.ev(`!!document.getElementById('lgE')`)) {
      await b.ev(`(function(){ document.getElementById('lgE').value=${JSON.stringify(process.env.FLOW_EMAIL || '')}; document.getElementById('lgP').value=${JSON.stringify(process.env.FLOW_PASS || '')}; document.getElementById('lgF').requestSubmit(); return 1 })()`);
    }
    if (!await b.esperar(`!!(window.Planeamento && App.S.booted && App.S.uid)`, 120000)) throw new Error('FLOW: sem o módulo Planeamento.');
    const r = await b.ev(`Planeamento.autoRelatorio({de:${JSON.stringify(de)}}).then(function(x){ return JSON.stringify(x) })`);
    log('Planeamento: relatório', r);
  } finally { b.fechar(); }
}

// 4) Preparação (22/12/2026): os MM produzidos na semana importada passam à lista dos MM já produzidos (o NOVO dos planos da prepress).
async function mmProduzidos(ano) {
  const b = await abrir();
  try {
    await b.ir(FLOW.replace('#kpi-sap', '#prepress'));
    await b.esperar(`!!document.getElementById('lgE') || !!(window.App && App.S && App.S.booted && App.S.uid)`, 90000);
    if (await b.ev(`!!document.getElementById('lgE')`)) {
      await b.ev(`(function(){ document.getElementById('lgE').value=${JSON.stringify(process.env.FLOW_EMAIL || '')}; document.getElementById('lgP').value=${JSON.stringify(process.env.FLOW_PASS || '')}; document.getElementById('lgF').requestSubmit(); return 1 })()`);
    }
    if (!await b.esperar(`!!(window.Prepress && Prepress.mmDoAno && window.KPI && App.S.booted && App.S.uid && App.list('kpi_idx').length)`, 120000)) throw new Error('FLOW: sem a Preparação ou os Indicadores.');
    await sleep(3000);
    log('Preparação: MM produzidos', await b.ev(`Prepress.mmDoAno(${+ano}).then(function(x){ return JSON.stringify(x) })`));
  } finally { b.fechar(); }
}

try {
  if (!EDGE) throw new Error('Microsoft Edge não encontrado.');
  if (!A.saida) throw new Error('Falta --saida.');
  if (!A['so-importar']) { if (!A.de || !A.ate) throw new Error('Falta --de / --ate.'); await exportar(A.de, A.ate, A.saida); }
  if (!A['so-exportar']) await importar(A.saida, !!A.ensaio);
  if (!A['so-exportar'] && !A.ensaio && A.de) { try { await relatorio(A.de); } catch (e) { log('Planeamento: relatório não enviado:', e.message); } }
  if (!A['so-exportar'] && !A.ensaio) { const anos = [...new Set([A.de, A.ate].filter(Boolean).map(d => +String(d).slice(0, 4)))]; for (const a of (anos.length ? anos : [new Date().getFullYear()])) { try { await mmProduzidos(a); } catch (e) { log('Preparação: MM produzidos não atualizados:', e.message); } } }
  log('OK');
} catch (e) { log('ERRO', e.message); process.exit(1); }
