
import { WebSocketServer } from 'ws';
import { ballsSince } from './match.js';
import { db } from './db.js';

const clients = new Set();

export function broadcast(matchId, message) {
  const text = JSON.stringify(message);

  for (const ws of clients) {
    if (ws.matchId !== matchId) continue;

    if (ws.bufferedAmount > 1000000) {
      ws.terminate();
    } else if (ws.readyState === 1) {
      ws.send(text);
    }
  }
}

export function attachWebSocket(server) {
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 1024
  });

  wss.on('connection', (ws, req) => {
    const params = new URL(req.url, 'http://localhost').searchParams;

    const matchId = params.get('matchId');
    const since = Math.max(0, Number(params.get('since')) || 0);

    const match = db.prepare(
      'SELECT id FROM matches WHERE id = ?'
    ).get(matchId);

    if (!match) {
      return ws.close(1008, 'Unknown match');
    }

    ws.matchId = matchId;
    ws.on('error', () => {});

    // Replay missed deliveries before subscribing to live updates.
    for (const ball of ballsSince(since, matchId)) {
      ws.send(JSON.stringify(ball));
    }

    clients.add(ws);

    ws.on('close', () => clients.delete(ws));
  });
}
