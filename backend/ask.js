import { db } from './db.js';
import { fail } from './auth.js';
import { latestBall } from './match.js';
import { askLLM } from './llm.js';

const INTENTS = ['score', 'run_rate', 'target', 'top_scorer', 'top_wicket_taker', 'fours', 'sixes'];

export async function ask({ question }) {
  question = String(question || '').trim();
  if (!question || question.length > 200) fail(400, 'Ask a question of up to 200 characters');
  const intent = (await askLLM(`Classify the cricket question as one of: ${INTENTS.join(', ')}, unknown. ` +
    'These cover only the current innings of this match. Anything else is unknown. Reply with the label only.',
    question))?.toLowerCase();
  const last = latestBall();
  if (!last || !INTENTS.includes(intent)) return { answer: "I can't answer that from this match's data." };

  const balls = db.prepare(`SELECT data FROM balls WHERE match='demo'
    AND json_extract(data,'$.game')=? AND json_extract(data,'$.innings')=?`)
    .all(last.game, last.innings).map(r => JSON.parse(r.data));
  const best = (name, value) => {
    const totals = {};
    for (const b of balls) totals[b[name]] = (totals[b[name]] || 0) + value(b);
    const max = Math.max(...Object.values(totals));
    return { names: Object.keys(totals).filter(k => totals[k] === max).join(', '), max };
  };
  const scorer = best('batter', b => b.batRuns);
  const wickets = best('bowler', b => Number(b.wicket));
  const answers = {
    score: `${last.team}: ${last.runs}/${last.wickets} in ${last.overs} overs.`,
    run_rate: `The run rate is ${last.runRate}.`,
    target: last.target ? `The target is ${last.target}.` : 'There is no target in the first innings.',
    top_scorer: `Top scorer: ${scorer.names} with ${scorer.max} runs.`,
    top_wicket_taker: wickets.max ? `Most wickets: ${wickets.names} with ${wickets.max}.` : 'No wickets yet.',
    fours: `${balls.filter(b => b.batRuns === 4).length} fours this innings.`,
    sixes: `${balls.filter(b => b.batRuns === 6).length} sixes this innings.`
  };
  return { answer: answers[intent] };
}