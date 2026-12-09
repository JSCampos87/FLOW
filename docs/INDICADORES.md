# Indicadores de produção

Código: `js/kpi-core.js` (cálculo, sem interface; corre no browser e em Node) e `js/modules/kpi.js` (ecrãs e PDF).
Origem das regras: `BD!_2026.xlsx` (folhas "SAP Document Export", "Tab aux", "Pressupostos"), `Explicação Calculo de indicadores.pdf`, `Horas Disponiveis_2026.xlsx` e o PDF semanal `Wss_2026 Indicadores de Produção.pdf` (pasta Produção - PM › 01 - KPI's › 04 - 2026).

## Percurso

1. **Registo de horas** (`#kpi-horas`): o supervisor escolhe a data e o turno e preenche:
   - as horas disponíveis de cada máquina;
   - as horas de cada operador.
2. **Importar SAP** (`#kpi-sap`): carrega-se o Excel "Document Export". O FLOW faz o resto:
   - normaliza as linhas e divide-as por semana;
   - junta-as ao que já existia;
   - mostra o resumo: período, linhas, novos, alterados, iguais, retirados e correções afetadas;
   - grava, recalcula e valida;
   - abre a janela das incongruências.
3. **Corrigir**: em cada ocorrência, o botão "Corrigir" abre a linha com os registos à volta. Fica guardado em `kpi_corr`:
   - o valor original do SAP;
   - o valor corrigido;
   - quem corrigiu e quando.

   A semana é recalculada e validada outra vez.
4. **Painel** (`#kpi`):
   - período (ano, mês ou semana) e filtros combinados;
   - "Ver por": cada clique liga um campo (cliente, cortante, operador, máquina, semana…) e a tabela abre por ele, um nível dentro do outro e com subtotais; outro clique desliga; o cursor por cima de um campo (ou a ▾) abre a lista de valores para filtrar (ex.: só a R908);
   - um clique numa linha filtra por esse valor e desce ao nível seguinte;
   - "Registos" mostra as linhas da tabela-mãe;
   - alterna entre tabela e gráfico.
5. **PDF de produção**: Acumulado do ano, Análise mensal e Análise semanal, como o relatório semanal. Usa as mesmas funções do painel (`KPICore.relatorio`).

O histórico grande (`BD!_2026.xlsx`, ~180 MB) não cabe no browser. Primeiro corre-se `node scripts/kpi_preparar.mjs "<BD!_2026.xlsx>"`, que grava `data/kpi_2026_W01-W08.json.gz`, … (fora do Git). Depois importa-se cada ficheiro no mesmo ecrã.

Futuro (SAP Fiori): a extração deve produzir as mesmas colunas, ou chamar diretamente `KPICore.normalizar(linhas, cabeçalhos)`. O resto do processo é igual: `comparar`, `validar`, `factos` e `relatorio`.

## Colunas do SAP usadas

A tabela-mãe da BD é a folha "SAP Document Export". O FLOW procura as colunas pelo nome do cabeçalho.

| Cabeçalho | Uso |
|---|---|
| Ordem | OF. A chave de cada registo junta a máquina, a data e hora ao segundo, o evento, a OF e o n.º de ordem do repetido. O Document Export não traz o n.º de documento SAP. |
| Centro trabalho | A máquina é o código entre parênteses, por exemplo `(XL105)`. |
| Evento | Código entre parênteses. Só 08 Preparação, 01 Iniciar e 02 Parar contam tempo. |
| Motivo | Código Z. O tipo de paragem vem da tabela "Tab aux". |
| Qtd saída | Tiragem. |
| Data, Hora | Instante do evento. |
| Operador | Nome e n.º entre parênteses. |
| Nome do cliente, Cortante, Tipo de cartolina, Material (OF), Denominação | Dimensões do painel. O **cortante** é a coluna "Cortante" (por exemplo `C_S3231AM01_EcoPack…`). |

## Cálculo (igual às colunas U..AL da BD)

### Tempos e paragens

- **Duração:** cada evento de tempo dura até ao evento de tempo seguinte da mesma máquina.
  - Se o seguinte cai noutro dia, conta-se *hora seguinte + 24 − hora*, mesmo que passem vários dias (regra da BD).
  - Dois eventos de tempo no mesmo segundo recebem ambos a soma do grupo (SUMIFS da BD). A regra "evento-duplicado" avisa o supervisor.
- **Manutenção:** OF de 4000000 a 4999999, ou motivo do tipo 4.
- **Sem tempo:** motivo do tipo 0 (fim de turno, interrupção, projeto). Não conta.
- **Aprovação:** OF de 3000000 a 3999999, ou motivo do tipo 3 (refeição) ou 5 (aprovação/ensaio).
- **Setup:** evento Preparação ou motivo do tipo 2, sem manutenção nem aprovação.
- **Horas trabalhadas** = duração − sem tempo − aprovação − manutenção.
- **Paragem não programada** = avarias (7) + faltas (8) + trocas (6) + problemas (9) + paragens não produtivas (1).
- **Paragem programada** = paragens produtivas (10: fim de OF, manutenção diária) + manutenção.
- **Horas de paragem** = não programada + programada.

### Indicadores

- **Uptime** = tiragem ÷ horas trabalhadas.
- **Velocidade** = tiragem ÷ horas em "Iniciar".
- **TMS (min)** = horas de setup × 60 ÷ n.º de entradas.
- **N.º de entradas** = OF distintas da máquina no período.
- **Lote médio** = tiragem ÷ entradas.
- **Desvio** = uptime ÷ objetivo − 1.

### Totais e agrupamentos

- **TOTAL do setor (3B)** é a tiragem em folhas 3B: as máquinas S6 (R908 e B145, `fator3B:2` em `KPICore.MAQ`) contam a dobrar, porque 1 folha S6 = 2 folhas 3B (confirmado pelo João, dez. 2026). O Uptime do total é a tiragem real ÷ horas trabalhadas; o Lote médio do total é a tiragem 3B ÷ entradas.
- **Objetivo do total:** média dos objetivos das máquinas, pesada pelas horas trabalhadas.
- **Velocidade e TMS:** sem total.
- **Em qualquer agrupamento do painel** aplica-se a mesma regra: os rácios recalculam-se a partir dos totais do numerador e do denominador.

### Semana, mês e turnos

- **Semana e mês:** os do dia de calendário de cada evento, `WEEKNUM(data;2)` como a coluna W.
- **Horas disponíveis:**
  - na semana, o turno da noite de domingo conta na semana seguinte, como em `Horas Disponiveis_2026.xlsx`;
  - no acumulado e no mês, corta-se pela semana do calendário;
  - assim batem com o PDF.
- **Turnos:**
  - manhã 06–14, tarde 14–22, noite 22–06;
  - o turno da noite pertence ao dia em que começa;
  - o que acontece depois das 00:00 conta no dia de calendário seguinte para semana e mês, como na BD.

### Horas: três valores separados

- **Horas disponíveis** (supervisor, por máquina e turno): só no relatório e no painel por máquina, setor ou tempo.
- **Horas dos operadores** (supervisor): análise por operador e registo de horas.
- **Horas trabalhadas** (SAP, calculadas): denominador do Uptime.

## Regras de validação (`KPICore.REGRAS`)

Afinadas em dez. 2026 comparando o Excel do Fiori (ZKPI-opreport, em bruto) com a BD!_2026 já tratada à mão, nas semanas W46 e W47.
Cada ocorrência tem um nível:
- **corrigir:** conta como pendente e deixa os indicadores provisórios;
- **aviso:** só informação; a BD normalmente não mexe.

O botão **"Aplicar todas as sugestões"** faz numa vez o que a BD faz à mão. Cada alteração fica registada como correção e pode ser anulada.

| id | Quando | Nível | Sugestão (como na BD) |
|---|---|---|---|
| `fim-turno` | Evento de tempo com mais de 8 h (`config/kpi.maxSegH`), ou fechado pelo SAP com "Interrupção automática" (Z071). | corrigir | Parar com motivo: o motivo passa a "Fim de turno". Preparação ou Iniciar: "Fim de turno" à hora do próprio registo, que conta 0 h. |
| `fim-turno` | Atravessa o fim do turno, mais de 30 min e menos de 8 h. | aviso | Fim do turno. |
| `sem-operador` | Registos de tempo sem operador. Um bloco por turno. | corrigir | Operador com mais horas nesse turno e máquina. |
| `sem-operador` | Ainda com o operador do turno anterior (sessão aberta), ou eventos sem tempo sem operador. | aviso | Idem. |
| `palete-sem-qtd` | Criar palete com quantidade 0. Uma ocorrência por OF. | corrigir na Pasaban, aviso nas outras | Quantidade da palete vizinha da mesma OF. Sem vizinhas: ler a etiqueta. Mostra a estimativa pelo peso consumido (kg ÷ gramagem × formato). |
| `parar-sem-motivo` | "Parar" sem motivo, durante 15 min ou mais. | corrigir | (escolher o motivo) |
| `sem-horas` | Produção num turno sem horas disponíveis no Registo de horas. | corrigir | (rever o registo de horas) |
| `interrupcao-ordem` | "Interrupção da ordem fabrico" (sem tempo) com a máquina a trabalhar outra vez no mesmo turno. | aviso | "Microparagens". A BD fê-lo na W47 (IOBOX), não na W46. |
| `paragem-longa` | Microparagens com mais de 1 h; Manutenção diária ou Fim de OF com mais de 1,5 h. | aviso | (confirmar: avaria ou setup) |
| `evento-duplicado` | Dois eventos de tempo no mesmo segundo. A BD conta o tempo duas vezes e não corrige. | aviso | Anular o repetido. |
| `refeicao-em-falta` | Turno sem refeição registada. | desligada | A BD não corrige: 0 de 97 casos. Liga-se em `config/kpi.regras`. |
| `corr-orfa` | Correção cujo registo já não vem na nova extração. | corrigir | Anular a correção. |

Tratamento automático, sem ocorrência: o **Estorno (15)**, com quantidade negativa, não conta na tiragem, como na BD.

### Resultado da comparação (aceitar todas as sugestões)

| Semana | Por corrigir | Sem sugestão | Desvio médio do Uptime face à BD: bruto → FLOW |
|---|---|---|---|
| W46 | 26 | 0 | 3,6% → 1,5% |
| W47 | 43 | 10 (paletes da Pasaban sem vizinhas) | 6,8% → 0,9% |
| W48 | 24 | (sem BD tratada para comparar) | – |

O que sobra é decisão humana, que fica nos avisos:
- "Interrupção da ordem" passa a Microparagens só às vezes;
- paragens longas são reclassificadas como avaria ou setup;
- algumas paletes a zero fora da Pasaban.

Para acrescentar um exemplo novo: `KPICore.regra({id, nome, afeta:[indicadores], verificar(ctx) → [{k, campo, valor, motivo, acao, sugestao, sugestaoTxt}]})`.
- `ctx` tem `eventos`, `seg` (segmentos com `dur`, `nx`, `e`), `horas`, `corr` e `maxS`.
- Campos já corrigíveis no ecrã: `fim`, `motivo`, `op` (com `ks`, para um bloco de registos), `qOutOF` (paletes a 0 de uma OF), `anular` e `refeicao`.
- Para outro campo: acrescentar o caso em `aplicarCorrecoes` e em `corrigir()`, em `kpi.js`.
- Uma ocorrência fica resolvida quando existe uma correção ativa com a mesma chave e o mesmo campo, ou quando se confirma que o valor do SAP está certo.

## Dados (Firebase)

**Vivos**, carregados com a app:
- `kpi_horas`: um documento por data e turno.
- `kpi_corr`: correções.
- `kpi_idx`: um documento por semana, com a versão e as ocorrências pendentes.
- `kpi_imp`: registo das importações.

**Pesados**, lidos só quando preciso e guardados no IndexedDB do browser:
- `kpi_sem/<ano>-W<ss>`: eventos em gzip+base64, cerca de 280 KB por semana.
- `kpi_fac/<ano>-W<ss>`: tabela-mãe da semana com as correções, cerca de 50 KB.

Escrita com a permissão **producao** ("Indicadores de produção"), dada pelo master em Utilizadores. Está espelhada em `firestore.rules` (`kpi()`).

## Conferência com o PDF W47_2026

Testes feitos com `BD!_2026.xlsx` e `Horas Disponiveis_2026.xlsx`. Quase todos os valores das 12 máquinas coincidem com o PDF em todas as linhas. As diferenças conhecidas:

1. **TOTAL 3B de tiragem:** a R908 e a B145 contam a dobrar de propósito (formato S6 = 2× 3B). O FLOW faz o mesmo.
2. **Entradas da BMASTER e da BVISION:** no mês e na semana do PDF estão trocadas entre colunas. O Lote médio do PDF usa os valores certos.
3. **Acumulado e mês:** o FLOW usa os dados atuais da BD (até 27/11). O PDF foi feito a 23/11, por isso alguns segmentos abertos nesse dia mudaram (BMASTER em novembro).
4. **B104, semana 47:** 1 h. Uma refeição numa ordem de manutenção (OF 4xxxxxx) conta como manutenção no FLOW; na BD não contou, porque a OF estava como texto.
5. **Lote médio do TOTAL 3B no PDF:** a célula G54 da Tabela Resumo faz uma média dos lotes pesada pela tiragem. A regra confirmada é tiragem ÷ entradas, que é o que o FLOW usa.

Origem dos erros 1 e 2, no separador Tabela Resumo do ResumoKPI:
- `G48 =SUM(D48:F48)+E48` e `M48 =SUM(H48:L48)+H48` contam a R908 e a B145 a dobrar (equivalente 3B, de propósito).
- `N53` e `O53` procuram o nome da outra máquina, por isso as entradas da BMASTER e da BVISION saem trocadas.

## Confirmado (dez. 2026)

- Turnos: 06–14, 14–22 e 22–06, com 20 min de refeição em cada turno.
- Lote médio = tiragem ÷ entradas.
- Barra de cores (PDF, fim da semana) e cor do Uptime no painel: verde se o uptime está no objetivo ou acima; amarelo se está até 10% abaixo; vermelho se está mais de 10% abaixo (`KPICore.semaforo`).

## Export do Fiori (ZKPI-opreport)

A semana vai de segunda a domingo. O FLOW aceita os cabeçalhos do export ("Quantidade de entrada", "UM básica", "Largura", …) e números no formato "2.300,00".
A coluna **Centro trabalho** tem de estar visível na tabela antes de exportar, porque o Fiori só exporta as colunas visíveis. Se faltar, o FLOW diz como a acrescentar.
As credenciais do SAP nunca vão para o código nem para o FLOW, porque o site é público.

## Por confirmar

- Horas disponíveis da máquina com vários operadores: hoje introduz-se à mão (normalmente 8 h por turno), não a soma dos operadores.
- Intervalo entre eventos de mais de um dia: o FLOW faz como a BD (+24 h no máximo). Se o registo atravessa o fim de semana (apanha sábado 22:00) e o supervisor não o corrigiu, conta 0 h automaticamente, como o "Fim de turno" da BD (desde 09/12/2026: antes, nas semanas de histórico, estes registos davam horas a mais, p. ex. +75 h na B104). Depois de mudar regras de cálculo: Importar SAP › Semanas › "Recalcular todas".
- Objetivos por máquina: ficam em `config/kpi.obj[ano]` (Indicadores de produção › Objetivos, só master). Não ficam no código porque o site é público.

## Histórico (semanas antes do FLOW)

- `node scripts/kpi_preparar.mjs "<BD!_2026.xlsx>" 9` grava em `data/` (fora do Git) ficheiros `kpi_2026_Wxx-Wyy.json.gz` com as colunas A–T.
- Importar só as semanas anteriores à primeira importada do Fiori (Importar SAP › Carregar Excel do SAP, por ordem). Nunca importar por cima de semanas com exports Fiori e correções.
- As semanas importadas destes ficheiros ficam marcadas `hist` em `kpi_idx`: as ocorrências não contam como pendentes (a semana já foi fechada no relatório oficial). Não aplicar sugestões nessas semanas: as correções manuais da BD estão noutras colunas e as sugestões do FLOW afastam o resultado do oficial.
- Paragens (critérios e pressupostos; decisão de 2026-12-03, igual ao relatório da W47): Programadas = 'Par Prod' + Manut (fins de OF e manutenções diárias), sem 'Ref/Aprov'; Não produtivas = 'Prob/troc' + 'Par ñprod' + Falta + Avaria. Os relatórios oficiais até à W46 incluíam a 'Ref/Aprov' nas programadas, por isso as paragens dessas semanas no FLOW ficam abaixo dos PDFs antigos. Velocidade = tiragem ÷ horas em "Iniciar" (= horas trabalhadas − setup − paragens).
- Comparação com os PDFs oficiais (W25, W46, W47): horas disponíveis, tiragem, horas trabalhadas, uptime, velocidade e paragens iguais (±1–2%). Erros do lado do Excel oficial: entradas da BMASTER e da BVISION trocadas no mensal e no semanal; velocidade acumulada da BVISION = a da Pasaban (célula errada); o PDF da W47 tirou a 'Ref/Aprov' das paragens programadas (o acumulado desceu face à W46).

## Aprendizagem com os exports crus (KPIs/Crus Sap vs BD!_2026)

Desvio das horas trabalhadas (soma por máquina) contra a BD tratada: SAP cru → FLOW com as sugestões aplicadas.

| Semana | Cru | FLOW |
|---|---|---|
| W05 | 5,8% | 1,3% |
| W10 | 7,9% | 0,6% |
| W15 | 11,1% | 1,3% |
| W20 | 10,6% | 1,3% |
| W25 | 5,1% | 2,1% (B142: a BD manteve uma microparagem de 22 h) |
| W30 | 10,3% | 1,1% |
| W35 | 11,9% | 1,3% |
| W40 | 6,7% | 3,3% (XL105: a BD estendeu uma avaria até sexta 22:00, ver abaixo) |
| W45 | 4,8% | 0,3% |
| W46 | 2,6% | 0,4% |
| W47 | 7,2% | 0,6% |

Regras afinadas (2026-12-03):
- fim-turno, paragem que atravessa o fim de semana (apanha sábado 22:00): "Fim de turno", mesmo que seja avaria.
- fim-turno, avaria longa num dia normal: só aviso (a BD mantém a avaria e só a parte nas trocas de turno).
- fim-turno, microparagem longa: se cobre um turno inteiro → "Fim de turno"; se não → "AVARIA" (o tempo conta).
- fim-turno, Preparação/Iniciar aberto: fecha à hora da última palete/terminar antes do registo seguinte; se não houver, à hora do próprio registo.
- fim-turno e paragem-longa, manutenção diária (Z017) longa (W35–W45): com 4 h ou mais e a passar o fim do turno → "Fim de turno"; com 2 h ou mais dentro do turno → "Manutenção" (Z001). Com 2–3 h no fim da noite a BD deixa ficar (W25 IOBOX).
- fim-turno, avaria longa (critério da produção, 2026-12-03): a avaria só conta enquanto há operadores na máquina. Quando ficam sem gente, fecha-se o turno e esse turno não leva horas disponíveis; se foi manutenção, passa a "Manutenção". Regra: a avaria que entra num turno sem horas disponíveis registadas acaba no início desse turno (por corrigir, campo hora de fim). Sem registo de horas desses dias fica só aviso.
- paragem-longa: microparagem, manutenção diária ou fim de OF com 6 h ou mais até à última meia hora do turno → "Fim de turno". Mais curtas ficam como estão.

- palete-unidades (nova): na B106 (regista sempre em folhas) as paletes com unidade UN foram registadas em unidades → dividir pelo n.º de poses (sugerido pelo consumo da OF, se registado). W05: 7 paletes, ÷4. Sem falsos alarmes nas outras 10 semanas.

Desvio da tiragem (soma por máquina) com as sugestões: 0,1–0,8% por semana (cru: 0,4–4,0%).

Ainda sem regra (a BD corrige à mão):
- Manutenção que a BD passa a AVARIA (Pasaban W30): um só caso, sem padrão.
- Máquina avariada até ao fim da semana (XL105 W40): "Interrupção da ordem fabrico" logo a seguir a uma AVARIA de 7 h passou a AVARIA, a Preparação aberta de uma OF 400xxxx foi apagada e a avaria ficou até sexta 22:00 (+28,6 h). Um só caso.
- Preparação aberta pouco mais de 8 h até ao fim do turno (B104 W35, 8 h 02): a BD manteve-a; o FLOW sugere fechá-la (conta 0 h).
- Ordem das linhas "Remover palete origem" no mesmo segundo e nomes de clientes/cortantes: mudam na BD mas não afetam os indicadores.

## Uptime por operador (`#kpi-op`, `js/modules/kpiop.js`)

Substitui o "Wss_aaaa Indicadores de Operadores.pdf" e o quadro das TVs ("Operadores em destaque" / "Top operadores").
- Usa os factos do painel (`window.KPI.carregarAno`, com as correções). UpT = tiragem ÷ horas trabalhadas; V = tiragem ÷ horas em "Iniciar". Conferido com o PDF oficial da W45 (BVISION, B104, XL105, B145: valores iguais).
- Tabela por máquina: as últimas N semanas (por defeito 3) e o acumulado do ano até à semana escolhida. Verde no objetivo ou acima, vermelho abaixo. Só aparecem operadores com pelo menos "Horas mín. na tabela" no ano (por defeito 8 h).
- Pódio: rácio uptime ÷ objetivo da máquina, na semana, no mês (o da última data da semana) e no ano; um lugar por operador; horas mínimas 4 / 16 / 40 h. Destaque: acumulado acima do objetivo com pelo menos as horas do ano.
- PDF (A4 horizontal): uma página por máquina e, no fim, "Top operadores" e "Operadores em destaque". Nome: `Wss_aaaa Indicadores de Operadores.pdf`.
- PDF: em cada máquina só entra quem teve uptime numa das últimas 5 semanas até à semana escolhida (decisão do João, 09/12/2026); máquina sem ninguém não sai. No ecrã essas pessoas aparecem a cinzento.
- Fotografias: coleção `op_fotos` (id = nome normalizado, `{nome, curto, foto}`), lida só neste ecrã. "Fotografias da pasta" lê os ficheiros de Produção - PM › 01 - KPI's › 04 - 2026 › Fotos Operadores: o nome do ficheiro liga-se ao nome do SAP (palavras pela ordem, a primeira igual, iniciais aceites) e fica como nome curto (`curto`) no ecrã e no PDF. Responsáveis no rodapé: `config/kpiop` (`respDef`, `resp[maq]`), editável pela Produção e supervisores.
