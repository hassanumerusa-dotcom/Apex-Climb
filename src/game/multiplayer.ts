import {
  DiscoveredHost,
  GameOverSummary,
  MultiplayerPlayerProfile,
  MultiplayerRole,
  MultiplayerStatePacket,
  MultiplayerTransportMode,
  RemoteCarRenderState,
  TrackId,
  VehicleId,
} from './types';

export interface NativeWifiBridge {
  isNativeAvailable(): boolean;
  getLocalIpAddress(): string;
  startHost(hostName: string, trackId: string, vehicleId: string): number;
  startDiscovery(): void;
  stopDiscovery(): void;
  connectToHost(ip: string, port: number): void;
  sendMessage(json: string): void;
  stopAll(): void;
}

declare global {
  interface Window {
    AndroidWifiBridge?: NativeWifiBridge;
    __onNativeWifiEvent?: (eventName: string, payload: string) => void;
    __onNativeWifiMessage?: (messageJson: string) => void;
    __onNativeWifiHostFound?: (hostJson: string) => void;
  }
}

export function isNativeLanAvailable(): boolean {
  try {
    return Boolean(window.AndroidWifiBridge?.isNativeAvailable());
  } catch {
    return false;
  }
}

export function getNativeLocalIp(): string {
  try {
    return window.AndroidWifiBridge?.getLocalIpAddress() || '';
  } catch {
    return '';
  }
}

export async function compressDriverPhotoForNetwork(
  dataUrl: string | null
): Promise<string | null> {
  if (!dataUrl) return null;
  if (dataUrl.length <= 16_000) return dataUrl;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const size = 96;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        const minSide = Math.min(img.naturalWidth, img.naturalHeight);
        const sx = (img.naturalWidth - minSide) / 2;
        const sy = (img.naturalHeight - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/**
 * Smooth dead-reckoning + exponential error-correction tracker for the remote opponent's car.
 * Keeps opponent movement buttery smooth at 60 FPS even over 25-33 Hz Wi-Fi updates.
 */
export class RemoteCarTracker {
  public profile: MultiplayerPlayerProfile | null = null;
  public dist = 0;
  public crashed = false;
  public crashReason: 'crash' | 'out_of_fuel' | null = null;
  public finishedSummary: GameOverSummary | null = null;

  private targetX = 2;
  private targetY = 0.5;
  private targetVx = 0;
  private targetVy = 0;
  private targetTheta = 0;
  private targetOmega = 0;
  private targetRearComp = 0.08;
  private targetFrontComp = 0.08;
  private targetWheelAngle = 0;
  private targetWheelOmega = 0;
  private gas = false;
  private brake = false;

  private curX = 2;
  private curY = 0.5;
  private curVx = 0;
  private curVy = 0;
  private curTheta = 0;
  private curRearComp = 0.08;
  private curFrontComp = 0.08;
  private curWheelAngle = 0;
  private headBobOffset = 0;
  private headTiltOffset = 0;

  private lastSeq = -1;
  private lastRecvAt = 0;
  private hasPacket = false;

  public reset(startY = 0.5): void {
    this.dist = 0;
    this.crashed = false;
    this.crashReason = null;
    this.finishedSummary = null;
    this.targetX = 2;
    this.targetY = startY;
    this.targetVx = 0;
    this.targetVy = 0;
    this.targetTheta = 0;
    this.targetOmega = 0;
    this.targetRearComp = 0.08;
    this.targetFrontComp = 0.08;
    this.targetWheelAngle = 0;
    this.targetWheelOmega = 0;
    this.gas = false;
    this.brake = false;

    this.curX = 2;
    this.curY = startY;
    this.curVx = 0;
    this.curVy = 0;
    this.curTheta = 0;
    this.curRearComp = 0.08;
    this.curFrontComp = 0.08;
    this.curWheelAngle = 0;
    this.headBobOffset = 0;
    this.headTiltOffset = 0;
    this.lastSeq = -1;
    this.lastRecvAt = performance.now();
    this.hasPacket = false;
  }

  public applyPacket(pkt: MultiplayerStatePacket): void {
    if (pkt.seq <= this.lastSeq && this.lastSeq - pkt.seq < 200) {
      return;
    }
    this.lastSeq = pkt.seq;
    this.lastRecvAt = performance.now();

    if (!this.hasPacket) {
      this.hasPacket = true;
      this.curX = pkt.x;
      this.curY = pkt.y;
      this.curTheta = pkt.theta;
      this.curWheelAngle = pkt.wheelAngle;
    }

    this.targetX = pkt.x;
    this.targetY = pkt.y;
    this.targetVx = pkt.vx;
    this.targetVy = pkt.vy;
    this.targetTheta = pkt.theta;
    this.targetOmega = pkt.omega;
    this.targetRearComp = pkt.rearComp;
    this.targetFrontComp = pkt.frontComp;
    this.targetWheelAngle = pkt.wheelAngle;
    this.targetWheelOmega = pkt.wheelOmega;
    this.gas = pkt.gas;
    this.brake = pkt.brake;
    this.dist = Math.max(this.dist, pkt.dist);
    if (pkt.crashed) {
      this.crashed = true;
      this.crashReason = pkt.reason || 'crash';
    }
  }

  public update(dt: number): RemoteCarRenderState | null {
    if (!this.profile) return null;

    const sincePacket = Math.max(0, (performance.now() - this.lastRecvAt) / 1000);
    // Cap dead-reckoning horizon so brief Wi-Fi drops don't overshoot off-track
    const extrapDt = Math.min(sincePacket, 0.22);
    const predX = this.targetX + this.targetVx * extrapDt;
    const predY = this.targetY + this.targetVy * extrapDt;
    const predTheta = this.targetTheta + this.targetOmega * extrapDt;
    const predWheelAngle = this.targetWheelAngle + this.targetWheelOmega * extrapDt;

    const jumpDist = Math.hypot(predX - this.curX, predY - this.curY);
    if (jumpDist > 7.5) {
      this.curX = predX;
      this.curY = predY;
      this.curTheta = predTheta;
      this.curWheelAngle = predWheelAngle;
    } else {
      const alpha = 1 - Math.exp(-dt * 18);
      this.curX += (predX - this.curX) * alpha;
      this.curY += (predY - this.curY) * alpha;
      // Shortest angular interpolation
      let dTheta = predTheta - this.curTheta;
      while (dTheta > Math.PI) dTheta -= Math.PI * 2;
      while (dTheta < -Math.PI) dTheta += Math.PI * 2;
      this.curTheta += dTheta * alpha;
      this.curWheelAngle += (predWheelAngle - this.curWheelAngle) * alpha;
    }

    const compAlpha = 1 - Math.exp(-dt * 20);
    this.curVx += (this.targetVx - this.curVx) * compAlpha;
    this.curVy += (this.targetVy - this.curVy) * compAlpha;
    this.curRearComp += (this.targetRearComp - this.curRearComp) * compAlpha;
    this.curFrontComp += (this.targetFrontComp - this.curFrontComp) * compAlpha;

    const targetBob = Math.max(-0.09, Math.min(0.09, -this.curVy * 0.008));
    const targetTilt = Math.max(-0.16, Math.min(0.16, -this.curVx * 0.006));
    this.headBobOffset += (targetBob - this.headBobOffset) * Math.min(1, dt * 10);
    this.headTiltOffset += (targetTilt - this.headTiltOffset) * Math.min(1, dt * 10);

    return {
      x: this.curX,
      y: this.curY,
      vx: this.curVx,
      vy: this.curVy,
      theta: this.curTheta,
      rearComp: this.curRearComp,
      frontComp: this.curFrontComp,
      wheelAngle: this.curWheelAngle,
      headBobOffset: this.headBobOffset,
      headTiltOffset: this.headTiltOffset,
      vehicleId: (this.profile.vehicleId || 'jeep') as VehicleId,
      name: this.profile.name || 'Player 2',
      dist: this.dist,
      crashed: this.crashed,
      gas: this.gas,
      brake: this.brake,
    };
  }
}

export type ConnectionPhase =
  | 'IDLE'
  | 'CONNECTING'
  | 'WAITING_FOR_PEER'
  | 'LOBBY_READY'
  | 'COUNTDOWN'
  | 'RACING'
  | 'ERROR';

export interface MultiplayerSnapshot {
  active: boolean;
  mode: MultiplayerTransportMode;
  role: MultiplayerRole | null;
  phase: ConnectionPhase;
  roomCode: string;
  localIp: string;
  localPort: number;
  trackId: TrackId;
  pingMs: number | null;
  errorMessage: string | null;
  peerProfile: MultiplayerPlayerProfile | null;
  discoveredHosts: DiscoveredHost[];
  countdownSec: number | null;
}

export interface MultiplayerCallbacks {
  onSnapshot: (snap: MultiplayerSnapshot) => void;
  onStartCountdown: (trackId: TrackId, delayMs: number) => void;
  onRemoteState: (pkt: MultiplayerStatePacket) => void;
  onRemoteFinish: (summary: GameOverSummary) => void;
  onRematch: () => void;
  onPeerProfile: (profile: MultiplayerPlayerProfile) => void;
}

/**
 * Dual-transport 2-player Wi-Fi multiplayer manager:
 * - Native Android Wi-Fi LAN (TCP + UDP auto-discovery via AndroidWifiBridge)
 * - WebSocket Room Code (/ws on server.ts) for browsers or cross-network play
 */
export class MultiplayerManager {
  private callbacks: MultiplayerCallbacks;
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private wsRoomsPollTimer: number | null = null;
  private lanPruneTimer: number | null = null;
  private localProfile: MultiplayerPlayerProfile | null = null;
  private stateSeq = 0;

  private state: MultiplayerSnapshot = {
    active: false,
    mode: isNativeLanAvailable() ? 'lan' : 'ws',
    role: null,
    phase: 'IDLE',
    roomCode: '',
    localIp: getNativeLocalIp(),
    localPort: 19842,
    trackId: 'countryside',
    pingMs: null,
    errorMessage: null,
    peerProfile: null,
    discoveredHosts: [],
    countdownSec: null,
  };

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
    this.bindNativeBridgeCallbacks();
  }

  public getSnapshot(): MultiplayerSnapshot {
    return {...this.state, discoveredHosts: [...this.state.discoveredHosts]};
  }

  private updateState(patch: Partial<MultiplayerSnapshot>): void {
    this.state = {...this.state, ...patch};
    this.callbacks.onSnapshot(this.getSnapshot());
  }

  public setMode(mode: MultiplayerTransportMode): void {
    if (this.state.phase !== 'IDLE' && this.state.phase !== 'ERROR') {
      this.disconnect();
    }
    this.updateState({
      mode,
      errorMessage: null,
      discoveredHosts: [],
      localIp: mode === 'lan' ? getNativeLocalIp() : '',
    });
  }

  private bindNativeBridgeCallbacks(): void {
    window.__onNativeWifiEvent = (eventName: string, payload: string) => {
      if (this.state.mode !== 'lan') return;
      if (eventName === 'hosted') {
        const [ip, portStr] = payload.split(':');
        this.updateState({
          active: true,
          phase: 'WAITING_FOR_PEER',
          localIp: ip || getNativeLocalIp(),
          localPort: Number(portStr) || 19842,
          errorMessage: null,
        });
      } else if (eventName === 'peer_connected' || eventName === 'connected') {
        this.updateState({
          active: true,
          phase: 'LOBBY_READY',
          errorMessage: null,
        });
        this.stopDiscovery();
        if (this.localProfile) {
          this.sendRaw({type: 'profile', profile: this.localProfile});
        }
        if (this.state.role === 'host') {
          this.sendRaw({type: 'track', trackId: this.state.trackId});
        }
        this.startPingLoop();
      } else if (eventName === 'disconnected') {
        this.stopPingLoop();
        this.updateState({
          phase: 'ERROR',
          peerProfile: null,
          pingMs: null,
          errorMessage: 'Other player disconnected from Wi-Fi session.',
        });
      } else if (eventName === 'error') {
        this.stopPingLoop();
        this.updateState({
          phase: 'ERROR',
          errorMessage: payload || 'Wi-Fi connection failed.',
        });
      }
    };

    window.__onNativeWifiMessage = (messageJson: string) => {
      try {
        const msg = JSON.parse(messageJson) as Record<string, unknown>;
        this.handleIncomingMessage(msg);
      } catch {
        // Ignore malformed packets
      }
    };

    window.__onNativeWifiHostFound = (hostJson: string) => {
      try {
        const host = JSON.parse(hostJson) as {
          hostName?: string;
          trackId?: TrackId;
          vehicleId?: VehicleId;
          ip?: string;
          port?: number;
        };
        if (!host.ip) return;
        const id = `lan:${host.ip}:${host.port || 19842}`;
        const entry: DiscoveredHost = {
          id,
          mode: 'lan',
          hostName: host.hostName || 'Host Driver',
          trackId: host.trackId || 'countryside',
          vehicleId: host.vehicleId || 'jeep',
          ip: host.ip,
          port: host.port || 19842,
          lastSeen: Date.now(),
        };
        const others = this.state.discoveredHosts.filter((h) => h.id !== id);
        this.updateState({discoveredHosts: [entry, ...others]});
      } catch {
        // Ignore malformed beacons
      }
    };
  }

  public startDiscovery(): void {
    this.stopDiscovery();
    if (this.state.mode === 'lan' && isNativeLanAvailable()) {
      window.AndroidWifiBridge?.startDiscovery();
      this.lanPruneTimer = window.setInterval(() => {
        const cutoff = Date.now() - 3000;
        const filtered = this.state.discoveredHosts.filter((h) => h.lastSeen >= cutoff);
        if (filtered.length !== this.state.discoveredHosts.length) {
          this.updateState({discoveredHosts: filtered});
        }
      }, 1200);
    } else {
      const fetchRooms = async () => {
        try {
          const res = await fetch('/api/rooms');
          if (!res.ok) return;
          const data = (await res.json()) as {
            rooms?: Array<{
              code: string;
              hostName: string;
              trackId: TrackId;
              vehicleId: VehicleId;
              createdAt: number;
            }>;
          };
          const list: DiscoveredHost[] = (data.rooms || []).map((r) => ({
            id: `ws:${r.code}`,
            mode: 'ws',
            hostName: r.hostName,
            trackId: r.trackId,
            vehicleId: r.vehicleId,
            code: r.code,
            lastSeen: Date.now(),
          }));
          this.updateState({discoveredHosts: list});
        } catch {
          // Ignore transient polling failures
        }
      };
      void fetchRooms();
      this.wsRoomsPollTimer = window.setInterval(() => void fetchRooms(), 2200);
    }
  }

  public stopDiscovery(): void {
    if (this.wsRoomsPollTimer !== null) {
      window.clearInterval(this.wsRoomsPollTimer);
      this.wsRoomsPollTimer = null;
    }
    if (this.lanPruneTimer !== null) {
      window.clearInterval(this.lanPruneTimer);
      this.lanPruneTimer = null;
    }
    if (isNativeLanAvailable()) {
      window.AndroidWifiBridge?.stopDiscovery();
    }
  }

  public hostGame(profile: MultiplayerPlayerProfile, trackId: TrackId): void {
    this.disconnect(false);
    this.localProfile = profile;
    this.stateSeq = 0;

    if (this.state.mode === 'lan' && isNativeLanAvailable()) {
      const ip = getNativeLocalIp();
      this.updateState({
        active: true,
        role: 'host',
        phase: 'CONNECTING',
        trackId,
        localIp: ip,
        peerProfile: null,
        errorMessage: null,
      });
      const port = window.AndroidWifiBridge?.startHost(profile.name, trackId, profile.vehicleId);
      if (port && port > 0) {
        this.updateState({
          phase: 'WAITING_FOR_PEER',
          localIp: getNativeLocalIp() || ip,
          localPort: port,
        });
      }
      return;
    }

    // WebSocket room host
    this.updateState({
      active: true,
      role: 'host',
      phase: 'CONNECTING',
      trackId,
      roomCode: '',
      peerProfile: null,
      errorMessage: null,
    });
    this.openWebSocket(() => {
      this.sendRaw({type: 'room:host', trackId, profile});
    });
  }

  public joinGame(
    profile: MultiplayerPlayerProfile,
    target: {code?: string; ip?: string; port?: number}
  ): void {
    this.disconnect(false);
    this.localProfile = profile;
    this.stateSeq = 0;

    if (this.state.mode === 'lan' && isNativeLanAvailable()) {
      const ip = (target.ip || '').trim();
      if (!ip) {
        this.updateState({
          phase: 'ERROR',
          errorMessage: 'Enter the Host IP address shown on Player 1’s phone.',
        });
        return;
      }
      this.updateState({
        active: true,
        role: 'guest',
        phase: 'CONNECTING',
        peerProfile: null,
        errorMessage: null,
      });
      window.AndroidWifiBridge?.connectToHost(ip, target.port || 19842);
      return;
    }

    // WebSocket room join
    const code = (target.code || '').trim();
    if (!code) {
      this.updateState({
        phase: 'ERROR',
        errorMessage: 'Enter a 4-digit Room Code to join.',
      });
      return;
    }
    this.updateState({
      active: true,
      role: 'guest',
      phase: 'CONNECTING',
      roomCode: code,
      peerProfile: null,
      errorMessage: null,
    });
    this.openWebSocket(() => {
      this.sendRaw({type: 'room:join', code, profile});
    });
  }

  public updateLocalProfile(profile: MultiplayerPlayerProfile): void {
    this.localProfile = profile;
    if (this.state.phase === 'LOBBY_READY') {
      this.sendRaw({type: 'profile', profile});
    }
  }

  public setHostTrack(trackId: TrackId): void {
    if (this.state.role !== 'host') return;
    this.updateState({trackId});
    if (this.state.phase === 'LOBBY_READY') {
      this.sendRaw({type: 'track', trackId});
    }
  }

  public startRace(): void {
    if (this.state.role !== 'host' || this.state.phase !== 'LOBBY_READY') return;
    const startDelayMs = 2400;
    this.sendRaw({type: 'countdown', trackId: this.state.trackId, startDelayMs});
    // In LAN mode, peer doesn't echo back to host, so trigger host countdown locally too
    if (this.state.mode === 'lan') {
      this.updateState({phase: 'COUNTDOWN'});
      this.callbacks.onStartCountdown(this.state.trackId, startDelayMs);
    }
  }

  public sendState(pkt: Omit<MultiplayerStatePacket, 'type' | 'seq' | 't'>): void {
    if (!this.state.active) return;
    this.stateSeq++;
    const full: MultiplayerStatePacket = {
      type: 'state',
      seq: this.stateSeq,
      t: Math.round(performance.now()),
      ...pkt,
    };
    this.sendRaw(full as unknown as Record<string, unknown>);
  }

  public sendFinish(summary: GameOverSummary): void {
    if (!this.state.active) return;
    this.sendRaw({type: 'finish', summary});
  }

  public sendRematch(): void {
    if (!this.state.active) return;
    this.sendRaw({type: 'rematch'});
    this.updateState({phase: 'LOBBY_READY'});
    this.callbacks.onRematch();
  }

  public markRacing(): void {
    if (this.state.active) {
      this.updateState({phase: 'RACING', countdownSec: null});
    }
  }

  public disconnect(resetToIdle = true): void {
    this.stopPingLoop();
    this.stopDiscovery();
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    if (isNativeLanAvailable()) {
      window.AndroidWifiBridge?.stopAll();
    }
    if (resetToIdle) {
      this.updateState({
        active: false,
        role: null,
        phase: 'IDLE',
        roomCode: '',
        pingMs: null,
        errorMessage: null,
        peerProfile: null,
        countdownSec: null,
      });
    }
  }

  private openWebSocket(onOpen: () => void): void {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      onOpen();
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      try {
        const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        this.handleIncomingMessage(msg);
      } catch {
        // Ignore malformed messages
      }
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      this.stopPingLoop();
      this.updateState({
        phase: 'ERROR',
        errorMessage: 'Unable to reach multiplayer server.',
      });
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.stopPingLoop();
      if (this.state.active && this.state.phase !== 'IDLE') {
        this.updateState({
          phase: 'ERROR',
          errorMessage: 'Connection to room closed.',
        });
      }
    };
  }

  private sendRaw(payload: Record<string, unknown>): void {
    const json = JSON.stringify(payload);
    if (this.state.mode === 'lan' && isNativeLanAvailable()) {
      window.AndroidWifiBridge?.sendMessage(json);
    } else if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(json);
    }
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    const sendPing = () => {
      this.sendRaw({type: 'ping', ts: performance.now()});
    };
    sendPing();
    this.pingTimer = window.setInterval(sendPing, 2000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private handleIncomingMessage(msg: Record<string, unknown>): void {
    const type = typeof msg.type === 'string' ? msg.type : '';
    switch (type) {
      case 'ping': {
        this.sendRaw({type: 'pong', ts: msg.ts});
        break;
      }
      case 'pong': {
        if (typeof msg.ts === 'number') {
          const rtt = Math.max(1, Math.round(performance.now() - msg.ts));
          this.updateState({pingMs: rtt});
        }
        break;
      }
      case 'room:hosted': {
        this.updateState({
          phase: 'WAITING_FOR_PEER',
          roomCode: String(msg.code || ''),
          trackId: (msg.trackId as TrackId) || this.state.trackId,
        });
        this.startPingLoop();
        break;
      }
      case 'room:joined': {
        const peerProfile = (msg.peerProfile as MultiplayerPlayerProfile) || null;
        if (peerProfile) {
          this.callbacks.onPeerProfile(peerProfile);
        }
        this.updateState({
          phase: 'LOBBY_READY',
          roomCode: String(msg.code || this.state.roomCode),
          trackId: (msg.trackId as TrackId) || 'countryside',
          peerProfile,
          errorMessage: null,
        });
        this.stopDiscovery();
        this.startPingLoop();
        break;
      }
      case 'peer:joined': {
        const peerProfile = (msg.peerProfile as MultiplayerPlayerProfile) || null;
        if (peerProfile) {
          this.callbacks.onPeerProfile(peerProfile);
        }
        this.updateState({
          phase: 'LOBBY_READY',
          peerProfile,
          errorMessage: null,
        });
        break;
      }
      case 'peer:left':
      case 'room:closed': {
        this.updateState({
          phase: this.state.role === 'host' && type === 'peer:left' ? 'WAITING_FOR_PEER' : 'ERROR',
          peerProfile: null,
          errorMessage:
            type === 'peer:left'
              ? 'Player 2 left the match.'
              : String(msg.reason || 'Host closed the room.'),
        });
        break;
      }
      case 'room:error': {
        this.updateState({
          phase: 'ERROR',
          errorMessage: String(msg.message || 'Could not join room.'),
        });
        break;
      }
      case 'profile': {
        const peerProfile = (msg.profile as MultiplayerPlayerProfile) || null;
        if (peerProfile) {
          this.callbacks.onPeerProfile(peerProfile);
          this.updateState({peerProfile});
        }
        break;
      }
      case 'track': {
        if (typeof msg.trackId === 'string') {
          this.updateState({trackId: msg.trackId as TrackId});
        }
        break;
      }
      case 'countdown': {
        const trackId = (msg.trackId as TrackId) || this.state.trackId;
        const delayMs = typeof msg.startDelayMs === 'number' ? msg.startDelayMs : 2400;
        this.updateState({trackId, phase: 'COUNTDOWN'});
        this.callbacks.onStartCountdown(trackId, delayMs);
        break;
      }
      case 'state': {
        this.callbacks.onRemoteState(msg as unknown as MultiplayerStatePacket);
        break;
      }
      case 'finish': {
        if (msg.summary) {
          this.callbacks.onRemoteFinish(msg.summary as GameOverSummary);
        }
        break;
      }
      case 'rematch': {
        this.updateState({phase: 'LOBBY_READY'});
        this.callbacks.onRematch();
        break;
      }
    }
  }
}
