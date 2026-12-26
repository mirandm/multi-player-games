import { shuffle } from './teams.js';

const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

// [what is counted, smallest number worth mentioning, icon, title, comment]
// Comments state the player's own number, never "the most" or "the worst". Laugh with people, not at them.
const AWARDS = {
  'rope-gang': [
    ['saves', 1, '💪', 'Human crane', (n) => `Pulled up ${many(n, 'friend')}. Please help with the shopping bags next.`],
    ['falls', 2, '🪂', 'Gravity tester', (n) => `Fell off ${times(n)}. Gravity still works, thanks for checking.`],
    ['jumps', 8, '🦘', 'Part kangaroo', (n) => `${many(n, 'jump')}. The floor must have been very hot.`],
    ['bumps', 1, '🎳', 'Bowling pin', (n) => `Got knocked over ${times(n)}. The obstacles say hello.`],
    ['plates', 1, '🚪', 'Doorkeeper', (n) => `Opened ${many(n, 'gate')}. Somebody has to hold the door.`],
    ['idle', 12, '🌻', 'Enjoying the view', (n) => `Stood still for ${n} seconds. Some call it strategy.`],
    ['steps', 25, '👟', 'Marathon runner', (n) => `Walked ${n} metres. With luggage.`],
  ],
  snake: [
    ['fruit', 3, '🍓', 'Vitamin bomb', (n) => `Collected ${many(n, 'piece')} of fruit. Mum is proud.`],
    ['freed', 1, '🦸', 'Superhero', (n) => `Set ${many(n, 'friend')} free. The cape is in the post.`],
    ['caught', 1, '🍽️', 'Snake snack', (n) => `Got caught ${times(n)}. Apparently delicious.`],
    ['hunted', 8, '🧲', 'Snake magnet', (n) => `Hunted for ${n} seconds. It must be the perfume.`],
    ['jumps', 8, '🐸', 'Frog in disguise', (n) => `${many(n, 'jump')}. Ribbit.`],
    ['idle', 10, '🧘', 'Zen master', (n) => `Kept calm for ${n} seconds, next to a giant snake.`],
    ['steps', 25, '🏃', 'Always on the run', (n) => `Ran ${n} metres. Dessert is well deserved.`],
  ],
  banana: [
    ['hits', 1, '🎯', 'Banana sniper', (n) => `Hit ${many(n, 'monkey')}. Never play darts with this one.`],
    ['ouch', 1, '🤕', 'Banana catcher', (n) => `Caught ${many(n, 'banana')}. With the face.`],
    ['holes', 4, '🏗️', 'Demolition expert', (n) => `Made ${many(n, 'hole')} in the city. The mayor would like a word.`],
    ['own', 1, '🔨', 'Home improver', (n) => `Blew up their own side ${times(n)}. It needed more windows anyway.`],
    ['lost', 1, '🛰️', 'Space programme', (n) => `Sent ${many(n, 'banana')} out of the picture. Greetings from orbit.`],
    ['ghostHits', 1, '👻', 'Party ghost', (n) => `Hit ${many(n, 'monkey')} from the afterlife. Boo!`],
  ],
  bomber: [
    ['hits', 1, '💥', 'Bomb expert', (n) => `Caught ${many(n, 'opponent')}. Please keep away from the kitchen.`],
    ['crates', 6, '📦', 'Unboxing star', (n) => `Opened ${many(n, 'crate')}. No scissors needed.`],
    ['oops', 1, '🙈', 'Own worst enemy', (n) => `Got surprised by a homemade bomb ${times(n)}. It had such a short fuse.`],
    ['items', 2, '🛍️', 'Shopping spree', (n) => `Collected ${many(n, 'extra')}. Cash or card?`],
    ['comebacks', 1, '🧟', 'Back from beyond', (n) => `Returned from the ghosts ${times(n)}. It was boring over there.`],
    ['chickens', 1, '🐔', 'Poultry farmer', (n) => `Released ${many(n, 'chicken')}. The eggs are ticking.`],
    ['kicks', 1, '⚽', 'Striker', (n) => `Kicked away ${many(n, 'bomb')}. The national team has called.`],
    ['bombs', 5, '🎆', 'Fireworks fan', (n) => `Laid ${many(n, 'bomb')}. Happy New Year!`],
  ],
  party: [
    ['kills', 1, '🕸️', 'Trap builder', (n) => `${many(n, 'snake')} ran into this tail. Nobody saw it coming.`],
    ['longest', 20, '📏', 'Long story', (n) => `Grew to a length of ${n}. That needs a bigger sofa.`],
    ['crashes', 2, '💫', 'Crash test dummy', (n) => `Crashed ${times(n)}. All in the name of science.`],
    ['food', 12, '🍽️', 'Healthy appetite', (n) => `Ate ${many(n, 'snack')}. Still asking about dessert.`],
    ['cuts', 1, '💇', 'Hairdresser', (n) => `Gave ${many(n, 'snake')} an unrequested trim.`],
    ['powers', 2, '🎁', 'Collector', (n) => `Grabbed ${many(n, 'power-up')}. Sharing is for later.`],
    ['boosts', 6, '🏎️', 'Speed demon', (n) => `Boosted ${times(n)}. Where is the fire?`],
  ],
  panic: [
    ['did', 3, '🔧', 'Chief mechanic', (n) => `Worked ${many(n, 'control')} on command. Please fix the dishwasher next.`],
    ['heard', 3, '📣', 'Loud and clear', (n) => `Got ${many(n, 'order')} carried out. What a voice.`],
    ['wrong', 4, '🎹', 'Button pianist', (n) => `Pressed ${many(n, 'thing')} nobody asked for. Lovely melody.`],
    ['missed', 2, '🙉', 'Lost in space', (n) => `${many(n, 'order')} never arrived. Maybe try shouting.`],
    ['ducks', 1, '☄️', 'Asteroid dodger', (n) => `Ducked ${times(n)}. Excellent reflexes.`],
  ],
  brawl: [
    ['pushes', 3, '🥊', 'Pushy person', (n) => `Landed ${many(n, 'hit')}. Nothing personal, of course.`],
    ['ouch', 3, '🏓', 'Ping-pong ball', (n) => `Got hit ${times(n)} and kept bouncing.`],
    ['fish', 1, '🐟', 'Fishmonger', (n) => `Slapped people with a fish ${times(n)}. Fresh today!`],
    ['snow', 1, '☃️', 'Winter sports fan', (n) => `Hit ${times(n)} with snowballs. Even in summer.`],
    ['rockets', 1, '🚀', 'Rocket scientist', (n) => `Fired ${many(n, 'rocket')}. Safety goggles recommended.`],
    ['dives', 1, '🤿', 'Free diver', (n) => `Jumped into the void ${times(n)}, without any help.`],
    ['jumps', 12, '🐇', 'Bunny hopper', (n) => `${many(n, 'jump')}. Does the floor bite?`],
    ['grabs', 2, '🧺', 'Bargain hunter', (n) => `Picked up ${many(n, 'thing')} from the sky. All for free.`],
  ],
  paint: [
    ['area', 60, '🎨', 'Real estate tycoon', (n) => `Painted ${n} squares. The rent is due on Monday.`],
    ['loop', 40, '🗺️', 'Big thinker', (n) => `Grabbed ${n} squares in one single loop. Subtle.`],
    ['cuts', 1, '✂️', 'Line cutter', (n) => `Cut ${many(n, 'enemy line')}. Snip snap.`],
    ['caught', 1, '🧵', 'Lost the thread', (n) => `Had the line cut ${times(n)}. Art is suffering.`],
    ['dashes', 5, '⚡', 'Always in a hurry', (n) => `Dashed ${times(n)}. Is dinner ready?`],
    ['idle', 12, '🖼️', 'Admiring the art', (n) => `Stood still for ${n} seconds to enjoy the painting.`],
    ['brave', 30, '🧭', 'Explorer', (n) => `Drew a line of ${n} squares far from home. Sent no postcard.`],
  ],
};

// For everybody without a number that stands out.
const EXTRAS = [
  ['🕶️', 'Undercover', 'Moved so smoothly that nobody noticed. Very suspicious.'],
  ['🍀', 'Lucky charm', 'Things went better with this person around. Probably.'],
  ['🧃', 'Cool as juice', 'Not a single drop of sweat.'],
  ['🎩', 'Pure elegance', 'Played with style. The points came second.'],
  ['🥷', 'Silent ninja', 'Was here. Was there. Was gone.'],
  ['🧠', 'Mastermind', 'It was all part of the plan. Which plan? Exactly.'],
  ['🎬', 'Best supporting role', 'The award goes to the living-room sofa and this player.'],
  ['🦉', 'Wise owl', 'Watched, learned, and will strike next round.'],
  ['🍕', 'Saving energy', 'Is keeping strength for the snacks.'],
  ['🌈', 'Good vibes only', 'Made the whole room friendlier.'],
  ['🐢', 'Steady turtle', 'Slow and steady wins the next one.'],
  ['🎲', 'Wild card', 'Nobody knows what comes next. This player neither.'],
  ['📱', 'Thumb athlete', 'The thumbs need a holiday now.'],
  ['🧊', 'Ice cold', 'Nerves of steel, fingers of ice.'],
  ['🎈', 'Light as a feather', 'Floated through the round.'],
  ['🥇', 'Champion of hearts', 'The scoreboard cannot measure this.'],
  ['🔋', 'Fully charged', 'Unlike the phone, by the look of it.'],
  ['🗿', 'Poker face', 'Showed no emotion at all. Impressive.'],
  ['🎻', 'Fine artist', 'Every move was a small concert.'],
  ['🦄', 'One of a kind', 'They do not make them like this any more.'],
];

// One comment per player and no comment twice. Each goes to the player it fits best, compared to the group.
export function giveAwards(gameId, players) {
  const list = shuffle([...players.values()]);
  const count = (p, key) => Math.round(p.stats?.[key] ?? 0);
  const offers = [];
  for (const award of AWARDS[gameId]) {
    const [key, least] = award;
    const average = list.reduce((sum, p) => sum + count(p, key), 0) / list.length;
    for (const p of list) if (count(p, key) >= least) offers.push({ p, award, fit: count(p, key) / (average + least / 2) });
  }
  offers.sort((a, b) => b.fit - a.fit);

  const given = new Map(), used = new Set();
  for (const { p, award } of offers) {
    if (given.has(p.pid) || used.has(award)) continue;
    const [key, , icon, title, comment] = award;
    used.add(award);
    given.set(p.pid, { pid: p.pid, icon, title, text: comment(count(p, key)) });
  }
  const extras = shuffle(EXTRAS);
  for (const p of list) {
    if (given.has(p.pid)) continue;
    const [icon, title, text] = extras.pop();
    given.set(p.pid, { pid: p.pid, icon, title, text });
  }
  return [...given.values()];
}

export function tally(p, key, amount = 1) {
  p.stats ??= {};
  p.stats[key] = (p.stats[key] ?? 0) + amount;
}

// Walking and standing still, for the games where people walk around. 40 units look like one metre.
export function tallyWalk(p, dt) {
  const moving = Math.hypot(p.ix, p.iy) > 0.1;
  tally(p, moving ? 'steps' : 'idle', moving ? (Math.hypot(p.vx, p.vy) * dt) / 40 : dt);
}
