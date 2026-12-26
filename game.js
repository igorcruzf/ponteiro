// Ponteiro — regras. Uma carta tem dois extremos opostos (Quente ↔ Frio). Um alvo escondido cai num
// ponto do mostrador; só quem dá a dica (o "sintonizador") vê onde. Ele fala uma dica que mora naquele
// ponto do espectro e o próprio time gira o ponteiro. O outro time aposta se o alvo está à esquerda
// ou à direita. Quanto mais perto do centro do alvo, mais pontos. A dica é dita em voz alta, na mesa:
// as regras não sabem qual foi e não esperam por ela.
//
// Mostrador de 0 (extremo esquerdo) a 180 (extremo direito). `definition` é a versão em sala
// (vendor/salas.js): um log de eventos que todo celular aplica igual; toda ação leva `step`.
// `zone`, `sideOk`, `rating` e `drawCards` servem também ao modo de um celular só.
(function (root) {
  'use strict';

  const TEAMS = ['A', 'B'];
  const MIN_PER_TEAM = 2;
  const MIN_COOP = 2;
  const GOAL = 10;
  const COOP_CARDS = 7;
  const RULES = 3;
  /** As fases da partida. Fora delas, a sala está na espera (`lobby`) ou no fim (`end`). */
  const LIVE = ['card', 'guess', 'side', 'reveal'];
  /** Meia-largura de cada faixa do alvo, em graus: centro (4), meio (3), borda (2). */
  const BANDS = [3.5, 10.5, 17.5];

  class GameError extends Error {}
  const fail = (msg) => {
    throw new GameError(msg);
  };
  const other = (t) => (t === 'A' ? 'B' : 'A');

  /** Pontos pela distância entre alvo e ponteiro: 4, 3, 2 ou 0 (na divisa, vale a faixa melhor). */
  function zone(target, pointer) {
    // em décimos de grau, para a divisa não cair na faixa errada por erro de ponto flutuante
    const d = Math.round(Math.abs(target - pointer) * 10);
    const [b4, b3, b2] = BANDS.map((b) => Math.round(b * 10));
    return d <= b4 ? 4 : d <= b3 ? 3 : d <= b2 ? 2 : 0;
  }
  /** A aposta do outro time acertou? 'esq' = alvo mais para o extremo esquerdo que o ponteiro. */
  function sideOk(target, pointer, side) {
    if (target === pointer) return false;
    return side === (target < pointer ? 'esq' : 'dir');
  }
  const herePlayer = (roster, id) => {
    const p = roster.get(id);
    return !!p && !p.left && !p.away;
  };
  const presentIn = (st, roster, t) => roster.active().map((p) => p.id).filter((id) => st.teams[id] === t && herePlayer(roster, id));
  /** Pode mexer e travar o ponteiro? O time da vez (menos quem deu a dica); sem ninguém dele presente, qualquer outro. */
  function canGuess(st, roster, pid) {
    const r = st.round;
    if (!r || pid === r.psychic) return false;
    if (st.mode === 'coop' || st.teams[pid] === r.team) return true;
    return !presentIn(st, roster, r.team).some((id) => id !== r.psychic);
  }
  /** Pode apostar o lado? O outro time; sem ninguém dele presente, qualquer um menos quem deu a dica. */
  function canBet(st, roster, pid) {
    const r = st.round;
    if (!r) return false;
    const o = other(r.team);
    if (st.teams[pid] === o) return true;
    return pid !== r.psychic && !presentIn(st, roster, o).length;
  }
  /** Frase do modo cooperativo pela pontuação final. */
  function rating(total) {
    const T = [
      [3, 'Estão todos acordados? Certeza?'],
      [6, 'Respirem fundo e tentem de novo!'],
      [9, 'Que tal uma recalibrada?'],
      [12, 'Nada mal! Nada incrível, mas nada mal.'],
      [15, 'Quase lá!'],
      [18, 'Vocês venceram!'],
      [21, 'Mesma frequência, hein?'],
      [24, 'Temos telepatas na mesa!'],
    ];
    for (const [max, txt] of T) if (total <= max) return { txt, win: total >= 16 };
    return { txt: 'Isso foi leitura de mente. 🤯', win: true };
  }
  /** Sorteia `n` cartas diferentes que ainda não saíram (recomeça quando o baralho acaba). */
  function drawCards(cards, adv, used, randomInt, n = 2) {
    const ok = (i) => adv || !cards[i].adv;
    let free = cards.map((_, i) => i).filter((i) => ok(i) && !used.includes(i));
    if (free.length < n) {
      for (let k = used.length - 1; k >= 0; k--) if (ok(used[k])) used.splice(k, 1);
      free = cards.map((_, i) => i).filter(ok);
    }
    const out = [];
    while (out.length < n && free.length) out.push(free.splice(randomInt(free.length), 1)[0]);
    used.push(...out);
    return out;
  }
  /** Um número que muda quando a lista de cartas muda. */
  function bankPrint(cards) {
    const s = JSON.stringify(cards);
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h % 100000;
  }

  function definition(CARDS) {
    const next = (st, phase) => {
      st.phase = phase;
      st.step += 1;
    };
    const here = (ctx, id) => {
      const p = ctx.roster.get(id);
      return !!p && !p.left && !p.away;
    };
    const gone = (ctx, id) => !ctx.roster.get(id) || ctx.roster.get(id).left;
    const members = (st, ctx, t) => ctx.roster.active().map((p) => p.id).filter((id) => st.teams[id] === t);
    const present = (st, ctx, t) => members(st, ctx, t).filter((id) => here(ctx, id));
    const hostId = (ctx) => ctx.roster.host()?.id;

    function seat(st, ctx, id) {
      if (st.mode === 'coop') return (st.teams[id] = 'A');
      const a = members(st, ctx, 'A').length;
      const b = members(st, ctx, 'B').length;
      st.teams[id] = a <= b ? 'A' : 'B';
    }

    function newRound(st, ctx, team) {
      // time inteiro fora (saiu ou ausente) e o outro tem gente: a vez passa para o outro, senão a sala trava
      if (st.mode !== 'coop' && !present(st, ctx, team).length && present(st, ctx, other(team)).length) team = other(team);
      // revezamento pela ordem fixa do time, pulando quem não está: ninguém dá a dica duas vezes seguidas
      const list = members(st, ctx, team);
      const k = st.psyTurn[team] || 0;
      let psychic = list.length ? list[k % list.length] : null;
      let used = 1;
      for (let i = 0; i < list.length; i++) {
        if (here(ctx, list[(k + i) % list.length])) {
          psychic = list[(k + i) % list.length];
          used = i + 1;
          break;
        }
      }
      st.psyTurn[team] = k + used;
      st.round = {
        team,
        psychic,
        options: drawCards(CARDS, st.adv, st.used, ctx.randomInt),
        card: null,
        target: 10 + ctx.randomInt(1601) / 10,
        pointer: 90,
        side: null,
        result: null,
      };
      next(st, 'card');
    }

    /** O ponteiro está travado: conta os pontos e mostra o alvo. */
    function reveal(st) {
      const r = st.round;
      const pts = zone(r.target, r.pointer);
      if (st.mode === 'coop') {
        const got = pts === 4 ? 3 : pts;
        st.coop.total += got;
        st.coop.left -= 1;
        if (pts === 4) st.coop.left += 1;
        r.result = { pts: got, bonus: pts === 4, side: null };
        st.history.push({ card: r.card, team: r.team, pts: got });
        return next(st, 'reveal');
      }
      const t = r.team;
      const o = other(t);
      const sidePt = pts < 4 && r.side && sideOk(r.target, r.pointer, r.side) ? 1 : 0;
      st.score[t] += pts;
      st.score[o] += sidePt;
      const extra = !st.sudden && pts === 4 && st.score[t] < st.score[o];
      r.result = { pts, side: sidePt, extra };
      st.history.push({ card: r.card, team: t, pts, side: sidePt });
      if (st.sudden) {
        st.sudden.left -= 1;
        if (st.sudden.left === 0) {
          if (st.score.A !== st.score.B) st.winner = st.score.A > st.score.B ? 'A' : 'B';
          else st.sudden.left = 2;
        }
      } else if (Math.max(st.score.A, st.score.B) >= GOAL) {
        if (st.score.A !== st.score.B) st.winner = st.score.A > st.score.B ? 'A' : 'B';
        else st.sudden = { left: 2 };
      }
      r.result.sudden = !!st.sudden && !st.winner;
      next(st, 'reveal');
    }

    return {
      id: 'ponteiro',
      // suba RULES quando mudar o resultado de algum evento (celulares com versões diferentes
      // divergiriam). Mudar as cartas também muda a versão, sozinho.
      version: RULES * 100000 + bankPrint(CARDS),
      // sem maxPlayers: entra quem quiser

      setup() {
        return {
          phase: 'lobby',
          step: 0,
          mode: 'times',
          adv: true,
          teams: {},
          score: { A: 0, B: 1 },
          cur: 'A',
          psyTurn: { A: 0, B: 0 },
          used: [],
          round: null,
          history: [],
          sudden: null,
          winner: null,
          coop: { left: COOP_CARDS, total: 0 },
        };
      },

      apply(st, ev, ctx) {
        const pid = ev.by;
        const d = ev.data || {};
        switch (ev.type) {
          case '$join':
            if (!st.teams[pid]) seat(st, ctx, pid);
            return;
          case '$rename':
          case '$back':
          case '$away':
            return;
          case '$leave': {
            const id = d.player;
            delete st.teams[id];
            if (st.phase === 'card' && st.round.psychic === id) newRound(st, ctx, st.round.team);
            return;
          }
        }
        if (d.step !== st.step) fail('Essa fase já passou.');
        const host = pid === hostId(ctx);
        const r = st.round;
        const myTeam = st.teams[pid];
        switch (ev.type) {
          case 'mode': {
            if (!host) fail('Só quem organiza muda o modo.');
            if (st.phase !== 'lobby') fail('Agora não.');
            if (d.mode !== 'times' && d.mode !== 'coop') fail('Modo inválido.');
            st.mode = d.mode;
            const ids = ctx.roster.active().map((p) => p.id);
            if (d.mode === 'coop') ids.forEach((id) => (st.teams[id] = 'A'));
            else ids.forEach((id, i) => (st.teams[id] = i % 2 ? 'B' : 'A'));
            return;
          }
          case 'adv': {
            if (!host) fail('Só quem organiza.');
            if (st.phase !== 'lobby') fail('Agora não.');
            st.adv = !!d.on;
            return;
          }
          case 'team': {
            if (st.phase !== 'lobby' || st.mode !== 'times') fail('Agora não.');
            if (!TEAMS.includes(d.team)) fail('Time inválido.');
            st.teams[pid] = d.team;
            return;
          }
          case 'shuffleTeams': {
            if (!host) fail('Só quem organiza.');
            if (st.phase !== 'lobby' || st.mode !== 'times') fail('Agora não.');
            const ids = ctx.shuffle(ctx.roster.active().map((p) => p.id));
            ids.forEach((id, i) => (st.teams[id] = i % 2 ? 'B' : 'A'));
            return;
          }
          case 'start': {
            if (!host) fail('Só quem organiza começa.');
            if (st.phase !== 'lobby') fail('O jogo já começou.');
            if (st.mode === 'times') {
              for (const t of TEAMS) if (present(st, ctx, t).length < MIN_PER_TEAM) fail(`Cada time precisa de pelo menos ${MIN_PER_TEAM} pessoas.`);
            } else if (present(st, ctx, 'A').length < MIN_COOP) fail(`Precisa de pelo menos ${MIN_COOP} pessoas.`);
            st.score = { A: 0, B: 1 };
            st.coop = { left: COOP_CARDS, total: 0 };
            st.psyTurn = { A: 0, B: 0 };
            st.history = [];
            st.sudden = null;
            st.winner = null;
            st.cur = 'A';
            return newRound(st, ctx, 'A');
          }
          case 'card': {
            if (st.phase !== 'card') fail('Agora não.');
            if (pid !== r.psychic) fail('Quem dá a dica escolhe a carta.');
            if (!r.options.includes(d.i)) fail('Carta inválida.');
            r.card = d.i;
            return next(st, 'guess');
          }
          case 'skip': {
            if (st.phase !== 'card' && st.phase !== 'guess') fail('Agora não.');
            if (!host && here(ctx, r.psychic)) fail('Só quem organiza pula a vez.');
            return newRound(st, ctx, r.team);
          }
          case 'move': {
            if (st.phase !== 'guess') fail('Agora não.');
            if (!canGuess(st, ctx.roster, pid)) fail('Só o time da vez mexe no ponteiro.');
            const p = Number(d.pos);
            if (!Number.isFinite(p) || p < 0 || p > 180) fail('Posição inválida.');
            r.pointer = Math.round(p * 10) / 10;
            return;
          }
          case 'lock': {
            if (st.phase !== 'guess') fail('Agora não.');
            if (!canGuess(st, ctx.roster, pid)) fail('Só o time da vez trava o ponteiro.');
            if (st.mode === 'coop') return reveal(st);
            return next(st, 'side');
          }
          case 'side': {
            if (st.phase !== 'side') fail('Agora não.');
            if (!canBet(st, ctx.roster, pid)) fail('Quem aposta é o outro time.');
            if (d.side !== 'esq' && d.side !== 'dir') fail('Escolha esquerda ou direita.');
            r.side = d.side;
            return reveal(st);
          }
          case 'next': {
            if (st.phase !== 'reveal') fail('Agora não.');
            if (st.mode === 'coop') {
              if (st.coop.left <= 0) return next(st, 'end');
              return newRound(st, ctx, 'A');
            }
            if (st.winner) return next(st, 'end');
            const team = r.result.extra ? r.team : other(r.team);
            st.cur = team;
            return newRound(st, ctx, team);
          }
          case 'finish': {
            // Encerrar antes: vale o placar até aqui, e a rodada em andamento não conta.
            if (!host) fail('Só quem organiza a sala encerra a partida.');
            if (!LIVE.includes(st.phase)) fail('Não tem partida rolando.');
            st.round = null;
            return next(st, 'end');
          }
          case 'lobby': {
            if (!host) fail('Só quem organiza.');
            if (st.phase !== 'end') fail('Agora não.');
            st.round = null;
            return next(st, 'lobby');
          }
          default:
            fail('Ação desconhecida.');
        }
      },
    };
  }

  /** Em times, vence o time. Todo mundo junto, vence quem passa dos 15 pontos (a frase do fim diz). Encerrada antes, não conta. */
  function results(st) {
    if (st.phase !== 'end') return null;
    const all = Object.keys(st.teams);
    if (st.mode === 'coop') {
      if (st.coop.left > 0) return null;
      const won = rating(st.coop.total).win;
      return { by: Object.fromEntries(all.map((id) => [id, won ? 'won' : 'lost'])) };
    }
    return st.winner ? { by: Object.fromEntries(all.map((id) => [id, st.teams[id] === st.winner ? 'won' : 'lost'])) } : null;
  }

  /** O que cada celular vê: o alvo só para quem dá a dica (e para todo mundo na revelação). */
  function viewFor(st, pid, roster, isOnline, CARDS) {
    const host = roster.host();
    const r = st.round;
    const open = st.phase === 'reveal' || st.phase === 'end';
    const psy = !!r && r.psychic === pid;
    const card = (i) => (i == null ? null : { e: CARDS[i].e, d: CARDS[i].d, adv: !!CARDS[i].adv });
    return {
      me: pid,
      hostId: host ? host.id : null,
      phase: st.phase,
      step: st.step,
      mode: st.mode,
      adv: st.adv,
      myTeam: st.teams[pid] || null,
      players: roster.active().map((p) => ({ id: p.id, name: p.name, away: p.away, online: isOnline(p.id), team: st.teams[p.id] || null })),
      score: st.score,
      coop: st.coop,
      sudden: !!st.sudden,
      winner: st.winner,
      history: st.history.map((x) => ({ ...x, card: card(x.card) })),
      round: r
        ? {
            team: r.team,
            psychic: r.psychic,
            psychicName: r.psychic && roster.get(r.psychic) ? roster.get(r.psychic).name : 'Alguém',
            options: psy && st.phase === 'card' ? r.options.map((i) => ({ i, ...card(i) })) : null,
            card: card(r.card), // null enquanto quem dá a dica escolhe
            target: psy || open ? r.target : null,
            pointer: r.pointer,
            side: r.side,
            result: open ? r.result : null,
          }
        : null,
      isPsychic: psy,
      canGuess: !!r && st.phase === 'guess' && canGuess(st, roster, pid),
      canBet: !!r && st.phase === 'side' && canBet(st, roster, pid),
    };
  }

  const api = { definition, results, canGuess, canBet, viewFor, zone, sideOk, rating, drawCards, other, TEAMS, LIVE, MIN_PER_TEAM, MIN_COOP, GOAL, COOP_CARDS, BANDS, GameError };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Ponteiro = api;
})(typeof window !== 'undefined' ? window : globalThis);
