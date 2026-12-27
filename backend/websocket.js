
import { WebSocketServer } from 'ws';
import { ballsSince, getMatchTeams } from './match.js';
import { pool } from './db.js';

const clients = new Set();

export function broadcast(matchId, message) {
  const text = JSON.stringify(message);

  for (const ws of clients) {
    if (ws.matchId !== matchId) continue;

    // Buffer live messages while missed deliveries are being replayed.
    if (ws.replaying) {
      ws.pendingMessages.push(message);
      continue;
    }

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

  wss.on('connection', async (ws, req) => {
    const params = new URL(
      req.url,
      'http://localhost'
    ).searchParams;

    const matchId = params.get('matchId');
    const since = Math.max(
      0,
      Number(params.get('since')) || 0
    );

    ws.on('error', () => {});

    if (!matchId) {
      return ws.close(1008, 'Unknown match');
    }

    try {
      const match = await pool.query(
        'SELECT id FROM matches WHERE id = $1',
        [matchId]
      );

      if (!match.rows.length) {
        return ws.close(1008, 'Unknown match');
      }

      ws.matchId = matchId;
      ws.replaying = true;
      ws.pendingMessages = [];

      // Subscribe before fetching missed deliveries.
      clients.add(ws);

      const missedBalls = await ballsSince(since, matchId);

      if (ws.readyState !== 1) {
        clients.delete(ws);
        return;
      }

      let lastReplayedSeq = since;

      // Replay missed deliveries in sequence order.
      for (const ball of missedBalls) {
        ws.send(JSON.stringify(ball));
        lastReplayedSeq = Math.max(
          lastReplayedSeq,
          Number(ball.seq) || 0
        );
      }

      // Send live messages collected during replay.
      // Send live messages collected during replay.
for (const message of ws.pendingMessages) {
  // Skip balls already delivered during replay.
  if (
    message.type === 'ball' &&
    Number(message.seq) <= lastReplayedSeq
  ) {
    continue;
  }

  if (ws.readyState !== 1) break;

  ws.send(JSON.stringify(message));

  // Track the latest ball sequence delivered.
  if (message.type === 'ball') {
    lastReplayedSeq = Math.max(
      lastReplayedSeq,
      Number(message.seq) || 0
    );
  }
}

      ws.pendingMessages = [];
      ws.replaying = false;

    } catch (error) {
      console.error('WebSocket connection error:', error);
      clients.delete(ws);

      if (ws.readyState === 1) {
        ws.close(1011, 'Connection error');
      }
    }

    ws.on('close', () => {
      clients.delete(ws);
    });
  });
}
