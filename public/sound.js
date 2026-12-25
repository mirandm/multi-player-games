let audio = null;

// Phones only allow sound after a touch.
export function unlockSound() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!audio && Audio) audio = new Audio();
  if (audio?.state === 'suspended') audio.resume();
}

// Each note: [start frequency, end frequency, start time, duration]
const SOUNDS = {
  jump: [[320, 620, 0, 0.13]],
  fall: [[420, 140, 0, 0.35]],
  saved: [[520, 520, 0, 0.08], [780, 780, 0.09, 0.14]],
  boom: [[160, 40, 0, 0.3], [90, 30, 0, 0.35]],
  hit: [[240, 110, 0, 0.1]],
  gate: [[390, 390, 0, 0.1], [520, 520, 0.1, 0.1], [650, 650, 0.2, 0.18]],
  tick: [[440, 440, 0, 0.1]],
  go: [[880, 880, 0, 0.3]],
  win: [[523, 523, 0, 0.14], [659, 659, 0.14, 0.14], [784, 784, 0.28, 0.14], [1047, 1047, 0.42, 0.4]],
  lose: [[392, 392, 0, 0.2], [330, 330, 0.2, 0.2], [262, 262, 0.4, 0.4]],
};

export function play(name) {
  if (audio?.state !== 'running') return;
  for (const [from, to, at, length] of SOUNDS[name]) {
    const start = audio.currentTime + at;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.type = 'triangle';
    tone.frequency.setValueAtTime(from, start);
    tone.frequency.exponentialRampToValueAtTime(to, start + length);
    volume.gain.setValueAtTime(0.16, start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + length);
    tone.connect(volume).connect(audio.destination);
    tone.start(start);
    tone.stop(start + length);
  }
}
