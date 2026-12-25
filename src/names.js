// Short enough to fit above a character on a phone. There must be more of them than a room has places.
export const NAMES = [
  'Fizzwick', 'Grumbold', 'Zibbo', 'Mirabel', 'Snorri', 'Pompom', 'Quillon', 'Bramble', 'Noodle', 'Vexa',
  'Tumbleweed', 'Orlo', 'Pixie', 'Krumpet', 'Luma', 'Bodo', 'Wobbles', 'Saffron', 'Grizzle', 'Nimbus',
  'Puddle', 'Zephyr', 'Muffin', 'Ragnar', 'Twinkle', 'Gizmo', 'Fern', 'Boomer', 'Kiwi', 'Merlin',
  'Sprocket', 'Yeti', 'Juniper', 'Waffle', 'Draco', 'Pebble', 'Ziggy', 'Marzipan', 'Thorin', 'Blip',
  'Cosmo', 'Hazel', 'Pickles', 'Rumble', 'Stardust', 'Moppet', 'Falkor', 'Biscuit',
];

// The wanted name if it is one of ours and still free, otherwise a random free one.
export function pickName(taken, wanted) {
  const free = NAMES.filter((name) => !taken.includes(name));
  return free.includes(wanted) ? wanted : free[Math.floor(Math.random() * free.length)];
}
