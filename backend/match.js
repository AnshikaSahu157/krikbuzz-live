import { db } from './db.js';

export const TEAMS = ['Kanpur Kites', 'Pune Panthers'];

export function ballsSince(seq) {
  return db.prepare("SELECT data FROM balls WHERE match='demo' AND seq>? ORDER BY seq")
    .all(seq).map(row => JSON.parse(row.data));
}

export function latestBall() {
  const row = db.prepare("SELECT data FROM balls WHERE match='demo' ORDER BY seq DESC LIMIT 1").get();
  return row ? JSON.parse(row.data) : null;
}

export function saveBall(ball) {
  ball.seq = Number(db.prepare("INSERT INTO balls(match,data) VALUES('demo','')").run().lastInsertRowid);
  db.prepare('UPDATE balls SET data=? WHERE seq=?').run(JSON.stringify(ball), ball.seq);
  return ball;
}

export const inningsOver = b =>
  b.wickets >= 10 || b.legalBalls >= 120 || (b.target !== null && b.runs >= b.target);