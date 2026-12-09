import express from 'express';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { GameManager } from './game.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const DIST = path.join(__dirname, '..', 'dist');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: true },
  pingInterval: 10000,
  pingTimeout: 8000,
});

const games = new GameManager(io);
io.on('connection', (socket) => games.register(socket));

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) out.push(a.address);
    }
  }
  return out;
}

// Lets the host screen build a QR code that phones can actually reach.
app.get('/api/info', (_req, res) => {
  res.json({ publicUrl: process.env.PUBLIC_URL || null, lanIps: lanAddresses() });
});

app.get('/healthz', (_req, res) => res.json({ ok: true, rooms: games.rooms.size }));

if (fs.existsSync(path.join(DIST, 'index.html'))) {
  app.use(express.static(DIST, { index: false, maxAge: '1h' }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/socket.io')) return next();
    // never cache the HTML shell, so every visit loads the newest build
    res.sendFile(path.join(DIST, 'index.html'), { headers: { 'Cache-Control': 'no-cache' } });
  });
} else {
  app.get('/', (_req, res) => res.type('text').send('הדילמה: השרת רץ. בפיתוח פתחו את http://localhost:5173 , או הריצו npm run build ואז npm start.'));
}

server.listen(PORT, '0.0.0.0', () => {
  const lan = lanAddresses().map((ip) => `http://${ip}:${PORT}`);
  console.log(`\n🎉 הדילמה רצה על http://localhost:${PORT}`);
  if (lan.length) console.log(`   ברשת המקומית: ${lan.join('  ')}`);
  if (process.env.PUBLIC_URL) console.log(`   כתובת ציבורית (QR): ${process.env.PUBLIC_URL}`);
  console.log('');
});
