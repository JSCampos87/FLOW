/* FLOW – envio automático de emails (requisições de materiais e outros avisos) por uma conta Google.
   Instalação (uma vez, ~5 minutos), com a conta Google que vai enviar:
   1. https://script.google.com › Novo projeto › apagar o que lá está › colar este ficheiro todo › Guardar (nome: FLOW Email).
   2. Trocar o TOKEN abaixo por um código secreto seu (ex.: 30 letras e números ao acaso). NÃO o publique no GitHub.
   3. Escolher a função "teste" › Executar › Autorizar (envia um email de teste para a própria conta).
   4. Implementar › Nova implementação › tipo "Aplicação Web": Executar como: Eu · Quem tem acesso: Qualquer pessoa › Implementar.
   5. No FLOW: Configuração (roda dentada) › Email › "Configurar ligação" › colar o URL (termina em /exec) e o mesmo TOKEN › "Enviar email de teste".
   Versão 2: anexos (relatório PDF de qualidade) e tradução (folhas de rosto em ES / EN / FR).
   Versão 3: email em HTML com imagem de assinatura (PDF de indicadores de produção).
   Versão 4: análise de causas (5 porquês + Ishikawa) sugerida pelo Claude — chave ANTHROPIC_API_KEY nas Propriedades do script (ver fim do ficheiro).
   Versão 5: Segurança — ler comunicados de risco em papel pela fotografia, sugerir medidas para acidentes e enviar para hinojosa.es.
   Atualização: colar esta versão (mantendo o seu TOKEN), Guardar › Implementar › Gerir implementações ›
   editar (lápis) › Versão: Nova versão › Implementar. O URL /exec mantém-se.
   Proteções: só envia para os domínios da lista DOMINIOS, exige o TOKEN e tem um limite diário. */

const TOKEN = 'TROCAR_POR_UM_CODIGO_SECRETO';
const DOMINIOS = ['graphicsleader.pt', 'hinojosa.com', 'hinojosa.es', 'hinojosagroup.com'];
const NOME = 'FLOW Graphicsleader';
const MAX_DIA = 90;

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (TOKEN === 'TROCAR_POR_UM_CODIGO_SECRETO') return out({ ok: false, err: 'o script implementado ainda tem o TOKEN por definir (TROCAR_POR_UM_CODIGO_SECRETO): defina-o, guarde e implemente uma nova versão' });
    if (String(d.token || '').trim() !== TOKEN.trim()) return out({ ok: false, err: 'token inválido: o token guardado no FLOW (Configuração › Email) não é igual ao do script implementado' });
    /* tradução (folhas de rosto em ES / EN / FR): {acao:'traduzir', de:'pt', para:'es', textos:[...]} — Google Tradutor, sem chave */
    if (d.acao === 'traduzir') {
      const para = String(d.para || ''), de = String(d.de || 'pt');
      if (['es', 'en', 'fr', 'pt'].indexOf(para) < 0) return out({ ok: false, err: 'língua não suportada' });
      const textos = (Array.isArray(d.textos) ? d.textos : []).slice(0, 30).map(t => String(t || '').slice(0, 5000));
      return out({ ok: true, textos: textos.map(t => t.trim() ? LanguageApp.translate(t, de, para) : '') });
    }
    /* versão 4: análise de causas (5 porquês + Ishikawa) sugerida pelo Claude para uma FII/FIQ: {acao:'analise', caso:{...}} */
    if (d.acao === 'analise') return out(analise(d.caso || {}));
    /* versão 5: segurança — ler formulário em papel pela fotografia e sugerir medidas para um acidente */
    if (d.acao === 'ler') return out(lerFormulario(d));
    if (d.acao === 'acoes') return out(acoesAcidente(d.caso || {}));
    const to = lista(d.to), cc = lista(d.cc);
    if (!to.length) return out({ ok: false, err: 'sem destinatários' });
    const fora = to.concat(cc).filter(a => !DOMINIOS.some(x => a.toLowerCase().endsWith('@' + x)));
    if (fora.length) return out({ ok: false, err: 'domínio não autorizado: ' + fora.join(', ') });
    const p = PropertiesService.getScriptProperties();
    const dia = Utilities.formatDate(new Date(), 'Europe/Lisbon', 'yyyy-MM-dd');
    const n = p.getProperty('dia') === dia ? +p.getProperty('n') : 0;
    if (n >= MAX_DIA) return out({ ok: false, err: 'limite diário de ' + MAX_DIA + ' emails atingido' });
    if (MailApp.getRemainingDailyQuota() < to.length + cc.length) return out({ ok: false, err: 'quota diária do Google esgotada' });
    const msg = { to: to.join(','), subject: String(d.subject || '').slice(0, 250), body: String(d.message || ''), name: NOME };
    if (cc.length) msg.cc = cc.join(',');
    /* anexos opcionais: [{name, mime, b64}] (ex.: relatório PDF de qualidade). Máx. 20 MB no total. */
    const anexos = (Array.isArray(d.attachments) ? d.attachments : []).filter(a => a && a.b64).slice(0, 5)
      .map(a => Utilities.newBlob(Utilities.base64Decode(a.b64), String(a.mime || 'application/pdf'), String(a.name || 'anexo.pdf').slice(0, 120)));
    if (anexos.reduce((s, b) => s + b.getBytes().length, 0) > 20e6) return out({ ok: false, err: 'anexos demasiado grandes (máx. 20 MB)' });
    if (anexos.length) msg.attachments = anexos;
    /* versão 3: corpo em HTML (o "body" fica como texto alternativo) e imagens embutidas [{cid, mime, b64}] (ex.: assinatura) */
    if (d.html) {
      msg.htmlBody = String(d.html).slice(0, 200000);
      const inl = {};
      (Array.isArray(d.inline) ? d.inline : []).filter(a => a && a.cid && a.b64).slice(0, 3).forEach(a => {
        inl[String(a.cid).replace(/[^\w-]/g, '')] = Utilities.newBlob(Utilities.base64Decode(a.b64), String(a.mime || 'image/png'), String(a.cid) + '.png');
      });
      if (Object.keys(inl).length) msg.inlineImages = inl;
    }
    MailApp.sendEmail(msg);
    p.setProperties({ dia: dia, n: String(n + 1) });
    return out({ ok: true, anexos: anexos.length, html: !!d.html, restante: MailApp.getRemainingDailyQuota() });
  } catch (err) {
    return out({ ok: false, err: String(err) });
  }
}
function doGet() { return out({ ok: true, servico: 'FLOW Email', versao: 5, tokenDefinido: TOKEN !== 'TROCAR_POR_UM_CODIGO_SECRETO', acoes: ['email', 'anexos', 'traduzir', 'html', 'analise', 'ler', 'acoes'], analise: !!PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY'), restante: MailApp.getRemainingDailyQuota() }); }
function lista(v) { return (Array.isArray(v) ? v : String(v || '').split(/[,;]\s*/)).map(s => String(s).trim()).filter(Boolean); }
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
/* versão 4/5: correr UMA vez no editor (Executar › autorizar) para dar a permissão de ligação externa (UrlFetchApp) usada pelo Claude */
function autorizarClaude() { const r = UrlFetchApp.fetch('https://api.anthropic.com/v1/models', { muteHttpExceptions: true }); Logger.log('Ligação à API: HTTP ' + r.getResponseCode() + ' (401 sem chave é normal; o que interessa é já não dar erro de autorização)'); }
function teste() { MailApp.sendEmail(Session.getActiveUser().getEmail(), '[FLOW] Teste do Apps Script', 'Se recebeste isto, o envio está a funcionar.'); }

/* ---------- versão 4: análise de causas sugerida pelo Claude (API da Anthropic) ----------
   A chave fica nas Propriedades do script, nunca no código: Apps Script › Definições do projeto (roda dentada) ›
   Propriedades do script › Adicionar › nome ANTHROPIC_API_KEY, valor sk-ant-… › Guardar. Sem chave o FLOW usa a sugestão a partir do histórico.
   O FLOW envia só dados técnicos da incidência (sem cliente nem nomes de pessoas). Limite diário: MAX_ANALISE. */
const MAX_ANALISE = 60;
const M6 = ['Mão de Obra', 'Método', 'Máquina', 'Matéria-Prima', 'Meio-Ambiente', 'Medição'];
const LISTA = { type: 'array', items: { type: 'string' } };
const SCHEMA_AN = {
  type: 'object', additionalProperties: false, required: ['porques', 'causaRaiz', 'ishikawa', 'principal'],
  properties: {
    porques: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['pergunta', 'resposta'], properties: { pergunta: { type: 'string' }, resposta: { type: 'string' } } } },
    causaRaiz: { type: 'string' },
    ishikawa: { type: 'object', additionalProperties: false, required: ['maoObra', 'metodo', 'maquina', 'materia', 'meio', 'medicao'],
      properties: { maoObra: LISTA, metodo: LISTA, maquina: LISTA, materia: LISTA, meio: LISTA, medicao: LISTA } },
    principal: { type: 'string', enum: M6 }
  }
};
const SISTEMA_AN = 'És engenheiro de qualidade numa gráfica de embalagens de cartão (impressão offset, envernizamento, corte e vinco, colagem, escolha). ' +
  'Recebes uma ficha de incidência (FII: interna; FIQ: reclamação de cliente) e, quando existem, casos semelhantes anteriores da mesma fábrica. ' +
  'Propõe uma análise de causas que o responsável da qualidade vai rever e corrigir:\n' +
  '- porques: exatamente cinco perguntas encadeadas, cada uma a partir da resposta anterior, do defeito observado até uma causa de sistema (método, controlo, formação, manutenção, especificação), não a uma pessoa;\n' +
  '- causaRaiz: a causa raiz numa frase;\n' +
  '- ishikawa (6M): 1 a 4 causas possíveis curtas (até 70 caracteres) por categoria; lista vazia na categoria sem causa plausível;\n' +
  '- principal: a categoria 6M da causa raiz.\n' +
  'Usa os factos da ficha. O que a ficha não diz escreve-o como hipótese a confirmar ("verificar se…"). Português de Portugal, frases curtas, sem nomes de pessoas.';
function analise(caso) {
  const p = PropertiesService.getScriptProperties(), key = p.getProperty('ANTHROPIC_API_KEY');
  if (!key) return { ok: false, err: 'sem chave da API: Apps Script › Definições do projeto › Propriedades do script › ANTHROPIC_API_KEY' };
  const dia = Utilities.formatDate(new Date(), 'Europe/Lisbon', 'yyyy-MM-dd'), n = p.getProperty('anDia') === dia ? +p.getProperty('anN') : 0;
  if (n >= MAX_ANALISE) return { ok: false, err: 'limite diário de ' + MAX_ANALISE + ' análises atingido' };
  const corpo = {
    model: 'claude-opus-5-5', max_tokens: 8000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA_AN } },
    fallbacks: 'default',
    system: SISTEMA_AN,
    messages: [{ role: 'user', content: JSON.stringify(caso).slice(0, 30000) }]
  };
  const r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify(corpo),
    headers: { 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-beta': 'server-side-fallback-2026-07-01' }
  });
  let j = null; try { j = JSON.parse(r.getContentText()) } catch (e) { }
  if (r.getResponseCode() !== 200) return { ok: false, err: 'API ' + r.getResponseCode() + ': ' + ((j && j.error && j.error.message) || 'erro') };
  p.setProperties({ anDia: dia, anN: String(n + 1) });
  if (j.stop_reason === 'refusal') return { ok: false, err: 'o modelo recusou este pedido' };
  if (j.stop_reason === 'max_tokens') return { ok: false, err: 'resposta incompleta (limite de tamanho)' };
  const txt = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  try { return { ok: true, analise: JSON.parse(txt), modelo: j.model } } catch (e) { return { ok: false, err: 'resposta sem JSON válido' } }
}

/* ---------- versão 5: Segurança ----------
   ler: lê um formulário em papel fotografado (ex.: comunicado de risco manuscrito) e devolve cada campo com "duvida" quando a letra não é legível.
        {acao:'ler', formulario:'Comunicado de risco', campos:[{k, l, opcoes?}], imagem:{mime, b64}}
   acoes: sugere medidas corretoras para um acidente de trabalho. {acao:'acoes', caso:{...}} */
function chamarClaude(sistema, conteudo, schema, maxTokens) {
  const p = PropertiesService.getScriptProperties(), key = p.getProperty('ANTHROPIC_API_KEY');
  if (!key) return { ok: false, err: 'sem chave da API: Apps Script › Definições do projeto › Propriedades do script › ANTHROPIC_API_KEY' };
  const dia = Utilities.formatDate(new Date(), 'Europe/Lisbon', 'yyyy-MM-dd'), n = p.getProperty('anDia') === dia ? +p.getProperty('anN') : 0;
  if (n >= MAX_ANALISE) return { ok: false, err: 'limite diário de ' + MAX_ANALISE + ' pedidos ao Claude atingido' };
  const corpo = {
    model: 'claude-opus-5-5', max_tokens: maxTokens || 8000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: schema } },
    fallbacks: 'default', system: sistema, messages: [{ role: 'user', content: conteudo }]
  };
  const r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify(corpo),
    headers: { 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-beta': 'server-side-fallback-2026-07-01' }
  });
  let j = null; try { j = JSON.parse(r.getContentText()) } catch (e) { }
  if (r.getResponseCode() !== 200) return { ok: false, err: 'API ' + r.getResponseCode() + ': ' + ((j && j.error && j.error.message) || 'erro') };
  p.setProperties({ anDia: dia, anN: String(n + 1) });
  if (j.stop_reason === 'refusal') return { ok: false, err: 'o modelo recusou este pedido' };
  if (j.stop_reason === 'max_tokens') return { ok: false, err: 'resposta incompleta (limite de tamanho)' };
  const txt = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  try { return { ok: true, dados: JSON.parse(txt), modelo: j.model } } catch (e) { return { ok: false, err: 'resposta sem JSON válido' } }
}
function lerFormulario(d) {
  const campos = (Array.isArray(d.campos) ? d.campos : []).slice(0, 40).filter(c => c && /^[A-Za-z]\w{0,30}$/.test(String(c.k)));
  const img = d.imagem || {};
  if (!campos.length || !img.b64) return { ok: false, err: 'faltam os campos ou a imagem' };
  if (String(img.b64).length > 6e6) return { ok: false, err: 'imagem demasiado grande' };
  const props = {};
  campos.forEach(c => { props[c.k] = { type: 'object', additionalProperties: false, required: ['valor', 'duvida'], properties: { valor: { type: 'string' }, duvida: { type: 'boolean' } } } });
  const schema = { type: 'object', additionalProperties: false, required: campos.map(c => c.k), properties: props };
  const lista = campos.map(c => '- ' + c.k + ': ' + String(c.l || '').slice(0, 120) + (Array.isArray(c.opcoes) && c.opcoes.length ? ' (uma de: ' + c.opcoes.slice(0, 12).join(' | ') + ')' : '')).join('\n');
  const sistema = 'Lês formulários em papel preenchidos à mão numa fábrica de embalagens em Portugal (formulário: ' + String(d.formulario || '').slice(0, 80) + '). ' +
    'Transcreve cada campo tal como está escrito, em português, sem inventar. Caixas assinaladas: devolve a opção marcada. Datas em AAAA-MM-DD. ' +
    'Campo vazio: valor "". Põe duvida=true sempre que a letra não é legível, a caixa marcada não é clara ou o valor é uma interpretação tua.';
  const conteudo = [
    { type: 'image', source: { type: 'base64', media_type: String(img.mime || 'image/jpeg'), data: String(img.b64) } },
    { type: 'text', text: 'Campos a ler:\n' + lista }
  ];
  const r = chamarClaude(sistema, conteudo, schema, 6000);
  return r.ok ? { ok: true, campos: r.dados } : r;
}
const SCHEMA_ACOES = {
  type: 'object', additionalProperties: false, required: ['causas', 'medidas'],
  properties: {
    causas: { type: 'array', items: { type: 'string' } },
    medidas: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['descricao', 'tipo', 'prazoDias'], properties: { descricao: { type: 'string' }, tipo: { type: 'string', enum: ['Eliminação', 'Proteção coletiva', 'Organizativa', 'Formação', 'EPI'] }, prazoDias: { type: 'integer' } } } }
  }
};
function acoesAcidente(caso) {
  const sistema = 'És técnico de segurança no trabalho numa fábrica de embalagens de cartão em Portugal (impressão offset, corte e vinco, colagem, embalamento, logística com empilhadores). ' +
    'Recebes os dados de um acidente de trabalho. Propõe: causas (2 a 5, factos e condições, não culpas) e medidas corretoras (2 a 5), pela hierarquia de prevenção: eliminar o perigo, proteção coletiva, medidas organizativas, formação, EPI. ' +
    'Cada medida concreta e verificável, com prazo realista em dias. Português de Portugal, frases curtas, sem nomes de pessoas. O que a ficha não diz escreve-o como hipótese a confirmar ("verificar se…").';
  const r = chamarClaude(sistema, JSON.stringify(caso || {}).slice(0, 20000), SCHEMA_ACOES, 6000);
  return r.ok ? { ok: true, sugestao: r.dados } : r;
}
