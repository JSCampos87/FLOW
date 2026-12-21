/* Segurança · documentos (PDF em PT / ES / EN / FR), leitura de formulários em papel pela fotografia e gravação do PDF.
   Seg.doc.risco(r, lang, tr)        — Identificação e comunicação interna de riscos (o mesmo formulário do papel)
   Seg.doc.notificacao(a, lang, tr)  — Anexo 1 · Parte interno de notificação de acidente (modelo do grupo, 4 horas)
   Seg.doc.investigacao(a, lang, tr) — Informe de investigação de acidente (modelo do grupo, 5 dias)
   Seg.pdf(paginas, nome)            — HTML → PDF (A4) com html2canvas + jsPDF; devolve {bytes, b64}
   Seg.guardar(nome, bytes)          — o utilizador escolhe a pasta e o nome (Edge/Chrome); noutros browsers descarrega
   Seg.gerar(o)                      — escolha da língua → tradução automática revista → PDF → gravar
   Seg.foto(formulario, campos)      — câmara do telemóvel → Claude (Apps Script v5) → campos + dúvidas
   tr: textos livres já traduzidos {campo: texto}; sem tr usa o texto original (português). */
(function(){
var A=App, S=A.S, $=A.$, esc=A.esc, fdate=A.fdate;
var Seg=window.Seg=window.Seg||{};
var LANGS=[['pt','Português'],['es','Español'],['en','English'],['fr','Français']], LI={pt:0,es:1,en:2,fr:3};
Seg.LANGS=LANGS;

/* ---------- textos fixos dos documentos ---------- */
var T={
  /* comunicado de risco */
  crTit:['Identificação e comunicação interna de riscos','Identificación y comunicación interna de riesgos','Internal risk identification and reporting','Identification et communication interne des risques'],
  maq:['Máquina / Posto','Máquina / Puesto','Machine / Workstation','Machine / Poste'],
  resp:['Responsável','Responsable','Person in charge','Responsable'],
  danos:['Podem ocorrer danos','Pueden producirse daños','Possible damage','Dommages possibles'],
  pess:['Pessoais','Personales','Personal','Corporels'], mat:['Materiais','Materiales','Material','Matériels'],
  comun:['Comunicante','Comunicante','Reported by','Déclarant'],
  anon:['Pode deixar em branco o nome para preservar o anonimato','Puede dejar el nombre en blanco para preservar el anonimato','The name may be left blank to remain anonymous','Le nom peut rester vide pour préserver l’anonymat'],
  nome:['Nome','Nombre','Name','Nom'], dRisco:['Data do risco','Fecha del riesgo','Date of the risk','Date du risque'], dCom:['Data da comunicação','Fecha de la comunicación','Date reported','Date de la communication'],
  posto:['Posto de trabalho','Puesto de trabajo','Workstation','Poste de travail'],
  tipoInc:['Tipo de incidência','Tipo de incidencia','Type of incident','Type d’incident'],
  t0:['Riscos de segurança (equipamento, material, produto / substância ou instalação)','Riesgos de seguridad (equipo, material, producto / sustancia o instalación)','Safety risks (equipment, material, product / substance or facility)','Risques de sécurité (équipement, matériel, produit / substance ou installation)'],
  t1:['Incumprimento de norma','Incumplimiento de norma','Non-compliance with a rule','Non-respect d’une règle'],
  t2:['Realização de tarefas / operações incompatíveis','Realización de tareas / operaciones incompatibles','Incompatible tasks / operations','Tâches / opérations incompatibles'],
  t3:['Atuação insegura de pessoal externo','Actuación insegura de personal externo','Unsafe behaviour of external staff','Comportement dangereux du personnel externe'],
  desc:['Descrição do risco identificado','Descripción del riesgo identificado','Description of the identified risk','Description du risque identifié'],
  acImed:['Foi possível realizar alguma ação corretiva imediata?','¿Se pudo realizar alguna acción correctiva inmediata?','Was any immediate corrective action possible?','Une action corrective immédiate a-t-elle été possible ?'],
  sim:['Sim','Sí','Yes','Oui'], nao:['Não','No','No','Non'], qual:['Em caso afirmativo, qual?','En caso afirmativo, ¿cuál?','If so, which one?','Si oui, laquelle ?'],
  assin:['Assinatura','Firma','Signature','Signature'],
  seg:['Validação e seguimento','Validación y seguimiento','Validation and follow-up','Validation et suivi'],
  prio:['Prioridade','Prioridad','Priority','Priorité'], area:['Área afetada','Área afectada','Affected area','Zone concernée'],
  valPor:['Validado por','Validado por','Validated by','Validé par'], respAc:['Responsável das ações','Responsable de las acciones','Action owner','Responsable des actions'],
  acao:['Ação','Acción','Action','Action'], ini:['Início','Inicio','Start','Début'], prazo:['Prazo','Plazo','Deadline','Échéance'], estado:['Estado','Estado','Status','Statut'],
  semAc:['Ainda sem ações definidas.','Todavía sin acciones definidas.','No actions defined yet.','Aucune action définie pour l’instant.'],
  /* notificação de acidente */
  anx:['Anexo 1 · Parte interno de notificação de acidente','Anexo 1 Parte Interno de Notificación de Accidente','Annex 1 · Internal accident notification','Annexe 1 · Déclaration interne d’accident'],
  anxIntro:['O presente documento deve ser comunicado às pessoas da lista abaixo no prazo de 4 horas a contar da hora do acidente.','El presente documento se tendrá que comunicar a la lista de personas que se hace constar más abajo en el plazo de 4 horas a contar desde la hora del accidente.','This document must be sent to the people listed below within 4 hours of the accident.','Ce document doit être communiqué aux personnes indiquées ci-dessous dans un délai de 4 heures à compter de l’heure de l’accident.'],
  parte:['Parte interno de notificação de acidente','Parte Interno de Notificación de Accidente','Internal accident notification','Déclaration interne d’accident'],
  planta:['Fábrica','Planta','Plant','Usine'], fecha:['Data','Fecha','Date','Date'], hora:['Hora do acidente','Hora de accidente','Time of accident','Heure de l’accident'],
  acid:['Nome da pessoa acidentada','Nombre persona accidentada','Injured person','Nom de la personne accidentée'], puesto:['Posto de trabalho','Puesto de trabajo','Workstation','Poste de travail'],
  mando:['Chefia da pessoa acidentada','Mando persona accidentada','Injured person’s manager','Responsable hiérarchique'], lugar:['Local da assistência','Lugar de la asistencia','Where treated','Lieu de prise en charge'],
  fotos:['Foram tiradas fotografias da zona / máquina / materiais','Se han tomado fotos de la zona / máquina / materiales','Photos taken of the area / machine / materials','Photos prises de la zone / machine / matériels'],
  test:['Testemunhas','Testigos','Witnesses','Témoins'], semTest:['Sem testemunhas','Sin testigos','No witnesses','Aucun témoin'],
  ocorr:['Descrição do ocorrido','Descripción de lo ocurrido','Description of what happened','Description des faits'],
  ocorrN:['Omitir opiniões e centrar só nos factos ocorridos','Omitir opiniones y centrado solo en los hechos acontecidos','Leave out opinions; facts only','Sans opinions, uniquement les faits'],
  baixa:['Baixa médica','Baja médica','Sick leave','Arrêt de travail'],
  env:['Enviar a','Enviar a','Send to','Envoyer à'], cargo:['Função','Cargo','Role','Fonction'], correio:['Correio eletrónico','Correo electrónico','E-mail','E-mail'],
  /* investigação */
  invTit:['Relatório de investigação de acidente','Informe de investigación de accidente','Accident investigation report','Rapport d’enquête d’accident'],
  trab:['Nome do(s) trabalhador(es) acidentado(s)','Nombre y apellidos trabajador/es accidentados','Injured worker(s)','Travailleur(s) accidenté(s)'], dni:['Documento de identificação','DNI o pasaporte','ID / passport','Pièce d’identité'],
  fh:['Data e hora do acidente','Fecha y hora del accidente','Date and time of accident','Date et heure de l’accident'], form:['Formação recebida associada ao posto','Formación recibida asociada al puesto','Training received for the job','Formation reçue liée au poste'],
  vDanos:['Avaliação de danos','Valoración de daños','Damage assessment','Évaluation des dommages'], pot:['Potencial lesivo','Potencialidad lesiva','Injury potential','Gravité potentielle'],
  rep:['Possibilidade de repetição','Posibilidad de repetición','Likelihood of recurrence','Probabilité de répétition'], rec:['Recorrência da causa','Recurrencia de la causa','Recurrence of the cause','Récurrence de la cause'],
  rev:['Necessidade de rever a avaliação de riscos','Necesidad de revisión de la evaluación de riesgos','Risk assessment review needed','Révision de l’évaluation des risques nécessaire'],
  anDanos:['Análise de danos','Análisis de daños','Damage analysis','Analyse des dommages'], pessoais:['Pessoais','Personales','Personal','Corporels'], corpo:['Parte do corpo','Parte del cuerpo','Body part','Partie du corps'],
  lesao:['Descrição da lesão','Descripción de lesión','Injury description','Description de la lésion'], materiais:['Materiais','Materiales','Material','Matériels'], peca:['Peça ou equipamento danificado','Pieza o equipo dañado','Damaged part or equipment','Pièce ou équipement endommagé'],
  forma:['Forma como se produziu: descrição dos factos','Forma en que se produjo: descripción de los hechos','How it happened: description of the facts','Déroulement : description des faits'],
  formaN:['(ampliação da informação da notificação, para uma melhor análise das causas do ponto de vista preventivo)','(ampliación de la información facilitada en la notificación que ayude a un mejor análisis de las causas desde el punto de vista preventivo)','(expanding on the notification to help analyse the causes from a preventive point of view)','(complément de la déclaration pour mieux analyser les causes d’un point de vue préventif)'],
  causas:['Causas','Causas','Causes','Causes'],
  espTit:['Análise de causas · espinha de peixe (6M)','Análisis de causas · espina de pescado (6M)','Cause analysis · fishbone diagram (6M)','Analyse des causes · diagramme d’Ishikawa (6M)'],
  espEfeito:['Efeito','Efecto','Effect','Effet'], espRaiz:['Causa raiz','Causa raíz','Root cause','Cause racine'],
  m6_maoobra:['Mão de obra','Mano de obra','Manpower','Main-d’œuvre'], m6_metodo:['Método','Método','Method','Méthode'], m6_maquina:['Máquina','Máquina','Machine','Machine'],
  m6_material:['Material','Material','Material','Matière'], m6_ambiente:['Meio ambiente','Entorno','Environment','Milieu'], m6_medicao:['Medição','Medición','Measurement','Mesure'],
  arvTit:['Análise de causas · árvore de causas','Análisis de causas · árbol de causas','Cause analysis · cause tree','Analyse des causes · arbre des causes'],
  arvAcid:['Acidente','Accidente','Accident','Accident'],
  arv_atos:['Atos inseguros','Actos inseguros','Unsafe acts','Actes dangereux'], arv_condicoes:['Condições inseguras','Condiciones inseguras','Unsafe conditions','Conditions dangereuses'],
  arv_pessoais:['Fatores pessoais','Factores personales','Personal factors','Facteurs personnels'], arv_lideranca:['Fatores de liderança','Factores de liderazgo','Leadership factors','Facteurs de leadership'],
  arv_organizacionais:['Fatores organizacionais','Factores organizativos','Organisational factors','Facteurs organisationnels'],
  realiz:['Realizado','Realizado','Prepared by','Réalisé par'], revis:['Revisto','Revisado','Reviewed by','Révisé par'], chefe:['Chefe de produção','Jefe de Producción','Production manager','Responsable de production'], coord:['Coordenador de segurança','Coordinador Seguridad','Safety coordinator','Coordinateur sécurité'],
  dataAss:['Data e assinatura','Fecha y firma','Date and signature','Date et signature'],
  medidas:['Medidas corretoras a adotar','Medidas correctoras a adoptar','Corrective measures','Mesures correctives'], descr:['Descrição','Descripción','Description','Description'], verif:['Verificação','Verificación','Verification','Vérification'],
  defEm:['Definida em','Fecha de definición','Date defined','Date de définition'], concl:['Conclusão prevista','Fecha prevista de cierre','Expected completion','Fin prévue'],
  setor:['Setor','Sector','Department','Secteur']
};
/* valores das listas (o que se guarda é a versão em português) */
var V={
  'Leve':['Leve','Leve','Minor','Légère'],'Grave':['Grave','Grave','Serious','Grave'],'Muito grave':['Muito grave','Muy grave','Very serious','Très grave'],'Mortal':['Mortal','Mortal','Fatal','Mortelle'],
  'Baixa':['Baixa','Baja','Low','Faible'],'Média':['Média','Media','Medium','Moyenne'],'Alta':['Alta','Alta','High','Élevée'],
  'Acidente prévio':['Acidente prévio','Accidente previo','Previous accident','Accident antérieur'],'Comunicado de risco':['Comunicado de risco','Notificación del riesgo','Risk report','Signalement de risque'],'Não recorrente':['Não recorrente','No recurrente','Not recurrent','Non récurrent'],
  'Sim':['Sim','Sí','Yes','Oui'],'Não':['Não','No','No','Non'],
  'Sem assistência':['Sem assistência','Sin asistencia','No treatment','Sans soins'],'Primeiros socorros na empresa':['Primeiros socorros na empresa','Primeros auxilios en la empresa','First aid on site','Premiers secours sur site'],'Centro de saúde':['Centro de saúde','Centro de salud','Health centre','Centre de santé'],'Hospital':['Hospital','Hospital','Hospital','Hôpital'],
  'Com baixa':['Com baixa','Con baja','With sick leave','Avec arrêt'],'Sem baixa':['Sem baixa','Sin baja','Without sick leave','Sans arrêt'],
  'Responsável de produção':['Responsável de produção','Responsable de Producción','Production manager','Responsable de production'],'Gerência':['Gerência','Gerencia','Management','Direction'],'Diretor de RH':['Diretor de RH','Director de RRHH','HR director','Directeur RH'],
  'Diretor de operações':['Diretor de operações','Director de operaciones','Operations director','Directeur des opérations'],'Diretor da divisão Paper':['Diretor da divisão Paper','Director División Paper','Paper division director','Directeur division Paper'],
  'Coordenador de segurança corporativo':['Coordenador de segurança corporativo','Coordinador de Seguridad Corporativo','Corporate safety coordinator','Coordinateur sécurité groupe'],'CEO':['CEO','CEO','CEO','CEO'],
  'Trivial':['Trivial','Trivial','Trivial','Trivial'],'Tolerável':['Tolerável','Tolerable','Tolerable','Tolérable'],'Moderado':['Moderado','Moderado','Moderate','Modéré'],'Importante':['Importante','Importante','Significant','Important'],'Intolerável':['Intolerável','Intolerable','Intolerable','Intolérable'],
  'Pendente':['Pendente','Pendiente','Pending','En attente'],'Em curso':['Em curso','En curso','In progress','En cours'],'Realizado':['Realizado','Realizado','Done','Réalisé']
};
function t(k,l){ var r=T[k]; return r? (r[LI[l]||0]||r[0]) : k }
function v(x,l){ var r=V[x]; return r? (r[LI[l]||0]||r[0]) : (x==null?'':x) }
Seg.t=t; Seg.v=v; Seg.T=T; Seg.V=V;

/* ---------- espinha de peixe (Ishikawa, 6M) ----------
   esp = {efeito, raiz, c:{maoobra:[causa…], metodo:[…], …}}; Seg.espinha devolve um SVG (ecrã e PDF).
   As cores vêm das variáveis do tema já resolvidas, porque o html2canvas não lê var() dentro do SVG. */
Seg.M6=['maoobra','metodo','maquina','material','ambiente','medicao'];
Seg.espVazia=function(esp){ return !esp || !Seg.M6.some(function(k){ return (esp.c&&esp.c[k]||[]).length }) };
/* parte o texto em linhas de até n caracteres (palavras muito longas partem-se a meio) */
Seg.quebra=function(x, n, max){ var lin=[], u=''; String(x||'').trim().split(/\s+/).filter(Boolean).forEach(function(w){
    while(w.length>n){ if(u){ lin.push(u); u='' } lin.push(w.slice(0,n)); w=w.slice(n) }
    if(!u) u=w; else if((u+' '+w).length<=n) u+=' '+w; else { lin.push(u); u=w } });
  if(u) lin.push(u); if(max && lin.length>max){ lin=lin.slice(0,max); lin[max-1]=lin[max-1].replace(/.?$/,'…') } return lin };
function cores(){ var cs=getComputedStyle(document.documentElement), cv=function(n,d){ return cs.getPropertyValue(n).trim()||d };
  return {fg:cv('--fg','#1d2327'), mu:cv('--muted','#5a6771'), li:cv('--line','#dde3df'), ac:cv('--c-seg','#b42318'), sf:cv('--surface-2','#f1f4f2')} }
/* linhas de texto centradas verticalmente em y */
function textoSvg(lin, x, y, o){ var lh=o.lh||14, y0=y-(lin.length-1)*lh/2+(o.fs||12)*0.35;
  return '<text x="'+x+'" y="'+y0+'" font-size="'+(o.fs||12)+'" text-anchor="'+(o.anchor||'middle')+'" fill="'+o.fill+'"'+(o.bold?' font-weight="bold"':'')+'>'+
    lin.map(function(t,k){ return '<tspan x="'+x+'"'+(k?' dy="'+lh+'"':'')+'>'+esc(t)+'</tspan>' }).join('')+'</text>' }
Seg.espinha=function(esp, l, tr){
  esp=esp||{}; var c=esp.c||{}, K=cores(), fg=K.fg, mu=K.mu, ac=K.ac, sf=K.sf;
  /* causas em várias linhas (sem cortar): a altura do desenho cresce com o texto */
  var LH=13, N=30, cz=function(k){ return (c[k]||[]).slice(0,6).map(function(x,j){ var t=tr&&tr['e_'+k+'_'+j]!=null? tr['e_'+k+'_'+j] : x; return Seg.quebra(t,N,5) }) };
  var precisa=function(k){ return cz(k).reduce(function(s,L){ return s+L.length*LH+10 },0)+30 };
  var lenC=Math.max(190, precisa('maoobra'), precisa('metodo'), precisa('maquina')), lenB=Math.max(190, precisa('material'), precisa('ambiente'), precisa('medicao'));
  var W=1180, yS=50+lenC, H=yS+lenB+50, xH=960, xs=[400,670,940], o=[];
  o.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" width="100%" style="display:block;font-family:Arial,Helvetica,sans-serif" role="img" aria-label="'+esc(t('espTit',l))+'">');
  o.push('<line x1="30" y1="'+yS+'" x2="'+xH+'" y2="'+yS+'" stroke="'+fg+'" stroke-width="3"/><polygon points="'+xH+','+(yS-9)+' '+(xH+14)+','+yS+' '+xH+','+(yS+9)+'" fill="'+fg+'"/>');
  var ef=String(tr&&tr.espEfeito!=null? tr.espEfeito : esp.efeito||''), lin=Seg.quebra(ef,24,8), hE=Math.max(140, lin.length*17+44);
  o.push('<rect x="'+(xH+18)+'" y="'+(yS-hE/2)+'" width="'+(W-xH-22)+'" height="'+hE+'" rx="8" fill="'+sf+'" stroke="'+ac+'" stroke-width="2"/>');
  o.push('<text x="'+(xH+28)+'" y="'+(yS-hE/2+20)+'" font-size="12" fill="'+mu+'" font-weight="bold">'+esc(t('espEfeito',l).toUpperCase())+'</text>');
  o.push(textoSvg(lin, xH+28, yS+10, {fs:14, lh:17, anchor:'start', fill:fg}));
  Seg.M6.forEach(function(k,n){ var cima=n<3, x=xs[n%3], len=cima? lenC : lenB, yE=cima? yS-len : yS+len, x0=x-140, L=cz(k);
    o.push('<line x1="'+x+'" y1="'+yS+'" x2="'+x0+'" y2="'+yE+'" stroke="'+fg+'" stroke-width="2"/>');
    o.push('<rect x="'+(x0-70)+'" y="'+(cima? yE-34 : yE+4)+'" width="140" height="28" rx="6" fill="'+ac+'"/><text x="'+x0+'" y="'+(cima? yE-15 : yE+23)+'" font-size="14" font-weight="bold" fill="#fff" text-anchor="middle">'+esc(t('m6_'+k,l))+'</text>');
    var tot=L.reduce(function(s,q){ return s+q.length*LH+10 },0), d=(len-tot)/2;   /* distância desde a ponta da espinha */
    L.forEach(function(q,j){ var h=q.length*LH+10, dm=d+h/2; d+=h; var f=dm/len, yy=cima? yE+len*f : yE-len*f, xx=x0+(x-x0)*f, raiz=esp.raiz && esp.raiz===k+'_'+j;
      if(raiz) q=q.slice(0,-1).concat([q[q.length-1]+' ★']);
      o.push('<line x1="'+(xx-12)+'" y1="'+yy+'" x2="'+xx+'" y2="'+yy+'" stroke="'+mu+'" stroke-width="1.2"/>');
      o.push(textoSvg(q, xx-16, yy, {fs:11.5, lh:LH, anchor:'end', fill:raiz? ac : fg, bold:raiz})) });
    if((c[k]||[]).length>6) o.push('<text x="'+(x0+10)+'" y="'+(cima? yE+16 : yE-8)+'" font-size="11" fill="'+mu+'">+'+((c[k]||[]).length-6)+'</text>') });
  o.push('</svg>'); return o.join('');
};

/* ---------- árvore de causas (modelo do grupo) ----------
   arv = {atos:[causa, porquê, porquê], condicoes:[…], pessoais, lideranca, organizacionais}: ACIDENTE → 5 fatores → até 3 níveis. */
Seg.ARV=['atos','condicoes','pessoais','lideranca','organizacionais'];
Seg.arvVazia=function(arv){ return !arv || !Seg.ARV.some(function(k){ return (arv[k]||[]).some(function(x){ return String(x||'').trim() }) }) };
Seg.arvore=function(arv, l, tr){
  arv=arv||{}; var K=cores(), fg=K.fg, ac=K.ac, o=[], W=1080, xA=6, wA=118, xC=158, wC=160, xs=[360,600,840], wN=210, G=12, LH=15;
  var txA=function(k,j){ return tr&&tr['a_'+k+'_'+j]!=null? tr['a_'+k+'_'+j] : (arv[k]||[])[j] };
  var rows=Seg.ARV.map(function(k){ var cat=Seg.quebra(t('arv_'+k,l).toUpperCase(),17,3), niv=[0,1,2].map(function(j){ return Seg.quebra(txA(k,j),28,8) });
    var n=Math.max(cat.length, Math.max.apply(null, niv.map(function(q){ return q.length }))); return {k:k, cat:cat, niv:niv, h:Math.max(56, n*LH+20)} });
  var y=8; rows.forEach(function(r){ r.y=y; r.c=y+r.h/2; y+=r.h+G }); var H=y-G+8, yM=H/2;
  var caixa=function(x,y0,w,h){ return '<rect x="'+x+'" y="'+y0+'" width="'+w+'" height="'+h+'" rx="9" fill="#fff" stroke="'+fg+'" stroke-width="2.4"/>' };
  o.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" width="100%" style="display:block;font-family:Arial,Helvetica,sans-serif" role="img" aria-label="'+esc(t('arvTit',l))+'">');
  rows.forEach(function(r){ o.push('<line x1="'+(xA+wA)+'" y1="'+yM+'" x2="'+xC+'" y2="'+r.c+'" stroke="'+fg+'" stroke-width="2.4"/>');
    o.push('<line x1="'+(xC+wC)+'" y1="'+r.c+'" x2="'+xs[2]+'" y2="'+r.c+'" stroke="'+fg+'" stroke-width="2.4"/>') });
  o.push(caixa(xA, yM-32, wA, 64)+textoSvg([t('arvAcid',l).toUpperCase()], xA+wA/2, yM, {fs:13, bold:1, fill:ac}));
  rows.forEach(function(r){ o.push(caixa(xC, r.y, wC, r.h)+textoSvg(r.cat, xC+wC/2, r.c, {fs:12.5, lh:LH, bold:1, fill:ac}));
    r.niv.forEach(function(q,j){ o.push(caixa(xs[j], r.y, wN, r.h)+(q.length? textoSvg(q, xs[j]+wN/2, r.c, {fs:12, lh:LH, bold:1, fill:fg}) : '')) }) });
  o.push('</svg>'); return o.join('');
};

/* ---------- peças ---------- */
var CSS='@page{size:A4;margin:12mm}*{box-sizing:border-box}html,body{margin:0;background:#fff;color:var(--fg);font:10pt/1.35 var(--f-body);-webkit-print-color-adjust:exact;print-color-adjust:exact}'+
  '.pg{width:186mm;margin:0 auto 8mm;background:#fff}.pg+.pg{break-before:page}'+
  '.dh{display:flex;align-items:center;gap:12px;border-bottom:2.5px solid var(--c-seg);padding-bottom:7px;margin-bottom:9px}.dh img{height:12mm}.dh div{flex:1}.dh small{display:block;font:600 7.5pt var(--f-mono);letter-spacing:.08em;color:var(--c-seg);text-transform:uppercase}'+
  '.dh h1{font:700 15pt/1.1 var(--f-display);margin:2px 0 0;text-transform:uppercase}.dh b{font:700 11pt var(--f-mono);border:1px solid var(--line);border-radius:6px;padding:4px 8px}'+
  'table.f{width:100%;border-collapse:collapse;margin-bottom:7px;table-layout:fixed}table.f td,table.f th{border:1px solid #9aa3a8;padding:4px 6px;vertical-align:top;word-break:break-word}'+
  'table.f th{background:var(--surface-2);text-align:left;font:600 7.5pt var(--f-mono);letter-spacing:.04em;text-transform:uppercase;color:var(--muted)}table.f td.l{background:var(--surface-2);font-weight:600;font-size:8.5pt;width:34%}'+
  '.sec{background:var(--fg);color:#fff;font:700 8.5pt var(--f-mono);letter-spacing:.06em;text-transform:uppercase;padding:3px 7px;margin:8px 0 0}'+
  '.box{border:1px solid #9aa3a8;padding:6px 8px;white-space:pre-wrap;word-break:break-word;margin-bottom:7px}.note{font-size:8pt;color:var(--muted);font-style:italic}'+
  '.cb{display:inline-block;width:3.2mm;height:3.2mm;border:1px solid var(--fg);vertical-align:-.4mm;margin-right:4px;position:relative}.cb.on::after{content:"";position:absolute;inset:.5mm;background:var(--fg)}.op{display:inline-block;margin-right:12px;white-space:nowrap}'+
  '.sig td{height:16mm}.ft{display:flex;justify-content:space-between;font:7pt var(--f-mono);color:var(--faint);margin-top:6px}.intro{font-size:9pt;margin:0 0 8px}';
var VARS=['--bg','--surface','--surface-2','--line','--fg','--muted','--faint','--c-seg','--ok','--bad','--warn','--f-display','--f-body','--f-mono'];
function tx(s){ return esc(String(s==null?'':s).trim()) }
function cb(on){ return '<span class="cb'+(on?' on':'')+'"></span>' }
function ops(lista, valor, l){ return lista.map(function(o){ return '<span class="op">'+cb(o===valor)+esc(v(o,l))+'</span>' }).join('') }
function cab(eyebrow, titulo, num){ var logo=new URL('assets/logo.png',location.href).href;
  return '<div class="dh"><img src="'+logo+'" alt=""><div><small>'+esc(eyebrow)+'</small><h1>'+esc(titulo)+'</h1></div>'+(num?'<b>'+esc(num)+'</b>':'')+'</div>' }
function rodape(txt){ return '<div class="ft"><span>Hinojosa Packaging Graphicsleader · '+esc(txt||'')+'</span><span>FLOW · '+fdate(A.today())+'</span></div>' }
function linha(l, val){ return '<tr><td class="l">'+esc(l)+'</td><td>'+(val==null||val===''?'&nbsp;':val)+'</td></tr>' }
function txt(o, tr, k){ return tr && tr[k]!=null? tr[k] : o[k] }

/* ---------- comunicado de risco ---------- */
var TIPOS=['t0','t1','t2','t3'];
Seg.TIPOS_RISCO=TIPOS.map(function(k){ return T[k][0] });
Seg.doc={};
Seg.cab=cab; Seg.rodape=rodape;   /* também para os PDF da documentação externa e das autorizações de trabalho (segext.js) */
Seg.doc.risco=function(r, l, tr){
  var acs=(Seg.acoesDe? Seg.acoesDe(r.id) : []);
  return '<div class="pg">'+cab('Hinojosa Packaging Graphicsleader', t('crTit',l), r.numero)+
    '<table class="f"><tr><td class="l">'+esc(t('maq',l))+'</td><td>'+tx(txt(r,tr,'maquina'))+'</td><td class="l">'+esc(t('resp',l))+'</td><td>'+tx(r.respArea)+'</td></tr>'+
    '<tr><td class="l">'+esc(t('danos',l))+'</td><td colspan="3"><span class="op">'+cb(r.danosPessoais)+esc(t('pess',l))+'</span><span class="op">'+cb(r.danosMateriais)+esc(t('mat',l))+'</span></td></tr></table>'+
    '<div class="sec">'+esc(t('comun',l))+'</div><p class="note" style="margin:2px 0 4px">'+esc(t('anon',l))+'</p>'+
    '<table class="f"><tr><td class="l">'+esc(t('nome',l))+'</td><td colspan="3">'+tx(r.comunicante)+'</td></tr>'+
    '<tr><td class="l">'+esc(t('dRisco',l))+'</td><td>'+(r.dataRisco?fdate(r.dataRisco):'')+'</td><td class="l">'+esc(t('dCom',l))+'</td><td>'+(r.dataComunicacao?fdate(r.dataComunicacao):'')+'</td></tr>'+
    '<tr><td class="l">'+esc(t('posto',l))+'</td><td colspan="3">'+tx(txt(r,tr,'posto'))+'</td></tr></table>'+
    '<div class="sec">'+esc(t('tipoInc',l))+'</div><table class="f"><tr><td>'+TIPOS.map(function(k){ return '<div>'+cb(r.tipo===T[k][0])+esc(t(k,l))+'</div>' }).join('')+'</td></tr></table>'+
    '<div class="sec">'+esc(t('desc',l))+'</div><div class="box" style="min-height:34mm">'+tx(txt(r,tr,'descricao'))+'</div>'+
    '<table class="f"><tr><td>'+esc(t('acImed',l))+' <span class="op" style="margin-left:8px">'+cb(r.acaoImediata==='Sim')+esc(t('sim',l))+'</span><span class="op">'+cb(r.acaoImediata==='Não')+esc(t('nao',l))+'</span><br><span class="note">'+esc(t('qual',l))+'</span><div style="min-height:12mm;white-space:pre-wrap">'+tx(txt(r,tr,'acaoImediataQual'))+'</div></td></tr>'+
    '<tr class="sig"><td><span class="note">'+esc(t('assin',l))+'</span></td></tr></table>'+
    (r.estado && r.estado!=='Por validar'? '<div class="sec">'+esc(t('seg',l))+'</div><table class="f"><tr><td class="l">'+esc(t('prio',l))+'</td><td>'+tx(v(r.prioridade,l))+'</td><td class="l">'+esc(t('area',l))+'</td><td>'+tx(r.area)+'</td></tr>'+
      '<tr><td class="l">'+esc(t('valPor',l))+'</td><td>'+tx(r.validacao&&r.validacao.nome)+(r.validacao&&r.validacao.em?' · '+fdate(r.validacao.em):'')+'</td><td class="l">'+esc(t('respAc',l))+'</td><td>'+tx(r.resp&&r.resp.nome)+'</td></tr></table>'+
      (acs.length? '<table class="f"><tr><th style="width:52%">'+esc(t('acao',l))+'</th><th>'+esc(t('resp',l))+'</th><th>'+esc(t('ini',l))+'</th><th>'+esc(t('prazo',l))+'</th><th>'+esc(t('estado',l))+'</th></tr>'+
        acs.map(function(a){ return '<tr><td>'+tx(tr&&tr['ac_'+a.id]!=null? tr['ac_'+a.id] : a.acao)+'</td><td>'+tx(a.responsavel)+'</td><td>'+(a.dataInicio?fdate(a.dataInicio):'')+'</td><td>'+(a.dataFim?fdate(a.dataFim):'')+'</td><td>'+tx(v(a.estado,l))+'</td></tr>' }).join('')+'</table>' : '<p class="note">'+esc(t('semAc',l))+'</p>') : '')+
    rodape(t('crTit',l))+'</div>';
};
Seg.doc.riscoTextos=function(r){ var o={maquina:r.maquina, posto:r.posto, descricao:r.descricao, acaoImediataQual:r.acaoImediataQual};
  (Seg.acoesDe? Seg.acoesDe(r.id) : []).forEach(function(a){ o['ac_'+a.id]=a.acao }); return o };

/* ---------- acidente: notificação (anexo 1 do grupo) ---------- */
Seg.ENVIAR_DEF=[['Responsável de produção',''],['Gerência',''],['Diretor de RH',''],['Diretor de operações',''],['Diretor da divisão Paper',''],['Coordenador de segurança corporativo',''],['CEO','']];
Seg.doc.notificacao=function(a, l, tr){
  var env=(a.enviarA&&a.enviarA.length? a.enviarA : (Seg.cfg? Seg.cfg().enviarA : null))||[];
  return '<div class="pg">'+cab(t('anx',l), t('parte',l), a.numero)+'<p class="intro">'+esc(t('anxIntro',l))+'</p>'+
    '<table class="f">'+linha(t('planta',l),'Hinojosa Packaging Graphicsleader')+linha(t('fecha',l),a.data?fdate(a.data):'')+linha(t('hora',l),tx(a.hora))+
      linha(t('acid',l),tx((a.empresa?a.empresa+' – ':'')+(a.nome||'')))+linha(t('puesto',l),tx(txt(a,tr,'posto')))+linha(t('mando',l),tx(a.mando))+linha(t('lugar',l),tx(v(a.assistencia,l)))+
      linha(t('baixa',l),tx(v(a.baixa,l)))+'</table>'+
    '<table class="f"><tr><td>'+esc(t('fotos',l))+' — <b>'+esc(v(a.fotos||'Não',l))+'</b></td></tr><tr><td>'+esc(t('test',l))+': '+(a.testemunhas? tx(txt(a,tr,'testemunhas')) : '<b>'+esc(t('semTest',l))+'</b>')+'</td></tr></table>'+
    '<div class="sec">'+esc(t('ocorr',l))+'</div><p class="note" style="margin:2px 0 4px">('+esc(t('ocorrN',l))+')</p><div class="box" style="min-height:45mm">'+tx(txt(a,tr,'descricao'))+'</div>'+
    '<div class="sec">'+esc(t('env',l))+'</div><table class="f"><tr><th>'+esc(t('cargo',l))+'</th><th>'+esc(t('correio',l))+'</th></tr>'+
      env.map(function(e){ return '<tr><td>'+tx(v(e[0],l))+'</td><td class="mono">'+tx(e[1])+'</td></tr>' }).join('')+'</table>'+
    rodape(t('parte',l))+'</div>';
};
Seg.doc.notificacaoTextos=function(a){ return {posto:a.posto, testemunhas:a.testemunhas, descricao:a.descricao} };

/* ---------- acidente: investigação (5 dias) ---------- */
Seg.doc.investigacao=function(a, l, tr){
  var i=a.inv||{}, m=i.medidas||[];
  return '<div class="pg">'+cab(t('invTit',l), t('invTit',l), a.numero)+
    '<table class="f">'+linha(t('trab',l),tx(a.nome))+linha(t('dni',l),tx(i.dni))+linha(t('fh',l),(a.data?fdate(a.data):'')+' '+tx(a.hora))+linha(t('form',l),tx(txt(i,tr,'formacao')))+
      linha(t('vDanos',l),ops(['Leve','Grave','Muito grave','Mortal'],i.danos,l))+linha(t('pot',l),ops(['Leve','Grave','Muito grave'],i.potencial,l))+linha(t('rep',l),ops(['Baixa','Média','Alta'],i.repeticao,l))+
      linha(t('rec',l),ops(['Acidente prévio','Comunicado de risco','Não recorrente'],i.recorrencia,l))+linha(t('rev',l),ops(['Sim','Não'],i.revisao,l))+'</table>'+
    '<div class="sec">'+esc(t('anDanos',l))+'</div><table class="f">'+linha(t('pessoais',l)+' · '+t('corpo',l),tx(txt(i,tr,'corpo')))+linha(t('pessoais',l)+' · '+t('lesao',l),tx(txt(i,tr,'lesao')))+linha(t('materiais',l)+' · '+t('peca',l),tx(txt(i,tr,'peca')))+'</table>'+
    '<div class="sec">'+esc(t('forma',l))+'</div><p class="note" style="margin:2px 0 4px">'+esc(t('formaN',l))+'</p><div class="box" style="min-height:40mm">'+tx(txt(i,tr,'factos'))+'</div>'+
    (i.causas? '<div class="sec">'+esc(t('causas',l))+'</div><div class="box">'+tx(txt(i,tr,'causas'))+'</div>' : '')+
    '<table class="f sig"><tr><th>'+esc(t('realiz',l))+'</th><th>'+esc(t('revis',l))+'</th><th>'+esc(t('revis',l))+'</th></tr>'+
      '<tr><td>'+esc(t('nome',l))+': '+tx(i.realizado)+'<br>'+esc(t('mando',l).split(' ')[0])+'</td><td>'+esc(t('nome',l))+': '+tx(i.revisto1)+'<br>'+esc(t('chefe',l))+'</td><td>'+esc(t('nome',l))+': '+tx(i.revisto2)+'<br>'+esc(t('coord',l))+'</td></tr>'+
      '<tr><td><span class="note">'+esc(t('dataAss',l))+'</span></td><td><span class="note">'+esc(t('dataAss',l))+'</span></td><td><span class="note">'+esc(t('dataAss',l))+'</span></td></tr></table>'+
    '<div class="sec">'+esc(t('medidas',l))+'</div><table class="f"><tr><th style="width:42%">'+esc(t('descr',l))+'</th><th>'+esc(t('resp',l))+'</th><th>'+esc(t('defEm',l))+'</th><th>'+esc(t('concl',l))+'</th><th>'+esc(t('verif',l))+'</th></tr>'+
      (m.length? m.map(function(x,k){ return '<tr><td>'+tx(tr&&tr['m'+k]!=null? tr['m'+k] : x.descricao)+'</td><td>'+tx(x.responsavel)+'</td><td>'+(x.inicio?fdate(x.inicio):'')+'</td><td>'+(x.prazo?fdate(x.prazo):'')+'</td><td>'+tx(x.verificacao)+'</td></tr>' }).join('') : '<tr><td colspan="5">&nbsp;</td></tr>')+'</table>'+
    '<table class="f"><tr><td class="l">'+esc(t('acid',l))+'</td><td>'+tx(a.nome)+'</td><td class="l">'+esc(t('setor',l))+'</td><td>'+tx(txt(a,tr,'posto'))+'</td></tr></table>'+
    rodape(t('invTit',l))+'</div>'+
    (Seg.espVazia(i.espinha)? '' : Seg.doc.espinha(a, l, tr))+
    (Seg.arvVazia(i.arvore)? '' : Seg.doc.arvore(a, l, tr));
};
Seg.doc.espinha=function(a, l, tr){ var e=a.inv.espinha, c=e.c||{}, rz=e.raiz? String(e.raiz).split('_') : null, txE=function(k,j){ return tr&&tr['e_'+k+'_'+j]!=null? tr['e_'+k+'_'+j] : c[k][j] };
  return '<div class="pg">'+cab(t('invTit',l), t('espTit',l), a.numero)+'<div style="margin:6px 0 10px">'+Seg.espinha(e, l, tr)+'</div>'+
    (rz && c[rz[0]] && c[rz[0]][+rz[1]]!=null? '<div class="sec">'+esc(t('espRaiz',l))+'</div><div class="box"><b>'+esc(t('m6_'+rz[0],l))+'</b> · '+tx(txE(rz[0],+rz[1]))+'</div>' : '')+
    '<table class="f">'+Seg.M6.filter(function(k){ return (c[k]||[]).length }).map(function(k){ return linha(t('m6_'+k,l), c[k].map(function(x,j){ return '• '+tx(txE(k,j)) }).join('<br>')) }).join('')+'</table>'+
    rodape(t('invTit',l))+'</div>';
};
Seg.doc.arvore=function(a, l, tr){
  return '<div class="pg">'+cab(t('invTit',l), t('arvTit',l), a.numero)+'<div style="margin:6px 0 10px">'+Seg.arvore(a.inv.arvore, l, tr)+'</div>'+rodape(t('invTit',l))+'</div>' };
Seg.doc.investigacaoTextos=function(a){ var i=a.inv||{}, o={posto:a.posto, formacao:i.formacao, corpo:i.corpo, lesao:i.lesao, peca:i.peca, factos:i.factos, causas:i.causas}, e=i.espinha;
  (i.medidas||[]).forEach(function(x,k){ o['m'+k]=x.descricao });
  if(!Seg.arvVazia(i.arvore)) Seg.ARV.forEach(function(k){ (i.arvore[k]||[]).forEach(function(x,j){ if(String(x||'').trim()) o['a_'+k+'_'+j]=x }) });
  if(!Seg.espVazia(e)){ o.espEfeito=e.efeito; Seg.M6.forEach(function(k){ ((e.c||{})[k]||[]).forEach(function(x,j){ o['e_'+k+'_'+j]=x }) }) }
  return o };

/* ---------- documento, PDF e gravação ---------- */
function documento(titulo, corpo){
  var cs=getComputedStyle(document.documentElement), vars=':root{'+VARS.map(function(x){ return x+':'+cs.getPropertyValue(x).trim() }).join(';')+'}';
  var fontes=Array.prototype.filter.call(document.querySelectorAll('link[rel=stylesheet]'),function(x){ return /fonts\.googleapis/.test(x.href) }).map(function(x){ return '<link rel="stylesheet" href="'+esc(x.href)+'">' }).join('');
  return '<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>'+esc(titulo)+'</title>'+fontes+'<style>'+vars+CSS+'</style></head><body>'+corpo+'</body></html>';
}
function carregar(src, ok){ if(ok()) return Promise.resolve(); return new Promise(function(res,rej){ var sc=document.createElement('script'); sc.src=src; sc.onload=res; sc.onerror=function(){ rej(new Error('sem ligação à biblioteca de PDF')) }; document.head.appendChild(sc) }) }
Seg.pdf=async function(paginas, nome){
  await carregar('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', function(){ return window.jspdf&&window.jspdf.jsPDF });
  await carregar('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', function(){ return window.html2canvas });
  var fr=document.createElement('iframe'); fr.setAttribute('aria-hidden','true'); fr.style.cssText='position:fixed;left:-10000px;top:0;width:820px;height:1200px;border:0'; document.body.appendChild(fr);
  try{
    var d=fr.contentDocument; d.open(); d.write(documento(nome, paginas.join(''))); d.close();
    await new Promise(function(res){ if(d.readyState==='complete') res(); else fr.onload=res; setTimeout(res,3000) });
    try{ await d.fonts.ready }catch(e){}
    await Promise.all(Array.prototype.map.call(d.images,function(im){ return im.complete? null : new Promise(function(r){ im.onload=im.onerror=r }) }));
    var doc=new window.jspdf.jsPDF({orientation:'p',unit:'mm',format:'a4',compress:true}), els=d.querySelectorAll('.pg');
    for(var k=0;k<els.length;k++){
      var cv=await window.html2canvas(els[k],{scale:2,backgroundColor:'#ffffff',logging:false}), w=186, h=cv.height*w/cv.width;
      if(h>273){ w=w*273/h; h=273 } if(k) doc.addPage(); doc.addImage(cv.toDataURL('image/jpeg',0.92),'JPEG',(210-w)/2,12,w,h);
    }
    var bytes=new Uint8Array(doc.output('arraybuffer')), s='', i; for(i=0;i<bytes.length;i+=0x8000) s+=String.fromCharCode.apply(null, bytes.subarray(i,i+0x8000));
    return {bytes:bytes, b64:btoa(s)};
  } finally { fr.remove() }
};
function descarregar(nome, bytes){ var u=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})), x=document.createElement('a'); x.href=u; x.download=nome; document.body.appendChild(x); x.click(); x.remove(); setTimeout(function(){ URL.revokeObjectURL(u) },30000) }
/* escolher a pasta (e o nome) em cada PDF: Edge e Chrome abrem a janela "Guardar como" */
Seg.guardar=async function(nome, bytes){
  if(!window.showSaveFilePicker){ descarregar(nome, bytes); A.toast('PDF descarregado: '+nome); return }
  try{ var h=await window.showSaveFilePicker({id:'flow-seg', suggestedName:nome, types:[{description:'PDF', accept:{'application/pdf':['.pdf']}}]});
    var w=await h.createWritable(); await w.write(bytes); await w.close(); A.toast('PDF gravado: '+h.name) }
  catch(e){ if(e && e.name==='AbortError') return; descarregar(nome, bytes); A.toast('Não foi possível gravar na pasta: PDF descarregado.') }
};
Seg.nomeFicheiro=function(s){ return String(s||'documento').replace(/[\\/:*?"<>|]/g,'-').slice(0,120)+'.pdf' };

/* ---------- traduzir os textos livres (revistos antes do PDF) ---------- */
Seg.traduzir=async function(textos, lang){
  var ks=Object.keys(textos).filter(function(k){ return textos[k] && String(textos[k]).trim() }), out={};
  if(lang==='pt' || !ks.length) return {tr:null, aviso:''};
  try{ var r=await A.mail.traduzir(ks.map(function(k){ return String(textos[k]) }), lang); ks.forEach(function(k,i){ out[k]=r[i] }); return {tr:out, aviso:''} }
  catch(e){ ks.forEach(function(k){ out[k]=textos[k] }); return {tr:out, aviso:'Tradução automática indisponível ('+(e&&e.message||e)+'). Escreva a tradução nos campos abaixo.'} }
};
/* o.titulo, o.textos (campos livres em PT), o.paginas(lang, tr) → [html], o.nome(lang) → nome do ficheiro, o.depois(pdf, lang) opcional */
Seg.gerar=function(o){
  A.showModal('<h2>PDF · '+esc(o.titulo)+'</h2><p class="muted" style="margin:-6px 0 0">Escolha a língua. Os textos escritos à mão são traduzidos automaticamente e revistos antes do PDF; os títulos já vêm traduzidos.</p>'+
    '<div style="display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(140px,1fr))">'+LANGS.map(function(x){ return '<button class="btn" data-lg="'+x[0]+'"><b>'+x[0].toUpperCase()+'</b> '+esc(x[1])+'</button>' }).join('')+'</div>'+
    '<div class="foot"><button class="btn" id="sgX">Cancelar</button></div>',
    function(){ $('sgX').onclick=A.closeModal; document.querySelectorAll('[data-lg]').forEach(function(b){ b.onclick=function(){ rever(o, b.dataset.lg) } }) });
};
async function rever(o, lang){
  var textos=o.textos||{}, ks=Object.keys(textos).filter(function(k){ return textos[k] && String(textos[k]).trim() });
  var fim=async function(tr){ A.closeModal(); A.toast('A gerar o PDF…');
    try{ var nome=o.nome(lang), p=await Seg.pdf(o.paginas(lang,tr), nome); await Seg.guardar(nome, p.bytes); if(o.depois) o.depois(p, lang) }
    catch(e){ A.toast('Não foi possível gerar o PDF: '+(e&&e.message||e)) } };
  if(lang==='pt' || !ks.length){ fim(null); return }
  A.showModal('<h2>A traduzir…</h2><p class="muted">'+ks.length+' textos para '+lang.toUpperCase()+'.</p>');
  var r=await Seg.traduzir(textos, lang), tr=r.tr;
  A.showModal('<h2>Rever tradução · '+lang.toUpperCase()+'</h2><p class="muted" style="margin:-6px 0 0">Confirme e corrija antes do PDF.</p>'+(r.aviso?'<p class="small" style="color:var(--warn);margin:0">'+esc(r.aviso)+'</p>':'')+
    '<div class="form">'+ks.map(function(k){ return '<label class="fld full">'+esc(o.rotulos&&o.rotulos[k]||k)+'<textarea id="sgt_'+k+'" rows="'+Math.min(8,Math.max(2,Math.ceil(String(tr[k]||'').length/90)))+'">'+esc(tr[k]||'')+'</textarea><small>PT: '+esc(String(textos[k]).slice(0,300))+'</small></label>' }).join('')+'</div>'+
    '<div class="foot"><button class="btn" id="sgX">Cancelar</button><button class="btn primary" id="sgOk">Gerar PDF</button></div>',
    function(){ $('sgX').onclick=A.closeModal; $('sgOk').onclick=function(){ ks.forEach(function(k){ tr[k]=$('sgt_'+k).value }); fim(tr) } });
}

/* ---------- fotografia de um formulário em papel ---------- */
function reduzir(file){ return new Promise(function(res,rej){ var im=new Image(), u=URL.createObjectURL(file);
  im.onload=function(){ var m=1800, k=Math.min(1, m/Math.max(im.width,im.height)), c=document.createElement('canvas'); c.width=Math.round(im.width*k); c.height=Math.round(im.height*k);
    c.getContext('2d').drawImage(im,0,0,c.width,c.height); URL.revokeObjectURL(u); var url=c.toDataURL('image/jpeg',0.85); res({mime:'image/jpeg', b64:url.split(',')[1], url:url}) };
  im.onerror=function(){ URL.revokeObjectURL(u); rej(new Error('imagem inválida')) }; im.src=u }) }
/* campos: [{k, l, opcoes?}] → Promise {img, campos:{k:{valor,duvida}}|null, erro} (null quando o utilizador desiste) */
Seg.foto=function(formulario, campos){
  return new Promise(function(fim){
    var inp=document.createElement('input'); inp.type='file'; inp.accept='image/*'; inp.setAttribute('capture','environment');
    inp.onchange=async function(){ var f=inp.files&&inp.files[0]; if(!f){ fim(null); return }
      var img; try{ img=await reduzir(f) }catch(e){ A.toast('Não foi possível abrir a fotografia.'); fim(null); return }
      A.showModal('<h2>A ler o formulário…</h2><p class="muted" style="margin:-6px 0 0">O Claude está a ler a letra. Demora uns segundos.</p><img src="'+img.url+'" alt="Fotografia do formulário" style="max-width:100%;max-height:50vh;border:1px solid var(--line);border-radius:8px">');
      if(!(A.mail&&A.mail.ok&&A.mail.ok())){ fim({img:img, campos:null, erro:'Apps Script por configurar: preencha à mão a partir da fotografia.'}); return }
      try{ var r=await A.mail.ler(formulario, campos, {mime:img.mime, b64:img.b64}); fim({img:img, campos:r, erro:''}) }
      catch(e){ fim({img:img, campos:null, erro:'Não foi possível ler automaticamente ('+(e&&e.message||e)+'): preencha à mão a partir da fotografia.'}) } };
    inp.click();
  });
};
})();
