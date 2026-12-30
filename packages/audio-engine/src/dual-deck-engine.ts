import {
  DomainError,
  USER_EQ_FREQUENCIES_HZ,
  clampEqGainDb,
  type AudioAnalyserData,
  type AudioEngineState,
  type DeckId,
  type DeckTransitionPlan,
  type DjModeConfig,
  type DjTransitionType,
  type IAudioEngine,
  type SafeCrossfadeConfig,
  type Track,
  type Unsubscribe,
  type UserEqConfig,
} from '@pmusic/core';

export const DEFAULT_LOAD_TIMEOUT_MS = 5000;

export interface DualDeckAudioEngineOptions {
  resolveStreamUrl?: (track: Track) => Promise<string>;
  resolveFallbackStreamUrl?: (
    track: Track,
    failedSrc: string,
    attempt?: number
  ) => Promise<string | null>;
  onStreamTelemetry?: (durationMs: number, failed: boolean) => void;
  getNetworkSpeedTier?: () => 'fast' | 'moderate' | 'slow' | 'offline';
  loadTimeoutMs?: number;
}

interface DeckChannelNodes {
  readonly id: DeckId;
  readonly audio: HTMLAudioElement;
  track: Track | null;
  sourceNode?: MediaElementAudioSourceNode;
  lowEqNode?: BiquadFilterNode;
  midEqNode?: BiquadFilterNode;
  highEqNode?: BiquadFilterNode;
  sweepFilterNode?: BiquadFilterNode;
  trimGainNode?: GainNode;
  gainNode?: GainNode;
  delaySendNode?: GainNode;
  delayBandpassNode?: BiquadFilterNode;
  delayNode?: DelayNode;
  delayFeedbackNode?: GainNode;
}

function resetAudioParam(
  param: AudioParam | undefined,
  ctx: AudioContext | null,
  value: number
): void {
  if (!param) return;
  try {
    if (ctx && typeof param.cancelScheduledValues === 'function') {
      param.cancelScheduledValues(0);
    }
    if (ctx && typeof param.setValueAtTime === 'function') {
      param.setValueAtTime(value, ctx.currentTime);
    }
  } catch {
    // ignore in synthetic audio contexts
  }
  param.value = value;
}

function setAudioParamSmooth(
  param: AudioParam | undefined,
  ctx: AudioContext | null,
  value: number,
  timeConstantSec = 0.03
): void {
  if (!param) return;
  if (ctx && typeof param.setTargetAtTime === 'function') {
    const now = ctx.currentTime;
    const tc = Math.max(0.008, timeConstantSec);
    try {
      const holdFn = (param as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam })
        .cancelAndHoldAtTime;
      if (typeof holdFn === 'function') {
        holdFn.call(param, now);
      } else {
        const cur = Number.isFinite(param.value) ? param.value : value;
        param.cancelScheduledValues?.(now);
        param.setValueAtTime?.(cur, now);
      }
      param.setTargetAtTime(value, now, tc);
      return;
    } catch {
      // fall through
    }
  }
  param.value = value;
}

function setPlaybackRateIfChanged(audio: HTMLAudioElement, rate: number): void {
  const safeRate = Math.max(0.5, Math.min(2.0, Number.isFinite(rate) ? rate : 1.0));
  if (Math.abs((audio.playbackRate || 1) - safeRate) > 0.001) {
    audio.playbackRate = safeRate;
  }
}

function setPreservesPitchIfChanged(audio: HTMLAudioElement, preserves: boolean): void {
  try {
    const pitchAudio = audio as HTMLAudioElement & {
      preservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    if (typeof pitchAudio.preservesPitch === 'boolean') {
      if (pitchAudio.preservesPitch !== preserves) {
        pitchAudio.preservesPitch = preserves;
      }
    } else {
      pitchAudio.preservesPitch = preserves;
    }
    if (typeof pitchAudio.webkitPreservesPitch === 'boolean') {
      if (pitchAudio.webkitPreservesPitch !== preserves) {
        pitchAudio.webkitPreservesPitch = preserves;
      }
    } else {
      pitchAudio.webkitPreservesPitch = preserves;
    }
  } catch {
    // ignore on unsupported/mock engines
  }
}

function setLoopIfChanged(audio: HTMLAudioElement, loop: boolean): void {
  if (Boolean(audio.loop) !== loop) {
    audio.loop = loop;
  }
}

function setFilterTypeSafe(
  node: BiquadFilterNode | undefined,
  ctx: AudioContext | null,
  nextType: BiquadFilterType,
  snapFreqHz: number,
  q = 0.707
): void {
  if (!node) return;
  if (node.type !== nextType) {
    resetAudioParam(node.frequency, ctx, snapFreqHz);
    resetAudioParam(node.Q, ctx, q);
    if (nextType === 'lowpass' || nextType === 'highpass') {
      resetAudioParam(node.gain, ctx, 0);
    }
    node.type = nextType;
  }
}

export type VolumeNormalizationMode = 'quiet' | 'normal' | 'loud';

export function targetDbToNormalizationMode(targetDb: number): VolumeNormalizationMode {
  if (targetDb <= -16.5) return 'quiet';
  if (targetDb >= -12.0) return 'loud';
  return 'normal';
}

/**
 * Converts a linear [0..1] UI volume slider value to a perceptual gain multiplier.
 * Strictly capped at <= 1.0 (0 dBFS) across all modes so Loud never clips or saturates after the limiter.
 */
export function volumeToPerceptualGain(
  volume01: number,
  mode: VolumeNormalizationMode | 'off' = 'normal'
): number {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(volume01) ? volume01 : 0.85));
  if (clamped <= 0) return 0;
  if (mode === 'quiet') {
    return Math.pow(clamped, 3.2) * 0.45;
  }
  if (mode === 'loud') {
    return Math.pow(clamped, 1.65) * 1.0;
  }
  if (mode === 'off') {
    return Math.pow(clamped, 2.2) * 1.0;
  }
  return Math.pow(clamped, 2.2) * 0.78;
}

export async function waitForAudioReady(
  audio: HTMLAudioElement,
  targetSec: number,
  timeoutMs = 4200
): Promise<void> {
  const safeTarget = Math.max(0, targetSec);
  // Instant path for synthetic mock audio elements in Vitest
  if (typeof (audio as { readyState?: unknown }).readyState !== 'number') {
    try {
      audio.currentTime = safeTarget;
    } catch {
      // ignore
    }
    return;
  }

  const seekTarget = () => {
    try {
      const maxDur =
        Number.isFinite(audio.duration) && audio.duration > 1 ? audio.duration - 0.5 : safeTarget;
      const desired = Math.max(0, Math.min(maxDur, safeTarget));
      if (Math.abs((audio.currentTime || 0) - desired) > 0.35) {
        audio.currentTime = desired;
      }
    } catch {
      // ignore before metadata
    }
  };

  if (audio.readyState >= 2) {
    seekTarget();
    if (safeTarget <= 0.2 || audio.readyState >= 3) return;
  } else if (audio.readyState >= 1) {
    seekTarget();
  }

  await new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('loadeddata', done);
      audio.removeEventListener('canplay', done);
      audio.removeEventListener('canplaythrough', done);
      audio.removeEventListener('seeked', done);
      clearTimeout(timer);
      resolve();
    };
    const onMeta = () => {
      seekTarget();
      if (safeTarget <= 0.2 && audio.readyState >= 2) {
        done();
      }
    };
    const timer = setTimeout(() => {
      seekTarget();
      done();
    }, timeoutMs);

    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('loadeddata', done);
    audio.addEventListener('canplay', done);
    audio.addEventListener('canplaythrough', done);
    audio.addEventListener('seeked', done);
    if (audio.readyState >= 1) {
      seekTarget();
    }
  });
}

async function playAudioWithTimeout(audio: HTMLAudioElement, timeoutMs = 1500): Promise<void> {
  let p: unknown;
  try {
    p = audio.play();
  } catch {
    return;
  }
  if (!p || typeof (p as Promise<unknown>).then !== 'function') {
    return;
  }
  const playPromise = p as Promise<unknown>;
  playPromise.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    await Promise.race([
      playPromise.then(
        () => undefined,
        () => undefined
      ),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
        (timer as { unref?: () => void }).unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface LivePlaybackSnapshot {
  positionSec: number;
  durationSec: number;
  isPlaying: boolean;
  isBuffering: boolean;
  isPaused: boolean;
  isEnded: boolean;
  isSeeking: boolean;
  isTransitioning: boolean;
  transitionProgress01: number;
  incomingPositionSec?: number;
  incomingDurationSec?: number;
}

export class DualDeckAudioEngine implements IAudioEngine {
  private readonly resolveStreamUrlFn: (track: Track) => Promise<string>;
  private readonly resolveFallbackStreamUrlFn?: (
    track: Track,
    failedSrc: string,
    attempt?: number
  ) => Promise<string | null>;
  private readonly onStreamTelemetryFn?: (durationMs: number, failed: boolean) => void;
  private readonly getNetworkSpeedTierFn?: () => 'fast' | 'moderate' | 'slow' | 'offline';
  private readonly loadTimeoutMs: number;
  private readonly loadStartWallByDeck = new Map<DeckId, number>();
  private loadWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private loadRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private activeLoadGen = 0;
  private activeLoadTrackId = '';
  private activeLoadStartSec = 0;
  private activeLoadStartWallMs = 0;
  private activeLoadDeadlineWallMs = 0;
  private activeLoadPlaybackConfirmed = false;
  private activeLoadRecoveryAttempted = false;
  private audioCtx: AudioContext | null = null;
  private userEqNodes: BiquadFilterNode[] = [];
  private masterGainNode: GainNode | null = null;
  private stereoPannerNode: StereoPannerNode | null = null;
  private normCompressorNode: DynamicsCompressorNode | null = null;
  private normMakeupGainNode: GainNode | null = null;
  private limiterNode: DynamicsCompressorNode | null = null;
  private meterKShelfNode: BiquadFilterNode | null = null;
  private meterKHighPassNode: BiquadFilterNode | null = null;
  private preMasterAnalyserNode: AnalyserNode | null = null;
  private analyserNode: AnalyserNode | null = null;

  private deckA: DeckChannelNodes | null = null;
  private deckB: DeckChannelNodes | null = null;

  private activeDeck: DeckId = 'A';
  private isPlaying = false;
  private isBuffering = false;
  private bufferedPct = 0;
  private positionSec = 0;
  private durationSec = 0;
  private volume = 0.85;
  private playbackRate = 1.0;
  private preservesPitch = true;
  private stereoBalance = 0;
  private monoAudio = false;
  private normalizationEnabled = true;
  private normalizationTargetDb = -14;
  private normalizationMode: VolumeNormalizationMode = 'normal';
  private activeTrackIsFlac = false;
  private measuredRawDbByTrackId = new Map<string, number>();
  private loudnessAccumByTrackId = new Map<
    string,
    { blocks: number[]; settledDownOnce: boolean; hadKnownOnStart: boolean }
  >();
  private hintLoudnessDbByTrackId = new Map<string, number>();
  private currentAppliedTrimDb = 0;
  private loudnessCacheLoaded = false;
  private lastLoudnessPersistWallMs = 0;
  private loudnessTimeDomainBuf = new Float32Array(1024);
  private loudnessByteBuf = new Uint8Array(1024);
  private loudnessTimer: ReturnType<typeof setInterval> | null = null;
  private isTransitioning = false;
  private incomingStartedPlaying = false;
  private activeTransitionType?: DjTransitionType;
  private transitionProgress01 = 0;
  private transitionTimer: ReturnType<typeof setInterval> | null = null;
  private transitionSafetyTimer: ReturnType<typeof setTimeout> | null = null;
  private transitionRafId: number | null = null;
  private transitionResolve: (() => void) | null = null;
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  private idleSuspendTimer: ReturnType<typeof setTimeout> | null = null;
  private loadGeneration = 0;
  private inactiveDeckEpoch = 0;
  private isLoadingTrack = false;
  private preloadRequestSeq = 0;
  private preloadedSrcByDeck: Record<string, { trackId: string; src: string }> = {};
  private hasPlayedAnyTrack = false;
  private seamlessReloadActive = false;
  private preloadInflight: { trackId: string; promise: Promise<string> } | null = null;
  private readonly analyserBins = new Uint8Array(64);
  private eofFiredKey = '';
  private lastObservedSrc = '';
  private lastObservedTime = -1;
  private lastObservedBufferedEnd = -1;
  private lastProgressWallMs = 0;
  private lastRecoveryNudgeWallMs = 0;
  private lastHardSeekRecoveryWallMs = 0;
  private midStallRecoveryAttempts = 0;
  private midStallRecoveryInFlight = false;
  private midStallRecoverySrc = '';
  private midStallFatalEmittedForSrc = '';
  private lastAudioCtxResumeWallMs = 0;
  private lastHiddenEmitMs = 0;
  private disposed = false;
  private audioCtxStateHandler: (() => void) | null = null;
  private readonly streamRetryCount = new Map<string, number>();
  private audioUnlockAttached = false;
  private audioUnlockCleanup: (() => void) | null = null;

  private userEqConfig: UserEqConfig = {
    enabled: true,
    preset: 'flat',
    bandsDb: [0, 0, 0, 0, 0],
  };

  private safeCrossfadeConfig: SafeCrossfadeConfig = {
    enabled: false,
    durationSec: 4,
  };

  private djModeConfig: DjModeConfig = {
    enabled: false,
    style: 'quick',
    autoReorderQueue: true,
    preferredTransition: 'auto',
    enabledTransitions: { eq_swap: true, filter_sweep: true, echo_out: true },
    tempoMatching: true,
  };

  private readonly stateListeners = new Set<(state: AudioEngineState) => void>();
  private readonly endedListeners = new Set<(deck: DeckId) => void>();
  private readonly errorListeners = new Set<(error: DomainError) => void>();

  public constructor(options: DualDeckAudioEngineOptions = {}) {
    this.resolveStreamUrlFn =
      options.resolveStreamUrl ??
      (async (track: Track) => `/api/stream/${encodeURIComponent(track.id)}?quality=high`);
    this.resolveFallbackStreamUrlFn = options.resolveFallbackStreamUrl;
    this.onStreamTelemetryFn = options.onStreamTelemetry;
    this.getNetworkSpeedTierFn = options.getNetworkSpeedTier;
    this.loadTimeoutMs =
      typeof options.loadTimeoutMs === 'number' && Number.isFinite(options.loadTimeoutMs) && options.loadTimeoutMs > 0
        ? options.loadTimeoutMs
        : DEFAULT_LOAD_TIMEOUT_MS;
    this.loadCachedTrackLoudness();
  }

  private clearLoadWatchdog(): void {
    if (this.loadWatchdogTimer) {
      clearTimeout(this.loadWatchdogTimer);
      this.loadWatchdogTimer = null;
    }
    if (this.loadRetryTimer) {
      clearTimeout(this.loadRetryTimer);
      this.loadRetryTimer = null;
    }
  }

  private armLoadWatchdog(
    loadGen: number,
    trackId: string,
    startSec: number,
    timeoutMs = this.loadTimeoutMs
  ): void {
    this.clearLoadWatchdog();
    const safeTimeout = Math.max(250, timeoutMs);
    this.activeLoadGen = loadGen;
    this.activeLoadTrackId = trackId;
    this.activeLoadStartSec = Math.max(0, startSec);
    this.activeLoadStartWallMs = Date.now();
    this.activeLoadDeadlineWallMs = this.activeLoadStartWallMs + safeTimeout;
    this.activeLoadPlaybackConfirmed = false;
    this.activeLoadRecoveryAttempted = false;

    if (typeof setTimeout === 'function') {
      this.loadWatchdogTimer = setTimeout(() => {
        this.handleLoadWatchdogTimeout(loadGen);
      }, safeTimeout);
      (this.loadWatchdogTimer as { unref?: () => void }).unref?.();
    }
  }

  private confirmActiveLoadPlayback(loadGen = this.activeLoadGen): void {
    if (loadGen !== this.activeLoadGen || this.activeLoadGen === 0) return;
    this.activeLoadPlaybackConfirmed = true;
    this.activeLoadDeadlineWallMs = 0;
    this.hasPlayedAnyTrack = true;
    this.clearLoadWatchdog();
  }

  public isActiveLoadPlaybackConfirmed(): boolean {
    return this.activeLoadPlaybackConfirmed;
  }

  public abortActiveLoad(): void {
    ++this.loadGeneration;
    this.activeLoadGen = 0;
    this.activeLoadTrackId = '';
    this.activeLoadStartWallMs = 0;
    this.activeLoadDeadlineWallMs = 0;
    this.activeLoadPlaybackConfirmed = false;
    this.activeLoadRecoveryAttempted = false;
    this.clearLoadWatchdog();
    this.isLoadingTrack = false;
    this.isPlaying = false;
    this.isBuffering = false;
    this.loadStartWallByDeck.delete(this.activeDeck);

    if (this.deckA && this.deckB) {
      const active = this.getDeck(this.activeDeck);
      try {
        active.audio.pause();
      } catch {
        // ignore in synthetic audio contexts
      }
      try {
        if (typeof active.audio.removeAttribute === 'function') {
          active.audio.removeAttribute('src');
        } else {
          active.audio.src = '';
        }
        if (typeof active.audio.load === 'function') {
          active.audio.load();
        }
      } catch {
        // ignore in synthetic audio contexts
      }
    }
    this.emitState();
  }

  private handleLoadWatchdogTimeout(loadGen: number): void {
    this.loadWatchdogTimer = null;
    if (
      this.disposed ||
      loadGen !== this.loadGeneration ||
      loadGen !== this.activeLoadGen ||
      this.activeLoadPlaybackConfirmed ||
      !this.isPlaying ||
      this.isTransitioning
    ) {
      return;
    }

    if (this.deckA && this.deckB) {
      const deck = this.getDeck(this.activeDeck);
      const audio = deck.audio;
      const isBrowserAudio = typeof (audio as { readyState?: unknown }).readyState === 'number';
      if (!isBrowserAudio) {
        this.confirmActiveLoadPlayback(loadGen);
        return;
      }
      if (
        !audio.paused &&
        Number.isFinite(audio.currentTime) &&
        audio.currentTime >= this.activeLoadStartSec + 0.05
      ) {
        this.confirmActiveLoadPlayback(loadGen);
        return;
      }
    }

    const elapsedMs =
      this.activeLoadStartWallMs > 0
        ? Math.max(0, Date.now() - this.activeLoadStartWallMs)
        : this.loadTimeoutMs;
    this.loadStartWallByDeck.delete(this.activeDeck);
    this.onStreamTelemetryFn?.(elapsedMs, true);
    this.abortActiveLoad();

    const err = new DomainError(
      'TRACK_UNPLAYABLE',
      'La canción tardó más de 5 segundos en cargar',
      undefined,
      'LOAD_TIMEOUT'
    );
    for (const listener of this.errorListeners) {
      listener(err);
    }
  }

  private getEffectiveNormalizationMode(): VolumeNormalizationMode | 'off' {
    return this.normalizationEnabled ? this.normalizationMode : 'off';
  }

  private loadCachedTrackLoudness(): void {
    if (this.loudnessCacheLoaded) return;
    this.loudnessCacheLoaded = true;
    try {
      if (typeof localStorage === 'undefined') return;
      try {
        localStorage.removeItem('pmusic.trackLoudnessDb.v1');
      } catch {
        // ignore cleanup errors
      }
      const raw = localStorage.getItem('pmusic.trackLoudnessDb.v2');
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') return;
      for (const [id, val] of Object.entries(parsed)) {
        if (typeof val === 'number' && Number.isFinite(val) && val >= -32 && val <= -1) {
          this.measuredRawDbByTrackId.set(id, val);
        }
      }
    } catch {
      // ignore storage errors in restricted environments
    }
  }

  private persistCachedTrackLoudnessThrottled(): void {
    const now = Date.now();
    if (now - this.lastLoudnessPersistWallMs < 3000) return;
    this.lastLoudnessPersistWallMs = now;
    try {
      if (typeof localStorage === 'undefined') return;
      const obj: Record<string, number> = {};
      for (const [k, v] of this.measuredRawDbByTrackId.entries()) {
        obj[k] = Number(v.toFixed(2));
      }
      localStorage.setItem('pmusic.trackLoudnessDb.v2', JSON.stringify(obj));
    } catch {
      // ignore quota/storage errors
    }
  }

  private cancelIdleAudioSuspend(): void {
    if (this.idleSuspendTimer) {
      clearTimeout(this.idleSuspendTimer);
      this.idleSuspendTimer = null;
    }
  }

  public unlockAudioContext(): void {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      if (this.isPlaying || this.isTransitioning || this.isLoadingTrack) {
        this.cancelIdleAudioSuspend();
        try {
          void this.audioCtx.resume().catch(() => {});
        } catch {
          // ignore in restricted audio contexts
        }
      }
    }
  }

  public async init(): Promise<void> {
    if (
      !this.audioUnlockAttached &&
      typeof window !== 'undefined' &&
      typeof window.addEventListener === 'function'
    ) {
      this.audioUnlockAttached = true;
      const unlock = () => this.unlockAudioContext();
      window.addEventListener('pointerdown', unlock, { passive: true });
      window.addEventListener('touchstart', unlock, { passive: true });
      window.addEventListener('keydown', unlock, { passive: true });
      this.audioUnlockCleanup = () => {
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('touchstart', unlock);
        window.removeEventListener('keydown', unlock);
      };
    }
    if (this.deckA && this.deckB) return;

    this.deckA = this.createDeckElement('A');
    this.deckB = this.createDeckElement('B');

    const AudioCtxCtor =
      typeof window !== 'undefined'
        ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;

    if (AudioCtxCtor) {
      try {
        let ctx: AudioContext;
        try {
          ctx = new AudioCtxCtor({ latencyHint: 'playback' });
        } catch {
          ctx = new AudioCtxCtor();
        }
        this.audioCtx = ctx;
        if (typeof ctx.addEventListener === 'function') {
          this.audioCtxStateHandler = () => {
            if (
              !this.disposed &&
              (this.isPlaying || this.isTransitioning) &&
              this.audioCtx &&
              this.audioCtx.state !== 'running'
            ) {
              try {
                void this.audioCtx.resume().catch(() => {});
              } catch {
                // ignore
              }
            }
          };
          ctx.addEventListener('statechange', this.audioCtxStateHandler);
        }

        this.userEqNodes = USER_EQ_FREQUENCIES_HZ.map((freq, idx) => {
          const biquad = ctx.createBiquadFilter();
          biquad.type = idx === 0 ? 'lowshelf' : idx === USER_EQ_FREQUENCIES_HZ.length - 1 ? 'highshelf' : 'peaking';
          biquad.frequency.value = freq;
          biquad.Q.value = 1.0;
          biquad.gain.value = this.userEqConfig.enabled
            ? clampEqGainDb(this.userEqConfig.bandsDb[idx] ?? 0)
            : 0;
          return biquad;
        });

        // Pre-master K-weighted sidechain analyser measures perceived loudness without coloring audio
        this.preMasterAnalyserNode = ctx.createAnalyser();
        this.preMasterAnalyserNode.fftSize = 1024;

        try {
          if (typeof ctx.createBiquadFilter === 'function') {
            this.meterKShelfNode = ctx.createBiquadFilter();
            this.meterKShelfNode.type = 'highshelf';
            this.meterKShelfNode.frequency.value = 1682;
            this.meterKShelfNode.gain.value = 4.0;

            this.meterKHighPassNode = ctx.createBiquadFilter();
            this.meterKHighPassNode.type = 'highpass';
            this.meterKHighPassNode.frequency.value = 38;
            this.meterKHighPassNode.Q.value = 0.5;
          }
        } catch {
          this.meterKShelfNode = null;
          this.meterKHighPassNode = null;
        }

        // Spotify-style transparent mastering dynamics + -1.0 dBFS brickwall peak ceiling
        this.normCompressorNode = ctx.createDynamicsCompressor();
        this.normMakeupGainNode = ctx.createGain();
        this.limiterNode = ctx.createDynamicsCompressor();
        this.applyLimiterProfile();

        this.masterGainNode = ctx.createGain();
        this.masterGainNode.gain.value = volumeToPerceptualGain(
          this.volume,
          this.getEffectiveNormalizationMode()
        );
        if (this.monoAudio) {
          try {
            this.masterGainNode.channelCountMode = 'explicit';
            this.masterGainNode.channelCount = 1;
          } catch {
            // ignore in limited AudioContext implementations
          }
        }

        if (typeof ctx.createStereoPanner === 'function') {
          this.stereoPannerNode = ctx.createStereoPanner();
          this.stereoPannerNode.pan.value = this.stereoBalance;
        }

        this.analyserNode = ctx.createAnalyser();
        this.analyserNode.fftSize = 256;
        this.analyserNode.smoothingTimeConstant = 0.8;

        for (let i = 0; i < this.userEqNodes.length - 1; i++) {
          this.userEqNodes[i]!.connect(this.userEqNodes[i + 1]!);
        }
        const firstEq = this.userEqNodes[0]!;
        const lastEq = this.userEqNodes[this.userEqNodes.length - 1]!;
        lastEq.connect(this.normCompressorNode);
        this.normCompressorNode.connect(this.normMakeupGainNode);
        this.normMakeupGainNode.connect(this.limiterNode);
        this.limiterNode.connect(this.masterGainNode);

        if (this.meterKShelfNode && this.meterKHighPassNode) {
          lastEq.connect(this.meterKShelfNode);
          this.meterKShelfNode.connect(this.meterKHighPassNode);
          this.meterKHighPassNode.connect(this.preMasterAnalyserNode);
        } else {
          lastEq.connect(this.preMasterAnalyserNode);
        }
        if (this.stereoPannerNode) {
          this.masterGainNode.connect(this.stereoPannerNode);
          this.stereoPannerNode.connect(this.analyserNode);
        } else {
          this.masterGainNode.connect(this.analyserNode);
        }
        this.analyserNode.connect(ctx.destination);

        this.wireDeckWebAudioNodes(ctx, this.deckA, firstEq);
        this.wireDeckWebAudioNodes(ctx, this.deckB, firstEq);
      } catch {
        // Fallback to pure HTMLAudioElement playback when Web Audio is unavailable in test runners
      }
    }
    if (!this.audioCtx) {
      const initGain = volumeToPerceptualGain(
        this.volume,
        this.getEffectiveNormalizationMode()
      );
      this.deckA.audio.volume = initGain;
      this.deckB.audio.volume = initGain;
    }

    if (!this.loudnessTimer && this.preMasterAnalyserNode) {
      this.loudnessTimer = setInterval(() => {
        this.tickLoudnessLeveler();
      }, 300);
    }

    if (!this.watchdogTimer) {
      this.watchdogTimer = setInterval(() => {
        if (
          this.activeLoadGen === this.loadGeneration &&
          this.activeLoadGen > 0 &&
          !this.activeLoadPlaybackConfirmed &&
          this.activeLoadDeadlineWallMs > 0 &&
          this.isPlaying &&
          !this.isTransitioning
        ) {
          if (!this.isLoadingTrack && this.deckA && this.deckB) {
            const activeAudio = this.getDeck(this.activeDeck).audio;
            if (
              !activeAudio.paused &&
              Number.isFinite(activeAudio.currentTime) &&
              activeAudio.currentTime >= this.activeLoadStartSec + 0.05
            ) {
              this.confirmActiveLoadPlayback(this.loadGeneration);
            }
          }
          if (!this.activeLoadPlaybackConfirmed && Date.now() >= this.activeLoadDeadlineWallMs) {
            this.handleLoadWatchdogTimeout(this.loadGeneration);
            return;
          }
        }
        if (this.isLoadingTrack) return;
        if (!this.isPlaying || this.isTransitioning || !this.deckA || !this.deckB) return;
        const deck = this.getDeck(this.activeDeck);
        const audio = deck.audio;
        const isBrowserAudio = typeof (audio as { readyState?: unknown }).readyState === 'number';
        if (!isBrowserAudio) return;

        if (Number.isFinite(audio.duration) && audio.duration > 1) {
          this.durationSec = audio.duration;
        }
        const realDur =
          Number.isFinite(audio.duration) && audio.duration > 1
            ? audio.duration
            : this.durationSec;

        const rawTime =
          !audio.seeking && Number.isFinite(audio.currentTime) && audio.currentTime >= 0
            ? audio.currentTime
            : this.positionSec;
        const curTime = realDur > 0 ? Math.min(rawTime, realDur) : rawTime;
        this.positionSec = curTime;

        const nowMs = Date.now();
        if (
          this.audioCtx &&
          this.audioCtx.state !== 'running' &&
          (this.isPlaying || this.isTransitioning) &&
          nowMs - this.lastAudioCtxResumeWallMs >= 1000
        ) {
          this.lastAudioCtxResumeWallMs = nowMs;
          try {
            void this.audioCtx.resume().catch(() => {});
          } catch {
            // ignore
          }
        }

        const curSrc = audio.src || deck.track?.id || '';
        const timeDelta = Math.abs(curTime - this.lastObservedTime);
        let bufferedEndNow = -1;
        try {
          if (audio.buffered && audio.buffered.length > 0) {
            for (let bi = 0; bi < audio.buffered.length; bi++) {
              const bs = audio.buffered.start(bi);
              const be = audio.buffered.end(bi);
              if (Number.isFinite(be) && be > bufferedEndNow && bs <= curTime + 2.0) {
                bufferedEndNow = be;
              }
            }
          }
        } catch {
          // ignore invalid TimeRanges
        }
        const bufferGrowing =
          bufferedEndNow > curTime + 0.05 &&
          this.lastObservedBufferedEnd >= 0 &&
          bufferedEndNow - this.lastObservedBufferedEnd >= 0.15;
        if (curSrc !== this.lastObservedSrc) {
          this.lastObservedBufferedEnd = bufferedEndNow;
        } else if (bufferedEndNow > this.lastObservedBufferedEnd) {
          this.lastObservedBufferedEnd = bufferedEndNow;
        }

        if (curSrc !== this.lastObservedSrc || timeDelta >= 0.04 || bufferGrowing) {
          if (curSrc !== this.lastObservedSrc || timeDelta >= 0.25) {
            this.midStallRecoveryAttempts = 0;
            this.midStallRecoveryInFlight = false;
            this.midStallRecoverySrc = curSrc;
            this.midStallFatalEmittedForSrc = '';
          }
          this.lastObservedSrc = curSrc;
          this.lastObservedTime = curTime;
          this.lastProgressWallMs = nowMs;
          if (audio.readyState >= 3 && this.isBuffering && timeDelta >= 0.04) {
            this.isBuffering = false;
          }
        }
        const stalledMs = this.lastProgressWallMs > 0 ? nowMs - this.lastProgressWallMs : 0;

        if (
          audio.ended === true ||
          (realDur > 4 && curTime >= realDur - 0.35) ||
          (realDur > 8 &&
            !audio.seeking &&
            curTime >= realDur - 3.5 &&
            (stalledMs >= 1600 || (audio.paused && stalledMs >= 650)))
        ) {
          this.triggerTrackEnded(this.activeDeck);
          return;
        }
        if (
          !audio.ended &&
          !audio.seeking &&
          realDur > 8 &&
          curTime > 0.05 &&
          curTime < realDur - 4.0 &&
          (audio.readyState < 3 || audio.paused) &&
          stalledMs >= 2800
        ) {
          if (!this.isBuffering) {
            this.isBuffering = true;
            this.emitState();
          }
        }

        // Network-adaptive mid-playback stall rescue & guaranteed auto-skip (fixes car/mobile 2s freezes)
        // Detects frozen currentTime even when Chromium reports a stale readyState >= 3,
        // while adapting patience to real network speed and NEVER aborting an actively buffering stream.
        const netTier = this.getNetworkSpeedTierFn?.() ?? 'fast';
        const isBrowserAudioEl = typeof (audio as { readyState?: unknown }).readyState === 'number';
        const isMidPlaybackStall =
          isBrowserAudioEl &&
          netTier !== 'offline' &&
          !audio.ended &&
          !audio.seeking &&
          this.isPlaying &&
          !this.isTransitioning &&
          realDur > 8 &&
          curTime > 0.05 &&
          curTime < realDur - 4.0;

        const recovery1AtMs = netTier === 'slow' ? 7000 : netTier === 'moderate' ? 4500 : 2800;
        const recovery2AtMs = netTier === 'slow' ? 14000 : netTier === 'moderate' ? 9500 : 0;
        const fatalAtMs = netTier === 'slow' ? 22000 : netTier === 'moderate' ? 15000 : 5500;
        const fallbackBudgetMs = netTier === 'slow' ? 5500 : netTier === 'moderate' ? 4000 : 2600;
        const wantsRecovery1 = this.midStallRecoveryAttempts === 0 && stalledMs >= recovery1AtMs;
        const wantsRecovery2 =
          recovery2AtMs > 0 && this.midStallRecoveryAttempts === 1 && stalledMs >= recovery2AtMs;

        if (isMidPlaybackStall && (wantsRecovery1 || wantsRecovery2) && !this.midStallRecoveryInFlight) {
          const nextAttempt = this.midStallRecoveryAttempts + 1;
          this.midStallRecoveryAttempts = nextAttempt;
          this.midStallRecoveryInFlight = true;
          this.midStallRecoverySrc = curSrc;
          const resumeAt = curTime;
          const stallGen = this.loadGeneration;
          const trackSnapshot = deck.track;
          const fallbackFn = this.resolveFallbackStreamUrlFn;
          this.onStreamTelemetryFn?.(Math.max(2800, stalledMs), false);
          if (fallbackFn && trackSnapshot) {
            void (async () => {
              let freshUrl: string | null = null;
              try {
                freshUrl = await Promise.race<string | null>([
                  fallbackFn(trackSnapshot, curSrc, nextAttempt),
                  new Promise<null>((resolve) => {
                    const t = setTimeout(() => resolve(null), fallbackBudgetMs);
                    (t as { unref?: () => void }).unref?.();
                  }),
                ]);
              } catch {
                freshUrl = null;
              } finally {
                if (this.midStallRecoverySrc === curSrc) {
                  this.midStallRecoveryInFlight = false;
                }
              }
              if (
                this.disposed ||
                stallGen !== this.loadGeneration ||
                !this.isPlaying ||
                this.isTransitioning
              ) {
                return;
              }
              if (freshUrl && freshUrl !== curSrc) {
                try {
                  audio.src = freshUrl;
                  audio.load?.();
                  if (resumeAt > 0.2) {
                    try {
                      audio.currentTime = resumeAt;
                    } catch {
                      // ignore before metadata
                    }
                  }
                  const onReadySeek = () => {
                    if (resumeAt > 0.2 && Math.abs((audio.currentTime || 0) - resumeAt) > 0.5) {
                      try {
                        audio.currentTime = resumeAt;
                      } catch {
                        // ignore
                      }
                    }
                  };
                  audio.addEventListener?.('loadedmetadata', onReadySeek, { once: true });
                  void audio.play()?.catch?.(() => {});
                  this.lastObservedSrc = freshUrl;
                  this.lastObservedBufferedEnd = -1;
                  this.midStallRecoverySrc = freshUrl;
                  this.lastHardSeekRecoveryWallMs = Date.now();
                } catch {
                  // let fatal stall check handle auto-skip
                }
              } else {
                // Never seek to resumeAt on the SAME URL (aborts Chromium's in-flight Range download!)
                if (audio.paused) {
                  void audio.play()?.catch?.(() => {});
                }
              }
            })();
          } else {
            this.midStallRecoveryInFlight = false;
            if (audio.paused) {
              void audio.play()?.catch?.(() => {});
            }
          }
        } else if (
          isMidPlaybackStall &&
          stalledMs >= fatalAtMs &&
          (!this.midStallRecoveryInFlight || stalledMs >= fatalAtMs + 3000) &&
          this.midStallFatalEmittedForSrc !== curSrc
        ) {
          this.midStallFatalEmittedForSrc = curSrc;
          this.midStallRecoveryInFlight = false;
          this.isBuffering = false;
          this.isPlaying = false;
          this.loadStartWallByDeck.delete(this.activeDeck);
          this.onStreamTelemetryFn?.(stalledMs, true);
          try {
            audio.pause();
          } catch {
            // ignore
          }
          try {
            if (typeof audio.removeAttribute === 'function') {
              audio.removeAttribute('src');
            } else {
              audio.src = '';
            }
            if (typeof audio.load === 'function') {
              audio.load();
            }
          } catch {
            // ignore
          }
          this.emitState();
          const err = new DomainError(
            'TRACK_UNPLAYABLE',
            'La reproducción se detuvo y no pudo recuperarse',
            undefined,
            'LOAD_TIMEOUT'
          );
          for (const listener of this.errorListeners) {
            listener(err);
          }
          return;
        } else if (
          !audio.ended &&
          !audio.seeking &&
          this.isPlaying &&
          !this.isTransitioning &&
          realDur > 12 &&
          curTime > 1 &&
          curTime < realDur - 4.5 &&
          audio.paused &&
          stalledMs >= 1200 &&
          nowMs - this.lastRecoveryNudgeWallMs >= 3500
        ) {
          this.lastRecoveryNudgeWallMs = nowMs;
          void audio.play()?.catch?.(() => {});
        } else if (
          !audio.ended &&
          !audio.seeking &&
          this.isPlaying &&
          !this.isTransitioning &&
          realDur > 12 &&
          curTime > 1 &&
          curTime < realDur - 4.5 &&
          !audio.paused &&
          audio.readyState < 2 &&
          stalledMs >= 8000 &&
          nowMs - this.lastHardSeekRecoveryWallMs >= 8000
        ) {
          this.lastHardSeekRecoveryWallMs = nowMs;
          try {
            audio.currentTime = curTime;
          } catch {
            // ignore
          }
          void audio.play()?.catch?.(() => {});
        }
        const isDocHidden =
          (typeof document !== 'undefined' && document.hidden) ||
          Boolean((typeof window !== 'undefined' ? (window as any).__pmusicAppBackgrounded : false));
        if (isDocHidden && !this.isTransitioning && realDur - curTime > 12) {
          if (nowMs - this.lastHiddenEmitMs >= 1000) {
            this.lastHiddenEmitMs = nowMs;
            this.emitState();
          }
        } else {
          this.lastHiddenEmitMs = nowMs;
          this.emitState();
        }
      }, 250);
      (this.watchdogTimer as { unref?: () => void }).unref?.();
    }
  }

  private resetEofTracking(posSec = 0): void {
    this.eofFiredKey = '';
    this.lastObservedSrc = '';
    this.lastObservedTime = posSec;
    this.lastObservedBufferedEnd = -1;
    this.lastProgressWallMs = Date.now();
    this.midStallRecoveryAttempts = 0;
    this.midStallRecoveryInFlight = false;
    this.midStallRecoverySrc = '';
    this.midStallFatalEmittedForSrc = '';
    this.lastRecoveryNudgeWallMs = 0;
  }

  private triggerTrackEnded(deckId: DeckId): void {
    if (
      this.isLoadingTrack ||
      this.activeDeck !== deckId ||
      this.isTransitioning ||
      !this.deckA ||
      !this.deckB
    ) {
      return;
    }
    const deck = this.getDeck(deckId);
    const key = `${deckId}::${deck.audio.src || deck.track?.id || ''}`;
    if (this.eofFiredKey === key) {
      return;
    }
    this.eofFiredKey = key;
    this.clearLoadWatchdog();
    this.isPlaying = false;
    this.isBuffering = false;
    if (this.durationSec > 0 && this.positionSec > this.durationSec) {
      this.positionSec = this.durationSec;
    }
    this.emitState();
    for (const listener of this.endedListeners) {
      listener(deckId);
    }
  }

  private createDeckElement(id: DeckId): DeckChannelNodes {
    let audio: HTMLAudioElement;
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      audio = document.createElement('audio');
      // Critical invariant #1: crossOrigin="anonymous" MUST be set before src
      audio.crossOrigin = 'anonymous';
      audio.preload = 'auto';
      (audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
      audio.setAttribute?.('playsinline', '');
      audio.dataset.deck = id;
      audio.style.display = 'none';
      document.body?.appendChild(audio);
    } else {
      audio = {
        crossOrigin: 'anonymous',
        preload: 'auto',
        src: '',
        currentTime: 0,
        duration: 180,
        volume: volumeToPerceptualGain(this.volume),
        playbackRate: 1,
        paused: true,
        dataset: { deck: id },
        play: async () => {
          (audio as { paused: boolean }).paused = false;
        },
        pause: () => {
          (audio as { paused: boolean }).paused = true;
        },
        load: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        remove: () => {},
      } as unknown as HTMLAudioElement;
    }

    const isPlausibleDuration = (rawDur: number): boolean => {
      if (!Number.isFinite(rawDur) || rawDur <= 1) return false;
      const metaDur = this.getDeck(id).track?.durationSec ?? 0;
      if (metaDur < 45) return true;
      const ratio = rawDur / metaDur;
      return (
        (ratio >= 0.3 && ratio <= 1.45) ||
        (Number.isFinite(audio.currentTime) && audio.currentTime > metaDur * 1.15)
      );
    };

    const syncDuration = () => {
      if (this.activeDeck !== id) return;
      if (isPlausibleDuration(audio.duration)) {
        this.durationSec = audio.duration;
        if (this.positionSec > this.durationSec) {
          this.positionSec = this.durationSec;
        }
        this.emitState();
      }
    };

    const markBufferingOn = () => {
      if (this.activeDeck !== id || !this.isPlaying) return;
      if (!this.isBuffering) {
        this.isBuffering = true;
        this.emitState();
      }
    };

    const markBufferingOff = () => {
      if (this.activeDeck !== id) return;
      if (this.isBuffering) {
        this.isBuffering = false;
        this.emitState();
      }
    };

    const updateBufferedProgress = () => {
      if (this.activeDeck !== id) return;
      try {
        const realDur =
          Number.isFinite(audio.duration) && audio.duration > 1 ? audio.duration : this.durationSec;
        if (realDur > 0 && audio.buffered && audio.buffered.length > 0) {
          const end = audio.buffered.end(audio.buffered.length - 1);
          this.bufferedPct = Math.max(0, Math.min(1, end / realDur));
          this.emitState();
        }
      } catch {
        // ignore invalid TimeRanges
      }
    };

    audio.addEventListener('loadedmetadata', syncDuration);
    audio.addEventListener('durationchange', syncDuration);
    audio.addEventListener('canplay', () => {
      syncDuration();
      if (audio.readyState >= 3 || this.activeLoadPlaybackConfirmed) {
        markBufferingOff();
      }
    });
    audio.addEventListener('loadstart', markBufferingOn);
    audio.addEventListener('waiting', markBufferingOn);
    audio.addEventListener('stalled', markBufferingOn);
    audio.addEventListener('playing', () => {
      if (this.activeDeck === id) {
        this.hasPlayedAnyTrack = true;
        const progressed =
          !audio.paused &&
          Number.isFinite(audio.currentTime) &&
          audio.currentTime >= this.activeLoadStartSec + 0.05;
        const fullyBufferedPlaying = !audio.paused && audio.readyState >= 4;
        if (progressed || fullyBufferedPlaying) {
          this.confirmActiveLoadPlayback(this.loadGeneration);
        }
      }
      markBufferingOff();
    });
    audio.addEventListener('canplaythrough', markBufferingOff);
    audio.addEventListener('progress', updateBufferedProgress);

    audio.addEventListener('timeupdate', () => {
      if (this.activeDeck === id && !this.isLoadingTrack) {
        if (
          !audio.paused &&
          Number.isFinite(audio.currentTime) &&
          audio.currentTime >= this.activeLoadStartSec + 0.05
        ) {
          this.confirmActiveLoadPlayback(this.loadGeneration);
        }
        if (audio.currentTime > 0.3 && !audio.paused) {
          this.hasPlayedAnyTrack = true;
        }
        if (isPlausibleDuration(audio.duration)) {
          this.durationSec = audio.duration;
        }
        const realDur = isPlausibleDuration(audio.duration)
          ? audio.duration
          : this.durationSec;
        if (!audio.seeking && Number.isFinite(audio.currentTime) && audio.currentTime >= 0) {
          this.positionSec = realDur > 0 ? Math.min(audio.currentTime, realDur) : audio.currentTime;
        }
        if (this.isBuffering && !audio.paused && audio.currentTime > 0) {
          this.isBuffering = false;
        }
        this.emitState();

        if (
          !this.isTransitioning &&
          this.isPlaying &&
          (audio.ended || (realDur > 4 && this.positionSec >= realDur - 0.25))
        ) {
          this.triggerTrackEnded(id);
        }
      }
    });

    audio.addEventListener('ended', () => {
      if (!this.isLoadingTrack) {
        this.triggerTrackEnded(id);
      }
    });

    audio.addEventListener('error', () => {
      if (this.activeDeck === id) {
        const mediaErrCode = audio.error?.code;
        if (!audio.src || mediaErrCode === 1) {
          this.isBuffering = false;
          this.emitState();
          return;
        }
        this.isBuffering = false;
        const startedMs = this.loadStartWallByDeck.get(id) ?? 0;
        const elapsedMs = startedMs > 0 ? Math.max(0, Date.now() - startedMs) : 3500;
        this.loadStartWallByDeck.delete(id);
        this.onStreamTelemetryFn?.(elapsedMs, true);
        const realDur =
          Number.isFinite(audio.duration) && audio.duration > 1
            ? audio.duration
            : this.durationSec;
        const curPos = Number.isFinite(audio.currentTime) ? audio.currentTime : this.positionSec;
        if (this.isPlaying && !this.isTransitioning && realDur > 4 && curPos >= realDur - 5) {
          this.clearLoadWatchdog();
          this.triggerTrackEnded(id);
          return;
        }
        const isRealHtmlAudio =
          typeof HTMLAudioElement !== 'undefined' && audio instanceof HTMLAudioElement;
        const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
        if (
          isRealHtmlAudio &&
          this.isPlaying &&
          !this.isTransitioning &&
          !audio.src.startsWith('blob:') &&
          isOnline
        ) {
          const activeTrack = id === 'A' ? this.deckA?.track : this.deckB?.track;
          const retryKey = activeTrack?.id ?? audio.src;
          const retries = this.streamRetryCount.get(retryKey) ?? 0;
          const isInitialLoad = !this.activeLoadPlaybackConfirmed;
          const remainingBudgetMs =
            this.activeLoadDeadlineWallMs > 0
              ? this.activeLoadDeadlineWallMs - Date.now()
              : 0;
          // Initial load: allow at most 1 fast recovery ONLY if well within remaining 5s budget (never resets 5s deadline).
          // Mid-song recovery (after playback started): allow up to 2 fast resume attempts bounded by a 5s watchdog.
          const canRetryInitial =
            isInitialLoad &&
            !this.activeLoadRecoveryAttempted &&
            retries < 1 &&
            remainingBudgetMs >= 1600;
          const canRetryMidSong = !isInitialLoad && retries < 2;

          if (canRetryInitial || canRetryMidSong) {
            const nextAttempt = retries + 1;
            const retryGen = this.loadGeneration;
            const backoffMs = isInitialLoad ? 120 : nextAttempt === 1 ? 250 : 600;
            this.streamRetryCount.set(retryKey, nextAttempt);
            if (isInitialLoad) {
              this.activeLoadRecoveryAttempted = true;
            } else {
              this.armLoadWatchdog(retryGen, activeTrack?.id ?? '', curPos, this.loadTimeoutMs);
              this.activeLoadRecoveryAttempted = true;
            }
            this.isBuffering = true;
            this.emitState();
            const failedSrc = audio.src;
            const applyRetrySrc = (nextSrc: string) => {
              if (
                this.disposed ||
                this.loadGeneration !== retryGen ||
                this.activeDeck !== id ||
                !this.isPlaying
              ) {
                return;
              }
              if (isInitialLoad && this.activeLoadDeadlineWallMs - Date.now() < 400) {
                this.handleLoadWatchdogTimeout(retryGen);
                return;
              }
              this.loadStartWallByDeck.set(id, Date.now());
              audio.crossOrigin = 'anonymous';
              audio.src = nextSrc;
              try {
                audio.load();
              } catch {
                // ignore
              }
              if (curPos > 0.5) {
                audio.addEventListener(
                  'loadedmetadata',
                  () => {
                    try {
                      if (Math.abs((audio.currentTime || 0) - curPos) > 0.8) {
                        audio.currentTime = curPos;
                      }
                    } catch {
                      // ignore
                    }
                  },
                  { once: true }
                );
              }
              void audio.play()?.catch?.(() => undefined);
            };
            const stripFresh = (u: string) =>
              u.replace(/([?&])fresh=\d+(&|$)/g, (_, sep, tail) => (tail === '&' ? sep : ''));
            if (this.loadRetryTimer) {
              clearTimeout(this.loadRetryTimer);
              this.loadRetryTimer = null;
            }
            this.loadRetryTimer = setTimeout(() => {
              this.loadRetryTimer = null;
              if (
                this.disposed ||
                this.loadGeneration !== retryGen ||
                this.activeDeck !== id ||
                !this.isPlaying
              ) {
                return;
              }
              const fallbackBudgetMs = isInitialLoad
                ? Math.max(250, Math.min(800, this.activeLoadDeadlineWallMs - Date.now() - 500))
                : 1500;
              if (activeTrack && this.resolveFallbackStreamUrlFn) {
                let fbTimer: ReturnType<typeof setTimeout> | null = null;
                void Promise.race([
                  this.resolveFallbackStreamUrlFn(activeTrack, failedSrc, nextAttempt).catch(
                    () => null
                  ),
                  new Promise<null>((resolve) => {
                    fbTimer = setTimeout(() => resolve(null), fallbackBudgetMs);
                    (fbTimer as { unref?: () => void }).unref?.();
                  }),
                ])
                  .finally(() => {
                    if (fbTimer) clearTimeout(fbTimer);
                  })
                  .then((fallbackUrl) => {
                    const cleanBase = stripFresh(fallbackUrl || failedSrc);
                    applyRetrySrc(`${cleanBase}${cleanBase.includes('?') ? '&' : '?'}fresh=1`);
                  });
                return;
              }
              const cleanBase = stripFresh(failedSrc);
              applyRetrySrc(`${cleanBase}${cleanBase.includes('?') ? '&' : '?'}fresh=1`);
            }, backoffMs);
            (this.loadRetryTimer as { unref?: () => void }).unref?.();
            return;
          }
        }
        this.abortActiveLoad();
        const err = new DomainError('TRACK_UNPLAYABLE', 'No se pudo cargar el audio completo de esta pista');
        for (const listener of this.errorListeners) {
          listener(err);
        }
      }
    });

    return {
      id,
      audio,
      track: null,
    };
  }

  private wireDeckWebAudioNodes(
    ctx: AudioContext,
    deck: DeckChannelNodes,
    destination: AudioNode
  ): void {
    try {
      const source = ctx.createMediaElementSource(deck.audio);

      const lowEq = ctx.createBiquadFilter();
      lowEq.type = 'lowshelf';
      lowEq.frequency.value = 200;
      lowEq.gain.value = 0;

      const midEq = ctx.createBiquadFilter();
      midEq.type = 'peaking';
      midEq.frequency.value = 1000;
      midEq.Q.value = 0.8;
      midEq.gain.value = 0;

      const highEq = ctx.createBiquadFilter();
      highEq.type = 'highshelf';
      highEq.frequency.value = 4000;
      highEq.gain.value = 0;

      // Idle at 0 dB peaking filter so normal playback has zero Nyquist roll-off or phase coloration
      const sweepFilter = ctx.createBiquadFilter();
      sweepFilter.type = 'peaking';
      sweepFilter.frequency.value = 1000;
      sweepFilter.Q.value = 0.707;
      sweepFilter.gain.value = 0;

      const trimGain = ctx.createGain();
      trimGain.gain.value = 1.0;

      const deckGain = ctx.createGain();
      deckGain.gain.value = 1.0;

      const delaySend = ctx.createGain();
      delaySend.gain.value = 0;

      const delayBandpass = ctx.createBiquadFilter();
      delayBandpass.type = 'bandpass';
      delayBandpass.frequency.value = 1400;
      delayBandpass.Q.value = 0.85;

      const delayNode = ctx.createDelay(4.0);
      delayNode.delayTime.value = 0.375;

      const delayFeedback = ctx.createGain();
      delayFeedback.gain.value = 0; // Capped <= 0.78 during Echo Out

      source.connect(lowEq);
      lowEq.connect(midEq);
      midEq.connect(highEq);
      highEq.connect(sweepFilter);
      sweepFilter.connect(trimGain);
      trimGain.connect(deckGain);
      deckGain.connect(destination);

      // Pre-fader bandpass echo loop keeps dub tails warm without muddying sub-bass
      sweepFilter.connect(delaySend);
      delaySend.connect(delayBandpass);
      delayBandpass.connect(delayNode);
      delayNode.connect(delayFeedback);
      delayFeedback.connect(delayBandpass);
      delayNode.connect(destination);

      deck.sourceNode = source;
      deck.lowEqNode = lowEq;
      deck.midEqNode = midEq;
      deck.highEqNode = highEq;
      deck.sweepFilterNode = sweepFilter;
      deck.trimGainNode = trimGain;
      deck.gainNode = deckGain;
      deck.delaySendNode = delaySend;
      deck.delayBandpassNode = delayBandpass;
      deck.delayNode = delayNode;
      deck.delayFeedbackNode = delayFeedback;
    } catch {
      // Ignore if MediaElementSource cannot attach in synthetic DOM
    }
  }

  private getDeck(id: DeckId): DeckChannelNodes {
    const deck = id === 'A' ? this.deckA : this.deckB;
    if (!deck) {
      throw new DomainError('TRACK_UNPLAYABLE', `Deck ${id} no inicializado`);
    }
    return deck;
  }

  private getInactiveDeckId(): DeckId {
    return this.activeDeck === 'A' ? 'B' : 'A';
  }

  private resetDeckDsp(deck: DeckChannelNodes, gainValue = 1.0): void {
    setLoopIfChanged(deck.audio, false);
    setPlaybackRateIfChanged(deck.audio, this.playbackRate);
    setPreservesPitchIfChanged(deck.audio, this.preservesPitch);
    const targetVol =
      this.audioCtx && deck.sourceNode
        ? 1.0
        : volumeToPerceptualGain(this.volume) * gainValue;
    if (Math.abs((deck.audio.volume ?? 1) - targetVol) > 0.001) {
      deck.audio.volume = targetVol;
    }
    resetAudioParam(deck.lowEqNode?.gain, this.audioCtx, 0);
    resetAudioParam(deck.midEqNode?.gain, this.audioCtx, 0);
    resetAudioParam(deck.midEqNode?.frequency, this.audioCtx, 1000);
    resetAudioParam(deck.midEqNode?.Q, this.audioCtx, 0.8);
    resetAudioParam(deck.highEqNode?.gain, this.audioCtx, 0);
    if (deck.sweepFilterNode) {
      resetAudioParam(deck.sweepFilterNode.frequency, this.audioCtx, 1000);
      resetAudioParam(deck.sweepFilterNode.Q, this.audioCtx, 0.707);
      resetAudioParam(deck.sweepFilterNode.gain, this.audioCtx, 0);
      if (deck.sweepFilterNode.type !== 'peaking') {
        deck.sweepFilterNode.type = 'peaking';
      }
    }
    resetAudioParam(deck.trimGainNode?.gain, this.audioCtx, 1.0);
    resetAudioParam(deck.gainNode?.gain, this.audioCtx, gainValue);
    resetAudioParam(deck.delaySendNode?.gain, this.audioCtx, 0);
    resetAudioParam(deck.delayFeedbackNode?.gain, this.audioCtx, 0);
  }

  /**
   * Transitions a live, audible incoming deck back to neutral full-fidelity parameters
   * WITHOUT cancelling active audio automation, flipping live filter types unnecessarily,
   * or re-assigning unchanged playbackRate/preservesPitch (which causes WebView WSOLA ~0.05s rewinds).
   */
  private finalizeLiveIncomingDeck(deck: DeckChannelNodes, preservedTrim: number): void {
    setLoopIfChanged(deck.audio, false);
    setPlaybackRateIfChanged(deck.audio, this.playbackRate);
    setPreservesPitchIfChanged(deck.audio, this.preservesPitch);
    if (!this.audioCtx || !deck.sourceNode) {
      deck.audio.volume = volumeToPerceptualGain(
        this.volume,
        this.getEffectiveNormalizationMode()
      );
    }
    setAudioParamSmooth(deck.lowEqNode?.gain, this.audioCtx, 0, 0.025);
    setAudioParamSmooth(deck.midEqNode?.gain, this.audioCtx, 0, 0.025);
    setAudioParamSmooth(deck.midEqNode?.frequency, this.audioCtx, 1000, 0.025);
    setAudioParamSmooth(deck.midEqNode?.Q, this.audioCtx, 0.8, 0.025);
    setAudioParamSmooth(deck.highEqNode?.gain, this.audioCtx, 0, 0.025);
    if (deck.sweepFilterNode && deck.sweepFilterNode.type !== 'peaking') {
      const neutralHz = deck.sweepFilterNode.type === 'lowpass' ? 20000 : 20;
      setAudioParamSmooth(deck.sweepFilterNode.frequency, this.audioCtx, neutralHz, 0.025);
      setAudioParamSmooth(deck.sweepFilterNode.Q, this.audioCtx, 0.707, 0.025);
      setAudioParamSmooth(deck.sweepFilterNode.gain, this.audioCtx, 0, 0.025);
    }
    setAudioParamSmooth(deck.trimGainNode?.gain, this.audioCtx, preservedTrim, 0.025);
    setAudioParamSmooth(deck.gainNode?.gain, this.audioCtx, 1.0, 0.025);
    setAudioParamSmooth(deck.delaySendNode?.gain, this.audioCtx, 0, 0.025);
    setAudioParamSmooth(deck.delayFeedbackNode?.gain, this.audioCtx, 0, 0.025);
  }

  public async loadAndPlay(
    track: Track,
    startSec = 0,
    loadTimeoutMsOverride?: number
  ): Promise<void> {
    const effectiveLoadTimeoutMs =
      typeof loadTimeoutMsOverride === 'number' &&
      Number.isFinite(loadTimeoutMsOverride) &&
      loadTimeoutMsOverride > 0
        ? loadTimeoutMsOverride
        : this.loadTimeoutMs;
    this.cancelIdleAudioSuspend();
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      try {
        void this.audioCtx.resume().catch(() => {});
      } catch {
        // ignore
      }
    }
    this.unlockAudioContext();
    if (!this.deckA || !this.deckB || !this.audioUnlockAttached) {
      await this.init();
    }
    this.cancelActiveTransition();
    this.clearLoadWatchdog();
    const loadGen = ++this.loadGeneration;
    ++this.inactiveDeckEpoch;
    const reusablePreload = this.preloadInflight?.trackId === track.id ? this.preloadInflight : null;
    this.preloadInflight = null;
    this.isLoadingTrack = true;

    try {
      const deck = this.getDeck(this.activeDeck);
      const otherDeckId = this.getInactiveDeckId();
      const otherDeck = this.getDeck(otherDeckId);
      const safeStart = Math.max(0, startSec);

      // 0ms instant deck swap when requested track is already preloaded on the inactive deck
      const hasPreloadedTrack =
        otherDeck.track?.id === track.id &&
        this.isDeckPreloadedFor(otherDeckId, track.id) &&
        Boolean(otherDeck.audio.src) &&
        !otherDeck.audio.error &&
        typeof (otherDeck.audio as { readyState?: unknown }).readyState === 'number' &&
        otherDeck.audio.readyState >= 2;

      if (hasPreloadedTrack) {
        if (!deck.audio.paused) {
          deck.audio.pause();
        }
        this.resetDeckDsp(deck, 0);
        this.releaseDeckMediaBuffer(deck, this.activeDeck);

        this.activeDeck = otherDeckId;
        this.streamRetryCount.delete(track.id);
        this.playbackRate = 1.0;
        otherDeck.track = track;
        this.durationSec = track.durationSec > 0 ? track.durationSec : 195;
        this.positionSec = safeStart;
        this.resetEofTracking(this.positionSec);
        this.resetDeckDsp(otherDeck, 1.0);
        this.applyActiveTrackNormalization();

        if (Math.abs((otherDeck.audio.currentTime || 0) - safeStart) > 0.35) {
          try {
            otherDeck.audio.currentTime = safeStart;
          } catch {
            // ignore if browser defers seek
          }
        }

        const isAlreadyPlayable =
          otherDeck.audio.readyState >= 3 || otherDeck.audio.src.startsWith('blob:');
        this.isPlaying = true;
        this.isBuffering = !isAlreadyPlayable;
        this.bufferedPct = isAlreadyPlayable ? 1 : 0;
        this.armLoadWatchdog(loadGen, track.id, safeStart, effectiveLoadTimeoutMs);
        this.onStreamTelemetryFn?.(0, false);

        if (loadGen === this.loadGeneration) {
          this.isLoadingTrack = false;
        }
        await this.play();
        if (
          loadGen === this.loadGeneration &&
          !otherDeck.audio.paused &&
          otherDeck.audio.readyState >= 4
        ) {
          this.confirmActiveLoadPlayback(loadGen);
        }
        return;
      }

      if (!deck.audio.paused) {
        deck.audio.pause();
      }
      if (!otherDeck.audio.paused) {
        otherDeck.audio.pause();
      }
      this.resetDeckDsp(deck, 0);
      this.resetDeckDsp(otherDeck, 0);

      deck.track = track;
      this.streamRetryCount.delete(track.id);
      this.playbackRate = 1.0;
      this.durationSec = track.durationSec > 0 ? track.durationSec : 195;
      this.positionSec = safeStart;
      this.resetEofTracking(this.positionSec);
      this.applyActiveTrackNormalization();
      this.isPlaying = true;
      this.isBuffering = true;
      this.bufferedPct = 0;
      this.armLoadWatchdog(loadGen, track.id, safeStart, effectiveLoadTimeoutMs);
      this.emitState();

      this.loadStartWallByDeck.set(this.activeDeck, Date.now());
      let streamUrl = '';
      let resolveTimedOut = false;
      try {
        const resolveBudgetMs = Math.max(
          250,
          this.activeLoadDeadlineWallMs - Date.now()
        );
        const rawPromise = reusablePreload
          ? reusablePreload.promise
          : this.resolveStreamUrlFn(track);
        let resolveTimer: ReturnType<typeof setTimeout> | null = null;
        const raced = await Promise.race([
          rawPromise.then((u) => ({ kind: 'ok' as const, url: u })),
          new Promise<{ kind: 'timeout' }>((resolve) => {
            resolveTimer = setTimeout(() => resolve({ kind: 'timeout' }), resolveBudgetMs);
            (resolveTimer as { unref?: () => void }).unref?.();
          }),
        ]).finally(() => {
          if (resolveTimer) clearTimeout(resolveTimer);
        });
        if (raced.kind === 'timeout') {
          resolveTimedOut = true;
        } else {
          streamUrl = raced.url;
        }
      } catch (resolveErr) {
        if (loadGen === this.loadGeneration && this.deckA && this.deckB) {
          this.abortActiveLoad();
          const msg =
            resolveErr instanceof Error && resolveErr.message
              ? resolveErr.message
              : 'No se pudo cargar el audio completo de esta pista';
          const domainErr = new DomainError('TRACK_UNPLAYABLE', msg);
          for (const listener of this.errorListeners) {
            listener(domainErr);
          }
        }
        return;
      }
      if (resolveTimedOut) {
        this.handleLoadWatchdogTimeout(loadGen);
        return;
      }
      if (loadGen !== this.loadGeneration || !this.deckA || !this.deckB) return;

      if (deck.audio.crossOrigin !== 'anonymous') {
        deck.audio.crossOrigin = 'anonymous';
      }
      deck.audio.src = streamUrl;
      this.resetDeckDsp(deck, 1.0);
      this.applyActiveTrackNormalization();
      const startedAtWall = this.loadStartWallByDeck.get(this.activeDeck) ?? Date.now();
      deck.audio.addEventListener(
        'canplay',
        () => {
          if (this.loadStartWallByDeck.has(this.activeDeck)) {
            const ms = Math.max(0, Date.now() - startedAtWall);
            this.loadStartWallByDeck.delete(this.activeDeck);
            this.onStreamTelemetryFn?.(ms, false);
          }
        },
        { once: true }
      );
      this.durationSec = track.durationSec > 0 ? track.durationSec : 195;
      this.positionSec = safeStart;
      this.resetEofTracking(this.positionSec);

      const curDeckTime = Number.isFinite(deck.audio.currentTime) ? deck.audio.currentTime : 0;
      if (this.positionSec > 0.05 || Math.abs(curDeckTime - this.positionSec) > 0.35) {
        try {
          deck.audio.currentTime = this.positionSec;
        } catch {
          // Some browsers require loadedmetadata before setting currentTime; handled below
          deck.audio.addEventListener(
            'loadedmetadata',
            () => {
              try {
                if (Math.abs((deck.audio.currentTime || 0) - this.positionSec) > 0.35) {
                  deck.audio.currentTime = this.positionSec;
                }
              } catch {
                // ignore
              }
            },
            { once: true }
          );
        }
      }

      if (loadGen === this.loadGeneration) {
        this.isLoadingTrack = false;
      }
      await this.play();
    } finally {
      if (loadGen === this.loadGeneration) {
        this.isLoadingTrack = false;
      }
    }
  }

  /**
   * Seamlessly reloads the current track (e.g. after switching audio quality)
   * on the inactive deck at the exact playback position and swaps with a quick fade.
   */
  public async reloadCurrentTrackSeamless(
    track: Track,
    startSec: number,
    resumePlaying: boolean,
    explicitStreamUrl?: string
  ): Promise<boolean> {
    this.unlockAudioContext();
    await this.init();
    this.cancelActiveTransition();
    if (!this.deckA || !this.deckB) return false;
    const oldDeckId = this.activeDeck;
    const oldDeck = this.getDeck(oldDeckId);
    if (oldDeck.track?.id !== track.id) {
      return false;
    }

    const loadGen = ++this.loadGeneration;
    ++this.inactiveDeckEpoch;
    this.preloadInflight = null;
    this.isLoadingTrack = true;
    this.seamlessReloadActive = true;

    try {
      const newDeckId = this.getInactiveDeckId();
      const newDeck = this.getDeck(newDeckId);

      // Purge any stale preloaded next-track buffer on the inactive deck before loading
      try {
        newDeck.audio.pause();
      } catch {
        // ignore
      }
      newDeck.track = null;
      this.resetDeckDsp(newDeck, 0);
      if (typeof newDeck.audio.removeAttribute === 'function') {
        newDeck.audio.removeAttribute('src');
      } else {
        newDeck.audio.src = '';
      }
      try {
        newDeck.audio.load();
      } catch {
        // ignore
      }

      const streamUrl = explicitStreamUrl || (await this.resolveStreamUrlFn(track));
      if (loadGen !== this.loadGeneration || !this.deckA || !this.deckB || oldDeck.track?.id !== track.id) {
        return false;
      }

      const targetPos = Math.max(
        0,
        Number.isFinite(startSec)
          ? startSec
          : Number.isFinite(oldDeck.audio.currentTime)
            ? oldDeck.audio.currentTime
            : this.positionSec
      );

      newDeck.track = track;
      this.resetDeckDsp(newDeck, 0);
      newDeck.audio.crossOrigin = 'anonymous';
      newDeck.audio.src = streamUrl;
      setPlaybackRateIfChanged(newDeck.audio, this.playbackRate);
      setPreservesPitchIfChanged(newDeck.audio, this.preservesPitch);

      let loadFailed = false;
      const hasNumericReadyState =
        typeof (newDeck.audio as { readyState?: unknown }).readyState === 'number';
      if (hasNumericReadyState) {
        await new Promise<void>((resolveReady) => {
          let settled = false;
          let safety: ReturnType<typeof setTimeout> | null = null;
          const done = () => {
            if (settled) return;
            settled = true;
            if (safety !== null) clearTimeout(safety);
            resolveReady();
          };
          const applyPos = () => {
            try {
              const liveNow =
                resumePlaying && oldDeck.audio.currentTime > 0
                  ? oldDeck.audio.currentTime
                  : targetPos;
              if (liveNow > 0.1) {
                newDeck.audio.currentTime = Math.max(0, liveNow);
              }
            } catch {
              // ignore
            }
          };
          if (newDeck.audio.readyState >= 2) {
            applyPos();
            done();
            return;
          }
          safety = setTimeout(() => {
            if (newDeck.audio.readyState < 2) {
              loadFailed = true;
            }
            done();
          }, 12000);
          newDeck.audio.addEventListener('loadedmetadata', applyPos, { once: true });
          newDeck.audio.addEventListener(
            'canplay',
            () => {
              applyPos();
              done();
            },
            { once: true }
          );
          newDeck.audio.addEventListener(
            'error',
            () => {
              loadFailed = true;
              done();
            },
            { once: true }
          );
          try {
            newDeck.audio.load();
          } catch {
            loadFailed = true;
            done();
          }
        });
      } else {
        try {
          newDeck.audio.currentTime = Math.max(0, targetPos);
        } catch {
          // ignore
        }
      }

      if (loadGen !== this.loadGeneration || !this.deckA || !this.deckB) return false;

      if (
        loadFailed ||
        newDeck.audio.error ||
        oldDeck.track?.id !== track.id ||
        newDeck.track?.id !== track.id ||
        !newDeck.audio.src
      ) {
        try {
          newDeck.audio.pause();
        } catch {
          // ignore
        }
        newDeck.track = null;
        this.resetDeckDsp(newDeck, 0);
        if (typeof newDeck.audio.removeAttribute === 'function') {
          newDeck.audio.removeAttribute('src');
        } else {
          newDeck.audio.src = '';
        }
        this.isBuffering = false;
        this.emitState();
        return false;
      }

      const finalPos =
        resumePlaying && oldDeck.audio.currentTime > 0 ? oldDeck.audio.currentTime : targetPos;
      try {
        if (Math.abs((newDeck.audio.currentTime || 0) - finalPos) > 0.35) {
          newDeck.audio.currentTime = Math.max(0, finalPos);
        }
      } catch {
        // ignore
      }

      // Apply target deck normalization accurately before ramping incoming deck gain up
      const incomingTrimLinear = this.computeDeckTargetTrimLinear(newDeck);
      resetAudioParam(newDeck.trimGainNode?.gain, this.audioCtx, incomingTrimLinear);

      if (resumePlaying) {
        try {
          await newDeck.audio.play();
        } catch {
          try {
            newDeck.audio.pause();
          } catch {
            // ignore
          }
          newDeck.track = null;
          this.resetDeckDsp(newDeck, 0);
          if (typeof newDeck.audio.removeAttribute === 'function') {
            newDeck.audio.removeAttribute('src');
          } else {
            newDeck.audio.src = '';
          }
          return false;
        }
      }
      if (
        loadGen !== this.loadGeneration ||
        !this.deckA ||
        !this.deckB ||
        oldDeck.track?.id !== track.id ||
        newDeck.track?.id !== track.id ||
        !newDeck.audio.src
      ) {
        try {
          newDeck.audio.pause();
        } catch {
          // ignore
        }
        newDeck.track = null;
        this.resetDeckDsp(newDeck, 0);
        if (typeof newDeck.audio.removeAttribute === 'function') {
          newDeck.audio.removeAttribute('src');
        } else {
          newDeck.audio.src = '';
        }
        return false;
      }

      // Switch active deck and normalize gain cleanly without summing two full-volume decks
      this.activeDeck = newDeckId;
      this.positionSec = Math.max(0, finalPos);
      this.resetEofTracking(this.positionSec);
      this.applyActiveTrackNormalization();

      const nowCtx = this.audioCtx?.currentTime ?? 0;
      if (this.audioCtx && newDeck.gainNode && oldDeck.gainNode) {
        newDeck.audio.volume = 1.0;
        newDeck.gainNode.gain.setValueAtTime(0, nowCtx);
        newDeck.gainNode.gain.linearRampToValueAtTime(1, nowCtx + 0.12);
        oldDeck.gainNode.gain.setValueAtTime(oldDeck.gainNode.gain.value, nowCtx);
        oldDeck.gainNode.gain.linearRampToValueAtTime(0, nowCtx + 0.12);
      } else {
        const targetGain = volumeToPerceptualGain(
          this.volume,
          this.getEffectiveNormalizationMode()
        );
        newDeck.audio.volume = Math.min(1, targetGain);
        oldDeck.audio.volume = 0;
        try {
          oldDeck.audio.pause();
        } catch {
          // ignore
        }
      }

      this.isPlaying = resumePlaying && !newDeck.audio.paused;
      this.isBuffering = false;
      this.emitState();

      setTimeout(() => {
        if (this.activeDeck === newDeckId && loadGen === this.loadGeneration) {
          try {
            oldDeck.audio.pause();
          } catch {
            // ignore
          }
          oldDeck.track = null;
          this.resetDeckDsp(oldDeck, 0);
        }
      }, 150);
      return true;
    } catch {
      return false;
    } finally {
      if (loadGen === this.loadGeneration) {
        this.isLoadingTrack = false;
        this.seamlessReloadActive = false;
      }
    }
  }

  /** True only when `deckId` really holds the audio source loaded for `trackId` (never a stale label). */
  private isDeckPreloadedFor(deckId: DeckId, trackId: string): boolean {
    const rec = this.preloadedSrcByDeck[deckId];
    return Boolean(rec) && rec!.trackId === trackId && this.getDeck(deckId).audio.src === rec!.src;
  }

  public clearPreloadedNextDeck(): void {
    ++this.inactiveDeckEpoch;
    this.preloadInflight = null;
    if (!this.deckA || !this.deckB) return;
    const inactive = this.getDeck(this.getInactiveDeckId());
    try {
      inactive.audio.pause();
    } catch {
      // ignore
    }
    inactive.track = null;
    delete this.preloadedSrcByDeck[this.getInactiveDeckId()];
    this.resetDeckDsp(inactive, 0);
    if (typeof inactive.audio.removeAttribute === 'function') {
      inactive.audio.removeAttribute('src');
    } else {
      inactive.audio.src = '';
    }
    try {
      inactive.audio.load();
    } catch {
      // ignore
    }
  }

  public async preloadNextDeck(track: Track, startSec = 0, retryAttempt = 0): Promise<void> {
    const requestSeq = retryAttempt === 0 ? ++this.preloadRequestSeq : this.preloadRequestSeq;
    const scheduleRetry = async (): Promise<void> => {
      if (retryAttempt >= 8 || typeof setTimeout !== 'function') return;
      await new Promise<void>((resolve) => setTimeout(resolve, 600));
      if (requestSeq !== this.preloadRequestSeq) return;
      await this.preloadNextDeck(track, startSec, retryAttempt + 1);
    };
    if (this.isLoadingTrack || this.isTransitioning || this.seamlessReloadActive) {
      return scheduleRetry();
    }
    if (!this.deckA || !this.deckB || !this.audioUnlockAttached) {
      await this.init();
    }
    if (
      this.isLoadingTrack ||
      this.isTransitioning ||
      this.seamlessReloadActive ||
      !this.deckA ||
      !this.deckB
    ) {
      return scheduleRetry();
    }
    if (this.getDeck(this.activeDeck).track?.id === track.id) {
      return;
    }
    const targetDeckId = this.getInactiveDeckId();
    const nextDeck = this.getDeck(targetDeckId);
    const safeStart = Math.max(0, startSec);

    if (nextDeck.track?.id === track.id && nextDeck.audio.src && this.isDeckPreloadedFor(targetDeckId, track.id)) {
      this.resetDeckDsp(nextDeck, 0);
      if (
        safeStart > 0.1 &&
        nextDeck.audio.readyState >= 1 &&
        Math.abs((nextDeck.audio.currentTime || 0) - safeStart) > 0.35
      ) {
        try {
          nextDeck.audio.currentTime = safeStart;
        } catch {
          // ignore
        }
      }
      return;
    }

    if (this.preloadInflight?.trackId === track.id) {
      await this.preloadInflight.promise.catch(() => undefined);
      return;
    }

    const myLoadGen = this.loadGeneration;
    const myInactiveEpoch = ++this.inactiveDeckEpoch;
    nextDeck.track = track;
    delete this.preloadedSrcByDeck[targetDeckId];
    this.resetDeckDsp(nextDeck, 0);
    const urlPromise = this.resolveStreamUrlFn(track);
    this.preloadInflight = { trackId: track.id, promise: urlPromise };
    let streamUrl: string;
    try {
      streamUrl = await urlPromise;
    } finally {
      if (this.preloadInflight?.promise === urlPromise) {
        this.preloadInflight = null;
      }
    }

    // Abort if any load/swap/transition occurred or inactive deck epoch changed while resolving
    if (
      myLoadGen !== this.loadGeneration ||
      myInactiveEpoch !== this.inactiveDeckEpoch ||
      this.isLoadingTrack ||
      this.isTransitioning ||
      this.seamlessReloadActive ||
      !this.deckA ||
      !this.deckB ||
      this.activeDeck === targetDeckId ||
      nextDeck.track?.id !== track.id
    ) {
      return;
    }

    if (nextDeck.audio.crossOrigin !== 'anonymous') {
      nextDeck.audio.crossOrigin = 'anonymous';
    }
    if (nextDeck.audio.src !== streamUrl) {
      nextDeck.audio.src = streamUrl;
    }
    this.preloadedSrcByDeck[targetDeckId] = { trackId: track.id, src: nextDeck.audio.src };
    if (safeStart > 0.1) {
      try {
        nextDeck.audio.currentTime = safeStart;
      } catch {
        nextDeck.audio.addEventListener?.(
          'loadedmetadata',
          () => {
            try {
              if (Math.abs((nextDeck.audio.currentTime || 0) - safeStart) > 0.35) {
                nextDeck.audio.currentTime = safeStart;
              }
            } catch {
              // ignore
            }
          },
          { once: true }
        );
      }
    }
  }

  public async play(): Promise<void> {
    this.cancelIdleAudioSuspend();
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      try {
        void this.audioCtx.resume().catch(() => {});
      } catch {
        // ignore
      }
    }
    this.unlockAudioContext();
    if (!this.deckA || !this.deckB || !this.audioUnlockAttached) {
      await this.init();
    }
    const playGen = this.loadGeneration;
    const deck = this.getDeck(this.activeDeck);
    const isBrowserAudio = typeof (deck.audio as { readyState?: unknown }).readyState === 'number';
    this.isPlaying = true;
    if (
      isBrowserAudio &&
      !this.activeLoadPlaybackConfirmed &&
      this.activeLoadGen !== playGen &&
      Boolean(deck.audio.src)
    ) {
      this.armLoadWatchdog(
        playGen,
        deck.track?.id ?? this.activeLoadTrackId,
        this.positionSec,
        this.loadTimeoutMs
      );
    }
    await playAudioWithTimeout(deck.audio, 1500);
    if (this.disposed || playGen !== this.loadGeneration) {
      return;
    }
    this.resetEofTracking(this.positionSec);
    this.isPlaying = true;
    if (!isBrowserAudio) {
      this.confirmActiveLoadPlayback(playGen);
      this.isBuffering = false;
    } else if (deck.audio.readyState >= 3 || deck.audio.src.startsWith('blob:')) {
      this.isBuffering = false;
      if (
        !deck.audio.paused &&
        ((Number.isFinite(deck.audio.currentTime) &&
          deck.audio.currentTime >= this.activeLoadStartSec + 0.05) ||
          deck.audio.src.startsWith('blob:'))
      ) {
        this.confirmActiveLoadPlayback(playGen);
      }
    }
    this.emitState();
  }

  public pause(): void {
    this.clearLoadWatchdog();
    ++this.loadGeneration;
    this.activeLoadGen = 0;
    this.activeLoadDeadlineWallMs = 0;
    if (!this.deckA || !this.deckB) return;
    this.positionSec = this.getLivePositionSec();
    this.deckA.audio.pause();
    this.deckB.audio.pause();
    this.isPlaying = false;
    this.isBuffering = false;
    this.cancelIdleAudioSuspend();
    if (
      this.audioCtx &&
      this.audioCtx.state === 'running' &&
      typeof this.audioCtx.suspend === 'function' &&
      typeof setTimeout === 'function'
    ) {
      this.idleSuspendTimer = setTimeout(() => {
        this.idleSuspendTimer = null;
        if (
          !this.isPlaying &&
          !this.isTransitioning &&
          this.audioCtx &&
          this.audioCtx.state === 'running' &&
          typeof this.audioCtx.suspend === 'function'
        ) {
          void this.audioCtx.suspend().catch(() => {});
        }
      }, 8000);
      (this.idleSuspendTimer as { unref?: () => void }).unref?.();
    }
    this.emitState();
  }

  public recoverAfterAppResume(): void {
    this.cancelIdleAudioSuspend();
    this.unlockAudioContext();
    this.lastProgressWallMs = Date.now();
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => undefined);
    }
    if (!this.deckA || !this.deckB) return;
    const deck = this.getDeck(this.activeDeck);
    if (
      this.activeLoadGen === this.loadGeneration &&
      this.activeLoadGen > 0 &&
      !this.activeLoadPlaybackConfirmed &&
      this.activeLoadDeadlineWallMs > 0 &&
      Date.now() >= this.activeLoadDeadlineWallMs
    ) {
      this.handleLoadWatchdogTimeout(this.loadGeneration);
      return;
    }
    if (this.isPlaying && deck.audio.paused && deck.audio.src) {
      try {
        void deck.audio.play()?.catch?.(() => undefined);
      } catch {
        // ignore in mock/jsdom environments
      }
    }
    this.emitState();
  }

  public seek(positionSec: number): void {
    if (this.isTransitioning) {
      this.cancelActiveTransition();
    }
    const safePos = Math.max(0, Math.min(this.durationSec || 3600, positionSec));
    this.positionSec = safePos;
    if (!this.activeLoadPlaybackConfirmed) {
      this.activeLoadStartSec = safePos;
    }
    this.resetEofTracking(safePos);
    if (this.deckA && this.deckB) {
      const deck = this.getDeck(this.activeDeck);
      try {
        const isBrowserAudio = typeof (deck.audio as { readyState?: unknown }).readyState === 'number';
        const realDur =
          Number.isFinite(deck.audio.duration) && deck.audio.duration > 10
            ? deck.audio.duration
            : this.durationSec;
        if (isBrowserAudio && realDur > 10 && safePos >= realDur - 0.8) {
          const clampedEndPos = Math.max(0, realDur - 1.4);
          this.positionSec = clampedEndPos;
          this.resetEofTracking(clampedEndPos);
          deck.audio.currentTime = clampedEndPos;
        } else {
          deck.audio.currentTime = safePos;
        }
      } catch {
        // ignore
      }
    }
    this.emitState();
  }

  private applyLimiterProfile(): void {
    const mode = this.getEffectiveNormalizationMode();
    if (this.normCompressorNode) {
      if (mode === 'off') {
        this.normCompressorNode.threshold.value = 0;
        this.normCompressorNode.knee.value = 0;
        this.normCompressorNode.ratio.value = 1;
        this.normCompressorNode.attack.value = 0.01;
        this.normCompressorNode.release.value = 0.1;
      } else if (mode === 'quiet') {
        this.normCompressorNode.threshold.value = -20;
        this.normCompressorNode.knee.value = 18;
        this.normCompressorNode.ratio.value = 1.5;
        this.normCompressorNode.attack.value = 0.03;
        this.normCompressorNode.release.value = 0.25;
      } else if (mode === 'loud') {
        this.normCompressorNode.threshold.value = -13;
        this.normCompressorNode.knee.value = 12;
        this.normCompressorNode.ratio.value = 3.2;
        this.normCompressorNode.attack.value = 0.015;
        this.normCompressorNode.release.value = 0.2;
      } else {
        this.normCompressorNode.threshold.value = -16;
        this.normCompressorNode.knee.value = 16;
        this.normCompressorNode.ratio.value = 2.2;
        this.normCompressorNode.attack.value = 0.025;
        this.normCompressorNode.release.value = 0.25;
      }
    }
    if (this.normMakeupGainNode) {
      const targetMakeup =
        mode === 'off' ? 1.0 : mode === 'quiet' ? 1.0 : mode === 'loud' ? 1.22 : 1.12;
      setAudioParamSmooth(this.normMakeupGainNode.gain, this.audioCtx, targetMakeup, 0.04);
    }
    if (!this.limiterNode) return;
    if (mode === 'off') {
      // Transparent safety ceiling when normalization is off
      this.limiterNode.threshold.value = -0.3;
      this.limiterNode.knee.value = 0;
      this.limiterNode.ratio.value = 20;
      this.limiterNode.attack.value = 0.001;
      this.limiterNode.release.value = 0.08;
    } else {
      // Spotify-calibrated -1.0 dBFS true-peak brickwall limiter
      this.limiterNode.threshold.value = -1.0;
      this.limiterNode.knee.value = 0;
      this.limiterNode.ratio.value = 20;
      this.limiterNode.attack.value = 0.001;
      this.limiterNode.release.value = mode === 'loud' ? 0.05 : 0.06;
    }
  }

  private isDeckFlacSource(deck: DeckChannelNodes | null): boolean {
    if (!deck) return false;
    const src = deck.audio.src || '';
    if (src.includes('/api/drive-stream/')) return true;
    return deck.id === this.activeDeck && this.activeTrackIsFlac;
  }

  private getDeckNormKey(deck: DeckChannelNodes | null): string {
    const id = deck?.track?.id ?? '';
    if (!id) return '';
    return `${id}::${this.isDeckFlacSource(deck) ? 'flac' : 'std'}`;
  }

  private hasKnownTrackLoudness(deck: DeckChannelNodes | null): boolean {
    const trackId = deck?.track?.id ?? '';
    const normKey = this.getDeckNormKey(deck);
    if (!trackId || !normKey) return false;
    return (
      this.measuredRawDbByTrackId.has(normKey) ||
      this.measuredRawDbByTrackId.has(`${trackId}::std`) ||
      this.measuredRawDbByTrackId.has(`${trackId}::flac`) ||
      this.measuredRawDbByTrackId.has(trackId) ||
      this.hintLoudnessDbByTrackId.has(normKey) ||
      this.hintLoudnessDbByTrackId.has(`${trackId}::std`) ||
      this.hintLoudnessDbByTrackId.has(`${trackId}::flac`) ||
      this.hintLoudnessDbByTrackId.has(trackId)
    );
  }

  private computeDeckTargetDeltaDb(deck: DeckChannelNodes | null): number {
    if (!this.normalizationEnabled || !deck) return 0;
    const trackId = deck.track?.id ?? '';
    const normKey = this.getDeckNormKey(deck);
    const priorDb = -9.5;
    const estRawDb = normKey
      ? this.measuredRawDbByTrackId.get(normKey) ??
        this.measuredRawDbByTrackId.get(`${trackId}::std`) ??
        this.measuredRawDbByTrackId.get(`${trackId}::flac`) ??
        this.measuredRawDbByTrackId.get(trackId) ??
        this.hintLoudnessDbByTrackId.get(normKey) ??
        this.hintLoudnessDbByTrackId.get(`${trackId}::std`) ??
        this.hintLoudnessDbByTrackId.get(`${trackId}::flac`) ??
        this.hintLoudnessDbByTrackId.get(trackId) ??
        priorDb
      : priorDb;
    return Math.max(-16, Math.min(8, this.normalizationTargetDb - estRawDb));
  }

  private computeDeckTargetTrimLinear(deck: DeckChannelNodes | null): number {
    if (!this.normalizationEnabled) return 1.0;
    return Math.pow(10, this.computeDeckTargetDeltaDb(deck) / 20);
  }

  private applyMasterGain(): void {
    const gain = volumeToPerceptualGain(this.volume, this.getEffectiveNormalizationMode());
    if (this.masterGainNode) {
      if (this.audioCtx && typeof this.masterGainNode.gain.setTargetAtTime === 'function') {
        this.masterGainNode.gain.setTargetAtTime(gain, this.audioCtx.currentTime, 0.02);
      } else {
        this.masterGainNode.gain.value = gain;
      }
    }
    const trimLinear = this.normalizationEnabled
      ? Math.pow(10, this.currentAppliedTrimDb / 20)
      : 1.0;
    if (this.deckA && (!this.audioCtx || !this.deckA.sourceNode)) {
      const aGain = this.activeDeck === 'A' ? Math.min(1.0, gain * trimLinear) : 0;
      this.deckA.audio.volume = Math.max(0, Math.min(1, aGain));
    }
    if (this.deckB && (!this.audioCtx || !this.deckB.sourceNode)) {
      const bGain = this.activeDeck === 'B' ? Math.min(1.0, gain * trimLinear) : 0;
      this.deckB.audio.volume = Math.max(0, Math.min(1, bGain));
    }
  }

  private applyActiveTrackNormalization(): void {
    if (!this.deckA || !this.deckB) return;
    const active = this.getDeck(this.activeDeck);
    if (!this.normalizationEnabled) {
      this.currentAppliedTrimDb = 0;
      setAudioParamSmooth(active.trimGainNode?.gain, this.audioCtx, 1.0, 0.08);
      if (!this.audioCtx || !active.sourceNode) {
        this.applyMasterGain();
      }
      return;
    }
    const deltaDb = this.computeDeckTargetDeltaDb(active);
    this.currentAppliedTrimDb = deltaDb;
    const linear = Math.pow(10, deltaDb / 20);
    setAudioParamSmooth(active.trimGainNode?.gain, this.audioCtx, linear, 0.08);
    if (!this.audioCtx || !active.sourceNode) {
      this.applyMasterGain();
    }
  }

  /**
   * Background ITU-R BS.1770 K-weighted integrated loudness meter (for future plays).
   * Never boosts gain upward mid-song (eliminates intro-to-drop volume pumping); only
   * allows at most one gentle downward safety attenuation if an uncached track blasts hot.
   */
  private tickLoudnessLeveler(): void {
    if (
      !this.isPlaying ||
      this.isTransitioning ||
      this.getEffectiveNormalizationMode() === 'off' ||
      !this.preMasterAnalyserNode ||
      !this.deckA ||
      !this.deckB
    ) {
      return;
    }
    const active = this.getDeck(this.activeDeck);
    const trackId = active.track?.id;
    const normKey = this.getDeckNormKey(active);
    if (!trackId || !normKey) return;

    const existing = this.loudnessAccumByTrackId.get(normKey);
    if (existing && existing.blocks.length >= 300) {
      return;
    }
    const isDocHidden =
      (typeof document !== 'undefined' && document.hidden) ||
      Boolean((typeof window !== 'undefined' ? (window as { __pmusicAppBackgrounded?: boolean }).__pmusicAppBackgrounded : false));
    if (isDocHidden && existing && existing.blocks.length >= 24) {
      return;
    }

    let sumSq = 0;
    const pre = this.preMasterAnalyserNode;
    if (typeof pre.getFloatTimeDomainData === 'function') {
      if (this.loudnessTimeDomainBuf.length !== pre.fftSize) {
        this.loudnessTimeDomainBuf = new Float32Array(pre.fftSize);
      }
      pre.getFloatTimeDomainData(this.loudnessTimeDomainBuf);
      for (let i = 0; i < this.loudnessTimeDomainBuf.length; i++) {
        const s = this.loudnessTimeDomainBuf[i]!;
        sumSq += s * s;
      }
      sumSq /= Math.max(1, this.loudnessTimeDomainBuf.length);
    } else if (typeof pre.getByteTimeDomainData === 'function') {
      if (this.loudnessByteBuf.length !== pre.fftSize) {
        this.loudnessByteBuf = new Uint8Array(pre.fftSize);
      }
      pre.getByteTimeDomainData(this.loudnessByteBuf);
      for (let i = 0; i < this.loudnessByteBuf.length; i++) {
        const s = (this.loudnessByteBuf[i]! - 128) / 128;
        sumSq += s * s;
      }
      sumSq /= Math.max(1, this.loudnessByteBuf.length);
    } else {
      return;
    }

    const actualTrimLinear =
      this.audioCtx && active.sourceNode && active.trimGainNode
        ? Math.max(0.05, active.trimGainNode.gain.value || 1)
        : Math.max(0.05, Math.pow(10, this.currentAppliedTrimDb / 20));
    const rms = Math.sqrt(sumSq);
    if (!Number.isFinite(rms)) return;
    const rawRms = rms / actualTrimLinear;
    if (!Number.isFinite(rawRms) || rawRms < 0.015) {
      // Ignore silence / ultra-quiet fade-ins (< -36 dBFS)
      return;
    }
    const rawSq = Math.min(1.0, rawRms * rawRms);

    const acc = existing ?? {
      blocks: [],
      settledDownOnce: false,
      hadKnownOnStart: this.hasKnownTrackLoudness(active),
    };
    acc.blocks.push(rawSq);
    this.loudnessAccumByTrackId.set(normKey, acc);
    if (this.loudnessAccumByTrackId.size > 64) {
      const oldestAcc = this.loudnessAccumByTrackId.keys().next().value;
      if (oldestAcc !== undefined && oldestAcc !== normKey) {
        this.loudnessAccumByTrackId.delete(oldestAcc);
      }
    }

    if (acc.blocks.length >= 16 && (acc.blocks.length === 16 || acc.blocks.length % 4 === 0)) {
      let ungatedSum = 0;
      for (let i = 0; i < acc.blocks.length; i++) {
        ungatedSum += acc.blocks[i]!;
      }
      const ungatedMean = ungatedSum / acc.blocks.length;
      const relGate = ungatedMean * 0.1; // BS.1770 -10 LU relative gate
      let gatedSum = 0;
      let gatedCount = 0;
      for (let i = 0; i < acc.blocks.length; i++) {
        const b = acc.blocks[i]!;
        if (b >= relGate) {
          gatedSum += b;
          gatedCount += 1;
        }
      }
      const finalMean = gatedCount > 0 ? gatedSum / gatedCount : ungatedMean;
      const integratedLufs = Math.max(-32, Math.min(-2, -0.691 + 10 * Math.log10(Math.max(1e-9, finalMean))));
      this.measuredRawDbByTrackId.set(normKey, integratedLufs);
      if (this.measuredRawDbByTrackId.size > 300) {
        const oldest = this.measuredRawDbByTrackId.keys().next().value;
        if (oldest !== undefined) this.measuredRawDbByTrackId.delete(oldest);
      }

      // Strictly anti-pumping: never boost gain up mid-song; allow at most one gentle downward safety attenuation for uncached hot masters
      if (
        this.normalizationEnabled &&
        !acc.hadKnownOnStart &&
        !acc.settledDownOnce &&
        acc.blocks.length >= 20
      ) {
        const desiredDeltaDb = Math.max(-16, Math.min(8, this.normalizationTargetDb - integratedLufs));
        if (desiredDeltaDb < this.currentAppliedTrimDb - 1.5) {
          acc.settledDownOnce = true;
          this.currentAppliedTrimDb = desiredDeltaDb;
          const desiredLinear = Math.pow(10, desiredDeltaDb / 20);
          setAudioParamSmooth(active.trimGainNode?.gain, this.audioCtx, desiredLinear, 1.2);
          if (!this.audioCtx || !active.sourceNode) {
            this.applyMasterGain();
          }
        }
      }
      this.persistCachedTrackLoudnessThrottled();
    }
  }

  public setTrackMeasuredLoudness(
    trackId: string,
    loudnessLufs: number,
    opts?: { isFlac?: boolean; applyImmediatelyIfEarly?: boolean }
  ): void {
    if (!trackId || typeof loudnessLufs !== 'number' || !Number.isFinite(loudnessLufs)) return;
    const clamped = Math.max(-32, Math.min(-2, Number(loudnessLufs.toFixed(2))));
    const key = `${trackId}::${opts?.isFlac ? 'flac' : 'std'}`;
    this.hintLoudnessDbByTrackId.set(key, clamped);
    if (this.hintLoudnessDbByTrackId.size > 400) {
      const oldestHint = this.hintLoudnessDbByTrackId.keys().next().value;
      if (oldestHint !== undefined) this.hintLoudnessDbByTrackId.delete(oldestHint);
    }
    this.measuredRawDbByTrackId.set(key, clamped);
    this.persistCachedTrackLoudnessThrottled();

    const active = this.deckA && this.deckB ? this.getDeck(this.activeDeck) : null;
    if (
      active?.track?.id === trackId &&
      opts?.applyImmediatelyIfEarly !== false &&
      this.getLivePositionSec() < 1.5
    ) {
      this.applyActiveTrackNormalization();
    }
  }

  public setVolume(volume01: number): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(volume01) ? volume01 : 0.85));
    this.volume = clamped;
    this.applyMasterGain();
    this.emitState();
  }

  public setBalance(pan: number): void {
    const clamped = Math.max(-1, Math.min(1, Number.isFinite(pan) ? pan : 0));
    this.stereoBalance = clamped;
    setAudioParamSmooth(this.stereoPannerNode?.pan, this.audioCtx, clamped, 0.02);
  }

  public setMonoAudio(enabled: boolean): void {
    this.monoAudio = Boolean(enabled);
    if (this.masterGainNode) {
      try {
        if (this.monoAudio) {
          this.masterGainNode.channelCountMode = 'explicit';
          this.masterGainNode.channelCount = 1;
        } else {
          this.masterGainNode.channelCountMode = 'max';
          this.masterGainNode.channelCount = 2;
        }
      } catch {
        // ignore in mock DOM
      }
    }
  }

  public setPlaybackRate(rate: number, preservesPitch = this.preservesPitch): void {
    const clamped = Math.max(0.5, Math.min(2.0, Number.isFinite(rate) ? rate : 1.0));
    this.playbackRate = clamped;
    this.preservesPitch = preservesPitch;
    for (const deck of [this.deckA, this.deckB]) {
      if (!deck) continue;
      setPlaybackRateIfChanged(deck.audio, clamped);
      setPreservesPitchIfChanged(deck.audio, preservesPitch);
    }
  }

  public setNormalization(
    enabled: boolean,
    targetDb = -14,
    trackLoudnessDb?: number,
    opts?: { isFlac?: boolean }
  ): void {
    this.normalizationEnabled = Boolean(enabled);
    this.normalizationTargetDb = Math.max(-24, Math.min(-6, targetDb));
    this.normalizationMode = targetDbToNormalizationMode(this.normalizationTargetDb);
    if (typeof opts?.isFlac === 'boolean') {
      this.activeTrackIsFlac = opts.isFlac;
    }
    const active = this.deckA && this.deckB ? this.getDeck(this.activeDeck) : null;
    const activeIsFlac = Boolean(
      opts?.isFlac ?? (active ? this.isDeckFlacSource(active) : this.activeTrackIsFlac)
    );
    if (
      typeof trackLoudnessDb === 'number' &&
      Number.isFinite(trackLoudnessDb) &&
      active?.track?.id
    ) {
      const hintKey = `${active.track.id}::${activeIsFlac ? 'flac' : 'std'}`;
      this.hintLoudnessDbByTrackId.set(hintKey, Math.max(-32, Math.min(-2, trackLoudnessDb)));
    }
    this.applyLimiterProfile();
    this.applyMasterGain();
    this.applyActiveTrackNormalization();
  }

  public setUserEq(config: UserEqConfig): void {
    this.userEqConfig = {
      enabled: config.enabled,
      preset: config.preset,
      bandsDb: [
        clampEqGainDb(config.bandsDb[0]),
        clampEqGainDb(config.bandsDb[1]),
        clampEqGainDb(config.bandsDb[2]),
        clampEqGainDb(config.bandsDb[3]),
        clampEqGainDb(config.bandsDb[4]),
      ],
    };
    for (let i = 0; i < this.userEqNodes.length; i++) {
      const node = this.userEqNodes[i]!;
      node.gain.value = this.userEqConfig.enabled ? (this.userEqConfig.bandsDb[i] ?? 0) : 0;
    }
  }

  public setSafeCrossfade(config: SafeCrossfadeConfig): void {
    const durationSec = Math.max(0, Math.min(12, Number.isFinite(config.durationSec) ? config.durationSec : 4));
    this.safeCrossfadeConfig = {
      // Mutually exclusive: DJ Mode takes precedence
      enabled: this.djModeConfig.enabled ? false : config.enabled,
      durationSec,
    };
  }

  public setDjMode(config: DjModeConfig): void {
    this.djModeConfig = {
      ...config,
      enabledTransitions: {
        eq_swap: config.enabledTransitions?.eq_swap ?? true,
        filter_sweep: config.enabledTransitions?.filter_sweep ?? true,
        echo_out: config.enabledTransitions?.echo_out ?? true,
        vocal_over_beat: config.enabledTransitions?.vocal_over_beat ?? true,
        instrumental_bed: config.enabledTransitions?.instrumental_bed ?? true,
        loop_build: config.enabledTransitions?.loop_build ?? true,
      },
    };
    if (config.enabled) {
      this.safeCrossfadeConfig = {
        ...this.safeCrossfadeConfig,
        enabled: false,
      };
    } else {
      this.playbackRate = 1.0;
      if (this.isTransitioning) {
        this.cancelActiveTransition();
      } else if (this.deckA && this.deckB) {
        const active = this.getDeck(this.activeDeck);
        const inactive = this.getDeck(this.getInactiveDeckId());
        inactive.audio.pause();
        this.resetDeckDsp(inactive, 0);
        this.resetDeckDsp(active, 1.0);
        this.emitState();
      }
    }
  }

  public async executeTransition(
    plan: DeckTransitionPlan,
    onAudioFadeStart?: (effectiveDurationSec: number) => void
  ): Promise<void> {
    await this.init();
    this.clearLoadWatchdog();
    this.activeLoadPlaybackConfirmed = true;
    if (this.isTransitioning) {
      this.cancelActiveTransition();
    }

    const outgoingId = this.activeDeck;
    const incomingId = this.getInactiveDeckId();
    const outgoing = this.getDeck(outgoingId);
    const incoming = this.getDeck(incomingId);

    this.isTransitioning = true;
    this.incomingStartedPlaying = false;
    this.activeTransitionType = plan.transitionType;
    this.transitionProgress01 = 0;

    try {
      const startRate = this.djModeConfig.tempoMatching
        ? Math.max(0.94, Math.min(1.06, plan.choreography?.inTempoStartRate ?? plan.tempoNudgeRate))
        : 1.0;
      const outTargetRate = this.djModeConfig.tempoMatching
        ? Math.max(0.94, Math.min(1.06, plan.choreography?.outTempoTargetRate ?? 1.0))
        : 1.0;
      // Reset incoming DSP cleanly before fading in (paused/silent incoming deck only; never touch live outgoing preservesPitch unless DJ tempo matching is active)
      this.resetDeckDsp(incoming, 0);
      setPlaybackRateIfChanged(incoming.audio, startRate);
      setPreservesPitchIfChanged(incoming.audio, this.preservesPitch);
      if (this.djModeConfig.tempoMatching && Math.abs(outTargetRate - 1.0) > 0.002) {
        setPreservesPitchIfChanged(outgoing.audio, true);
      }

      const ch = plan.choreography;
      const incomingTrimLinear = ch
        ? Math.pow(10, Math.max(-5, Math.min(5, ch.loudnessTrimDb)) / 20)
        : 1.0;

      setAudioParamSmooth(incoming.trimGainNode?.gain, this.audioCtx, incomingTrimLinear, 0.01);
      if (ch?.stemAutomation) {
        setAudioParamSmooth(incoming.lowEqNode?.gain, this.audioCtx, ch.stemAutomation.outLowCutDb, 0.01);
        setAudioParamSmooth(incoming.midEqNode?.gain, this.audioCtx, ch.stemAutomation.inMidHoldDb, 0.01);
        if (incoming.sweepFilterNode && ch.inFilterLayer?.enabled && ch.inFilterLayer.startHz < 11000) {
          setFilterTypeSafe(
            incoming.sweepFilterNode,
            this.audioCtx,
            ch.inFilterLayer.type,
            ch.inFilterLayer.startHz,
            ch.inFilterLayer.q
          );
        }
      } else if (ch) {
        setAudioParamSmooth(incoming.lowEqNode?.gain, this.audioCtx, -24, 0.01);
        setAudioParamSmooth(incoming.midEqNode?.gain, this.audioCtx, ch.incomingVocalHoldDb, 0.01);
        if (incoming.sweepFilterNode && ch.inLowPassStartHz < 11000) {
          setFilterTypeSafe(
            incoming.sweepFilterNode,
            this.audioCtx,
            'lowpass',
            ch.inLowPassStartHz,
            1.2
          );
        }
      } else if (!plan.isPlainCrossfade && plan.transitionType === 'eq_swap') {
        // Club Drum-Safe EQ Swap on incoming deck: tame lows & bright hats first, blend mids cleanly
        setAudioParamSmooth(incoming.lowEqNode?.gain, this.audioCtx, -30, 0.01);
        setAudioParamSmooth(incoming.midEqNode?.frequency, this.audioCtx, 1200, 0.01);
        setAudioParamSmooth(incoming.midEqNode?.Q, this.audioCtx, 0.78, 0.01);
        setAudioParamSmooth(incoming.midEqNode?.gain, this.audioCtx, -2.0, 0.01);
        setAudioParamSmooth(incoming.highEqNode?.gain, this.audioCtx, -9.0, 0.01);
        setFilterTypeSafe(incoming.sweepFilterNode, this.audioCtx, 'highpass', 300, 0.75);
      } else if (!plan.isPlainCrossfade && plan.transitionType === 'filter_sweep' && incoming.sweepFilterNode) {
        setFilterTypeSafe(incoming.sweepFilterNode, this.audioCtx, 'lowpass', 260, 1.25);
      }

      await waitForAudioReady(incoming.audio, Math.max(0, plan.cueInSec), 4200);
      if (!this.isTransitioning) return;

      const ensureIncomingPlaying = () => {
        if (!incoming.audio.paused) return;
        try {
          const p = incoming.audio.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => {});
          }
        } catch {
          // ignore in headless tests
        }
      };

      this.unlockAudioContext();
      await playAudioWithTimeout(incoming.audio, 1200);
      if (!this.isTransitioning) return;
      this.incomingStartedPlaying = true;
      if (incoming.audio.paused) {
        incoming.audio.addEventListener?.('canplay', ensureIncomingPlaying, { once: true });
      }

      const outDur =
        Number.isFinite(outgoing.audio.duration) && outgoing.audio.duration > 10
          ? outgoing.audio.duration
          : this.durationSec;
      const outPos =
        Number.isFinite(outgoing.audio.currentTime) && outgoing.audio.currentTime > 0
          ? outgoing.audio.currentTime
          : this.positionSec;
      const outRemainingSec =
        outDur > 10 && outPos > 0
          ? Math.max(1.2, outDur - outPos + 0.6)
          : plan.transitionDurationSec;
      const effectiveTransSec = Math.max(
        1.2,
        Math.min(plan.transitionDurationSec, outRemainingSec)
      );
      try {
        onAudioFadeStart?.(effectiveTransSec);
      } catch {
        // ignore UI callback errors
      }

      const totalMs = Math.max(250, Math.min(14_000, Math.round(effectiveTransSec * 1000)));
      const estFromBpm = Math.max(
        65,
        Math.min(175, (240 * plan.transitionBars) / Math.max(2, plan.transitionDurationSec))
      );
      const beatSub =
        ch?.loopLayer?.enabled
          ? ch.loopLayer.subdivision
          : plan.transitionType === 'loop_build'
            ? (ch?.loopSubdivision ?? 0.25)
            : plan.echoSubdivision === 0.75
              ? 0.75
              : 0.5;
      const beatDelaySec = Math.max(
        0.10,
        Math.min(0.85, (60 / estFromBpm) * beatSub)
      );

      if (outgoing.delayNode) {
        outgoing.delayNode.delayTime.value = beatDelaySec;
      }
      if (outgoing.delayBandpassNode && ch?.echoLayer?.bandpassHz) {
        outgoing.delayBandpassNode.frequency.value = ch.echoLayer.bandpassHz;
      }

      // Snap outgoing filter cleanly to transparent 20 Hz highpass before the curve starts so there is zero start glitch
      if (!ch && !plan.isPlainCrossfade && plan.transitionType === 'eq_swap') {
        setAudioParamSmooth(outgoing.midEqNode?.frequency, this.audioCtx, 1200, 0.01);
        setAudioParamSmooth(outgoing.midEqNode?.Q, this.audioCtx, 0.78, 0.01);
        setFilterTypeSafe(outgoing.sweepFilterNode, this.audioCtx, 'highpass', 20, 0.707);
      }

      // Schedule pure Safe Crossfade directly on the Web Audio render thread via setValueCurveAtTime
      // so mobile main-thread jitter can never cause crackling or stepped ramps.
      let hardwareGainCurveActive = false;
      if (
        !ch &&
        plan.isPlainCrossfade &&
        this.audioCtx &&
        typeof outgoing.gainNode?.gain?.setValueCurveAtTime === 'function' &&
        typeof incoming.gainNode?.gain?.setValueCurveAtTime === 'function'
      ) {
        try {
          const steps = 64;
          const outCurve = new Float32Array(steps + 1);
          const inCurve = new Float32Array(steps + 1);
          const rawOutVal = outgoing.gainNode.gain.value;
          const outStart = Math.max(0.05, Math.min(1, Number.isFinite(rawOutVal) ? rawOutVal : 1));
          for (let i = 0; i <= steps; i++) {
            const p = i / steps;
            let og = outStart * Math.cos(p * 0.5 * Math.PI);
            let ig = Math.sin(p * 0.5 * Math.PI);
            const powerSum = Math.hypot(og, ig);
            if (powerSum > 1.0) {
              og /= powerSum;
              ig /= powerSum;
            }
            const linearSum = og + ig;
            if (linearSum > 1.04) {
              const atten = 1.04 / linearSum;
              og *= atten;
              ig *= atten;
            }
            outCurve[i] = Math.max(0, og);
            inCurve[i] = Math.max(0, ig);
          }
          const t0 = this.audioCtx.currentTime + 0.015;
          const durSec = Math.max(0.15, totalMs / 1000);
          for (const [param, startVal, curve] of [
            [outgoing.gainNode.gain, outCurve[0]!, outCurve],
            [incoming.gainNode.gain, inCurve[0]!, inCurve],
          ] as const) {
            const holdFn = (param as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam })
              .cancelAndHoldAtTime;
            if (typeof holdFn === 'function') {
              holdFn.call(param, t0);
            } else {
              param.cancelScheduledValues?.(t0);
            }
            param.setValueAtTime?.(startVal, t0);
            param.setValueCurveAtTime(curve, t0, durSec);
          }
          hardwareGainCurveActive = true;
        } catch {
          hardwareGainCurveActive = false;
        }
      }

      let lastEmitMs = 0;
      let emittedMidpoint = false;
      const applyCurve = (pRaw: number) => {
        const p = Math.max(0, Math.min(1, pRaw));
        this.transitionProgress01 = Number(p.toFixed(3));

        let outGain = Math.cos(p * 0.5 * Math.PI);
        let inGain = Math.sin(p * 0.5 * Math.PI);

        if (ch?.stemAutomation) {
          const sa = ch.stemAutomation;
          const swapStart = Math.max(0.14, sa.bassSwapPoint01 - sa.bassSwapWidth01 * 0.5);
          const swapEnd = Math.min(0.88, sa.bassSwapPoint01 + sa.bassSwapWidth01 * 0.5);
          const swapU =
            p <= swapStart
              ? 0
              : p >= swapEnd
                ? 1
                : (p - swapStart) / Math.max(0.05, swapEnd - swapStart);

          // 1. Independent Bass / Vocal / High Stem Curves
          setAudioParamSmooth(outgoing.lowEqNode?.gain, this.audioCtx, sa.outLowCutDb * swapU);
          setAudioParamSmooth(incoming.lowEqNode?.gain, this.audioCtx, sa.outLowCutDb * (1 - swapU));

          const hiLeadEnd = Math.max(0.2, 0.66 - sa.inHighLead01 * 0.5);
          const hiInU = Math.min(1, p / hiLeadEnd);
          const hiOutU = p < sa.outHighFade01 ? 0 : Math.min(1, (p - sa.outHighFade01) / (1 - sa.outHighFade01));
          setAudioParamSmooth(incoming.highEqNode?.gain, this.audioCtx, -5.5 * (1 - hiInU));
          setAudioParamSmooth(outgoing.highEqNode?.gain, this.audioCtx, -8 * Math.pow(hiOutU, 1.35));

          const midCarveFactor =
            ch.techniqueMode === 'vocal_over_beat'
              ? (p < 0.52 ? 0 : Math.min(1, (p - 0.52) / 0.42))
              : Math.sin(Math.min(1, p / 0.85) * Math.PI * 0.72);
          setAudioParamSmooth(outgoing.midEqNode?.gain, this.audioCtx, sa.outMidCarveDb * midCarveFactor);

          const inMidOpenU =
            ch.techniqueMode === 'vocal_over_beat'
              ? Math.max(0, (p - 0.48) / 0.42)
              : Math.max(0, (p - swapStart) / Math.max(0.15, 1 - swapStart));
          setAudioParamSmooth(
            incoming.midEqNode?.gain,
            this.audioCtx,
            sa.inMidHoldDb * (1 - Math.min(1, inMidOpenU))
          );

          // 2. Simultaneous Sweeping Resonant Filters (HPF outgoing + LPF incoming)
          if (outgoing.sweepFilterNode && ch.outFilterLayer?.enabled) {
            const fl = ch.outFilterLayer;
            const fu = p <= fl.start01 ? 0 : p >= fl.end01 ? 1 : (p - fl.start01) / Math.max(0.05, fl.end01 - fl.start01);
            setFilterTypeSafe(
              outgoing.sweepFilterNode,
              this.audioCtx,
              fl.type,
              fl.type === 'highpass' ? Math.max(20, fl.startHz) : 20000,
              fl.q
            );
            outgoing.sweepFilterNode.Q.value = fl.q;
            const freq = Math.max(25, fl.startHz) * Math.pow(Math.max(40, fl.endHz) / Math.max(25, fl.startHz), Math.pow(fu, 1.2));
            setAudioParamSmooth(outgoing.sweepFilterNode.frequency, this.audioCtx, freq);
          }
          if (incoming.sweepFilterNode && ch.inFilterLayer?.enabled) {
            const fl = ch.inFilterLayer;
            const fu = p <= fl.start01 ? 0 : p >= fl.end01 ? 1 : (p - fl.start01) / Math.max(0.05, fl.end01 - fl.start01);
            setFilterTypeSafe(
              incoming.sweepFilterNode,
              this.audioCtx,
              fl.type,
              fl.type === 'lowpass' ? Math.max(120, fl.startHz) : 20,
              fl.q
            );
            incoming.sweepFilterNode.Q.value = fl.q;
            const freq = Math.max(120, fl.startHz) * Math.pow(Math.max(200, fl.endHz) / Math.max(120, fl.startHz), fu);
            setAudioParamSmooth(incoming.sweepFilterNode.frequency, this.audioCtx, freq);
          }

          // 3. Simultaneous Beat-Locked Phrase Loop + Dub Echo Tail (feedback strictly <= 0.78)
          let combinedSend = 0;
          let combinedFb = 0;
          if (ch.loopLayer?.enabled) {
            const ll = ch.loopLayer;
            if (p >= ll.start01 && p <= ll.end01) {
              const lu = (p - ll.start01) / Math.max(0.05, ll.end01 - ll.start01);
              combinedSend = Math.max(combinedSend, 0.22 + lu * 0.42);
              combinedFb = Math.max(combinedFb, 0.44 + lu * 0.28);
              if (outgoing.delayNode && ll.tightenToHalf) {
                const subNow = lu > 0.6 ? ll.subdivision * 0.5 : ll.subdivision;
                const dSec = Math.max(0.08, Math.min(0.85, (60 / estFromBpm) * subNow));
                setAudioParamSmooth(outgoing.delayNode.delayTime, this.audioCtx, dSec, 0.02);
              }
            } else if (p > ll.end01) {
              const tailU = Math.min(1, (p - ll.end01) / 0.25);
              combinedSend = Math.max(combinedSend, 0.5 * (1 - tailU));
              combinedFb = Math.max(combinedFb, 0.65 * (1 - tailU));
            }
          }
          if (ch.echoLayer?.enabled) {
            const el = ch.echoLayer;
            if (p >= el.start01) {
              const eu = Math.min(1, (p - el.start01) / Math.max(0.1, el.end01 - el.start01));
              const sendEnv = eu < 0.45 ? (eu / 0.45) * el.peakSend : Math.max(0, el.peakSend * (1 - (eu - 0.45) / 0.55));
              const fbEnv = Math.min(0.75, el.peakFeedback * (1 - Math.max(0, eu - 0.5) / 0.5));
              combinedSend = Math.max(combinedSend, sendEnv);
              combinedFb = Math.max(combinedFb, fbEnv);
            }
          }
          setAudioParamSmooth(outgoing.delaySendNode?.gain, this.audioCtx, Math.min(0.68, combinedSend), 0.025);
          setAudioParamSmooth(outgoing.delayFeedbackNode?.gain, this.audioCtx, Math.min(0.76, combinedFb), 0.025);

          // 4. Organic Gain Sculpting
          if (ch.techniqueMode === 'dub_echo') {
            outGain = p < 0.62 ? Math.cos((p / 0.62) * 0.5 * Math.PI) : 0;
            inGain = p < 0.2 ? 0 : Math.min(1, Math.sin(Math.min(1, (p - 0.2) / 0.52) * 0.5 * Math.PI));
          } else if (ch.techniqueMode === 'loop_build') {
            const buildU = Math.min(1, p / 0.68);
            outGain = p < 0.68 ? 1 - buildU * 0.22 : 0.78 * Math.max(0, 1 - (p - 0.68) / 0.16);
            inGain = p < 0.4 ? Math.sin((p / 0.4) * 0.5 * Math.PI) * 0.65 : p < 0.68 ? 0.65 + ((p - 0.4) / 0.28) * 0.35 : 1.0;
          } else {
            outGain = p < 0.58 ? 1 - 0.16 * (p / 0.58) : 0.84 * Math.cos(((p - 0.58) / 0.42) * 0.5 * Math.PI);
            inGain = p < 0.5 ? Math.sin((p / 0.5) * 0.5 * Math.PI) * 0.93 : 0.93 + 0.07 * ((p - 0.5) / 0.5);
          }

          // 5. Bidirectional BPM Ramp Matching
          if (this.djModeConfig.tempoMatching) {
            if (Math.abs(outTargetRate - 1.0) > 0.002) {
              const ramp = Math.min(1, p / 0.75);
              setPlaybackRateIfChanged(
                outgoing.audio,
                Number((1.0 + (outTargetRate - 1.0) * ramp).toFixed(3))
              );
            }
            if (Math.abs(startRate - 1.0) > 0.002) {
              const glide = p <= 0.46 ? 0 : Math.min(1, (p - 0.46) / 0.54);
              setPlaybackRateIfChanged(
                incoming.audio,
                Number((startRate + (1.0 - startRate) * glide).toFixed(3))
              );
            }
          }
        } else if (ch && ch.techniqueMode === 'vocal_over_beat') {
          // Outgoing vocal floats clean while outgoing bass cuts early and incoming beat takes over
          const outLowDrop = Math.min(1, p / 0.3);
          const inLowRise = p < 0.16 ? 0 : Math.min(1, (p - 0.16) / 0.22);
          const inMidRelease = p < 0.5 ? 0 : Math.min(1, (p - 0.5) / 0.36);

          setAudioParamSmooth(outgoing.lowEqNode?.gain, this.audioCtx, -24 * outLowDrop);
          setAudioParamSmooth(incoming.lowEqNode?.gain, this.audioCtx, -24 * (1 - inLowRise));
          setAudioParamSmooth(
            outgoing.midEqNode?.gain,
            this.audioCtx,
            p < 0.55 ? 1.5 : 1.5 - ((p - 0.55) / 0.45) * 14
          );
          setAudioParamSmooth(
            incoming.midEqNode?.gain,
            this.audioCtx,
            ch.incomingVocalHoldDb * (1 - inMidRelease)
          );
          setAudioParamSmooth(incoming.highEqNode?.gain, this.audioCtx, -4 * (1 - Math.min(1, p / 0.35)));
          if (outgoing.sweepFilterNode) {
            outgoing.sweepFilterNode.type = 'highpass';
            outgoing.sweepFilterNode.Q.value = 0.85;
            setAudioParamSmooth(outgoing.sweepFilterNode.frequency, this.audioCtx, 180 + p * 650);
          }
          const sendCurve = p < 0.48 ? 0 : p < 0.78 ? ((p - 0.48) / 0.3) * 0.46 : Math.max(0, 0.46 * (1 - (p - 0.78) / 0.22));
          setAudioParamSmooth(outgoing.delaySendNode?.gain, this.audioCtx, sendCurve, 0.025);
          setAudioParamSmooth(outgoing.delayFeedbackNode?.gain, this.audioCtx, 0.5, 0.025);

          outGain = p < 0.62 ? 0.94 - p * 0.12 : 0.86 * Math.cos(((p - 0.62) / 0.38) * 0.5 * Math.PI);
          inGain = p < 0.35 ? Math.sin((p / 0.35) * 0.5 * Math.PI) * 0.94 : 0.94 + 0.06 * ((p - 0.35) / 0.65);
        } else if (ch && ch.techniqueMode === 'instrumental_bed') {
          // Carve outgoing vocals deeply to leave instrumental groove while incoming vocal glides in cleanly
          const carveU = Math.min(1, p / 0.25);
          const swapStart = 0.5;
          const swapEnd = 0.76;
          const swapU = p <= swapStart ? 0 : p >= swapEnd ? 1 : (p - swapStart) / (swapEnd - swapStart);

          setAudioParamSmooth(outgoing.midEqNode?.gain, this.audioCtx, -18.5 * carveU);
          setAudioParamSmooth(incoming.midEqNode?.gain, this.audioCtx, -2 * (1 - Math.min(1, p / 0.32)));
          setAudioParamSmooth(outgoing.lowEqNode?.gain, this.audioCtx, -24 * swapU);
          setAudioParamSmooth(incoming.lowEqNode?.gain, this.audioCtx, -24 * (1 - swapU));
          setAudioParamSmooth(outgoing.highEqNode?.gain, this.audioCtx, -6 * Math.pow(p, 1.3));
          setAudioParamSmooth(incoming.highEqNode?.gain, this.audioCtx, -5 * (1 - Math.min(1, p / 0.45)));

          outGain = p < 0.64 ? 0.96 - p * 0.14 : 0.87 * Math.cos(((p - 0.64) / 0.36) * 0.5 * Math.PI);
          inGain = p < 0.3 ? Math.sin((p / 0.3) * 0.5 * Math.PI) * 0.92 : 0.92 + 0.08 * ((p - 0.3) / 0.7);
        } else if (ch && ch.techniqueMode === 'loop_build') {
          // Tight rhythmic loop repeat + resonant HPF build into crisp incoming drop
          const buildU = Math.min(1, p / 0.68);
          if (outgoing.sweepFilterNode) {
            outgoing.sweepFilterNode.type = 'highpass';
            outgoing.sweepFilterNode.Q.value = 2.3;
            const hpFreq = 90 * Math.pow(2400 / 90, Math.pow(buildU, 1.2));
            setAudioParamSmooth(outgoing.sweepFilterNode.frequency, this.audioCtx, hpFreq);
          }
          setAudioParamSmooth(outgoing.lowEqNode?.gain, this.audioCtx, -24 * Math.min(1, p / 0.5));
          setAudioParamSmooth(incoming.lowEqNode?.gain, this.audioCtx, p < 0.66 ? -24 : 0, 0.02);

          const loopSend = p < 0.66 ? 0.18 + buildU * 0.46 : Math.max(0, 0.64 * (1 - (p - 0.66) / 0.25));
          const loopFb = p < 0.66 ? 0.42 + buildU * 0.31 : Math.max(0, 0.72 * (1 - (p - 0.66) / 0.34));
          setAudioParamSmooth(outgoing.delaySendNode?.gain, this.audioCtx, loopSend, 0.02);
          setAudioParamSmooth(outgoing.delayFeedbackNode?.gain, this.audioCtx, Math.min(0.75, loopFb), 0.02);

          outGain = p < 0.68 ? 1 - buildU * 0.22 : 0.78 * Math.max(0, 1 - (p - 0.68) / 0.16);
          inGain = p < 0.4 ? Math.sin((p / 0.4) * 0.5 * Math.PI) * 0.65 : p < 0.68 ? 0.65 + ((p - 0.4) / 0.28) * 0.35 : 1.0;
        } else if (ch) {
          // Continuous adaptive 3-stem DJ sculpting tailored specifically for this song pair
          const swapStart = Math.max(0.15, ch.bassSwapPoint01 - ch.bassSwapWidth01 * 0.5);
          const swapEnd = Math.min(0.88, ch.bassSwapPoint01 + ch.bassSwapWidth01 * 0.5);
          const swapU =
            p <= swapStart
              ? 0
              : p >= swapEnd
                ? 1
                : (p - swapStart) / Math.max(0.05, swapEnd - swapStart);

          // Low-stem swap (sub-bass / kick clean handover with zero phase mud)
          setAudioParamSmooth(outgoing.lowEqNode?.gain, this.audioCtx, -24 * swapU);
          setAudioParamSmooth(incoming.lowEqNode?.gain, this.audioCtx, -24 * (1 - swapU));

          // High-stem percussion / hi-hat entry
          const hiLeadU = Math.min(1, p / Math.max(0.2, 0.65 - ch.highStemLead01 * 0.5));
          setAudioParamSmooth(incoming.highEqNode?.gain, this.audioCtx, -6 * (1 - hiLeadU));
          setAudioParamSmooth(outgoing.highEqNode?.gain, this.audioCtx, -8 * Math.pow(p, 1.4));

          // Mid vocal-pocket sculpting (carves outgoing vocal presence while lifting incoming lead after bass swap)
          const midCarveFactor = Math.sin(Math.min(1, p / 0.85) * Math.PI * 0.7);
          setAudioParamSmooth(
            outgoing.midEqNode?.gain,
            this.audioCtx,
            ch.vocalCarveDb * midCarveFactor
          );
          const inVocalOpen = p < swapStart ? 0 : Math.min(1, (p - swapStart) / (1 - swapStart));
          setAudioParamSmooth(
            incoming.midEqNode?.gain,
            this.audioCtx,
            ch.incomingVocalHoldDb * (1 - inVocalOpen)
          );

          // Filter choreography
          if (outgoing.sweepFilterNode && ch.outHighPassPeakHz > 80) {
            outgoing.sweepFilterNode.type = 'highpass';
            outgoing.sweepFilterNode.Q.value = plan.transitionType === 'filter_sweep' ? 1.45 : 0.9;
            const hpFreq = 32 * Math.pow(ch.outHighPassPeakHz / 32, Math.pow(p, 1.25));
            setAudioParamSmooth(outgoing.sweepFilterNode.frequency, this.audioCtx, hpFreq);
          }
          if (incoming.sweepFilterNode && ch.inLowPassStartHz < 11000) {
            incoming.sweepFilterNode.type = 'lowpass';
            incoming.sweepFilterNode.Q.value = 1.2;
            const lpRatio = Math.min(1, p / 0.78);
            const lpFreq =
              ch.inLowPassStartHz * Math.pow(20000 / Math.max(120, ch.inLowPassStartHz), lpRatio);
            setAudioParamSmooth(incoming.sweepFilterNode.frequency, this.audioCtx, lpFreq);
          }

          // Bandpassed BPM dub echo send (strictly <= 0.78 feedback)
          if (plan.transitionType === 'echo_out' || ch.vocalClashAvoided) {
            const sendCurve = p < 0.45 ? (p / 0.45) * ch.echoSendPeak : Math.max(0, ch.echoSendPeak * (1 - (p - 0.45) / 0.35));
            const fbCurve = Math.min(0.75, ch.echoFeedbackPeak * (1 - Math.max(0, p - 0.5) / 0.5));
            setAudioParamSmooth(outgoing.delaySendNode?.gain, this.audioCtx, sendCurve, 0.025);
            setAudioParamSmooth(outgoing.delayFeedbackNode?.gain, this.audioCtx, fbCurve, 0.025);
          }

          // Gain curve adapts smoothly between harmonic club blend vs crisp echo-out cut
          if (plan.transitionType === 'echo_out') {
            outGain = p < 0.62 ? Math.cos((p / 0.62) * 0.5 * Math.PI) : 0;
            inGain = p < 0.2 ? 0 : Math.min(1, Math.sin(Math.min(1, (p - 0.2) / 0.52) * 0.5 * Math.PI));
          } else {
            outGain = p < 0.55 ? 1 - 0.18 * (p / 0.55) : 0.82 * Math.cos(((p - 0.55) / 0.45) * 0.5 * Math.PI);
            inGain = p < 0.55 ? Math.sin((p / 0.55) * 0.5 * Math.PI) * 0.92 : 0.92 + 0.08 * ((p - 0.55) / 0.45);
          }
        } else if (!plan.isPlainCrossfade && plan.transitionType === 'eq_swap') {
          // Drum-Safe Club EQ Swap:
          // Phase 1 (0–40%): Kick-free & hat-tamed incoming entry over outgoing groove.
          // Phase 2 (40–60%): Smooth S-curve bass & drum handover centered at p = 0.50.
          // Phase 3 (60–100%): Incoming at full weight while outgoing dissolves high-passed with subtle echo tail.
          if (p < 0.4) {
            const u = p / 0.4;
            const carveU = Math.min(1, p / 0.3);
            const hpPrepU = p < 0.24 ? 0 : (p - 0.24) / 0.16;

            outGain = 1.0 - 0.16 * u;
            inGain = Math.sin(u * 0.5 * Math.PI) * 0.84;

            setAudioParamSmooth(outgoing.lowEqNode?.gain, this.audioCtx, -8 * hpPrepU);
            setAudioParamSmooth(outgoing.midEqNode?.gain, this.audioCtx, -10 * carveU);
            setAudioParamSmooth(outgoing.highEqNode?.gain, this.audioCtx, -6 * carveU);
            if (outgoing.sweepFilterNode) {
              setFilterTypeSafe(outgoing.sweepFilterNode, this.audioCtx, 'highpass', 20, 0.75);
              outgoing.sweepFilterNode.Q.value = 0.75;
              setAudioParamSmooth(outgoing.sweepFilterNode.frequency, this.audioCtx, 20 + hpPrepU * 110);
            }

            setAudioParamSmooth(incoming.lowEqNode?.gain, this.audioCtx, -30);
            setAudioParamSmooth(incoming.midEqNode?.gain, this.audioCtx, -2.0 + 3.5 * u);
            setAudioParamSmooth(incoming.highEqNode?.gain, this.audioCtx, -9.0 + 6.0 * u);
            if (incoming.sweepFilterNode) {
              setFilterTypeSafe(incoming.sweepFilterNode, this.audioCtx, 'highpass', 300, 0.75);
              setAudioParamSmooth(incoming.sweepFilterNode.frequency, this.audioCtx, 300);
            }
          } else if (p < 0.6) {
            const u = (p - 0.4) / 0.2;
            const s = 0.5 - 0.5 * Math.cos(Math.PI * u);
            outGain = 0.84 - 0.34 * s;
            inGain = 0.84 + 0.16 * s;

            setAudioParamSmooth(outgoing.lowEqNode?.gain, this.audioCtx, -8 - 22 * s);
            setAudioParamSmooth(outgoing.midEqNode?.gain, this.audioCtx, -10 - 4 * s);
            setAudioParamSmooth(outgoing.highEqNode?.gain, this.audioCtx, -6 - 6 * s);
            if (outgoing.sweepFilterNode) {
              setFilterTypeSafe(outgoing.sweepFilterNode, this.audioCtx, 'highpass', 130, 0.85);
              outgoing.sweepFilterNode.Q.value = 0.85;
              setAudioParamSmooth(outgoing.sweepFilterNode.frequency, this.audioCtx, 130 + 390 * s);
            }
            setAudioParamSmooth(
              outgoing.delaySendNode?.gain,
              this.audioCtx,
              0.15 * Math.sin(u * Math.PI * 0.85),
              0.025
            );
            setAudioParamSmooth(outgoing.delayFeedbackNode?.gain, this.audioCtx, 0.34, 0.025);

            setAudioParamSmooth(incoming.lowEqNode?.gain, this.audioCtx, -30 * (1 - s));
            setAudioParamSmooth(incoming.midEqNode?.gain, this.audioCtx, 1.5 * (1 - s));
            setAudioParamSmooth(incoming.highEqNode?.gain, this.audioCtx, -3.0 * (1 - s));
            if (incoming.sweepFilterNode) {
              setFilterTypeSafe(incoming.sweepFilterNode, this.audioCtx, 'highpass', 300, 0.707);
              incoming.sweepFilterNode.Q.value = 0.707;
              setAudioParamSmooth(incoming.sweepFilterNode.frequency, this.audioCtx, 300 - 280 * s);
            }
          } else {
            const u = (p - 0.6) / 0.4;
            outGain = 0.5 * Math.cos(u * 0.5 * Math.PI);
            inGain = 1.0;

            setAudioParamSmooth(outgoing.lowEqNode?.gain, this.audioCtx, -30);
            setAudioParamSmooth(outgoing.midEqNode?.gain, this.audioCtx, -14 - 3 * u);
            setAudioParamSmooth(outgoing.highEqNode?.gain, this.audioCtx, -12);
            if (outgoing.sweepFilterNode) {
              setFilterTypeSafe(outgoing.sweepFilterNode, this.audioCtx, 'highpass', 520, 0.9);
              outgoing.sweepFilterNode.Q.value = 0.9;
              setAudioParamSmooth(outgoing.sweepFilterNode.frequency, this.audioCtx, 520 + 1280 * u);
            }
            setAudioParamSmooth(outgoing.delaySendNode?.gain, this.audioCtx, 0.08 * (1 - u), 0.025);
            setAudioParamSmooth(
              outgoing.delayFeedbackNode?.gain,
              this.audioCtx,
              0.3 * (1 - u * 0.7),
              0.025
            );

            setAudioParamSmooth(incoming.lowEqNode?.gain, this.audioCtx, 0);
            setAudioParamSmooth(incoming.midEqNode?.gain, this.audioCtx, 0);
            setAudioParamSmooth(incoming.highEqNode?.gain, this.audioCtx, 0);
            if (incoming.sweepFilterNode) {
              setFilterTypeSafe(incoming.sweepFilterNode, this.audioCtx, 'highpass', 20, 0.707);
              setAudioParamSmooth(incoming.sweepFilterNode.frequency, this.audioCtx, 20);
            }
          }
        } else if (plan.transitionType === 'filter_sweep') {
          // Smooth exponential high-pass exit & low-pass warm reveal
          if (outgoing.sweepFilterNode) {
            setFilterTypeSafe(outgoing.sweepFilterNode, this.audioCtx, 'highpass', 20, 1.5);
            outgoing.sweepFilterNode.Q.value = 1.5;
            const outFreq = 20 * Math.pow(2400 / 20, Math.pow(p, 1.35));
            setAudioParamSmooth(outgoing.sweepFilterNode.frequency, this.audioCtx, outFreq);
          }
          setAudioParamSmooth(outgoing.lowEqNode?.gain, this.audioCtx, -12 * p);
          if (incoming.sweepFilterNode) {
            setFilterTypeSafe(incoming.sweepFilterNode, this.audioCtx, 'lowpass', 260, 1.25);
            incoming.sweepFilterNode.Q.value = 1.25;
            const openRatio = Math.min(1, p / 0.78);
            const inFreq = 260 * Math.pow(20000 / 260, openRatio);
            setAudioParamSmooth(incoming.sweepFilterNode.frequency, this.audioCtx, inFreq);
          }
        } else if (plan.transitionType === 'echo_out') {
          // BPM-synced dub echo wash on outgoing phrase while incoming track drops cleanly
          outGain = p < 0.6 ? Math.cos((p / 0.6) * 0.5 * Math.PI) : 0;
          inGain = p < 0.25 ? 0 : Math.min(1, Math.sin(Math.min(1, (p - 0.25) / 0.5) * 0.5 * Math.PI));

          const sendVal =
            p < 0.42 ? (p / 0.42) * 0.58 : Math.max(0, 0.58 * (1 - (p - 0.42) / 0.2));
          // Feedback strictly capped <= 0.78 invariant
          const fbVal =
            p < 0.48
              ? 0.28 + (p / 0.48) * 0.34
              : Math.max(0, 0.62 * (1 - (p - 0.48) / 0.52));

          setAudioParamSmooth(outgoing.delaySendNode?.gain, this.audioCtx, sendVal, 0.025);
          setAudioParamSmooth(outgoing.delayFeedbackNode?.gain, this.audioCtx, Math.min(0.75, fbVal), 0.025);
        }

        // Sum-normalized gain ceiling: prevents overlapping decks + normalization from summing louder than a single track
        const powerSum = Math.hypot(outGain, inGain);
        if (powerSum > 1.0) {
          outGain /= powerSum;
          inGain /= powerSum;
        }
        const linearSum = outGain + inGain;
        if (linearSum > 1.04) {
          const atten = 1.04 / linearSum;
          outGain *= atten;
          inGain *= atten;
        }

        // Smoothly attenuate any active upward normalization boost during overlap so volume stays level at end of crossfade
        if (this.normalizationEnabled) {
          const overlapFactor = Math.sin(p * Math.PI);
          const outTrimNow = outgoing.trimGainNode?.gain.value ?? 1.0;
          if (outTrimNow > 1.0) {
            const targetOutTrim = 1.0 + (outTrimNow - 1.0) * (1 - 0.55 * overlapFactor);
            setAudioParamSmooth(outgoing.trimGainNode?.gain, this.audioCtx, targetOutTrim, 0.05);
          }
        }

        if (!hardwareGainCurveActive) {
          setAudioParamSmooth(outgoing.gainNode?.gain, this.audioCtx, outGain);
          setAudioParamSmooth(incoming.gainNode?.gain, this.audioCtx, inGain);
        }
        if (!this.audioCtx) {
          const masterGain = volumeToPerceptualGain(this.volume, this.getEffectiveNormalizationMode());
          outgoing.audio.volume = masterGain * outGain;
          incoming.audio.volume = masterGain * inGain;
        }

        if (this.djModeConfig.tempoMatching && Math.abs(startRate - 1.0) > 0.002) {
          const glide = p <= 0.5 ? 0 : (p - 0.5) * 2;
          setPlaybackRateIfChanged(
            incoming.audio,
            Number((startRate + (1.0 - startRate) * glide).toFixed(3))
          );
        }

        const nowMs = Date.now();
        const hitMidpoint = !emittedMidpoint && p >= 0.5;
        if (hitMidpoint) emittedMidpoint = true;
        if (lastEmitMs === 0 || p >= 1 || hitMidpoint || nowMs - lastEmitMs >= 240) {
          lastEmitMs = nowMs;
          this.emitState();
        }
      };

      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          if (this.transitionTimer) {
            clearInterval(this.transitionTimer);
            this.transitionTimer = null;
          }
          if (this.transitionSafetyTimer) {
            clearTimeout(this.transitionSafetyTimer);
            this.transitionSafetyTimer = null;
          }
          if (this.transitionRafId !== null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(this.transitionRafId);
            this.transitionRafId = null;
          }
          this.transitionResolve = null;

          const preservedTrim = this.normalizationEnabled
            ? incoming.trimGainNode?.gain.value ?? 1.0
            : 1.0;
          outgoing.audio.pause();
          this.resetDeckDsp(outgoing, 0);
          this.releaseDeckMediaBuffer(outgoing, outgoingId);
          this.finalizeLiveIncomingDeck(incoming, preservedTrim);
          this.activeDeck = incomingId;
          this.currentAppliedTrimDb = preservedTrim > 0.01 ? 20 * Math.log10(preservedTrim) : 0;
          this.isTransitioning = false;
          this.incomingStartedPlaying = false;
          this.activeTransitionType = undefined;
          this.transitionProgress01 = 1;
          this.isPlaying = true;
          if (incoming.audio.paused && typeof incoming.audio.play === 'function') {
            void playAudioWithTimeout(incoming.audio, 2500);
          }
          if (incoming.track) {
            this.durationSec =
              Number.isFinite(incoming.audio.duration) && incoming.audio.duration > 10
                ? incoming.audio.duration
                : incoming.track.durationSec;
          }
          const livePos =
            Number.isFinite(incoming.audio.currentTime) && incoming.audio.currentTime > 0
              ? incoming.audio.currentTime
              : plan.cueInSec + plan.transitionDurationSec;
          this.positionSec = this.durationSec > 0 ? Math.min(this.durationSec, livePos) : livePos;
          this.resetEofTracking(this.positionSec);
          this.emitState();
          resolve();
        };

        this.transitionResolve = () => {
          if (settled) return;
          settled = true;
          this.transitionResolve = null;
          resolve();
        };

        this.transitionSafetyTimer = setTimeout(() => {
          finish();
        }, totalMs + 1200);
        (this.transitionSafetyTimer as { unref?: () => void }).unref?.();

        const startedAt = Date.now();
        const stepMs = hardwareGainCurveActive
          ? Math.max(40, Math.min(80, Math.floor(totalMs / 10)))
          : Math.max(36, Math.min(50, Math.floor(totalMs / 16)));
        this.transitionTimer = setInterval(() => {
          if (settled) return;
          const p = Math.min(1, (Date.now() - startedAt) / totalMs);
          applyCurve(p);
          if (p >= 1) {
            if (this.transitionTimer) {
              clearInterval(this.transitionTimer);
              this.transitionTimer = null;
            }
            finish();
          }
        }, stepMs);
      });
    } catch (err) {
      this.cancelActiveTransition();
      throw err;
    }
  }

  public cancelActiveTransition(): void {
    if (this.transitionTimer) {
      clearInterval(this.transitionTimer);
      this.transitionTimer = null;
    }
    if (this.transitionSafetyTimer) {
      clearTimeout(this.transitionSafetyTimer);
      this.transitionSafetyTimer = null;
    }
    if (this.transitionRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.transitionRafId);
      this.transitionRafId = null;
    }
    const wasTransitioning = this.isTransitioning;
    this.isTransitioning = false;
    this.incomingStartedPlaying = false;
    this.activeTransitionType = undefined;
    this.transitionProgress01 = 0;
    this.playbackRate = 1.0;
    if (this.deckA && this.deckB) {
      const active = this.getDeck(this.activeDeck);
      const inactive = this.getDeck(this.getInactiveDeckId());
      inactive.audio.pause();
      this.resetDeckDsp(inactive, 0);
      this.resetDeckDsp(active, 1.0);
    }
    if (wasTransitioning) {
      this.emitState();
    }
    if (this.transitionResolve) {
      const resFn = this.transitionResolve;
      this.transitionResolve = null;
      resFn();
    }
  }

  public getAnalyserData(): AudioAnalyserData {
    const bins = this.analyserBins;
    if (this.analyserNode) {
      this.analyserNode.getByteFrequencyData(bins);
      let sum = 0;
      for (let i = 0; i < bins.length; i++) {
        const v = (bins[i] ?? 0) / 255;
        sum += v * v;
      }
      const rmsLevel = Number(Math.sqrt(sum / bins.length).toFixed(3));
      return { frequencyBins: bins, rmsLevel };
    }
    if (this.isPlaying) {
      for (let i = 0; i < bins.length; i++) {
        bins[i] = Math.round(90 + 60 * Math.sin(i * 0.4 + this.positionSec));
      }
      return { frequencyBins: bins, rmsLevel: 0.48 };
    }
    bins.fill(0);
    return { frequencyBins: bins, rmsLevel: 0 };
  }

  public getLivePositionSec(): number {
    let raw = this.positionSec;
    if (!this.isLoadingTrack && this.deckA && this.deckB) {
      const deck = this.getDeck(this.activeDeck);
      const t = deck.audio.currentTime;
      if (!deck.audio.seeking && Number.isFinite(t) && t >= 0) {
        raw = t;
      }
    }
    return this.durationSec > 0 ? Math.max(0, Math.min(this.durationSec, raw)) : Math.max(0, raw);
  }

  public getLivePlaybackSnapshot(): LivePlaybackSnapshot {
    const deck = this.deckA && this.deckB ? this.getDeck(this.activeDeck) : null;
    const audio = deck?.audio;
    if (this.isLoadingTrack) {
      const dur = this.durationSec;
      const clampedLoadingPos = dur > 0 ? Math.max(0, Math.min(dur, this.positionSec)) : Math.max(0, this.positionSec);
      return {
        positionSec: clampedLoadingPos,
        durationSec: dur,
        isPlaying: this.isPlaying,
        isBuffering: this.isBuffering,
        isPaused: audio ? Boolean(audio.paused) : !this.isPlaying,
        isEnded: false,
        isSeeking: false,
        isTransitioning: this.isTransitioning,
        transitionProgress01: this.transitionProgress01,
      };
    }
    const audioDur =
      audio && Number.isFinite(audio.duration) && audio.duration > 1 ? audio.duration : 0;
    const dur = audioDur > 0 ? audioDur : this.durationSec;
    let rawPos = this.positionSec;
    if (audio && !audio.seeking && Number.isFinite(audio.currentTime) && audio.currentTime >= 0) {
      rawPos = audio.currentTime;
    }
    const clampedPos = dur > 0 ? Math.max(0, Math.min(dur, rawPos)) : Math.max(0, rawPos);
    let incomingPositionSec: number | undefined;
    let incomingDurationSec: number | undefined;
    if (this.isTransitioning && this.incomingStartedPlaying && this.deckA && this.deckB) {
      const inDeck = this.getDeck(this.getInactiveDeckId());
      const inAudioDur =
        Number.isFinite(inDeck.audio.duration) && inDeck.audio.duration > 1
          ? inDeck.audio.duration
          : 0;
      const inDur = inAudioDur > 0 ? inAudioDur : (inDeck.track?.durationSec ?? 0);
      const rawInPos =
        Number.isFinite(inDeck.audio.currentTime) && inDeck.audio.currentTime >= 0
          ? inDeck.audio.currentTime
          : 0;
      incomingDurationSec = inDur;
      incomingPositionSec = inDur > 0 ? Math.max(0, Math.min(inDur, rawInPos)) : Math.max(0, rawInPos);
    }
    return {
      positionSec: clampedPos,
      durationSec: dur,
      isPlaying: this.isPlaying,
      isBuffering: this.isBuffering,
      isPaused: audio ? Boolean(audio.paused) : !this.isPlaying,
      isEnded: audio ? Boolean(audio.ended) : false,
      isSeeking: audio ? Boolean(audio.seeking) : false,
      isTransitioning: this.isTransitioning,
      transitionProgress01: this.transitionProgress01,
      incomingPositionSec,
      incomingDurationSec,
    };
  }

  public getState(): AudioEngineState {
    return {
      activeDeck: this.activeDeck,
      isPlaying: this.isPlaying,
      isBuffering: this.isBuffering,
      bufferedPct: this.bufferedPct,
      positionSec: this.positionSec,
      durationSec: this.durationSec,
      volume: this.volume,
      isTransitioning: this.isTransitioning,
      activeTransitionType: this.activeTransitionType,
      transitionProgress01: this.transitionProgress01,
    };
  }

  public onStateChange(cb: (state: AudioEngineState) => void): Unsubscribe {
    this.stateListeners.add(cb);
    return () => {
      this.stateListeners.delete(cb);
    };
  }

  public onTrackEnded(cb: (deck: DeckId) => void): Unsubscribe {
    this.endedListeners.add(cb);
    return () => {
      this.endedListeners.delete(cb);
    };
  }

  public onError(cb: (error: DomainError) => void): Unsubscribe {
    this.errorListeners.add(cb);
    return () => {
      this.errorListeners.delete(cb);
    };
  }

  private emitState(): void {
    const snapshot = this.getState();
    for (const listener of this.stateListeners) {
      listener(snapshot);
    }
  }

  private releaseDeckMediaBuffer(deck: DeckChannelNodes, deckId: DeckId): void {
    try {
      deck.audio.pause();
    } catch {
      // ignore in synthetic audio contexts
    }
    deck.track = null;
    delete this.preloadedSrcByDeck[deckId];
    try {
      if (typeof deck.audio.removeAttribute === 'function') {
        deck.audio.removeAttribute('src');
      } else {
        deck.audio.src = '';
      }
      if (typeof deck.audio.load === 'function') {
        deck.audio.load();
      }
    } catch {
      // ignore in synthetic audio contexts
    }
  }

  /**
   * Releases the decoded media buffer of the paused inactive deck to save 15-45 MB
   * unless the active track is within 22 seconds of finishing (preserves crossfade/gapless preload).
   */
  public releaseInactiveDeckMemory(): void {
    if (this.isTransitioning || !this.deckA || !this.deckB) return;
    const active = this.getDeck(this.activeDeck);
    const activeDur =
      Number.isFinite(active.audio.duration) && active.audio.duration > 0
        ? active.audio.duration
        : this.durationSec;
    const activePos = Number.isFinite(active.audio.currentTime)
      ? active.audio.currentTime
      : this.positionSec;
    if (this.isPlaying && activeDur > 0 && activeDur - activePos <= 22) {
      return;
    }
    const inactiveId = this.getInactiveDeckId();
    const inactive = this.getDeck(inactiveId);
    if (inactive.audio.paused && (inactive.track || inactive.audio.src || this.preloadedSrcByDeck[inactiveId])) {
      this.releaseDeckMediaBuffer(inactive, inactiveId);
    }
  }

  public async dispose(): Promise<void> {
    this.disposed = true;
    if (this.audioCtx && this.audioCtxStateHandler && typeof this.audioCtx.removeEventListener === 'function') {
      try {
        this.audioCtx.removeEventListener('statechange', this.audioCtxStateHandler);
      } catch {
        // ignore
      }
      this.audioCtxStateHandler = null;
    }
    if (this.loudnessTimer) {
      clearInterval(this.loudnessTimer);
      this.loudnessTimer = null;
    }
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    this.clearLoadWatchdog();
    this.audioUnlockCleanup?.();
    this.audioUnlockCleanup = null;
    this.audioUnlockAttached = false;
    this.loadGeneration++;
    this.cancelActiveTransition();
    this.pause();
    this.cancelIdleAudioSuspend();
    this.deckA?.audio.remove?.();
    this.deckB?.audio.remove?.();
    this.deckA = null;
    this.deckB = null;
    if (this.audioCtx) {
      try {
        await this.audioCtx.close();
      } catch {
        // ignore
      }
      this.audioCtx = null;
    }
    this.stateListeners.clear();
    this.endedListeners.clear();
    this.errorListeners.clear();
  }
}
