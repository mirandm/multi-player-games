import qrcode from './vendor/qrcode.js';
import { attachControls } from './controls.js';
import { TEAMS, colorOf, createStage, isSolo, teamOf } from './draw.js';
import { GAMES } from './games/index.js';
import { play, unlockSound } from './sound.js';

const $ = (id) => document.getElementById(id);
const stage = createStage($('canvas'));

let view = null;
function dropView() {
  view?.destroy?.(); // some games add their own buttons
  view = null;
}
let round = null;
let code = null;
let myPid = null;
let watching = false;
let room = null;
let socket = null;
let retries = 0;
let wakeLock = null;

// ---------- Screens ----------

function show(id) {
  for (const screen of ['home', 'join', 'lobby', 'summary', 'hud']) $(screen).hidden = screen !== id;
  if (id !== 'hud') scrollTo(0, 0);
}

let noticeTimer;
function notice(text, stay) {
  clearTimeout(noticeTimer);
  $('notice').textContent = text;
  $('notice').hidden = !text;
  if (text && !stay) noticeTimer = setTimeout(() => ($('notice').hidden = true), 4000);
}

async function openRoom(newCode) {
  let exists;
  try {
    exists = (await (await fetch(`/api/rooms/${newCode}`)).json()).exists;
  } catch {
    notice('Can\'t reach the game. Check your internet connection.');
    return show('home');
  }
  if (!exists) {
    notice(`There is no room ${newCode}. Check the number, or open a new room.`);
    history.replaceState(null, '', '/');
    return show('home');
  }
  code = newCode;
  history.replaceState(null, '', `/${code}`);
  for (const el of document.querySelectorAll('.room-code')) el.textContent = code;
  drawQr();
  // After a reload, go straight back in.
  const role = sessionStorage.getItem(`role-${code}`);
  if (role) return enter(role === 'tv');
  show('join');
}

function drawQr() {
  const qr = qrcode(0, 'M');
  qr.addData(`${location.origin}/${code}`);
  qr.make();
  const n = qr.getModuleCount(), cell = 8, margin = 3;
  for (const canvas of document.querySelectorAll('.qr')) {
    canvas.width = canvas.height = (n + margin * 2) * cell;
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = '#000';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) g.fillRect((c + margin) * cell, (r + margin) * cell, cell, cell);
    }
  }
  for (const el of document.querySelectorAll('.room-number')) el.textContent = code;
  $('invite-text').textContent = `Scan the code, or open ${location.host} and enter the number.`;
}

function drawRoom() {
  if (room.phase === 'play') {
    show('hud');
    $('stop').hidden = room.host !== myPid || watching;
    $('jump').textContent = GAMES[room.game].button;
    return;
  }
  dropView();
  round = null;
  if (room.phase === 'result') return drawSummary();
  if ($('lobby').hidden) show('lobby');

  const myName = watching ? '' : nameOf(myPid);
  $('my-name').hidden = !myName;
  $('my-name').querySelector('b').textContent = myName;
  // Kept for next time, in case nobody else has it then.
  if (myName) localStorage.setItem('name', myName);

  const online = room.players.filter((p) => p.online).length;
  $('player-count').textContent = online === 1 ? '1 player' : `${online} players`;
  $('players').replaceChildren(...room.players.map((p) => {
    const li = document.createElement('li');
    const dot = document.createElement('i');
    dot.style.background = colorOf(p.pid);
    li.append(dot, p.name);
    li.classList.toggle('offline', !p.online);
    const tags = [p.pid === myPid && 'you', p.pid === room.host && 'host', !p.online && 'reconnecting'].filter(Boolean);
    if (tags.length) {
      const small = document.createElement('small');
      small.textContent = tags.join(', ');
      li.append(small);
    }
    return li;
  }));

  const isHost = room.host === myPid && !watching;
  const game = GAMES[room.game];
  $('games-title').textContent = isHost ? 'Pick a game' : 'Up next';
  $('games').replaceChildren(...Object.entries(GAMES).filter(([id]) => isHost || id === room.game).map(([id, info]) => {
    const button = document.createElement('button');
    const icon = document.createElement('span');
    const text = document.createElement('div');
    const kind = document.createElement('small');
    icon.textContent = info.icon;
    kind.textContent = info.kind;
    text.append(info.name, kind);
    button.append(icon, text);
    button.setAttribute('aria-pressed', id === room.game);
    button.disabled = !isHost;
    button.onclick = () => send({ t: 'pick', game: id });
    return button;
  }));
  $('how').textContent = game.how;

  const host = room.players.find((p) => p.pid === room.host);
  const enough = online >= game.min;
  $('start').hidden = !isHost || !enough;
  $('start').textContent = game.levels ? `Start level ${room.level}` : 'Start';
  $('waiting').textContent = !isHost ? (host ? `${host.name} starts the game.` : 'Waiting for the first player.')
    : !enough ? `${game.name} needs at least ${game.min} players.`
      : online === 1 ? 'You can practise alone, but it\'s more fun together.' : '';
}

function nameOf(pid) {
  return room?.players.find((p) => p.pid === pid)?.name ?? '';
}

// Drawn again whenever somebody comes or goes, but the comments only once per round.
let summaryOf = null;
function drawSummary() {
  const r = room.result, game = GAMES[r.game];
  const isHost = room.host === myPid && !watching;
  if ($('summary').hidden) {
    show('summary');
    summaryOf = null;
    // Somebody is probably still hammering the jump button, which was in the same place.
    $('again').disabled = $('other').disabled = true;
    setTimeout(() => ($('again').disabled = $('other').disabled = false), 1500);
  }
  const key = JSON.stringify(r);
  if (summaryOf !== key) {
    summaryOf = key;
    [$('result-title').textContent, $('result-text').textContent] = resultTexts(r);
    const mineFirst = [...r.awards].filter((a) => nameOf(a.pid)).sort((a, b) => (b.pid === myPid) - (a.pid === myPid));
    $('awards').replaceChildren(...mineFirst.map((award, i) => {
      const li = document.createElement('li');
      const icon = document.createElement('span');
      const body = document.createElement('div');
      const heading = document.createElement('h2');
      const dot = document.createElement('i');
      const title = document.createElement('b');
      const text = document.createElement('p');
      li.classList.toggle('me', award.pid === myPid);
      li.style.animationDelay = `${i * 0.12}s`;
      icon.className = 'icon';
      icon.textContent = award.icon;
      dot.style.background = colorOf(award.pid);
      heading.append(dot, nameOf(award.pid));
      title.textContent = award.title;
      text.textContent = award.text;
      body.append(heading, title, text);
      li.append(icon, body);
      return li;
    }));
  }
  const enough = room.players.filter((p) => p.online).length >= game.min;
  $('summary-buttons').hidden = !isHost;
  $('again').hidden = !enough;
  $('again').textContent = r.won ? `Go to level ${room.level}` : r.won === false ? 'Try again' : 'New round';
  $('summary-waiting').textContent = isHost ? '' : room.host ? `${nameOf(room.host)} picks what comes next.` : '';
}

function resultTexts(r) {
  if (r.won !== undefined) {
    const saves = !r.rescues ? '' : ` You rescued each other ${r.rescues === 1 ? 'once' : `${r.rescues} times`}.`;
    return r.won
      ? ['You all made it!', `Level ${r.level} done in ${clock(r.seconds)}.${saves}`]
      : [r.progress >= 60 ? 'So close!' : 'Not this time!', `You got ${r.progress}% of the way. The next try is a bit easier.${saves}`];
  }
  if (r.stars) {
    const best = r.stars.filter(([, stars]) => stars === r.most).map(([pid]) => nameOf(pid)).filter(Boolean);
    const names = best.length > 1 ? `${best.slice(0, -1).join(', ')} and ${best.at(-1)}` : best[0] ?? 'Nobody';
    if (!r.most) return ['Nobody wins!', 'Everybody fell at the same time. Every time.'];
    return [`${names} ${best.length > 1 ? 'win' : 'wins'}!`, `${r.most} ${r.most === 1 ? 'star' : 'stars'} in 5 fights.`];
  }
  if (r.winner === null) return ['It\'s a draw!', 'Nobody has to do the dishes. Or everybody.'];
  const solo = isSolo(r.teams);
  const mine = teamOf(r.teams, myPid);
  const sides = r.teams.map((members, i) => (solo ? nameOf(members[0]) || TEAMS[i].name : TEAMS[i].name));
  const each = (scores, unit = '') => sides.map((side, i) => `${side} ${scores[i]}${unit}`).join(', ');
  const detail = r.lengths ? `${solo ? 'Length' : 'Average length'}: ${each(r.lengths)}.`
    : r.alive ? (solo ? '' : `Still standing: ${each(r.alive)}.`)
    : r.share ? `${each(r.share, '%')}.` : `Hearts left: ${each(r.hearts)}.`;
  const after = mine === null ? '' : mine === r.winner ? ' That\'s you!' : solo ? '' : ' New teams next time.';
  return [solo ? `${sides[r.winner]} wins!` : `Team ${sides[r.winner]} wins!`, `${detail}${after}`.trim()];
}

function didWin(r) {
  if (r.won !== undefined) return r.won;
  if (watching) return true;
  return r.stars ? r.stars.some(([pid, stars]) => pid === myPid && stars === r.most) : teamOf(r.teams, myPid) === r.winner;
}

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// ---------- Connection ----------

function playerKey() {
  let key = sessionStorage.getItem('key');
  if (!key) {
    key = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    sessionStorage.setItem('key', key);
  }
  return key;
}

function enter(asTv) {
  watching = asTv;
  document.body.classList.toggle('tv', asTv);
  sessionStorage.setItem(`role-${code}`, asTv ? 'tv' : 'player');
  connect();
  keepAwake();
}

function connect() {
  const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/rooms/${code}/ws`);
  socket = ws;
  ws.onopen = () => {
    retries = 0;
    notice('');
    send(watching ? { t: 'watch' } : { t: 'join', key: playerKey(), name: localStorage.getItem('name') });
  };
  ws.onmessage = (event) => onMessage(JSON.parse(event.data));
  ws.onclose = (event) => {
    if (socket !== ws) return;
    socket = null;
    if (event.code === 4001) return notice('You are playing in another window.', true);
    notice('Connection lost. Reconnecting…', true);
    setTimeout(reconnect, Math.min(4000, 300 * 2 ** retries++));
  };
}

async function reconnect() {
  if (socket) return;
  try {
    const { exists } = await (await fetch(`/api/rooms/${code}`)).json();
    if (!exists) {
      sessionStorage.removeItem(`role-${code}`);
      history.replaceState(null, '', '/');
      dropView();
      room = null;
      show('home');
      return notice('This room has closed. Open a new one.');
    }
  } catch {
    return setTimeout(reconnect, 2000);
  }
  if (!socket) connect();
}

function send(message) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function onMessage(message) {
  if (message.t === 'you') {
    myPid = message.pid;
  } else if (message.t === 'room') {
    const finished = room?.phase === 'play' && message.phase === 'result';
    room = message;
    if (finished) play(didWin(room.result) ? 'win' : 'lose');
    drawRoom();
  } else if (message.t === 'setup') {
    if (!view || round !== message.round) {
      stage.resetCamera();
      dropView();
      view = GAMES[message.game].createView(stage);
      round = message.round;
    }
    view.setup(message);
  } else if (message.t === 's') {
    view?.snapshot(message);
  } else if (message.t === 'full') {
    sessionStorage.removeItem(`role-${code}`);
    const ws = socket;
    socket = null;
    ws.close();
    show('join');
    notice('This room is full (20 players). You can still watch as the TV.', true);
  }
}

async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not allowed right now */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && code && (socket || room)) {
    if (!wakeLock || wakeLock.released) keepAwake();
    if (!socket && room) reconnect();
  }
});

// ---------- Drawing loop ----------

// Games with their own buttons send their messages this way.
$('hud').addEventListener('send', (e) => send(e.detail));

function frame() {
  requestAnimationFrame(frame);
  if (!view || room?.phase !== 'play') return stage.idle();
  const status = view.draw({ myPid: watching ? null : myPid, nameOf, stick: controls.stick(), dir: controls.dir() });
  if (!status) return;
  $('jump').hidden = !status.playing || !GAMES[room.game].button;
  $('hud-level').textContent = status.title;
  $('hud-time').textContent = clock(Math.max(0, Math.ceil(status.left)));
  $('hud-time').classList.toggle('low', status.left < (status.low ?? 20));
  $('hud-message').textContent = status.count || status.message;
  $('hud-message').classList.toggle('count', !!status.count);
  $('hud-sub').textContent = status.playing || watching ? status.sub ?? '' : 'You join in the next round';
}

const controls = attachControls($('canvas'), $('jump'), {
  active: () => room?.phase === 'play' && !watching,
  options: () => ({ reach: 46, step: 0.08, ...GAMES[room?.game]?.controls }),
  move: (x, y) => send({ t: 'in', x, y }),
  jump: () => send({ t: 'jump' }),
});

// ---------- Buttons ----------

document.addEventListener('pointerdown', unlockSound);

$('new-room').onclick = async () => {
  $('new-room').disabled = true;
  try {
    const response = await fetch('/api/rooms', { method: 'POST' });
    if (!response.ok) throw new Error();
    await openRoom((await response.json()).code);
  } catch {
    notice('Could not open a room. Please try again.');
  }
  $('new-room').disabled = false;
};
$('code-form').onsubmit = (event) => { event.preventDefault(); openRoom($('code').value.trim()); };
$('play').onclick = () => enter(false);
$('rename').onclick = () => send({ t: 'rename' });
$('watch').onclick = () => enter(true);
$('start').onclick = () => send({ t: 'start' });
function leave() {
  if (!confirm('Leave this room?')) return;
  send({ t: 'leave' });
  const ws = socket;
  socket = null; // closed on purpose, so no reconnecting
  ws?.close();
  sessionStorage.removeItem(`role-${code}`);
  wakeLock?.release();
  dropView();
  code = room = round = myPid = null;
  watching = false;
  document.body.classList.remove('tv');
  history.replaceState(null, '', '/');
  notice('');
  $('code').value = '';
  show('home');
}
for (const button of document.querySelectorAll('.leave')) button.onclick = leave;
$('again').onclick = () => send({ t: 'start' });
$('other').onclick = () => send({ t: 'lobby' });
$('stop').onclick = () => { if (confirm('End this round for everyone?')) send({ t: 'stop' }); };

const urlCode = location.pathname.match(/^\/(\d{2})$/)?.[1];
if (urlCode) openRoom(urlCode); else show('home');
frame();
