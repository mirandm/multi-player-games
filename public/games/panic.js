import { circle, createCountdown, label } from '../draw.js';
import { play } from '../sound.js';

// Unlike the other games this one is made of real buttons, laid over the canvas.
export function createView(stage) {
  const { g } = stage;
  const countdown = createCountdown();
  const panel = document.createElement('div');
  panel.className = 'panel';
  panel.hidden = true;
  panel.innerHTML = '<div class="order" aria-live="polite"><p></p><i><b></b></i></div><div class="controls"></div><button class="duck" hidden>☄️ Asteroid!<small>Everybody tap!</small></button>';
  document.getElementById('hud').append(panel);
  const [order, controls, duck] = panel.children;
  let setup = null, last = null, built = '', shownFor = null;
  const widgets = new Map(); // control id -> function that shows its value

  const send = (message) => panel.dispatchEvent(new CustomEvent('send', { detail: message, bubbles: true }));
  const press = (element, action) => {
    element.addEventListener('pointerdown', (e) => { e.preventDefault(); action(); });
    element.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); action(); } });
  };
  // iPhones would zoom on fast taps.
  panel.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  press(duck, () => { send({ t: 'jump' }); duck.classList.add('done'); });

  function build(myPid) {
    const mine = setup.controls.filter((c) => c.pid === myPid);
    const key = mine.map((c) => c.id).join();
    if (key === built && shownFor === myPid) return;
    built = key;
    shownFor = myPid;
    widgets.clear();
    controls.replaceChildren(...mine.map((control) => {
      const box = document.createElement('div');
      box.className = `control ${control.type}`;
      const name = document.createElement('h3');
      name.textContent = control.name;
      box.append(name);
      const button = (text, value, parent = box) => {
        const b = document.createElement('button');
        b.textContent = text;
        press(b, () => {
          send({ t: 'act', id: control.id, value: value() });
          play('tick');
        });
        parent.append(b);
        return b;
      };
      if (control.type === 'button') button(control.verb, () => 1);
      else if (control.type === 'switch') {
        let on = 0;
        const b = button('OFF', () => (on ? 0 : 1));
        widgets.set(control.id, (v) => { on = v; b.textContent = v ? 'ON' : 'OFF'; b.setAttribute('aria-pressed', !!v); });
      } else {
        const row = document.createElement('div');
        const steps = [1, 2, 3, 4].map((n) => button(String(n), () => n, row));
        box.append(row);
        widgets.set(control.id, (v) => steps.forEach((b, i) => b.setAttribute('aria-pressed', i + 1 === v)));
      }
      return box;
    }));
  }

  function space(now) {
    stage.sky(0, '#10172e');
    const { w, h } = stage;
    for (let i = 0; i < 60; i++) {
      const y = (((i * 97) % 101) / 101) * h + performance.now() / (18 + (i % 5) * 6);
      circle(g, (((i * 53) % 97) / 97) * w, y % h, 1 + (i % 3) * 0.6, 'rgba(255,255,255,.7)');
    }
    return now;
  }

  function drawShip(now) {
    const { w, h } = stage;
    const shake = now.asteroid ? Math.sin(performance.now() / 30) * 8 : 0;
    g.textAlign = 'center';
    g.fillStyle = '#000';
    g.font = `${Math.min(w, h) * 0.3}px sans-serif`;
    g.fillText('🚀', w / 2 + shake, h * 0.52);
    if (now.asteroid) g.fillText('☄️', w * 0.5 + (now.asteroid / 4.5) * w * 0.4, h * 0.46 - (now.asteroid / 4.5) * h * 0.3);
    label(g, `Orders done ${now.done} of ${setup.need}`, w / 2, h * 0.66, false, 26);
    label(g, '❤️'.repeat(Math.min(12, now.health)) + (now.health > 12 ? ` +${now.health - 12}` : ''), w / 2, h * 0.74, false, 22);
  }

  function draw({ myPid }) {
    if (!setup || !last) { stage.sky(0, '#10172e'); panel.hidden = true; return null; }
    const now = space(last);
    const me = now.p.find(([pid]) => pid === myPid);
    const count = countdown(now.time);
    panel.hidden = !me || !!count;
    if (!me) drawShip(now);
    else {
      build(myPid);
      const [, text, part, left, ducked] = me;
      order.querySelector('p').textContent = text || '…';
      const bar = order.querySelector('b');
      bar.style.width = `${part * 100}%`;
      bar.classList.toggle('low', part < 0.3);
      for (const [id, show] of widgets) show(now.values[id]);
      duck.hidden = !now.asteroid;
      if (!now.asteroid) duck.classList.remove('done');
      else duck.classList.toggle('done', !!ducked);
      return { title: `❤️ ${now.health} · ${now.done}/${setup.need}`, left, low: 5, message: '', sub: '', count, playing: true };
    }
    return {
      title: `Level ${setup.level}`, left: 0, low: 0, count, playing: false,
      message: count ? '' : now.asteroid ? 'Asteroid!' : 'Shout your orders!', sub: '',
    };
  }

  return {
    setup(message) { setup = message; built = ''; shownFor = null; },
    snapshot(s) {
      if (last) {
        if (s.done > last.done) play('saved');
        if (s.health < last.health) play('boom');
        if (s.asteroid && !last.asteroid) play('fall');
      }
      last = s;
    },
    draw,
    destroy() { panel.remove(); },
  };
}
