import React, {useEffect, useState} from 'react';
import {
  ArrowLeft,
  Bluetooth,
  Check,
  Copy,
  Link2,
  Loader2,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  UserCheck,
  Users,
  Wifi,
} from 'lucide-react';
import {DEFAULT_VEHICLE_ID, TRACKS, TRACK_ORDER, VEHICLES} from '../game/data';
import {
  isNativeBluetoothAvailable,
  isNativeLanAvailable,
  MultiplayerSnapshot,
} from '../game/multiplayer';
import {MultiplayerTransportMode, SaveData, TrackId} from '../game/types';

interface MultiplayerModalProps {
  save: SaveData;
  customDriverPhoto: string | null;
  mp: MultiplayerSnapshot;
  onUpdatePlayerName: (name: string) => void;
  onSelectMode: (mode: MultiplayerTransportMode) => void;
  onHostGame: (trackId: TrackId) => void;
  onJoinGame: (target: {code?: string; ip?: string; port?: number; address?: string}) => void;
  onChangeHostTrack: (trackId: TrackId) => void;
  onStartMatch: () => void;
  onDisconnect: () => void;
  onStartDiscovery: () => void;
  onStopDiscovery: () => void;
  onRequestBtPermissions: () => void;
  onEnableBluetooth: () => void;
  onRequestBtDiscoverable: () => void;
  onPairBtDevice: (address: string) => void;
  onBack: () => void;
}

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  save,
  customDriverPhoto,
  mp,
  onUpdatePlayerName,
  onSelectMode,
  onHostGame,
  onJoinGame,
  onChangeHostTrack,
  onStartMatch,
  onDisconnect,
  onStartDiscovery,
  onStopDiscovery,
  onRequestBtPermissions,
  onEnableBluetooth,
  onRequestBtDiscoverable,
  onPairBtDevice,
  onBack,
}) => {
  const nativeLan = isNativeLanAvailable();
  const nativeBt = isNativeBluetoothAvailable();
  const isBt = mp.mode === 'bt';
  const [hostTrack, setHostTrack] = useState<TrackId>(save.selectedTrack);
  const [joinInput, setJoinInput] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  const isInLobby =
    mp.phase === 'CONNECTING' ||
    mp.phase === 'WAITING_FOR_PEER' ||
    mp.phase === 'LOBBY_READY' ||
    mp.phase === 'COUNTDOWN';

  // Always start on the Play Multiplayer mode chooser unless already in a live lobby/rematch
  const [modeSelected, setModeSelected] = useState<boolean>(() => isInLobby);

  useEffect(() => {
    setHostTrack(save.selectedTrack);
  }, [save.selectedTrack]);

  useEffect(() => {
    if (isInLobby) {
      setModeSelected(true);
    }
  }, [isInLobby]);

  useEffect(() => {
    if (modeSelected && !isInLobby) {
      onStartDiscovery();
      return () => {
        onStopDiscovery();
      };
    }
    onStopDiscovery();
    return undefined;
  }, [modeSelected, isInLobby, mp.mode, onStartDiscovery, onStopDiscovery]);

  const handleCopyShareValue = (val: string) => {
    if (!val) return;
    try {
      void navigator.clipboard?.writeText(val);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures in restricted WebViews
    }
  };

  const handleChooseWifi = () => {
    onSelectMode(nativeLan ? 'lan' : 'ws');
    setModeSelected(true);
  };

  const handleChooseBluetooth = () => {
    onSelectMode('bt');
    setModeSelected(true);
  };

  const localVehicle = VEHICLES[save.selectedVehicle] ?? VEHICLES[DEFAULT_VEHICLE_ID];
  const peerVehicle = mp.peerProfile
    ? VEHICLES[mp.peerProfile.vehicleId] ?? VEHICLES[DEFAULT_VEHICLE_ID]
    : null;
  const activeTrack = TRACKS[isInLobby ? mp.trackId : hostTrack] ?? TRACKS.countryside;

  return (
    <div className="absolute inset-0 bg-slate-950/94 flex flex-col p-4 sm:p-5 overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (isInLobby) {
                onDisconnect();
              } else if (modeSelected) {
                onStopDiscovery();
                setModeSelected(false);
              } else {
                onBack();
              }
            }}
            aria-label="Back"
            className="w-11 h-11 flex items-center justify-center rounded-xl bg-slate-800 border border-white/15 text-white hover:bg-slate-700"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h2 className="text-lg sm:text-xl font-black text-white leading-tight flex items-center gap-2">
              {!modeSelected && !isInLobby ? (
                <>
                  <Users className="w-5 h-5 text-sky-400 shrink-0" />
                  <span>Play Multiplayer</span>
                </>
              ) : isBt ? (
                <>
                  <Bluetooth className="w-5 h-5 text-indigo-400 shrink-0" />
                  <span>Bluetooth Multiplayer</span>
                </>
              ) : (
                <>
                  <Wifi className="w-5 h-5 text-sky-400 shrink-0" />
                  <span>Wi-Fi Multiplayer</span>
                </>
              )}
            </h2>
            <p className="text-xs text-slate-400">
              {!modeSelected && !isInLobby
                ? 'Choose Wi-Fi Multiplayer or Bluetooth Multiplayer for 2-player real-time racing'
                : isBt
                  ? 'Direct phone-to-phone Bluetooth multiplayer without Wi-Fi or internet'
                  : mp.mode === 'lan'
                    ? 'Direct Wi-Fi LAN between two Android phones on the same network'
                    : 'Same-track real-time multiplayer via Wi-Fi Room Code'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {modeSelected && !isInLobby && (
            <button
              type="button"
              onClick={() => {
                onStopDiscovery();
                setModeSelected(false);
              }}
              className="px-3 py-1.5 rounded-xl bg-slate-900 border border-white/15 text-xs font-bold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              Change Mode
            </button>
          )}

          {modeSelected && nativeLan && !isBt && !isInLobby && (
            <div className="flex items-center gap-1 p-1 bg-slate-900 border border-white/10 rounded-xl">
              <button
                type="button"
                onClick={() => onSelectMode('lan')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                  mp.mode === 'lan'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Wi-Fi LAN
              </button>
              <button
                type="button"
                onClick={() => onSelectMode('ws')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                  mp.mode === 'ws'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Room Code
              </button>
            </div>
          )}

          <div className="flex items-center gap-2 bg-slate-900 border border-white/15 rounded-xl px-3 py-1.5">
            <span className="text-[11px] font-bold text-slate-400">NAME</span>
            <input
              type="text"
              maxLength={14}
              value={save.playerName}
              onChange={(e) => onUpdatePlayerName(e.target.value)}
              placeholder="Racer"
              className="w-24 sm:w-28 bg-transparent text-sm font-bold text-white focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Error Banner */}
      {mp.errorMessage && (
        <div className="mt-3 px-4 py-2.5 rounded-xl bg-rose-950/75 border border-rose-400/40 text-rose-200 text-xs font-semibold flex items-center justify-between gap-3 shrink-0">
          <span>{mp.errorMessage}</span>
          <button
            type="button"
            onClick={onDisconnect}
            className="px-3 py-1 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-100 font-bold hover:bg-rose-500/30 whitespace-nowrap"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Step 1: Choose Wi-Fi Multiplayer or Bluetooth Multiplayer */}
      {!modeSelected && !isInLobby ? (
        <div className="flex-1 flex flex-col justify-center items-center py-4 overflow-y-auto">
          <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Wi-Fi Multiplayer Card */}
            <button
              type="button"
              onClick={handleChooseWifi}
              className="group text-left bg-slate-900/90 hover:bg-slate-800/95 border border-sky-400/35 hover:border-sky-400 rounded-2xl p-6 flex flex-col justify-between gap-5 transition-all active:scale-[0.99] shadow-xl"
            >
              <div>
                <div className="w-12 h-12 rounded-xl bg-sky-500/15 border border-sky-400/40 flex items-center justify-center mb-4">
                  <Wifi className="w-6 h-6 text-sky-400" />
                </div>
                <div className="text-[11px] font-black uppercase tracking-wider text-sky-400 mb-1">
                  WIRELESS NETWORK & ROOM CODE
                </div>
                <h3 className="text-xl font-black text-white mb-2">Wi-Fi Multiplayer</h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Race two devices simultaneously over the same Wi-Fi LAN or join with a 4-digit
                  Room Code. Live car physics, custom abilities, and reduced opponent opacity.
                </p>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-white/10">
                <span className="text-xs font-bold text-slate-400">
                  {nativeLan ? 'LAN Direct + Room Code ready' : 'Room Code ready'}
                </span>
                <span className="px-4 py-2 rounded-xl bg-sky-500 text-slate-950 font-black text-xs whitespace-nowrap group-hover:bg-sky-400">
                  Open Wi-Fi Lobby
                </span>
              </div>
            </button>

            {/* Bluetooth Multiplayer Card */}
            <button
              type="button"
              onClick={handleChooseBluetooth}
              className="group text-left bg-slate-900/90 hover:bg-slate-800/95 border border-indigo-400/35 hover:border-indigo-400 rounded-2xl p-6 flex flex-col justify-between gap-5 transition-all active:scale-[0.99] shadow-xl"
            >
              <div>
                <div className="w-12 h-12 rounded-xl bg-indigo-500/15 border border-indigo-400/40 flex items-center justify-center mb-4">
                  <Bluetooth className="w-6 h-6 text-indigo-400" />
                </div>
                <div className="text-[11px] font-black uppercase tracking-wider text-indigo-400 mb-1">
                  OFFLINE PEER-TO-PEER
                </div>
                <h3 className="text-xl font-black text-white mb-2">Bluetooth Multiplayer</h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Scan nearby Android phones, pair cleanly, host or join directly over Classic
                  Bluetooth without needing any router, Wi-Fi, or internet connection.
                </p>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-white/10">
                <span className="text-xs font-bold text-slate-400">
                  {nativeBt ? 'Bluetooth Adapter Ready' : 'Requires Android APK'}
                </span>
                <span className="px-4 py-2 rounded-xl bg-indigo-400 text-slate-950 font-black text-xs whitespace-nowrap group-hover:bg-indigo-300">
                  Open Bluetooth Lobby
                </span>
              </div>
            </button>
          </div>
        </div>
      ) : isInLobby ? (
        /* Lobby View (Hosting / Connected / Waiting) */
        <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-4 pt-3 min-h-0 overflow-y-auto">
          {/* Left: Connection Info & Track Selector */}
          <div className="md:col-span-5 bg-slate-900/90 border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div>
              <div
                className={`text-xs font-bold mb-1 ${
                  isBt ? 'text-indigo-400' : 'text-sky-400'
                }`}
              >
                {isBt
                  ? mp.role === 'host'
                    ? 'HOSTING OVER BLUETOOTH'
                    : 'CONNECTED VIA BLUETOOTH'
                  : mp.role === 'host'
                    ? 'HOSTING OVER WI-FI'
                    : 'CONNECTED TO HOST'}
              </div>

              {isBt ? (
                <div className="bg-slate-950/80 border border-white/10 rounded-xl p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-400">
                      BLUETOOTH DEVICE
                    </div>
                    <div className="text-base sm:text-lg font-black text-white truncate">
                      {mp.btDeviceName || 'Android Phone'}
                    </div>
                  </div>
                  {mp.role === 'host' && mp.phase === 'WAITING_FOR_PEER' && (
                    <button
                      type="button"
                      onClick={onRequestBtDiscoverable}
                      className="px-3 py-2 rounded-lg bg-indigo-500/20 border border-indigo-400/40 text-xs font-bold text-indigo-200 hover:bg-indigo-500/30 whitespace-nowrap shrink-0"
                    >
                      Make Discoverable
                    </button>
                  )}
                </div>
              ) : mp.mode === 'lan' ? (
                <div className="bg-slate-950/80 border border-white/10 rounded-xl p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-400">HOST WI-FI IP</div>
                    <div className="text-lg sm:text-xl font-black text-white tabular-nums truncate">
                      {mp.localIp || 'Detecting Wi-Fi IP...'}
                    </div>
                  </div>
                  {mp.localIp && (
                    <button
                      type="button"
                      onClick={() => handleCopyShareValue(mp.localIp)}
                      className="px-3 py-2 rounded-lg bg-slate-800 border border-white/15 text-xs font-bold text-slate-200 hover:bg-slate-700 inline-flex items-center gap-1.5 shrink-0"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  )}
                </div>
              ) : (
                <div className="bg-slate-950/80 border border-white/10 rounded-xl p-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-400">ROOM CODE</div>
                    <div className="text-2xl font-black tracking-widest text-amber-300 tabular-nums">
                      {mp.roomCode || '....'}
                    </div>
                  </div>
                  {mp.roomCode && (
                    <button
                      type="button"
                      onClick={() => handleCopyShareValue(mp.roomCode)}
                      className="px-3 py-2 rounded-lg bg-slate-800 border border-white/15 text-xs font-bold text-slate-200 hover:bg-slate-700 inline-flex items-center gap-1.5 shrink-0"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  )}
                </div>
              )}

              {/* Track Selection (Host chooses, Guest sees live sync) */}
              <div className="mt-3">
                <div className="text-[11px] font-bold text-slate-400 mb-1.5">
                  {mp.role === 'host' ? 'SELECT TRACK' : 'SELECTED TRACK'}
                </div>
                {mp.role === 'host' ? (
                  <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                    {TRACK_ORDER.map((tid) => {
                      const t = TRACKS[tid];
                      const selected = mp.trackId === tid;
                      return (
                        <button
                          key={tid}
                          type="button"
                          onClick={() => onChangeHostTrack(tid)}
                          className={`px-2.5 py-2 rounded-lg border text-left text-xs font-bold transition-colors ${
                            selected
                              ? 'bg-amber-400 border-amber-200 text-slate-950'
                              : 'bg-slate-950/70 border-white/10 text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          <div className="truncate">{t.name}</div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="bg-slate-950/70 border border-white/10 rounded-lg px-3 py-2.5">
                    <div className="text-sm font-black text-white">{activeTrack.name}</div>
                    <div className="text-xs text-slate-400">{activeTrack.subtitle}</div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-300 pt-2 border-t border-white/10">
              <span>
                {mp.pingMs !== null ? (
                  <span className="font-bold text-emerald-300 tabular-nums">
                    Ping {mp.pingMs} ms
                  </span>
                ) : (
                  <span className="text-slate-400">Syncing connection...</span>
                )}
              </span>
              <button
                type="button"
                onClick={onDisconnect}
                className="px-3 py-1.5 rounded-lg bg-slate-800 border border-white/15 text-slate-200 font-bold hover:bg-slate-700"
              >
                Leave Lobby
              </button>
            </div>
          </div>

          {/* Right: Player 1 & Player 2 Lineup */}
          <div className="md:col-span-7 bg-slate-900/90 border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Local Player Card */}
              <div className="bg-slate-950/80 border border-emerald-400/40 rounded-xl p-3.5 flex items-center gap-3">
                <div
                  className="w-14 h-16 overflow-hidden bg-slate-900 shrink-0"
                  style={{borderRadius: '9999px'}}
                >
                  <img
                    src={customDriverPhoto ?? './assets/driver_front.jpg'}
                    alt="You"
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-cover ${
                      customDriverPhoto ? 'object-center' : 'object-center scale-[1.85]'
                    }`}
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-black text-emerald-400">
                    YOU ({mp.role === 'host' ? 'HOST' : 'PLAYER 2'})
                  </div>
                  <div className="text-base font-black text-white truncate">
                    {save.playerName || 'Racer'}
                  </div>
                  <div className="text-xs font-semibold text-slate-300 truncate">
                    {localVehicle.name}
                  </div>
                  <div className="text-[11px] text-slate-400">Full opacity on your screen</div>
                </div>
              </div>

              {/* Remote Player Card */}
              {mp.peerProfile && peerVehicle ? (
                <div className="bg-slate-950/80 border border-sky-400/40 rounded-xl p-3.5 flex items-center gap-3">
                  <div
                    className="w-14 h-16 overflow-hidden bg-slate-900 shrink-0 opacity-75"
                    style={{borderRadius: '9999px'}}
                  >
                    <img
                      src={mp.peerProfile.driverPhoto ?? './assets/driver_front.jpg'}
                      alt={mp.peerProfile.name}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-cover ${
                        mp.peerProfile.driverPhoto ? 'object-center' : 'object-center scale-[1.85]'
                      }`}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-black text-sky-400 inline-flex items-center gap-1">
                      <UserCheck className="w-3.5 h-3.5" />
                      OPPONENT ({mp.role === 'host' ? 'PLAYER 2' : 'HOST'})
                    </div>
                    <div className="text-base font-black text-white truncate">
                      {mp.peerProfile.name}
                    </div>
                    <div className="text-xs font-semibold text-slate-300 truncate">
                      {peerVehicle.name}
                    </div>
                    <div className="text-[11px] text-slate-400">Ghost-tinted on your track</div>
                  </div>
                </div>
              ) : (
                <div className="bg-slate-950/55 border border-dashed border-white/15 rounded-xl p-3.5 flex items-center justify-center gap-2.5 text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin text-sky-400 shrink-0" />
                  <div className="text-xs font-semibold">
                    {mp.phase === 'CONNECTING'
                      ? isBt
                        ? 'Connecting via Bluetooth...'
                        : 'Connecting over Wi-Fi...'
                      : 'Waiting for Player 2 to join...'}
                  </div>
                </div>
              )}
            </div>

            <div className="bg-slate-950/60 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-slate-300">
              Both cars drive simultaneously on the same hills. Your car renders at full opacity while
              your opponent’s car renders slightly transparent so you never lose track of your ride.
            </div>

            {mp.role === 'host' ? (
              <button
                type="button"
                disabled={mp.phase !== 'LOBBY_READY'}
                onClick={onStartMatch}
                className={`w-full py-3.5 rounded-xl font-black text-base flex items-center justify-center gap-2 transition-all ${
                  mp.phase === 'LOBBY_READY'
                    ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400 active:scale-[0.99]'
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                <Play className="w-5 h-5 fill-current" />
                {mp.phase === 'LOBBY_READY'
                  ? 'Start 2-Player Race'
                  : 'Waiting for Opponent to Join...'}
              </button>
            ) : (
              <div className="w-full py-3.5 rounded-xl bg-slate-800/80 border border-white/10 text-center text-sm font-bold text-sky-300">
                {mp.phase === 'LOBBY_READY'
                  ? 'Connected! Waiting for Host to start the race...'
                  : 'Joining match...'}
              </div>
            )}
          </div>
        </div>
      ) : isBt ? (
        /* Bluetooth Setup View */
        !nativeBt ? (
          <div className="flex-1 flex items-center justify-center p-4">
            <div className="max-w-lg w-full bg-slate-900/95 border border-indigo-400/30 rounded-2xl p-6 text-center shadow-2xl">
              <div className="w-12 h-12 rounded-2xl bg-indigo-500/20 border border-indigo-400/35 flex items-center justify-center mx-auto mb-3">
                <Smartphone className="w-6 h-6 text-indigo-300" />
              </div>
              <h3 className="text-lg font-black text-white mb-1.5">
                Bluetooth Multiplayer Runs Inside Android APK
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed mb-4">
                Web browsers do not allow hosting Classic Bluetooth RFCOMM sockets or scanning/pairing
                nearby phones directly. Install the Android APK on both phones to discover, pair,
                host, and race over Bluetooth—or choose Wi-Fi Multiplayer right here.
              </p>
              <button
                type="button"
                onClick={handleChooseWifi}
                className="px-5 py-3 rounded-xl bg-sky-500 text-slate-950 font-black text-sm hover:bg-sky-400 inline-flex items-center gap-2"
              >
                <Wifi className="w-4 h-4" />
                Use Wi-Fi Multiplayer
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col pt-3 min-h-0 overflow-hidden gap-3">
            {/* Permission / Adapter Status Strip */}
            {(!mp.btHasPermissions || !mp.btEnabled) && (
              <div className="px-4 py-3 rounded-xl bg-indigo-950/75 border border-indigo-400/40 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 text-xs text-indigo-100 font-semibold">
                  <ShieldCheck className="w-4 h-4 text-indigo-300 shrink-0" />
                  <span>
                    {!mp.btHasPermissions
                      ? 'Allow Nearby Devices / Bluetooth permission to scan, pair, host, or join.'
                      : 'Bluetooth is currently turned off on this phone.'}
                  </span>
                </div>
                {!mp.btHasPermissions ? (
                  <button
                    type="button"
                    onClick={onRequestBtPermissions}
                    className="px-3.5 py-2 rounded-lg bg-indigo-400 text-slate-950 font-black text-xs hover:bg-indigo-300 whitespace-nowrap"
                  >
                    Allow Bluetooth
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onEnableBluetooth}
                    className="px-3.5 py-2 rounded-lg bg-indigo-400 text-slate-950 font-black text-xs hover:bg-indigo-300 whitespace-nowrap"
                  >
                    Turn On Bluetooth
                  </button>
                )}
              </div>
            )}

            <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-4 min-h-0 overflow-y-auto">
              {/* Host via Bluetooth Column */}
              <div className="md:col-span-5 bg-slate-900/90 border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <Radio className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-base font-black text-white">Host Bluetooth Game</h3>
                  </div>
                  <p className="text-xs text-slate-400 mb-3">
                    Phone name: <span className="text-slate-200 font-bold">{mp.btDeviceName || 'Android Phone'}</span>.
                    Make discoverable if Phone 2 isn’t paired yet.
                  </p>

                  <div className="text-[11px] font-bold text-slate-400 mb-1.5">TRACK</div>
                  <div className="grid grid-cols-2 gap-1.5 mb-3 max-h-48 overflow-y-auto pr-1">
                    {TRACK_ORDER.map((tid) => {
                      const t = TRACKS[tid];
                      const selected = hostTrack === tid;
                      return (
                        <button
                          key={tid}
                          type="button"
                          onClick={() => setHostTrack(tid)}
                          className={`p-2.5 rounded-xl border text-left transition-colors ${
                            selected
                              ? 'bg-slate-800 border-amber-400 text-white'
                              : 'bg-slate-950/70 border-white/10 text-slate-300 hover:bg-slate-800/60'
                          }`}
                        >
                          <div className="text-xs font-extrabold truncate">{t.name}</div>
                          <div className="text-[10px] text-slate-400">
                            Grip {Math.round(t.surfaceGrip * 100)}%
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="bg-slate-950/70 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-300">
                    Your Car: <span className="font-bold text-white">{localVehicle.name}</span>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={onRequestBtDiscoverable}
                    className="w-full py-2.5 rounded-xl bg-slate-800 border border-white/15 text-indigo-200 font-bold text-xs hover:bg-slate-700 flex items-center justify-center gap-2"
                  >
                    <Bluetooth className="w-3.5 h-3.5" />
                    Make Phone Discoverable (5 min)
                  </button>
                  <button
                    type="button"
                    onClick={() => onHostGame(hostTrack)}
                    className="w-full py-3 rounded-xl bg-emerald-500 text-slate-950 font-black text-sm hover:bg-emerald-400 flex items-center justify-center gap-2"
                  >
                    <Bluetooth className="w-4 h-4" />
                    Host Over Bluetooth
                  </button>
                </div>
              </div>

              {/* Join via Bluetooth Column */}
              <div className="md:col-span-7 bg-slate-900/90 border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3">
                <div className="flex flex-col min-h-0 flex-1">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-indigo-400" />
                      <h3 className="text-base font-black text-white">Join Bluetooth Game</h3>
                    </div>
                    <button
                      type="button"
                      onClick={onStartDiscovery}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 border border-white/10 text-xs font-bold text-slate-200 hover:bg-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${mp.btDiscovering ? 'animate-spin text-indigo-300' : ''}`}
                      />
                      {mp.btDiscovering ? 'Scanning...' : 'Scan Devices'}
                    </button>
                  </div>
                  <p className="text-xs text-slate-400 mb-3">
                    Tap <span className="text-white font-bold">Pair</span> if needed, then tap{' '}
                    <span className="text-white font-bold">Join Race</span> on Phone 1’s device after it
                    starts hosting.
                  </p>

                  <div className="text-[11px] font-bold text-slate-400 mb-1.5">
                    PAIRED & NEARBY BLUETOOTH DEVICES ({mp.btDevices.length})
                  </div>
                  <div className="flex-1 min-h-[140px] overflow-y-auto space-y-2 pr-1">
                    {mp.btDevices.length === 0 ? (
                      <div className="h-full min-h-[130px] rounded-xl bg-slate-950/60 border border-white/10 flex items-center justify-center px-4 text-center text-xs text-slate-400">
                        {mp.btDiscovering
                          ? 'Scanning for nearby Bluetooth phones...'
                          : 'No paired or nearby Bluetooth phones found yet. Tap Scan Devices or Make Phone Discoverable on Phone 1.'}
                      </div>
                    ) : (
                      mp.btDevices.map((dev) => {
                        const isPairing = mp.btPairingAddress === dev.address;
                        return (
                          <div
                            key={dev.address}
                            className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-950/80 border border-white/15"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-black text-white truncate">
                                {dev.name}
                              </div>
                              <div className="text-xs text-slate-400 truncate tabular-nums">
                                {dev.bonded ? 'Paired' : 'Nearby'} · {dev.address}
                                {typeof dev.rssi === 'number' ? ` · ${dev.rssi} dBm` : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {!dev.bonded && (
                                <button
                                  type="button"
                                  disabled={isPairing}
                                  onClick={() => onPairBtDevice(dev.address)}
                                  className="px-3 py-2 rounded-lg bg-slate-800 border border-white/15 text-slate-200 font-bold text-xs hover:bg-slate-700 inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Link2 className="w-3.5 h-3.5" />
                                  {isPairing ? 'Pairing...' : 'Pair'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onJoinGame({address: dev.address})}
                                className="px-3.5 py-2 rounded-lg bg-emerald-500 text-slate-950 font-black text-xs hover:bg-emerald-400 whitespace-nowrap"
                              >
                                Join Race
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )
      ) : (
        /* Wi-Fi Setup View: Host Game vs Join Game */
        <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-4 pt-3 min-h-0 overflow-y-auto">
          {/* Host Column */}
          <div className="md:col-span-5 bg-slate-900/90 border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Radio className="w-4 h-4 text-emerald-400" />
                <h3 className="text-base font-black text-white">Host Wi-Fi Game</h3>
              </div>
              <p className="text-xs text-slate-400 mb-3">
                Pick a track and open a 2-player session for another phone on the same Wi-Fi.
              </p>

              <div className="text-[11px] font-bold text-slate-400 mb-1.5">TRACK</div>
              <div className="grid grid-cols-2 gap-1.5 mb-3 max-h-48 overflow-y-auto pr-1">
                {TRACK_ORDER.map((tid) => {
                  const t = TRACKS[tid];
                  const selected = hostTrack === tid;
                  return (
                    <button
                      key={tid}
                      type="button"
                      onClick={() => setHostTrack(tid)}
                      className={`p-2.5 rounded-xl border text-left transition-colors ${
                        selected
                          ? 'bg-slate-800 border-amber-400 text-white'
                          : 'bg-slate-950/70 border-white/10 text-slate-300 hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="text-xs font-extrabold truncate">{t.name}</div>
                      <div className="text-[10px] text-slate-400">
                        Grip {Math.round(t.surfaceGrip * 100)}%
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="bg-slate-950/70 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-300">
                Your Car: <span className="font-bold text-white">{localVehicle.name}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onHostGame(hostTrack)}
              className="w-full py-3 rounded-xl bg-emerald-500 text-slate-950 font-black text-sm hover:bg-emerald-400 flex items-center justify-center gap-2"
            >
              <Wifi className="w-4 h-4" />
              Host Game Over Wi-Fi
            </button>
          </div>

          {/* Join Column */}
          <div className="md:col-span-7 bg-slate-900/90 border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="flex flex-col min-h-0 flex-1">
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-sky-400" />
                  <h3 className="text-base font-black text-white">Join Wi-Fi Game</h3>
                </div>
                <button
                  type="button"
                  onClick={onStartDiscovery}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-white/10 text-xs font-bold text-slate-200 hover:bg-slate-700 inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Scan
                </button>
              </div>
              <p className="text-xs text-slate-400 mb-3">
                {mp.mode === 'lan'
                  ? 'Tap a nearby host on your Wi-Fi or enter their IP address.'
                  : 'Tap an open Wi-Fi room below or enter the 4-digit Room Code.'}
              </p>

              {/* Manual Code / IP Entry */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (mp.mode === 'lan') {
                    onJoinGame({ip: joinInput, port: 19842});
                  } else {
                    onJoinGame({code: joinInput});
                  }
                }}
                className="flex items-center gap-2 mb-3"
              >
                <input
                  type="text"
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value)}
                  placeholder={mp.mode === 'lan' ? 'Host IP (e.g. 192.168.1.42)' : '4-digit Room Code'}
                  className="flex-1 h-11 px-3.5 rounded-xl bg-slate-950 border border-white/15 text-sm font-bold text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400 tabular-nums"
                />
                <button
                  type="submit"
                  className="h-11 px-5 rounded-xl bg-sky-500 text-slate-950 font-black text-sm hover:bg-sky-400 whitespace-nowrap"
                >
                  Join
                </button>
              </form>

              {/* Discovered Nearby Games List */}
              <div className="text-[11px] font-bold text-slate-400 mb-1.5">
                NEARBY WI-FI GAMES ({mp.discoveredHosts.length})
              </div>
              <div className="flex-1 min-h-[110px] overflow-y-auto space-y-2 pr-1">
                {mp.discoveredHosts.length === 0 ? (
                  <div className="h-full min-h-[100px] rounded-xl bg-slate-950/60 border border-white/10 flex items-center justify-center px-4 text-center text-xs text-slate-400">
                    Scanning Wi-Fi for active hosts... Start a game on Phone 1 to appear here.
                  </div>
                ) : (
                  mp.discoveredHosts.map((host) => {
                    const track = TRACKS[host.trackId] || TRACKS.countryside;
                    const veh = VEHICLES[host.vehicleId] || VEHICLES[DEFAULT_VEHICLE_ID];
                    return (
                      <div
                        key={host.id}
                        className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-950/80 border border-white/15"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-black text-white truncate">
                            {host.hostName}
                          </div>
                          <div className="text-xs text-slate-400 truncate">
                            {track.name} · {veh.name} ·{' '}
                            <span className="text-sky-300 font-bold tabular-nums">
                              {host.mode === 'lan' ? host.ip : `Code ${host.code}`}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onJoinGame({
                              code: host.code,
                              ip: host.ip,
                              port: host.port,
                            })
                          }
                          className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 font-black text-xs hover:bg-emerald-400 whitespace-nowrap shrink-0"
                        >
                          Join Race
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
