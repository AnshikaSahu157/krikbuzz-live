
import http from 'node:http';
import { randomUUID } from 'node:crypto';

import { pool, initDb, closeDb } from './db.js';
import { initAuth, signup, login, fail, requireUser } from './auth.js';
import { attachWebSocket } from './websocket.js';

import {
  ballsSince,
  latestBall,
  inningsOver
} from './match.js';

import { bowl } from './simulator.js';
import { sendChat } from './chat.js';
import { ask } from './ask.js';

import {
  predict,
  leaderboard,
  openOver
} from './predictions.js';

const simulators = new Map();
const runningTicks = new Set();

// ==========================================
// DATABASE ERROR HANDLING
// ==========================================

function isDatabaseConnectionError(error) {
  return [
    'ECONNRESET',
    'ECONNREFUSED',
    'ECONNERROR',
    'ENOTFOUND',
    'ETIMEDOUT',
    '57P01',
    '08000',
    '08003',
    '08006'
  ].includes(error.code);
}

// ==========================================
// START MATCH SIMULATOR
// ==========================================


function startSimulator(matchId) {
  if (simulators.has(matchId)) return false;

  const timer = setInterval(async () => {
    if (runningTicks.has(matchId)) return;

    runningTicks.add(matchId);

    try {
      const statusResult = await pool.query(
        'SELECT status FROM matches WHERE id = $1',
        [matchId]
      );

      if (
        !statusResult.rows.length ||
        statusResult.rows[0].status !== 'live'
      ) {
        stopSimulator(matchId);
        return;
      }

      const previousBall = await latestBall(matchId);

      // Complete normal matches after the second innings.
      // Keep the demo match running continuously.
      if (
        matchId !== 'demo' &&
        previousBall &&
        previousBall.innings === 2 &&
        inningsOver(previousBall)
      ) {
        const completed = await pool.query(`
          UPDATE matches
          SET status = 'completed'
          WHERE id = $1 AND status = 'live'
          RETURNING id
        `, [matchId]);

        if (completed.rows.length) {
          stopSimulator(matchId);
          console.log(`Match ${matchId} completed automatically`);
        }

        return;
      }

      const ball = await bowl(matchId);

      if (
        matchId !== 'demo' &&
        ball &&
        ball.innings === 2 &&
        inningsOver(ball)
      ) {
        const completed = await pool.query(`
          UPDATE matches
          SET status = 'completed'
          WHERE id = $1 AND status = 'live'
          RETURNING id
        `, [matchId]);

        if (completed.rows.length) {
          stopSimulator(matchId);
          console.log(`Match ${matchId} completed automatically`);
        }
      }

    } catch (error) {
      console.error(
        `Simulator error for ${matchId}:`,
        error.code || error.message
      );

    } finally {
      runningTicks.delete(matchId);
    }
  }, 2000);

  simulators.set(matchId, timer);
  return true;
}


// ==========================================
// STOP MATCH SIMULATOR
// ==========================================

function stopSimulator(matchId) {
  const timer = simulators.get(matchId);

  if (timer) {
    clearInterval(timer);
    simulators.delete(matchId);
    return true;
  }

  return false;
}

// ==========================================
// READ JSON REQUEST
// ==========================================

async function readJson(req) {
  let raw = '';

  for await (const chunk of req) {
    raw += chunk;

    if (raw.length > 10000) {
      fail(413, 'Request too large');
    }
  }

  try {
    return JSON.parse(raw || '{}') || {};
  } catch {
    fail(400, 'Invalid JSON');
  }
}

// ==========================================
// BUILD MATCH RESPONSE
// ORIGINAL FUNCTION - PRESERVED
// ==========================================

function buildMatchResponse(match, allRows) {
  const latest = allRows[0]?.data ?? null;

  const allGames = {};

  for (const row of allRows) {
    const ball = row.data;
    const game = ball.game ?? 1;
    const innings = ball.innings ?? 1;

    if (!allGames[game]) {
      allGames[game] = {};
    }

    if (!allGames[game][innings]) {
      allGames[game][innings] = {
        game,
        innings,
        team: ball.team,
        runs: ball.runs ?? 0,
        wickets: ball.wickets ?? 0,
        overs: ball.overs ?? '0.0',
        legalBalls: ball.legalBalls ?? 0,
        runRate: ball.runRate ?? 0,
        target: ball.target ?? null,
        highlights: {
          topScorer: null,
          bestBowler: null,
          biggestMoment: null
        }
      };
    }
  }

  const batterStats = {};
  const bowlerStats = {};
  const biggestMoments = {};

  for (const row of allRows) {
    const ball = row.data;

    const game = ball.game ?? 1;
    const innings = ball.innings ?? 1;

    const inningsData = allGames[game]?.[innings];

    if (!inningsData) continue;

    if (ball.batter) {
      if (!batterStats[game]) {
        batterStats[game] = {};
      }

      if (!batterStats[game][innings]) {
        batterStats[game][innings] = {};
      }

      const batter = batterStats[game][innings];

      if (!batter[ball.batter]) {
        batter[ball.batter] = {
          name: ball.batter,
          runs: 0,
          balls: 0
        };
      }

      batter[ball.batter].runs += ball.batRuns ?? 0;

      if (!['wide', 'no-ball'].includes(ball.extra)) {
        batter[ball.batter].balls++;
      }
    }

    if (ball.bowler) {
      if (!bowlerStats[game]) {
        bowlerStats[game] = {};
      }

      if (!bowlerStats[game][innings]) {
        bowlerStats[game][innings] = {};
      }

      const bowler = bowlerStats[game][innings];

      if (!bowler[ball.bowler]) {
        bowler[ball.bowler] = {
          name: ball.bowler,
          wickets: 0
        };
      }

      if (ball.wicket) {
        bowler[ball.bowler].wickets++;
      }
    }

    const momentScore = ball.wicket
      ? 10
      : ball.batRuns === 6
        ? 8
        : ball.batRuns === 4
          ? 6
          : (ball.totalRuns ?? ball.batRuns ?? 0);

    const key = `${game}-${innings}`;

    if (
      !biggestMoments[key] ||
      momentScore > biggestMoments[key].momentScore
    ) {
      biggestMoments[key] = {
        momentScore,
        type: ball.wicket ? 'wicket' : 'runs',
        runs: ball.totalRuns ?? ball.batRuns ?? 0,
        batter: ball.batter ?? 'Unknown',
        over: ball.over,
        ball: ball.ball
      };
    }
  }

  for (const [game, innings] of Object.entries(allGames)) {
    for (const [inningsNo, inningsData] of Object.entries(innings)) {
      const batters = Object.values(
        batterStats[game]?.[inningsNo] ?? {}
      );

      const bowlers = Object.values(
        bowlerStats[game]?.[inningsNo] ?? {}
      );

      const topScorer = batters.sort(
        (a, b) => b.runs - a.runs
      )[0] ?? null;

      const bestBowler = bowlers.sort(
        (a, b) => b.wickets - a.wickets
      )[0] ?? null;

      inningsData.highlights = {
        topScorer,
        bestBowler,
        biggestMoment: biggestMoments[
          `${game}-${inningsNo}`
        ] ?? null
      };
    }
  }

  const games = Object.entries(allGames)
    .map(([game, innings]) => ({
      game: Number(game),
      innings: Object.values(innings)
        .sort((a, b) => a.innings - b.innings)
    }))
    .sort((a, b) => a.game - b.game);

  const latestGame = games.length
    ? games[games.length - 1]
    : null;

  const inningsScores = latestGame?.innings ?? [];

  let result = null;

  if (
    match.status === 'completed' &&
    inningsScores.length >= 2
  ) {
    const first = inningsScores[0];
    const second = inningsScores[1];

    const maxBalls =
      String(match.match_type).toUpperCase() === 'ODI'
        ? 300
        : 120;

    const secondInningsFinished =
      second.runs >= (second.target ?? Infinity) ||
      second.wickets >= 10 ||
      second.legalBalls >= maxBalls;

    if (secondInningsFinished) {
      if (second.runs > first.runs) {
        const remaining = 10 - second.wickets;

        result = {
          winner: second.team,
          margin: `${remaining} wickets`,
          message: `${second.team} won by ${remaining} wickets`
        };
      } else if (second.runs < first.runs) {
        const difference = first.runs - second.runs;

        result = {
          winner: first.team,
          margin: `${difference} runs`,
          message: `${first.team} won by ${difference} runs`
        };
      } else {
        result = {
          winner: null,
          margin: 'Tie',
          message: 'Match tied'
        };
      }
    }
  }

  return {
    ...match,
    teams: [match.team1, match.team2],
    latest,
    currentGame: latestGame?.game ?? null,
    inningsScores,
    games,
    result
  };
}

// ==========================================
// BUILD MATCH RESPONSE FROM SQL AGGREGATES
// ==========================================

function buildMatchResponseFromAggregates(match, rows) {
  const latest = rows[0]?.latest ?? null;

  const allGames = {};

  for (const row of rows) {
    const game = Number(row.game);
    const innings = Number(row.innings);
    const data = row.innings_data ?? {};

    if (!allGames[game]) {
      allGames[game] = {};
    }

    allGames[game][innings] = {
      game,
      innings,
      team: data.team,
      runs: data.runs ?? 0,
      wickets: data.wickets ?? 0,
      overs: data.overs ?? '0.0',
      legalBalls: data.legalBalls ?? 0,
      runRate: data.runRate ?? 0,
      target: data.target ?? null,
      highlights: {
        topScorer: row.top_scorer ?? null,
        bestBowler: row.best_bowler ?? null,
        biggestMoment: row.biggest_moment ?? null
      }
    };
  }

  const games = Object.entries(allGames)
    .map(([game, innings]) => ({
      game: Number(game),
      innings: Object.values(innings)
        .sort((a, b) => a.innings - b.innings)
    }))
    .sort((a, b) => a.game - b.game);

  const latestGame = games[games.length - 1];
  const inningsScores = latestGame?.innings ?? [];

  let result = null;

  if (
    match.status === 'completed' &&
    inningsScores.length >= 2
  ) {
    const first = inningsScores[0];
    const second = inningsScores[1];

    const maxBalls =
      String(match.match_type).toUpperCase() === 'ODI'
        ? 300
        : 120;

    const secondInningsFinished =
      second.runs >= (second.target ?? Infinity) ||
      second.wickets >= 10 ||
      second.legalBalls >= maxBalls;

    if (secondInningsFinished) {
      if (second.runs > first.runs) {
        const remaining = 10 - second.wickets;

        result = {
          winner: second.team,
          margin: `${remaining} wickets`,
          message: `${second.team} won by ${remaining} wickets`
        };
      } else if (second.runs < first.runs) {
        const difference = first.runs - second.runs;

        result = {
          winner: first.team,
          margin: `${difference} runs`,
          message: `${first.team} won by ${difference} runs`
        };
      } else {
        result = {
          winner: null,
          margin: 'Tie',
          message: 'Match tied'
        };
      }
    }
  }

  return {
    ...match,
    teams: [match.team1, match.team2],
    latest,
    currentGame: latestGame?.game ?? null,
    inningsScores,
    games,
    result
  };
}

// ==========================================
// API ROUTES
// ==========================================

async function route(req) {
  if (new URL(req.url, 'http://localhost').pathname === '/api/health') {
    return { status: 'ok' };
  }

  if (
    req.method === 'POST' &&
    req.url === '/api/auth/signup'
  ) {
    return await signup(await readJson(req));
  }

  if (
    req.method === 'POST' &&
    req.url === '/api/auth/login'
  ) {
    return await login(await readJson(req));
  }

  const url = new URL(req.url, 'http://localhost');

  // ========================================
  // CREATE MATCH
  // ========================================

  if (
    req.method === 'POST' &&
    url.pathname === '/api/matches'
  ) {
    await requireUser(req, 'admin');

    const body = await readJson(req);

    const team1 = String(body.team1 || '').trim();
    const team2 = String(body.team2 || '').trim();
    const venue = String(body.venue || '').trim();

    const matchType = String(body.match_type || 'T20')
      .trim()
      .toUpperCase();

    const startTime = body.start_time
      ? String(body.start_time).trim()
      : null;

    if (!team1 || !team2 || !venue) {
      fail(400, 'Team names and venue are required');
    }

    if (team1.length > 100 || team2.length > 100) {
      fail(400, 'Team names must be under 100 characters');
    }

    if (venue.length > 200) {
      fail(400, 'Venue must be under 200 characters');
    }

    if (team1.toLowerCase() === team2.toLowerCase()) {
      fail(400, 'Both teams must be different');
    }

    if (!['T20', 'ODI'].includes(matchType)) {
      fail(400, 'Match type must be T20 or ODI');
    }

    const matchId = `match-${randomUUID()}`;

    const result = await pool.query(`
      INSERT INTO matches (
        id, team1, team2, venue,
        match_type, status, start_time
      )
      VALUES ($1, $2, $3, $4, $5, 'upcoming', $6)
      RETURNING *
    `, [
      matchId,
      team1,
      team2,
      venue,
      matchType,
      startTime
    ]);

    const newMatch = result.rows[0];

    console.log(`New match created: ${matchId}`);

    return {
      message: 'Match created successfully',
      match: {
        ...newMatch,
        teams: [newMatch.team1, newMatch.team2],
        inningsScores: [],
        games: [],
        currentGame: null,
        latest: null,
        result: null
      }
    };
  }

  // ========================================
  // EDIT MATCH
  // ========================================

  const editMatchRoute = url.pathname.match(
    /^\/api\/matches\/([^/]+)$/
  );

  if (req.method === 'PUT' && editMatchRoute) {
    await requireUser(req, 'admin');

    const matchId = decodeURIComponent(editMatchRoute[1]);

    const found = await pool.query(
      'SELECT * FROM matches WHERE id = $1',
      [matchId]
    );

    const match = found.rows[0];

    if (!match) fail(404, 'Match not found');

    if (match.status !== 'upcoming') {
      fail(409, 'Only upcoming matches can be edited');
    }

    const body = await readJson(req);

    const team1 = String(body.team1 || '').trim();
    const team2 = String(body.team2 || '').trim();
    const venue = String(body.venue || '').trim();

    const matchType = String(body.match_type || '')
      .trim()
      .toUpperCase();

    if (!team1 || !team2 || !venue || !matchType) {
      fail(400, 'All match details are required');
    }

    if (team1.length > 100 || team2.length > 100) {
      fail(400, 'Team names must be under 100 characters');
    }

    if (venue.length > 200) {
      fail(400, 'Venue must be under 200 characters');
    }

    if (team1.toLowerCase() === team2.toLowerCase()) {
      fail(400, 'Both teams must be different');
    }

    if (!['T20', 'ODI'].includes(matchType)) {
      fail(400, 'Match type must be T20 or ODI');
    }

    const updated = await pool.query(`
      UPDATE matches
      SET team1 = $1,
          team2 = $2,
          venue = $3,
          match_type = $4
      WHERE id = $5 AND status = 'upcoming'
      RETURNING *
    `, [team1, team2, venue, matchType, matchId]);

    if (!updated.rows.length) {
      fail(409, 'Only upcoming matches can be edited');
    }

    const updatedMatch = updated.rows[0];

    console.log(`Match updated: ${matchId}`);

    return {
      message: 'Match updated successfully',
      match: {
        ...updatedMatch,
        teams: [updatedMatch.team1, updatedMatch.team2]
      }
    };
  }

  // ========================================
  // DELETE MATCH
  // ========================================

  const deleteMatchRoute = url.pathname.match(
    /^\/api\/matches\/([^/]+)$/
  );

  if (req.method === 'DELETE' && deleteMatchRoute) {
    await requireUser(req, 'admin');

    const matchId = decodeURIComponent(deleteMatchRoute[1]);

    const found = await pool.query(
      'SELECT * FROM matches WHERE id = $1',
      [matchId]
    );

    const match = found.rows[0];

    if (!match) fail(404, 'Match not found');

    if (match.status !== 'upcoming') {
      fail(409, 'Only upcoming matches can be deleted');
    }

    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      await client.query(
        'DELETE FROM balls WHERE match = $1',
        [matchId]
      );

      await client.query(
        'DELETE FROM predictions WHERE match_id = $1',
        [matchId]
      );

      await client.query(
        'DELETE FROM matches WHERE id = $1',
        [matchId]
      );

      await client.query('COMMIT');

    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Rollback failed:', rollbackError.message);
      }

      throw error;

    } finally {
      client.release();
    }

    console.log(`Match deleted: ${matchId}`);

    return {
      message: 'Match deleted successfully',
      matchId
    };
  }

  // ========================================
  // START MATCH
  // ========================================

  const startMatchRoute = url.pathname.match(
    /^\/api\/matches\/([^/]+)\/start$/
  );

  if (req.method === 'POST' && startMatchRoute) {
    await requireUser(req, 'admin');

    const matchId = decodeURIComponent(startMatchRoute[1]);

    const updated = await pool.query(`
      UPDATE matches
      SET status = 'live'
      WHERE id = $1
        AND status = 'upcoming'
      RETURNING id
    `, [matchId]);

    if (!updated.rows.length) {
      const found = await pool.query(
        'SELECT status FROM matches WHERE id = $1',
        [matchId]
      );

      if (!found.rows.length) fail(404, 'Match not found');

      if (found.rows[0].status === 'live') {
        fail(409, 'Match is already live');
      }

      fail(409, 'Match cannot be started');
    }

    startSimulator(matchId);

    return {
      message: 'Match started successfully',
      matchId
    };
  }

  // ========================================
  // END MATCH
  // ========================================

  const endMatchRoute = url.pathname.match(
    /^\/api\/matches\/([^/]+)\/end$/
  );

  if (req.method === 'POST' && endMatchRoute) {
    await requireUser(req, 'admin');

    const matchId = decodeURIComponent(endMatchRoute[1]);

    const updated = await pool.query(`
      UPDATE matches
      SET status = 'completed'
      WHERE id = $1 AND status = 'live'
      RETURNING id
    `, [matchId]);

    if (!updated.rows.length) {
      const found = await pool.query(
        'SELECT status FROM matches WHERE id = $1',
        [matchId]
      );

      if (!found.rows.length) fail(404, 'Match not found');

      if (found.rows[0].status !== 'live') {
        fail(409, 'Match is not live');
      }

      fail(409, 'Match could not be ended');
    }

    stopSimulator(matchId);

    console.log(`Match ended manually: ${matchId}`);

    return {
      message: 'Match ended successfully',
      matchId
    };
  }

  // ========================================
  // GET ALL MATCHES WITH SCORES AND HISTORY
  // WITH DATABASE TIMING DIAGNOSTICS
  // ========================================

  if (
    req.method === 'GET' &&
    url.pathname === '/api/matches'
  ) {
    const startTime = Date.now();

    console.log('\n--- GET /api/matches started ---');

    // Diagnostic 1: Check pool state before querying.
    console.log('Pool before query:', {
      total: pool.totalCount,
      idle: pool.idleCount,
      waiting: pool.waitingCount
    });

    const matchResult = await pool.query(`
      SELECT *
      FROM matches
      ORDER BY created_at DESC
    `);

    // Diagnostic 2: Confirm matches query completed.
    console.log('Matches query completed');

    const matches = matchResult.rows;
    const matchIds = matches.map(match => match.id);

    const aggregateStart = Date.now();

    const ballsResult = matchIds.length
      ? await pool.query(`
          WITH normalized AS MATERIALIZED (
            SELECT
              seq,
              match,
              data,
              COALESCE((data->>'game')::int, 1) AS game,
              COALESCE((data->>'innings')::int, 1) AS innings
            FROM balls
            WHERE match = ANY($1::text[])
          ),

          latest_innings AS (
            SELECT DISTINCT ON (match, game, innings)
              match,
              game,
              innings,
              data
            FROM normalized
            ORDER BY match, game, innings, seq DESC
          ),

          latest_match AS (
            SELECT DISTINCT ON (match)
              match,
              data
            FROM normalized
            ORDER BY match, seq DESC
          ),

          batter_totals AS (
            SELECT
              match,
              game,
              innings,
              data->>'batter' AS batter,
              SUM(COALESCE(NULLIF(data->>'batRuns', '')::int, 0)) AS runs,
              COUNT(*) FILTER (
                WHERE COALESCE(data->>'extra', '') NOT IN ('wide', 'no-ball','no-ball')
              ) AS balls,
              MAX(seq) AS latest_seq
            FROM normalized
            GROUP BY match, game, innings, data->>'batter'
          ),

          ranked_batters AS (
            SELECT *,
              ROW_NUMBER() OVER (
                PARTITION BY match, game, innings
                ORDER BY runs DESC, latest_seq DESC
              ) AS rn
            FROM batter_totals
          ),

          bowler_totals AS (
            SELECT
              match,
              game,
              innings,
              data->>'bowler' AS bowler,
              COUNT(*) FILTER (
                WHERE COALESCE((data->>'wicket')::boolean, false)
              ) AS wickets,
              MAX(seq) AS latest_seq
            FROM normalized
            GROUP BY match, game, innings, data->>'bowler'
          ),

          ranked_bowlers AS (
            SELECT *,
              ROW_NUMBER() OVER (
                PARTITION BY match, game, innings
                ORDER BY wickets DESC, latest_seq DESC
              ) AS rn
            FROM bowler_totals
          ),

          moment_scores AS (
            SELECT
              match,
              game,
              innings,
              seq,
              CASE
                WHEN COALESCE((data->>'wicket')::boolean, false) THEN 10
                WHEN COALESCE(NULLIF(data->>'batRuns', '')::int, 0) = 6 THEN 8
                WHEN COALESCE(NULLIF(data->>'batRuns', '')::int, 0) = 4 THEN 6
                ELSE COALESCE(
                  NULLIF(data->>'totalRuns', '')::int,
                  NULLIF(data->>'batRuns', '')::int,
                  0
                )
              END AS moment_score,
              data
            FROM normalized
          ),

          ranked_moments AS (
            SELECT *,
              ROW_NUMBER() OVER (
                PARTITION BY match, game, innings
                ORDER BY moment_score DESC, seq DESC
              ) AS rn
            FROM moment_scores
          )

          SELECT
            li.match AS match_id,
            li.game,
            li.innings,
            li.data AS innings_data,
            lm.data AS latest,

            CASE WHEN rb.batter IS NOT NULL THEN
              jsonb_build_object(
                'name', rb.batter,
                'runs', rb.runs,
                'balls', rb.balls
              )
            END AS top_scorer,

            CASE WHEN rw.bowler IS NOT NULL THEN
              jsonb_build_object(
                'name', rw.bowler,
                'wickets', rw.wickets
              )
            END AS best_bowler,

            CASE WHEN rm.seq IS NOT NULL THEN
              jsonb_build_object(
                'momentScore', rm.moment_score,
                'type', CASE
                  WHEN COALESCE((rm.data->>'wicket')::boolean, false)
                    THEN 'wicket'
                  ELSE 'runs'
                END,
                'runs', COALESCE(
                  NULLIF(rm.data->>'totalRuns', '')::int,
                  NULLIF(rm.data->>'batRuns', '')::int,
                  0
                ),
                'batter', COALESCE(rm.data->>'batter', 'Unknown'),
                'over', rm.data->'over',
                'ball', rm.data->'ball'
              )
            END AS biggest_moment

          FROM latest_innings li

          LEFT JOIN latest_match lm
            ON lm.match = li.match

          LEFT JOIN ranked_batters rb
            ON rb.match = li.match
            AND rb.game = li.game
            AND rb.innings = li.innings
            AND rb.rn = 1

          LEFT JOIN ranked_bowlers rw
            ON rw.match = li.match
            AND rw.game = li.game
            AND rw.innings = li.innings
            AND rw.rn = 1

          LEFT JOIN ranked_moments rm
            ON rm.match = li.match
            AND rm.game = li.game
            AND rm.innings = li.innings
            AND rm.rn = 1

          ORDER BY li.match, li.game, li.innings
        `, [matchIds])
      : { rows: [] };
console.log('Database query completed at:', new Date().toISOString());
console.log('Rows received:', ballsResult.rows.length);
console.log('Approx result size:', Buffer.byteLength(
  JSON.stringify(ballsResult.rows)
), 'bytes');
    console.log(
      'Aggregate query time:',
      Date.now() - aggregateStart,
      'ms'
    );

    const rowsByMatch = new Map();

    for (const row of ballsResult.rows) {
      if (!rowsByMatch.has(row.match_id)) {
        rowsByMatch.set(row.match_id, []);
      }

      rowsByMatch.get(row.match_id).push(row);
    }

    const responseMatches = matches.map(match =>
      buildMatchResponseFromAggregates(
        match,
        rowsByMatch.get(match.id) ?? []
      )
    );

    console.log('Matches:', matches.length);
    console.log('Aggregate rows:', ballsResult.rows.length);
    console.log('Total API time:', Date.now() - startTime, 'ms');
    console.log('--- GET /api/matches finished ---\n');

    return { matches: responseMatches };
  }

  // ========================================
  // MATCH BALLS
  // ========================================

  // ========================================
// MATCH BALLS
// ========================================

const ballsRoute = url.pathname.match(
  /^\/api\/matches\/([^/]+)\/balls$/
);

if (req.method === 'GET' && ballsRoute) {
  const matchId = decodeURIComponent(ballsRoute[1]);

  const since = Math.max(
    0,
    Number(url.searchParams.get('since')) || 0
  );

  const exists = await pool.query(
    'SELECT id FROM matches WHERE id = $1',
    [matchId]
  );

  if (!exists.rows.length) {
    fail(404, 'Match not found');
  }

  return {
    balls: await ballsSince(since, matchId)
  };
}

  // ========================================
  // MANUAL SIMULATION
  // ========================================

  if (
    req.method === 'POST' &&
    url.pathname === '/api/matches/demo/simulate'
  ) {
    await requireUser(req, 'admin');

    return {
      ball: await bowl()
    };
  }

  // ========================================
  // PREDICTIONS
  // ========================================

  const predictionRoute = url.pathname.match(
    /^\/api\/matches\/([^/]+)\/predictions$/
  );

  if (req.method === 'POST' && predictionRoute) {
    const user = await requireUser(req);

    const matchId = decodeURIComponent(predictionRoute[1]);

    const exists = await pool.query(
      'SELECT id FROM matches WHERE id = $1',
      [matchId]
    );

    if (!exists.rows.length) {
      fail(404, 'Match not found');
    }

    return await predict(user, {
      ...await readJson(req),
      matchId
    });
  }

  // ========================================
  // LEADERBOARD
  // ========================================

  const leaderboardRoute = url.pathname.match(
    /^\/api\/matches\/([^/]+)\/leaderboard$/
  );

  if (req.method === 'GET' && leaderboardRoute) {
    const matchId = decodeURIComponent(leaderboardRoute[1]);

    const exists = await pool.query(
      'SELECT id FROM matches WHERE id = $1',
      [matchId]
    );

    if (!exists.rows.length) {
      fail(404, 'Match not found');
    }

    return {
      leaderboard: await leaderboard(matchId),
      open: await openOver(matchId)
    };
  }

  // ========================================
  // CHAT
  // ========================================

  if (
    req.method === 'POST' &&
    /^\/api\/matches\/[^/]+\/chat$/.test(url.pathname)
  ) {
    const user = await requireUser(req);
    const matchId = url.pathname.split('/')[3];

    return await sendChat(user, await readJson(req), matchId);
  }

  // ========================================
  // ASK THE MATCH
  // ========================================

  const askMatchRoute = url.pathname.match(
    /^\/api\/matches\/([^/]+)\/ask$/
  );

  if (req.method === 'POST' && askMatchRoute) {
    await requireUser(req);

    const matchId = decodeURIComponent(askMatchRoute[1]);

    const match = await pool.query(
      'SELECT id FROM matches WHERE id = $1',
      [matchId]
    );

    if (!match.rows.length) {
      fail(404, 'Match not found');
    }

    return await ask({
      ...(await readJson(req)),
      matchId
    });
  }

  fail(404, 'Not found');
}

// ==========================================
// HTTP SERVER
// ==========================================

const server = http.createServer(async (req, res) => {

  const allowedOrigins = [
    'http://localhost:5173',
    'https://krikbuzz-live-m525.vercel.app',
    'https://krikbuzz-live-m525-env7vfn4s-anshikas-projects-98352f04.vercel.app'
  ];

  const origin = req.headers.origin;

  if (allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  let status = 200;
  let result;

  try {
    result = await route(req);

  } catch (error) {
    if (error.status) {
      status = error.status;
      result = { error: error.message };

    } else if (isDatabaseConnectionError(error)) {
      status = 503;

      result = {
        error: 'Database temporarily unavailable. Please try again.'
      };

      console.error(
        'Database connection problem:',
        error.code,
        error.message
      );

    } else {
      status = 500;
      result = { error: 'Server error' };
      console.error('API error:', error);
    }
  }

  if (!res.headersSent) {
    res.writeHead(status, {
      'content-type': 'application/json'
    });

    res.end(JSON.stringify(result));
  }
});

// ==========================================
// GRACEFUL SHUTDOWN
// ==========================================

let shuttingDown = false;

async function shutdown() {
  if (shuttingDown) return;

  shuttingDown = true;

  console.log('Shutting down Krikbuzz Live...');

  for (const matchId of simulators.keys()) {
    stopSimulator(matchId);
  }

  server.close(async () => {
    try {
      await closeDb();
      console.log('Database connections closed.');
      process.exit(0);
    } catch (error) {
      console.error('Shutdown error:', error);
      process.exit(1);
    }
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

// ==========================================
// INITIALIZE DATABASE AND START SERVER
// ==========================================

async function startServer() {
  try {
    await initDb();
    await initAuth();

    attachWebSocket(server);

    const port = process.env.PORT || 3000;

    const result = await pool.query(`
      SELECT id
      FROM matches
      WHERE status = 'live'
    `);

    server.listen(port, '0.0.0.0', () => {
      console.log(`Krikbuzz Live running on port ${port}`);

      for (const match of result.rows) {
        console.log(`Starting simulator for match: ${match.id}`);
        startSimulator(match.id);
      }
    });

  } catch (error) {
    console.error('Server startup failed:', error);

    await closeDb();
    process.exit(1);
  }
}

startServer();
