// Ponteiro — um celular só, no meio da mesa. Quem dá a dica pega o aparelho, vê o alvo e esconde;
// o time gira o ponteiro na tela. Tudo fica neste aparelho (localStorage).
(() => {
  'use strict';

  const P = Ponteiro;
  const CARTAS = PONTEIRO_CARTAS;
  const M = Mostrador;
  const $app = document.getElementById('app');
  const $toast = document.getElementById('toast');
  const KEY = 'ponteiro:um-celular';
  const TEAM = { A: { name: 'Coral', cls: 'ta' }, B: { name: 'Turquesa', cls: 'tb' } };

  const load = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || 'null');
    } catch {
      return null;
    }
  };
  const fresh = () => ({ mode: 'times', adv: true, used: [], phase: 'setup', score: { A: 0, B: 1 }, coop: { left: P.COOP_CARDS, total: 0 }, round: null, sudden: null, winner: null, history: [], rounds: 0, clue: '' });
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
  const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let toastTimer;
  const phaseKey = () => null; // um celular só: nada muda enquanto a caixa está aberta
  // Confirmação dentro da página: o confirm() nativo é bloqueado em alguns navegadores embutidos
  // (link aberto dentro de outro app) e a pergunta some sem a pessoa conseguir responder.
  // A resposta só vale para o momento da pergunta: se a partida andou enquanto a caixa estava
  // aberta, o "Sim" não faz nada (a ação sairia carimbada com a fase nova).
  // anyPhase: perguntas que não dependem da fase (sair, tirar alguém, coisas só deste celular).
  function ask(message, okLabel = 'Sim', { anyPhase = false } = {}) {
    const at = phaseKey();
    return new Promise((resolve) => {
      const d = document.createElement('dialog');
      if (typeof d.showModal !== 'function') return resolve(confirm(message)); // navegador sem <dialog>
      d.className = 'ask-dialog';
      d.innerHTML = '<p class="ask-msg"></p><div class="ask-actions"><button class="btn btn-line" type="button" value="no">Cancelar</button><button class="btn btn-go" type="button" value="yes"></button></div>';
      d.querySelector('.ask-msg').textContent = message;
      d.querySelector('[value=yes]').textContent = okLabel;
      d.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (b) return d.close(b.value);
        const r = d.getBoundingClientRect();
        const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        if (!inside) d.close('no'); // tocou fora da caixa
      });
      d.addEventListener('close', () => {
        d.remove();
        const yes = d.returnValue === 'yes';
        const moved = !anyPhase && phaseKey() !== at;
        if (yes && moved) toast('A partida andou enquanto você decidia. Confira e tente de novo.');
        resolve(yes && !moved);
      });
      document.body.append(d);
      d.showModal();
      d.querySelector('[value=no]').focus(); // Enter sem querer não confirma nada destrutivo
    });
  }

  function toast(msg) {
    $toast.textContent = msg;
    $toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove('show'), 2600);
  }
  const rnd = (n) => Math.floor(Math.random() * n);
  const card = (i) => CARTAS[i];
  const coop = () => S.mode === 'coop';
  const tag = (t) => `<b class="tname ${TEAM[t].cls}">${TEAM[t].name}</b>`;

  function newRound(team) {
    S.round = { team, options: P.drawCards(CARTAS, S.adv, S.used, rnd), card: null, target: 10 + rnd(1601) / 10, pointer: 90, side: null, result: null };
    S.clue = '';
    S.rounds += 1;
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
      S.history.push({ card: r.card, clue: S.clue, team: 'A', pts: got });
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
    S.history.push({ card: r.card, clue: S.clue, team: t, pts, side: sidePt });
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

  function scoreBar() {
    if (coop()) return `<div class="score coop"><span>Pontos <b>${S.coop.total}</b></span><span>Cartas <b>${S.coop.left}</b></span></div>`;
    const cur = S.round ? S.round.team : null;
    return `<div class="score">${P.TEAMS.map((t) => `<span class="${TEAM[t].cls}${cur === t ? ' on' : ''}">${TEAM[t].name} <b>${S.score[t]}</b></span>`).join('<i>×</i>')}${S.sudden ? '<em>morte súbita</em>' : `<em>até ${P.GOAL}</em>`}</div>`;
  }
  const spectrum = (c) => `<div class="spectrum"><span class="end-l">${h(c.e)}</span><span class="arrow">⟷</span><span class="end-r">${h(c.d)}</span></div>`;
  const clueBox = () => (S.clue ? `<div class="clue"><small>a dica</small><b>“${h(S.clue)}”</b></div>` : '');

  function setupView() {
    return `
      <header class="hero small">
        <p class="kicker">um celular só · no meio da mesa</p>
        <h1 class="logo">Pon<span>teiro</span></h1>
      </header>
      <section class="card">
        <p class="label">Como vão jogar</p>
        <div class="chips">
          <button class="chip${coop() ? '' : ' on'}" data-action="setMode" data-mode="times">Dois times</button>
          <button class="chip${coop() ? ' on' : ''}" data-action="setMode" data-mode="coop">Cooperativo</button>
        </div>
        <p class="hint small">${coop()
          ? `Todo mundo junto, ${P.COOP_CARDS} cartas. O centro vale 3 e dá uma carta extra. Bom para 2 a 5 pessoas.`
          : `Dividam-se em ${tag('A')} e ${tag('B')}. O ${TEAM.A.name} começa com 0 e o ${TEAM.B.name} com 1. Primeiro a ${P.GOAL} vence.`}</p>
        <label class="switch"><input type="checkbox" data-adv ${S.adv ? 'checked' : ''}><span>Incluir cartas avançadas</span></label>
      </section>
      <button class="btn btn-go big" data-action="start">Começar</button>
      <a class="alt-mode" href="./">Cada um tem celular? <b>Jogar em sala</b></a>
      <a class="igoteca-link" href="https://igorcruzf.github.io/">← Mais jogos na <b>Igoteca</b></a>`;
  }

  function passView() {
    const r = S.round;
    return `
      ${scoreBar()}
      <section class="stage pass">
        <p class="kicker">Rodada ${S.rounds}</p>
        <h2>${coop() ? 'Quem dá a dica agora?' : `Vez do ${tag(r.team)}`}</h2>
        <p class="hint">${coop() ? 'Revezem: cada rodada, uma pessoa diferente.' : 'Uma pessoa do time (cada vez uma diferente) pega o celular.'} Só ela olha a próxima tela.</p>
        <button class="btn btn-go big" data-action="peek">Sou eu, ver o alvo</button>
        <button class="link" data-action="setup">Voltar ao início</button>
      </section>`;
  }

  function peekView() {
    const r = S.round;
    const c = r.card != null ? card(r.card) : null;
    return `
      <section class="stage">
        <p class="kicker">Só você vê</p>
        ${M.svg({ target: r.target, pointer: null, left: c ? c.e : '', right: c ? c.d : '' })}
        <p class="label">Escolha a carta</p>
        <div class="options">${r.options.map((i) => `<button class="option${r.card === i ? ' on' : ''}" data-action="card" data-i="${i}"><span>${h(card(i).e)}</span><i>⟷</i><span>${h(card(i).d)}</span></button>`).join('')}</div>
        <label class="field"><span>Sua dica (fica na tela para todo mundo)</span><input class="input" data-clue maxlength="${P.CLUE_MAX}" autocomplete="off" placeholder="Pode só falar em voz alta" value="${h(S.clue)}" ${c ? '' : 'disabled'}></label>
        <button class="btn btn-go big" data-action="hide" ${c ? '' : 'disabled'}>${c ? 'Esconder o alvo e mostrar ao time' : 'Escolha uma carta'}</button>
      </section>`;
  }

  function guessView() {
    const r = S.round;
    return `
      ${scoreBar()}
      <section class="stage">
        ${spectrum(card(r.card))}
        ${clueBox()}
        ${M.svg({ target: null, pointer: r.pointer, drag: true, left: card(r.card).e, right: card(r.card).d })}
        <p class="hint center">${coop() ? 'Conversem' : `${tag(r.team)}: conversem`} e arrastem o ponteiro até onde a dica aponta. Quem deu a dica fica quieto!</p>
        <button class="btn btn-go big" data-action="lock">Travar o ponteiro</button>
      </section>`;
  }

  function sideView() {
    const r = S.round;
    const c = card(r.card);
    return `
      ${scoreBar()}
      <section class="stage">
        ${spectrum(c)}
        ${clueBox()}
        ${M.svg({ target: null, pointer: r.pointer, left: c.e, right: c.d })}
        <p class="label center">${tag(P.other(r.team))}: o alvo está mais para que lado do ponteiro?</p>
        <div class="sides">
          <button class="btn btn-side" data-action="side" data-side="esq">← ${h(c.e)}</button>
          <button class="btn btn-side" data-action="side" data-side="dir">${h(c.d)} →</button>
        </div>
      </section>`;
  }

  function revealView() {
    const r = S.round;
    const c = card(r.card);
    const res = r.result;
    const pts = res.pts;
    const lines = [];
    if (coop()) lines.push(res.bonus ? 'Centro! 3 pontos e uma carta extra.' : pts ? `+${pts} para o grupo.` : 'Nenhum ponto nessa.');
    else {
      lines.push(`${tag(r.team)} ${pts ? `faz <b>${pts}</b>` : 'não pontua'}.`);
      if (pts < 4) lines.push(`${tag(P.other(r.team))} ${res.side ? '<b>acertou o lado: +1</b>' : 'errou o lado'}.`);
      if (res.extra) lines.push(`Fôlego extra: o ${tag(r.team)} cravou e ainda está atrás, então joga de novo (outra pessoa dá a dica).`);
      if (res.sudden) lines.push('Empate na chegada: morte súbita! Cada time joga mais uma rodada.');
      if (S.winner) lines.push(`${tag(S.winner)} venceu!`);
    }
    const last = coop() ? S.coop.left <= 0 : !!S.winner;
    return `
      ${scoreBar()}
      <section class="stage reveal">
        ${spectrum(c)}
        ${clueBox()}
        ${M.svg({ target: r.target, pointer: r.pointer, left: c.e, right: c.d })}
        <h2 class="${pts === 4 || res.bonus ? 'hit' : ''}">${pts === 4 || res.bonus ? 'Na mosca!' : pts ? `${pts} ponto${pts > 1 ? 's' : ''}` : 'Passou longe'}</h2>
        ${lines.map((l) => `<p class="hint center">${l}</p>`).join('')}
        <button class="btn btn-go big" data-action="next">${last ? 'Ver o resultado' : 'Próxima rodada'}</button>
      </section>`;
  }

  function endView() {
    let head;
    if (coop()) {
      const rt = P.rating(S.coop.total);
      head = `<p class="kicker">${S.coop.total} pontos</p><h2 class="${rt.win ? 'hit' : ''}">${h(rt.txt)}</h2>`;
    } else head = `<p class="kicker">${TEAM.A.name} ${S.score.A} × ${S.score.B} ${TEAM.B.name}</p><h2>${tag(S.winner)} venceu!</h2>`;
    return `
      <section class="stage reveal">
        ${head}
        <ol class="history">${S.history.map((x) => `<li><span>${h(card(x.card).e)} ⟷ ${h(card(x.card).d)}</span><b>${x.clue ? `“${h(x.clue)}”` : ''}</b><em>${coop() ? '' : `${TEAM[x.team].name} `}${x.pts}${x.side ? ' +1' : ''}</em></li>`).join('')}</ol>
        <button class="btn btn-go big" data-action="again">Jogar de novo</button>
        <button class="btn btn-line" data-action="setup">Mudar o modo</button>
      </section>`;
  }

  const drag = M.bindDrag($app, (a) => {
    if (S.phase !== 'guess') return;
    S.round.pointer = a;
    save();
  });

  function render() {
    const views = { setup: setupView, pass: passView, peek: peekView, guess: guessView, side: sideView, reveal: revealView, end: endView };
    const focused = document.activeElement && document.activeElement.matches && document.activeElement.matches('[data-clue]');
    $app.innerHTML = (views[S.phase] || setupView)();
    document.body.dataset.screen = S.phase;
    if (focused) {
      const el = $app.querySelector('[data-clue]');
      if (el && !el.disabled) el.focus();
    }
    save();
  }

  function start() {
    Object.assign(S, fresh(), { mode: S.mode, adv: S.adv, used: S.used });
    newRound('A');
  }

  document.addEventListener('input', (e) => {
    if (e.target.matches('[data-clue]')) {
      S.clue = e.target.value.slice(0, P.CLUE_MAX);
      save();
    }
  });
  document.addEventListener('change', (e) => {
    if (e.target.matches('[data-adv]')) {
      S.adv = e.target.checked;
      save();
    }
  });
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled || drag.active) return;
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
        S.clue = S.clue.replace(/\s+/g, ' ').trim();
        S.phase = 'guess';
        break;
      case 'lock':
        if (!(await ask('Travar o ponteiro aqui?'))) return;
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
        if (S.phase !== 'end' && S.phase !== 'setup' && !(await ask('Voltar ao início? A partida atual some.'))) return;
        S.phase = 'setup';
        S.round = null;
        break;
      default:
        return;
    }
    window.scrollTo({ top: 0 });
    render();
  });

  render();
})();
