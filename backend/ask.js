
import { db } from './db.js';
import { fail } from './auth.js';

export async function ask({ question, matchId = 'demo' }) {
  question = String(question || '').trim();
  matchId = String(matchId || 'demo');

  if (!question || question.length > 200) {
    fail(400, 'Ask a question of up to 200 characters');
  }

  // Get the latest delivery from the selected match.
  const latestRow = db.prepare(`
    SELECT data
    FROM balls
    WHERE match = ?
    ORDER BY seq DESC
    LIMIT 1
  `).get(matchId);

  if (!latestRow) {
    return {
      answer: 'No match data is available yet.'
    };
  }

  const last = JSON.parse(latestRow.data);

  // Identify supported questions locally.
  // No Groq API call is needed.
  const q = question.toLowerCase();

  let intent = 'unknown';

  if (
    /top scorer|most runs|highest scorer|leading scorer|top batter/.test(q)
  ) {
    intent = 'top_scorer';
  } else if (
    /top wicket|most wickets|best bowler|wicket taker/.test(q)
  ) {
    intent = 'top_wicket_taker';
  } else if (/\bsixes?\b|\bmaximums?\b/.test(q)) {
    intent = 'sixes';
  } else if (/\bfours?\b|\bboundaries\b/.test(q)) {
    intent = 'fours';
  } else if (/run rate|scoring rate/.test(q)) {
    intent = 'run_rate';
  } else if (/\btarget\b|\bchase\b/.test(q)) {
    intent = 'target';
  } else if (
    /\bscore\b|\bruns?\b|\bwickets?\b|\bovers?\b|progressing|match status/.test(q)
  ) {
    intent = 'score';
  }

  if (intent === 'unknown') {
    return {
      answer: "I can't answer that from this match's data."
    };
  }

  // Fetch deliveries from the selected match and current innings.
  const balls = db.prepare(`
    SELECT data
    FROM balls
    WHERE match = ?
      AND json_extract(data, '$.game') = ?
      AND json_extract(data, '$.innings') = ?
    ORDER BY seq ASC
  `).all(matchId, last.game ?? 1, last.innings ?? 1)
    .map(row => JSON.parse(row.data));

  const totals = (field, getValue) => {
    const result = {};

    for (const ball of balls) {
      const name = ball[field];

      if (!name) continue;

      result[name] = (result[name] || 0) + getValue(ball);
    }

    return result;
  };

  const scorer = totals('batter', ball => ball.batRuns ?? 0);
  const wickets = totals('bowler', ball => Number(Boolean(ball.wicket)));

  const topScorer = Object.entries(scorer)
    .sort((a, b) => b[1] - a[1])[0];

  const topBowler = Object.entries(wickets)
    .sort((a, b) => b[1] - a[1])[0];

  const answers = {
    score: `${last.team}: ${last.runs}/${last.wickets} in ${last.overs} overs.`,

    run_rate: `The run rate is ${last.runRate}.`,

    target: last.target
      ? `The target is ${last.target}.`
      : 'There is no target in the first innings.',

    top_scorer: topScorer
      ? `Top scorer: ${topScorer[0]} with ${topScorer[1]} runs.`
      : 'No batting data is available yet.',

    top_wicket_taker: topBowler?.[1]
      ? `Most wickets: ${topBowler[0]} with ${topBowler[1]} wickets.`
      : 'No wickets yet.',

    fours: `${balls.filter(ball => ball.batRuns === 4).length} fours this innings.`,

    sixes: `${balls.filter(ball => ball.batRuns === 6).length} sixes this innings.`
  };

  return {
    answer: answers[intent]
  };
}
