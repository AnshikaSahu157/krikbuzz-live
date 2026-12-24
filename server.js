import http from 'node:http';

const server = http.createServer((req, res) => {
  const ok = req.url === '/api/health';
  res.writeHead(ok ? 200 : 404, { 'content-type': 'application/json' });
  res.end(JSON.stringify(ok ? { status: 'ok' } : { error: 'Not found' }));
});

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`listening on ${port}`));