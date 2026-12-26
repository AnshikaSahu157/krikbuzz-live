
import { pool } from './db.js';
import { fail } from './auth.js';
import { latestBall, inningsOver, getMatchMaxBalls } from './match.js';

const BUCKETS = ['0-5', '6-10', '11+'];

export async function openOver(matchId = 'demo') {
  const b = await latestBall(matchId);

  if (!b) {
    return { game: 1, innings: 1, over: 1 };
  }

  const maxBalls = await getMatchMaxBalls(matchId);
  const maxOvers = maxBalls / 6;

  if (!inningsOver(b) && b.over < maxOvers) {
    return {
      game: b.game,
      innings: b.innings,
      over: b.over + 1
    };
  }

  return b.innings === 1
    ? { game: b.game, innings: 2, over: 1 }
    : { game: b.game + 1, innings: 1, over: 1 };
}

export async function predict(
  user,
  { innings, over, bucket, matchId = 'demo' }
) {
  if (!BUCKETS.includes(bucket)) {
    fail(400, 'Bucket must be 0-5, 6-10 or 11+');
  }

  const open = await openOver(matchId);

  if (
    Number(innings) !== open.innings ||
    Number(over) !== open.over
  ) {
    fail(409, 'That over is locked');
  }

  const saved = await pool.query(`
    INSERT INTO predictions
      (match_id, user_id, game, innings, over_no, bucket, points)
    VALUES ($1, $2, $3, $4, $5, $6, NULL)
    ON CONFLICT (match_id, user_id, game, innings, over_no)
    DO NOTHING
    RETURNING id
  `, [
    matchId,
    user.id,
    open.game,
    open.innings,
    open.over,
    bucket
  ]);

  if (saved.rowCount === 0) {
    fail(409, 'You already predicted this over');
  }

  return { ok: true };
}

export async function settle(ball) {
  const overDone = !ball.extra && ball.legalBalls % 6 === 0;

  if (!overDone && !inningsOver(ball)) {
    return;
  }

  const matchId = ball.matchId || 'demo';

  const result = await pool.query(`
    SELECT COALESCE(
      SUM(COALESCE((data->>'totalRuns')::INTEGER, 0)),
      0
    ) AS runs
    FROM balls
    WHERE match = $1
      AND (data->>'game')::INTEGER = $2
      AND (data->>'innings')::INTEGER = $3
      AND (data->>'over')::INTEGER = $4
  `, [matchId, ball.game, ball.innings, ball.over]);

  const runs = Number(result.rows[0].runs);

  const right = runs <= 5 ? 0 : runs <= 10 ? 1 : 2;

  const rows = await pool.query(`
    SELECT id, bucket
    FROM predictions
    WHERE match_id = $1
      AND game = $2
      AND innings = $3
      AND over_no = $4
      AND points IS NULL
  `, [matchId, ball.game, ball.innings, ball.over]);

  for (const row of rows.rows) {
    const gap = Math.abs(BUCKETS.indexOf(row.bucket) - right);
    const points = [10, 3, 0][gap];

    await pool.query(`
      UPDATE predictions
      SET points = $1
      WHERE id = $2
    `, [points, row.id]);
  }
}

export async function leaderboard(matchId = 'demo') {
  const result = await pool.query(`
    SELECT
      u.name,
      SUM(p.points) AS points
    FROM predictions p
    JOIN users u ON u.id = p.user_id
    WHERE p.match_id = $1
      AND p.points IS NOT NULL
    GROUP BY u.id, u.name
    ORDER BY SUM(p.points) DESC
    LIMIT 20
  `, [matchId]);

  return result.rows.map(row => ({
    ...row,
    points: Number(row.points)
  }));
}
