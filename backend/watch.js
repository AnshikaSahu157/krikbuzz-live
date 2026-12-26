const WS_BASE = import.meta.env.VITE_WS_URL ||
  `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;

const ws = new WebSocket(`${WS_BASE}/ws?matchId=demo&since=0`);
ws.onmessage = e => console.log(JSON.parse(e.data).seq);
ws.onerror = () => console.log('Could not connect. Is the server running?');