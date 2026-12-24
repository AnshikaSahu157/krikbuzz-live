import { db } from './db.js';
import { askLLM } from './llm.js';
import { broadcast } from './websocket.js';

export async function addCommentary(ball) {
  if (process.env.AI_COMMENTARY !== 'on') return;
  const { over, ball: ballNo, batter, bowler, batRuns, extra, wicket } = ball;
  const facts = JSON.stringify({ over, ballNo, batter, bowler, batRuns, extra, wicket });
  const line = await askLLM('Write one short line of cricket commentary using only this data. ' +
    'Do not add names, shots, fielders or statistics.', facts);
  if (!line) return; // keep the template line
  const numbers = line.match(/\d+/g) || [];
  if (numbers.some(n => !(facts.match(/\d+/g) || []).includes(n))) return;
  ball.commentary = line;
  db.prepare('UPDATE balls SET data=? WHERE seq=?').run(JSON.stringify(ball), ball.seq);
  broadcast('demo', { type: 'commentary', seq: ball.seq, text: line });
}