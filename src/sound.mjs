import { FLIGHT_CONTACT_PROGRESS } from './pursuit.mjs';

const mix = (a, b, t) => a + (b - a) * t;
const unit = (value) => Math.min(1, Math.max(0, value));

const launchLeadTime = 1;

// Loopable film excerpts and the timed cue through takeoff and descent.
const musicClips = {
  john: { start: 0, duration: 12.56 }, // Film 3:23.18, 3:31.62, and 3:34.38
  approach: { start: 12.66, duration: 7.05 }, // Film 4:38.24, 4:47.40, and 4:56.06
  pursuit: { start: 19.81, duration: 8.75 }, // Film 5:06.10, 5:19.40, and 5:26.18
  launch: { start: 28.66, duration: 3.40 }, // Film 4:59.20–5:02.12 and 5:03.25–5:03.79
};
const sceneEffects = {
  truckBreach: { start: 32.16, duration: 1.16 }, // Film 3:05.975
  truckLand: { start: 33.42, duration: 1.16 }, // Film 3:09.995
  land: { start: 34.68, duration: 0.82 }, // Film 5:03.790
  explosion: { start: 35.60, duration: 1.04 }, // Film 5:45.792
};
const cueForPhase = {
  john: 'john',
  handoff: 'approach',
  ledge: 'approach',
  pass: 'pursuit',
  rescue: 'pursuit',
  escape: 'pursuit',
};

export function createSound() {
  let audio;
  let master;
  let musicBus;
  let engine;
  let noiseBuffer;
  let enabled = true;
  let sleeping = false;
  let windowOpen = false;
  let scoreBuffer;
  let playingCue;
  let cueName;
  let lastGameTime = 0;
  const activeEffects = new Set();

  function createNoise() {
    const buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const samples = buffer.getChannelData(0);
    let seed = 0x21eda732;
    for (let index = 0; index < samples.length; index += 1) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      samples[index] = (seed >>> 0) / 0x80000000 - 1;
    }
    return buffer;
  }

  function createEngine() {
    const gain = audio.createGain();
    gain.gain.value = 0;
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 230;
    filter.Q.value = 0.6;
    filter.connect(gain).connect(master);

    const motor = audio.createOscillator();
    motor.type = 'sawtooth';
    motor.frequency.value = 40;
    motor.connect(filter);
    motor.start();

    const road = audio.createGain();
    road.gain.value = 0;
    const roadFilter = audio.createBiquadFilter();
    roadFilter.type = 'bandpass';
    roadFilter.frequency.value = 520;
    roadFilter.Q.value = 0.55;
    roadFilter.connect(road).connect(master);
    const roadNoise = audio.createBufferSource();
    roadNoise.buffer = noiseBuffer;
    roadNoise.loop = true;
    roadNoise.connect(roadFilter);
    roadNoise.start();
    return { motor, filter, gain, road };
  }

  async function loadScore() {
    const asset = globalThis.document?.getElementById('chase-mix')?.content;
    if (!asset) return;
    try {
      const response = await fetch(asset);
      if (!response.ok) return;
      const buffer = await audio.decodeAudioData(await response.arrayBuffer());
      const finale = sceneEffects.explosion;
      if (buffer.duration >= finale.start + finale.duration) scoreBuffer = buffer;
    } catch {
      // Vehicle and game cues still work if the optional scene audio fails to load.
    }
  }

  async function unlock() {
    sleeping = false;
    try {
      if (!audio) {
        const AudioContext = globalThis.AudioContext ?? globalThis.webkitAudioContext;
        if (!AudioContext) return false;

        audio = new AudioContext({ latencyHint: 'interactive' });
        const compressor = audio.createDynamicsCompressor();
        compressor.threshold.value = -15;
        compressor.ratio.value = 3.5;
        master = audio.createGain();
        master.gain.value = enabled ? 0.7 : 0;
        master.connect(compressor).connect(audio.destination);
        musicBus = audio.createGain();
        musicBus.connect(master);
        noiseBuffer = createNoise();
        engine = createEngine();
        void loadScore();
      }
      await audio.resume();
      if (sleeping && audio.state === 'running') await audio.suspend();
      return !sleeping;
    } catch {
      return false;
    }
  }

  function toggle() {
    enabled = !enabled;
    if (audio) {
      master.gain.setTargetAtTime(enabled ? 0.7 : 0, audio.currentTime, 0.018);
    }
    if (enabled && !sleeping) void unlock();
    return enabled;
  }

  function suspend() {
    sleeping = true;
    if (audio?.state === 'running') audio.suspend().catch(() => {});
  }

  function fadeOutCue(now, fade) {
    if (!playingCue) return;
    const { gain, source } = playingCue;
    playingCue = undefined;
    const level = gain.gain.value;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(level, now);
    gain.gain.linearRampToValueAtTime(0, now + fade);
    source.stop(now + fade);
  }

  function startClip(clip, now, destination, { loop = false, elapsed = 0, attack = 0.008 } = {}) {
    const source = audio.createBufferSource();
    const gain = audio.createGain();
    source.buffer = scoreBuffer;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + attack);
    source.connect(gain).connect(destination);
    source.onended = () => gain.disconnect();
    if (loop) {
      source.loop = true;
      source.loopStart = clip.start;
      source.loopEnd = clip.start + clip.duration;
      source.start(now, clip.start + elapsed % clip.duration);
    } else {
      source.start(now, clip.start + elapsed, clip.duration - elapsed);
    }
    return { gain, source };
  }

  function updateScore(state, now) {
    if (!scoreBuffer) return;
    let nextCue = cueForPhase[state.phase];
    let elapsed = Math.max(0, state.phaseTime - 0.08);
    if (state.phase === 'ledge') {
      const timeToLaunch = state.ledgeRemaining / Math.max(1, state.speed);
      if (timeToLaunch <= launchLeadTime) {
        nextCue = 'launch';
        elapsed = launchLeadTime - timeToLaunch;
      }
    }
    if (state.phase === 'flight') {
      const madeContact = state.phaseProgress >= FLIGHT_CONTACT_PROGRESS;
      nextCue = madeContact ? 'pursuit' : 'launch';
      elapsed = madeContact ? 0 : launchLeadTime + state.phaseTime;
    }
    const restarted = state.time < lastGameTime;
    lastGameTime = state.time;
    if (!restarted && nextCue === cueName) return;
    if (restarted) {
      for (const effect of activeEffects) effect.stop();
      activeEffects.clear();
      musicBus.gain.cancelScheduledValues(now);
      musicBus.gain.setValueAtTime(1, now);
    }
    cueName = nextCue;
    fadeOutCue(now, 0.13);

    const clip = musicClips[cueName];
    const loop = nextCue !== 'launch';
    if (!clip || (!loop && elapsed >= clip.duration)) return;
    const playback = startClip(clip, now, musicBus, {
      loop,
      elapsed,
      attack: 0.20,
    });
    playingCue = playback;
    playback.source.addEventListener('ended', () => {
      if (playingCue === playback) playingCue = undefined;
    }, { once: true });
  }

  function duckMusic(now, gain, duration) {
    musicBus.gain.cancelScheduledValues(now);
    musicBus.gain.setTargetAtTime(gain, now, 0.012);
    musicBus.gain.setTargetAtTime(1, now + duration, 0.12);
  }

  function playSceneEffect(type, now) {
    const clip = sceneEffects[type];
    if (!scoreBuffer || !clip?.duration) return false;
    const { source } = startClip(clip, now, master);
    activeEffects.add(source);
    source.addEventListener('ended', () => activeEffects.delete(source), { once: true });
    duckMusic(now, 0.72, Math.min(clip.duration, 0.3));
    return true;
  }

  function tone(time, duration, from, to, volume, type = 'sine') {
    const source = audio.createOscillator();
    const gain = audio.createGain();
    source.type = type;
    source.frequency.setValueAtTime(from, time);
    source.frequency.exponentialRampToValueAtTime(to, time + duration);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    source.connect(gain).connect(master);
    source.start(time);
    source.stop(time + duration + 0.01);
    source.onended = () => gain.disconnect();
  }

  function noise(time, duration, frequency, volume, type = 'lowpass') {
    const source = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    const gain = audio.createGain();
    source.buffer = noiseBuffer;
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(100, frequency * 0.33), time + duration);
    filter.Q.value = 0.37;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    source.connect(filter).connect(gain).connect(master);
    source.start(time, 0.11);
    source.stop(time + duration + 0.01);
    source.onended = () => {
      filter.disconnect();
      gain.disconnect();
    };
  }

  function update(state) {
    if (sleeping || audio?.state !== 'running') return;

    const now = audio.currentTime;
    updateScore(state, now);
    const velocity = state.speed ?? 0;
    const speed = unit((velocity - 12) / 22);
    const airborne = state.phase === 'flight' && state.phaseProgress < FLIGHT_CONTACT_PROGRESS;
    const running = !['won', 'lost', 'blast'].includes(state.phase) && velocity > 0.1;
    const truckEntry = state.phase === 'intro';
    const primaryBike = state.phase === 'john' || state.phase === 'handoff';
    const truckWeight = truckEntry ? 1-unit((state.phaseTime-3.4)/1.3) : 0;
    const pitch = mix(mix(38, 78, speed) * (primaryBike || truckEntry ? 1 : .83),
      mix(28, 44, unit(state.phaseTime/1.08)), truckWeight);
    const drivingLevel = playingCue ? .28 : .62;
    const truckInAir = truckEntry && state.introBreached && !state.introLanded;
    const engineLevel = airborne ? 0 : truckInAir ? .37 : drivingLevel;
    engine.motor.frequency.setTargetAtTime(pitch, now, 0.09);
    engine.filter.frequency.setTargetAtTime(mix(180, 580, speed), now, 0.10);
    engine.gain.gain.setTargetAtTime(running ? mix(0.07, 0.145, speed) * engineLevel : 0, now, airborne ? 0.025 : 0.09);
    engine.road.gain.setTargetAtTime(running ? mix(0.007, 0.065, speed) * engineLevel : 0, now, airborne ? 0.035 : 0.15);

    const canPass = state.phase === 'pass' && state.window?.open;
    if (enabled && canPass && !windowOpen) tone(now, 0.10, 586, 782, 0.075, 'triangle');
    windowOpen = Boolean(canPass);
  }

  function play(event) {
    if (!enabled || sleeping || audio?.state !== 'running') return;

    const now = audio.currentTime;
    const type = typeof event === 'string' ? event : event?.type;
    if (playSceneEffect(type, now)) return;
    switch (type) {
      case 'fuel':
      case 'pickup':
        tone(now, 0.09, 523, 623, 0.075, 'triangle');
        tone(now + 0.06, 0.14, 784, 1046, 0.065, 'triangle');
        break;
      case 'shoot':
      case 'shot':
      case 'fire':
        duckMusic(now, 0.76, 0.12);
        noise(now, 0.24, 2300, 0.22);
        tone(now, 0.16, 112, 45, 0.18, 'triangle');
        break;
      case 'hit':
        noise(now, 0.16, 1550, 0.12, 'bandpass');
        tone(now, 0.20, 125, 93, 0.09, 'triangle');
        break;
      case 'bikeDrop':
        noise(now, 0.33, 1820, 0.10, 'bandpass');
        tone(now, 0.09, 193, 78, 0.093, 'triangle');
        break;
      case 'bikeCrush':
        noise(now, 0.23, 2450, 0.19, 'bandpass');
        tone(now, 0.17, 123, 54, 0.16, 'triangle');
        noise(now + .13, 0.18, 1410, 0.12, 'bandpass');
        break;
      case 'gate':
        noise(now, 0.14, 2750, 0.17, 'bandpass');
        tone(now, 0.16, 690, 560, 0.078, 'triangle');
        tone(now, 0.090, 1290, 1060, 0.044, 'triangle');
        noise(now + 0.036, 0.11, 2010, 0.10, 'bandpass');
        noise(now + 0.091, 0.18, 1600, 0.067, 'bandpass');
        break;
      case 'truckBreach':
        noise(now, 0.60, 1320, 0.30);
        noise(now + 0.032, 0.31, 2850, 0.17, 'bandpass');
        tone(now, 0.45, 112, 30, 0.31, 'triangle');
        break;
      case 'truckLand':
        noise(now, 0.42, 680, 0.27);
        tone(now, 0.47, 94, 30, 0.31, 'triangle');
        break;
      case 'handoff':
      case 'phase':
        if (scoreBuffer) break;
        tone(now, 0.25, 147, 221, 0.10, 'triangle');
        tone(now + 0.16, 0.26, 294, 196, 0.09, 'triangle');
        break;
      case 'jump':
        noise(now, 0.12, 1300, 0.064, 'bandpass');
        break;
      case 'boost':
        noise(now, 0.42, 1850, 0.13, 'bandpass');
        tone(now, 0.32, 64, 137, 0.10, 'triangle');
        break;
      case 'land':
        noise(now, 0.22, 640, 0.16);
        tone(now, 0.21, 73, 42, 0.14, 'triangle');
        break;
      case 'rescue':
        if (scoreBuffer) break;
        tone(now, 0.22, 330, 392, 0.085, 'triangle');
        tone(now + 0.12, 0.29, 494, 660, 0.078, 'triangle');
        break;
      case 'chaseWarn':
      case 'earlyBoost':
      case 'miss':
      case 'bump':
        tone(now, 0.19, 218, 154, 0.09, 'square');
        break;
      case 'lost':
        tone(now, 0.3, 164.8, 73.4, 0.083, 'triangle');
        break;
      case 'crash':
      case 'blast':
        if (scoreBuffer && type === 'blast') break;
        noise(now, 0.43, 1520, 0.24, 'bandpass');
        tone(now, 0.33, 135, 62, 0.13, 'triangle');
        break;
      case 'explosion':
        noise(now, 1.15, 3700, 0.36);
        noise(now + 0.07, 1.3, 530, 0.20);
        tone(now, 0.89, 99, 28, 0.30, 'triangle');
        break;
      case 'victory':
      case 'win':
      case 'won':
        if (scoreBuffer) break;
        [261.6, 311.1, 392, 523.3].forEach((frequency, index) => {
          tone(now + index * 0.13, 0.39, frequency, frequency, 0.08, 'triangle');
        });
        break;
    }
  }

  return { unlock, toggle, update, play, suspend };
}
