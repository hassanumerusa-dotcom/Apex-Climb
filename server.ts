import express from 'express';
import http from 'http';
import path from 'path';
import {fileURLToPath} from 'url';
import {WebSocketServer, WebSocket} from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

interface PlayerProfile {
  name: string;
  vehicleId: string;
  upgrades: Record<string, number>;
  driverPhoto: string | null;
}

interface RoomPeer {
  ws: WebSocket;
  role: 'host' | 'guest';
  profile: PlayerProfile | null;
  lastSeen: number;
}

interface Room {
  code: string;
  trackId: string;
  host: RoomPeer;
  guest: RoomPeer | null;
  inRace: boolean;
  createdAt: number;
}

const rooms = new Map<string, Room>();
const socketRoomMap = new Map<WebSocket, {code: string; role: 'host' | 'guest'}>();

function generateRoomCode(): string {
  for (let i = 0; i < 40; i++) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    if (!rooms.has(code)) return code;
  }
  return String(10000 + Math.floor(Math.random() * 89999));
}

function sendJson(ws: WebSocket | null | undefined, payload: Record<string, unknown>): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore closed socket send errors
  }
}

function getOtherPeer(room: Room, role: 'host' | 'guest'): RoomPeer | null {
  return role === 'host' ? room.guest : room.host;
}

function cleanupSocket(ws: WebSocket): void {
  const meta = socketRoomMap.get(ws);
  if (!meta) return;
  socketRoomMap.delete(ws);

  const room = rooms.get(meta.code);
  if (!room) return;

  if (meta.role === 'host') {
    if (room.guest) {
      sendJson(room.guest.ws, {
        type: 'room:closed',
        reason: 'Host left the room.',
      });
      socketRoomMap.delete(room.guest.ws);
    }
    rooms.delete(meta.code);
  } else {
    if (room.guest && room.guest.ws === ws) {
      room.guest = null;
      room.inRace = false;
      sendJson(room.host.ws, {
        type: 'peer:left',
        reason: 'Player 2 disconnected.',
      });
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({limit: '256kb'}));

  app.get('/api/health', (_req, res) => {
    res.json({ok: true, rooms: rooms.size});
  });

  app.get('/api/rooms', (_req, res) => {
    const waitingRooms: Array<{
      code: string;
      hostName: string;
      trackId: string;
      vehicleId: string;
      createdAt: number;
    }> = [];

    for (const room of rooms.values()) {
      if (!room.guest && !room.inRace) {
        waitingRooms.push({
          code: room.code,
          hostName: room.host.profile?.name || 'Host Driver',
          trackId: room.trackId,
          vehicleId: room.host.profile?.vehicleId || 'jeep',
          createdAt: room.createdAt,
        });
      }
    }

    waitingRooms.sort((a, b) => b.createdAt - a.createdAt);
    res.json({rooms: waitingRooms.slice(0, 12)});
  });

  if (!IS_PROD) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({server, path: '/ws', maxPayload: 128 * 1024});

  wss.on('connection', (ws: WebSocket) => {
    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';
      if (!type) return;

      if (type === 'ping') {
        sendJson(ws, {type: 'pong', ts: msg.ts});
        const meta = socketRoomMap.get(ws);
        if (meta) {
          const room = rooms.get(meta.code);
          const peer = room ? (meta.role === 'host' ? room.host : room.guest) : null;
          if (peer) peer.lastSeen = Date.now();
        }
        return;
      }

      if (type === 'room:host') {
        cleanupSocket(ws);
        const code = generateRoomCode();
        const trackId = typeof msg.trackId === 'string' ? msg.trackId : 'countryside';
        const profile = (msg.profile as PlayerProfile) || null;
        const hostPeer: RoomPeer = {
          ws,
          role: 'host',
          profile,
          lastSeen: Date.now(),
        };
        rooms.set(code, {
          code,
          trackId,
          host: hostPeer,
          guest: null,
          inRace: false,
          createdAt: Date.now(),
        });
        socketRoomMap.set(ws, {code, role: 'host'});
        sendJson(ws, {type: 'room:hosted', code, trackId});
        return;
      }

      if (type === 'room:join') {
        cleanupSocket(ws);
        const code = typeof msg.code === 'string' ? msg.code.trim() : '';
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, {type: 'room:error', message: `Room ${code || '?'} not found.`});
          return;
        }
        if (room.guest) {
          sendJson(ws, {type: 'room:error', message: 'Room already has 2 players.'});
          return;
        }
        const profile = (msg.profile as PlayerProfile) || null;
        const guestPeer: RoomPeer = {
          ws,
          role: 'guest',
          profile,
          lastSeen: Date.now(),
        };
        room.guest = guestPeer;
        socketRoomMap.set(ws, {code, role: 'guest'});

        sendJson(ws, {
          type: 'room:joined',
          code: room.code,
          trackId: room.trackId,
          peerProfile: room.host.profile,
        });
        sendJson(room.host.ws, {
          type: 'peer:joined',
          peerProfile: guestPeer.profile,
        });
        return;
      }

      const meta = socketRoomMap.get(ws);
      if (!meta) return;
      const room = rooms.get(meta.code);
      if (!room) return;

      const peer = meta.role === 'host' ? room.host : room.guest;
      if (peer) peer.lastSeen = Date.now();
      const other = getOtherPeer(room, meta.role);

      if (type === 'profile') {
        if (peer) {
          peer.profile = (msg.profile as PlayerProfile) || peer.profile;
        }
        if (other) {
          sendJson(other.ws, {type: 'profile', profile: msg.profile});
        }
        return;
      }

      if (type === 'track' && meta.role === 'host') {
        if (typeof msg.trackId === 'string') {
          room.trackId = msg.trackId;
        }
        if (other) {
          sendJson(other.ws, {type: 'track', trackId: room.trackId});
        }
        return;
      }

      if (type === 'countdown' && meta.role === 'host') {
        room.inRace = true;
        const payload = {
          type: 'countdown',
          trackId: room.trackId,
          startDelayMs: typeof msg.startDelayMs === 'number' ? msg.startDelayMs : 2600,
        };
        sendJson(room.host.ws, payload);
        if (room.guest) {
          sendJson(room.guest.ws, payload);
        }
        return;
      }

      if (type === 'rematch') {
        room.inRace = false;
        if (other) {
          sendJson(other.ws, {type: 'rematch'});
        }
        return;
      }

      if (type === 'state' || type === 'finish') {
        if (other) {
          sendJson(other.ws, msg);
        }
        return;
      }
    });

    ws.on('close', () => {
      cleanupSocket(ws);
    });

    ws.on('error', () => {
      cleanupSocket(ws);
    });
  });

  // Periodic stale room cleanup
  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      if (now - room.host.lastSeen > 120_000 && room.host.ws.readyState !== WebSocket.OPEN) {
        if (room.guest) {
          sendJson(room.guest.ws, {type: 'room:closed', reason: 'Host connection timed out.'});
          socketRoomMap.delete(room.guest.ws);
        }
        socketRoomMap.delete(room.host.ws);
        rooms.delete(code);
      }
    }
  }, 30_000);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Apex Climb server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
