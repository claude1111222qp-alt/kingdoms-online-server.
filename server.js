// KINGDOMS ONLINE — простой WebSocket-сервер
// Требуется Node.js 18+
// Установка: npm install
// Запуск: npm start

const http = require('http');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = Number(process.env.PORT || 8080);
const MAX_PLAYERS = 10;
const players = new Map();

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('KINGDOMS ONLINE server is running');
});

const wss = new WebSocketServer({ server, maxPayload: 2048 });

function cleanName(value) {
  return String(value || 'Герой')
    .replace(/[<>\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 18) || 'Герой';
}

function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}

function broadcast(data, except = null) {
  const packet = JSON.stringify(data);
  for (const client of wss.clients) {
    if (client !== except && client.readyState === WebSocket.OPEN) {
      client.send(packet);
    }
  }
}

wss.on('connection', (ws, req) => {
  if (players.size >= MAX_PLAYERS) {
    send(ws, { t: 'error', message: 'Комната заполнена (максимум 10 игроков)' });
    ws.close(1008, 'Room full');
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const id = Math.random().toString(36).slice(2, 10);
  const player = {
    id,
    n: cleanName(url.searchParams.get('name')),
    x: 0, y: 0, z: 12,
    lastState: 0
  };

  // Новому игроку отправляем всех уже находящихся в мире игроков.
  for (const other of players.values()) {
    send(ws, { t: 's', id: other.id, n: other.n, x: other.x, y: other.y, z: other.z });
  }

  players.set(id, player);
  ws.playerId = id;

  // Остальные клиенты узнают о новом игроке при первом обновлении координат.
  send(ws, { t: 'welcome', id, n: player.n, online: players.size });
  broadcast({ t: 'notice', message: `${player.n} подключился` }, ws);

  ws.on('message', (raw) => {
    let data;
    try { data = JSON.parse(raw.toString()); } catch { return; }
    if (!data || typeof data !== 'object') return;

    if (data.t === 's') {
      const now = Date.now();
      // Ограничиваем частоту обновлений и проверяем координаты.
      if (now - player.lastState < 40) return;
      const x = Number(data.x), y = Number(data.y), z = Number(data.z);
      if (![x, y, z].every(Number.isFinite)) return;
      if (Math.abs(x) > 100000 || Math.abs(y) > 1000 || Math.abs(z) > 100000) return;

      player.lastState = now;
      player.x = x; player.y = y; player.z = z;
      broadcast({ t: 's', id, n: player.n, x, y, z });
    } else if (data.t === 'c') {
      const message = String(data.x || '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 180);
      if (!message) return;
      broadcast({ t: 'c', id, n: player.n, x: message });
    }
  });

  ws.on('close', () => {
    players.delete(id);
    broadcast({ t: 'l', id });
    broadcast({ t: 'notice', message: `${player.n} отключился` });
  });

  ws.on('error', () => {});
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`KINGDOMS ONLINE server listening on port ${PORT}`);
});
