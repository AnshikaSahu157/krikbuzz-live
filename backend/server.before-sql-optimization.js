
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
      // Confirm that the match is still live.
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

      // Recover automatic completion if the previous
      // completion update failed temporarily.
      if (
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
      // Do not permanently stop a live match because
      // of a temporary Neon connection failure.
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

    // Top scorer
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

    // Best bowler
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

    // Biggest moment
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

  // Attach innings highlights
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
// API ROUTES
// ==========================================

async function route(req) {
  if (req.url === '/api/health') {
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

    console.log('Pool status:', {
      total: pool.totalCount,
      idle: pool.idleCount,
      waiting: pool.waitingCount
    });

    // STEP 1: Fetch matches
    const matchesStart = Date.now();

    const matchResult = await pool.query(`
      SELECT *
      FROM matches
      ORDER BY created_at DESC
    `);

    console.log(
      'Matches query:',
      Date.now() - matchesStart,
      'ms'
    );

    const matches = matchResult.rows;
    const matchIds = matches.map(match => match.id);

    // STEP 2: Fetch ball history
    const ballsStart = Date.now();

    const ballsResult = matchIds.length
      ? await pool.query(`
          SELECT match, data
          FROM balls
          WHERE match = ANY($1::text[])
          ORDER BY match, seq DESC
        `, [matchIds])
      : { rows: [] };

    console.log(
      'Balls query:',
      Date.now() - ballsStart,
      'ms'
    );

    console.log(
      'Total balls retrieved:',
      ballsResult.rows.length
    );

    // STEP 3: Group ball history
    const groupingStart = Date.now();

    const ballsByMatch = new Map();

    for (const row of ballsResult.rows) {
      if (!ballsByMatch.has(row.match)) {
        ballsByMatch.set(row.match, []);
      }

      ballsByMatch.get(row.match).push({
        data: row.data
      });
    }

    console.log(
      'Grouping:',
      Date.now() - groupingStart,
      'ms'
    );

    // STEP 4: Build response
    const buildStart = Date.now();

    const responseMatches = matches.map(match =>
      buildMatchResponse(
        match,
        ballsByMatch.get(match.id) ?? []
      )
    );

    console.log(
      'Building response:',
      Date.now() - buildStart,
      'ms'
    );

    console.log(
      'Total API time:',
      Date.now() - startTime,
      'ms'
    );

    console.log('Pool after request:', {
      total: pool.totalCount,
      idle: pool.idleCount,
      waiting: pool.waitingCount
    });

    console.log('--- GET /api/matches finished ---\n');

    return { matches: responseMatches };
  }

  // ========================================
  // MATCH BALLS
  // ========================================

  if (
    req.method === 'GET' &&
    url.pathname === '/api/matches/demo/balls'
  ) {
    return {
      balls: await ballsSince(
        Number(url.searchParams.get('since')) || 0
      )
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

    // Load active matches before starting the HTTP server.
    const result = await pool.query(`
      SELECT id
      FROM matches
      WHERE status = 'live'
    `);

    server.listen(port, '0.0.0.0',() => {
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
