export { Room } from './room.js';

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const room = (code) => env.ROOMS.get(env.ROOMS.idFromName(code));

    if (pathname === '/api/rooms' && request.method === 'POST') {
      for (let attempt = 0; attempt < 30; attempt++) {
        const code = String(1000 + Math.floor(Math.random() * 9000));
        if (await room(code).claim()) return Response.json({ code });
      }
      return Response.json({ error: 'No free room right now' }, { status: 503 });
    }

    const match = pathname.match(/^\/api\/rooms\/(\d{4})(\/ws)?$/);
    if (!match) return new Response('Not found', { status: 404 });
    if (match[2]) return room(match[1]).fetch(request);
    return Response.json({ exists: await room(match[1]).isOpen() });
  },
};
