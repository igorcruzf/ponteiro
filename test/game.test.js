// Ponteiro: regras pelo log de eventos da biblioteca de salas (sem rede).
const test = require('node:test');
const assert = require('node:assert');
const Salas = require('../vendor/salas.js');
const P = require('../game.js');
const CARTAS = require('../cartas.js');

const GAME = P.definition(CARTAS);

function table(names) {
  const events = [];
  let ts = 0;
  let seq = 0;
  const push = (type, by, data) => {
    const ev = { id: `ev${String(++seq).padStart(4, '0')}`, ts: ++ts, by, type, data };
    events.push(ev);
    const d = Salas.derive(GAME, events);
    if (d.rejected.has(ev.id)) {
      events.pop();
      throw new Error(d.rejected.get(ev.id));
    }
    return d;
  };
  const ids = names.map((n) => n.toLowerCase());
  push('$create', ids[0], {});
  ids.forEach((id, i) => push('$join', id, { name: names[i] }));
  const t = {
    ids,
    act: (by, type, data = {}) => push(type, by, type.startsWith('$') ? data : { step: t.st.step, ...data }),
    get d() { return Salas.derive(GAME, events); },
    get st() { return t.d.state; },
    view: (pid) => P.viewFor(t.st, pid, t.d.roster, () => true, CARTAS),
  };
  return t;
}


// joga uma rodada até a revelação: quem dá a dica mostra a 1ª carta, o time põe o ponteiro em `pos`
function play(t, pos, side = 'esq') {
  const r = t.st.round;
  const psy = r.psychic;
  t.act(psy, 'card', { i: r.options[0] });
  const guesser = t.ids.find((id) => t.st.teams[id] === r.team && id !== psy);
  t.act(guesser, 'move', { pos: typeof pos === 'function' ? pos(r.target) : pos });
  t.act(guesser, 'lock');
  if (t.st.phase === 'side') {
    const o = t.ids.find((id) => t.st.teams[id] === P.other(r.team));
    t.act(o, 'side', { side: typeof side === 'function' ? side(r.target) : side });
  }
  return t.st.round;
}

test('pontuação por faixa e aposta de lado', () => {
  assert.equal(P.zone(90, 93.5), 4);
  assert.equal(P.zone(90, 100.5), 3);
  assert.equal(P.zone(90, 72.5), 2);
  assert.equal(P.zone(90, 60), 0);
  assert.equal(P.sideOk(50, 90, 'esq'), true);
  assert.equal(P.sideOk(120, 90, 'esq'), false);
  assert.equal(P.rating(17).win, true);
  assert.equal(P.rating(10).win, false);
});

test('alvo só para quem dá a dica; times, aposta e placar', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  assert.deepEqual(['ana', 'bia', 'caio', 'duda'].map((id) => t.st.teams[id]), ['A', 'B', 'A', 'B']);
  assert.throws(() => t.act('bia', 'start'), /organiza/);
  t.act('ana', 'start');
  const r = t.st.round;
  assert.equal(r.team, 'A');
  const psy = r.psychic;
  const mate = t.ids.find((id) => t.st.teams[id] === 'A' && id !== psy);
  assert.ok(t.view(psy).round.target != null);
  assert.equal(t.view(mate).round.target, null);
  assert.equal(t.view(mate).round.options, null);
  assert.equal(t.view(psy).round.options.length, 2);
  assert.throws(() => t.act(mate, 'card', { i: r.options[0] }), /dica/);
  assert.throws(() => t.act(psy, 'card', { i: CARTAS.length }), /inválida/);
  assert.equal(t.view('bia').round.card, null);
  t.act(psy, 'card', { i: r.options[1] });
  assert.equal(t.st.phase, 'guess', 'a dica é falada: mostrar a carta já passa a vez para o time');
  assert.equal(t.view('bia').round.card.e, CARTAS[r.options[1]].e);
  assert.equal(t.view(psy).round.target, r.target);
  assert.equal(t.view(mate).round.target, null);
  assert.throws(() => t.act(psy, 'card', { i: r.options[0] }), /Agora não/);
  assert.throws(() => t.act('bia', 'move', { pos: 30 }), /time da vez/);
  assert.throws(() => t.act(psy, 'move', { pos: 30 }), /time da vez/);
  const pos = r.target > 90 ? r.target - 8 : r.target + 8; // 3 pontos
  t.act(mate, 'move', { pos });
  t.act(mate, 'lock');
  assert.equal(t.st.phase, 'side');
  assert.throws(() => t.act(mate, 'side', { side: 'esq' }), /outro time/);
  const right = r.target < pos ? 'esq' : 'dir';
  t.act('bia', 'side', { side: right });
  assert.equal(t.st.phase, 'reveal');
  assert.deepEqual(t.st.score, { A: 3, B: 2 });
  assert.ok(t.view(mate).round.target != null, 'alvo aparece na revelação');
  t.act('caio', 'next');
  assert.equal(t.st.round.team, 'B');
});

test('fôlego extra: 4 pontos e ainda atrás joga de novo', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start');
  play(t, (x) => (x > 90 ? x - 40 : x + 40)); // A erra
  t.act('ana', 'next');
  play(t, (x) => x); // B acerta o centro: 4
  assert.deepEqual(t.st.score, { A: 0, B: 5 });
  t.act('ana', 'next');
  const first = t.st.round.psychic;
  play(t, (x) => x); // A: 4 e ainda atrás (4 x 5)
  assert.equal(t.st.round.result.extra, true);
  t.act('ana', 'next');
  assert.equal(t.st.round.team, 'A');
  assert.notEqual(t.st.round.psychic, first, 'outra pessoa dá a dica');
});

// ponteiro a `off` graus do alvo, sempre para dentro do mostrador; aposta certa ou errada
const at = (off) => (x) => (x > 90 ? x - off : x + off);
const bet = (ok) => (x) => ((x > 90) === ok ? 'dir' : 'esq');

test('vitória em 10 e morte súbita no empate', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start');
  // [pontos do time da vez, aposta do outro time certa?]  A começa com 0, B com 1
  const plan = [[4, false], [4, false], [4, false], [4, false], [2, true]];
  const off = { 4: 0, 3: 7, 2: 14 };
  for (const [pts, ok] of plan) {
    play(t, at(off[pts]), bet(ok));
    t.act('ana', 'next');
  }
  // A 4+4+2 = 10; B 1+4+4+1 = 10: empate, morte súbita
  assert.deepEqual(t.d.state.history.map((h) => h.pts), [4, 4, 4, 4, 2]);
  assert.equal(t.st.phase, 'card');
  assert.equal(t.st.winner, null);
  assert.ok(t.st.sudden);
  assert.equal(t.st.round.team, 'B');
  play(t, at(0), bet(false)); // B: 4
  t.act('ana', 'next');
  assert.equal(t.st.round.team, 'A', 'sem fôlego extra na morte súbita');
  play(t, at(14), bet(false)); // A: 2
  assert.equal(t.st.winner, 'B');
  t.act('ana', 'next');
  assert.equal(t.st.phase, 'end');
  t.act('ana', 'lobby');
  assert.equal(t.st.phase, 'lobby');
});

test('modo cooperativo: 7 cartas, centro vale 3 e dá carta extra', () => {
  const t = table(['Ana', 'Bia', 'Caio']);
  t.act('ana', 'mode', { mode: 'coop' });
  assert.ok(t.ids.every((id) => t.st.teams[id] === 'A'));
  t.act('ana', 'start');
  play(t, (x) => x);
  assert.equal(t.st.phase, 'reveal', 'sem aposta de lado no cooperativo');
  assert.equal(t.st.coop.total, 3);
  assert.equal(t.st.coop.left, 7);
  let guard = 0;
  while (t.st.phase !== 'end' && guard++ < 20) {
    if (t.st.phase === 'reveal') t.act('bia', 'next');
    else play(t, (x) => (x > 90 ? x - 60 : x + 60));
  }
  assert.equal(t.st.phase, 'end');
  assert.equal(t.st.coop.left, 0);
  assert.equal(t.st.history.length, 8);
});

test('quem dá a dica sai antes de escolher: nova rodada do mesmo time; cartas sem repetir; versão segue as cartas', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda', 'Eva']);
  t.act('ana', 'start');
  const psy = t.st.round.psychic;
  const opts = t.st.round.options;
  t.act(psy, '$leave', { player: psy });
  assert.equal(t.st.phase, 'card');
  assert.equal(t.st.round.team, 'A');
  assert.notEqual(t.st.round.psychic, psy);
  assert.ok(!t.st.round.options.some((i) => opts.includes(i)));

  const used = [];
  const seen = new Set();
  const tiny = [{ e: 'a' }, { e: 'b' }, { e: 'c' }, { e: 'd', adv: true }];
  for (const i of P.drawCards(tiny, false, used, () => 0, 3)) seen.add(i);
  assert.deepEqual([...seen].sort(), [0, 1, 2]);
  assert.equal(P.drawCards(tiny, false, used, () => 0, 2).length, 2, 'recomeça quando acaba');
  assert.equal(P.definition([...CARTAS]).version, GAME.version);
  assert.notEqual(P.definition(CARTAS.slice(1)).version, GAME.version);
});

test('revisão: divisa exata; o time da vez inteiro sai e a partida segue com quem ficou', () => {
  // divisa exata conta a faixa melhor, mesmo com erro de ponto flutuante
  assert.equal(P.zone(10.3, 6.8), 4);
  assert.equal(P.zone(100, 89.5), 3);
  assert.equal(P.zone(100, 117.5), 2);

  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start');
  const r = t.st.round;
  t.act(r.psychic, 'card', { i: r.options[1] });

  // o time da vez inteiro sai no meio: quem sobrou chuta, aposta e a próxima rodada vai para eles
  const team = r.team;
  const rivals = t.ids.filter((id) => t.st.teams[id] === P.other(team));
  for (const id of t.ids.filter((x) => t.st.teams[x] === team)) t.act(id, '$leave', { player: id });
  assert.equal(t.view(rivals[0]).canGuess, true);
  t.act(rivals[0], 'move', { pos: 40 });
  t.act(rivals[0], 'lock');
  assert.equal(t.st.phase, 'side');
  t.act(rivals[1], 'side', { side: 'dir' });
  t.act(rivals[0], 'next');
  assert.equal(t.st.phase, 'card');
  assert.equal(t.st.round.team, P.other(team), 'a vez não passou para o time que ficou');
  assert.ok(rivals.includes(t.st.round.psychic));
});

// leva a mesa até uma fase da rodada, com quem é da vez escolhendo, travando e apostando
function reach(t, phase) {
  const r = t.st.round;
  const of = (team) => t.ids.find((id) => t.st.teams[id] === team && id !== r.psychic);
  if (phase !== 'card') t.act(r.psychic, 'card', { i: r.options[0] });
  if (phase === 'side' || phase === 'reveal') t.act(of(r.team), 'lock');
  if (phase === 'reveal') t.act(of(P.other(r.team)), 'side', { side: 'esq' });
  assert.equal(t.st.phase, phase);
}

test('quem organiza encerra em qualquer fase: vale o placar até ali, sem vencedor', () => {
  for (const phase of P.LIVE) {
    const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
    assert.throws(() => t.act('ana', 'finish'), /Não tem partida/);
    t.act('ana', 'start');
    play(t, at(0)); // 4 para o primeiro time
    t.act('ana', 'next');
    reach(t, phase);
    const { score } = t.st;
    assert.throws(() => t.act('bia', 'finish'), /Só quem organiza/);
    assert.throws(() => t.act('ana', 'lobby'), /Agora não/);
    t.act('ana', 'finish');
    assert.equal(t.st.phase, 'end');
    assert.deepEqual(t.st.score, score);
    assert.equal(t.st.winner, null);
    assert.equal(t.st.history.length, phase === 'reveal' ? 2 : 1, 'só conta a rodada que já foi revelada');
    assert.equal(t.view('bia').round, null);
    assert.throws(() => t.act('ana', 'finish'), /Não tem partida/);
    t.act('ana', 'lobby');
    assert.equal(t.st.phase, 'lobby');
  }
});

test('pular a vez, na escolha e no palpite: quem organiza sempre, os outros só se quem dá a dica sumiu', () => {
  for (const phase of ['card', 'guess']) {
    const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
    t.act('ana', 'start');
    reach(t, phase);
    const first = t.st.round;
    assert.throws(() => t.act('bia', 'skip'), /Só quem organiza/);
    t.act('ana', 'skip');
    assert.equal(t.st.phase, 'card');
    assert.equal(t.st.round.team, first.team);
    assert.notEqual(t.st.round.psychic, first.psychic);
    assert.ok(!t.st.round.options.some((i) => first.options.includes(i)));

    reach(t, phase);
    const { psychic } = t.st.round;
    t.act(psychic, '$away', { player: psychic });
    t.act('bia', 'skip');
    assert.equal(t.st.phase, 'card');
    assert.notEqual(t.st.round.psychic, psychic);
  }
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start');
  reach(t, 'side');
  assert.throws(() => t.act('ana', 'skip'), /Agora não/);
});

test('quem dá a dica sai no meio do palpite: a rodada segue, e qualquer um pode pular', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda', 'Eva', 'Fábio']);
  t.act('ana', 'start');
  reach(t, 'guess');
  const { psychic, team, target } = t.st.round;
  const mate = t.ids.find((id) => t.st.teams[id] === team && id !== psychic);
  t.act(psychic, '$leave', { player: psychic });
  assert.equal(t.st.phase, 'guess');
  assert.equal(t.st.round.target, target);
  assert.equal(t.view(mate).canGuess, true);
  t.act(mate, 'move', { pos: 40 });
  t.act('bia', 'skip');
  assert.equal(t.st.phase, 'card');
  assert.equal(t.st.round.team, team);
});

test('revezamento: ninguém dá a dica duas vezes seguidas quando alguém some', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda', 'Eva', 'Fábio']);
  t.act('ana', 'start');
  const team = t.st.round.team;
  const seen = [];
  for (let i = 0; i < 4; i++) {
    const r = t.st.round;
    if (r.team === team) seen.push(r.psychic);
    if (i === 1) {
      const mate = t.ids.find((id) => t.st.teams[id] === team && id !== r.psychic && !seen.includes(id));
      if (mate) t.act(mate, '$away', { player: mate });
    }
    play(t, (x) => x + 20);
    t.act(t.ids[0], 'next');
  }
  for (let i = 1; i < seen.length; i++) assert.notEqual(seen[i], seen[i - 1]);
});
