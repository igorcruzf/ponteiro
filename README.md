# Ponteiro

Jogo de festa de leitura de mente: cada carta tem dois extremos (Quente ⟷ Frio), um alvo escondido cai
em algum ponto do mostrador e só quem dá a dica sabe onde. A dica é falada em voz alta: o time conversa e
gira o ponteiro até lá; o outro time aposta se o alvo ficou à esquerda ou à direita.

- **Cada um no seu celular** (`index.html`): sala com código de 4 letras. Quem dá a dica vê o alvo no
  próprio celular; o time arrasta o ponteiro e todo mundo vê mexer ao vivo.
- **Um celular só** (`um-celular.html`): o aparelho fica no meio da mesa e passa de mão em mão.

Modos: **dois times** (Coral começa com 0, Turquesa com 1; primeiro a 10 vence, com fôlego extra e morte
súbita) ou **cooperativo** (7 cartas, o centro vale 3 e dá uma carta extra; 16 ou mais é vitória).

Pontos: centro 4, perto 3, raspando 2. A aposta de lado vale 1 quando o time da vez não crava o centro.

## Arquivos

- `cartas.js`: 250 pares (167 básicos + 83 avançados).
- `game.js`: regras da sala (fases, pontos, aposta, fôlego extra, morte súbita, cooperativo) e o que cada
  celular pode ver (`viewFor`). O alvo só sai para quem dá a dica até a revelação.
- `mostrador.js`: o mostrador em SVG, o arrastar do ponteiro e o "Como se joga", usados pelos dois modos.
- `app.js` (as telas da sala), `um-celular.js`, `style.css`.
- `vendor/salas.js`: a sala compartilhada (log de eventos replicado).
- `/mesa.js`, `/base.js`: da [Igoteca](https://github.com/igorcruzf/igorcruzf.github.io), os mesmos em todos os
  jogos: a aba "Mesa"; a sala, os toques e a arrumação das telas.

## Rodar

```sh
node dev-server.js   # http://localhost:3000
npm test
```

`/mesa.js` e `/base.js` vêm da pasta `igorcruzf.github.io`, se ela estiver ao lado desta, ou do site.
