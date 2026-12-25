export function shuffle(list) {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// Up to 3 players: everybody for themselves, each one a "team" of one.
// From 4: two random teams, as equal as possible. With odd numbers, chance decides who has one more.
export function splitTeams(pids) {
  if (pids.length <= 3) return shuffle(pids).map((pid) => [pid]);
  const teams = [[], []];
  shuffle(pids).forEach((pid, i) => teams[i % 2].push(pid));
  return Math.random() < 0.5 ? teams : teams.reverse();
}

// The index of the single highest score, or null when the top is shared.
export function best(scores) {
  const top = Math.max(...scores);
  return scores.filter((s) => s === top).length === 1 ? scores.indexOf(top) : null;
}
