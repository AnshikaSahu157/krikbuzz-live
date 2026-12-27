
import { pool } from './db.js';
import { askLLM } from './llm.js';
import { broadcast } from './websocket.js';

const pendingMatches = new Set();

function createFallbackCommentary(ball) {
  const batter = ball.batter || 'The batter';
  const runs = Number(ball.batRuns) || 0;

  if (ball.wicket) {
    return `WICKET! A wicket falls in over ${ball.over}.`;
  }

  if (runs === 6) {
    return `SIX! ${batter} clears the boundary.`;
  }

  if (runs === 4) {
    return `FOUR! ${batter} finds the boundary.`;
  }

  if (runs > 0) {
    return `${batter} takes ${runs} run${runs === 1 ? '' : 's'}.`;
  }

  if (ball.extra) {
    return 'An extra is recorded.';
  }

  return 'No runs from the delivery.';
}

async function saveCommentary(ball, matchId, line) {
  ball.commentary = line;

  await pool.query(`
    UPDATE balls
    SET data = $1::jsonb
    WHERE match = $2 AND seq = $3
  `, [JSON.stringify(ball), matchId, ball.seq]);

  broadcast(matchId, {
    type: 'commentary',
    seq: ball.seq,
    text: line
  });
}

export async function addCommentary(ball) {
  if (process.env.AI_COMMENTARY !== 'on') return;

  const matchId = ball.matchId || 'demo';
  const requestKey = `${matchId}:${ball.seq}`;

  if (pendingMatches.has(requestKey)) return;

  pendingMatches.add(requestKey);

  try {
    // Immediately provide commentary without an API request.
    const fallback = createFallbackCommentary(ball);

    await saveCommentary(ball, matchId, fallback);

    // Prioritize important deliveries and occasional ordinary balls.
    const isImportant =
      ball.wicket ||
      Number(ball.batRuns) === 4 ||
      Number(ball.batRuns) === 6;

    const periodicBall = Number(ball.seq) % 12 === 0;

    if (!isImportant && !periodicBall) return;

    const facts = JSON.stringify({
      over: ball.over,
      ballNo: ball.ball,
      batter: ball.batter,
      bowler: ball.bowler,
      batRuns: ball.batRuns,
      extra: ball.extra,
      wicket: ball.wicket
    });

    const line = await askLLM(
      'Write one short cricket commentary line using only the supplied facts. Do not invent names, shots, fielders or statistics.',
      facts,
      'commentary'
    );

    if (!line) return;

    const numbers = line.match(/\d+/g) || [];
    const allowedNumbers = facts.match(/\d+/g) || [];

    if (numbers.some(n => !allowedNumbers.includes(n))) {
      return;
    }

    await saveCommentary(ball, matchId, line);

  } catch (error) {
    console.error('AI commentary error:', error.message);
  } finally {
    pendingMatches.delete(requestKey);
  }
}
