
import { db } from './db.js';
import { askLLM } from './llm.js';
import { broadcast } from './websocket.js';

export async function addCommentary(ball) {
  if (process.env.AI_COMMENTARY !== 'on') return;

  const {
    over,
    ball: ballNo,
    batter,
    bowler,
    batRuns,
    extra,
    wicket,
    matchId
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

    broadcast(matchId || 'demo', {
      type: 'commentary',
      seq: ball.seq,
      text: line
    });

  } catch (error) {
    console.error('AI commentary error:', error.message);
  }
}
