
import { pool } from './db.js';
import { fail } from './auth.js';

export async function ask({ question, matchId = 'demo' }) {
  question = String(question || '').trim();
  matchId = String(matchId || 'demo');

  if (!question || question.length > 200) {
    fail(400, 'Ask a question of up to 200 characters');
  }

  const q = question.toLowerCase();

  // Reject historical or external match questions.
  const externalMatchPattern =
    /\b(world cup|2023|2024|2025|2026|final|semi[- ]final|yesterday|last year|previous match|other match)\b/i;

  if (externalMatchPattern.test(q)) {
    return {
      answer: "I can only answer questions using the selected match's stored data."
    };
  }

  // Identify supported questions about the selected match.
  const intents = [
    {
      name: 'top_scorer',
      pattern: /top scorer|most runs|highest scorer|leading scorer|top batter/
    },
    {
      name: 'top_wicket_taker',
      pattern: /top wicket|most wickets|best bowler|wicket taker/
    },
    {
      name: 'sixes',
      pattern: /\bsixes?\b|\bmaximums?\b/
    },
    {
      name: 'fours',
      pattern: /\bfours?\b|\bboundaries\b/
    },
    {
      name: 'run_rate',
      pattern: /run rate|scoring rate/
    },
    {
      name: 'target',
      pattern: /\btarget\b|\bchase\b/
    },
    {
      name: 'score',
      pattern: /current score|current runs|current wickets|current overs|match status|how is .* playing|how many runs has/
    }
  ];

  const matchedIntent = intents.find(item => item.pattern.test(q));

  if (!matchedIntent) {
    return {
      answer: "I can only answer questions using the selected match's stored data."
    };
  }

  const intent = matchedIntent.name;

  // Get the latest delivery for the selected match.
  const latestResult = await pool.query(`
    SELECT data
    FROM balls
    WHERE match = $1
    ORDER BY seq DESC
    LIMIT 1
  `, [matchId]);

  const last = latestResult.rows[0]?.data;

  if (!last) {
    return {
      answer: 'No match data is available yet.'
    };
  }

  // Get all deliveries from the current innings.
  const ballsResult = await pool.query(`
    SELECT data
    FROM balls
    WHERE match = $1
      AND (data->>'game')::INTEGER = $2
      AND (data->>'innings')::INTEGER = $3
    ORDER BY seq ASC
  `, [matchId, last.game ?? 1, last.innings ?? 1]);

  const balls = ballsResult.rows.map(row => row.data);

  // Calculate player statistics.
  const totals = (field, getValue) => {
    const result = {};

    for (const ball of balls) {
      const name = ball[field];

      if (!name) continue;

      result[name] = (result[name] || 0) + getValue(ball);
    }

    return result;
  };

  const scorer = totals(
    'batter',
    ball => Number(ball.batRuns) || 0
  );

  const wickets = totals(
    'bowler',
    ball => Number(Boolean(ball.wicket))
  );

  const topScorer = Object.entries(scorer)
    .sort((a, b) => b[1] - a[1])[0];

  const topBowler = Object.entries(wickets)
    .sort((a, b) => b[1] - a[1])[0];

  // Prepare answers using stored match data only.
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

    fours: `${balls.filter(ball => Number(ball.batRuns) === 4).length} fours this innings.`,

    sixes: `${balls.filter(ball => Number(ball.batRuns) === 6).length} sixes this innings.`
  };

  console.log('ASK QUESTION RECEIVED:', question);
  console.log('ASK ANSWER GENERATED:', answers[intent]);

  return {
    answer: answers[intent]
  };
}
