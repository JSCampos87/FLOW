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
   Versão 7: Segurança — importar relatórios de acidentes antigos (PDF, fotografia ou texto de Word) para o formato do FLOW, com espinha de peixe
   e medidas; as sugestões de medidas passam a trazer também a espinha de peixe e as avaliações (danos, potencial, repetição).
   Versão 8: newsletter semanal — destinatários em BCC (os de fora dos DOMINIOS ficam de fora, sem falhar o envio), até 15 imagens no corpo
   e vídeo MP4 em anexo (máx. 20 MB no total).
   Atualização: colar esta versão (mantendo o seu TOKEN), Guardar › Implementar › Gerir implementações ›
   editar (lápis) › Versão: Nova versão › Implementar. O URL /exec mantém-se.
   Proteções: só envia para os domínios da lista DOMINIOS, exige o TOKEN e tem um limite diário. */

const TOKEN = 'TROCAR_POR_UM_CODIGO_SECRETO';
const DOMINIOS = ['graphicsleader.pt', 'hinojosa.com', 'hinojosa.es', 'hinojosagroup.com', 'portugalenses.pt'];   // portugalenses.pt: PTG, distribuição dos camiões (Transportes)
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
    /* versão 7: importar um relatório de acidente antigo */
    if (d.acao === 'acidimp') return out(lerAcidente(d));
    const to = lista(d.to), cc = lista(d.cc), bccTodos = lista(d.bcc);
    const bcc = bccTodos.filter(a => DOMINIOS.some(x => a.toLowerCase().endsWith('@' + x))), bccFora = bccTodos.filter(a => bcc.indexOf(a) < 0);
    if (!to.length) return out({ ok: false, err: 'sem destinatários' });
    const fora = to.concat(cc).filter(a => !DOMINIOS.some(x => a.toLowerCase().endsWith('@' + x)));
    if (fora.length) return out({ ok: false, err: 'domínio não autorizado: ' + fora.join(', ') });
    const p = PropertiesService.getScriptProperties();
    const dia = Utilities.formatDate(new Date(), 'Europe/Lisbon', 'yyyy-MM-dd');
    const n = p.getProperty('dia') === dia ? +p.getProperty('n') : 0;
    if (n >= MAX_DIA) return out({ ok: false, err: 'limite diário de ' + MAX_DIA + ' emails atingido' });
    if (MailApp.getRemainingDailyQuota() < to.length + cc.length + bcc.length) return out({ ok: false, err: 'quota diária do Google esgotada' });
    const msg = { to: to.join(','), subject: String(d.subject || '').slice(0, 250), body: String(d.message || ''), name: NOME };
    if (cc.length) msg.cc = cc.join(',');
    if (bcc.length) msg.bcc = bcc.join(',');
    /* anexos opcionais: [{name, mime, b64}] (ex.: relatório PDF de qualidade). Máx. 20 MB no total. */
    const anexos = (Array.isArray(d.attachments) ? d.attachments : []).filter(a => a && a.b64).slice(0, 5)
      .map(a => Utilities.newBlob(Utilities.base64Decode(a.b64), String(a.mime || 'application/pdf'), String(a.name || 'anexo.pdf').slice(0, 120)));
    if (anexos.reduce((s, b) => s + b.getBytes().length, 0) > 20e6) return out({ ok: false, err: 'anexos demasiado grandes (máx. 20 MB)' });
    if (anexos.length) msg.attachments = anexos;
    /* versão 3: corpo em HTML (o "body" fica como texto alternativo) e imagens embutidas [{cid, mime, b64}] (ex.: assinatura) */
    if (d.html) {
      msg.htmlBody = String(d.html).slice(0, 200000);
      const inl = {};
      (Array.isArray(d.inline) ? d.inline : []).filter(a => a && a.cid && a.b64).slice(0, 15).forEach(a => {
        const mime = String(a.mime || 'image/png');
        inl[String(a.cid).replace(/[^\w-]/g, '')] = Utilities.newBlob(Utilities.base64Decode(a.b64), mime, String(a.cid) + (/jpe?g/.test(mime) ? '.jpg' : '.png'));
      });
      if (Object.keys(inl).length) msg.inlineImages = inl;
    }
    MailApp.sendEmail(msg);
    p.setProperties({ dia: dia, n: String(n + 1) });
    return out({ ok: true, anexos: anexos.length, html: !!d.html, bcc: bcc.length, bccFora: bccFora, restante: MailApp.getRemainingDailyQuota() });
  } catch (err) {
    return out({ ok: false, err: String(err) });
  }
}
function doGet() { return out({ ok: true, servico: 'FLOW Email', versao: 8, tokenDefinido: TOKEN !== 'TROCAR_POR_UM_CODIGO_SECRETO', acoes: ['email', 'anexos', 'traduzir', 'html', 'bcc', 'newsletter', 'analise', 'ler', 'acoes', 'docext', 'acidimp'], analise: !!PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY'), restante: MailApp.getRemainingDailyQuota() }); }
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
/* espinha de peixe (6M) de um acidente: categorias com as chaves usadas no FLOW (js/modules/seguranca.js) */
const M6K = ['maoobra', 'metodo', 'maquina', 'material', 'ambiente', 'medicao'];
const SCHEMA_ESP = {
  type: 'object', additionalProperties: false, required: ['efeito'].concat(M6K).concat(['raizCategoria', 'raiz']),
  properties: Object.assign({ efeito: { type: 'string' } }, M6K.reduce((o, k) => { o[k] = LISTA; return o; }, {}),
    { raizCategoria: { type: 'string', enum: M6K.concat(['']) }, raiz: { type: 'string' } })
};
const AVAL = {
  danos: { type: 'string', enum: ['Leve', 'Grave', 'Muito grave', 'Mortal', ''] },
  potencial: { type: 'string', enum: ['Leve', 'Grave', 'Muito grave', ''] },
  repeticao: { type: 'string', enum: ['Baixa', 'Média', 'Alta', ''] }
};
const SCHEMA_ACOES = {
  type: 'object', additionalProperties: false, required: ['causas', 'medidas', 'espinha', 'danos', 'potencial', 'repeticao'],
  properties: {
    espinha: SCHEMA_ESP, danos: AVAL.danos, potencial: AVAL.potencial, repeticao: AVAL.repeticao,
    causas: { type: 'array', items: { type: 'string' } },
    medidas: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['descricao', 'tipo', 'prazoDias'], properties: { descricao: { type: 'string' }, tipo: { type: 'string', enum: ['Eliminação', 'Proteção coletiva', 'Organizativa', 'Formação', 'EPI'] }, prazoDias: { type: 'integer' } } } }
  }
};
function acoesAcidente(caso) {
  const sistema = 'És técnico de segurança no trabalho numa fábrica de embalagens de cartão em Portugal (impressão offset, corte e vinco, colagem, embalamento, logística com empilhadores). ' +
    'Recebes os dados de um acidente de trabalho. Propõe: causas (2 a 5, factos e condições, não culpas) e medidas corretoras (2 a 5), pela hierarquia de prevenção: eliminar o perigo, proteção coletiva, medidas organizativas, formação, EPI. ' +
    'Cada medida concreta e verificável, com prazo realista em dias. Português de Portugal, frases curtas, sem nomes de pessoas. O que a ficha não diz escreve-o como hipótese a confirmar ("verificar se…"). ' +
    'Preenche também a espinha de peixe (6M: maoobra, metodo, maquina, material, ambiente, medicao; 0 a 3 causas curtas por categoria, até 70 caracteres; efeito numa frase; raizCategoria e raiz = a causa raiz, igual a uma das causas da categoria) ' +
    'e a avaliação: danos (pela lesão), potencial lesivo (o que podia ter acontecido) e possibilidade de repetição; "" quando não há dados.';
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

/* ---------- versão 7: importar relatórios de acidentes antigos ----------
   acidimp: {acao:'acidimp', ficheiro, pdf:<base64> | imagem:{mime, b64} | texto}
   Lê o relatório (parte interno, investigação, email, folha de cálculo exportada…) e devolve cada acidente no formato do FLOW.
   Espinha de peixe, causas e medidas: as do documento (doDocumento=true) ou, se não as tiver, propostas (doDocumento=false). */
const ASSIST = ['Sem assistência', 'Primeiros socorros na empresa', 'Centro de saúde', 'Hospital'];
const SCHEMA_ACID = {
  type: 'object', additionalProperties: false, required: ['acidentes'],
  properties: { acidentes: { type: 'array', items: {
    type: 'object', additionalProperties: false,
    required: ['data', 'hora', 'nome', 'empresa', 'posto', 'chefia', 'assistencia', 'baixa', 'diasBaixa', 'regresso', 'testemunhas', 'descricao', 'corpo', 'lesao', 'peca',
      'danos', 'potencial', 'repeticao', 'causas', 'causasDoDocumento', 'espinha', 'espinhaDoDocumento', 'medidas', 'investigacaoFeita', 'duvidas'],
    properties: {
      data: { type: 'string' }, hora: { type: 'string' }, nome: { type: 'string' }, empresa: { type: 'string' }, posto: { type: 'string' }, chefia: { type: 'string' },
      assistencia: { type: 'string', enum: ASSIST.concat(['']) }, baixa: { type: 'string', enum: ['Sem baixa', 'Com baixa', ''] }, diasBaixa: { type: 'integer' },
      regresso: { type: 'string' }, testemunhas: { type: 'string' }, descricao: { type: 'string' }, corpo: { type: 'string' }, lesao: { type: 'string' }, peca: { type: 'string' },
      danos: AVAL.danos, potencial: AVAL.potencial, repeticao: AVAL.repeticao,
      causas: LISTA, causasDoDocumento: { type: 'boolean' }, espinha: SCHEMA_ESP, espinhaDoDocumento: { type: 'boolean' },
      medidas: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['descricao', 'tipo', 'prazoDias', 'doDocumento'], properties: {
        descricao: { type: 'string' }, tipo: { type: 'string', enum: ['Eliminação', 'Proteção coletiva', 'Organizativa', 'Formação', 'EPI'] }, prazoDias: { type: 'integer' }, doDocumento: { type: 'boolean' } } } },
      investigacaoFeita: { type: 'boolean' }, duvidas: LISTA
    } } } }
};
function lerAcidente(d) {
  const nome = String(d.ficheiro || '').slice(0, 200);
  let bloco = null;
  if (d.pdf) { if (String(d.pdf).length > 30e6) return { ok: false, err: 'PDF demasiado grande' }; bloco = { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: String(d.pdf) } }; }
  else if (d.imagem && d.imagem.b64) { if (String(d.imagem.b64).length > 6e6) return { ok: false, err: 'imagem demasiado grande' }; bloco = { type: 'image', source: { type: 'base64', media_type: String(d.imagem.mime || 'image/jpeg'), data: String(d.imagem.b64) } }; }
  else if (d.texto) bloco = { type: 'text', text: 'Conteúdo do documento:\n' + String(d.texto).slice(0, 150000) };
  else return { ok: false, err: 'falta o documento' };
  const sistema = 'És técnico de segurança no trabalho numa fábrica de embalagens de cartão em Portugal (impressão offset, corte e vinco, colagem, embalamento, logística com empilhadores). ' +
    'Recebes um relatório antigo de acidente de trabalho (parte interno do grupo em espanhol ou português, relatório de investigação, email, digitalização ou lista) e passas cada acidente para o formato normalizado da fábrica. ' +
    'Um elemento em "acidentes" por acidente (normalmente um). Regras:\n' +
    '- Só factos do documento; o que não está escrito fica "" (ou 0 em diasBaixa). Datas em AAAA-MM-DD; hora como 17h30.\n' +
    '- descricao: a forma como ocorreu, só factos, em português de Portugal (traduz se vier em espanhol).\n' +
    '- assistencia: Sem assistência / Primeiros socorros na empresa / Centro de saúde / Hospital; baixa: Com baixa ou Sem baixa.\n' +
    '- corpo e lesao: só o que o documento diz, sem diagnósticos novos.\n' +
    '- causas, espinha e medidas: se o documento as tem, transcreve-as (causasDoDocumento / espinhaDoDocumento / doDocumento = true). Se não tem, propõe-nas (false): ' +
    'causas como factos e condições, não culpas; espinha 6M com 0 a 3 causas curtas por categoria e a causa raiz (raizCategoria + raiz igual a uma das causas); ' +
    '2 a 5 medidas pela hierarquia de prevenção (eliminar, proteção coletiva, organizativas, formação, EPI), com prazo realista em dias.\n' +
    '- danos, potencial lesivo e repetição: os do documento ou a tua avaliação pelos factos; "" sem dados.\n' +
    '- investigacaoFeita: true se o documento inclui uma investigação (causas e medidas definidas).\n' +
    '- duvidas: frases curtas com o que não é legível ou não é claro.';
  const r = chamarClaude(sistema, [bloco, { type: 'text', text: 'Ficheiro: ' + nome }], SCHEMA_ACID, 12000);
  return r.ok ? { ok: true, acidentes: (r.dados && r.dados.acidentes) || [] } : r;
}
