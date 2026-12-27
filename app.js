// Ponteiro — cada um no seu celular. Só quem dá a dica vê o alvo, e a dica é falada em voz alta, na mesa.
// A sala, os toques, o redesenho e as telas iguais em todos os jogos vêm da Igoteca (/base.js).
// O modo de um celular só fica em um-celular.html.
(() => {
  'use strict';

  const P = Ponteiro;
  const CARTAS = PONTEIRO_CARTAS;
  const M = Mostrador;
  const TEAM = { A: { name: 'Coral', cls: 'ta' }, B: { name: 'Turquesa', cls: 'tb' } };

  const { S, $app, h, ask, act, render, isHost, trocaBtn, resumeBox, homeForm, start } = Base.game({
    game: P.definition(CARTAS),
    title: 'Ponteiro',
    live: P.LIVE,
    view: (cur, online) => P.viewFor(cur.state, cur.me, cur.roster, online, CARTAS),
    results: P.results,
    own: () => ({ sel: null }), // a carta tocada por quem dá a dica, antes de mostrar ao time
    end: { ask: 'Encerrar a partida agora? Rodada pela metade não conta.' },
    box: 'card',
    home: homeView,
    rules: M.rules,
    screen: (st) => ({ lobby: lobbyView, card: cardView, guess: guessView, side: sideView, reveal: revealView, end: endView })[st.phase](st),
    notice: noticeView,
    needsMe: (st) => st.canGuess || st.canBet || (st.phase === 'card' && st.isPsychic),
    before(st, moved) {
      if (moved) S.sel = null;
    },
    holding: () => drag.active,
    action: (a, el) => (actions[a] ? actions[a](el) : act(a)),
  });

  // ---------- componentes ----------

  const teamTag = (t) => `<b class="tname ${TEAM[t].cls}">${TEAM[t].name}</b>`;
  const coop = (st) => st.mode === 'coop';
  /** A partida chegou ao resultado? Se não, no fim, é porque alguém encerrou antes. */
  const decided = (st) => (coop(st) ? st.coop.left <= 0 : !!st.winner);

  function scoreBar(st) {
    if (coop(st)) return `<div class="score"><span>Pontos <b>${st.coop.total}</b></span><span>Cartas <b>${st.coop.left}</b></span></div>`;
    const on = st.phase === 'end' ? st.winner : st.round.team;
    return `<div class="score">${P.TEAMS.map((t) => `<span class="${TEAM[t].cls}${on === t ? ' on' : ''}">${TEAM[t].name} <b>${st.score[t]}</b></span>`).join('<i>×</i>')}<em>${st.sudden ? 'morte súbita' : `até&nbsp;${P.GOAL}`}</em></div>`;
  }

  /** Uma tela da partida: o que se lê, o mostrador e os botões, se tiver algum. */
  const play = (st, { title, lead, piece, buttons }) => `
    <section class="painel">
      ${scoreBar(st)}
      <h2>${title}</h2>
      <p class="hint">${lead}</p>
    </section>
    <section class="palco">${piece}</section>
    ${buttons ? `<footer class="dock">${buttons}</footer>` : ''}`;

  /** O mostrador da rodada. O alvo só chega a quem pode ver: quem dá a dica e, na revelação, todo mundo. */
  const dial = ({ round: r }, drag = false) => M.svg({ target: r.target, pointer: r.pointer, left: r.card.e, right: r.card.d, drag });

  // Quem dá a dica sumiu: quem organiza pode pular a vez; se já está ausente ou saiu, qualquer um pode.
  function noticeView(st) {
    if (st.isPsychic || (st.phase !== 'card' && st.phase !== 'guess')) return '';
    const p = st.players.find((x) => x.id === st.round.psychic);
    if (p && !p.away && (p.online || !isHost(st))) return '';
    const what = !p ? 'saiu da sala' : p.away ? 'está ausente' : 'está sem conexão';
    return `<div class="banner"><span>${h(st.round.psychicName)} ${what}.</span> <button class="link" data-action="skip">Pular a vez</button></div>`;
  }

  // ---------- telas ----------

  function homeView() {
    return `
      <header class="hero">
        <p class="kicker">leitura de mente em grupo · 2 pessoas ou mais</p>
        <h1 class="logo">Pon<span>teiro</span></h1>
        ${M.svg({ target: 128, pointer: 121, left: 'Frio', right: 'Quente' })}
        <p class="tagline">Uma dica, dois opostos e um alvo escondido. Leia a mente do seu time e gire o ponteiro até lá.</p>
      </header>
      ${resumeBox()}
      ${homeForm()}
      <a class="alt-mode" href="um-celular.html">Só tem um celular? <b>Jogar passando de mão em mão</b></a>
      ${M.howto()}
      <a class="igoteca-link" href="https://igorcruzf.github.io/">← Mais jogos na <b>Igoteca</b></a>`;
  }

  function lobbyView(st) {
    const host = st.players.find((p) => p.id === st.hostId);
    const here = st.players.filter((p) => !p.away);
    const locked = isHost(st) ? '' : 'disabled';
    let missing = '';
    if (coop(st)) {
      if (here.length < P.MIN_COOP) missing = `Falta ${P.MIN_COOP - here.length}`;
    } else if (P.TEAMS.some((t) => here.filter((p) => p.team === t).length < P.MIN_PER_TEAM)) {
      missing = `Cada time precisa de ${P.MIN_PER_TEAM}`;
    }
    const mode = (id, label) => `<button class="chip" role="radio" aria-checked="${st.mode === id}" data-action="setMode" data-mode="${id}" ${locked}>${label}</button>`;
    const people = (t) => st.players.filter((p) => p.team === t).map((p) => `<li data-pessoa="${h(p.id)}">${h(p.name)}${p.id === st.me ? ' <small>você</small>' : ''}${p.away ? ' <small>ausente</small>' : ''}</li>`).join('') || '<li class="empty">ninguém ainda</li>';
    return `
      <section class="stage lobby">
        <h2>Chame a turma</h2>
        <p class="hint">Quem for jogar entra pelo link ou digita o código. Fechou o app? Abra de novo: volta para a mesma sala.</p>
        <div class="code-tiles" aria-label="Código da sala ${h(st.code.split('').join(' '))}">${st.code.split('').map((c) => `<span>${h(c)}</span>`).join('')}</div>
        <div class="convite"><button class="btn btn-line" data-action="share">Convidar</button>${trocaBtn('btn btn-line')}</div>
        <div class="chips" role="radiogroup" aria-label="Como vão jogar">${mode('times', 'Dois times')}${mode('coop', 'Cooperativo')}</div>
        ${coop(st)
          ? `<p class="hint small">Todo mundo junto, ${P.COOP_CARDS} cartas. O centro vale 3 e dá uma carta extra. Bom para 2 a 5 pessoas.</p><ol class="names">${people('A')}</ol>`
          : `<div class="teams">${P.TEAMS.map((t) => `
              <div class="team ${TEAM[t].cls}">
                <h3>${TEAM[t].name}</h3>
                <ol>${people(t)}</ol>
                ${st.myTeam !== t ? `<button class="btn btn-line small" data-action="team" data-team="${t}" aria-label="Entrar no ${TEAM[t].name}">Entrar</button>` : ''}
              </div>`).join('')}</div>
             ${isHost(st) ? '<button class="link" data-action="shuffleTeams">Sortear os times</button>' : ''}`}
        <label class="switch"><input type="checkbox" data-action="adv" ${st.adv ? 'checked' : ''} ${locked}><span>Incluir cartas avançadas</span></label>
        ${M.howto()}
      </section>
      <footer class="dock">${isHost(st)
        ? `<button class="btn btn-go" data-action="start" ${missing ? 'disabled' : ''}>${missing || 'Começar'}</button>`
        : `<p class="hint center">Esperando ${h(host ? host.name : 'quem organiza')} começar…</p>`}</footer>`;
  }

  function cardView(st) {
    const r = st.round;
    const name = h(r.psychicName);
    if (st.isPsychic) {
      return play(st, {
        title: 'Só você vê o alvo',
        lead: 'Escolha uma carta e pense numa dica que more nesse ponto.',
        piece: M.svg({ target: r.target }),
        buttons: `
          <div class="options">${r.options.map((c) => `<button class="option" data-action="sel" data-i="${c.i}" aria-pressed="${S.sel === c.i}"><span>${h(c.e)}</span><i>⟷</i><span>${h(c.d)}</span></button>`).join('')}</div>
          <button class="btn btn-go" data-action="card" ${S.sel == null ? 'disabled' : ''}>${S.sel == null ? 'Escolha uma carta' : 'Mostrar a carta ao time'}</button>`,
      });
    }
    return play(st, {
      title: `${name}${coop(st) ? '' : ` (${teamTag(r.team)})`} está escolhendo a carta`,
      lead: st.myTeam === r.team ? 'Daqui a pouco é com vocês.' : 'Depois da dica, o outro time gira o ponteiro e vocês apostam.',
      piece: M.svg({ left: '?', right: '?' }),
      buttons: isHost(st) && !noticeView(st) ? `<button class="link" data-action="skip">Pular a vez de ${name}</button>` : '',
    });
  }

  function guessView(st) {
    const r = st.round;
    const name = h(r.psychicName);
    if (st.isPsychic) {
      return play(st, {
        title: 'Fale uma dica em voz alta',
        lead: 'Uma ideia só, sem números nem palavras da carta. Depois, <b>bico fechado</b>: nem uma palavra, nem careta.',
        piece: dial(st),
      });
    }
    if (st.canGuess) {
      return play(st, {
        title: `Escutem a dica de ${name}`,
        lead: 'Arraste o ponteiro até onde a dica aponta. Todo mundo do time vê o ponteiro mexer.',
        piece: dial(st, true),
        buttons: '<button class="btn btn-go" data-action="lock">Travar o ponteiro</button>',
      });
    }
    return play(st, {
      title: `O ${teamTag(r.team)} está girando o ponteiro`,
      lead: `Escutem a dica de ${name}. Dá para palpitar em voz alta… e atrapalhar.`,
      piece: dial(st),
    });
  }

  function sideView(st) {
    const { team, card } = st.round;
    const o = P.other(team);
    if (!st.canBet) {
      return play(st, {
        title: 'Ponteiro travado',
        lead: `O ${teamTag(o)} aposta se o alvo está à esquerda ou à direita.`,
        piece: dial(st),
      });
    }
    return play(st, {
      title: 'O alvo está mais para que lado do ponteiro?',
      lead: `Acertou, 1 ponto para o ${teamTag(o)} (se o ${teamTag(team)} não cravar o centro).`,
      piece: dial(st),
      buttons: `
        <div class="sides" style="--len:${M.longest(card.e, card.d)}">
          <button class="btn btn-side" data-action="side" data-side="esq"><i>←</i><span>${h(card.e)}</span></button>
          <button class="btn btn-side" data-action="side" data-side="dir"><span>${h(card.d)}</span><i>→</i></button>
        </div>`,
    });
  }

  function revealView(st) {
    const { team, side, card, result } = st.round;
    const { pts } = result;
    const hit = pts === 4 || result.bonus;
    const lines = [];
    if (coop(st)) {
      lines.push(result.bonus ? 'Centro! 3 pontos e uma carta extra.' : pts ? `+${pts} para o grupo.` : 'Nenhum ponto nessa.');
    } else {
      lines.push(`${teamTag(team)} ${pts ? `faz <b>${pts}</b>` : 'não pontua'}.`);
      if (pts < 4) lines.push(`${teamTag(P.other(team))} apostou “${h(side === 'esq' ? card.e : card.d)}” e ${result.side ? '<b>acertou:&nbsp;+1</b>' : 'errou'}.`);
      if (result.extra) lines.push(`Fôlego extra: o ${teamTag(team)} cravou e ainda está atrás, então joga de novo.`);
      if (result.sudden) lines.push('Empate na chegada: morte súbita! Cada time joga mais uma rodada.');
      if (st.winner) lines.push(`${teamTag(st.winner)} venceu!`);
    }
    return play(st, {
      title: `<span class="verdict${hit ? ' hit' : ''}">${hit ? 'Na mosca!' : pts ? `${pts} ponto${pts > 1 ? 's' : ''}` : 'Passou longe'}</span>`,
      lead: lines.join(' '),
      piece: dial(st),
      buttons: `<button class="btn btn-go" data-action="next">${decided(st) ? 'Ver o resultado' : 'Próxima rodada'}</button>`,
    });
  }

  function endView(st) {
    const { txt, win } = P.rating(st.coop.total);
    const title = !decided(st) ? 'Partida encerrada' : coop(st) ? `<span class="${win ? 'hit' : ''}">${h(txt)}</span>` : `${teamTag(st.winner)} venceu!`;
    return `
      <section class="stage final">
        ${scoreBar(st)}
        <h2>${title}</h2>
        <ol class="history">${st.history.map((x) => `<li><span>${h(x.card.e)} ⟷ ${h(x.card.d)}</span><em>${coop(st) ? '' : `${TEAM[x.team].name} `}${x.pts}${x.side ? ' +1' : ''}</em></li>`).join('')}</ol>
        ${trocaBtn('btn btn-line')}
      </section>
      <footer class="dock">${isHost(st) ? '<button class="btn btn-go" data-action="lobby">Jogar de novo</button>' : '<p class="hint center">Quem organiza começa outra partida.</p>'}</footer>`;
  }

  // ---------- toques ----------

  const actions = {
    setMode(el) { act('mode', { mode: el.dataset.mode }); },
    team(el) { act('team', { team: el.dataset.team }); },
    adv() {}, // quem responde é o `change`, no fim do arquivo
    sel(el) {
      S.sel = Number(el.dataset.i);
      render();
    },
    card() { act('card', { i: S.sel }); },
    async lock() {
      if (await ask('Travar o ponteiro aqui?', 'Travar')) act('lock');
    },
    side(el) { act('side', { side: el.dataset.side }); },
    async skip() {
      if (await ask('Pular esta vez? Outra pessoa do time dá a dica, com cartas novas.', 'Pular')) act('skip');
    },
  };

  // Arrastar mexe só na agulha. Ao soltar, a posição vai para a sala e todo mundo vê.
  const drag = M.bindDrag($app, (a) => {
    // se a sala recusar (o time já travou, por exemplo), redesenha para a agulha voltar ao lugar certo
    if (!act('move', { pos: a }) || S.pending) render();
  });

  document.addEventListener('change', (e) => {
    if (e.target.dataset.action === 'adv') act('adv', { on: e.target.checked });
  });

  start();
})();
