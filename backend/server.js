
import http from 'node:http';
import { randomUUID } from 'node:crypto';

import { db } from './db.js';
import { attachWebSocket } from './websocket.js';

import {
  signup,
  login,
  fail,
  requireUser
} from './auth.js';

import {
  TEAMS,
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

// ==========================================
// START MATCH SIMULATOR
// ==========================================

function startSimulator(matchId) {
  if (simulators.has(matchId)) {
    return false;
  }

  const timer = setInterval(() => {
    try {
      const previousBall = latestBall(matchId);

      if (
        previousBall &&
        previousBall.innings === 2 &&
        inningsOver({ ...previousBall, matchId })
      ) {
        stopSimulator(matchId);

        db.prepare(`
          UPDATE matches
          SET status = 'completed'
          WHERE id = ?
        `).run(matchId);

        console.log(`Match ${matchId} completed automatically`);
        return;
      }

      const ball = bowl(matchId);

      if (
        ball.innings === 2 &&
        inningsOver({ ...ball, matchId })
      ) {
        stopSimulator(matchId);

        db.prepare(`
          UPDATE matches
          SET status = 'completed'
          WHERE id = ?
        `).run(matchId);

        console.log(`Match ${matchId} completed automatically`);
      }

    } catch (error) {
      console.error(`Simulator error for ${matchId}:`, error);
      stopSimulator(matchId);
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
// API ROUTES
// ==========================================

async function route(req) {
  if (req.url === '/api/health') {
    return { status: 'ok' };
  }

  // ========================================
  // AUTHENTICATION
  // ========================================

  if (
    req.method === 'POST' &&
    req.url === '/api/auth/signup'
  ) {
    return signup(await readJson(req));
  }

  if (
    req.method === 'POST' &&
    req.url === '/api/auth/login'
  ) {
    return login(await readJson(req));
  }

  const url = new URL(req.url, 'http://localhost');

  // ========================================
  // CREATE MATCH (ADMIN ONLY)
  // ========================================

  if (
    req.method === 'POST' &&
    url.pathname === '/api/matches'
  ) {
    requireUser(req, 'admin');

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

    db.prepare(`
      INSERT INTO matches (
        id,
        team1,
        team2,
        venue,
        match_type,
        status,
        start_time
      )
      VALUES (?, ?, ?, ?, ?, 'upcoming', ?)
    `).run(
      matchId,
      team1,
      team2,
      venue,
      matchType,
      startTime
    );

    const newMatch = db.prepare(`
      SELECT * FROM matches WHERE id = ?
    `).get(matchId);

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
  // EDIT MATCH (ADMIN ONLY)
  // ========================================

  const editMatchRoute = url.pathname.match(
    /^\/api\/matches\/([^/]+)$/
  );

  if (
    req.method === 'PUT' &&
    editMatchRoute
  ) {
    requireUser(req, 'admin');

    const matchId = decodeURIComponent(editMatchRoute[1]);

    const match = db.prepare(
      'SELECT * FROM matches WHERE id = ?'
    ).get(matchId);

    if (!match) {
      fail(404, 'Match not found');
    }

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

    db.prepare(`
      UPDATE matches
      SET team1 = ?,
          team2 = ?,
          venue = ?,
          match_type = ?
      WHERE id = ?
        AND status = 'upcoming'
    `).run(
      team1,
      team2,
      venue,
      matchType,
      matchId
    );

    const updatedMatch = db.prepare(
      'SELECT * FROM matches WHERE id = ?'
    ).get(matchId);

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
  // DELETE MATCH (ADMIN ONLY)
  // ========================================

  const deleteMatchRoute = url.pathname.match(
    /^\/api\/matches\/([^/]+)$/
  );

  if (
    req.method === 'DELETE' &&
    deleteMatchRoute
  ) {
    requireUser(req, 'admin');

    const matchId = decodeURIComponent(deleteMatchRoute[1]);

    const match = db.prepare(
      'SELECT * FROM matches WHERE id = ?'
    ).get(matchId);

    if (!match) {
      fail(404, 'Match not found');
    }

    if (match.status !== 'upcoming') {
      fail(409, 'Only upcoming matches can be deleted');
    }

    db.exec('BEGIN');

    try {
      db.prepare(
        'DELETE FROM balls WHERE match = ?'
      ).run(matchId);

      db.prepare(
        'DELETE FROM predictions WHERE match_id = ?'
      ).run(matchId);

      db.prepare(
        'DELETE FROM matches WHERE id = ?'
      ).run(matchId);

      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }

    console.log(`Match deleted: ${matchId}`);

    return {
      message: 'Match deleted successfully',
      matchId
    };
  }

  // ========================================
  // START MATCH (ADMIN ONLY)
  // ========================================

  const startMatchRoute = url.pathname.match(
    /^\/api\/matches\/([^/]+)\/start$/
  );

  if (
    req.method === 'POST' &&
    startMatchRoute
  ) {
    requireUser(req, 'admin');

    const matchId = decodeURIComponent(startMatchRoute[1]);

    const match = db.prepare(
      'SELECT * FROM matches WHERE id = ?'
    ).get(matchId);

    if (!match) fail(404, 'Match not found');

    if (match.status === 'live') {
      fail(409, 'Match is already live');
    }

    if (match.status === 'completed') {
      fail(409, 'Match is already completed');
    }

    db.prepare(`
      UPDATE matches
      SET status = 'live'
      WHERE id = ?
    `).run(matchId);

    startSimulator(matchId);

    return {
      message: 'Match started successfully',
      matchId
    };
  }

  // ========================================
  // END MATCH (ADMIN ONLY)
  // ========================================

  const endMatchRoute = url.pathname.match(
    /^\/api\/matches\/([^/]+)\/end$/
  );

  if (
    req.method === 'POST' &&
    endMatchRoute
  ) {
    requireUser(req, 'admin');

    const matchId = decodeURIComponent(endMatchRoute[1]);

    const match = db.prepare(
      'SELECT * FROM matches WHERE id = ?'
    ).get(matchId);

    if (!match) fail(404, 'Match not found');

    if (match.status !== 'live') {
      fail(409, 'Match is not live');
    }

    stopSimulator(matchId);

    db.prepare(`
      UPDATE matches
      SET status = 'completed'
      WHERE id = ?
    `).run(matchId);

    return {
      message: 'Match ended successfully',
      matchId
    };
  }

  // ========================================
  // GET ALL MATCHES WITH SCORES AND HISTORY
  // ========================================

  if (
    req.method === 'GET' &&
    url.pathname === '/api/matches'
  ) {
    const matches = db.prepare(`
      SELECT *
      FROM matches
      ORDER BY created_at DESC
    `).all();

    const latestBallQuery = db.prepare(`
      SELECT data
      FROM balls
      WHERE match = ?
      ORDER BY seq DESC
      LIMIT 1
    `);

    const inningsQuery = db.prepare(`
      SELECT data
      FROM balls
      WHERE match = ?
      ORDER BY seq DESC
    `);

    return {
      matches: matches.map(match => {
        const latestRow = latestBallQuery.get(match.id);
        const allRows = inningsQuery.all(match.id);

        const allGames = {};

        for (const row of allRows) {
          const ball = JSON.parse(row.data);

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
// Calculate complete innings highlights from all stored deliveries
const batterStats = {};
const bowlerStats = {};
const biggestMoments = {};

for (const row of allRows) {
  const ball = JSON.parse(row.data);

  const game = ball.game ?? 1;
  const innings = ball.innings ?? 1;

  const inningsData = allGames[game]?.[innings];

  if (!inningsData) continue;

  // Top scorer
  if (ball.batter) {
    if (!batterStats[game]) batterStats[game] = {};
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
    if (!bowlerStats[game]) bowlerStats[game] = {};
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

  // Biggest moment: wicket takes priority over scoring deliveries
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

// Attach calculated highlights to each innings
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
          latest: latestRow
            ? JSON.parse(latestRow.data)
            : null,
          currentGame: latestGame?.game ?? null,
          inningsScores,
          games,
          result
        };
      })
    };
  }

  // ========================================
  // DEMO MATCH BALLS
  // ========================================

  if (
    req.method === 'GET' &&
    url.pathname === '/api/matches/demo/balls'
  ) {
    return {
      balls: ballsSince(
        Number(url.searchParams.get('since')) || 0
      )
    };
  }

  // ========================================
  // MANUAL SIMULATION (ADMIN ONLY)
  // ========================================

  if (
    req.method === 'POST' &&
    url.pathname === '/api/matches/demo/simulate'
  ) {
    requireUser(req, 'admin');

    return {
      ball: bowl()
    };
  }

  // ========================================
  // PREDICTIONS
  // ========================================

  const predictionRoute = url.pathname.match(
    /^\/api\/matches\/([^/]+)\/predictions$/
  );

  if (
    req.method === 'POST' &&
    predictionRoute
  ) {
    const user = requireUser(req);

    const matchId = decodeURIComponent(predictionRoute[1]);

    const exists = db.prepare(
      'SELECT id FROM matches WHERE id = ?'
    ).get(matchId);

    if (!exists) fail(404, 'Match not found');

    return predict(user, {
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

  if (
    req.method === 'GET' &&
    leaderboardRoute
  ) {
    const matchId = decodeURIComponent(leaderboardRoute[1]);

    const exists = db.prepare(
      'SELECT id FROM matches WHERE id = ?'
    ).get(matchId);

    if (!exists) fail(404, 'Match not found');

    return {
      leaderboard: leaderboard(matchId),
      open: openOver(matchId)
    };
  }

  // ========================================
  // CHAT
  // ========================================

  if (
    req.method === 'POST' &&
    url.pathname === '/api/matches/demo/chat'
  ) {
    const user = requireUser(req);

    return sendChat(user, await readJson(req));
  }

  // ========================================
  // ASK THE MATCH
  // ========================================

  // ========================================
// ASK THE MATCH
// ========================================

const askMatchRoute = url.pathname.match(
  /^\/api\/matches\/([^/]+)\/ask$/
);

if (
  req.method === 'POST' &&
  askMatchRoute
) {
  requireUser(req);

  const matchId = decodeURIComponent(askMatchRoute[1]);

  const match = db.prepare(
    'SELECT id FROM matches WHERE id = ?'
  ).get(matchId);

  if (!match) {
    fail(404, 'Match not found');
  }

  return ask({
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
    status = error.status || 500;

    result = {
      error: error.status
        ? error.message
        : 'Server error'
    };

    if (!error.status) {
      console.error(error);
    }
  }

  res.writeHead(status, {
    'content-type': 'application/json'
  });

  res.end(JSON.stringify(result));
});

// ==========================================
// WEBSOCKET
// ==========================================

attachWebSocket(server);

// ==========================================
// START SERVER
// ==========================================

const port = process.env.PORT || 3000;

server.listen(port, () => {
  console.log(`Krikbuzz Live running on port ${port}`);

  const matches = db.prepare(`
    SELECT id
    FROM matches
    WHERE status = 'live'
  `).all();

  for (const match of matches) {
    console.log(`Starting simulator for match: ${match.id}`);
    startSimulator(match.id);
  }
});
