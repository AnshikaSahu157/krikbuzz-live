import { WebSocketServer } from 'ws';
import { ballsSince } from './match.js';

const clients = new Set();

export function broadcast(matchId, message) {
  const text = JSON.stringify(message);
  for (const ws of clients) {
    if (ws.matchId !== matchId) continue;
    if (ws.bufferedAmount > 1000000) ws.terminate(); // drop a very slow client
    else ws.send(text);
  }
}

export function attachWebSocket(server) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
  wss.on('connection', (ws, req) => {
    const params = new URL(req.url, 'http://localhost').searchParams;
    ws.matchId = params.get('matchId');
    ws.on('error', () => {});
    if (ws.matchId !== 'demo') return ws.close(1008, 'Unknown match');

    // Replay, then subscribe, with no await in between: no ball can be missed
    for (const ball of ballsSince(Number(params.get('since')) || 0)) ws.send(JSON.stringify(ball));
    clients.add(ws);
    ws.on('close', () => clients.delete(ws));
  });
}