import { tally } from './awards.js';
import { shuffle } from './teams.js';

const PER_PANEL = 4;
const PAUSE = 0.9;       // between one order and the next
const ASTEROID = 4.5;    // seconds to react
const FIRST = ['Banana', 'Noodle', 'Turbo', 'Quantum', 'Cheese', 'Laser', 'Moon', 'Jelly', 'Pickle', 'Disco', 'Sock', 'Waffle', 'Cosmic', 'Rubber', 'Soup', 'Glitter', 'Mango', 'Robo', 'Fluffy', 'Plasma'];
const THINGS = {
  button: [['Feed', 'Hamster'], ['Honk', 'Horn'], ['Kick', 'Engine'], ['Tickle', 'Antenna'], ['Polish', 'Window'], ['Launch', 'Rocket']],
  switch: ['Pump', 'Shield', 'Fan', 'Magnet', 'Toaster', 'Lamp'],
  dial: ['Reactor', 'Radio', 'Gravity', 'Thruster', 'Oven', 'Scanner'],
};
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const round1 = (n) => Math.round(n * 10) / 10;

export class Panic {
  static min = 1;

  constructor(pids, { level, failures }) {
    this.level = level;
    this.time = -3;
    this.result = null;
    this.done = 0;
    this.need = Math.max(10, pids.length * 6) + (level - 1) * pids.length;
    this.health = this.maxHealth = 4 + pids.length;
    // More time per order in small groups is not needed, in large ones people have to shout across the room.
    this.allowed = Math.max(8, 15 - level) + Math.min(5, pids.length / 3) + failures * 2;
    this.asteroidIn = 22;
    this.asteroid = 0;
    this.players = new Map(pids.map((pid) => [pid, { pid, order: null, wait: 0, ducked: false }]));
    this.controls = [];
    const firsts = shuffle(FIRST);
    const used = new Set();
    let id = 0;
    for (const pid of pids) {
      const types = shuffle(['button', 'switch', 'dial', pick(['button', 'switch', 'dial'])]).slice(0, PER_PANEL);
      for (const type of types) {
        let name, verb = '';
        do {
          const thing = pick(THINGS[type]);
          verb = type === 'button' ? thing[0] : '';
          name = `${firsts[id % firsts.length]} ${type === 'button' ? thing[1] : thing}`;
          if (used.has(name)) id++;
        } while (used.has(name));
        used.add(name);
        this.controls.push({ id: this.controls.length, pid, type, name, verb, value: type === 'dial' ? 1 : 0 });
        id++;
      }
    }
  }

  act(pid, id, value) {
    const control = this.controls[id];
    const player = this.players.get(pid);
    if (!control || control.pid !== pid || !player || this.time < 0) return;
    if (control.type === 'button') value = 1;
    else if (control.type === 'switch') value = value ? 1 : 0;
    else value = Math.max(1, Math.min(4, Math.round(value)));
    if (control.type !== 'button' && control.value === value) return;
    control.value = value;
    const owner = [...this.players.values()].find((p) => p.order?.id === id && p.order.value === value);
    if (!owner) return tally(player, 'wrong');
    owner.order = null;
    owner.wait = PAUSE;
    this.done++;
    tally(player, 'did');
    tally(owner, 'heard');
  }

  // The asteroid button.
  jump(pid) {
    const p = this.players.get(pid);
    if (!p || this.asteroid <= 0 || p.ducked) return;
    p.ducked = true;
    tally(p, 'ducks');
  }

  input() {}

  remove(pid) {
    this.players.delete(pid);
    for (const control of this.controls) if (control?.pid === pid) this.controls[control.id] = null;
    for (const p of this.players.values()) if (p.order && !this.controls[p.order.id]) p.order = null;
  }

  giveOrder(p) {
    const busy = new Set([...this.players.values()].map((q) => q.order?.id));
    const free = this.controls.filter((c) => c && !busy.has(c.id));
    const others = free.filter((c) => c.pid !== p.pid);
    // Mostly somebody else's control, so there is something to shout.
    const control = pick(others.length && Math.random() < 0.85 ? others : free);
    if (!control) return;
    let value = 1, text = `${control.verb} the ${control.name}!`;
    if (control.type === 'switch') {
      value = control.value ? 0 : 1;
      text = `Switch the ${control.name} ${value ? 'ON' : 'OFF'}!`;
    } else if (control.type === 'dial') {
      value = pick([1, 2, 3, 4].filter((v) => v !== control.value));
      text = `Set the ${control.name} to ${value}!`;
    }
    p.order = { id: control.id, value, text, left: this.allowed };
  }

  step(dt) {
    this.time += dt;
    if (this.time < 0) return;
    for (const p of this.players.values()) {
      if (!p.order) {
        p.wait -= dt;
        if (p.wait <= 0) this.giveOrder(p);
        continue;
      }
      if (this.asteroid > 0) continue; // orders wait while everybody dodges
      p.order.left -= dt;
      if (p.order.left > 0) continue;
      tally(p, 'missed');
      p.order = null;
      p.wait = PAUSE;
      this.health--;
    }
    this.stepAsteroid(dt);
    const won = this.done >= this.need;
    if (won || this.health <= 0) {
      this.result = { won, level: this.level, seconds: Math.round(this.time), rescues: 0, progress: Math.min(won ? 100 : 99, Math.floor((100 * this.done) / this.need)) };
    }
  }

  stepAsteroid(dt) {
    if (this.asteroid <= 0) {
      this.asteroidIn -= dt;
      if (this.asteroidIn > 0) return;
      this.asteroid = ASTEROID;
      for (const p of this.players.values()) p.ducked = false;
      return;
    }
    const players = [...this.players.values()];
    const ducked = players.filter((p) => p.ducked).length;
    // Almost everybody is enough: one dreamer does not sink the ship.
    const saved = ducked >= Math.ceil(players.length * 0.75);
    this.asteroid = saved ? 0 : this.asteroid - dt;
    if (this.asteroid > 0) return;
    this.asteroid = 0;
    this.asteroidIn = 18 + Math.random() * 10;
    if (!saved) this.health--;
  }

  setup() {
    return { level: this.level, need: this.need, maxHealth: this.maxHealth, controls: this.controls.filter(Boolean) };
  }

  snapshot() {
    return {
      t: 's', time: Math.round(this.time * 1000), health: this.health, done: this.done, asteroid: round1(this.asteroid),
      values: this.controls.map((c) => (c ? c.value : 0)),
      p: [...this.players.values()].map((p) => [p.pid, p.order?.text ?? '', p.order ? round1(Math.max(0, p.order.left / this.allowed)) : 0, p.order ? Math.ceil(p.order.left) : 0, p.ducked ? 1 : 0]),
    };
  }
}
