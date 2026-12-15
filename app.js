// Ponteiro — cada um no seu celular. A sala é compartilhada (vendor/salas.js); só quem dá a dica vê
// o alvo. O modo de um celular só fica em um-celular.html.
(() => {
  'use strict';

  const P = Ponteiro;
  const CARTAS = PONTEIRO_CARTAS;
  const M = Mostrador;
  const $app = document.getElementById('app');
  const $toast = document.getElementById('toast');
  const params = new URLSearchParams(location.search);
  const TEAM = { A: { name: 'Coral', cls: 'ta' }, B: { name: 'Turquesa', cls: 'tb' } };

  const S = {
    room: null,
    state: null,
    joining: null,
    claim: null,
    drafts: { name: localStorage.getItem('ponteiro:nome') || '', code: (params.get('sala') || '').toUpperCase().slice(0, 4), clue: '' },
    homeMode: params.get('sala') ? 'join' : 'create',
    homeError: '',
    screenKey: '',
    peopleOpen: false,
    pending: false, // chegou atualização enquanto alguém arrastava o ponteiro
  };

  const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let toastTimer;
  const phaseKey = () => (S.state ? S.state.step : null);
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
  const basePath = location.pathname.replace(/index\.html$/, '');
  const passaBtn = (id) => (window.Mesa ? Mesa.botaoPassa(id, 'kick-btn') : ''); // "Passar a organização", só para quem organiza
  const trocaBtn = (cls) => (window.Mesa ? Mesa.botao(cls) : ''); // "Trocar de jogo"
  const inviteUrl = (code) => `${location.origin}${basePath}?sala=${code}`;

  function act(type, data) {
    if (!S.room) return false;
    try {
      S.room.act(type, { step: S.state ? S.state.step : 0, ...data });
      return true;
    } catch (e) {
      toast(e.message);
      return false;
    }
  }

  // ---------- sala ----------

  const GAME = P.definition(CARTAS);
  const RESUME_MS = 12 * 60 * 60 * 1000;

  function roomOptions() {
    if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return {};
    const opts = {};
    if (params.get('brokers')) opts.brokers = params.get('brokers').split(',');
    if (params.get('away')) opts.awayAfterMs = Number(params.get('away')) * 1000;
    return opts;
  }

  function openRoom(code, joining) {
    closeRoom();
    const room = new Salas.Room(GAME, code, roomOptions());
    S.room = room;
    S.joining = joining || null;
    room.subscribe(onRoomChange);
    if (window.Mesa) Mesa.conecta(GAME.id, room, { convite: inviteUrl(room.code) });
    room.start().catch((e) => {
      if (S.room === room) goHome('', e.message);
    });
    const keep = ['brokers', 'away'].filter((k) => params.get(k)).map((k) => `&${k}=${encodeURIComponent(params.get(k))}`).join('');
    history.replaceState(null, '', `${basePath}?sala=${room.code}${keep}`);
    onRoomChange();
    return room;
  }
  function closeRoom() {
    if (window.Mesa) Mesa.desconecta();
    if (S.room) S.room.close();
    Object.assign(S, { room: null, state: null, joining: null, claim: null, peopleOpen: false });
  }
  function goHome(code, error) {
    closeRoom();
    S.homeMode = code ? 'join' : 'create';
    S.drafts.code = code || '';
    S.homeError = error || '';
    history.replaceState(null, '', basePath);
    render();
  }
  function onRoomChange() {
    const room = S.room;
    if (!room || S.creating) return;
    const cur = room.current;
    if (!cur.player && S.joining) {
      if (cur.found === 'found') {
        const { name } = S.joining;
        S.joining = null;
        try {
          room.join(name);
          return;
        } catch (e) {
          if (e.code === 'name_taken' && e.player) S.claim = e.player;
          else return goHome(room.code, e.message);
        }
      } else if (cur.found === 'missing') {
        return goHome(room.code, 'Sala não encontrada. Confira o código.');
      }
    } else if (!cur.player && cur.removed) {
      return goHome('', cur.removed === 'kicked' ? 'A mesa votou para tirar você desta sala.' : 'Você saiu desta sala em outro aparelho.');
    } else if (!cur.player && !S.claim && cur.found === 'found') {
      return goHome(room.code, room.playerId ? 'Você não está mais nessa sala. Entre de novo.' : '');
    } else if (!cur.player && !S.claim && cur.found === 'missing') {
      return goHome('', 'Essa sala não existe mais. Crie uma nova.');
    }
    S.state = cur.player && cur.state ? { ...P.viewFor(cur.state, cur.me, cur.roster, (id) => room.isOnline(id), CARTAS), code: room.code } : null;
    render();
  }
  function createRoom(name, code = Salas.newCode()) {
    const room = openRoom(code);
    S.creating = true;
    try {
      room.create(name, {});
    } finally {
      S.creating = false;
    }
    onRoomChange();
  }
  function lastRoom() {
    const r = Salas.recentRooms(GAME.id)[0];
    return r && r.playerId && Date.now() - r.at < RESUME_MS ? r : null;
  }

  // ---------- componentes ----------

  const isHost = (st) => st.me === st.hostId;
  const nameOf = (st, id) => h((st.players.find((p) => p.id === id) || {}).name || 'Alguém');
  const teamName = (t) => TEAM[t].name;
  const teamTag = (t) => `<b class="tname ${TEAM[t].cls}">${teamName(t)}</b>`;
  const coop = (st) => st.mode === 'coop';

  function scoreBar(st) {
    if (coop(st)) return `<div class="score coop"><span>Pontos <b>${st.coop.total}</b></span><span>Cartas <b>${st.coop.left}</b></span></div>`;
    const cur = st.round ? st.round.team : null;
    return `<div class="score">${P.TEAMS.map((t) => `<span class="${TEAM[t].cls}${cur === t ? ' on' : ''}">${teamName(t)} <b>${st.score[t]}</b></span>`).join('<i>×</i>')}${st.sudden ? '<em>morte súbita</em>' : `<em>até ${P.GOAL}</em>`}</div>`;
  }

  function cardPills(card) {
    return card ? `<div class="spectrum"><span class="end-l">${h(card.e)}</span><span class="arrow">⟷</span><span class="end-r">${h(card.d)}</span></div>` : '';
  }

  function dial(st, opts = {}) {
    const r = st.round;
    const card = r.card;
    return M.svg({
      target: opts.showTarget ? r.target : null,
      pointer: opts.noPointer ? null : r.pointer,
      drag: !!opts.drag,
      left: card ? card.e : '',
      right: card ? card.d : '',
    });
  }

  // ---------- telas ----------

  function resumeView() {
    const r = lastRoom();
    if (!r) return '';
    return `<div class="card resume"><p>Você estava na sala <b>${h(r.code)}</b>${r.name ? ` como <b>${h(r.name)}</b>` : ''}.</p><button class="btn btn-go" data-action="resume" data-code="${h(r.code)}">Voltar para a sala</button></div>`;
  }

  function howto() {
    return `
      <details class="howto">
        <summary>Como se joga</summary>
        <ol>
          <li>Cada carta tem dois extremos, tipo <b>Quente ⟷ Frio</b>. O app esconde um alvo em algum ponto do mostrador.</li>
          <li>Só quem dá a dica vê onde o alvo caiu. Escolhe uma de duas cartas e fala uma dica que mora naquele ponto: alvo um pouco para o “Quente”? <b>“Café”</b>.</li>
          <li>O resto do time conversa e gira o ponteiro. Quem deu a dica fica quieto.</li>
          <li>O outro time aposta: o alvo está à <b>esquerda</b> ou à <b>direita</b> do ponteiro? Acertou, 1 ponto.</li>
          <li>Revela: centro vale 4, perto 3, raspando 2. Fez 4 e ainda está atrás? Joga de novo. Primeiro a 10 vence.</li>
          <li>Dicas: uma ideia só, nada de números, nada de palavras da carta. Coisas que existem (pode ser de ficção).</li>
        </ol>
      </details>`;
  }

  function homeView() {
    const d = S.drafts;
    const join = S.homeMode === 'join';
    return `
      <header class="hero">
        <p class="kicker">leitura de mente em grupo · 2 a 20 pessoas</p>
        <h1 class="logo">Pon<span>teiro</span></h1>
        ${M.svg({ target: 128, pointer: 121, left: 'Frio', right: 'Quente' })}
        <p class="tagline">Uma dica, dois opostos e um alvo escondido. Leia a mente do seu time e gire o ponteiro até lá.</p>
      </header>
      ${resumeView()}
      <form class="card" data-form="home" novalidate>
        <label class="field"><span>Seu nome</span><input class="input" data-draft="name" maxlength="16" autocomplete="nickname" placeholder="Como te chamam?" value="${h(d.name)}"></label>
        ${join ? `<label class="field"><span>Código da sala</span><input class="input input-code" data-draft="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD" value="${h(d.code)}"></label>` : ''}
        ${S.homeError ? `<p class="err" role="alert">${h(S.homeError)}</p>` : ''}
        <button class="btn btn-go" type="submit">${join ? 'Entrar na sala' : 'Criar sala'}</button>
        <button class="btn btn-line" type="button" data-action="mode" data-mode="${join ? 'create' : 'join'}">${join ? 'Criar uma sala nova' : 'Entrar com código'}</button>
      </form>
      <a class="alt-mode" href="um-celular.html">Só tem um celular? <b>Jogar passando de mão em mão</b></a>
      ${howto()}
      <a class="igoteca-link" href="https://igorcruzf.github.io/">← Mais jogos na <b>Igoteca</b></a>`;
  }

  function claimView() {
    const p = S.claim;
    return `
      <section class="stage">
        <h2>Já tem ${h(p.name)} nessa sala</h2>
        <p class="hint">É você em outro celular (ou abriu o site de novo)? Dá para continuar de onde parou.</p>
        <button class="btn btn-go" data-action="claim">Sou eu, continuar como ${h(p.name)}</button>
        <button class="btn btn-line" data-action="claimCancel">Não sou eu, usar outro nome</button>
      </section>`;
  }

  function lobbyView(st) {
    const host = st.players.find((p) => p.id === st.hostId);
    const here = st.players.filter((p) => !p.away);
    let missing = '';
    if (coop(st)) {
      if (here.length < P.MIN_COOP) missing = `Falta ${P.MIN_COOP - here.length}`;
    } else {
      const lack = P.TEAMS.filter((t) => here.filter((p) => p.team === t).length < P.MIN_PER_TEAM);
      if (lack.length) missing = `Cada time precisa de ${P.MIN_PER_TEAM}`;
    }
    const people = (t) => st.players.filter((p) => p.team === t).map((p) => `<li>${h(p.name)}${p.id === st.me ? ' <small>você</small>' : ''}${p.away ? ' <small>ausente</small>' : ''}</li>`).join('') || '<li class="empty">ninguém ainda</li>';
    return `
      <section class="stage">
        <h2>Chame a turma</h2>
        <p class="hint">Quem for jogar entra pelo link ou digita o código. Fechou o app? Abra de novo: volta para a mesma sala.</p>
        <div class="code-tiles" aria-label="Código da sala ${h(st.code.split('').join(' '))}">${st.code.split('').map((c) => `<span>${h(c)}</span>`).join('')}</div>
        <div class="convite"><button class="btn btn-line" data-action="share">Convidar</button>${trocaBtn('btn btn-line')}</div>
        <div class="chips">
          <button class="chip${coop(st) ? '' : ' on'}" data-action="setMode" data-mode="times" ${isHost(st) ? '' : 'disabled'}>Dois times</button>
          <button class="chip${coop(st) ? ' on' : ''}" data-action="setMode" data-mode="coop" ${isHost(st) ? '' : 'disabled'}>Cooperativo</button>
        </div>
        ${coop(st)
          ? `<p class="hint small">Todo mundo junto, ${P.COOP_CARDS} cartas. O centro vale 3 e dá uma carta extra. Bom para 2 a 5 pessoas.</p><ol class="names">${people('A')}</ol>`
          : `<div class="teams">${P.TEAMS.map((t) => `
              <div class="team ${TEAM[t].cls}">
                <h3>${teamName(t)}</h3>
                <ol>${people(t)}</ol>
                ${st.myTeam !== t ? `<button class="btn btn-line small" data-action="team" data-team="${t}">Entrar no ${teamName(t)}</button>` : ''}
              </div>`).join('')}</div>
             ${isHost(st) ? '<button class="link" data-action="shuffleTeams">Sortear os times</button>' : ''}`}
        <label class="switch"><input type="checkbox" data-action="adv" ${st.adv ? 'checked' : ''} ${isHost(st) ? '' : 'disabled'}><span>Incluir cartas avançadas</span></label>
        ${isHost(st)
          ? `<button class="btn btn-go" data-action="start" ${missing ? 'disabled' : ''}>${missing || 'Começar'}</button>`
          : `<p class="hint center">Esperando ${h(host ? host.name : 'quem organiza')} começar…</p>`}
        ${howto()}
      </section>`;
  }

  function who(st) {
    const r = st.round;
    return coop(st) ? `<b>${h(r.psychicName)}</b>` : `<b>${h(r.psychicName)}</b> (${teamTag(r.team)})`;
  }

  function clueView(st) {
    const r = st.round;
    if (st.isPsychic) {
      const chosen = r.chosen;
      return `
        <section class="stage">
          <p class="kicker">Rodada ${st.rounds} · você dá a dica</p>
          <h2>Só você vê o alvo</h2>
          ${M.svg({ target: r.target, pointer: null, left: chosen != null ? r.card.e : '', right: chosen != null ? r.card.d : '' })}
          <p class="label">1. Escolha a carta</p>
          <div class="options">${r.options.map((c, k) => `<button class="option${chosen === r.optionIdx[k] ? ' on' : ''}" data-action="card" data-i="${r.optionIdx[k]}"><span>${h(c.e)}</span><i>⟷</i><span>${h(c.d)}</span></button>`).join('')}</div>
          <form class="card" data-form="clue" novalidate>
            <label class="field"><span>2. Sua dica</span><input class="input" data-draft="clue" maxlength="${P.CLUE_MAX}" autocomplete="off" placeholder="${chosen == null ? 'Escolha a carta primeiro' : 'Uma ideia só, sem números'}" ${chosen == null ? 'disabled' : ''}></label>
            <button class="btn btn-go" type="submit" ${chosen == null ? 'disabled' : ''}>Dar a dica</button>
          </form>
          <p class="hint small">Depois da dica, nada de falar ou fazer careta: o time decide sozinho.</p>
        </section>`;
    }
    const canSkip = isHost(st) || !r.psychicHere;
    return `
      <section class="stage">
        <p class="kicker">Rodada ${st.rounds}</p>
        <h2>${who(st)} está pensando na dica…</h2>
        ${dial(st, { noPointer: true })}
        <p class="hint center">${coop(st) || st.myTeam === r.team ? 'Daqui a pouco é com vocês.' : 'Quando a dica chegar, o outro time gira o ponteiro e vocês apostam.'}</p>
        ${canSkip ? `<button class="link" data-action="skip">${r.psychicHere ? 'Pular a vez de quem dá a dica' : `${h(r.psychicName)} saiu: passar a vez`}</button>` : ''}
      </section>`;
  }

  function clueBanner(st) {
    const r = st.round;
    return `<div class="clue"><small>dica de ${h(r.psychicName)}</small><b>“${h(r.clue)}”</b></div>`;
  }

  function guessView(st) {
    const r = st.round;
    const drive = st.canGuess;
    return `
      <section class="stage">
        ${cardPills(r.card)}
        ${clueBanner(st)}
        ${dial(st, { drag: drive, showTarget: st.isPsychic })}
        ${st.isPsychic
          ? '<p class="hint center"><b>Bico fechado!</b> Seu time está decidindo. Você vê o alvo, eles não.</p>'
          : drive
            ? `<p class="hint center">Arraste o ponteiro até onde a dica aponta. Todo mundo do time vê o ponteiro mexer.</p><button class="btn btn-go" data-action="lock">Travar o ponteiro</button>`
            : `<p class="hint center">${coop(st) ? '' : `O ${teamTag(r.team)} está girando o ponteiro. `}Dá para palpitar em voz alta… e atrapalhar.</p>`}
      </section>`;
  }

  function sideView(st) {
    const r = st.round;
    const o = P.other(r.team);
    const mine = st.canBet;
    return `
      <section class="stage">
        ${cardPills(r.card)}
        ${clueBanner(st)}
        ${dial(st, { showTarget: st.isPsychic })}
        ${mine
          ? `<p class="label center">O alvo está mais para que lado do ponteiro?</p>
             <div class="sides">
               <button class="btn btn-side" data-action="side" data-side="esq">← ${h(r.card.e)}</button>
               <button class="btn btn-side" data-action="side" data-side="dir">${h(r.card.d)} →</button>
             </div>
             <p class="hint small center">Acertou, 1 ponto para o ${teamTag(o)} (se o ${teamTag(r.team)} não cravar o centro).</p>`
          : `<p class="hint center">Ponteiro travado. O ${teamTag(o)} aposta se o alvo está à esquerda ou à direita.</p>`}
      </section>`;
  }

  function revealView(st) {
    const r = st.round;
    const res = r.result;
    const pts = res.pts;
    const big = pts === 4 || (coop(st) && res.bonus) ? 'Na mosca!' : pts ? `${pts} ponto${pts > 1 ? 's' : ''}` : 'Passou longe';
    const lines = [];
    if (coop(st)) {
      lines.push(res.bonus ? 'Centro! 3 pontos e uma carta extra.' : pts ? `+${pts} para o grupo.` : 'Nenhum ponto nessa.');
    } else {
      lines.push(`${teamTag(r.team)} ${pts ? `faz <b>${pts}</b>` : 'não pontua'}.`);
      if (pts < 4) lines.push(`${teamTag(P.other(r.team))} apostou ${r.side === 'esq' ? `“${h(r.card.e)}”` : `“${h(r.card.d)}”`} e ${res.side ? '<b>acertou: +1</b>' : 'errou'}.`);
      if (res.extra) lines.push(`Fôlego extra: o ${teamTag(r.team)} cravou e ainda está atrás, então joga de novo.`);
      if (res.sudden) lines.push('Empate na chegada: morte súbita! Cada time joga mais uma rodada.');
      if (st.winner) lines.push(`${teamTag(st.winner)} venceu!`);
    }
    const last = coop(st) ? st.coop.left <= 0 : !!st.winner;
    return `
      <section class="stage reveal">
        ${cardPills(r.card)}
        ${clueBanner(st)}
        ${dial(st, { showTarget: true })}
        <h2 class="${pts === 4 ? 'hit' : ''}">${big}</h2>
        ${lines.map((l) => `<p class="hint center">${l}</p>`).join('')}
        <button class="btn btn-go" data-action="next">${last ? 'Ver o resultado' : 'Próxima rodada'}</button>
      </section>`;
  }

  function endView(st) {
    let head;
    if (coop(st)) {
      const rt = P.rating(st.coop.total);
      head = `<p class="kicker">${st.coop.total} pontos</p><h2 class="${rt.win ? 'hit' : ''}">${h(rt.txt)}</h2>`;
    } else {
      head = `<p class="kicker">${teamName('A')} ${st.score.A} × ${st.score.B} ${teamName('B')}</p><h2>${teamTag(st.winner)} venceu!</h2>`;
    }
    return `
      <section class="stage reveal">
        ${head}
        <ol class="history">${st.history.map((x) => `<li><span>${h(x.card.e)} ⟷ ${h(x.card.d)}</span><b>“${h(x.clue)}”</b><em>${coop(st) ? '' : `${teamName(x.team)} `}${x.pts}${x.side ? ' +1' : ''}</em></li>`).join('')}</ol>
        ${isHost(st) ? '<button class="btn btn-go" data-action="lobby">Jogar de novo</button>' : '<p class="hint center">Quem organiza começa outra partida.</p>'}
        ${trocaBtn('btn btn-line')}
      </section>`;
  }

  function gameView(st) {
    const offline = S.room && S.room.status !== 'online';
    const views = { lobby: lobbyView, clue: clueView, guess: guessView, side: sideView, reveal: revealView, end: endView };
    return `
      <header class="topbar">
        <button class="roomchip" data-action="share">Sala <b>${h(st.code)}</b></button>
        ${offline ? '<span class="conn">Reconectando…</span>' : ''}
        <span class="top-actions"><button class="leave" data-action="people">Pessoas</button><button class="leave" data-action="leave">Sair</button></span>
      </header>
      ${st.phase !== 'lobby' ? scoreBar(st) : ''}
      ${S.room && S.room.current.outdated ? '<div class="banner"><span>Este celular está com outra versão do jogo.</span> <button class="link" data-action="reload">Recarregar</button></div>' : ''}
      ${kickBanners(st)}
      ${(views[st.phase] || lobbyView)(st)}
      ${isHost(st) && st.phase !== 'lobby' && st.phase !== 'end' ? '<button class="link end-game" data-action="endGame">Encerrar a partida e voltar à sala</button>' : ''}
      ${S.peopleOpen ? peopleSheet(st) : ''}`;
  }

  function kickBanners(st) {
    if (!S.room) return '';
    return st.players
      .filter((p) => p.id !== st.me)
      .map((p) => ({ p, k: S.room.kickStatus(p.id) }))
      .filter(({ k }) => k.votes > 0 && !k.mine)
      .map(({ p, k }) => `<div class="banner"><span>Votação para tirar <b>${h(p.name)}</b> da sala: ${k.votes} de ${k.needed}.</span> <button class="link" data-action="kick" data-id="${h(p.id)}" data-vote="true">Votar também</button></div>`)
      .join('');
  }
  function peopleSheet(st) {
    const others = st.players.filter((p) => p.id !== st.me);
    const fresh = S.peopleFresh;
    S.peopleFresh = false;
    return `
      <div class="sheet-bg" data-action="peopleClose"></div>
      <section class="sheet${fresh ? ' fresh' : ''}" role="dialog" aria-label="Pessoas na sala">
        <h3>Pessoas na sala</h3>
        <p class="sheet-lead">Alguém foi embora ou o celular sumiu? A mesa vota: a pessoa sai com os votos de metade da mesa (pelo menos 2).</p>
        <ul class="kick-list">
          ${others.length ? others.map((p) => {
            const k = S.room.kickStatus(p.id);
            const status = [p.id === st.hostId ? 'organiza' : '', p.away ? 'ausente' : p.online ? '' : 'sem conexão'].filter(Boolean).join(', ');
            return `<li><span class="kick-name">${h(p.name)}${status ? `<small>${status}</small>` : ''}${k.votes ? `<small>${k.votes} de ${k.needed} votos para sair</small>` : ''}</span><button class="kick-btn${k.mine ? ' on' : ''}" data-action="kick" data-id="${h(p.id)}" data-vote="${!k.mine}">${k.mine ? 'Desfazer voto' : 'Votar para tirar'}</button>${passaBtn(p.id)}</li>`;
          }).join('') : '<li class="kick-empty">Só você por aqui.</li>'}
        </ul>
        <button class="btn btn-line" data-action="peopleClose">Fechar</button>
      </section>`;
  }

  function needsMe(st) {
    if (!st || !st.round) return false;
    const r = st.round;
    if (st.phase === 'clue') return st.isPsychic;
    if (st.phase === 'guess') return !st.isPsychic && (coop(st) || st.myTeam === r.team);
    if (st.phase === 'side') return st.myTeam === P.other(r.team);
    return false;
  }

  function render() {
    if (drag.active) {
      S.pending = true;
      return;
    }
    S.pending = false;
    const st = S.state;
    const active = document.activeElement;
    const focusKey = active && active.dataset ? active.dataset.draft : null;
    let key;
    let html;
    if (!S.room) {
      key = 'home';
      html = homeView();
    } else if (S.claim) {
      key = 'claim';
      html = claimView();
    } else if (!st) {
      key = 'loading';
      html = `<div class="loading"><p>${S.room.found === 'searching' ? 'Procurando a sala' : 'Entrando na sala'}…</p><button class="btn btn-line" data-action="cancelSearch">Cancelar</button></div>`;
    } else {
      key = `${st.phase}:${st.step}`;
      if (key !== S.screenKey && st.phase === 'clue') S.drafts.clue = '';
      html = gameView(st);
    }
    const changed = key !== S.screenKey;
    S.screenKey = key;
    $app.innerHTML = html;
    document.body.dataset.screen = st ? st.phase : 'home';
    if (changed) {
      const stage = $app.querySelector('.stage, .hero');
      if (stage) stage.classList.add('enter');
      window.scrollTo({ top: 0 });
    }
    $app.querySelectorAll('[data-draft]').forEach((el) => {
      if (S.drafts[el.dataset.draft] != null) el.value = S.drafts[el.dataset.draft];
    });
    if (focusKey) {
      const el = $app.querySelector(`[data-draft="${focusKey}"]`);
      if (el && !el.disabled) el.focus({ preventScroll: true });
    }
    const need = needsMe(st);
    document.title = st ? (need ? '• Sua vez — Ponteiro' : `Sala ${st.code} — Ponteiro`) : 'Ponteiro';
    if (changed && need && navigator.vibrate) navigator.vibrate(35);
  }

  // ---------- eventos ----------

  // arrastar o ponteiro: mexe só na agulha enquanto arrasta; ao soltar, manda a posição para a sala
  const drag = M.bindDrag($app, (a) => {
    // se a sala recusar (o time já travou, por exemplo), redesenha para a agulha voltar ao lugar certo
    if (!act('move', { pos: a }) || S.pending) render();
  });

  document.addEventListener('input', (e) => {
    const k = e.target.dataset && e.target.dataset.draft;
    if (!k) return;
    if (k === 'code') {
      const v = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      if (v !== e.target.value) e.target.value = v;
    }
    S.drafts[k] = e.target.value;
  });

  document.addEventListener('change', (e) => {
    if (e.target.dataset && e.target.dataset.action === 'adv') act('adv', { on: e.target.checked });
  });

  document.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (e.target.dataset.form === 'clue') {
      const text = (S.drafts.clue || '').trim();
      if (!text) return toast('Escreva a dica.');
      if (/\d/.test(text) && !(await ask('A dica tem número. Números só valem se fizerem parte de um nome. Mandar assim mesmo?'))) return;
      act('clue', { text });
      return;
    }
    const name = (S.drafts.name || '').trim();
    if (!name) {
      S.homeError = 'Escreva seu nome para entrar.';
      return render();
    }
    localStorage.setItem('ponteiro:nome', name);
    try {
      if (S.homeMode === 'join') {
        const code = Salas.normalizeCode(S.drafts.code || '');
        if (code.length !== 4) throw new Error('O código tem 4 letras.');
        openRoom(code, { name });
      } else {
        createRoom(name);
      }
      S.homeError = '';
    } catch (err) {
      closeRoom();
      S.homeError = err.message;
    }
    render();
  });

  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    const a = el.dataset.action;
    const st = S.state;
    switch (a) {
      case 'adv':
        return;
      case 'mode':
        S.homeMode = el.dataset.mode;
        S.homeError = '';
        render();
        break;
      case 'share': {
        if (window.Mesa && Mesa.convite()) return;
        const url = inviteUrl(st.code);
        if (navigator.share) {
          try { await navigator.share({ title: 'Ponteiro', text: `Bora jogar? Sala ${st.code}`, url }); return; } catch { /* cancelado */ }
        }
        try {
          await navigator.clipboard.writeText(url);
          toast('Link do convite copiado.');
        } catch {
          toast(url);
        }
        break;
      }
      case 'leave': {
        if (!(await ask('Sair desta sala?', 'Sim', { anyPhase: true }))) return;
        const room = S.room;
        S.room = null;
        try { room.leave(); } catch { /* já tinha saído */ }
        room.close();
        goHome();
        break;
      }
      case 'people':
        S.peopleOpen = !S.peopleOpen;
        S.peopleFresh = S.peopleOpen;
        render();
        break;
      case 'peopleClose':
        S.peopleOpen = false;
        render();
        break;
      case 'kick': {
        const p = st.players.find((x) => x.id === el.dataset.id);
        if (!p) return;
        const yes = el.dataset.vote === 'true';
        if (yes && !(await ask(`Votar para tirar ${p.name} da sala?`))) return;
        try {
          if (S.room.voteKick(p.id, yes)) toast(`${p.name} saiu da sala.`);
        } catch (err) {
          toast(err.message);
        }
        break;
      }
      case 'cancelSearch':
        goHome(S.room ? S.room.code : '');
        break;
      case 'reload':
        location.reload();
        break;
      case 'resume':
        openRoom(el.dataset.code);
        break;
      case 'claim':
        try {
          S.room.claim(S.claim.id);
          S.claim = null;
          onRoomChange();
        } catch (err) {
          goHome(S.room.code, err.message);
        }
        break;
      case 'claimCancel':
        goHome(S.room.code, 'Escolha outro nome para entrar.');
        break;
      case 'setMode':
        act('mode', { mode: el.dataset.mode });
        break;
      case 'team':
        act('team', { team: el.dataset.team });
        break;
      case 'card':
        act('card', { i: Number(el.dataset.i) });
        break;
      case 'side':
        act('side', { side: el.dataset.side });
        break;
      case 'endGame':
        if (await ask('Encerrar a partida? O placar zera e todo mundo volta para a sala.')) act('lobby');
        break;
      case 'lock':
        if (await ask('Travar o ponteiro aqui?')) act('lock');
        break;
      case 'skip':
        if (await ask('Pular esta vez? Outra pessoa do time dá a dica, com cartas novas.')) act('skip');
        break;
      default:
        act(a);
    }
  });

  let wakeLock = null;
  async function keepAwake() {
    if (!S.state || wakeLock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch { /* sem permissão */ }
  }
  document.addEventListener('visibilitychange', keepAwake);
  document.addEventListener('pointerdown', keepAwake);

  const urlCode = Salas.normalizeCode(params.get('sala') || '');
  if (urlCode && Salas.recentRooms(GAME.id).some((r) => r.code === urlCode && r.playerId)) openRoom(urlCode);
  // Senão, a turma pode ter vindo de outro jogo da Igoteca: entra direto na sala nova (mesa.js).
  else if (!window.Mesa || !Mesa.recebe(GAME.id, {
    cria: (nome, code) => createRoom(nome, code),
    entra: (nome, code) => openRoom(code, { name: nome }),
    erro: goHome,
  })) render();
})();
