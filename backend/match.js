
import { pool } from './db.js';

export const TEAMS = ['Kanpur Kites', 'Pune Panthers'];

export async function getMatchTeams(matchId = 'demo') {
  const result = await pool.query(`
    SELECT team1, team2
    FROM matches
    WHERE id = $1
  `, [matchId]);

  const match = result.rows[0];

  if (!match) return TEAMS;

  return [match.team1, match.team2];
}

export async function getMatchMaxBalls(matchId = 'demo') {
  const result = await pool.query(`
    SELECT match_type
    FROM matches
    WHERE id = $1
  `, [matchId]);

  const match = result.rows[0];

  return String(match?.match_type || 'T20').toUpperCase() === 'ODI'
    ? 300
    : 120;
}

export async function ballsSince(seq, matchId = 'demo') {
  const result = await pool.query(`
    SELECT data
    FROM balls
    WHERE match = $1 AND seq > $2
    ORDER BY seq ASC
  `, [matchId, seq]);

  return result.rows.map(row => row.data);
}

export async function latestBall(matchId = 'demo') {
  const result = await pool.query(`
    SELECT data
    FROM balls
    WHERE match = $1
    ORDER BY seq DESC
    LIMIT 1
  `, [matchId]);

  return result.rows[0]?.data ?? null;
}

export async function saveBall(ball, matchId = 'demo') {
  const savedBall = {
    ...ball,
    matchId
  };

  const result = await pool.query(`
    INSERT INTO balls (match, data)
    VALUES ($1, $2::jsonb)
    RETURNING seq
  `, [matchId, JSON.stringify(savedBall)]);

  savedBall.seq = Number(result.rows[0].seq);

  await pool.query(`
    UPDATE balls
    SET data = $1::jsonb
    WHERE seq = $2
  `, [JSON.stringify(savedBall), savedBall.seq]);

  return savedBall;
}

export function inningsOver(ball) {
  const maxBalls = Number(ball.maxBalls) ||
    (String(ball.matchType || 'T20').toUpperCase() === 'ODI' ? 300 : 120);

  return (
    ball.wickets >= 10 ||
    ball.legalBalls >= maxBalls ||
    (ball.target != null && ball.runs >= ball.target)
  );
}
