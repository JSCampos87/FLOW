# Arquitetura do FLOW

## Princípios

1. **Uma app, vários setores.** O cabeçalho mostra só setores; cada setor mostra só as suas ferramentas
   (internas, e externas marcadas com ↗). Nada de ferramentas misturadas.
2. **Dados mestre partilhados.** Máquinas, operadores, setores e perfis existem uma vez e servem todos os módulos.
3. **Armazenamento trocável.** Os módulos nunca falam diretamente com um servidor: usam a interface de `js/store.js`.
4. **Sem build.** HTML/CSS/JS simples; qualquer pessoa da equipa consegue abrir, ler e alterar.

## Camadas

```
index.html ─ css/flow.css
   │
js/core.js        estado (App.S), setores (SECTORS), rotas (#setor / #ferramenta), formulários, tabelas, perfis, importador
js/charts.js      gráficos
js/modules/*.js   ferramentas — cada uma regista uma vista: App.register('id', {html(), bind(root)})
   │
js/store.js       FlowStore.connect() → {mode, db, user}
   ├─ claude      artifact claude.ai (window.claude.use('db'|'user'))
   ├─ local       localStorage (GitHub Pages / desenvolvimento)
   └─ (futuro)    servidor próprio
data/*.json       histórico importado dos Excel (só leitura)
```

## Rotas

A navegação usa apenas `#nome` (sem barras), por compatibilidade com o claude.ai:

- `#inicio` — página inicial com todos os setores
- `#<setor>` — visão geral do setor (ex.: `#qualidade`)
- `#<ferramenta>` — ferramenta (ex.: `#cauchos`, `#incidencias`); o setor ativo é deduzido de `SECTORS`
- `#dados`, `#perfis`, `#ferramentas` — configuração (ícone ⚙)

## Setores e ferramentas

| Setor (`id`) | Ferramentas internas | Externas (registo `ferramentas`) |
|---|---|---|
| Impressão (`impressao`) | `verniz`, `cauchos`, `intervencoes`, `aguas` | — |
| Corte e Vinco (`corte-vinco`) | `intervencoes-cv` | PCV Ferramentas |
| Colagem (`colagem`) | — | — |
| Embalamento (`embalamento`) | `cargas`, `specs` | — |
| Logística (`logistica`) | `entregas` | Contador de Folhas · Matérias-primas · Agendamento de cargas |
| Qualidade (`qualidade`) | `incidencias`, `fornecedores`, `cartolina` | Auditorias PCM |
| Manutenção (`manutencao`) | — | — |
| Oficina Técnica (`oficina`) | — | 2 por ligar |
| Segurança (`seguranca`) | `riscos`, `acidentes`, `pdca`, `seg-externos`, `seg-aut` (+ `#risco-<id>`, `#acidente-<id>`, `#segforn-<id>`, `#segaut-<id|nova>`) | `seg_riscos`, `seg_acoes`, `seg_acidentes`, `seg_fdoc`, `seg_fpdf`, `seg_alert` (só supervisores+ e permissão `seguranca`), `seg_forn`, `seg_aut` |
| Gestão de produção (`gestao`, aberto a todos) | `escala`, `horas-extra`, `kpi-horas` (a seguir: férias, horários das máquinas) | `escala`, `hext`, `kpi_horas` |
| Indicadores (`indicadores`) | `kpi`, `kpi-sap`, `painel`, `ind-qualidade` | `kpi_horas`, `kpi_corr`, `kpi_idx`, `kpi_imp` (+ `kpi_sem`, `kpi_fac` lidos a pedido) |

## Coleções de dados

| Coleção | Usada por | Notas |
|---|---|---|
| `maquinas` | todos | `{nome, setor, corpos, verniz, ativo}` — só editores |
| `operadores` | todos | `{nome (abreviado), numero (= n.º do SAP), nomeCompleto, aliases, setor, funcao, ativo}` — só editores. Ficha única da pessoa (base para um futuro módulo de RH). Fotografia em `op_fotos/o-<id>` (lida a pedido). |
| `config` | vários | `perfis` (papéis por utilizador), `limites` (águas), `tiposInt` (tipos de intervenção por setor), `embalamento` |
| `ferramentas` | navegação | ferramentas externas por setor |
| `verniz` | Reservas de verniz | movimentos dentro do documento (`movs`) |
| `cauchos` | Cauchos | uma unidade por documento; `estado: stock | montado | retirado` |
| `intervencoes` | Intervenções | campo `setor` separa Impressão e Corte e Vinco |
| `aguas` | Controlo de águas | uma folha de medição por documento (`leituras` por ponto) |
| `incidencias` | FII / FIQ | registos novos + alterações ao histórico (`id` igual ao do histórico) |
| `recfor` | Reclamações a fornecedores | idem |
| `cartolinas`, `cartolinactrl` | Controlo de cartolina | biblioteca em blocos (`p0…pn`) + controlos |
| `ensaios` | Ensaios de laboratório | deslizamento de verniz / cartolina, características de cartolina, rebentamento |
| `log_planos` | Mapa de entregas | um documento por dia (id `AAAA-MM-DD`): `camioes:[{id, nome, estado, local, km, min, entregas:[{id, cod, nome, morada, cp, cidade, pais, code15, hora, notas, lat, lon, aprox, km}]}]` |
| `log_rec`, `log_recx` | Mapa de entregas | recebedores SAP em blocos + alterações por recebedor (código 15*, morada, localização guardada/corrigida) |
| `log_mat` | Mapa de entregas | códigos de transporte (Material + Texto breve), em blocos. `config/logC15` = recebedor → código 15* vindo da app antiga |
| `emb_mapas` | Plano de cargas | mapas importados (em blocos de 500 linhas) |
| `emb_planos` | Plano de cargas | um plano por mapa+data: pessoas, capacidade, atribuições |
| `emb_mm`, `emb_mmx`, `emb_cort`, `emb_cortx` | Specs / velocidades | importações em bloco + alterações individuais (sobrepõem-se a `data/mm.json` e `data/cort.json`) |

## Perfis

Papéis em `config/perfis`: `stock` (Marcelo / Inkmaker), `tecnico` (supervisor técnico), `qualidade`.
Os editores da app podem tudo. Um papel sem pessoas atribuídas fica aberto a todos.
**Hoje a verificação é feita na interface** — com um servidor próprio deve passar para regras no servidor.

**Apps embutidas — nível herdado do FLOW (11/12/2026):** a PCV Ferramentas tem níveis próprios por password (OP / PCV / SUPV). Aberta dentro do FLOW (mesmo site), lê `parent.App.S.nivel`: master, gestor e supervisor → SUPV · diretor → PCV · operador e posto → OP, sem password (`flowRole()` em `js/defs.js` do repositório PCV). Se o browser já tinha entrado num nível mais alto, fica o mais alto. Fora do FLOW continua por password.

## Acrescentar uma ferramenta

1. Criar a vista num ficheiro de `js/modules/` (ou num novo, incluído no `index.html`):
   ```js
   App.register('minha-ferramenta', {
     html: function(){ return App.head({c:'var(--c-col)', mod:'Colagem', title:'…', p:'…'}) + '…' },
     bind: function(root){ /* eventos */ }
   });
   ```
2. Em `js/core.js`: acrescentar o `id` à lista `tools` do setor em `SECTORS` e o nome em `TOOLS`.
3. Se guarda dados, acrescentar a coleção a `COLS` (em `core.js`).
4. Na página inicial (`config.js`), opcionalmente uma descrição em `TDESC`.

## Ligar um servidor próprio (quando chegar a autenticação)

Escrever um adaptador em `js/store.js` com a mesma interface e escolhê-lo em `FlowStore.connect()`:

```js
db.collection(nome).onSnapshot(fn, erro)  // fn({docs:[{id, data()}]}) — chamado no início e a cada alteração
db.collection(nome).add(obj)              // → Promise<{id}>
db.doc('colecao/id').set(obj) / .update(campos) / .delete()
user.id() / user.canEdit() / user.me() / user.profiles(ids) / user.search(texto)
```

Opções naturais: **Supabase** ou **Firebase** (tempo real nativo, autenticação por e-mail/Microsoft),
ou uma **API interna** sobre a infraestrutura Microsoft 365 / SharePoint do grupo (login com a conta Hinojosa).
A migração dos dados atuais faz-se exportando cada coleção (no claude.ai ou com "Exportar cópia" em modo local).

## Pendentes conhecidos

- Specs de MM sem cantoneiras / tampo de madeira / altura da palete (campos editáveis, falta fonte de dados).
- Só 14 dos 49 MM do mapa de entregas de exemplo têm specs; os restantes usam velocidade média (assinalado).
- FII históricas sem estado; reclamações a fornecedores com a coluna "Fechada" incompleta.
- Ferramentas externas de Logística e Oficina por ligar.
- Perfis verificados só na interface.

## MES — peças transversais (nov. 2026)

| Peça | Ficheiro | Rota | Notas |
|---|---|---|---|
| Página da OF | `js/modules/of.js` | `#of-<OF>`, `#mm-<MM>` | Linha do tempo com produção, paragens, cauchos, águas do dia, verniz, intervenções, FII/FIQ, entregas e specs. Botão 🔍 no cabeçalho ou `Ctrl+K`. |
| Produção e OEE | `js/modules/producao.js` | `#producao-imp`, `#producao-cv`, `#producao-col` | Coleção `producao`: `{setor, maquina, of, mm, operador, turno, inicio, fim, qtdBoa, qtdDesperdicio, velNominal, paragens:[{motivo, ini, fim, min}], estado:'aberta'|'fechada'}`. Motivos de paragem por setor em `config/motivosParagem`. |
| Modo posto | `js/modules/posto.js` | `#posto`, `#posto-<id máquina>` | Ecrã de tablet junto à máquina; operador entra com o n.º de colaborador (válido 12 h no dispositivo). Esconde a navegação (`body.kiosk`). |
| Dados mestre únicos | `js/modules/mestre.js` | `#qualidade-dados` | `A.canon(tipo, valor)` devolve o nome oficial (máquinas e operadores dos dados mestre, aliases em `aliases`, e `maquinas.aliases`). Operadores: `"Nome (00000673)"` do SAP resolve pelo n.º; `A.opNome(nome, n.º)`, `A.opRec`, `A.opPorNum`; fotografias `A.fotoOp`, `A.lerFotosOp`, `A.gravarFotoOp`. "Ligar ao SAP" (Dados mestre › Operadores) cria/acerta as fichas. As incidências passam por `A.canonInc`. |
| Etiquetas QR | `js/modules/mestre.js` | `#etiquetas` | QR das máquinas (abre o modo posto), cauchos (`#caucho-<código>`) e OF. Biblioteca `js/vendor/qrcode.js` (MIT). |
| Registo de alterações | `js/core.js` (`audit`) + `mestre.js` | `#auditoria` | `add/put/del` escrevem em `auditoria` quem/quando/o quê. Nas regras do Firestore é só de acrescentar. |
| Alertas | `js/modules/alertas.js` | `#alertas` + sino | Limites em `config/alertas`. Envio para Teams: `docs/ALERTAS.md`. |
| Login Microsoft + offline | `js/store.js`, `firestore.rules`, `sw.js` | — | Ver `docs/SEGURANCA.md`. |

Rotas com parâmetro: `App.registerPrefix('of-', vista)` e `App.routeArg()` dentro da vista.
Indicadores (gráficos de tendência, OEE por período, etc.) ficam a cargo do módulo de Indicadores. Indicadores de produção a partir do SAP (registo de horas, importação, correções, painel e PDF): ver `docs/INDICADORES.md`.

## Impressão — apps do supervisor integradas (nov. 2026)

As apps que o supervisor de impressão fez à parte passaram para dentro do FLOW, com os dados na base partilhada (deixam de ficar presos a um browser com PIN):

| App do supervisor | No FLOW | Coleções |
|---|---|---|
| Gestão de Cauchus Roland 908 E / XL 105, folha CD2 do Excel de consulta | Impressão › **Reservas de verniz** (procura por cortante ou SAP, posição/cor, por posição) | `rv_lib` (blocos) + `rv_libx` (alterações) |
| Offset Print — avarias e alterações, MT garras/rolamentos, registo de troca de rolos, densidades | Impressão › **Intervenções técnicas** (separadores Por corpo, Avarias, Densidades) | `intervencoes`, `densidades` |
| Offset Print — películas, anilox, alceamento, rolagem com esquema, consumíveis, observações | Impressão › **Ficha técnica das máquinas** | `imp_tec` (campo `tipo`) |

- Importação: botão **Importar** (Reservas) / **Importar do supervisor** (Ficha técnica). Aceita os .html das apps, as cópias .json ("Exportar cópia") e os dois Excel. Os ids são determinísticos: voltar a importar não duplica intervenções; a biblioteca de uma máquina é substituída.
- Os nomes de máquina do supervisor (R908 E, XL 105, CD2/CD102) são ligados às máquinas dos Dados mestre (`Reservas.maqDe`).
- As sobras de verniz em kg (versão anterior de "Reservas de verniz") continuam no separador **Sobras de verniz (kg)**.
- Ligações: página do MM mostra as reservas do cortante; modo posto tem "Reserva de verniz" e "Avaria"; alertas para avarias em aberto e rolos sem stock.
- Esquemas dos rolos em `img/rolos/` (r908, xl105, cd102).

### Revisão (24 nov. 2026): apps do supervisor espelhadas
- **Gestão de Cauchus** (rota `verniz`): um separador por máquina, com o mesmo ecrã das apps Roland 908 E / XL 105: 3 contadores, pesquisa por cortante ou SAP, filtro por posição (908 E, CD2) ou por cor (XL 105), ordenação SAP e as mesmas colunas. Os dados continuam em `rv_lib` + `rv_libx`.
- **Offset Print** (rota `offset-print`, `js/modules/offset.js`): espelho da app, com os mesmos separadores, colunas, pesquisa, adicionar/editar/eliminar e o painel de cartões. A Rolagem tem esquema + "Registo de substituição / alteração de rolos". Coleções `op_folhas`, `op_linhas`, `op_rolos`; importa o .html, a cópia .json ou o Excel.
- A **Ficha técnica** (`ficha-imp`) saiu do menu (a rota continua a funcionar). Os rolos do registo de intervenções e o alerta "rolo sem stock" passam a vir das folhas Rolagem do Offset Print (`Offset.rolos`), com recurso a `imp_tec` se ainda não houver importação.
- Sem PIN de edição: no FLOW quem edita é o perfil técnico de impressão / stock / editor.

### Impressão reorganizada (24 nov. 2026)
Menu da Impressão, por esta ordem: **Cauchos** · **Reservas de verniz** · **Controlo de águas** · **Intervenções técnicas**.
- **Cauchos** (`js/modules/cauchos.js`, coleção `cauchos_req`): o operador requisita o caucho (máquina, corpo, MM, motivo, contador); a tiragem do caucho que sai = contador agora − contador da troca anterior no mesmo corpo (editável). O stock marca entregue/cancelada. Separadores: Requisições, Por máquina, Tiragem (médias por máquina/corpo, pedidos por mês) e Registo anterior (coleção `cauchos`, só leitura).
- **Reservas de verniz** (rota `verniz`): as posições das reservas da XL 105 e da Roland 908 E (apps do supervisor), um separador por máquina.
- Produção/OEE (`producao-imp`), Offset Print (`offset-print`) e Ficha técnica (`ficha-imp`) saíram do menu; as rotas e os dados continuam.

## Qualidade — preenchimento automático, relatório PDF e exportação (25 nov. 2026)

- **FII / FIQ, preenchimento automático** (`js/modules/qualidade.js`, `ofInfo`): ao escrever a OF ou o MM, o formulário preenche MM, cliente, artigo e cortante (como o PROCV do Excel das reclamações). OF → MM pelas incidências anteriores, produção e mapa de entregas; MM → artigo e cortante pelas specs (`Embalamento.specs()`: SAP + Dados + alterações), cliente pelas incidências anteriores e specs. Só escreve em campos vazios ou já preenchidos automaticamente. Na FIQ a secção "Onde foi detetado" não aparece (`setorDetetado='Cliente'`).
- **Relatório PDF** (`js/modules/relqualidade.js`): botão "Gerar PDF" em Incidências FII/FIQ e em Indicadores de qualidade. Período livre, comparação com o período homólogo, montado no browser (html2canvas + jsPDF do cdnjs). Mailing list e envio automático em `config/relqualidade` (`lista`, `cc`, `assunto`, `auto`, `ultimoEnvio`). Envio por `A.mail.send` (Configuração › Email, `config/email`) com o PDF em anexo — exige a versão de `scripts/email-apps-script.gs` com `attachments` (nova implementação no Apps Script).
- **Exportar Excel** (cópia de segurança semanal): FII e FIQ (folha `BD`) e fornecedores (folha `Seixezelo`), cada valor na mesma coluna que a importação lê, por isso o ficheiro volta a ser importável. Títulos das colunas: os do último Excel importado (`config/qualidadeCab`, gravado em cada importação). Campos só do FLOW em colunas "FLOW · …" no fim. Última exportação em `config/qualidadeExport`; aviso na página quando passa de 7 dias. `incList`/`rfList` deduplicam por n.º (o registo do FLOW prevalece) para a reimportação não criar duplicados.
- **Folhas de rosto** (`js/modules/rosto.js`, `Q2.rosto(tipo, registo)`): botão "Imprimir folha de rosto" no detalhe da FII, da FIQ e da reclamação a fornecedor, e "Imprimir relatório de ensaio" no controlo de cartolina. A FIQ segue as folhas "Folha Rosto_PT / _cliente / _EN" do Excel das reclamações de clientes (escolhe-se a versão). Imprime por um iframe com estilos próprios (A4).
- **Email transversal** (`#email`, em Configuração; código em `js/modules/config.js`): uma só ligação ao Google Apps Script do FLOW (`scripts/email-apps-script.gs`, projeto próprio "FLOW Email", não o do PCV) para todos os serviços. `config/email` guarda `scriptUrl`, `token`, `requisicoes` (destinatário) e `ultimoTeste`. `A.mail.send(to, cc, assunto, texto, anexos)` envia; a página tem verificação da ligação, email de teste com anexo e os destinatários de cada serviço. **Assinatura (14/12/2026):** `A.mail.send` junta a todos os emails o banner `assets/assinatura-email.png` (FLOW · Graphicsleader) no fim do corpo HTML (`cid:flowsig`); os emails só em texto passam a HTML com o mesmo texto (sem o rodapé `--`). `extra.semAssinatura` desliga-a. O aviso de utilizador novo ao master (`store.js`) fica em texto simples.
- **Folha de rosto da reclamação a fornecedor em PT / ES / EN / FR** (`rosto.js`, `rfLingua` → `rfRever`): títulos traduzidos à mão (`LRF`), valores de lista por dicionário (`VAL`, não conformidades compostas por partes), texto livre (descrição, e valores fora do dicionário) pelo Google Tradutor via `A.mail.traduzir` (ação `traduzir` do Apps Script, versão 2). A tradução é revista num formulário antes de imprimir e não é gravada.
- **Edição até ao fecho** (`qualidade.js`: `fechada`, `edBotoes`, `edBind`; usados também em `fornecedores.js`): FII, FIQ e reclamações a fornecedores editam-se enquanto não estão "Fechada". Fechadas ficam só de leitura; o perfil Qualidade (ou editor) pode "Reabrir" (FII/FIQ → "Em análise" sem data de fecho; fornecedores → "Aberta"), com `reabertaEm`. **Importar Excel** está aberto a editores e ao perfil Qualidade (opção temporária, a retirar quando os Excel deixarem de ser usados). **Exportar Excel** (cópia semanal) em Incidências e em Fornecedores.
- **Controlo de cartolina — relatório de medição** (`rosto.js`, `ensaio`): segue a folha "Relatório" do Excel *Controlo de matéria-prima (cartolina)* (QM › Controlo de Materiais) — cabeçalho, fornecedor / MM / lote / descrição / data / autor / validação OK-NOK, análise da gramagem e da espessura (nominal, tolerância, média, diferença, leituras) com gráfico de linha (`Q2.medChart`), observações e assinaturas — com o logótipo e as cores do FLOW. Até 20 leituras (mínimo 10), campo `mm` e número `CT-AAAA-NNN`.
- **Ensaios de laboratório** (`js/modules/ensaios.js`, rota `#ensaios`, coleção `ensaios`): tipos `verniz`, `cartolina`, `caract`, `rebent`. Campos: OF / MM (preenchem cliente e artigo por `Q2.ofInfo`), cliente, cartolina, verniz, grandeza + unidade, condições, critério (`min` / `max` / `ref`), objetivo, operador, `medicoes` (5 por omissão, até 20), média / desvio / resultado calculados. Número `ENS-AAAA-NNN`. Gráfico das medições com a linha do objetivo e comparação com ensaios anteriores do mesmo MM. Folha de rosto `Q2.rosto('ENS', e)` em PT / ES / EN / FR (títulos em `LENS`, grandezas em `GR`, observações pelo Google Tradutor com revisão). O separador Histórico junta ensaios e controlos de cartolina. Exportar Excel (uma folha por tipo).
- **Pasta da reclamação a fornecedor no SharePoint** (`fornecedores.js`, `rfPasta` / `pastaForm`): fotografias e emails ficam no SharePoint (QM › Reclamações a Fornecedores › AAAA › RecN_AAAA); o FLOW guarda só o endereço base em `config/rfPasta` {base, modelo:'{ano}/Rec{n}_{ano}'} e mostra o botão "Fotos e emails" (lista e detalhe) que abre a pasta noutro separador. Nada é descarregado nem guardado no Firebase. O endereço não vai para o código (site público).
- **Documentos da reclamação ao passar o rato** (`fornecedores.js`, `popAbre` / `pastaBind`; `scripts/indice_rf.ps1`, só PowerShell): o script lê só nomes / tamanhos / datas na pasta sincronizada (não descarrega ficheiros) e grava `flow_rf_docs/<ano>` {v, h, f:{<n>:[{n,s,t}]}} só quando muda. O FLOW lê um documento por ano ao passar o rato (cache 2 min) e mostra a lista; cada ficheiro abre no SharePoint (caminho direto; PDF / Office com `?web=1`). Agendar com `scripts/agendar_indice_rf.ps1` (15 em 15 min) num PC com a pasta sincronizada.
- **Laboratório** (`js/modules/ensaios.js`, rota `#laboratorio`; `#ensaios` e `#cartolina` redirecionam): junta o controlo de cartolina e os ensaios. Tabela master (ensaios + `cartolinactrl` como tipo `ctrl` "Características de cartolina"), botões rápidos por tipo com ícone SVG (`ICO`) e cor (clique filtra; "+" cria), separadores Comparação, Cartolina · evolução / fornecedores e Biblioteca (`Q2.cartCorpo(t)` em qualidade.js). Tipos em `TIPOS`: `verniz`, `cartolina`, `rebent` (lado), `forca` (sentido, cortante), `cobb` (face, tempo → Cobb 60/1800), `caract`; campos próprios em `EXTRA`.

## Logística — Mapa de entregas (25 nov. 2026)

Adaptação da app "Mapa de Entregas" (HTML isolado, dados no localStorage de um só browser) para `js/modules/entregas.js`, rota `#entregas`.
- **Plano do dia** partilhado (`log_planos`): tabela Transporte / Entrega / Cliente / Hora / Estado da carga, subir/descer, hora editável na linha, editar entrega (com lista de recebedores) e camião, mover entrega entre camiões. Escritas sempre sobre a versão mais recente do dia (`mudar`).
- **Colar plano SAP** (`lerSap`): mesma leitura da app original (cabeçalho opcional, código do recebedor, camião C01/C1/01/1, linhas repetidas ignoradas). Recebedor desconhecido já não bloqueia a importação: a entrega fica a vermelho para corrigir.
- **Localização**: Nominatim (1 pedido/s) com recurso ao Photon; guardada no recebedor (`log_recx`) e reaproveitada. Ponto errado → arrastar no mapa (fica "corrigida"). Substitui o caso especial da Carité que estava no código.
- **Ordenar por distância**: igual à app (parte da fábrica, escolhe sempre a mais próxima), mas com uma só consulta OSRM `table` em vez de N² pedidos. Partida em `config/logEntregas.partida` (por omissão Pedroso).
- **Mapa** (Leaflet do cdnjs, só carregado quando se abre): rota por estrada, km e tempo, "Abrir no Google Maps" com as paragens.
- **Pedido SAP**: intermédias 150000221–224 (PT) / 226–229 (ES) pela posição; última/única = código 15* do recebedor (`log_recx` › `config/logC15`). Texto breve cortado a 40 caracteres. Não copia linhas sem material; o código escrito à mão fica guardado no recebedor. Formato de colagem igual ao original.
- **Copiar para email** (tabela HTML editável, não imagem), **Imprimir** (A4 horizontal), **Exportar Excel**.
- Importações: recebedores (Excel/CSV do SAP), códigos de transporte (Excel) e "Importar da app antiga" (o .html traz os códigos e o mapa 15*; a cópia .json traz recebedores e camiões). Nada disto vai para o Git.
- Perfil `logistica` (Configuração › Perfis) para quem edita; sem pessoas atribuídas fica aberto a todos.

## Segurança (`js/modules/segdocs.js` + `js/modules/seguranca.js`)

- **Comunicados de risco** (`seg_riscos`, n.º `CR-AAAA-NNN`): Por validar → Atribuído (o supervisor valida e escolhe o responsável; email com PDF e cc de `config/seguranca.cc`) → Aceite (o responsável propõe a ação, que entra em `seg_acoes`) → Em curso / Fechado (calculado pelas ações). O responsável pode contestar e passar a outra pessoa (fica em `hist`). Leitura do papel por fotografia: `A.mail.ler` (Apps Script v5, Claude) devolve `{valor, duvida}` por campo.
- **Acidentes** (`seg_acidentes`, n.º `AT-AAAA-NNN`): notificação no modelo do grupo (anexo 1, enviada à lista `config/seguranca.enviarA`), investigação em 5 dias (`inv`), medidas sugeridas por `A.mail.acoes` (sem nomes) ou por regras locais. Cada medida vira uma ação `seg_acoes` com id fixo `at_<acidente>_<n>`. Na investigação há a análise de causas em espinha de peixe (6M, `inv.espinha={efeito, raiz:'<cat>_<i>', c:{maoobra,metodo,maquina,material,ambiente,medicao:[…]}}`): diagrama SVG em `Seg.espinha` (segdocs.js), mostrado no detalhe e numa página própria do PDF da investigação.
- **PDCA** (`seg_acoes`): todas as origens (comunicado de risco, acidentes, EPH, comité, plano de prevenção). Importa a folha "PDA <ano>" do Excel do grupo (ids `pda_<folha>_<linha>`; as ações alteradas no FLOW têm `editado:true` e não são substituídas). Prazo = sexta-feira da semana de fim; as mudanças de prazo ficam em `datas[]` com o motivo. Uma ação é "minha" por `respUids` ou pelo nome no texto do responsável.
- **PDF** em PT/ES/EN/FR (`Seg.gerar`: escolher a língua → rever a tradução → guardar com escolha de pasta).
- **Sino**: ações atrasadas ou em curso de cada pessoa, comunicados atribuídos e por validar, notificações e investigações em falta.
- **Documentação externa** (`js/modules/segext.js`): fornecedores `seg_forn`; um documento por PDF em `seg_fdoc` (estado `revisao` → `validado` → `substituido`; `rejeitado`), PDF em base64 em partes em `seg_fpdf` (lido só ao abrir). Tipos e regras em `config/segext.tipos` (`ob`: sim/nao/aplicavel/altura; `modo`: data/meses/sem; `meses`; `kw`). Leitura: texto pelo pdf.js e regras locais (rótulo mais perto da data, «válida por N meses», período «de X a Y», bom senso da duração); digitalizações e casos duvidosos pelo Claude (`A.mail.pedir({acao:'docext'})`, Apps Script v6). Validação automática só sem motivos de dúvida; a revisão grava `revisto{porNome, em, antes}`. Alertas: `pendentesAlerta` + `seg_alert/<doc>_<validade>_<dias>` (sem duplicados), no browser de quem tem a permissão e na tarefa `scripts/seg_alertas.ps1` (todos os dias às 09:45). Importação da pasta do SharePoint no browser (`webkitdirectory`): pré-visualização, fornecedor pela pasta, tipo pelo nome, deduplicação por hash.
- **Autorizações especiais de trabalho** (`seg_aut`, n.º `AET-AAAA-NNN`): modelo Mod. Impresso revisão 1 (secções e medidas em `SEC`, R/C/F por medida em `med`), assinaturas desenhadas no ecrã (`sig.aut/exe/fin`, PNG), estado `autorizada` → `finalizada`. O PDF gera-se a pedido (`Seg.pdf`) a partir dos dados.
- Os formulários e o Excel originais ficam na pasta `Segurança/` (no `.gitignore`: têm dados pessoais e de saúde).

## Portal do operador e performance (`js/modules/operador.js`, dez. 2026)

Base para o futuro portal do operador (contratos, férias, faltas, pontualidade — hoje noutro sistema). Para já: a **performance**, que junta produção e qualidade.

- **Rotas:** `#kpi-perf` (Indicadores › Performance dos operadores: todos, ordenados) e `#operador-<nome>` (portal de um operador; nome canónico, `A.opNome`).
- **Fórmula:** `pontos = 100 × uptime vs objetivo × volume de trabalho × fator de qualidade [× fatores futuros]`.
  - Volume de trabalho (João, 10/12/2026: quem trabalha mais e tira mais vale mais; poucas horas não chegam ao topo): `V = 1 + volBonus × log2(exposição)`, entre `volMin` e `volMax` (por omissão 25%, 50%–125%). A exposição (sem limites) é a mesma da qualidade: horas em tiragem e folhas face à mediana do período.
  - Uptime vs objetivo = Σ(tiragem ÷ objetivo da máquina) ÷ Σ horas trabalhadas (os factos do painel de produção, `window.KPI.carregarAno`, com as correções). Só máquinas com objetivo.
  - Fator de qualidade = 1 − Σ penalizações (mín. 0), pelas FII/FIQ em que o operador está em `opOrigem` ("Onde foi cometido o erro"):
    Nome do operador na FII/FIQ (nome curto, ex. "Gisela Oliveira") ≠ nome na produção (nome completo do SAP com n.º): se o nome dos dados mestre não bater com ninguém com horas, `resolver()` procura o operador cujo nome completo tem o mesmo primeiro nome e todos os outros (só se houver um). "Não aplicável" é ignorado. Os que não batem aparecem em "com incidências mas sem horas" — corrigir com um alias em Dados mestre (11/12/2026).
    FIQ −`penFIQ`%; FII com rejeição (`qtdRejeitada ÷ qtdPedido`) até `tolFII`% → 0, acima −`penFIIpp`% por ponto percentual (máx. `penFIImax`%); FII sem quantidades −`penFIIsem`%. FII com "Conta para indicadores: Não" fica de fora.
  - **Exposição** (João, 10/12/2026): quem trabalha mais tem mais ocasiões de errar, por isso as penalizações dividem-se por `E = pesoHoras × (horas em tiragem ÷ mediana) + (1 − pesoHoras) × (folhas ÷ mediana)`, entre 1 e `maxExp`. Horas em tiragem = `f.iniciar` (estado "Iniciar" do SAP). Medianas dos operadores avaliados no mesmo período. Por omissão 50% / 50%, máx. ×5; desliga-se em Critérios (`exposicao`). Abaixo da mediana não agrava (E mín. 1).
  - Período: ano (acumulado), mês ou semana ISO; mínimo `horasMin` horas.
- **Níveis (jogo):** `niveis:[{nome, min}]`, por omissão Raro 0 · Super-raro 80 · Épico 95 · Mítico 105 · Lendário 115 (100 = no objetivo sem penalizações; até 5 níveis). Cores `.lvl-0…4` em `flow.css` (--s3, --s1, --s7, --s8, --s4). Cada nível tem um boneco próprio em SVG (`boneco(i, px)`), desenhado no FLOW: uma criatura-caixa de cartão com fita-cola e o escudo "H" da Hinojosa no peito; evolui com rebento, óculos de proteção e antena, chifres e dentes, crista de fogo e asas, coroa e capa (inspiração nas raridades dos jogos, sem arte de terceiros). Top 5 do período no topo de `#kpi-perf`: fotografia da ficha do operador (ou iniciais) e o boneco do nível no canto superior direito; escada dos níveis no painel da fórmula.
- **Critérios:** `config/perfOp` {horasMin, tolFII, penFIIpp, penFIImax, penFIIsem, penFIQ, exposicao, pesoHoras, maxExp, volBonus, volMin, volMax, excluir, niveis}, editáveis por editores ("Critérios"). Por omissão: 16 h, 0,5%, 5, 30, 5, 30.
- **Extensão:** `Operador.fator({id, nome, calc(ctx) → {<operador>:{v, …}}, vazio(c)})` acrescenta um fator multiplicativo (ex.: pontualidade, assiduidade), que passa a entrar nos pontos, na tabela e no portal. `ctx = {p, c, F (factos do período), inc (incidências do período)}`. `Operador.secao({id, titulo, html(op, R), bind})` acrescenta uma secção ao portal (férias, faltas, contratos).
- **Acesso:** só supervisor ou acima (`NIVEL_R >= 2`; sem login por e-mail, só editores), na tabela e no portal (João, 10/12/2026). A ferramenta some do menu por `App.TOOLOK[id]` (`core.js`, mecanismo genérico por ferramenta). Quando os operadores entrarem com conta própria, cada um deve ver só o seu (regras no Firestore + verificação na rota).
- **Fora da avaliação:** quem não trabalha numa máquina — Função da ficha com supervisor / chefe / responsável / técnico / gestor / diretor, ou nome em `excluir` (Critérios; por omissão Vitor Moreira).

## Projetos (`js/modules/projetos.js`, dez. 2026)

Todos os PDCA de projeto no mesmo sítio, em vez de um Excel por projeto.

- **Setor** `projetos` (cor `--c-proj`), ferramenta `#projetos`. A página de cada projeto é `#projeto-<id>` (`App.registerPrefix`). O setor declara `pref:['projeto-']`, por isso `sectorOf` marca o setor também nessas páginas.
- **Coleções:**
  - `proj`: um documento por projeto, com `{nome, objetivo, dono, donoUids, equipa, equipaUids, area, estado, fase:'P'|'D'|'C'|'A', inicio, fim, pasta, restrito, modelo, notas:{P,D,C,A}, docs:[{titulo, tipo, fase, url, em, por}], ind:{nome, un, fonte:'manual'|'uptime', maq, maqNome, sentido, impl, base, meta}, medicoes:[{data, v, nota, por}]}`.
  - `proj_acoes`: uma ação por documento, com `{proj, fase, acao, responsavel, respUids, inicio, fim, estado:'Por fazer'|'Em curso'|'Feita', feitaEm, obs, marco, depende, prazos:[{de, para, motivo, por, em}], coment:[{t, url, por, em}], origem, origemHref, origemRef}`.
  - Regras próprias no `firestore.rules` (`pjPode`): com `restrito:true` só editam o responsável e a equipa (por uid), gestores e master; o responsável de uma ação (`respUids`) pode sempre atualizá-la. Elimina o master ou o gestor.
- **Vista em tabela** (por omissão, `tabela`/`bindTabela`): como o PDCA em Excel. A coluna PDCA (`pdcaCod`/`deCod`: P, PD, PDC, PDCA) junta fase e estado. Início e fim previsto usam `<input type="week">` (semana ISO; grava-se segunda/sexta). Fim real = `feitaEm`. O responsável escreve-se ou escolhe-se de uma lista (`respLista`: utilizadores + nomes já usados). Uma ação nova, ou com outro responsável, envia um email ao responsável (`avisarResp`, via `A.mail.send`); a importação não envia.
- **Imagem do projeto:** `img` (dataURL JPEG reduzido a 900 px no browser). Aparece no cabeçalho do projeto, no botão da lista e no PDF.
- **Cores PDCA:** P `--st-crit`, D `--st-warn`, C `--muted`, A `--st-good`.
- **Modelos** (`MODELOS`): SMED, 5S, Redução de desperdício, A3, 8D. Criam as ações típicas de cada fase, com prazos repartidos pela duração (P 25%, D 45%, C 20%, A 10%).
- **Indicador:** manual (medições) ou uptime de máquina (tiragem ÷ objetivo por mês, de `KPI.carregarAno`). O gráfico separa antes/depois pela data de implementação.
- **Reunião:** percorre as ações em aberto e grava cada decisão na hora (`A.put`). No fim gera a ata (impressão num iframe, como o mapa de entregas). **Exportar:** Excel (`XLSX`) e PDF (impressão). **E-mail:** `mailto:` para responsável, equipa e responsáveis das ações; o envio automático semanal precisa da função do servidor (`docs/ALERTAS.md`).
- **Portefólio:** separador de `#projetos` com Gantt de todos os projetos (filtros ano/área/responsável) e carga de ações por pessoa.
- **Levar a projeto:** `Projetos.botao(href, texto, ref)` em comunicados de risco, acidentes e FII/FIQ. O clique é tratado por delegação em `projetos.js`.
- **Importar PDCA existentes** (`importarForm` / `lerFolha`):
  - Lê um ou vários Excel. Em cada folha procura a linha de cabeçalhos com a coluna da ação e mapeia as colunas pelas expressões de `CAB`.
  - Lê também os campos escritos por cima da tabela ("Projeto:", "Objetivo:", "Responsável:"), o título, a data "Actualizado el" (referência para o ano das semanas W38) e a legenda de siglas dos responsáveis.
  - Estado com letras do PDCA (P, PD, PDC, PDCA) dá a fase e o estado. Folhas sem tabela de ações mas com uma grelha de semanas ("W27-W31", ■) são lidas como cronograma (`lerCrono`).
  - Todas as folhas de um ficheiro vão para o mesmo projeto, exceto se uma coluna "Projeto" ou um "Projeto:" disserem outra coisa.
  - O projeto de cada ação vem da coluna "Projeto", do campo "Projeto:" ou do nome do ficheiro.
  - Os ids são fixos (`imp_<ficheiro>_<folha>_<linha>`, `pj_<nome>`). Ao importar de novo, o que foi alterado no FLOW fica como está (`editado:true`, posto pelos formulários e pelo ✓).
- **Ficheiros:** o FLOW não guarda ficheiros, porque o site é público. Ficam na pasta do projeto (SharePoint/OneDrive) e o FLOW guarda só os links.
- **Gantt:** é HTML sem biblioteca. Tem uma linha por ação, ordenada por fase e início. A escala vai do início ao fim do projeto, alargada às datas das ações, e mostra a linha de hoje.
- **Sino:** usa `A.alertasExtra`. Cada responsável vê as suas ações em atraso e as que acabam nos próximos 7 dias. O responsável é encontrado pelo uid ou pelo nome, com cada pessoa de "A / B" lida à parte.
- **Email e Teams:** precisam de uma função no servidor (ver `docs/ALERTAS.md`).
- **API:** `window.Projetos = {projetos, acoes, atrasada, FASES, lerFolha, botao, ligadas, MODELOS}`. O Painel geral usa-a.

## Plano de cargas: clientes por quantidade (14/12/2026)

Lactogal e Grohe (`POR_QTD` em `js/modules/embalamento.js`; outra lista em `config/embalamento.porQuantidade`) não se planeiam por OF: `jobs()` junta todas as entregas do cliente no período num cartão `cli_<cliente>` (quantidade total, tempo = soma do tempo de cada OF). Divide-se com as partes normais (`split`); se entrarem mais entregas depois de dividir, a diferença aparece como parte `resto`, por atribuir.

## Comunicados de risco: só funcionários (14/12/2026)

O comunicante é sempre um funcionário (`seguranca.js` `eChefia`): uma chefia (supervisor ou acima) só regista em nome de um funcionário, com o nome obrigatório (o papel digitalizado pode ser anónimo); nome de chefia é recusado. Grava `registadoPor` e `registadoPorChefia`.

## Gestão de produção (`gestao`, dez. 2026)

Setor novo (João, 14/12/2026) para a gestão das pessoas e do tempo da produção: Escala de fim de semana, Horas extra e Registo de horas (estes dois saíram de Indicadores; o código do Registo de horas continua em `kpi.js`). A seguir: marcação de férias e horários das máquinas (à espera dos ficheiros de exemplo).
`aberto:true` no setor: `setorOk` deixa-o aberto a todos, como Indicadores; cada ferramenta decide o acesso (`App.TOOLOK`). Cor `--c-gp`.

### Registo de horas com horário padrão (`#kpi-horas`, `js/modules/kpi.js`, 14/12/2026)

Cada máquina tem um **horário padrão** (turnos de 8 h numa semana normal) em `kpi_horas/_padrao` `{turnos:{<máq>:['0M',…,'6N']}, desde}` (0 = segunda … 6 = domingo; a noite começa às 22h do dia indicado). Por omissão `PAD_DEF`: R908 e XL105 160 h (tudo menos domingo à tarde), B145 152 h (+ sábado e domingo à noite), B106 / B104 / BMaster / BVision / Pasaban / IOBOX 120 h (segunda 06h até à noite de sexta), B142 80 h (manhã e tarde, segunda a sexta), B142E 40 h (manhãs), CD2 0 h.
`horasLista()` (que alimenta a validação, o PDF e o painel) junta aos turnos registados os turnos do padrão sem registo, de `desde` (por omissão o dia a seguir ao último turno importado do Excel) até hoje. Um registo (mesmo 0) manda sobre o padrão; gravar o valor do padrão sem operadores apaga o registo.
Feriados (`_padrao.feriados`, por omissão os nacionais de 2026, 2027 e do ano seguinte, com a Páscoa calculada): num feriado o padrão é 0 nos três turnos do dia (a noite pertence ao dia em que começa). Grelha da semana navegável como no Excel (setas, Tab, Enter, Esc; `irPara`, o cursor volta à célula depois de gravar).
Ecrã: separadores Semana (grelha máquina × 21 turnos, só se escreve o que muda), Turno (o detalhe antigo, com operadores e SAP; vazio = padrão) e Horário padrão.

### Escala de fim de semana (`#escala`, `js/modules/escala.js`)

Substitui o Excel "Gestão de equipas fim de semana" que a supervisão envia todas as semanas.
- **Coleção** `escala` (lida a pedido, não em `COLS`): `w<ano>-<semana ISO da sexta>` = `{semana, sexta, piquete, tel, c:{"<linha>|<turno>":[{n, v}]}, obs:{<turno>}, envios:[{em, por, para}]}`. Turnos: `sex-N`, `sab-M/T/N`, `dom-M/T/N`. `v:1` = a verde.
- **`escala/_config`**: `{grupos:[{s, c, l:[linhas]}], para, cc, legenda, tel}`, alterado pela supervisão em "Linhas e destinatários" (por omissão as linhas do Excel da semana 50).
- **Acesso** (João, 14/12/2026): só quem está em `config/escala.uids` (Janete Gomes, Mónica Asensi, Jorge Oliveira, Valério Pinto; escolhidos pelo master em "Linhas, destinatários e acessos") e o master (`App.TOOLOK.escala`, `firestore.rules` `function escala()`).
- **Várias pessoas por célula** (ex.: colagem = operador + 3 ajudantes; a portaria tem de saber quem está na fábrica): Enter grava e o cursor fica na mesma célula; vírgula separa vários nomes. As escritas vão em fila e partem da última versão (`gravar`), para não perder nomes escritos seguidos.
- **Escala padrão** (`_config.padrao`): a primeira escala enviada, ou "Guardar como escala padrão". Uma semana sem escala mostra o padrão (sem verdes) e a primeira alteração cria a semana a partir dele.
- **Enviar a todos:** PDF jsPDF A4 deitado (cores lidas das variáveis CSS) + `A.mail.send` com a escala também no corpo (HTML, Apps Script v3). Reenvio depois de alterar: assunto "[Alteração]". O envio é por clique (site estático: não há envio agendado sem servidor).

## Horas extra (`#horas-extra`, `js/modules/horasextra.js`)

Registo rápido das horas extra (HE, HE_LE limpeza, HE_RA avaria), a substituir a parte de horas extra do Excel "Registo Diário" (folha BD).

- **Coleção** `hext`: um documento por pessoa e dia `{data, nome, opId, setor, motivo, horas, subst, obs, por, porNome}`. Não está em `COLS`: o módulo subscreve-a quando o ecrã abre (dados de pessoas, só para quem acede).
- **Acesso:** master e `flow_config/horasextra.uids` (escolhidos no separador Configuração do ecrã; à partida Carlos Oliveira, Valério Pinto, Janete Gomes, Mónica Asensi e Jorge Guedes). Regra `hext()` em `firestore.rules`; `flow_config/horasextra` só o master grava.
- **Indicadores** (`calc`, exposto em `window.HorasExtra`): total vs mesmo período do ano anterior, média semanal, concentração (top 10), por setor (h/pessoa), por mês e tipo, últimas 12 semanas, dia da semana, fim de semana, horas para substituir ausências, causas (observações) e pessoas perto do limite anual (`flow_config/horasextra.limiteAno`, 150 h por omissão).
- **Exportar:** Excel no formato da folha BD. **Importar:** histórico da folha BD (só linhas HE…, ids fixos).

## Máquinas (`#maquinas`, em `js/modules/config.js`)

Consulta, só de leitura, da tabela de máquinas dos dados mestre (`maqTabela`, a mesma de Configuração › Dados mestre). Está no setor Indicadores e em `ABERTAS` (`js/core.js`), por isso todos a veem. Tocar numa máquina abre a ficha; só os editores alteram, em `#dados`.

## Painel geral (`js/modules/indicadores.js`)

O painel mostra um pouco de tudo:

- qualidade e impressão;
- **produção:** folhas, horas e uptime vs objetivo por máquina, a partir de `KPI.carregarAno`, no ano atual ou no último com dados;
- **performance dos operadores:** Top 5 e operadores por nível, a partir de `Operador.avaliar`. Só aparece a quem passa `A.toolOk('kpi-perf')`;
- **fornecedores:** `Fornecedores.rfList`;
- **projetos:** `Projetos`.

## Dados dos MM do SAP (`scripts/atualizar_sap.ps1`, 14/12/2026)
- **Tarefa do Windows "FLOW - dados SAP"** (`scripts/agendar_sap.ps1`): uma vez por semana (segunda 08:00 por omissão) corre `atualizar_sap.ps1 -SAP`. Precisa do PC ligado, da sessão do Windows aberta e do SAP Logon com sessão iniciada.
- **Exportação** (`scripts/exportar_sap.vbs`, SAP GUI Scripting, só consulta): abre uma sessão SAP própria e, por classe, IH09 › Classes › <classe> › F8 (lista ALV) › Modificar layout (todas as características) › Exportar › ficheiro local, texto com tabuladores, UTF-8 → `%LOCALAPPDATA%\FLOW\sap\mm_<CLASSE>.txt`; fecha a sessão. Classes por omissão: `Z_PRODUTOACABADO` (~39 000) e as matérias-primas `Z_CARTOLINAS`, `Z_EMB_CARTAO_CANEL`, `Z_TINTAS`, `Z_COLA`, `Z_PELICULAS_JANELA`, `Z_CONS_EMBALAMENTO`, `Z_MAT_APOIO_PROD` (cortantes, clichés…), `Z_MERCADORIAS` (~34 000). ~5 min no total.
- **Leitura**: a lista é larga e cada MM ocupa 2 linhas (a 2.ª com espessura, ETP, tipo de cartão, certificação); colunas lidas pelo nome. Também lê .xlsx.
- **Envio**: produto acabado em `flow_hist/sap`; as outras classes em `flow_hist/sapmp` (`{mm, classe, descricao, car:{característica: valor}}`, `S.hist.sapmp`, `Embalamento.mpDe(mm)`). Cada conjunto vai para `flow_hist/sap` (gzip+base64 em partes) com `atual:true`, que manda sobre `mm.json` em `Embalamento.specs()`. Só envia se o resultado mudou (hash em `%LOCALAPPDATA%\FLOW\sap_hash.txt`).
- **Campos**: specs Z09 de embalamento + classificação (n.º de cliente, mercado, desenho técnico, dimensões, altura da caixa, cores, vernizes, colagem, utilização, tipo de artigo, cartolina, gramagem, espessura, ETP, tipo de cartão, certificação, contracolagem…).
- O cortante da SAP é um código (ex. `130018089`): fica em `codCortante`. `cortante` continua a ser o nome usado nas velocidades (`cort.json`) e no DT.
- **Cliente**: a SAP só dá o n.º (`nCliente`). `clientePorNum()` (qualidade.js) aprende o nome dos registos com MM e cliente (FII, FIQ, mapas de entregas) e preenche o cliente de MM novos em `ofInfo`.
- **Cortante**: `specs()` traduz `codCortante` pela ficha do cortante em `sapmp` (descrição = nome no formato do FLOW, ex. `C_S3584AM01_…`, e `Número de exemplares`) quando o MM não tem cortante.
- **Reclamações a fornecedores** (`fornecedores.js`, `rfInfo`): ao escrever o MM preenche produto (SAP), fornecedor e código (última reclamação do mesmo MM, `Código do Fornecedor` da SAP ou a mesma marca / fornecedor MP). O detalhe mostra todas as características SAP do MM.
- Os campos aparecem na ficha do MM da página da OF (`specBox` em `of.js`).

## Oficina Técnica › Preparação do plano (`#prepress`, `js/modules/prepress.js`, 14/12/2026)

A prepress importa o plano de produção e vê, por OF, o que tem de preparar: chapas (quantidade e formato), cartolina e formato, tintas e verniz, folhas a imprimir e os exemplares de cada SKU por folha (folha combinada). Os dados vêm da SAP tal e qual.

- **Importar:** PDF da SAP (pdf.js a pedido), Excel, CSV ou texto colado. Tiram-se os n.º de OF (`12xxxxx`, `30xxxxx`) pela ordem do plano; a máquina do ficheiro só serve enquanto a SAP não foi lida.
- **Coleção `prep`** (em `COLS`, regras gerais):
  - `plano_<AAAAMMDDhhmmss>` `{tipo:'plano', em, por, ficheiro, ofs:[…], maq:{of:máquina}, conf:{novas, sairam, mantidas, prepMantidas, prepSairam, prepNovas}}`. O plano atual é o mais recente.
  - `of_<OF>` `{of, sapJson, lidoEm, prep:{por, em, h}}`. `sapJson` = `{material, descricao, estado, qtd, um, inicio, fim, ex:[{mm,d,n}], ops:[{op,posto,d,qtd,um,ini}], comp:[{it,mm,d,qtd,um,op,dep}], erro}`, com os textos e números como a SAP os mostra.
  - `_fila` `{ofs:[…]}`: OF pedidas à SAP (importar um plano pede todas, para a conferência). `_leitor` `{visto, estado, pc}`: última passagem do leitor.
- **Leitura da SAP:** `scripts/prepress_sap.ps1` (tarefa "FLOW - prepress SAP", de 10 em 10 min, só com a sessão do Windows aberta; criar com `-Agendar`). Lê a fila e chama `scripts/ler_ofs.vbs`, que abre cada OF na CO03 numa sessão nova da SAP (só visualização): cabeçalho, separador "Nº Exemplares/Produto" (grelha `+COI`), síntese de operações e de componentes (com deslocação). Grava só `of`, `sapJson` e `lidoEm` (PATCH com `updateMask`): o visto da oficina não se perde. Cerca de 6 s por OF, em lotes de 10. `-OFs 1216066 -Teste` lê sem enviar e grava `%LOCALAPPDATA%\FLOW\prep_teste.json`.
- **Classificação dos componentes** (`analisa`): chapas = descrição "Chapa…"; cartolina = MM `1…` em FL na operação de impressão; tintas e verniz = MM `2…` na impressão (fora colas, biocida, aditivo); semi-acabados `SAI*` só no detalhe. A máquina é o posto da operação "Impressão". Sem exemplares na SAP (produto único), usa os do cortante (`Embalamento.specs`).
- **Conferência:** o visto "Já preparado" guarda `h` (assinatura de chapas, cartolina, tintas, verniz e exemplares). Se a SAP mudar depois, a OF passa a "A verificar". Um plano novo mostra as OF novas, as que saíram (e as que saíram já preparadas) e as que se mantêm preparadas.
