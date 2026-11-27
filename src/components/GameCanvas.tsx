import React, {useEffect, useRef} from 'react';
import {gameAudio} from '../game/audio';
import {ExpertBotController} from '../game/bot';
import {DEFAULT_VEHICLE_ID, TRACKS, VEHICLES} from '../game/data';
import {RemoteCarTracker} from '../game/multiplayer';
import {GameSimulation} from '../game/physics';
import {GameRenderer} from '../game/renderer';
import {
  GameOverSummary,
  GameScreen,
  HudSnapshot,
  InputState,
  MultiplayerStatePacket,
  TrackId,
  UpgradeLevels,
  VehicleId,
} from '../game/types';

export interface GameActionCallbacks {
  triggerNitro: () => void;
  triggerAbility: () => void;
}

interface GameCanvasProps {
  screen: GameScreen;
  runKey: number;
  vehicleId: VehicleId;
  trackId: TrackId;
  upgrades: UpgradeLevels;
  bestDistance: number;
  totalCoins: number;
  customDriverPhoto: string | null;
  botMode: boolean;
  inputRef: React.MutableRefObject<InputState>;
  botInputRef?: React.MutableRefObject<InputState>;
  actionRef?: React.MutableRefObject<GameActionCallbacks>;
  // Multiplayer props
  isMultiplayer?: boolean;
  countdownActive?: boolean;
  remoteTrackerRef?: React.MutableRefObject<RemoteCarTracker>;
  remoteDriverPhoto?: string | null;
  followRemote?: boolean;
  onEmitMultiplayerState?: (pkt: Omit<MultiplayerStatePacket, 'type' | 'seq' | 't'>) => void;
  onSpendBankCoins?: (amount: number) => void;
  onHudUpdate: (hud: HudSnapshot) => void;
  onGameOver: (summary: GameOverSummary) => void;
}

export const GameCanvas: React.FC<GameCanvasProps> = ({
  screen,
  runKey,
  vehicleId,
  trackId,
  upgrades,
  bestDistance,
  totalCoins,
  customDriverPhoto,
  botMode,
  inputRef,
  botInputRef,
  actionRef,
  isMultiplayer = false,
  countdownActive = false,
  remoteTrackerRef,
  remoteDriverPhoto = null,
  followRemote = false,
  onEmitMultiplayerState,
  onSpendBankCoins,
  onHudUpdate,
  onGameOver,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<GameSimulation | null>(null);
  const rendererRef = useRef<GameRenderer | null>(null);
  const botRef = useRef<ExpertBotController>(new ExpertBotController());
  const screenRef = useRef<GameScreen>(screen);
  const totalCoinsRef = useRef<number>(totalCoins);
  const botModeRef = useRef<boolean>(botMode);
  const botInputOutRef = useRef<React.MutableRefObject<InputState> | undefined>(botInputRef);
  const gameOverFiredRef = useRef<boolean>(false);

  const isMultiplayerRef = useRef<boolean>(isMultiplayer);
  const countdownActiveRef = useRef<boolean>(countdownActive);
  const followRemoteRef = useRef<boolean>(followRemote);
  const emitMpRef = useRef(onEmitMultiplayerState);
  const spendBankCoinsRef = useRef(onSpendBankCoins);
  const hudUpdateRef = useRef(onHudUpdate);

  screenRef.current = screen;
  totalCoinsRef.current = totalCoins;
  botModeRef.current = botMode;
  botInputOutRef.current = botInputRef;
  isMultiplayerRef.current = isMultiplayer;
  countdownActiveRef.current = countdownActive;
  followRemoteRef.current = followRemote;
  emitMpRef.current = onEmitMultiplayerState;
  spendBankCoinsRef.current = onSpendBankCoins;
  hudUpdateRef.current = onHudUpdate;

  // Bind instantaneous Nitro Boost and Special Ability triggers without React re-render lag
  useEffect(() => {
    if (!actionRef) return;
    actionRef.current = {
      triggerNitro: () => {
        const sim = simRef.current;
        if (!sim || countdownActiveRef.current || screenRef.current !== 'PLAYING') return;
        const res = sim.triggerNitro(totalCoinsRef.current);
        if (res.activated) {
          if (res.bankDeducted > 0) {
            spendBankCoinsRef.current?.(res.bankDeducted);
          }
          const remainingBank = Math.max(0, totalCoinsRef.current - res.bankDeducted);
          hudUpdateRef.current(sim.getHudSnapshot(remainingBank + sim.runCoins));
        }
      },
      triggerAbility: () => {
        const sim = simRef.current;
        if (!sim || countdownActiveRef.current || screenRef.current !== 'PLAYING') return;
        if (sim.triggerAbility()) {
          hudUpdateRef.current(sim.getHudSnapshot(totalCoinsRef.current + sim.runCoins));
        }
      },
    };
  }, [actionRef]);

  // Initialize / reset simulation whenever runKey, vehicleId, trackId, or upgrades change
  useEffect(() => {
    const vehicleCfg = VEHICLES[vehicleId] ?? VEHICLES[DEFAULT_VEHICLE_ID];
    const trackCfg = TRACKS[trackId] ?? TRACKS.countryside;
    const sim = new GameSimulation(vehicleCfg, trackCfg, upgrades, bestDistance);
    simRef.current = sim;
    gameOverFiredRef.current = false;
    botRef.current.reset();

    if (!rendererRef.current) {
      rendererRef.current = new GameRenderer();
    }
    rendererRef.current.setCustomDriverImage(customDriverPhoto);
    rendererRef.current.setRemoteDriverImage(remoteDriverPhoto);
    rendererRef.current.resetCamera(sim);
    onHudUpdate(sim.getHudSnapshot(totalCoinsRef.current));
  }, [runKey, vehicleId, trackId, upgrades, bestDistance, customDriverPhoto, remoteDriverPhoto, onHudUpdate]);

  // Immediate smooth mode switch without restarting or pausing active run
  useEffect(() => {
    botRef.current.reset();
    inputRef.current = {gas: false, brake: false};
    if (botInputOutRef.current) {
      botInputOutRef.current.current = {gas: false, brake: false};
    }
  }, [botMode, inputRef]);

  // Sync custom & remote driver photos immediately without resetting active simulation
  useEffect(() => {
    if (rendererRef.current) {
      rendererRef.current.setCustomDriverImage(customDriverPhoto);
    }
  }, [customDriverPhoto]);

  useEffect(() => {
    if (rendererRef.current) {
      rendererRef.current.setRemoteDriverImage(remoteDriverPhoto);
    }
  }, [remoteDriverPhoto]);

  // Main isolated 60fps loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d', {alpha: false});
    if (!ctx) return;

    let width = 1;
    let height = 1;
    let dpr = 1;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let hudTimer = 0;
    let netTimer = 0;
    let lastSentGas = false;
    let lastSentBrake = false;
    let lastSentNitro = false;
    let lastSentAbility = false;
    let totalTime = 0;
    const fixedDt = 1 / 60;

    const emitSnapshotNow = (sim: GameSimulation, gas: boolean, brake: boolean) => {
      const emitFn = emitMpRef.current;
      if (!emitFn) return;
      emitFn({
        x: Number(sim.v.x.toFixed(3)),
        y: Number(sim.v.y.toFixed(3)),
        vx: Number(sim.v.vx.toFixed(3)),
        vy: Number(sim.v.vy.toFixed(3)),
        theta: Number(sim.v.theta.toFixed(4)),
        omega: Number(sim.v.omega.toFixed(3)),
        rearComp: Number(sim.v.rearComp.toFixed(3)),
        frontComp: Number(sim.v.frontComp.toFixed(3)),
        wheelAngle: Number(sim.v.wheelAngle.toFixed(3)),
        wheelOmega: Number(sim.v.wheelOmega.toFixed(2)),
        fuel: Math.round(sim.v.fuel),
        rpmRatio: Number(sim.v.rpmRatio.toFixed(2)),
        gas,
        brake,
        dist: sim.maxDistance,
        crashed: sim.isGameOver,
        reason: sim.gameOverSummary?.reason,
        nitroActive: sim.isNitroActive,
        abilityActive: sim.isAbilityActive,
      });
    };

    const loop = (now: number) => {
      rafId = window.requestAnimationFrame(loop);
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);
      totalTime += dt;

      const sim = simRef.current;
      const renderer = rendererRef.current;
      if (!sim || !renderer) return;

      const curScreen = screenRef.current;
      const mpActive = isMultiplayerRef.current;

      // In multiplayer, keep simulation & remote sync running even while local match menu ('PAUSED') is open
      const shouldStepSim =
        curScreen === 'PLAYING' || (mpActive && (curScreen === 'PAUSED' || curScreen === 'GAME_OVER'));

      if (shouldStepSim) {
        if (!countdownActiveRef.current) {
          accumulator += dt;
          let substeps = 0;
          let stepInput: InputState = {gas: false, brake: false};
          while (accumulator >= fixedDt && substeps < 4) {
            stepInput =
              botModeRef.current && !mpActive
                ? botRef.current.computeInput(sim, fixedDt)
                : inputRef.current;
            if (botInputOutRef.current) {
              botInputOutRef.current.current = stepInput;
            }
            sim.step(fixedDt, stepInput);
            accumulator -= fixedDt;
            substeps++;
          }

          if (sim.isGameOver && !gameOverFiredRef.current && sim.gameOverSummary) {
            gameOverFiredRef.current = true;
            if (mpActive) {
              emitSnapshotNow(sim, false, false);
            }
            onGameOver(sim.gameOverSummary);
          }

          if (mpActive && !sim.isGameOver) {
            netTimer += dt;
            const curGas = inputRef.current.gas;
            const curBrake = inputRef.current.brake;
            const curNitro = sim.isNitroActive;
            const curAbility = sim.isAbilityActive;
            const inputChanged =
              curGas !== lastSentGas ||
              curBrake !== lastSentBrake ||
              curNitro !== lastSentNitro ||
              curAbility !== lastSentAbility;
            if (inputChanged || netTimer >= 0.033) {
              netTimer = 0;
              lastSentGas = curGas;
              lastSentBrake = curBrake;
              lastSentNitro = curNitro;
              lastSentAbility = curAbility;
              emitSnapshotNow(sim, curGas, curBrake);
            }
          }
        } else {
          // Idling on start line during 3-2-1 countdown
          gameAudio.updateEngine(0.22, false);
        }

        hudTimer += dt;
        if (hudTimer >= 0.066) {
          hudTimer = 0;
          onHudUpdate(sim.getHudSnapshot(totalCoinsRef.current + sim.runCoins));
        }
      } else if (curScreen !== 'PAUSED' && curScreen !== 'GAME_OVER') {
        gameAudio.stopEngine();
      }

      let remoteRenderState = null;
      if (mpActive && remoteTrackerRef?.current) {
        remoteRenderState = remoteTrackerRef.current.update(dt);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      renderer.render(
        ctx,
        width,
        height,
        sim,
        totalTime,
        dt,
        remoteRenderState,
        mpActive && followRemoteRef.current
      );
      ctx.restore();
    };

    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [inputRef, onGameOver, onHudUpdate, remoteTrackerRef]);

  return (
    <div ref={containerRef} className="absolute inset-0 w-full h-full overflow-hidden">
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
};
