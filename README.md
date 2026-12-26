# multi-player-games

Quick party games for phones. One person opens a room, everyone else scans the QR code or enters the 2-digit number. No app, no accounts, no typing (everyone gets a unique fantasy name), up to 20 players per room.

## Games

| Game | Type | In short |
|---|---|---|
| Rope Gang | Co-op, 1+ | Tied together, reach the goal, pull up whoever falls |
| Family vs. Snake | Co-op, 1+ | Collect fruit, free the people the snake catches |
| Banana Battle | 2+ | Everyone aims, then all bananas fly at once |
| Bomb Squad | 2+ | Blow up crates and opponents, ghosts can fight their way back |
| Snake Party | 2+ | Classic snake: eat, grow, grab power-ups. Longest after 90 seconds wins |
| Spaceship Panic | Co-op, 1+ | Shout orders, work the controls on your own phone, dodge asteroids |
| Stick Brawl | 2+ | Push the others off a collapsing arena, 5 fights |
| Paint War | 2+ | Draw loops to claim ground, first to 60% wins (or most area after 80 seconds) |

In Banana Battle, Bomb Squad, Stick Brawl, Paint War and Snake Party, up to 3 players play all against all; from 4 they are split into two random teams.

There are 90 room numbers. A room is given back once it has been empty for about half an hour. Anyone who knows the address could guess a number and join.

**Rope Gang** (co-op): groups of 3-4 are tied together and have to reach the goal. Whoever falls can't climb back alone: the others have about 7 seconds to pull them up by walking away, and get dragged to the edge if they don't. Otherwise the whole rope restarts at the last flag, and the obstacles slow down a little. A round is won only when every rope has arrived.

Drag to walk, tap to jump. On a laptop: arrow keys and space.

A TV or laptop can show the whole group: open the room and choose "Use this screen as the TV instead".

After each game everybody gets a short, friendly comment based on what they did (texts in `src/games/awards.js`). The host then starts a new round or picks another game.

## Install as an app

iPhone (Safari): Share, then "Add to Home Screen". Android (Chrome): menu, then "Add to Home screen" or "Install app". It still needs internet.

## Put it online

The Cloudflare project is connected to this repository: a push to `main` goes live by itself.

To deploy by hand you need Node.js:

```
npm install
npx wrangler login
npm run deploy
```

The last command prints the public address. Deploying ends any round in progress.

The free plan has daily limits. Rough estimate: several hours of play per day with 12 people. When the limit is reached, the game stops working until midnight UTC.

## Try it locally

```
npm install
npm run dev
```

Phones on the same WiFi can open `http://<your computer's IP>:8787`.

## Code

| File | What it does |
|---|---|
| `src/index.js` | Opens rooms and forwards connections |
| `src/room.js` | One room: players, host, reconnects, game loop. Works for any game |
| `src/games/` | Rules and physics, one file per game (`course.js` builds the Rope Gang courses) |
| `public/main.js` | Screens and connection |
| `public/games/` | Drawing, one file per game. `index.js` lists the games with their texts |
| `public/draw.js` | Shared drawing: camera, characters, smooth movement |
| `public/shared/course.js` | Moving parts, used by server and phones |

To add a game: a rules class in `src/games/`, a view in `public/games/`, and one line each in `src/room.js` and `public/games/index.js`.

`npm test` checks the rules and lets simple bots play every game.
