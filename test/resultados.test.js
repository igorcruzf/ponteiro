// Como a partida acabou, para o perfil de cada pessoa (a opção `results` do base.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../game.js');

const teams = { a: 'A', b: 'A', c: 'B' };
const coop = (left, total) => ({ phase: 'end', mode: 'coop', teams: { a: 'A', b: 'A' }, coop: { left, total }, winner: null });

test('em times vence o time; juntos, quem passa dos 15 pontos', () => {
  assert.deepEqual(G.results({ phase: 'end', mode: 'times', teams, winner: 'B' }), { by: { a: 'lost', b: 'lost', c: 'won' } });
  assert.deepEqual(G.results({ phase: 'end', mode: 'times', teams, winner: null }), null);
  assert.deepEqual(G.results({ phase: 'lobby', mode: 'times', teams, winner: 'B' }), null);
  assert.deepEqual(G.results(coop(0, 16)), { by: { a: 'won', b: 'won' } });
  assert.deepEqual(G.results(coop(0, 15)), { by: { a: 'lost', b: 'lost' } });
  assert.deepEqual(G.results(coop(2, 20)), null);
});
