
import { db } from './db.js';

export const TEAMS = ['Kanpur Kites', 'Pune Panthers'];

// Get the actual teams for a match
export function getMatchTeams(matchId = 'demo') {
  const match = db.prepare(`
    SELECT team1, team2
    FROM matches
    WHERE id = ?
  `).get(matchId);

  if (!match) return TEAMS;

  return [match.team1, match.team2];
}

// Get the maximum legal balls based on match type
export function getMatchMaxBalls(matchId = 'demo') {
  const match = db.prepare(`
    SELECT match_type
    FROM matches
    WHERE id = ?
  `).get(matchId);

  return String(match?.match_type || 'T20').toUpperCase() === 'ODI'
    ? 300
    : 120;
}

// Get deliveries after a particular sequence number
export function ballsSince(seq, matchId = 'demo') {
  return db.prepare(`
    SELECT data FROM balls
    WHERE match = ? AND seq > ?
    ORDER BY seq
  `).all(matchId, seq).map(row => JSON.parse(row.data));
}

// Get the latest delivery of a match
export function latestBall(matchId = 'demo') {
  const row = db.prepare(`
    SELECT data FROM balls
    WHERE match = ?
    ORDER BY seq DESC
    LIMIT 1
  `).get(matchId);

  return row ? JSON.parse(row.data) : null;
}

// Save a delivery for a particular match
export function saveBall(ball, matchId = 'demo') {
  ball.matchId = matchId;

  ball.seq = Number(
    db.prepare('INSERT INTO balls(match, data) VALUES(?, ?)').run(
      matchId,
      ''
    ).lastInsertRowid
  );

  db.prepare('UPDATE balls SET data = ? WHERE seq = ?')
    .run(JSON.stringify(ball), ball.seq);

  return ball;
}

// Check whether an innings has ended
export function inningsOver(b) {
  const matchId = b.matchId || 'demo';
  const maxBalls = getMatchMaxBalls(matchId);

  return (
    b.wickets >= 10 ||
    b.legalBalls >= maxBalls ||
    (b.target != null && b.runs >= b.target)
  );
}
