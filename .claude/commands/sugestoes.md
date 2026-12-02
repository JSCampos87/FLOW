---
description: Tratar as sugestões de melhoria enviadas pelos utilizadores do FLOW (opinião, implementação e resposta)
argument-hint: cole aqui o texto copiado em Configuração › Utilizadores › Sugestões ("Enviar aprovadas ao Claude" ou "Pedir opinião ao Claude")
---

O texto abaixo são sugestões de melhoria dos utilizadores do FLOW, copiadas de Configuração › Utilizadores › Sugestões. Cada sugestão começa com `## <id>`. A primeira linha diz o modo:

- **APROVADAS**: o João já as aprovou na app. Implementa todas sem voltar a perguntar.
- **POR DECIDIR**: o João quer só a tua opinião. Não implementes nada.

$ARGUMENTS

## Modo POR DECIDIR

1. Lê cada sugestão e o código que ela toca: `CLAUDE.md`, `docs/ARQUITETURA.md` e o módulo do ecrã indicado em "Ecrã".
2. Responde numa tabela curta, uma linha por sugestão:
   - id;
   - quem;
   - resumo numa frase;
   - viável? (sim / em parte / não, e porquê);
   - esforço (pequeno = minutos, médio = uma tarde, grande = vários dias);
   - o que farias.
3. Junta as sugestões repetidas. Separa os problemas de uso ou formação (sem código) dos pedidos de alteração.
4. Termina a dizer ao João que aprova na app (Aprovar / Não avança) e depois usa "Enviar aprovadas ao Claude".

## Modo APROVADAS

1. Lê cada sugestão e o código que ela toca.
2. Implementa cada uma seguindo o `CLAUDE.md`:
   - design de `docs/DESIGN.md`;
   - escritas só por `App.add/put/del`;
   - `node --check` em cada JS alterado;
   - texto em português de Portugal.
3. Se uma sugestão não for possível ou for arriscada, não a implementes. Explica porquê e marca-a como `rejeitada` ou deixa-a `aceite`.
4. Atualiza o guia do ecrã em `js/guias.js` quando a forma de trabalhar mudar.
5. Faz um resumo curto do que mudou, por sugestão.
6. **No fim, dá ao João um único bloco de código** para colar na app em "Colar respostas do Claude". Formato exato, JSON válido, uma entrada por sugestão:

```
FLOW-RESPOSTAS
[
  {"id":"<id>","estado":"feita","esforco":"pequeno","resumo":"<uma frase do que mudou>","mensagem":"<mensagem para a pessoa>"}
]
```

- Sem id (texto copiado da lista em vez de "Enviar aprovadas"): em vez de `id` usa `"quem":"<primeiro nome>"` e `"em":"AAAA-MM-DD HH:MM"`. A app encontra a sugestão pela pessoa e pela hora.
- `estado`: `feita` (implementada), `aceite` (fica para depois) ou `rejeitada` (não avança).
- `esforco`: `pequeno`, `medio` ou `grande`.
- `mensagem`: para a pessoa que deu a ideia. Trata-a por tu e usa o primeiro nome, no tom de `docs/DESIGN.md` › "Tom da motivação". Máximo 3 frases, sem emojis. A mensagem deve:
  - dizer o que mudou e onde o encontra;
  - mostrar que a ideia dela melhorou o trabalho de toda a equipa, porque ela fez parte da evolução do FLOW;
  - incentivá-la a continuar a sugerir.

  Escreve na língua da pessoa: espanhol para quem escreveu em espanhol.

Ao colar o bloco, a app muda o estado de cada sugestão e avisa cada pessoa quando entra no FLOW. Mostra também ao João um resumo e, no sino, quando cada pessoa leu a notícia.
