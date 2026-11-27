export type GameScreen =
  | 'TITLE_MENU'
  | 'CHANGE_DRIVER'
  | 'STAGE_SELECT'
  | 'GARAGE'
  | 'SETTINGS'
  | 'MULTIPLAYER_LOBBY'
  | 'PLAYING'
  | 'PAUSED'
  | 'GAME_OVER';

export type VehicleId =
  | 'jeep'
  | 'bike'
  | 'monster'
  | 'buggy'
  | 'gt_coupe'
  | 'hyper_wedge'
  | 'proto_lmp';

export type VehicleCategory = 'default' | 'premium' | 'sports';
export type TrackId = 'countryside' | 'desert' | 'arctic' | 'moon';
export type UpgradeKey = 'engine' | 'suspension' | 'tires' | 'fuel';

export interface UpgradeLevels {
  engine: number; // 1..5
  suspension: number; // 1..5
  tires: number; // 1..5
  fuel: number; // 1..5
}

export interface VehicleStatsPreview {
  power: number; // 1..100
  speed: number; // 1..100
  grip: number; // 1..100
  suspension: number; // 1..100
}

export interface VehicleConfig {
  id: VehicleId;
  category: VehicleCategory;
  name: string;
  tagline: string;
  unlockCost: number;
  bodyColor: string;
  secondaryColor: string;
  accentColor: string;
  rollCageColor: string;
  caliperColor: string;
  stats: VehicleStatsPreview;
  // Physics dimensions in meters
  chassisWidth: number;
  chassisHeight: number;
  wheelRadius: number;
  rearWheelX: number; // relative to chassis center
  frontWheelX: number;
  wheelRestY: number; // downward offset from chassis center when uncompressed
  suspensionTravel: number;
  baseStiffness: number;
  baseDamping: number;
  mass: number;
  inertia: number;
  baseTorque: number;
  maxWheelSpeed: number; // rad/s
  baseGrip: number;
  airPitchTorque: number;
  driveType: '4WD' | 'RWD';
  hasRollCage: boolean;
  driverOffsetX: number; // relative to chassis center
  driverOffsetY: number; // upward negative offset from chassis center
  headClearanceRadius: number;
  fuelBurnRate: number; // % per second at full load
}

export interface TrackConfig {
  id: TrackId;
  stageNumber?: 1 | 2;
  stageTag?: string;
  name: string;
  subtitle: string;
  unlockCost: number;
  gravity: number; // m/s^2
  surfaceGrip: number; // multiplier 0.5..1.15
  hillRoughness: number;
  hillAmplitude: number;
  fuelIntervalMeters: number;
  skyTop: string;
  skyBottom: string;
  sunColor: string;
  farHillColor: string;
  midHillColor: string;
  groundFillTop: string;
  groundFillBottom: string;
  surfaceStrokeColor: string;
  surfaceTrimColor: string;
  particleColor: string;
  weatherType: 'none' | 'dust' | 'snow' | 'stars';
}

export interface SaveData {
  coins: number;
  selectedVehicle: VehicleId;
  selectedTrack: TrackId;
  unlockedVehicles: VehicleId[];
  unlockedTracks: TrackId[];
  upgrades: Record<VehicleId, UpgradeLevels>;
  bestDistances: Record<TrackId, number>;
  muted: boolean;
  musicEnabled: boolean;
  showControlHints: boolean;
  botMode: boolean;
  playerName: string;
}

export interface HudSnapshot {
  distance: number;
  bestDistance: number;
  runCoins: number;
  totalCoins: number;
  fuel: number; // 0..100
  rpmRatio: number; // 0..1
  speedKmh: number;
  airtimeActive: boolean;
  flipsInRun: number;
  lowFuel: boolean;
  difficultyLevel: number; // 1..10 smooth progression indicator
}

export interface GameOverSummary {
  reason: 'crash' | 'out_of_fuel';
  distance: number;
  bestDistance: number;
  isNewBest: boolean;
  runCoins: number;
  trickBonusCoins: number;
  flips: number;
}

export interface InputState {
  gas: boolean;
  brake: boolean;
}

export type MultiplayerTransportMode = 'lan' | 'ws' | 'bt';
export type MultiplayerRole = 'host' | 'guest';

export interface BluetoothDeviceEntry {
  name: string;
  address: string;
  bonded: boolean;
  rssi?: number;
}

export interface MultiplayerPlayerProfile {
  name: string;
  vehicleId: VehicleId;
  upgrades: UpgradeLevels;
  driverPhoto: string | null;
}

export interface MultiplayerStatePacket {
  type: 'state';
  seq: number;
  t: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  theta: number;
  omega: number;
  rearComp: number;
  frontComp: number;
  wheelAngle: number;
  wheelOmega: number;
  fuel: number;
  rpmRatio: number;
  gas: boolean;
  brake: boolean;
  dist: number;
  crashed: boolean;
  reason?: 'crash' | 'out_of_fuel';
}

export interface RemoteCarRenderState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  theta: number;
  rearComp: number;
  frontComp: number;
  wheelAngle: number;
  headBobOffset: number;
  headTiltOffset: number;
  vehicleId: VehicleId;
  name: string;
  dist: number;
  crashed: boolean;
  gas: boolean;
  brake: boolean;
}

export interface DiscoveredHost {
  id: string;
  mode: MultiplayerTransportMode;
  hostName: string;
  trackId: TrackId;
  vehicleId: VehicleId;
  code?: string;
  ip?: string;
  port?: number;
  address?: string;
  lastSeen: number;
}

