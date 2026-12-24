import http from 'node:http';
import { signup, login, fail } from './auth.js';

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

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`listening on ${port}`));