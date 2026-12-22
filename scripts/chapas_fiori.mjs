// Indicadores › Consumo de chapas (pedido do João, 22/12/2026): lê do Fiori «Pré-impressão» (ZSO_SHOPFLOOR-preimp, centro CTP)
// as chapas consumidas de facto em cada OF e as previstas na lista técnica, e grava-as no FLOW (flow_chapas/<AAAA-MM>, KPIChapas.gravar).
// Só leitura no SAP: pedidos GET ao serviço OData ZUI5_SF_PRE_SRV (ordens da CTP e componentes) e ZUI5_SF_GLOBAL_SRV (lista técnica),
// numa sessão do Edge escondido (perfil %LOCALAPPDATA%\FLOW\edge-kpi). As palavras-passe chegam por variáveis de ambiente (chapas_fiori.ps1).
// Uso: node chapas_fiori.mjs [--de AAAA-MM-DD] [--ate AAAA-MM-DD] [--ensaio]     (por omissão: os últimos 21 dias)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const A = {}; process.argv.slice(2).forEach((v, i, l) => { if (v.startsWith('--')) A[v.slice(2)] = (l[i + 1] && !l[i + 1].startsWith('--')) ? l[i + 1] : true; });
const FIORI = 'https://glpksapfe3.glpk.local/sap/bc/ui2/flp?sap-client=100&sap-language=PT#ZSO_SHOPFLOOR-preimp&/orders/CTP';
const FLOW = 'https://flow-graphicsleader.web.app/#kpi-chapas';
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(f => fs.existsSync(f));
const PERFIL = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'FLOW', 'edge-kpi');
const log = (...m) => console.log(new Date().toISOString().slice(11, 19), ...m);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ymd = d => d.toISOString().slice(0, 10);
const ATE = A.ate || ymd(new Date(Date.now() + 864e5)), DE = A.de || ymd(new Date(Date.now() - 21 * 864e5));

/* corre no browser, já com a sessão do Fiori: ordens da CTP com início entre de e ate (por blocos de 14 dias), componentes e lista técnica */
function lerChapas(de, ate) {
  var S = '/sap/opu/odata/sap/ZUI5_SF_PRE_SRV/', G = '/sap/opu/odata/sap/ZUI5_SF_GLOBAL_SRV/';
  var get = function (u) { return fetch(u, { headers: { Accept: 'application/json' } }).then(function (r) { if (!r.ok) throw new Error(r.status + ' ' + u); return r.json(); }).then(function (j) { return j.d.results || j.d; }); };
  var num = function (v) { return +String(v || '0').replace(/\./g, '').replace(',', '.') || 0; }, dia = function (v) { var m = /\d+/.exec(v || ''); return m ? new Date(+m[0]).toISOString().slice(0, 10) : ''; };
  var chapa = function (x) { return /chapa/i.test(x.Maktx || ''); };
  return (async function () {
    var L = [], d0 = new Date(de + 'T00:00:00Z'), d1 = new Date(ate + 'T00:00:00Z');
    for (var a = d0; a <= d1; a = new Date(a.getTime() + 14 * 864e5)) {
      var b = new Date(Math.min(a.getTime() + 13 * 864e5, d1.getTime())), f = "Ssavd ge datetime'" + a.toISOString().slice(0, 10) + "T00:00:00' and Ssavd le datetime'" + b.toISOString().slice(0, 10) + "T00:00:00'";
      for (var k = 0; ; k += 500) { var p = await get(S + "MachineSet('CTP')/toOrdem?$format=json&$top=500&$skip=" + k + '&$filter=' + encodeURIComponent(f)); L = L.concat(p); if (p.length < 500) break; }
    }
    /* antes de começar na CTP o consumo é só a reserva (= lista técnica): só as começadas */
    var Lc = L.filter(function (o) { return /^(02|03|04|09)$/.test(o.Status); }), out = [], erros = 0, fila = Lc.slice();
    async function um(o) {
      var c = await get(S + "OrdemSet(Aufnr='" + o.Aufnr + "',Vornr='" + o.Vornr + "')/toComponentes?$format=json");
      var lt = await get(G + 'ListaTecnicaSet?$format=json&$filter=' + encodeURIComponent("Aufnr eq '" + o.Aufnr + "' and Vornr eq '" + o.Vornr + "'"));
      lt = lt.filter(function (x) { return x.Vornr === o.Vornr && chapa(x); }); c = c.filter(chapa);
      out.push({ of: o.Aufnr, maq: o.ArbplImp, mm: o.Plnbez, d: o.Maktx, data: dia(o.Ssavd), st: o.Status, qt: num(o.Gamng), un: o.Gmein,
        real: c.reduce(function (t, x) { return t + num(x.Menge); }, 0), lt: lt.reduce(function (t, x) { return t + num(x.Bdmng); }, 0), tipo: ((c[0] || lt[0] || {}).Maktx || '') });
    }
    await Promise.all([1, 2, 3, 4, 5, 6].map(async function () { while (fila.length) { var o = fila.shift(); try { await um(o); } catch (e) { erros++; } } }));
    return { ordens: L.length, comecadas: Lc.length, erros: erros, out: out };
  })();
}

async function abrir() {
  fs.mkdirSync(PERFIL, { recursive: true });
  const port = 9300 + Math.floor(Math.random() * 500);
  const pr = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${PERFIL}`, '--ignore-certificate-errors', '--no-first-run', '--window-size=1600,1000', 'about:blank'], { stdio: 'ignore' });
  let pg; for (let i = 0; i < 80 && !pg; i++) { try { pg = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch (e) {} if (!pg) await sleep(500); }
  if (!pg) { pr.kill(); throw new Error('Edge não arrancou.'); }
  const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const esp = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && esp[d.id]) { esp[d.id](d); delete esp[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; esp[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'erro no browser'); return r.result?.result?.value; };
  const esperar = async (e, ms) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await ev(e)) return true; } catch (x) {} await sleep(1000); } return false; };
  return { ev, esperar, ir: url => send('Page.navigate', { url }), fechar: () => { try { ws.close(); } catch (e) {} pr.kill(); } };
}

try {
  if (!EDGE) throw new Error('Microsoft Edge não encontrado.');
  const b = await abrir();
  try {
    await b.ir(FIORI); await sleep(5000);
    if (await b.ev(`!!document.querySelector('input[name="sap-password"]')`)) {
      log('Fiori: login');
      await b.ev(`(function(){ var u=document.querySelector('input[name="sap-user"]'), p=document.querySelector('input[name="sap-password"]'); u.value=${JSON.stringify(process.env.FIORI_USER || '')}; p.value=${JSON.stringify(process.env.FIORI_PASS || '')}; (document.querySelector('#LOGON_BUTTON')||document.querySelector('button[type=submit],input[type=submit]')).click(); return 1 })()`);
      await sleep(8000);
      if (await b.ev(`!!document.querySelector('input[name="sap-password"]')`)) throw new Error('Fiori recusou o login (palavra-passe mudou? corra kpi_fiori.ps1 -Conta).');
    }
    if (!await b.esperar(`!!(window.sap && sap.ui && sap.ui.getCore)`, 120000)) throw new Error('Fiori: a Pré-impressão não abriu.');
    log('Fiori: chapas de', DE, 'a', ATE);
    const r = await b.ev('(' + lerChapas.toString() + ')(' + JSON.stringify(DE) + ',' + JSON.stringify(ATE) + ')');
    const hoje = ymd(new Date()); r.out.forEach(x => { x.lido = hoje; });
    log(`Fiori: ${r.ordens} ordens na CTP, ${r.comecadas} começadas, ${r.out.length} lidas, ${r.erros} erros · ${r.out.reduce((t, x) => t + x.real, 0)} chapas (lista técnica ${r.out.reduce((t, x) => t + x.lt, 0)})`);
    const dir = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'FLOW', 'chapas'); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `chapas_${DE}_${ATE}.json`), JSON.stringify(r.out));
    if (A.ensaio) { log('Ensaio: não gravado no FLOW.'); }
    else if (r.out.length) {
      await b.ir(FLOW);
      await b.esperar(`!!document.getElementById('lgE') || !!(window.App && App.S && App.S.booted && App.S.uid)`, 90000);
      if (await b.ev(`!!document.getElementById('lgE')`)) {
        log('FLOW: login');
        await b.ev(`(function(){ document.getElementById('lgE').value=${JSON.stringify(process.env.FLOW_EMAIL || '')}; document.getElementById('lgP').value=${JSON.stringify(process.env.FLOW_PASS || '')}; document.getElementById('lgF').requestSubmit(); return 1 })()`);
      }
      if (!await b.esperar(`!!(window.KPIChapas && App.S.booted && App.S.uid)`, 120000)) throw new Error('FLOW: sem o módulo Consumo de chapas (login?).');
      await sleep(3000);
      log('FLOW: gravado', await b.ev(`KPIChapas.gravar(${JSON.stringify(r.out)}).then(function(x){ return JSON.stringify(x) })`));
    }
  } finally { b.fechar(); }
  log('OK');
} catch (e) { log('ERRO', e.message); process.exit(1); }
