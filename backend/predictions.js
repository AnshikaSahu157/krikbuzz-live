import { db } from './db.js';
import { fail } from './auth.js';
import { latestBall, inningsOver } from './match.js';

db.exec(`CREATE TABLE IF NOT EXISTS predictions(
  user_id INTEGER, game INTEGER, innings INTEGER, over_no INTEGER, bucket TEXT, points INTEGER,
  UNIQUE(user_id, game, innings, over_no))`);

const BUCKETS = ['0-5', '6-10', '11+'];

export function openOver() {
  const b = latestBall();
  if (!b) return { game: 1, innings: 1, over: 1 };
  if (!inningsOver(b) && b.over < 20) return { game: b.game, innings: b.innings, over: b.over + 1 };
  return b.innings === 1
    ? { game: b.game, innings: 2, over: 1 }
    : { game: b.game + 1, innings: 1, over: 1 };
}

export function predict(user, { innings, over, bucket }) {
  if (!BUCKETS.includes(bucket)) fail(400, 'Bucket must be 0-5, 6-10 or 11+');
  const open = openOver();
  if (Number(innings) !== open.innings || Number(over) !== open.over) fail(409, 'That over is locked');
  const saved = db.prepare('INSERT OR IGNORE INTO predictions VALUES(?,?,?,?,?,NULL)')
    .run(user.id, open.game, open.innings, open.over, bucket);
  if (!saved.changes) fail(409, 'You already predicted this over');
  return { ok: true };
}

export function settle(ball) {
  const overDone = !ball.extra && ball.legalBalls % 6 === 0;
  if (!overDone && !inningsOver(ball)) return;
  const key = [ball.game, ball.innings, ball.over];
  const { runs } = db.prepare(`SELECT SUM(json_extract(data,'$.totalRuns')) AS runs FROM balls
    WHERE match='demo' AND json_extract(data,'$.game')=?
    AND json_extract(data,'$.innings')=? AND json_extract(data,'$.over')=?`).get(...key);
  const right = runs <= 5 ? 0 : runs <= 10 ? 1 : 2;
  const rows = db.prepare(`SELECT rowid AS id, bucket FROM predictions
    WHERE game=? AND innings=? AND over_no=? AND points IS NULL`).all(...key);
  for (const row of rows) {
    const gap = Math.abs(BUCKETS.indexOf(row.bucket) - right);
    db.prepare('UPDATE predictions SET points=? WHERE rowid=?').run([10, 3, 0][gap], row.id);
  }
}

export function leaderboard() {
  return db.prepare(`SELECT u.name, SUM(p.points) AS points FROM predictions p
    JOIN users u ON u.id=p.user_id WHERE p.points IS NOT NULL
    GROUP BY u.id ORDER BY points DESC LIMIT 20`).all();
}