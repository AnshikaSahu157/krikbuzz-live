import http from 'node:http';
import { attachWebSocket } from './websocket.js';
import { signup, login, fail, requireUser } from './auth.js';
import { TEAMS, ballsSince, latestBall } from './match.js';
import { bowl } from './simulator.js';
import { sendChat } from './chat.js';
import { ask } from './ask.js';
import { predict, leaderboard, openOver } from './predictions.js';
async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 10000) fail(413, 'Request too large');
  }
  try { return JSON.parse(raw || '{}') || {}; } catch { fail(400, 'Invalid JSON'); }
}

async function route(req) {
  if (req.url === '/api/health') return { status: 'ok' };
  if (req.method === 'POST' && req.url === '/api/auth/signup') return signup(await readJson(req));
  if (req.method === 'POST' && req.url === '/api/auth/login') return login(await readJson(req));

  
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/api/matches')
    return { matches: [{ id: 'demo', teams: TEAMS, status: 'live', latest: latestBall() }] };
  if (req.method === 'GET' && url.pathname === '/api/matches/demo/balls')
    return { balls: ballsSince(Number(url.searchParams.get('since')) || 0) };
  if (req.method === 'POST' && url.pathname === '/api/matches/demo/simulate') {
    requireUser(req, 'admin');
    return { ball: bowl() };
  }
    if (req.method === 'POST' && url.pathname === '/api/matches/demo/predictions') {
    const user = requireUser(req);
    return predict(user, await readJson(req));
  }
  if (req.method === 'GET' && url.pathname === '/api/matches/demo/leaderboard')
    return { leaderboard: leaderboard(), open: openOver() };
  if (req.method === 'POST' && url.pathname === '/api/matches/demo/chat') {
    const user = requireUser(req);
    return sendChat(user, await readJson(req));
  }
    if (req.method === 'POST' && url.pathname === '/api/matches/demo/ask') {
    requireUser(req);
    return ask(await readJson(req));
  }
  fail(404, 'Not found');
}

const server = http.createServer(async (req, res) => {
  let status = 200, result;
  try {
    result = await route(req);
  } catch (error) {
    status = error.status || 500;
    result = { error: error.status ? error.message : 'Server error' };
    if (!error.status) console.error(error);
  }
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(result));
});
attachWebSocket(server);
const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`listening on ${port}`));
setInterval(bowl, 2000);