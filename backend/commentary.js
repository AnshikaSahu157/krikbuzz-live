
import { db } from './db.js';
import { askLLM } from './llm.js';
import { broadcast } from './websocket.js';

// Prevent duplicate and excessive AI commentary requests.
const lastCommentaryByMatch = new Map();
const pendingMatches = new Set();

const COMMENTARY_INTERVAL = 30;
const COMMENTARY_COOLDOWN_MS = 30000;
const lastRequestAtByMatch = new Map();

export async function addCommentary(ball) {
  if (process.env.AI_COMMENTARY !== 'on') return;

  const matchId = ball.matchId || 'demo';
  const now = Date.now();
const lastRequestAt = lastRequestAtByMatch.get(matchId) || 0;

if (now - lastRequestAt < COMMENTARY_COOLDOWN_MS) {
  return;
}

  // Do not send multiple simultaneous AI requests for one match.
  if (pendingMatches.has(matchId)) return;

  const lastSeq = lastCommentaryByMatch.get(matchId) || 0;

  // Generate commentary every 3 deliveries.
  // Wickets and boundaries get priority.
  const isImportant =
    ball.wicket ||
    ball.batRuns === 4 ||
    ball.batRuns === 6;

  if (!isImportant && ball.seq - lastSeq < COMMENTARY_INTERVAL) {
    return;
  }

  const {
    over,
    ball: ballNo,
    batter,
    bowler,
    batRuns,
    extra,
    wicket
  } = ball;

  const facts = JSON.stringify({
    over,
    ballNo,
    batter,
    bowler,
    batRuns,
    extra,
    wicket
  });

  pendingMatches.add(matchId);

  // Record the attempt to prevent repeated requests.
  lastCommentaryByMatch.set(matchId, ball.seq);
  lastRequestAtByMatch.set(matchId, Date.now());

  try {
    const line = await askLLM(
      'Write one short cricket commentary line using only the supplied data. Do not invent names, shots, fielders or statistics.',
      facts
    );

    if (!line) return;

    const numbers = line.match(/\d+/g) || [];
    const allowedNumbers = facts.match(/\d+/g) || [];

    if (numbers.some(n => !allowedNumbers.includes(n))) return;

    ball.commentary = line;

    db.prepare(
      'UPDATE balls SET data = ? WHERE seq = ?'
    ).run(JSON.stringify(ball), ball.seq);

    broadcast(matchId, {
      type: 'commentary',
      seq: ball.seq,
      text: line
    });

  } catch (error) {
    console.error('AI commentary error:', error.message);
  } finally {
    pendingMatches.delete(matchId);
  }
}
