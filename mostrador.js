// Ponteiro — o que os dois modos têm igual: o mostrador em SVG (meia-lua de 0 a 180) com a carta embaixo,
// o arrastar do ponteiro e o "Como se joga".
(function (root) {
  'use strict';

  const W = 400;
  const H = 222;
  const CX = 200;
  const CY = 198; // a base da meia-lua. Dela para baixo só tem a metade do botão do meio, que a carta cobre
  const R = 186;
  const BANDS = [[17.5, 2, 'b2'], [10.5, 3, 'b3'], [3.5, 4, 'b4']];

  const pt = (a, r = R) => {
    const t = Math.PI - (a * Math.PI) / 180;
    return [CX + r * Math.cos(t), CY - r * Math.sin(t)];
  };
  const f = (n) => n.toFixed(1);
  function wedge(a1, a2, r = R) {
    const lo = Math.max(0, a1);
    const hi = Math.min(180, a2);
    if (hi <= lo) return '';
    const [x1, y1] = pt(lo, r);
    const [x2, y2] = pt(hi, r);
    return `M${CX} ${CY}L${f(x1)} ${f(y1)}A${r} ${r} 0 0 1 ${f(x2)} ${f(y2)}Z`;
  }

  /** A maior palavra dos dois extremos. No style.css, --len decide o tamanho da letra deles. */
  const longest = (left, right) => Math.max(...`${left} ${right}`.split(' ').map((w) => w.length));

  /** opts: { target (sem ele, a tampa fica fechada), pointer, drag (pode arrastar), left, right (os extremos da carta) } */
  function svg({ target, pointer, drag, left, right }) {
    const cover = target == null;
    const ticks = [];
    for (let a = 0; a <= 180; a += 7.5) {
      const big = a % 45 === 0;
      const [x1, y1] = pt(a, R - 4);
      const [x2, y2] = pt(a, R - (big ? 20 : 12));
      ticks.push(`<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" class="tick${big ? ' big' : ''}"/>`);
    }
    const bands = cover
      ? ''
      : BANDS.map(([w, n, cls]) => `<path class="band ${cls}" d="${wedge(target - w, target + w)}"/>`).join('') +
        [[0, 4], [7, 3], [14, 2]]
          .flatMap(([off, n]) => (off ? [[target - off, n], [target + off, n]] : [[target, n]]))
          .filter(([a]) => a >= 3 && a <= 177)
          .map(([a, n]) => {
            const [x, y] = pt(a, R - 30);
            return `<text x="${f(x)}" y="${f(y)}" class="band-n">${n}</text>`;
          })
          .join('');
    const [px, py] = pt(pointer == null ? 90 : pointer, R - 16);
    const needle = pointer == null ? '' : `<g class="needle" data-needle><line x1="${CX}" y1="${CY}" x2="${f(px)}" y2="${f(py)}"/><circle cx="${f(px)}" cy="${f(py)}" r="9"/></g>`;
    return `
      <div class="dial${drag ? ' can-drag' : ''}${cover ? ' is-covered' : ' is-open'}${left ? ' has-ends' : ''}" ${drag ? 'data-dial' : ''}>
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${cover ? 'Mostrador com o alvo escondido' : 'Mostrador com o alvo à mostra'}">
          <path class="face" d="${wedge(0, 180, R + 10)}"/>
          <path class="face-in" d="${wedge(0, 180)}"/>
          ${bands}
          ${cover ? `<path class="cover" d="${wedge(0, 180, R - 2)}"/>` : ''}
          ${ticks.join('')}
          ${needle}
          <circle class="hub" cx="${CX}" cy="${CY}" r="22"/>
        </svg>
        ${left ? `<div class="ends" style="--len:${longest(left, right)}"><span>${Base.h(left)}</span><span>${Base.h(right)}</span></div>` : ''}
      </div>`;
  }

  /** As regras: na tela inicial, na sala de espera e no meio da partida (aba "Mesa", ou "Regras" num celular só). */
  const rules = () => `
      <ol>
        <li>Cada carta tem dois extremos, tipo <b>Quente ⟷ Frio</b>. O app esconde um alvo em algum ponto do mostrador.</li>
        <li>Só quem dá a dica vê onde o alvo caiu. Escolhe uma de duas cartas e fala uma dica que mora naquele ponto: alvo um pouco para o “Quente”? <b>“Café”</b>.</li>
        <li>O resto do time conversa e gira o ponteiro. Quem deu a dica fica quieto.</li>
        <li>O outro time aposta: o alvo está à <b>esquerda</b> ou à <b>direita</b> do ponteiro? Acertou, 1 ponto. Se o ponteiro parou bem no centro do alvo, a aposta não vale.</li>
        <li>Revela: centro vale 4, perto 3, raspando 2. Fez 4 e ainda está atrás? Joga de novo. Primeiro a 10 vence.</li>
        <li>Dicas: uma ideia só, nada de números, nada de palavras da carta. Coisas que existem (pode ser de ficção).</li>
      </ol>
      <p><b>Todo mundo junto?</b> No cooperativo são 7 cartas, e ninguém aposta. O centro vale 3 e dá uma carta a mais. Com 16 pontos, vocês vencem.</p>`;
  const howto = () => `<details class="howto"><summary>Como se joga</summary>${rules()}</details>`;

  /** Ângulo (0 a 180) do ponto tocado no SVG. */
  function angleAt(svgEl, e) {
    const box = svgEl.getBoundingClientRect();
    const k = W / box.width;
    const x = (e.clientX - box.left) * k;
    const y = (e.clientY - box.top) * k;
    const dx = x - CX;
    const dy = CY - y;
    if (dy < 0) return dx < 0 ? 0 : 180;
    const a = 180 - (Math.atan2(dy, dx) * 180) / Math.PI;
    return Math.max(0, Math.min(180, Math.round(a * 10) / 10));
  }
  function setNeedle(dialEl, a) {
    const [x, y] = pt(a, R - 16);
    const g = dialEl.querySelector('[data-needle]');
    g.querySelector('line').setAttribute('x2', f(x));
    g.querySelector('line').setAttribute('y2', f(y));
    g.querySelector('circle').setAttribute('cx', f(x));
    g.querySelector('circle').setAttribute('cy', f(y));
  }

  /**
   * Liga o arrastar em `rootEl` (delegação): `onMove(a)` durante, `onDrop(a)` ao soltar.
   * Devolve um objeto com `active` (true enquanto alguém arrasta).
   */
  function bindDrag(rootEl, onDrop, onMove) {
    const state = { active: false };
    let el = null;
    let last = null;
    rootEl.addEventListener('pointerdown', (e) => {
      const d = e.target.closest('[data-dial]');
      // só o desenho do mostrador começa o arrasto: tocar nos nomes dos extremos não mexe no ponteiro
      if (!d || !e.target.closest('svg')) return;
      e.preventDefault();
      el = d;
      state.active = true;
      d.setPointerCapture?.(e.pointerId);
      last = angleAt(d.querySelector('svg'), e);
      setNeedle(d, last);
      onMove && onMove(last);
    });
    rootEl.addEventListener('pointermove', (e) => {
      if (!state.active || !el) return;
      last = angleAt(el.querySelector('svg'), e);
      setNeedle(el, last);
      onMove && onMove(last);
    });
    const end = () => {
      if (!state.active) return;
      state.active = false;
      el = null;
      if (last != null) onDrop(last);
    };
    rootEl.addEventListener('pointerup', end);
    rootEl.addEventListener('pointercancel', end);
    return state;
  }

  root.Mostrador = { svg, longest, bindDrag, rules, howto };
})(typeof window !== 'undefined' ? window : globalThis);
