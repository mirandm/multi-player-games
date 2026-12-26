import { createView as banana } from './banana.js';
import { createView as bomber } from './bomber.js';
import { createView as brawl } from './brawl.js';
import { createView as paint } from './paint.js';
import { createView as panic } from './panic.js';
import { createView as party } from './party.js';
import { createView as ropeGang } from './rope-gang.js';
import { createView as snake } from './snake.js';

export const GAMES = {
  party: {
    name: 'Snake Party', icon: '🐉', kind: 'Teams from 4', min: 2, button: 'Boost', createView: party,
    controls: { reach: 40, step: 0.08, hold: true },
    how: 'Eat to grow. Longest after 90 seconds wins, or the round ends when somebody reaches 50. Do not run into other snakes: you come back, but short. Boost costs a bit of length. Teammates and your own tail are safe.',
  },
  panic: {
    name: 'Spaceship Panic', icon: '🚀', kind: 'All together', min: 1, levels: true, button: '', createView: panic,
    how: 'Your screen shows an order. The control for it is probably on somebody else’s phone, so shout it out! Listen for yours. When an asteroid comes, everybody tap.',
  },
  'rope-gang': {
    name: 'Rope Gang', icon: '🧗', kind: 'All together', min: 1, levels: true, button: 'Jump', createView: ropeGang,
    how: 'Drag to walk, tap to jump. If a friend falls, quickly walk away from the edge to pull them up. If they let go, the whole rope goes back to the last flag. Jump over the spinning bar!',
  },
  snake: {
    name: 'Family vs. Snake', icon: '🐍', kind: 'All together', min: 1, levels: true, button: 'Jump', createView: snake,
    how: 'Collect the fruit before time runs out. The snake catches people: touch them to free them. You can jump over its body.',
  },
  banana: {
    name: 'Banana Battle', icon: '🍌', kind: 'Teams from 4', min: 2, button: 'Throw', createView: banana,
    controls: { reach: 120, step: 0.012, hold: true },
    how: 'Drag in the direction you want to throw: further is stronger. Press Throw when you are ready, then all bananas fly at once. Watch the wind!',
  },
  bomber: {
    name: 'Bomb Squad', icon: '💣', kind: 'Teams from 4', min: 2, button: 'Bomb', createView: bomber,
    how: 'Blow up crates, collect what is inside and catch the others with your bombs. Up to 3 players it is everyone for themselves. In teams, bombs never hurt your own side, but your own bomb knocks you dizzy. Ghosts throw small bombs from outside: hit somebody and you are back.',
  },
  brawl: {
    name: 'Stick Brawl', icon: '🥊', kind: 'Teams from 4', min: 2, button: 'Hit', createView: brawl,
    how: 'Push the others off before the arena falls apart. Drag sideways to run, up to jump, down to drop. Hit with the button and grab what falls from the sky.',
  },
  paint: {
    name: 'Paint War', icon: '🎨', kind: 'Teams from 4', min: 2, button: 'Dash', createView: paint,
    controls: { reach: 40, step: 0.12, hold: true },
    how: 'The first side with 60% of the map wins; after 80 seconds the biggest area does. Leave your colour, draw a loop and come back: everything inside is yours. If an enemy crosses your open line, you start again at home.',
  },
};
