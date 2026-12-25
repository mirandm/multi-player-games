# multi-player-games

Quick party games for phones. One person opens a room, everyone else scans the QR code or enters the 4-digit number. No app, no accounts, up to 20 players.

## Games

**Rope Gang** (co-op): groups of 3-4 are tied together and have to reach the goal. Whoever falls hangs on the rope until the others pull them up. If a whole rope falls, it restarts at the last checkpoint and the obstacles slow down a little. A round is won only when every rope has arrived.

Drag to walk, tap to jump. On a laptop: arrow keys and space.

A TV or laptop can show the whole group: open the room and choose "Use this screen as the TV instead".

## Put it online

Needs a free [Cloudflare](https://dash.cloudflare.com/sign-up) account and Node.js.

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
| `src/rope-gang.js` | Rope Gang rules and physics |
| `src/course.js` | Random courses, sections per level |
| `public/main.js` | Screens and connection |
| `public/rope-gang.js` | Rope Gang drawing |
| `public/shared/course.js` | Moving parts, used by server and phones |

`npm test` checks the rules and lets simple bots play the courses.
