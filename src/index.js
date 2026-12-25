import { shuffle } from './games/teams.js';

export { Room } from './room.js';

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const room = (code) => env.ROOMS.get(env.ROOMS.idFromName(code));

    if (pathname === '/api/rooms' && request.method === 'POST') {
      const codes = shuffle(Array.from({ length: 90 }, (_, i) => String(10 + i)));
      for (const code of codes.slice(0, 45)) {
        if (await room(code).claim()) return Response.json({ code });
      }
      return Response.json({ error: 'No free room right now' }, { status: 503 });
    }

    const match = pathname.match(/^\/api\/rooms\/(\d{2})(\/ws)?$/);
    if (!match) return new Response('Not found', { status: 404 });
    if (match[2]) return room(match[1]).fetch(request);
    return Response.json({ exists: await room(match[1]).isOpen() });
  },
};
