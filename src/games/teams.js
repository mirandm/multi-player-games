export function shuffle(list) {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// Two random teams, as equal as possible. With odd numbers, chance decides who has one more.
export function splitTeams(pids) {
  const teams = [[], []];
  shuffle(pids).forEach((pid, i) => teams[i % 2].push(pid));
  return Math.random() < 0.5 ? teams : teams.reverse();
}
