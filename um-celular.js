// Ponteiro — um celular só, no meio da mesa. Quem dá a dica pega o aparelho, vê o alvo, escolhe a carta e esconde.
// Aí fala a dica, e o time gira o ponteiro na tela. Tudo fica neste aparelho (localStorage).
(() => {
  'use strict';

  const P = Ponteiro;
  const CARTAS = PONTEIRO_CARTAS;
  const M = Mostrador;
  const { h, ask } = Base;
  const $app = document.getElementById('app');
  const KEY = 'ponteiro:um-celular';
  const TEAM = { A: { name: 'Coral', cls: 'ta' }, B: { name: 'Turquesa', cls: 'tb' } };

  const load = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || 'null');
    } catch {
      return null;
    }
  };
  const fresh = () => ({ mode: 'times', adv: true, used: [], phase: 'setup', score: { A: 0, B: 1 }, coop: { left: P.COOP_CARDS, total: 0 }, round: null, sudden: null, winner: null, history: [] });
  const S = Object.assign(fresh(), load() || {});
  // estado salvo que não bate mais com as cartas: volta para o início
  const okCard = (i) => Number.isInteger(i) && i >= 0 && i < CARTAS.length;
  S.used = Array.isArray(S.used) ? S.used.filter(okCard) : [];
  if (!Array.isArray(S.history) || S.history.some((x) => !okCard(x.card))) S.history = [];
  const r0 = S.round;
  const roundOk =
    r0 && Array.isArray(r0.options) && r0.options.length && r0.options.every(okCard) &&
    (S.phase === 'pass' || S.phase === 'peek' ? r0.card == null || okCard(r0.card) : okCard(r0.card)) &&
    Number.isFinite(r0.target) && Number.isFinite(r0.pointer) &&
    (S.phase !== 'reveal' || !!r0.result);
  if (!['setup', 'end', 'pass', 'peek', 'guess', 'side', 'reveal'].includes(S.phase)) S.phase = 'setup';
  if (S.phase !== 'setup' && S.phase !== 'end' && !roundOk) {
    Object.assign(S, fresh(), { mode: S.mode, adv: S.adv });
  }
  if (S.phase === 'end' && !S.history.length) S.phase = 'setup';
  if (S.phase === 'peek') S.phase = 'pass'; // reabriu o app no meio: esconde o alvo de novo

  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(S));
    } catch {
      /* sem espaço */
    }
  };

  const rnd = (n) => Math.floor(Math.random() * n);
  const card = (i) => CARTAS[i];
  const coop = () => S.mode === 'coop';
  const tag = (t) => `<b class="tname ${TEAM[t].cls}">${TEAM[t].name}</b>`;

  function newRound(team) {
    S.round = { team, options: P.drawCards(CARTAS, S.adv, S.used, rnd), card: null, target: 10 + rnd(1601) / 10, pointer: 90, side: null, result: null };
    S.phase = 'pass';
  }

  function finish() {
    const r = S.round;
    const pts = P.zone(r.target, r.pointer);
    if (coop()) {
      const got = pts === 4 ? 3 : pts;
      S.coop.total += got;
      S.coop.left += pts === 4 ? 0 : -1;
      r.result = { pts: got, bonus: pts === 4 };
      S.history.push({ card: r.card, team: 'A', pts: got });
      S.phase = 'reveal';
      return;
    }
    const t = r.team;
    const o = P.other(t);
    const sidePt = pts < 4 && r.side && P.sideOk(r.target, r.pointer, r.side) ? 1 : 0;
    S.score[t] += pts;
    S.score[o] += sidePt;
    const extra = !S.sudden && pts === 4 && S.score[t] < S.score[o];
    r.result = { pts, side: sidePt, extra };
    S.history.push({ card: r.card, team: t, pts, side: sidePt });
    if (S.sudden) {
      S.sudden.left -= 1;
      if (S.sudden.left === 0) {
        if (S.score.A !== S.score.B) S.winner = S.score.A > S.score.B ? 'A' : 'B';
        else S.sudden.left = 2;
      }
    } else if (Math.max(S.score.A, S.score.B) >= P.GOAL) {
      if (S.score.A !== S.score.B) S.winner = S.score.A > S.score.B ? 'A' : 'B';
      else S.sudden = { left: 2 };
    }
    r.result.sudden = !!S.sudden && !S.winner;
    S.phase = 'reveal';
  }

  // ---------- telas ----------

  function scoreBar() {
    if (coop()) return `<div class="score"><span>Pontos <b>${S.coop.total}</b></span><span>Cartas <b>${S.coop.left}</b></span></div>`;
    const on = S.phase === 'end' ? S.winner : S.round.team;
    return `<div class="score">${P.TEAMS.map((t) => `<span class="${TEAM[t].cls}${on === t ? ' on' : ''}">${TEAM[t].name} <b>${S.score[t]}</b></span>`).join('<i>×</i>')}<em>${S.sudden ? 'morte súbita' : `até&nbsp;${P.GOAL}`}</em></div>`;
  }

  /** Uma tela da partida: o que se lê, o mostrador e os botões. */
  const play = ({ title, lead, piece, buttons }) => `
    <section class="painel">
      ${scoreBar()}
      <h2>${title}</h2>
      ${lead ? `<p class="hint">${lead}</p>` : ''}
    </section>
    <section class="palco">${piece}</section>
    <footer class="dock">${buttons}</footer>`;

  /** O mostrador da rodada, com a carta embaixo. `more`: o alvo à mostra, ou poder arrastar. */
  function dial(more) {
    const { e, d } = card(S.round.card);
    return M.svg({ pointer: S.round.pointer, left: e, right: d, ...more });
  }

  function setupView() {
    const mode = (id, label) => `<button class="chip" role="radio" aria-checked="${S.mode === id}" data-action="setMode" data-mode="${id}">${label}</button>`;
    return `
      <header class="hero small">
        <p class="kicker">um celular só · no meio da mesa</p>
        <h1 class="logo">Pon<span>teiro</span></h1>
      </header>
      <section class="card">
        <p class="label">Como vão jogar</p>
        <div class="chips" role="radiogroup" aria-label="Como vão jogar">${mode('times', 'Dois times')}${mode('coop', 'Cooperativo')}</div>
        <p class="hint small">${coop()
          ? `Todo mundo junto, ${P.COOP_CARDS} cartas. O centro vale 3 e dá uma carta extra. Bom para 2 a 5 pessoas.`
          : `Dividam-se em ${tag('A')} e ${tag('B')}. O ${TEAM.A.name} começa com 0 e o ${TEAM.B.name} com 1. Primeiro a ${P.GOAL} vence.`}</p>
        <label class="switch"><input type="checkbox" data-adv ${S.adv ? 'checked' : ''}><span>Incluir cartas avançadas</span></label>
      </section>
      <a class="alt-mode" href="./">Cada um tem celular? <b>Jogar em sala</b></a>
      ${M.howto()}
      <a class="igoteca-link" href="https://igorcruzf.github.io/">← Mais jogos na <b>Igoteca</b></a>
      <footer class="dock"><button class="btn btn-go" data-action="start">Começar</button></footer>`;
  }

  const passView = () => play({
    title: coop() ? 'Quem dá a dica agora?' : `Vez do ${tag(S.round.team)}`,
    lead: `${coop() ? 'Revezem: cada rodada, uma pessoa diferente.' : 'Uma pessoa do time (cada vez uma diferente) pega o celular.'} Só ela olha a próxima tela.`,
    piece: M.svg({ left: '?', right: '?' }),
    buttons: `
      <button class="btn btn-go" data-action="peek">Sou eu, ver o alvo</button>
      <button class="link" data-action="setup">Voltar ao início</button>`,
  });

  function peekView() {
    const r = S.round;
    const none = r.card == null;
    return play({
      title: 'Só você vê o alvo',
      lead: 'Escolha uma carta e pense numa dica que more nesse ponto: uma ideia só, sem números nem palavras da carta.',
      piece: M.svg({ target: r.target }),
      buttons: `
        <div class="options">${r.options.map((i) => `<button class="option" data-action="card" data-i="${i}" aria-pressed="${r.card === i}"><span>${h(card(i).e)}</span><i>⟷</i><span>${h(card(i).d)}</span></button>`).join('')}</div>
        <button class="btn btn-go" data-action="hide" ${none ? 'disabled' : ''}>${none ? 'Escolha uma carta' : 'Esconder o alvo e mostrar ao time'}</button>`,
    });
  }

  const guessView = () => play({
    title: 'Fale a dica em voz alta',
    lead: `Depois, <b>bico fechado</b>! ${coop() ? 'Os outros conversam e arrastam' : `O resto do ${tag(S.round.team)} conversa e arrasta`} o ponteiro até onde a dica aponta.`,
    piece: dial({ drag: true }),
    buttons: '<button class="btn btn-go" data-action="lock">Travar o ponteiro</button>',
  });

  function sideView() {
    const { e, d } = card(S.round.card);
    return play({
      title: `${tag(P.other(S.round.team))}: o alvo está mais para que lado do ponteiro?`,
      piece: dial(),
      buttons: `
        <div class="sides" style="--len:${M.longest(e, d)}">
          <button class="btn btn-side" data-action="side" data-side="esq"><i>←</i><span>${h(e)}</span></button>
          <button class="btn btn-side" data-action="side" data-side="dir"><span>${h(d)}</span><i>→</i></button>
        </div>`,
    });
  }

  function revealView() {
    const { team, target, result: res } = S.round;
    const { pts } = res;
    const hit = pts === 4 || res.bonus;
    const lines = [];
    if (coop()) lines.push(res.bonus ? 'Centro! 3 pontos e uma carta extra.' : pts ? `+${pts} para o grupo.` : 'Nenhum ponto nessa.');
    else {
      lines.push(`${tag(team)} ${pts ? `faz <b>${pts}</b>` : 'não pontua'}.`);
      if (pts < 4) lines.push(`${tag(P.other(team))} ${res.side ? '<b>acertou o lado:&nbsp;+1</b>' : 'errou o lado'}.`);
      if (res.extra) lines.push(`Fôlego extra: o ${tag(team)} cravou e ainda está atrás, então joga de novo (outra pessoa dá a dica).`);
      if (res.sudden) lines.push('Empate na chegada: morte súbita! Cada time joga mais uma rodada.');
      if (S.winner) lines.push(`${tag(S.winner)} venceu!`);
    }
    return play({
      title: `<span class="verdict${hit ? ' hit' : ''}">${hit ? 'Na mosca!' : pts ? `${pts} ponto${pts > 1 ? 's' : ''}` : 'Passou longe'}</span>`,
      lead: lines.join(' '),
      piece: dial({ target }),
      buttons: `<button class="btn btn-go" data-action="next">${(coop() ? S.coop.left <= 0 : S.winner) ? 'Ver o resultado' : 'Próxima rodada'}</button>`,
    });
  }

  function endView() {
    const { txt, win } = P.rating(S.coop.total);
    return `
      <section class="stage final">
        ${scoreBar()}
        <h2>${coop() ? `<span class="${win ? 'hit' : ''}">${h(txt)}</span>` : `${tag(S.winner)} venceu!`}</h2>
        <ol class="history">${S.history.map((x) => `<li><span>${h(card(x.card).e)} ⟷ ${h(card(x.card).d)}</span><em>${coop() ? '' : `${TEAM[x.team].name} `}${x.pts}${x.side ? ' +1' : ''}</em></li>`).join('')}</ol>
      </section>
      <footer class="dock">
        <button class="btn btn-go" data-action="again">Jogar de novo</button>
        <button class="link" data-action="setup">Mudar o modo</button>
      </footer>`;
  }

  const drag = M.bindDrag($app, (a) => {
    S.round.pointer = a;
    save();
  });

  let shown = S.phase; // a fase que está na tela
  function render() {
    const views = { setup: setupView, pass: passView, peek: peekView, guess: guessView, side: sideView, reveal: revealView, end: endView };
    $app.innerHTML = views[S.phase]();
    const where = { setup: 'home', end: 'end' }[S.phase] || 'game';
    document.documentElement.dataset.screen = where;
    window.Mesa?.regras?.(where === 'game' ? M.rules() : null); // durante a partida, elas abrem numa aba na borda da tela
    if (S.phase !== shown) {
      shown = S.phase;
      Base.rest(); // o botão embaixo do dedo já é outro
      window.scrollTo({ top: 0 });
    }
    save();
  }

  function start() {
    Object.assign(S, fresh(), { mode: S.mode, adv: S.adv, used: S.used });
    newRound('A');
  }

  // ---------- toques ----------

  document.addEventListener('change', (e) => {
    if (e.target.matches('[data-adv]')) {
      S.adv = e.target.checked;
      save();
    }
  });
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled || drag.active || Base.resting()) return;
    switch (el.dataset.action) {
      case 'setMode':
        S.mode = el.dataset.mode;
        break;
      case 'start':
      case 'again':
        start();
        break;
      case 'peek':
        S.phase = 'peek';
        break;
      case 'card':
        S.round.card = Number(el.dataset.i);
        break;
      case 'hide':
        S.phase = 'guess';
        break;
      case 'lock':
        if (!(await ask('Travar o ponteiro aqui?', 'Travar'))) return;
        if (coop()) finish();
        else S.phase = 'side';
        break;
      case 'side':
        S.round.side = el.dataset.side;
        finish();
        break;
      case 'next':
        if (coop() ? S.coop.left <= 0 : S.winner) S.phase = 'end';
        else newRound(coop() ? 'A' : S.round.result.extra ? S.round.team : P.other(S.round.team));
        break;
      case 'setup':
        if (S.phase !== 'end' && !(await ask('Voltar ao início? A partida atual some.', 'Sim', { noLabel: 'Cancelar' }))) return;
        S.phase = 'setup';
        S.round = null;
        break;
      default:
        return;
    }
    render();
  });

  render();
})();
