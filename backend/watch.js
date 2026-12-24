const ws = new WebSocket('ws://localhost:3000/ws?matchId=demo&since=0');
ws.onmessage = e => console.log(JSON.parse(e.data).seq);
ws.onerror = () => console.log('Could not connect. Is the server running?');