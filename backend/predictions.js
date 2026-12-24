
import { db } from './db.js';
import { fail } from './auth.js';
import { latestBall, inningsOver } from './match.js';

// Create the updated table for new installations.
db.exec(`
  CREATE TABLE IF NOT EXISTS predictions (
    match_id TEXT NOT NULL DEFAULT 'demo',
    user_id INTEGER NOT NULL,
    game INTEGER NOT NULL,
    innings INTEGER NOT NULL,
    over_no INTEGER NOT NULL,
    bucket TEXT NOT NULL,
    points INTEGER,
    UNIQUE(match_id, user_id, game, innings, over_no)
  )
`);

// Migrate existing predictions without losing their data.
const columns = db.prepare('PRAGMA table_info(predictions)').all();

if (!columns.some(column => column.name === 'match_id')) {
  db.exec(`
    BEGIN;

    CREATE TABLE predictions_new (
      match_id TEXT NOT NULL DEFAULT 'demo',
      user_id INTEGER NOT NULL,
      game INTEGER NOT NULL,
      innings INTEGER NOT NULL,
      over_no INTEGER NOT NULL,
      bucket TEXT NOT NULL,
      points INTEGER,
      UNIQUE(match_id, user_id, game, innings, over_no)
    );

    INSERT INTO predictions_new
      (match_id, user_id, game, innings, over_no, bucket, points)
    SELECT
      'demo', user_id, game, innings, over_no, bucket, points
    FROM predictions;

    DROP TABLE predictions;

    ALTER TABLE predictions_new RENAME TO predictions;

    COMMIT;
  `);
}

const BUCKETS = ['0-5', '6-10', '11+'];

export function openOver(matchId = 'demo') {
  const b = latestBall(matchId);

  if (!b) return { game: 1, innings: 1, over: 1 };

  if (!inningsOver(b) && b.over < 20) {
    return { game: b.game, innings: b.innings, over: b.over + 1 };
  }

  return b.innings === 1
    ? { game: b.game, innings: 2, over: 1 }
    : { game: b.game + 1, innings: 1, over: 1 };
}

export function predict(user, { innings, over, bucket, matchId = 'demo' }) {
  if (!BUCKETS.includes(bucket)) {
    fail(400, 'Bucket must be 0-5, 6-10 or 11+');
  }

  const open = openOver(matchId);

  if (Number(innings) !== open.innings || Number(over) !== open.over) {
    fail(409, 'That over is locked');
  }

  const saved = db.prepare(`
    INSERT OR IGNORE INTO predictions
      (match_id, user_id, game, innings, over_no, bucket, points)
    VALUES (?, ?, ?, ?, ?, ?, NULL)
  `).run(matchId, user.id, open.game, open.innings, open.over, bucket);

  if (!saved.changes) {
    fail(409, 'You already predicted this over');
  }

  return { ok: true };
}

export function settle(ball) {
  const overDone = !ball.extra && ball.legalBalls % 6 === 0;

  if (!overDone && !inningsOver(ball)) return;

  const matchId = ball.matchId || 'demo';

  const result = db.prepare(`
    SELECT COALESCE(SUM(json_extract(data, '$.totalRuns')), 0) AS runs
    FROM balls
    WHERE match = ?
      AND json_extract(data, '$.game') = ?
      AND json_extract(data, '$.innings') = ?
      AND json_extract(data, '$.over') = ?
  `).get(matchId, ball.game, ball.innings, ball.over);

  const right = result.runs <= 5 ? 0 : result.runs <= 10 ? 1 : 2;

  const rows = db.prepare(`
    SELECT rowid AS id, bucket
    FROM predictions
    WHERE match_id = ?
      AND game = ?
      AND innings = ?
      AND over_no = ?
      AND points IS NULL
  `).all(matchId, ball.game, ball.innings, ball.over);

  for (const row of rows) {
    const gap = Math.abs(BUCKETS.indexOf(row.bucket) - right);

    db.prepare('UPDATE predictions SET points = ? WHERE rowid = ?')
      .run([10, 3, 0][gap], row.id);
  }
}

export function leaderboard(matchId = 'demo') {
  return db.prepare(`
    SELECT u.name, SUM(p.points) AS points
    FROM predictions p
    JOIN users u ON u.id = p.user_id
    WHERE p.match_id = ? AND p.points IS NOT NULL
    GROUP BY u.id
    ORDER BY points DESC
    LIMIT 20
  `).all(matchId);
}
