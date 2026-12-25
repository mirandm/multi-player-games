import qrcode from './vendor/qrcode.js';
import { attachControls } from './controls.js';
import { createView, colorOf } from './rope-gang.js';
import { play, unlockSound } from './sound.js';

const $ = (id) => document.getElementById(id);
const view = createView($('canvas'));

let code = null;
let myPid = null;
let watching = false;
let room = null;
let socket = null;
let retries = 0;
let wakeLock = null;

// ---------- Screens ----------

function show(id) {
  for (const screen of ['home', 'join', 'lobby', 'hud']) $(screen).hidden = screen !== id;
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
  $('name').value = localStorage.getItem('name') || '';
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
  const canvas = $('qr');
  canvas.width = canvas.height = (n + margin * 2) * cell;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (qr.isDark(r, c)) g.fillRect((c + margin) * cell, (r + margin) * cell, cell, cell);
  }
  $('invite-text').textContent = `Scan the code, or open ${location.host} and enter the number.`;
}

function drawRoom() {
  if (room.phase === 'play') {
    show('hud');
    $('stop').hidden = room.host !== myPid || watching;
    return;
  }
  view.reset();
  show('lobby');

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

  const r = room.result;
  $('result').hidden = !r;
  if (r) {
    $('result-title').textContent = r.won ? 'You all made it!' : 'So close!';
    const saves = r.rescues === 1 ? '1 time' : `${r.rescues} times`;
    $('result-text').textContent = (r.won ? `Level ${r.level} done in ${clock(r.seconds)}.` : `You got ${r.progress}% of the way. The next try is a bit easier.`)
      + (r.rescues ? ` You pulled each other up ${saves}.` : '');
  }

  const isHost = room.host === myPid && !watching;
  const host = room.players.find((p) => p.pid === room.host);
  $('start').hidden = !isHost;
  $('start').textContent = !r ? `Start level ${room.level}` : r.won ? `Go to level ${room.level}` : 'Try again';
  $('waiting').textContent = isHost
    ? (online === 1 ? 'You can practise alone, but it needs at least two for a rope.' : '')
    : host ? `${host.name} starts the game.` : 'Waiting for the first player.';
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
    send(watching ? { t: 'watch' } : { t: 'join', key: playerKey(), name: localStorage.getItem('name') || '' });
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
      view.reset();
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
    if (finished) play(room.result.won ? 'win' : 'lose');
    drawRoom();
  } else if (message.t === 'setup') {
    view.setup(message);
  } else if (message.t === 's') {
    view.snapshot(message);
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

function frame() {
  requestAnimationFrame(frame);
  const status = view.draw({ myPid: watching ? null : myPid, players: room?.players ?? [], stick: controls.stick() });
  if (!status || room?.phase !== 'play') return;
  $('jump').hidden = !status.playing;
  $('hud-level').textContent = `Level ${status.level}`;
  $('hud-time').textContent = clock(Math.max(0, Math.ceil(status.left)));
  $('hud-time').classList.toggle('low', status.left < 20);
  $('hud-message').textContent = status.message;
  $('hud-message').classList.toggle('count', status.counting);
}

const controls = attachControls($('canvas'), $('jump'), {
  active: () => room?.phase === 'play' && !watching,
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
$('name-form').onsubmit = (event) => {
  event.preventDefault();
  localStorage.setItem('name', $('name').value.trim());
  $('name').blur();
  enter(false);
};
$('watch').onclick = () => enter(true);
$('start').onclick = () => send({ t: 'start', game: 'rope-gang' });
$('stop').onclick = () => { if (confirm('End this round for everyone?')) send({ t: 'stop' }); };

const urlCode = location.pathname.match(/^\/(\d{4})$/)?.[1];
if (urlCode) openRoom(urlCode); else show('home');
frame();
