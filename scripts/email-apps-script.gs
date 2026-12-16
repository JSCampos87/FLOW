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
   Versão 6: Documentação externa — ler o PDF de um documento de fornecedor (também digitalizações): tipo, empresa, validade e emissão.
   Versão 7: alertas de documentação externa a partir da Google, todos os dias às 8h, sem depender de um PC ligado (ver fim do ficheiro).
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
    /* versão 6: documentação externa — ler um PDF de fornecedor */
    if (d.acao === 'docext') return out(lerDocumento(d));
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
function doGet() { return out({ ok: true, servico: 'FLOW Email', versao: 7, tokenDefinido: TOKEN !== 'TROCAR_POR_UM_CODIGO_SECRETO', acoes: ['email', 'anexos', 'traduzir', 'html', 'analise', 'ler', 'acoes', 'docext', 'alertas'], alertas: !!PropertiesService.getScriptProperties().getProperty('FLOW_EMAIL'), analise: !!PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY'), restante: MailApp.getRemainingDailyQuota() }); }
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

/* ---------- versão 6: documentação externa ----------
   docext: {acao:'docext', ficheiro, tipo:{id,n}|null, fornecedor:{nome,nif}|null, tipos:[{id,n}], pdf:<base64>}
   O Claude lê o PDF (texto ou digitalização) e devolve o tipo, a empresa, a validade (distinta da emissão e da assinatura),
   a página e a frase onde a encontrou. Não transcreve dados de saúde nem outros dados pessoais além do nome do trabalhador. */
const DATAS_TIPO = ['emissao', 'assinatura', 'validade', 'inicio_periodo', 'fim_periodo', 'outra'];
function lerDocumento(d) {
  const b64 = String(d.pdf || '');
  if (!b64) return { ok: false, err: 'falta o PDF' };
  if (b64.length > 30e6) return { ok: false, err: 'PDF demasiado grande para a leitura automática' };
  const tipos = (Array.isArray(d.tipos) ? d.tipos : []).slice(0, 30).map(t => ({ id: String(t.id).slice(0, 10), n: String(t.n || '').slice(0, 160) }));
  const ids = tipos.map(t => t.id).concat(['outro']);
  const schema = {
    type: 'object', additionalProperties: false,
    required: ['legivel', 'tipoId', 'tipoConfere', 'fornecedorNoDocumento', 'fornecedorConfere', 'validade', 'validadeOrigem', 'emissao', 'pagina', 'excerto', 'datasContraditorias', 'outrasDatas', 'trabalhador', 'confianca', 'duvidas'],
    properties: {
      legivel: { type: 'boolean' },
      tipoId: { type: 'string', enum: ids },
      tipoConfere: { type: 'boolean' },
      fornecedorNoDocumento: { type: 'string' },
      fornecedorConfere: { type: 'string', enum: ['sim', 'nao', 'sem_info'] },
      validade: { type: 'string' },
      validadeOrigem: { type: 'string', enum: ['explicita', 'periodo', 'calculada', 'nenhuma'] },
      emissao: { type: 'string' },
      pagina: { type: 'integer' },
      excerto: { type: 'string' },
      datasContraditorias: { type: 'boolean' },
      outrasDatas: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['data', 'tipo', 'pagina'], properties: { data: { type: 'string' }, tipo: { type: 'string', enum: DATAS_TIPO }, pagina: { type: 'integer' } } } },
      trabalhador: { type: 'string' },
      confianca: { type: 'number' },
      duvidas: { type: 'array', items: { type: 'string' } }
    }
  };
  const esperado = d.tipo ? d.tipo.id + ' (' + d.tipo.n + ')' : 'desconhecido';
  const forn = d.fornecedor ? String(d.fornecedor.nome || '') + (d.fornecedor.nif ? ' (NIF ' + d.fornecedor.nif + ')' : '') : 'desconhecido';
  const sistema = 'Verificas documentos que empresas externas entregam a uma fábrica em Portugal antes de trabalharem nas instalações (segurança e saúde no trabalho). ' +
    'Os documentos podem estar em português, espanhol, italiano ou inglês, em texto ou digitalizados. Lê o PDF e responde:\n' +
    '- legivel: false se não consegues ler o conteúdo;\n' +
    '- tipoId: o tipo da lista que o documento é (ou "outro"); tipoConfere: true só se o documento é claramente o tipo esperado;\n' +
    '- fornecedorNoDocumento: a empresa a que o documento diz respeito; fornecedorConfere: sim / nao / sem_info (comparando com a empresa indicada);\n' +
    '- validade: a data até à qual o documento é válido, em AAAA-MM-DD. Distingue-a da data de emissão, de assinatura, de impressão e de carregamento. ' +
    'Numa apólice ou recibo com período, é o fim do período. Se o documento só diz "válido por N meses/dias", calcula-a a partir da emissão e usa validadeOrigem "calculada". Sem validade: "" e "nenhuma";\n' +
    '- emissao: data de emissão em AAAA-MM-DD ou "";\n' +
    '- pagina e excerto: a página (1, 2, …) e a frase curta (até 200 caracteres) onde está a validade; sem dados de saúde;\n' +
    '- datasContraditorias: true se há mais do que uma validade possível;\n' +
    '- trabalhador: o nome do trabalhador quando o documento é de uma só pessoa (ex.: ficha de aptidão), senão "". Não transcrevas resultados médicos nem outros dados pessoais;\n' +
    '- confianca: 0 a 1; duvidas: frases curtas em português de Portugal com o que não é claro.';
  const conteudo = [
    { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: b64 } },
    { type: 'text', text: 'Ficheiro: ' + String(d.ficheiro || '').slice(0, 200) + '\nTipo esperado: ' + esperado + '\nEmpresa indicada: ' + forn + '\nTipos possíveis:\n' + tipos.map(t => '- ' + t.id + ': ' + t.n).join('\n') }
  ];
  const r = chamarClaude(sistema, conteudo, schema, 4000);
  return r.ok ? { ok: true, doc: r.dados } : r;
}

/* ---------- versão 7: alertas de documentação externa a partir da Google (sem depender de um PC ligado) ----------
   Faz o mesmo que scripts/seg_alertas.ps1 e o FLOW (segext.js › verificarAlertas): para cada documento em vigor (flow_seg_fdoc,
   estado "validado") com validade, quando faltam <= N dias (antecedências de flow_config/segext.aviso; por omissão 30, 15 e 0) e ainda
   não há registo em flow_seg_alert para <documento>_<validade>_<N>, envia um email por fornecedor (flow_config/segext.dest) e grava o
   registo. O registo é o mesmo das outras vias, por isso nunca há duplicados, mesmo com a tarefa do Windows ainda ativa.
   Instalação (uma vez):
   1. Propriedades do script (roda dentada › Propriedades do script): FLOW_EMAIL e FLOW_PASS = uma conta do FLOW com acesso a
      Segurança. A palavra-passe fica só aqui, na conta Google; nunca no código nem no GitHub.
   2. Escolher a função "testeAlertas" › Executar: mostra no registo o que enviaria, sem enviar nem gravar.
   3. Escolher a função "ativarAlertasDiarios" › Executar › Autorizar: corre todos os dias às 8h (hora de Lisboa).
   Ver o que correu: menu Execuções (à esquerda). */
const FS_PROJ = 'pcv-ferramentas';
const FS_KEY = 'AIzaSyDXbQYTg5b3oEY9LD1l0uX-yWzha5h7uQ0'; /* chave pública da app web (a mesma de js/config.js); não é segredo */
const FS_PRE = 'flow_';
const FLOW_URL = 'https://pcv-ferramentas.web.app/';

function fsToken() {
  const p = PropertiesService.getScriptProperties(), e = p.getProperty('FLOW_EMAIL'), pw = p.getProperty('FLOW_PASS');
  if (!e || !pw) throw new Error('faltam FLOW_EMAIL e FLOW_PASS nas Propriedades do script');
  const r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + FS_KEY,
    { method: 'post', contentType: 'application/json', payload: JSON.stringify({ email: e, password: pw, returnSecureToken: true }), muteHttpExceptions: true });
  const j = JSON.parse(r.getContentText());
  if (!j.idToken) throw new Error('não foi possível entrar no FLOW com FLOW_EMAIL: ' + ((j.error && j.error.message) || r.getResponseCode()));
  return j.idToken;
}
function fsBase() { return 'https://firestore.googleapis.com/v1/projects/' + FS_PROJ + '/databases/(default)/documents/' + FS_PRE; }
function fsVal(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return +v.integerValue;
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fsVal);
  if ('mapValue' in v) { const o = {}; Object.keys(v.mapValue.fields || {}).forEach(k => o[k] = fsVal(v.mapValue.fields[k])); return o; }
  return null;
}
function fsDoc(d) { const o = { id: d.name.split('/').pop() }; Object.keys(d.fields || {}).forEach(k => o[k] = fsVal(d.fields[k])); return o; }
function fsTodos(tok, col) {
  let out = [], pt = '';
  do {
    const r = UrlFetchApp.fetch(fsBase() + col + '?pageSize=300' + (pt ? '&pageToken=' + encodeURIComponent(pt) : ''), { headers: { Authorization: 'Bearer ' + tok }, muteHttpExceptions: true });
    if (r.getResponseCode() === 404) return out;
    if (r.getResponseCode() !== 200) throw new Error('Firestore ' + col + ': HTTP ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
    const j = JSON.parse(r.getContentText());
    out = out.concat((j.documents || []).map(fsDoc)); pt = j.nextPageToken || '';
  } while (pt);
  return out;
}
function fsUm(tok, caminho) {
  const r = UrlFetchApp.fetch(fsBase() + caminho, { headers: { Authorization: 'Bearer ' + tok }, muteHttpExceptions: true });
  return r.getResponseCode() === 200 ? fsDoc(JSON.parse(r.getContentText())) : null;
}
function fsGravar(tok, col, id, o) {
  const f = {};
  Object.keys(o).forEach(k => { const x = o[k]; f[k] = typeof x === 'number' ? (Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x }) : typeof x === 'boolean' ? { booleanValue: x } : { stringValue: String(x == null ? '' : x) }; });
  const r = UrlFetchApp.fetch(fsBase() + col + '/' + encodeURIComponent(id), { method: 'patch', contentType: 'application/json', payload: JSON.stringify({ fields: f }), headers: { Authorization: 'Bearer ' + tok }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('gravar ' + col + '/' + id + ': HTTP ' + r.getResponseCode());
}
function idKey(s) { let k = String(s).trim().replace(/[\/\s.#$\[\]]+/g, '_'); if (k.length > 120) k = k.slice(0, 120); return k || 'x'; }
function escH(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function fdt(d) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : String(d || ''); }

function testeAlertas() { alertasDocumentos(true); }
function alertasDocumentos(teste) {
  teste = teste === true;
  const tok = fsToken(), cfg = fsUm(tok, 'config/segext') || {};
  const aviso = (Array.isArray(cfg.aviso) && cfg.aviso.length ? cfg.aviso : [30, 15, 0]).map(Number).sort((a, b) => a - b);
  const dest = (Array.isArray(cfg.dest) ? cfg.dest : []).filter(Boolean);
  const forn = {}; fsTodos(tok, 'seg_forn').forEach(f => forn[f.id] = f);
  const feitos = {}; fsTodos(tok, 'seg_alert').forEach(a => feitos[a.id] = 1);
  const hoje = Utilities.formatDate(new Date(), 'Europe/Lisbon', 'yyyy-MM-dd');
  const G = {};
  fsTodos(tok, 'seg_fdoc').forEach(d => {
    if (d.estado !== 'validado' || d.validadeFonte === 'sem' || !d.validade) return;
    const dias = Math.round((Date.parse(d.validade) - Date.parse(hoje)) / 864e5);
    const novos = aviso.filter(a => dias <= a && !feitos[idKey(d.id + '_' + d.validade + '_' + a)]);
    if (novos.length) (G[d.forn] = G[d.forn] || []).push({ d: d, dias: dias, ants: novos });
  });
  const ks = Object.keys(G);
  if (!ks.length) { Logger.log('Sem alertas por enviar.'); return; }
  if (!dest.length) { Logger.log(ks.length + ' fornecedor(es) com alertas, mas sem destinatários (FLOW › Documentação externa › Configuração).'); return; }
  const fora = dest.filter(a => !DOMINIOS.some(x => String(a).toLowerCase().endsWith('@' + x)));
  if (fora.length) { Logger.log('Destinatários fora dos domínios autorizados: ' + fora.join(', ')); return; }
  const txtD = x => x.dias < 0 ? 'expirou há ' + (-x.dias) + ' dias' : x.dias === 0 ? 'expira hoje' : 'faltam ' + x.dias + ' dias';
  const td = 'padding:4px 10px;border-bottom:1px solid #ddd';
  let n = 0;
  ks.forEach(fid => {
    const L = G[fid], nome = (forn[fid] && forn[fid].nome) || L[0].d.fornNome || fid, link = FLOW_URL + '#segforn-' + fid;
    const msg = 'Documentação externa · ' + nome + '\n\n' + L.map(x => '• ' + x.d.tipoNome + (x.d.trabalhador ? ' (' + x.d.trabalhador + ')' : '') + ': validade ' + fdt(x.d.validade) + ' — ' + txtD(x)).join('\n') +
      '\n\nFicha do fornecedor: ' + link + '\n\nEste aviso é enviado uma vez por documento e antecedência.';
    const html = '<p><b>Documentação externa · ' + escH(nome) + '</b></p><table style="border-collapse:collapse;font:14px Arial">' +
      L.map(x => '<tr><td style="' + td + '">' + escH(x.d.tipoNome) + (x.d.trabalhador ? ' <i>(' + escH(x.d.trabalhador) + ')</i>' : '') + '</td><td style="' + td + '"><b>' + fdt(x.d.validade) + '</b></td><td style="' + td + '">' + txtD(x) + '</td></tr>').join('') +
      '</table><p><a href="' + link + '">Abrir a ficha do fornecedor no FLOW</a></p>';
    const assunto = '[FLOW] Documentação externa ' + (L.some(x => x.dias < 0) ? 'expirada' : 'a expirar') + ' · ' + nome;
    if (teste) { Logger.log('TESTE  enviaria a ' + dest.join(', ') + ': ' + assunto + '\n' + msg); return; }
    if (MailApp.getRemainingDailyQuota() < dest.length) throw new Error('quota diária do Google esgotada');
    MailApp.sendEmail({ to: dest.join(','), subject: assunto, body: msg, htmlBody: html, name: NOME });
    const agora = new Date().toISOString();
    L.forEach(x => x.ants.forEach(a => fsGravar(tok, 'seg_alert', idKey(x.d.id + '_' + x.d.validade + '_' + a),
      { doc: x.d.id, forn: fid, tipo: x.d.tipo || '', validade: x.d.validade, ant: a, dias: x.dias, para: dest.join(', '), em: agora, por: 'apps-script' })));
    n++; Logger.log('Enviado: ' + assunto + ' (' + L.length + ' documento(s))');
  });
  Logger.log('OK  ' + n + ' email(s) de alerta.');
}
function ativarAlertasDiarios() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'alertasDocumentos').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('alertasDocumentos').timeBased().everyDays(1).atHour(8).inTimezone('Europe/Lisbon').create();
  Logger.log('Alertas de documentação externa marcados para todos os dias às 8h (Lisboa).');
}
