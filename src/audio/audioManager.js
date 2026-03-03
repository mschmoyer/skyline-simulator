export class AudioManager {
  constructor() {
    this.ctx = null;
    this.initialized = false;
    this.musicPlaying = false;
    this.musicNodes = [];
    this.musicTimers = [];

    // Enable/disable toggles — "Beats" Benny
    this.sfxEnabled = true;
    this.musicEnabled = true;

    // Volume channels: 0.0 - 1.0
    this.volume = {
      master: 0.6,
      sfx: 0.7,
      music: 0.25,
    };

    // Gain nodes for volume control
    this.masterGain = null;
    this.sfxGain = null;
    this.musicGain = null;

    // Ambient channel nodes — "Beats" Benny: citizen murmur & rain
    this.citizenAmbientNodes = null;  // { source, filter, gain }
    this.rainAmbientNodes = null;     // { source, filter, gain }

    // City ambience layers — "Beats" Benny: wind, birds/crickets, traffic
    this._windAmbient = null;       // { source, filter, gain }
    this._natureAmbient = null;     // { source, filter, gain } — birds or crickets
    this._trafficAmbient = null;    // { source, filter, gain }
    this._isNightAmbient = false;   // track day/night to swap nature sounds
    this._lastBuildingCount = 0;    // avoid redundant updates
    this._ambientUpdateTimer = 0;   // throttle ambient updates

    // Sound variety state — "Pixel" Pete: prevent audio fatigue
    this._placeVariant = 0;
    this._fireworkVariant = 0;
    this._upgradeVariant = 0;
  }

  // ─── Initialization ──────────────────────────────────────────────

  init() {
    const initAudio = () => {
      if (this.initialized) return;
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.initialized = true;
      this._buildRoutingGraph();
      // Auto-start ambient music on first interaction
      this.startMusic();
      document.removeEventListener('click', initAudio);
      document.removeEventListener('touchstart', initAudio);
      document.removeEventListener('keydown', initAudio);
    };
    document.addEventListener('click', initAudio);
    document.addEventListener('touchstart', initAudio);
    document.addEventListener('keydown', initAudio);
  }

  _buildRoutingGraph() {
    // master -> destination
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.volume.master;
    this.masterGain.connect(this.ctx.destination);

    // sfx -> master
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.volume.sfx;
    this.sfxGain.connect(this.masterGain);

    // music -> master
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.volume.music;
    this.musicGain.connect(this.masterGain);
  }

  // ─── Volume Control ──────────────────────────────────────────────

  setVolume(channel, value) {
    const v = Math.max(0, Math.min(1, value));
    this.volume[channel] = v;
    if (!this.ctx) return;
    switch (channel) {
      case 'master': this.masterGain && (this.masterGain.gain.value = v); break;
      case 'sfx':    this.sfxGain    && (this.sfxGain.gain.value = v);    break;
      case 'music':  this.musicGain  && (this.musicGain.gain.value = v);  break;
    }
  }

  // ─── Public API ──────────────────────────────────────────────────

  play(name, params = {}) {
    if (!this.ctx) return;
    if (!this.sfxEnabled) return;  // — "Beats" Benny: respect the toggle
    // Resume context if suspended (autoplay policy)
    if (this.ctx.state === 'suspended') this.ctx.resume();

    switch (name) {
      case 'place':               this._playPlaceVariant();             break;
      case 'upgrade':             this._playUpgrade(params.level || 1); break;
      case 'coin':                this._playCoinVariant();              break;
      case 'error':               this._playError();                    break;
      case 'select':              this._playSelect();                   break;
      case 'hover':               this._playHover();                    break;
      case 'milestone':           this._playMilestoneBig();             break;
      case 'firework':            this._playFireworkVariant();          break;
      case 'demolish':            this._playDemolish();                 break;
      case 'populationMilestone': this._playPopulationMilestone();      break;
      case 'zoneBonus':           this._playZoneBonus();                break;
      case 'powerConnect':        this._playPowerConnect();             break;
      case 'waterConnect':        this._playWaterConnect();             break;
      case 'utilityConnect':      this._playUtilityConnect(params.type); break;
      case 'happinessChime':      this._playHappinessChime();           break;
      case 'shutter':             this._playShutter();                  break;
      case 'menuSelect':          this._playMenuSelect();               break;
      case 'toolSwitch':          this._playToolSwitch();               break;
      case 'bulldoze':            this._playBulldoze();                 break;
      case 'inspect':             this._playInspect();                  break;
      case 'dashboardOpen':       this._playDashboardOpen();            break;
      case 'dashboardClose':      this._playDashboardClose();           break;
      case 'toast':               this._playToast();                    break;
      case 'bonk':                this._playBonk();                    break;
      case 'rocketLaunch':        this._playRocketLaunch();             break;
      case 'shootingStar':        this._playShootingStar();             break;
      case 'tierUnlock':          this._playTierUnlock(params.tier || 2); break;
      case 'balloonFloat':        this._playBalloonFloat();             break;
      case 'rainbowChime':        this._playRainbowChime();             break;
      case 'constructionStart':   this._playConstructionStart();        break;
      case 'constructionLoop':    this._playConstructionLoop();         break;
      case 'constructionComplete': this._playConstructionComplete();    break;
      case 'viewRotate':          this._playViewRotate();               break;
      case 'combo':               this._playCombo();                    break;
      case 'prestigeReset':       this._playPrestigeReset();            break;
      case 'speedChange':         this._playSpeedChange(params.speed || 1); break;
      case 'challengeComplete':   this._playChallengeComplete();        break;
      case 'evolve':              this._playEvolve();                   break;
      case 'undo':                this._playUndo();                     break;
    }
  }

  // ─── SPATIAL PANNING: Pan sounds left/right based on screen position ──
  // "Beats" Benny: Now you can HEAR where things are. COBALT BLUE on the
  // left, BURNT SIENNA on the right. Can you HEAR that shade of blue?

  playAt(name, screenX, canvasWidth, params = {}) {
    if (!this.ctx) return;
    if (!this.sfxEnabled) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();

    // Create a stereo panner: -1 = full left, +1 = full right
    const panner = this.ctx.createStereoPanner();
    const pan = Math.max(-1, Math.min(1, (screenX / canvasWidth) * 2 - 1));
    panner.pan.value = pan;

    // Temporarily swap sfxGain destination to route through panner
    const originalSfxGain = this.sfxGain;
    const pannedGain = this._gain(this.volume.sfx);
    pannedGain.connect(panner);
    panner.connect(this.masterGain);

    this.sfxGain = pannedGain;
    this.play(name, params);
    this.sfxGain = originalSfxGain;
  }

  // ─── Utility: Create an oscillator routed to sfx bus ─────────────

  _osc(type, freq) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    return o;
  }

  _gain(value) {
    const g = this.ctx.createGain();
    g.gain.value = value;
    return g;
  }

  _now() {
    return this.ctx.currentTime;
  }

  /** Create white noise buffer */
  _noiseBuffer(duration) {
    const sr = this.ctx.sampleRate;
    const len = sr * duration;
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  _noiseSource(duration) {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(duration);
    return src;
  }

  // ─── PLACE: 3 variations — "Pixel" Pete: prevent audio fatigue ──

  _playPlaceVariant() {
    const variant = this._placeVariant % 3;
    this._placeVariant++;
    switch (variant) {
      case 0: this._playPlaceA(); break;
      case 1: this._playPlaceB(); break;
      case 2: this._playPlaceC(); break;
    }
  }

  // Variant A: Original pop with bass thump
  _playPlaceA() {
    const t = this._now();

    const thump = this._osc('sine', 150);
    thump.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    const thumpGain = this._gain(0.45);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    thump.connect(thumpGain);
    thumpGain.connect(this.sfxGain);
    thump.start(t);
    thump.stop(t + 0.25);

    const pop = this._osc('sine', 660);
    pop.frequency.exponentialRampToValueAtTime(880, t + 0.04);
    const popGain = this._gain(0.3);
    popGain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    pop.connect(popGain);
    popGain.connect(this.sfxGain);
    pop.start(t);
    pop.stop(t + 0.1);

    const noise = this._noiseSource(0.05);
    const nf = this.ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.value = 2000;
    nf.Q.value = 1.5;
    const ng = this._gain(0.12);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    noise.connect(nf);
    nf.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(t);
    noise.stop(t + 0.05);
  }

  // Variant B: Woody thunk — warmer, lower, like placing a wooden block
  _playPlaceB() {
    const t = this._now();

    // Low woody thunk — triangle sweep
    const thunk = this._osc('triangle', 200);
    thunk.frequency.exponentialRampToValueAtTime(60, t + 0.12);
    const tg = this._gain(0.4);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    thunk.connect(tg);
    tg.connect(this.sfxGain);
    thunk.start(t);
    thunk.stop(t + 0.22);

    // Bright click — higher pitched, snappier
    const click = this._osc('sine', 780);
    click.frequency.exponentialRampToValueAtTime(520, t + 0.03);
    const cg = this._gain(0.25);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    click.connect(cg);
    cg.connect(this.sfxGain);
    click.start(t);
    click.stop(t + 0.08);

    // Filtered noise for texture
    const noise = this._noiseSource(0.04);
    const nf = this.ctx.createBiquadFilter();
    nf.type = 'lowpass';
    nf.frequency.value = 1500;
    nf.Q.value = 1.0;
    const ng = this._gain(0.1);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
    noise.connect(nf);
    nf.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(t);
    noise.stop(t + 0.04);
  }

  // Variant C: Bubbly pop — bouncier, more playful
  _playPlaceC() {
    const t = this._now();

    // Bouncy sine sweep up then down
    const bounce = this._osc('sine', 220);
    bounce.frequency.exponentialRampToValueAtTime(550, t + 0.05);
    bounce.frequency.exponentialRampToValueAtTime(330, t + 0.1);
    const bg = this._gain(0.35);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    bounce.connect(bg);
    bg.connect(this.sfxGain);
    bounce.start(t);
    bounce.stop(t + 0.18);

    // High sparkle blip
    const sparkle = this._osc('sine', 1100);
    sparkle.frequency.exponentialRampToValueAtTime(1400, t + 0.03);
    const sg = this._gain(0.2);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    sparkle.connect(sg);
    sg.connect(this.sfxGain);
    sparkle.start(t + 0.02);
    sparkle.stop(t + 0.1);

    // Soft noise puff
    const noise = this._noiseSource(0.06);
    const nf = this.ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.value = 2500;
    nf.Q.value = 0.8;
    const ng = this._gain(0.08);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    noise.connect(nf);
    nf.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(t);
    noise.stop(t + 0.06);
  }

  // ─── UPGRADE: 3 variations with pitch scaling — "Beats" Benny ──

  _playUpgrade(level) {
    const variant = this._upgradeVariant % 3;
    this._upgradeVariant++;
    switch (variant) {
      case 0: this._playUpgradeA(level); break;
      case 1: this._playUpgradeB(level); break;
      case 2: this._playUpgradeC(level); break;
    }
  }

  // Variant A: Rising pentatonic arpeggio — more notes at higher levels
  _playUpgradeA(level) {
    const t = this._now();
    const scale = [261.6, 329.6, 392.0, 523.3, 659.3, 784.0, 1047, 1319];
    const noteCount = Math.min(3 + level, scale.length);
    const noteSpacing = 0.07;

    for (let i = 0; i < noteCount; i++) {
      const freq = scale[i];
      const startTime = t + i * noteSpacing;

      const osc = this._osc('triangle', freq);
      const g = this._gain(0);
      g.gain.setValueAtTime(0.001, startTime);
      g.gain.linearRampToValueAtTime(0.25, startTime + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.15);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(startTime);
      osc.stop(startTime + 0.18);
    }

    const sparkleTime = t + (noteCount - 1) * noteSpacing;
    const sparkle = this._osc('sine', scale[noteCount - 1] * 2);
    const sg = this._gain(0);
    sg.gain.setValueAtTime(0.001, sparkleTime);
    sg.gain.linearRampToValueAtTime(0.1, sparkleTime + 0.01);
    sg.gain.exponentialRampToValueAtTime(0.001, sparkleTime + 0.25);
    sparkle.connect(sg);
    sg.connect(this.sfxGain);
    sparkle.start(sparkleTime);
    sparkle.stop(sparkleTime + 0.3);
  }

  // Variant B: Major chord swell — warmer, builds with level
  _playUpgradeB(level) {
    const t = this._now();
    // Pitch multiplier scales up with level — higher level = brighter
    const pitchMult = 1.0 + level * 0.08;
    const chordFreqs = [261.6, 329.6, 392.0]; // C4 E4 G4

    chordFreqs.forEach((freq, i) => {
      const startTime = t + i * 0.04;
      const osc = this._osc('sine', freq * pitchMult);
      const g = this._gain(0);
      g.gain.setValueAtTime(0.001, startTime);
      g.gain.linearRampToValueAtTime(0.2, startTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.25);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(startTime);
      osc.stop(startTime + 0.3);
    });

    // Shimmer layer — higher at higher levels
    const shimmerTime = t + 0.12;
    const shimmer = this._osc('sine', 784 * pitchMult);
    const sg = this._gain(0);
    sg.gain.setValueAtTime(0.001, shimmerTime);
    sg.gain.linearRampToValueAtTime(0.06, shimmerTime + 0.01);
    sg.gain.exponentialRampToValueAtTime(0.001, shimmerTime + 0.35);
    shimmer.connect(sg);
    sg.connect(this.sfxGain);
    shimmer.start(shimmerTime);
    shimmer.stop(shimmerTime + 0.4);
  }

  // Variant C: Bouncy two-note hop — playful, pitch rises with level
  _playUpgradeC(level) {
    const t = this._now();
    const pitchMult = 1.0 + level * 0.06;
    const baseFreq = 330 * pitchMult;

    // First note — low bounce
    const osc1 = this._osc('triangle', baseFreq);
    osc1.frequency.exponentialRampToValueAtTime(baseFreq * 1.2, t + 0.06);
    const g1 = this._gain(0);
    g1.gain.setValueAtTime(0.001, t);
    g1.gain.linearRampToValueAtTime(0.22, t + 0.01);
    g1.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc1.connect(g1);
    g1.connect(this.sfxGain);
    osc1.start(t);
    osc1.stop(t + 0.15);

    // Second note — higher bounce
    const osc2 = this._osc('triangle', baseFreq * 1.5);
    osc2.frequency.exponentialRampToValueAtTime(baseFreq * 1.8, t + 0.16);
    const g2 = this._gain(0);
    g2.gain.setValueAtTime(0.001, t + 0.08);
    g2.gain.linearRampToValueAtTime(0.22, t + 0.09);
    g2.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    osc2.connect(g2);
    g2.connect(this.sfxGain);
    osc2.start(t + 0.08);
    osc2.stop(t + 0.25);

    // Sparkle tail — extra notes at higher levels
    if (level >= 2) {
      const sparkle = this._osc('sine', baseFreq * 2.5);
      const sg = this._gain(0);
      sg.gain.setValueAtTime(0.001, t + 0.18);
      sg.gain.linearRampToValueAtTime(0.08, t + 0.19);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      sparkle.connect(sg);
      sg.connect(this.sfxGain);
      sparkle.start(t + 0.18);
      sparkle.stop(t + 0.4);
    }
  }

  // ─── COIN: Cheerful chime with +/-10% pitch variation ───────────

  _playCoinVariant() {
    const t = this._now();

    // Random pitch multiplier: 0.9 to 1.1 (+-10%)
    const pitchMult = 0.9 + Math.random() * 0.2;

    // Two quick bright tones (classic coin ding)
    const baseFreqs = [988, 1319]; // B5 -> E6
    baseFreqs.forEach((freq, i) => {
      const start = t + i * 0.07;
      const osc = this._osc('sine', freq * pitchMult);
      const g = this._gain(0);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.22, start + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.2);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.25);
    });

    // Soft overtone shimmer
    const shimmer = this._osc('sine', 2637 * pitchMult);
    const sg = this._gain(0);
    sg.gain.setValueAtTime(0.001, t + 0.07);
    sg.gain.linearRampToValueAtTime(0.06, t + 0.09);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    shimmer.connect(sg);
    sg.connect(this.sfxGain);
    shimmer.start(t + 0.07);
    shimmer.stop(t + 0.4);
  }

  // ─── ERROR: Gentle "nope" buzz (not scary!) ─────────────────────

  _playError() {
    const t = this._now();

    // Two low soft tones descending – "nuh-uh"
    const osc1 = this._osc('triangle', 280);
    const g1 = this._gain(0);
    g1.gain.setValueAtTime(0.001, t);
    g1.gain.linearRampToValueAtTime(0.15, t + 0.02);
    g1.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc1.connect(g1);
    g1.connect(this.sfxGain);
    osc1.start(t);
    osc1.stop(t + 0.15);

    const osc2 = this._osc('triangle', 220);
    const g2 = this._gain(0);
    g2.gain.setValueAtTime(0.001, t + 0.12);
    g2.gain.linearRampToValueAtTime(0.15, t + 0.14);
    g2.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc2.connect(g2);
    g2.connect(this.sfxGain);
    osc2.start(t + 0.12);
    osc2.stop(t + 0.32);
  }

  // ─── BONK: Gentle thud for failed placement — "Buttons" Boris ──

  _playBonk() {
    const t = this._now();
    // Soft low thump — not punishing, just a gentle "nope"
    const osc = this._osc('sine', 150);
    const g = this._gain(0);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(80, t + 0.1);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  // ─── SELECT: Soft click ─────────────────────────────────────────

  _playSelect() {
    const t = this._now();

    const osc = this._osc('sine', 1200);
    osc.frequency.exponentialRampToValueAtTime(800, t + 0.03);
    const g = this._gain(0);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.15, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.08);

    // Tiny noise click
    const noise = this._noiseSource(0.02);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'highpass';
    filt.frequency.value = 4000;
    const ng = this._gain(0);
    ng.gain.setValueAtTime(0.001, t);
    ng.gain.linearRampToValueAtTime(0.06, t + 0.003);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.02);
    noise.connect(filt);
    filt.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(t);
    noise.stop(t + 0.025);
  }

  // ─── HOVER: Very subtle tick ────────────────────────────────────

  _playHover() {
    const t = this._now();

    const osc = this._osc('sine', 1800);
    const g = this._gain(0);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.04, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.025);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.03);
  }

  // ─── MILESTONE: Triumphant fanfare ──────────────────────────────

  _playMilestone() {
    const t = this._now();

    // Three-note triumphant chord: C major spread
    const fanfareNotes = [
      { freq: 523.3, delay: 0,    dur: 0.5 },  // C5
      { freq: 659.3, delay: 0.12, dur: 0.45 }, // E5
      { freq: 784.0, delay: 0.24, dur: 0.4 },  // G5
      { freq: 1047,  delay: 0.36, dur: 0.55 }, // C6 – the big resolve
    ];

    fanfareNotes.forEach(({ freq, delay, dur }) => {
      const start = t + delay;

      // Main tone (triangle for warmth)
      const osc = this._osc('triangle', freq);
      const g = this._gain(0);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.2, start + 0.03);
      g.gain.setValueAtTime(0.2, start + dur * 0.5);
      g.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + dur + 0.05);

      // Octave shimmer layer
      const osc2 = this._osc('sine', freq * 2);
      const g2 = this._gain(0);
      g2.gain.setValueAtTime(0.001, start);
      g2.gain.linearRampToValueAtTime(0.06, start + 0.04);
      g2.gain.exponentialRampToValueAtTime(0.001, start + dur * 0.8);
      osc2.connect(g2);
      g2.connect(this.sfxGain);
      osc2.start(start);
      osc2.stop(start + dur + 0.05);
    });

    // Rising sparkle sweep at the end
    const sparkleStart = t + 0.36;
    for (let i = 0; i < 6; i++) {
      const s = this._osc('sine', 2000 + i * 400);
      const sg = this._gain(0);
      const st = sparkleStart + i * 0.04;
      sg.gain.setValueAtTime(0.001, st);
      sg.gain.linearRampToValueAtTime(0.04, st + 0.01);
      sg.gain.exponentialRampToValueAtTime(0.001, st + 0.15);
      s.connect(sg);
      sg.connect(this.sfxGain);
      s.start(st);
      s.stop(st + 0.18);
    }
  }

  // ─── MILESTONE BIG: Layered version — fanfare + sub-bass impact + noise swell
  // "Pixel" Pete: Big events need BIG sound. Layer it up!

  _playMilestoneBig() {
    // Play the original fanfare
    this._playMilestone();

    const t = this._now();

    // Sub-bass impact — felt more than heard, grounds the celebration
    const sub = this._osc('sine', 55);
    sub.frequency.exponentialRampToValueAtTime(30, t + 0.3);
    const subG = this._gain(0.3);
    subG.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    sub.connect(subG);
    subG.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + 0.45);

    // Noise swell — rising excitement before the sparkle
    const noise = this._noiseSource(0.5);
    const nf = this.ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.value = 800;
    nf.frequency.linearRampToValueAtTime(3000, t + 0.35);
    nf.Q.value = 1.2;
    const ng = this._gain(0);
    ng.gain.setValueAtTime(0.001, t);
    ng.gain.linearRampToValueAtTime(0.06, t + 0.3);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    noise.connect(nf);
    nf.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(t);
    noise.stop(t + 0.55);
  }

  // ─── FIREWORK: 3 burst variations — "Pixel" Pete: each one unique! ──

  _playFireworkVariant() {
    const variant = this._fireworkVariant % 3;
    this._fireworkVariant++;
    switch (variant) {
      case 0: this._playFireworkA(); break;
      case 1: this._playFireworkB(); break;
      case 2: this._playFireworkC(); break;
    }
  }

  // Firework A: Classic whistle-up then crackle burst
  _playFireworkA() {
    const t = this._now();

    // Rising whistle
    const whistle = this._osc('sine', 400);
    whistle.frequency.exponentialRampToValueAtTime(2000, t + 0.4);
    const wg = this._gain(0);
    wg.gain.setValueAtTime(0.001, t);
    wg.gain.linearRampToValueAtTime(0.12, t + 0.1);
    wg.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    whistle.connect(wg);
    wg.connect(this.sfxGain);
    whistle.start(t);
    whistle.stop(t + 0.5);

    // Burst — noise pop
    const burst = this._noiseSource(0.3);
    const bf = this.ctx.createBiquadFilter();
    bf.type = 'bandpass';
    bf.frequency.value = 2000;
    bf.Q.value = 0.5;
    const bg = this._gain(0);
    bg.gain.setValueAtTime(0.001, t + 0.4);
    bg.gain.linearRampToValueAtTime(0.18, t + 0.42);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    burst.connect(bf);
    bf.connect(bg);
    bg.connect(this.sfxGain);
    burst.start(t + 0.38);
    burst.stop(t + 0.75);

    // Crackle tail — high sparkles
    for (let i = 0; i < 4; i++) {
      const s = this._osc('sine', 1500 + Math.random() * 2000);
      const sg = this._gain(0);
      const st = t + 0.45 + i * 0.06;
      sg.gain.setValueAtTime(0.001, st);
      sg.gain.linearRampToValueAtTime(0.05, st + 0.01);
      sg.gain.exponentialRampToValueAtTime(0.001, st + 0.12);
      s.connect(sg);
      sg.connect(this.sfxGain);
      s.start(st);
      s.stop(st + 0.15);
    }
  }

  // Firework B: Deep boom then shimmer cascade
  _playFireworkB() {
    const t = this._now();

    // Quick rising tone
    const rise = this._osc('triangle', 300);
    rise.frequency.exponentialRampToValueAtTime(1200, t + 0.3);
    const rg = this._gain(0);
    rg.gain.setValueAtTime(0.001, t);
    rg.gain.linearRampToValueAtTime(0.08, t + 0.15);
    rg.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    rise.connect(rg);
    rg.connect(this.sfxGain);
    rise.start(t);
    rise.stop(t + 0.4);

    // Deep boom
    const boom = this._osc('sine', 100);
    boom.frequency.exponentialRampToValueAtTime(35, t + 0.55);
    const boomG = this._gain(0);
    boomG.gain.setValueAtTime(0.001, t + 0.3);
    boomG.gain.linearRampToValueAtTime(0.25, t + 0.32);
    boomG.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    boom.connect(boomG);
    boomG.connect(this.sfxGain);
    boom.start(t + 0.28);
    boom.stop(t + 0.65);

    // Shimmer cascade — descending sparkles
    for (let i = 0; i < 6; i++) {
      const freq = 3000 - i * 350 + Math.random() * 200;
      const s = this._osc('sine', freq);
      const sg = this._gain(0);
      const st = t + 0.35 + i * 0.07;
      sg.gain.setValueAtTime(0.001, st);
      sg.gain.linearRampToValueAtTime(0.04, st + 0.01);
      sg.gain.exponentialRampToValueAtTime(0.001, st + 0.25);
      s.connect(sg);
      sg.connect(this.sfxGain);
      s.start(st);
      s.stop(st + 0.3);
    }
  }

  // Firework C: Rapid pop-pop-pop cluster
  _playFireworkC() {
    const t = this._now();

    // Short whistle
    const whistle = this._osc('sine', 500);
    whistle.frequency.exponentialRampToValueAtTime(1500, t + 0.25);
    const wg = this._gain(0);
    wg.gain.setValueAtTime(0.001, t);
    wg.gain.linearRampToValueAtTime(0.1, t + 0.08);
    wg.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    whistle.connect(wg);
    wg.connect(this.sfxGain);
    whistle.start(t);
    whistle.stop(t + 0.35);

    // Rapid pop cluster — 5 quick pops
    for (let i = 0; i < 5; i++) {
      const popTime = t + 0.25 + i * 0.05;
      const pop = this._osc('sine', 800 + Math.random() * 600);
      pop.frequency.exponentialRampToValueAtTime(400, popTime + 0.03);
      const pg = this._gain(0);
      pg.gain.setValueAtTime(0.001, popTime);
      pg.gain.linearRampToValueAtTime(0.15, popTime + 0.005);
      pg.gain.exponentialRampToValueAtTime(0.001, popTime + 0.06);
      pop.connect(pg);
      pg.connect(this.sfxGain);
      pop.start(popTime);
      pop.stop(popTime + 0.08);

      // Noise snap per pop
      const snap = this._noiseSource(0.03);
      const sf = this.ctx.createBiquadFilter();
      sf.type = 'highpass';
      sf.frequency.value = 3000;
      const sg = this._gain(0);
      sg.gain.setValueAtTime(0.001, popTime);
      sg.gain.linearRampToValueAtTime(0.08, popTime + 0.003);
      sg.gain.exponentialRampToValueAtTime(0.001, popTime + 0.025);
      snap.connect(sf);
      sf.connect(sg);
      sg.connect(this.sfxGain);
      snap.start(popTime);
      snap.stop(popTime + 0.03);
    }
  }

  // ─── DEMOLISH: Soft crumble — gentle for a zen game ──────────────
  // "Beats" Benny: DUSTY ROSE fading to WARM SAND. A soft goodbye.

  _playDemolish() {
    const t = this._now();

    // Gentle descending tone — triangle instead of sawtooth, softer
    const fall = this._osc('triangle', 280);
    fall.frequency.exponentialRampToValueAtTime(80, t + 0.4);
    const fg = this._gain(0);
    fg.gain.setValueAtTime(0.001, t);
    fg.gain.linearRampToValueAtTime(0.1, t + 0.03);
    fg.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    fall.connect(fg);
    fg.connect(this.sfxGain);
    fall.start(t);
    fall.stop(t + 0.5);

    // Soft sandy crumble — filtered low, like pouring sand
    const noise = this._noiseSource(0.5);
    const nf = this.ctx.createBiquadFilter();
    nf.type = 'lowpass';
    nf.frequency.value = 400;
    nf.frequency.exponentialRampToValueAtTime(120, t + 0.45);
    nf.Q.value = 0.5;
    const ng = this._gain(0);
    ng.gain.setValueAtTime(0.001, t + 0.02);
    ng.gain.linearRampToValueAtTime(0.06, t + 0.08);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    noise.connect(nf);
    nf.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(t);
    noise.stop(t + 0.55);

    // Tiny pebble taps — soft sine plinks
    const taps = [0.15, 0.25, 0.33, 0.38];
    taps.forEach((d) => {
      const tap = this._osc('sine', 300 + Math.random() * 150);
      tap.frequency.exponentialRampToValueAtTime(120, t + d + 0.04);
      const tg = this._gain(0);
      const tapTime = t + d;
      tg.gain.setValueAtTime(0.001, tapTime);
      tg.gain.linearRampToValueAtTime(0.035, tapTime + 0.005);
      tg.gain.exponentialRampToValueAtTime(0.001, tapTime + 0.06);
      tap.connect(tg);
      tg.connect(this.sfxGain);
      tap.start(tapTime);
      tap.stop(tapTime + 0.08);
    });
  }

  // ─── POPULATION MILESTONE: Warm rising chord — community arriving ──
  // "Beats" Benny: This one is DEEP INDIGO fading to warm gold.
  // Can you HEAR that shade of blue?

  _playPopulationMilestone() {
    const t = this._now();

    // Warm rising chord: starts low, adds harmonics building upward
    // C3 -> E3 -> G3 -> B3 -> D4, staggered entries with swell
    const harmonyNotes = [
      { freq: 130.81, delay: 0.0,  dur: 1.4 },  // C3  — the foundation
      { freq: 164.81, delay: 0.15, dur: 1.25 },  // E3  — warmth enters
      { freq: 196.00, delay: 0.30, dur: 1.1 },   // G3  — fullness
      { freq: 246.94, delay: 0.45, dur: 0.95 },   // B3  — brightness creeping in
      { freq: 293.66, delay: 0.60, dur: 0.8 },    // D4  — the hopeful top
    ];

    harmonyNotes.forEach(({ freq, delay, dur }) => {
      const start = t + delay;

      // Main warm tone — triangle for that cozy blanket texture
      const osc = this._osc('triangle', freq);
      osc.detune.value = -3 + Math.random() * 6;
      const g = this._gain(0);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.18, start + dur * 0.4);   // slow swell up
      g.gain.setValueAtTime(0.18, start + dur * 0.6);
      g.gain.exponentialRampToValueAtTime(0.001, start + dur);

      // Warm low-pass — keep it soft and round
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 800 + freq * 0.5;
      lp.Q.value = 0.6;

      osc.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + dur + 0.1);

      // Detuned pair for richness — MORE REVERB energy
      const osc2 = this._osc('sine', freq);
      osc2.detune.value = 7;
      const g2 = this._gain(0);
      g2.gain.setValueAtTime(0.001, start + 0.05);
      g2.gain.linearRampToValueAtTime(0.06, start + dur * 0.45);
      g2.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc2.connect(g2);
      g2.connect(this.sfxGain);
      osc2.start(start + 0.05);
      osc2.stop(start + dur + 0.1);
    });

    // Gentle chime at the end — like a bell welcoming new citizens
    const chimeStart = t + 1.0;
    const chimeFreqs = [1046.5, 1318.5]; // C6, E6 — major third sparkle
    chimeFreqs.forEach((freq, i) => {
      const cs = chimeStart + i * 0.04;
      const chime = this._osc('sine', freq);
      const cg = this._gain(0);
      cg.gain.setValueAtTime(0.001, cs);
      cg.gain.linearRampToValueAtTime(0.08, cs + 0.01);
      cg.gain.exponentialRampToValueAtTime(0.001, cs + 0.45);
      chime.connect(cg);
      cg.connect(this.sfxGain);
      chime.start(cs);
      chime.stop(cs + 0.5);
    });
  }

  // ─── ZONE BONUS: Satisfying ascending arpeggio — like sunlight ────
  // "Beats" Benny: Three notes of pure GOLDEN YELLOW.

  _playZoneBonus() {
    const t = this._now();

    // Major triad arpeggio — C5, E5, G5 — clean and bright
    const arpeggioNotes = [
      { freq: 523.25, delay: 0.0 },   // C5
      { freq: 659.26, delay: 0.15 },  // E5
      { freq: 783.99, delay: 0.30 },  // G5
    ];

    arpeggioNotes.forEach(({ freq, delay }) => {
      const start = t + delay;
      const osc = this._osc('sine', freq);
      const g = this._gain(0);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.2, start + 0.015);
      g.gain.setValueAtTime(0.18, start + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.35);

      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.4);
    });

    // Shimmer/sparkle at the end — high sine cluster with fast decay
    const sparkleStart = t + 0.42;
    for (let i = 0; i < 4; i++) {
      const sFreq = 1568 + Math.random() * 1200; // G6-ish range, randomized
      const sStart = sparkleStart + i * 0.03;
      const s = this._osc('sine', sFreq);
      const sg = this._gain(0);
      sg.gain.setValueAtTime(0.001, sStart);
      sg.gain.linearRampToValueAtTime(0.04 + Math.random() * 0.03, sStart + 0.008);
      sg.gain.exponentialRampToValueAtTime(0.001, sStart + 0.2 + Math.random() * 0.15);
      s.connect(sg);
      sg.connect(this.sfxGain);
      s.start(sStart);
      s.stop(sStart + 0.4);
    }
  }

  // ─── UTILITY CONNECT: Dispatcher — picks power or water ───────────

  _playUtilityConnect(type) {
    if (type === 'water') {
      this._playWaterConnect();
    } else {
      this._playPowerConnect();
    }
  }

  // ─── POWER CONNECT: Electric zap with satisfying click ────────────
  // "Beats" Benny: ELECTRIC CYAN. Snappy. Like static on a wool sweater.

  _playPowerConnect() {
    const t = this._now();

    // Quick oscillator sweep up — the "zap"
    const zap = this._osc('sawtooth', 80);
    zap.frequency.exponentialRampToValueAtTime(2400, t + 0.06);
    zap.frequency.exponentialRampToValueAtTime(400, t + 0.1);

    // Bandpass to tame the sawtooth into a buzzy zap
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1200;
    bp.Q.value = 2.0;

    const zapGain = this._gain(0);
    zapGain.gain.setValueAtTime(0.001, t);
    zapGain.gain.linearRampToValueAtTime(0.15, t + 0.01);
    zapGain.gain.exponentialRampToValueAtTime(0.04, t + 0.06);
    zapGain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);

    zap.connect(bp);
    bp.connect(zapGain);
    zapGain.connect(this.sfxGain);
    zap.start(t);
    zap.stop(t + 0.15);

    // Brief electrical buzz — noise burst through narrow bandpass
    const noise = this._noiseSource(0.08);
    const nf = this.ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.value = 3000;
    nf.Q.value = 3.0;
    const ng = this._gain(0);
    ng.gain.setValueAtTime(0.001, t);
    ng.gain.linearRampToValueAtTime(0.08, t + 0.005);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    noise.connect(nf);
    nf.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(t);
    noise.stop(t + 0.08);

    // Satisfying "click" at the end — quick sine pop
    const clickTime = t + 0.1;
    const click = this._osc('sine', 1800);
    click.frequency.exponentialRampToValueAtTime(600, clickTime + 0.02);
    const cg = this._gain(0);
    cg.gain.setValueAtTime(0.001, clickTime);
    cg.gain.linearRampToValueAtTime(0.12, clickTime + 0.003);
    cg.gain.exponentialRampToValueAtTime(0.001, clickTime + 0.04);
    click.connect(cg);
    cg.connect(this.sfxGain);
    click.start(clickTime);
    click.stop(clickTime + 0.06);
  }

  // ─── WATER CONNECT: Gentle droplet plop ───────────────────────────
  // "Beats" Benny: AQUAMARINE. Soft as a raindrop on still water.

  _playWaterConnect() {
    const t = this._now();

    // Sine with quick pitch drop — classic water droplet
    const drop = this._osc('sine', 1400);
    drop.frequency.exponentialRampToValueAtTime(300, t + 0.12);

    const dg = this._gain(0);
    dg.gain.setValueAtTime(0.001, t);
    dg.gain.linearRampToValueAtTime(0.2, t + 0.005);
    dg.gain.exponentialRampToValueAtTime(0.001, t + 0.2);

    drop.connect(dg);
    dg.connect(this.sfxGain);
    drop.start(t);
    drop.stop(t + 0.25);

    // Soft resonant ripple — second sine slightly delayed
    const ripple = this._osc('sine', 800);
    ripple.frequency.exponentialRampToValueAtTime(200, t + 0.2);
    const rg = this._gain(0);
    rg.gain.setValueAtTime(0.001, t + 0.03);
    rg.gain.linearRampToValueAtTime(0.08, t + 0.04);
    rg.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    ripple.connect(rg);
    rg.connect(this.sfxGain);
    ripple.start(t + 0.03);
    ripple.stop(t + 0.3);

    // Very subtle noise splash — filtered low for that watery texture
    const splash = this._noiseSource(0.1);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 600;
    lp.Q.value = 1.0;
    const sg = this._gain(0);
    sg.gain.setValueAtTime(0.001, t + 0.01);
    sg.gain.linearRampToValueAtTime(0.04, t + 0.02);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    splash.connect(lp);
    lp.connect(sg);
    sg.connect(this.sfxGain);
    splash.start(t + 0.01);
    splash.stop(t + 0.12);
  }

  // ─── HAPPINESS CHIME: Ethereal wind chime — peace in sound ────────
  // "Beats" Benny: LAVENDER and SILVER. With SO MUCH REVERB it floats.

  _playHappinessChime() {
    const t = this._now();

    // 3-4 quick descending high-frequency sine tones — wind chime feel
    // Randomized pitches from a pentatonic pool for natural variation
    const chimePool = [2093, 1760, 1568, 1318.5, 1174.7, 1046.5]; // C7 down to C6
    const noteCount = 3 + Math.floor(Math.random() * 2); // 3 or 4 notes

    // Pick random descending subset
    const startIdx = Math.floor(Math.random() * 2); // start near top
    for (let i = 0; i < noteCount; i++) {
      const idx = Math.min(startIdx + i, chimePool.length - 1);
      const freq = chimePool[idx] + (Math.random() * 40 - 20); // slight detuning
      const noteStart = t + i * 0.1;

      const osc = this._osc('sine', freq);
      const g = this._gain(0);
      g.gain.setValueAtTime(0.001, noteStart);
      g.gain.linearRampToValueAtTime(0.07 + Math.random() * 0.04, noteStart + 0.008);
      // Long tail — lots of reverb-like decay. Can you HEAR that shade of blue?
      g.gain.exponentialRampToValueAtTime(0.001, noteStart + 0.6 + Math.random() * 0.4);

      // Gentle high-pass to keep it airy and ethereal
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 800;
      hp.Q.value = 0.3;

      osc.connect(hp);
      hp.connect(g);
      g.connect(this.sfxGain);
      osc.start(noteStart);
      osc.stop(noteStart + 1.2);

      // Ghost overtone for each note — octave above, very quiet, longer tail
      const ghost = this._osc('sine', freq * 2);
      const gg = this._gain(0);
      gg.gain.setValueAtTime(0.001, noteStart + 0.01);
      gg.gain.linearRampToValueAtTime(0.015, noteStart + 0.02);
      gg.gain.exponentialRampToValueAtTime(0.001, noteStart + 0.9 + Math.random() * 0.3);
      ghost.connect(gg);
      gg.connect(this.sfxGain);
      ghost.start(noteStart + 0.01);
      ghost.stop(noteStart + 1.5);
    }
  }

  // ─── SHUTTER: Quick mechanical click for photo mode ──────────────
  // "Beats" Benny: CHROME SILVER. The satisfying snap of a polaroid.

  _playShutter() {
    const t = this._now();

    // Sharp click — very short noise burst through highpass
    const click = this._noiseSource(0.03);
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3000;
    hp.Q.value = 1.0;
    const cg = this._gain(0);
    cg.gain.setValueAtTime(0.001, t);
    cg.gain.linearRampToValueAtTime(0.18, t + 0.002);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.025);
    click.connect(hp);
    hp.connect(cg);
    cg.connect(this.sfxGain);
    click.start(t);
    click.stop(t + 0.03);

    // Mechanical body — low thunk for the shutter mechanism feel
    const body = this._osc('sine', 600);
    body.frequency.exponentialRampToValueAtTime(200, t + 0.03);
    const bg = this._gain(0);
    bg.gain.setValueAtTime(0.001, t);
    bg.gain.linearRampToValueAtTime(0.12, t + 0.003);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    body.connect(bg);
    bg.connect(this.sfxGain);
    body.start(t);
    body.stop(t + 0.06);

    // Second click — the shutter closing (slightly delayed)
    const click2 = this._noiseSource(0.02);
    const hp2 = this.ctx.createBiquadFilter();
    hp2.type = 'highpass';
    hp2.frequency.value = 4000;
    hp2.Q.value = 0.8;
    const cg2 = this._gain(0);
    cg2.gain.setValueAtTime(0.001, t + 0.04);
    cg2.gain.linearRampToValueAtTime(0.1, t + 0.042);
    cg2.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    click2.connect(hp2);
    hp2.connect(cg2);
    cg2.connect(this.sfxGain);
    click2.start(t + 0.035);
    click2.stop(t + 0.065);
  }

  // ─── MENU SELECT: Soft blip for menu button clicks ─────────────
  // "Beats" Benny: SOFT MINT. Gentle enough you could press it 100 times.

  _playMenuSelect() {
    const t = this._now();

    // Soft rising blip — sine sweep up
    const osc = this._osc('sine', 440);
    osc.frequency.exponentialRampToValueAtTime(660, t + 0.04);
    const g = this._gain(0);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.1, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.1);

    // Tiny harmonic — octave above for brightness
    const harm = this._osc('sine', 880);
    harm.frequency.exponentialRampToValueAtTime(1320, t + 0.04);
    const hg = this._gain(0);
    hg.gain.setValueAtTime(0.001, t);
    hg.gain.linearRampToValueAtTime(0.03, t + 0.008);
    hg.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    harm.connect(hg);
    hg.connect(this.sfxGain);
    harm.start(t);
    harm.stop(t + 0.08);
  }

  // ─── TOOL SWITCH: Soft click/mode change — like toggling a light switch ──
  // "Beats" Benny: COOL GREY shifting to POWDER BLUE. A gentle mode shift.

  _playToolSwitch() {
    const t = this._now();

    // Soft click — short sine with quick pitch drop
    const click = this._osc('sine', 900);
    click.frequency.exponentialRampToValueAtTime(600, t + 0.04);
    const cg = this._gain(0);
    cg.gain.setValueAtTime(0.001, t);
    cg.gain.linearRampToValueAtTime(0.1, t + 0.005);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    click.connect(cg);
    cg.connect(this.sfxGain);
    click.start(t);
    click.stop(t + 0.08);

    // Tiny airy puff — filtered noise for texture
    const noise = this._noiseSource(0.03);
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 3000;
    hp.Q.value = 0.8;
    const ng = this._gain(0);
    ng.gain.setValueAtTime(0.001, t);
    ng.gain.linearRampToValueAtTime(0.04, t + 0.004);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.025);
    noise.connect(hp);
    hp.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(t);
    noise.stop(t + 0.03);
  }

  // ─── BULLDOZE: Gentle crumble — softer than demolish, kid-friendly ──
  // "Beats" Benny: SOFT TERRACOTTA. Like a sandcastle being gently swept away.

  _playBulldoze() {
    const t = this._now();

    // Gentle descending tone — softer and shorter than demolish
    const fall = this._osc('triangle', 220);
    fall.frequency.exponentialRampToValueAtTime(100, t + 0.25);
    const fg = this._gain(0);
    fg.gain.setValueAtTime(0.001, t);
    fg.gain.linearRampToValueAtTime(0.08, t + 0.02);
    fg.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    fall.connect(fg);
    fg.connect(this.sfxGain);
    fall.start(t);
    fall.stop(t + 0.35);

    // Soft sandy swoosh — very gentle filtered noise
    const noise = this._noiseSource(0.3);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 350;
    lp.frequency.exponentialRampToValueAtTime(100, t + 0.3);
    lp.Q.value = 0.4;
    const ng = this._gain(0);
    ng.gain.setValueAtTime(0.001, t + 0.01);
    ng.gain.linearRampToValueAtTime(0.04, t + 0.06);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    noise.connect(lp);
    lp.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(t);
    noise.stop(t + 0.35);

    // Two tiny pebble taps
    const taps = [0.1, 0.18];
    taps.forEach((d) => {
      const tap = this._osc('sine', 250 + Math.random() * 100);
      tap.frequency.exponentialRampToValueAtTime(100, t + d + 0.03);
      const tg = this._gain(0);
      const tapTime = t + d;
      tg.gain.setValueAtTime(0.001, tapTime);
      tg.gain.linearRampToValueAtTime(0.025, tapTime + 0.004);
      tg.gain.exponentialRampToValueAtTime(0.001, tapTime + 0.04);
      tap.connect(tg);
      tg.connect(this.sfxGain);
      tap.start(tapTime);
      tap.stop(tapTime + 0.06);
    });
  }

  // ─── INSPECT: Soft chime — curious, informational ──────────────────
  // "Beats" Benny: PALE GOLD. Like tapping a tiny crystal bell.

  _playInspect() {
    const t = this._now();

    // Clear bell tone — sine at a bright but gentle frequency
    const bell = this._osc('sine', 1047); // C6
    const bg = this._gain(0);
    bg.gain.setValueAtTime(0.001, t);
    bg.gain.linearRampToValueAtTime(0.1, t + 0.008);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    bell.connect(bg);
    bg.connect(this.sfxGain);
    bell.start(t);
    bell.stop(t + 0.4);

    // Harmonic fifth above — adds bell-like quality
    const fifth = this._osc('sine', 1568); // G6
    const fg = this._gain(0);
    fg.gain.setValueAtTime(0.001, t + 0.005);
    fg.gain.linearRampToValueAtTime(0.04, t + 0.015);
    fg.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    fifth.connect(fg);
    fg.connect(this.sfxGain);
    fifth.start(t);
    fifth.stop(t + 0.35);
  }

  // ─── DASHBOARD OPEN: Subtle whoosh — like opening a scroll ─────────
  // "Beats" Benny: IVORY fading to PARCHMENT. Soft paper unfolding.

  _playDashboardOpen() {
    const t = this._now();

    // Rising filtered noise swoosh
    const noise = this._noiseSource(0.2);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 600;
    bp.frequency.linearRampToValueAtTime(2000, t + 0.15);
    bp.Q.value = 1.2;
    const ng = this._gain(0);
    ng.gain.setValueAtTime(0.001, t);
    ng.gain.linearRampToValueAtTime(0.05, t + 0.08);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(t);
    noise.stop(t + 0.25);

    // Soft rising tone to give it direction
    const rise = this._osc('sine', 400);
    rise.frequency.exponentialRampToValueAtTime(700, t + 0.12);
    const rg = this._gain(0);
    rg.gain.setValueAtTime(0.001, t);
    rg.gain.linearRampToValueAtTime(0.06, t + 0.04);
    rg.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    rise.connect(rg);
    rg.connect(this.sfxGain);
    rise.start(t);
    rise.stop(t + 0.18);
  }

  // ─── DASHBOARD CLOSE: Reverse whoosh — settling back down ──────────
  // "Beats" Benny: PARCHMENT fading to IVORY. Softly closing the book.

  _playDashboardClose() {
    const t = this._now();

    // Descending filtered noise swoosh
    const noise = this._noiseSource(0.18);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2000;
    bp.frequency.exponentialRampToValueAtTime(500, t + 0.15);
    bp.Q.value = 1.2;
    const ng = this._gain(0);
    ng.gain.setValueAtTime(0.001, t);
    ng.gain.linearRampToValueAtTime(0.04, t + 0.05);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(t);
    noise.stop(t + 0.22);

    // Soft descending tone
    const fall = this._osc('sine', 650);
    fall.frequency.exponentialRampToValueAtTime(350, t + 0.12);
    const fg = this._gain(0);
    fg.gain.setValueAtTime(0.001, t);
    fg.gain.linearRampToValueAtTime(0.05, t + 0.03);
    fg.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    fall.connect(fg);
    fg.connect(this.sfxGain);
    fall.start(t);
    fall.stop(t + 0.17);
  }

  // ─── TOAST: Very subtle ding — tiny milestone notification ─────────
  // "Beats" Benny: SOFT PEACH. Like a single drop of sunshine hitting glass.

  _playToast() {
    const t = this._now();

    // Single gentle high tone — much subtler than milestone fanfare
    const ding = this._osc('sine', 880); // A5
    const dg = this._gain(0);
    dg.gain.setValueAtTime(0.001, t);
    dg.gain.linearRampToValueAtTime(0.07, t + 0.006);
    dg.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    ding.connect(dg);
    dg.connect(this.sfxGain);
    ding.start(t);
    ding.stop(t + 0.3);

    // Ghost overtone for warmth
    const ghost = this._osc('sine', 1760); // A6
    const gg = this._gain(0);
    gg.gain.setValueAtTime(0.001, t + 0.005);
    gg.gain.linearRampToValueAtTime(0.02, t + 0.012);
    gg.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    ghost.connect(gg);
    gg.connect(this.sfxGain);
    ghost.start(t + 0.005);
    ghost.stop(t + 0.25);
  }

  // ─── ROCKET LAUNCH: Whooshing ascent with rumble and sparkle ─────
  // "Beats" Benny: VERMILLION to TANGERINE to WHITE. Pure vertical joy.

  _playRocketLaunch() {
    const t = this._now();

    // Low rumble — the launchpad shaking
    const rumble = this._osc('triangle', 60);
    rumble.frequency.exponentialRampToValueAtTime(40, t + 0.8);
    const rg = this._gain(0);
    rg.gain.setValueAtTime(0.001, t);
    rg.gain.linearRampToValueAtTime(0.12, t + 0.1);
    rg.gain.setValueAtTime(0.1, t + 0.5);
    rg.gain.exponentialRampToValueAtTime(0.001, t + 1.0);
    rumble.connect(rg);
    rg.connect(this.sfxGain);
    rumble.start(t);
    rumble.stop(t + 1.1);

    // Rising whoosh — filtered noise sweeping upward
    const whoosh = this._noiseSource(1.2);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 400;
    bp.frequency.exponentialRampToValueAtTime(3000, t + 0.8);
    bp.Q.value = 0.8;
    const wg = this._gain(0);
    wg.gain.setValueAtTime(0.001, t);
    wg.gain.linearRampToValueAtTime(0.08, t + 0.15);
    wg.gain.setValueAtTime(0.07, t + 0.6);
    wg.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
    whoosh.connect(bp);
    bp.connect(wg);
    wg.connect(this.sfxGain);
    whoosh.start(t);
    whoosh.stop(t + 1.2);

    // Rising tone — the rocket ascending
    const rise = this._osc('sine', 200);
    rise.frequency.exponentialRampToValueAtTime(800, t + 0.7);
    rise.frequency.exponentialRampToValueAtTime(2000, t + 1.0);
    const riG = this._gain(0);
    riG.gain.setValueAtTime(0.001, t + 0.05);
    riG.gain.linearRampToValueAtTime(0.08, t + 0.2);
    riG.gain.exponentialRampToValueAtTime(0.001, t + 1.0);
    rise.connect(riG);
    riG.connect(this.sfxGain);
    rise.start(t + 0.05);
    rise.stop(t + 1.1);

    // Sparkle trail — tiny high tones as it fades into sky
    for (let i = 0; i < 4; i++) {
      const st = t + 0.7 + i * 0.08;
      const sparkle = this._osc('sine', 1800 + Math.random() * 1200);
      const sg = this._gain(0);
      sg.gain.setValueAtTime(0.001, st);
      sg.gain.linearRampToValueAtTime(0.03, st + 0.01);
      sg.gain.exponentialRampToValueAtTime(0.001, st + 0.15);
      sparkle.connect(sg);
      sg.connect(this.sfxGain);
      sparkle.start(st);
      sparkle.stop(st + 0.2);
    }
  }

  // ─── SHOOTING STAR: Ethereal twinkle — barely there, magical ───────
  // "Beats" Benny: SILVER STARDUST on MIDNIGHT INDIGO. A whispered wish.

  _playShootingStar() {
    const t = this._now();

    // Quick descending shimmer — like a tiny bell falling through the sky
    const shimmer = this._osc('sine', 2400);
    shimmer.frequency.exponentialRampToValueAtTime(1200, t + 0.3);
    const sg = this._gain(0);
    sg.gain.setValueAtTime(0.001, t);
    sg.gain.linearRampToValueAtTime(0.04, t + 0.02);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.4);

    // Highpass to keep it airy and celestial
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1000;
    hp.Q.value = 0.3;

    shimmer.connect(hp);
    hp.connect(sg);
    sg.connect(this.sfxGain);
    shimmer.start(t);
    shimmer.stop(t + 0.5);

    // Ghost overtone — octave above, barely audible
    const ghost = this._osc('sine', 3600);
    ghost.frequency.exponentialRampToValueAtTime(2000, t + 0.25);
    const gg = this._gain(0);
    gg.gain.setValueAtTime(0.001, t + 0.01);
    gg.gain.linearRampToValueAtTime(0.015, t + 0.03);
    gg.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    ghost.connect(gg);
    gg.connect(this.sfxGain);
    ghost.start(t + 0.01);
    ghost.stop(t + 0.4);
  }

  // ─── TIER UNLOCK: Ascending chime fanfare — new era begins ──────
  // "Beats" Benny: DEEP AMBER rising to BRILLIANT GOLD. A door opening.

  _playTierUnlock(tier) {
    const t = this._now();
    // Pitch scales with tier — higher tier = brighter, more notes
    const basePitch = 1.0 + (tier - 2) * 0.15;

    // Ascending pentatonic fanfare — more notes for higher tiers
    const scale = [261.6, 329.6, 392.0, 523.3, 659.3];
    const noteCount = Math.min(3 + tier, scale.length);
    const spacing = 0.1;

    for (let i = 0; i < noteCount; i++) {
      const freq = scale[i] * basePitch;
      const start = t + i * spacing;

      // Main tone — triangle for warmth
      const osc = this._osc('triangle', freq);
      const g = this._gain(0);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.18, start + 0.02);
      g.gain.setValueAtTime(0.15, start + 0.15);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.4);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.45);

      // Octave shimmer
      const shim = this._osc('sine', freq * 2);
      const sg = this._gain(0);
      sg.gain.setValueAtTime(0.001, start + 0.01);
      sg.gain.linearRampToValueAtTime(0.05, start + 0.03);
      sg.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      shim.connect(sg);
      sg.connect(this.sfxGain);
      shim.start(start + 0.01);
      shim.stop(start + 0.4);
    }

    // Resolve chord at the end — warm major triad
    const resolveTime = t + noteCount * spacing;
    const chordFreqs = [scale[0] * basePitch, scale[1] * basePitch, scale[2] * basePitch];
    chordFreqs.forEach((freq) => {
      const osc = this._osc('sine', freq * 2);
      const g = this._gain(0);
      g.gain.setValueAtTime(0.001, resolveTime);
      g.gain.linearRampToValueAtTime(0.08, resolveTime + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, resolveTime + 0.6);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(resolveTime);
      osc.stop(resolveTime + 0.65);
    });

    // Sparkle dust at the end
    for (let i = 0; i < 5; i++) {
      const st = resolveTime + 0.05 + i * 0.05;
      const sparkle = this._osc('sine', 1800 + Math.random() * 1500);
      const spG = this._gain(0);
      spG.gain.setValueAtTime(0.001, st);
      spG.gain.linearRampToValueAtTime(0.03, st + 0.008);
      spG.gain.exponentialRampToValueAtTime(0.001, st + 0.18);
      sparkle.connect(spG);
      spG.connect(this.sfxGain);
      sparkle.start(st);
      sparkle.stop(st + 0.22);
    }
  }

  // ─── CONSTRUCTION START: Soft foundation thunk — satisfying first step ──
  // "Beats" Benny: WARM CEDAR. Like placing the first wooden block.

  _playConstructionStart() {
    const t = this._now();

    // Solid thunk — triangle sweep down for that woody impact
    const thunk = this._osc('triangle', 180);
    thunk.frequency.exponentialRampToValueAtTime(55, t + 0.1);
    const tg = this._gain(0);
    tg.gain.setValueAtTime(0.001, t);
    tg.gain.linearRampToValueAtTime(0.15, t + 0.005);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    thunk.connect(tg);
    tg.connect(this.sfxGain);
    thunk.start(t);
    thunk.stop(t + 0.2);

    // Quick bright tap on top — gives it a snap
    const tap = this._osc('sine', 700);
    tap.frequency.exponentialRampToValueAtTime(400, t + 0.03);
    const tapG = this._gain(0);
    tapG.gain.setValueAtTime(0.001, t);
    tapG.gain.linearRampToValueAtTime(0.08, t + 0.003);
    tapG.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    tap.connect(tapG);
    tapG.connect(this.sfxGain);
    tap.start(t);
    tap.stop(t + 0.07);

    // Tiny dust puff — filtered noise
    const dust = this._noiseSource(0.04);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 800;
    lp.Q.value = 0.5;
    const dg = this._gain(0);
    dg.gain.setValueAtTime(0.001, t);
    dg.gain.linearRampToValueAtTime(0.04, t + 0.005);
    dg.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
    dust.connect(lp);
    lp.connect(dg);
    dg.connect(this.sfxGain);
    dust.start(t);
    dust.stop(t + 0.04);
  }

  // ─── CONSTRUCTION LOOP: Rhythmic wooden tapping — blocks being stacked ──
  // "Beats" Benny: HONEY OAK rhythm. Tap-tap-tap like a tiny carpenter.

  _playConstructionLoop() {
    const t = this._now();
    const totalDuration = 3.0;
    const tapCount = 12;
    const baseInterval = totalDuration / tapCount;

    for (let i = 0; i < tapCount; i++) {
      // Vary timing slightly for natural feel
      const jitter = (Math.random() - 0.5) * 0.04;
      const tapTime = t + i * baseInterval + jitter;

      // Alternate between two tones — high tap and low tap
      const isHigh = i % 2 === 0;
      const freq = isHigh ? 500 + Math.random() * 100 : 350 + Math.random() * 80;

      const osc = this._osc('triangle', freq);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.6, tapTime + 0.04);
      const g = this._gain(0);
      // Fade overall volume down slightly toward the end
      const envPeak = 0.07 - i * 0.002;
      g.gain.setValueAtTime(0.001, tapTime);
      g.gain.linearRampToValueAtTime(Math.max(0.03, envPeak), tapTime + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, tapTime + 0.06);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(tapTime);
      osc.stop(tapTime + 0.08);

      // Tiny noise click per tap — wood texture
      if (i % 3 === 0) {
        const click = this._noiseSource(0.02);
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 2000;
        hp.Q.value = 0.5;
        const cg = this._gain(0);
        cg.gain.setValueAtTime(0.001, tapTime);
        cg.gain.linearRampToValueAtTime(0.025, tapTime + 0.002);
        cg.gain.exponentialRampToValueAtTime(0.001, tapTime + 0.018);
        click.connect(hp);
        hp.connect(cg);
        cg.connect(this.sfxGain);
        click.start(tapTime);
        click.stop(tapTime + 0.02);
      }
    }
  }

  // ─── CONSTRUCTION COMPLETE: Ta-da! chime — building is born ────────
  // "Beats" Benny: SUNRISE GOLD bursting into CONFETTI PINK. It's alive!

  _playConstructionComplete() {
    const t = this._now();

    // Quick ascending 3-note fanfare — brighter than place sound
    const notes = [
      { freq: 523.3, delay: 0.0 },   // C5
      { freq: 659.3, delay: 0.08 },  // E5
      { freq: 784.0, delay: 0.16 },  // G5
    ];

    notes.forEach(({ freq, delay }) => {
      const start = t + delay;
      const osc = this._osc('triangle', freq);
      const g = this._gain(0);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.15, start + 0.015);
      g.gain.setValueAtTime(0.12, start + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.35);
    });

    // Resolve chord — major triad rings out
    const chordTime = t + 0.24;
    const chordFreqs = [523.3, 659.3, 784.0]; // C5 E5 G5
    chordFreqs.forEach((freq) => {
      const osc = this._osc('sine', freq);
      const g = this._gain(0);
      g.gain.setValueAtTime(0.001, chordTime);
      g.gain.linearRampToValueAtTime(0.06, chordTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, chordTime + 0.5);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(chordTime);
      osc.stop(chordTime + 0.55);
    });

    // Sparkle dust — high sine plinks
    for (let i = 0; i < 4; i++) {
      const st = chordTime + 0.05 + i * 0.06;
      const sparkle = this._osc('sine', 1600 + Math.random() * 1200);
      const sg = this._gain(0);
      sg.gain.setValueAtTime(0.001, st);
      sg.gain.linearRampToValueAtTime(0.035, st + 0.008);
      sg.gain.exponentialRampToValueAtTime(0.001, st + 0.15);
      sparkle.connect(sg);
      sg.connect(this.sfxGain);
      sparkle.start(st);
      sparkle.stop(st + 0.18);
    }

    // Soft bass foundation — grounds the celebration
    const bass = this._osc('sine', 130.8); // C3
    const bg = this._gain(0);
    bg.gain.setValueAtTime(0.001, chordTime);
    bg.gain.linearRampToValueAtTime(0.06, chordTime + 0.03);
    bg.gain.exponentialRampToValueAtTime(0.001, chordTime + 0.4);
    bass.connect(bg);
    bg.connect(this.sfxGain);
    bass.start(chordTime);
    bass.stop(chordTime + 0.45);
  }

  // ─── VIEW ROTATE: Soft swivel whoosh — turning the world gently ─────
  // "Beats" Benny: COOL SLATE sweeping to POWDER GREY. Like turning a page.

  _playViewRotate() {
    const t = this._now();

    // Quick filtered noise swoosh — bandpass sweep for the swivel feel
    const whoosh = this._noiseSource(0.3);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 800;
    bp.frequency.linearRampToValueAtTime(1800, t + 0.12);
    bp.frequency.linearRampToValueAtTime(600, t + 0.25);
    bp.Q.value = 1.0;
    const wg = this._gain(0);
    wg.gain.setValueAtTime(0.001, t);
    wg.gain.linearRampToValueAtTime(0.045, t + 0.06);
    wg.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    whoosh.connect(bp);
    bp.connect(wg);
    wg.connect(this.sfxGain);
    whoosh.start(t);
    whoosh.stop(t + 0.3);

    // Soft tonal anchor — sine that sweeps slightly for movement feel
    const tone = this._osc('sine', 500);
    tone.frequency.exponentialRampToValueAtTime(400, t + 0.2);
    const tg = this._gain(0);
    tg.gain.setValueAtTime(0.001, t);
    tg.gain.linearRampToValueAtTime(0.03, t + 0.04);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    tone.connect(tg);
    tg.connect(this.sfxGain);
    tone.start(t);
    tone.stop(t + 0.25);
  }

  // ─── COMBO: Satisfying cha-ching for building synergy combos ──
  // "Beats" Benny: Two bright coins clinking — GOLD on GOLD. Quick double-tap reward.

  _playCombo() {
    const t = this._now();

    // First ding — bright triangle-like hit
    const d1 = this._osc('sine', 1200);
    const d1g = this._gain(0);
    d1g.gain.setValueAtTime(0.001, t);
    d1g.gain.linearRampToValueAtTime(0.07, t + 0.005);
    d1g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    d1.connect(d1g);
    d1g.connect(this.sfxGain);
    d1.start(t);
    d1.stop(t + 0.25);

    // Second ding — slightly higher, offset for double-tap feel
    const d2 = this._osc('sine', 1500);
    const d2g = this._gain(0);
    const t2 = t + 0.08;
    d2g.gain.setValueAtTime(0.001, t2);
    d2g.gain.linearRampToValueAtTime(0.06, t2 + 0.005);
    d2g.gain.exponentialRampToValueAtTime(0.001, t2 + 0.25);
    d2.connect(d2g);
    d2g.connect(this.sfxGain);
    d2.start(t2);
    d2.stop(t2 + 0.3);

    // Harmonic shimmer — soft overtone for richness
    const shim = this._osc('sine', 2400);
    const sg = this._gain(0);
    sg.gain.setValueAtTime(0.001, t + 0.04);
    sg.gain.linearRampToValueAtTime(0.025, t + 0.06);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    shim.connect(sg);
    sg.connect(this.sfxGain);
    shim.start(t + 0.04);
    shim.stop(t + 0.4);
  }

  // ─── PRESTIGE RESET: Dramatic but zen whoosh — a fresh start ──
  // "Beats" Benny: The sound of SLATE GREY dissolving into DAWN PINK. 2 seconds of rebirth.

  _playPrestigeReset() {
    const t = this._now();

    // Deep rising whoosh — filtered noise sweep
    const whoosh = this._noiseSource(2.2);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(200, t);
    bp.frequency.exponentialRampToValueAtTime(2400, t + 1.0);
    bp.frequency.exponentialRampToValueAtTime(400, t + 2.0);
    bp.Q.value = 1.5;
    const wg = this._gain(0);
    wg.gain.setValueAtTime(0.001, t);
    wg.gain.linearRampToValueAtTime(0.06, t + 0.3);
    wg.gain.setValueAtTime(0.06, t + 0.8);
    wg.gain.linearRampToValueAtTime(0.08, t + 1.0);
    wg.gain.exponentialRampToValueAtTime(0.001, t + 2.0);
    whoosh.connect(bp);
    bp.connect(wg);
    wg.connect(this.sfxGain);
    whoosh.start(t);
    whoosh.stop(t + 2.2);

    // Rising tonal sweep — sine climbing an octave for that "ascending" feel
    const rise = this._osc('sine', 220);
    rise.frequency.exponentialRampToValueAtTime(440, t + 1.2);
    rise.frequency.exponentialRampToValueAtTime(880, t + 1.8);
    const rg = this._gain(0);
    rg.gain.setValueAtTime(0.001, t + 0.1);
    rg.gain.linearRampToValueAtTime(0.04, t + 0.5);
    rg.gain.setValueAtTime(0.04, t + 1.2);
    rg.gain.exponentialRampToValueAtTime(0.001, t + 1.9);
    rise.connect(rg);
    rg.connect(this.sfxGain);
    rise.start(t + 0.1);
    rise.stop(t + 2.0);

    // Resolution chime — gentle arrival note at the end
    const chime = this._osc('sine', 880);
    const cg = this._gain(0);
    cg.gain.setValueAtTime(0.001, t + 1.5);
    cg.gain.linearRampToValueAtTime(0.05, t + 1.55);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 2.2);
    chime.connect(cg);
    cg.connect(this.sfxGain);
    chime.start(t + 1.5);
    chime.stop(t + 2.3);

    // Fifth harmony for the resolution
    const fifth = this._osc('sine', 1320);
    const fg = this._gain(0);
    fg.gain.setValueAtTime(0.001, t + 1.55);
    fg.gain.linearRampToValueAtTime(0.03, t + 1.6);
    fg.gain.exponentialRampToValueAtTime(0.001, t + 2.2);
    fifth.connect(fg);
    fg.connect(this.sfxGain);
    fifth.start(t + 1.55);
    fifth.stop(t + 2.3);
  }

  // ─── SPEED CHANGE: Subtle tick/click for game speed toggle ──
  // "Beats" Benny: A tiny CHARCOAL click. You barely notice it — that's the point.

  _playSpeedChange(speed) {
    const t = this._now();

    // Pitch scales with speed — faster speed = higher pitch
    const baseFreq = 600 + (speed - 1) * 200;

    // Sharp click — very short, very quiet
    const click = this._osc('square', baseFreq);
    const cg = this._gain(0);
    cg.gain.setValueAtTime(0.001, t);
    cg.gain.linearRampToValueAtTime(0.03, t + 0.003);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    click.connect(cg);
    cg.connect(this.sfxGain);
    click.start(t);
    click.stop(t + 0.08);

    // Tiny tonal pip for feedback clarity
    const pip = this._osc('sine', baseFreq * 1.5);
    const pg = this._gain(0);
    pg.gain.setValueAtTime(0.001, t + 0.01);
    pg.gain.linearRampToValueAtTime(0.02, t + 0.015);
    pg.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    pip.connect(pg);
    pg.connect(this.sfxGain);
    pip.start(t + 0.01);
    pip.stop(t + 0.1);
  }

  // ─── CHALLENGE COMPLETE: Victorious jingle — more than a toast, less than a milestone ──
  // "Beats" Benny: EMERALD GREEN triumph. A quick ascending arpeggio that says "you did it!"

  _playChallengeComplete() {
    const t = this._now();

    // Three-note ascending arpeggio — C5, E5, G5
    const notes = [523.25, 659.25, 783.99];
    const spacing = 0.1;

    for (let i = 0; i < notes.length; i++) {
      const nt = t + i * spacing;
      const osc = this._osc('sine', notes[i]);
      const ng = this._gain(0);
      ng.gain.setValueAtTime(0.001, nt);
      ng.gain.linearRampToValueAtTime(0.06, nt + 0.01);
      ng.gain.exponentialRampToValueAtTime(0.001, nt + 0.3);
      osc.connect(ng);
      ng.connect(this.sfxGain);
      osc.start(nt);
      osc.stop(nt + 0.35);
    }

    // Held resolution note — octave C6 rings out
    const resolve = this._osc('sine', 1046.5);
    const rg = this._gain(0);
    const rt = t + notes.length * spacing;
    rg.gain.setValueAtTime(0.001, rt);
    rg.gain.linearRampToValueAtTime(0.05, rt + 0.01);
    rg.gain.exponentialRampToValueAtTime(0.001, rt + 0.6);
    resolve.connect(rg);
    rg.connect(this.sfxGain);
    resolve.start(rt);
    resolve.stop(rt + 0.7);

    // Shimmer — soft triangle harmonic over the resolution
    const shim = this._osc('triangle', 2093);
    const sg = this._gain(0);
    sg.gain.setValueAtTime(0.001, rt + 0.02);
    sg.gain.linearRampToValueAtTime(0.02, rt + 0.05);
    sg.gain.exponentialRampToValueAtTime(0.001, rt + 0.5);
    shim.connect(sg);
    sg.connect(this.sfxGain);
    shim.start(rt + 0.02);
    shim.stop(rt + 0.6);
  }

  // ─── EVOLVE: Magical transformation — building evolution sparkle ──
  // "Beats" Benny: VIOLET morphing into GOLD. A chrysalis cracking open.

  _playEvolve() {
    const t = this._now();

    // Rising sweep — sine gliding up two octaves for transformation feel
    const sweep = this._osc('sine', 330);
    sweep.frequency.exponentialRampToValueAtTime(660, t + 0.3);
    sweep.frequency.exponentialRampToValueAtTime(1320, t + 0.7);
    const swg = this._gain(0);
    swg.gain.setValueAtTime(0.001, t);
    swg.gain.linearRampToValueAtTime(0.05, t + 0.08);
    swg.gain.setValueAtTime(0.05, t + 0.5);
    swg.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    sweep.connect(swg);
    swg.connect(this.sfxGain);
    sweep.start(t);
    sweep.stop(t + 1.0);

    // Parallel fifth harmony — adds richness to the rise
    const fifth = this._osc('sine', 495);
    fifth.frequency.exponentialRampToValueAtTime(990, t + 0.3);
    fifth.frequency.exponentialRampToValueAtTime(1980, t + 0.7);
    const fg = this._gain(0);
    fg.gain.setValueAtTime(0.001, t);
    fg.gain.linearRampToValueAtTime(0.03, t + 0.1);
    fg.gain.setValueAtTime(0.03, t + 0.5);
    fg.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    fifth.connect(fg);
    fg.connect(this.sfxGain);
    fifth.start(t);
    fifth.stop(t + 1.0);

    // Sparkle layer — rapid high sine pings scattered across the duration
    const sparkleFreqs = [2200, 2637, 3136, 2793, 3520];
    for (let i = 0; i < sparkleFreqs.length; i++) {
      const st = t + 0.15 + i * 0.14;
      const sp = this._osc('sine', sparkleFreqs[i]);
      const sg = this._gain(0);
      sg.gain.setValueAtTime(0.001, st);
      sg.gain.linearRampToValueAtTime(0.025, st + 0.008);
      sg.gain.exponentialRampToValueAtTime(0.001, st + 0.18);
      sp.connect(sg);
      sg.connect(this.sfxGain);
      sp.start(st);
      sp.stop(st + 0.2);
    }

    // Arrival chime — bright resolution at the peak
    const chime = this._osc('sine', 1320);
    const cg = this._gain(0);
    cg.gain.setValueAtTime(0.001, t + 0.7);
    cg.gain.linearRampToValueAtTime(0.06, t + 0.72);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
    chime.connect(cg);
    cg.connect(this.sfxGain);
    chime.start(t + 0.7);
    chime.stop(t + 1.15);
  }

  // ─── UNDO: Quick reverse/rewind — a brief backwards swoosh ──
  // "Beats" Benny: SLATE reversing to BLANK. Time going backwards for a blink.

  _playUndo() {
    const t = this._now();

    // Descending tone — opposite of a "place" sound, feels like rewinding
    const tone = this._osc('sine', 800);
    tone.frequency.exponentialRampToValueAtTime(300, t + 0.2);
    const tg = this._gain(0);
    tg.gain.setValueAtTime(0.001, t);
    tg.gain.linearRampToValueAtTime(0.05, t + 0.01);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    tone.connect(tg);
    tg.connect(this.sfxGain);
    tone.start(t);
    tone.stop(t + 0.3);

    // Filtered noise pop — quick backwards "thwip"
    const noise = this._noiseSource(0.15);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2000, t);
    bp.frequency.exponentialRampToValueAtTime(400, t + 0.12);
    bp.Q.value = 2.0;
    const ng = this._gain(0);
    ng.gain.setValueAtTime(0.001, t);
    ng.gain.linearRampToValueAtTime(0.035, t + 0.01);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(t);
    noise.stop(t + 0.15);
  }

  // ─── BALLOON FLOAT: Barely-there low hum — gentle drifting presence ──
  // "Beats" Benny: WARM APRICOT floating on SKY BLUE. You feel it more than hear it.

  _playBalloonFloat() {
    const t = this._now();

    // Very low breathy hum — like distant wind through fabric
    const hum = this._osc('sine', 80);
    hum.frequency.linearRampToValueAtTime(90, t + 1.5);
    hum.frequency.linearRampToValueAtTime(75, t + 3.0);
    const hg = this._gain(0);
    hg.gain.setValueAtTime(0.001, t);
    hg.gain.linearRampToValueAtTime(0.02, t + 0.5);
    hg.gain.setValueAtTime(0.018, t + 2.0);
    hg.gain.exponentialRampToValueAtTime(0.001, t + 3.5);
    hum.connect(hg);
    hg.connect(this.sfxGain);
    hum.start(t);
    hum.stop(t + 3.6);

    // Soft air whoosh — filtered noise, very quiet
    const whoosh = this._noiseSource(3.0);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 300;
    lp.Q.value = 0.3;
    const wg = this._gain(0);
    wg.gain.setValueAtTime(0.001, t);
    wg.gain.linearRampToValueAtTime(0.008, t + 0.8);
    wg.gain.setValueAtTime(0.006, t + 2.0);
    wg.gain.exponentialRampToValueAtTime(0.001, t + 3.0);
    whoosh.connect(lp);
    lp.connect(wg);
    wg.connect(this.sfxGain);
    whoosh.start(t);
    whoosh.stop(t + 3.2);
  }

  // ─── RAINBOW CHIME: Ascending arpeggio — pure spectral joy ─────────
  // "Beats" Benny: ROY G. BIV in sound. Each note is a color of the rainbow.

  _playRainbowChime() {
    const t = this._now();

    // 7 notes ascending — one for each color of the rainbow
    // Pentatonic + major scale hybrid for maximum wonder
    const rainbowNotes = [
      { freq: 392.0, delay: 0.0 },   // G4  — Red
      { freq: 440.0, delay: 0.12 },  // A4  — Orange
      { freq: 523.3, delay: 0.24 },  // C5  — Yellow
      { freq: 587.3, delay: 0.36 },  // D5  — Green
      { freq: 659.3, delay: 0.48 },  // E5  — Blue
      { freq: 784.0, delay: 0.60 },  // G5  — Indigo
      { freq: 880.0, delay: 0.72 },  // A5  — Violet
    ];

    rainbowNotes.forEach(({ freq, delay }) => {
      const start = t + delay;

      // Main tone — sine for purity
      const osc = this._osc('sine', freq);
      const g = this._gain(0);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.1, start + 0.02);
      g.gain.setValueAtTime(0.08, start + 0.1);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.5);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.55);

      // Octave shimmer — airy, high, barely there
      const shim = this._osc('sine', freq * 2);
      const sg = this._gain(0);
      sg.gain.setValueAtTime(0.001, start + 0.01);
      sg.gain.linearRampToValueAtTime(0.025, start + 0.03);
      sg.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      shim.connect(sg);
      sg.connect(this.sfxGain);
      shim.start(start + 0.01);
      shim.stop(start + 0.5);
    });

    // Final resolve — soft sustained chord at the top
    const resolveTime = t + 0.84;
    const chordFreqs = [784.0, 880.0, 1047]; // G5 A5 C6
    chordFreqs.forEach((freq) => {
      const osc = this._osc('triangle', freq);
      const g = this._gain(0);
      g.gain.setValueAtTime(0.001, resolveTime);
      g.gain.linearRampToValueAtTime(0.05, resolveTime + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, resolveTime + 0.8);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(resolveTime);
      osc.stop(resolveTime + 0.85);
    });
  }

  // ─── CITY AMBIENT SOUNDSCAPE: Layered ambient that scales with city size ──
  // "Beats" Benny: The city BREATHES. Small town = SAGE GREEN wind and birds.
  // Big city = add WARM SIENNA traffic hum. Night = DEEP INDIGO crickets.

  updateCityAmbient(buildingCount, isNight) {
    if (!this.ctx) return;
    if (!this.sfxEnabled) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();

    // ── WIND: Always present, subtle filtered noise ──
    if (!this._windAmbient) {
      const duration = 10.0;
      const noise = this._noiseSource(duration);
      noise.loop = true;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 400;
      bp.Q.value = 0.3;

      const g = this._gain(0);
      const t = this._now();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.012, t + 3.0);

      noise.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      noise.start(t);

      this._windAmbient = { source: noise, filter: bp, gain: g };
    }

    // Adjust wind volume — slightly louder at night (more noticeable without traffic)
    const windTarget = isNight ? 0.015 : 0.01;
    const t = this._now();
    this._windAmbient.gain.gain.linearRampToValueAtTime(windTarget, t + 1.0);

    // ── NATURE: Birds (day) or crickets (night) ──
    // Swap when day/night changes
    if (this._isNightAmbient !== isNight) {
      this._isNightAmbient = isNight;
      // Fade out old nature sound
      if (this._natureAmbient) {
        try {
          this._natureAmbient.gain.gain.linearRampToValueAtTime(0.0, t + 2.0);
        } catch (_) { /* already done */ }
        const oldNature = this._natureAmbient;
        setTimeout(() => {
          try { oldNature.source.stop(); } catch (_) { /* done */ }
        }, 2500);
        this._natureAmbient = null;
      }
    }

    // Create nature layer if needed and city has buildings
    if (!this._natureAmbient && buildingCount >= 1) {
      const duration = 10.0;
      const noise = this._noiseSource(duration);
      noise.loop = true;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';

      if (isNight) {
        // Crickets: higher frequency, narrow band, rhythmic feel
        bp.frequency.value = 4000;
        bp.Q.value = 4.0;
      } else {
        // Birds: mid-high frequency, wider band
        bp.frequency.value = 2800;
        bp.Q.value = 2.0;
      }

      const g = this._gain(0);
      const natureGain = isNight ? 0.008 : 0.006;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(natureGain, t + 3.0);

      noise.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      noise.start(t);

      this._natureAmbient = { source: noise, filter: bp, gain: g };
    }

    // ── TRAFFIC HUM: Only for larger cities (8+ buildings) ──
    if (buildingCount >= 8 && !this._trafficAmbient) {
      const duration = 10.0;
      const noise = this._noiseSource(duration);
      noise.loop = true;

      // Low rumble — distant traffic
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 200;
      lp.Q.value = 0.5;

      const g = this._gain(0);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.01, t + 4.0);

      noise.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain);
      noise.start(t);

      this._trafficAmbient = { source: noise, filter: lp, gain: g };
    }

    // Scale traffic volume with building count, quieter at night
    if (this._trafficAmbient) {
      const trafficBase = Math.min(0.025, 0.005 + buildingCount * 0.001);
      const trafficTarget = isNight ? trafficBase * 0.4 : trafficBase;
      this._trafficAmbient.gain.gain.linearRampToValueAtTime(trafficTarget, t + 1.0);
    }

    // Fade out traffic if buildings demolished below threshold
    if (buildingCount < 5 && this._trafficAmbient) {
      this._trafficAmbient.gain.gain.linearRampToValueAtTime(0.0, t + 2.0);
      const oldTraffic = this._trafficAmbient;
      setTimeout(() => {
        try { oldTraffic.source.stop(); } catch (_) { /* done */ }
      }, 2500);
      this._trafficAmbient = null;
    }
  }

  // ─── CITIZEN AMBIENT: Subtle background murmur of life ────────────
  // "Beats" Benny: WARM OCHRE hum. The sound of a city breathing.
  // This is a looping ambient channel, not a one-shot SFX.

  updateCitizenAmbient(population) {
    if (!this.ctx) return;
    if (!this.sfxEnabled) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();

    if (population <= 0) {
      // Fade out and clean up
      if (this.citizenAmbientNodes) {
        const t = this._now();
        try {
          this.citizenAmbientNodes.gain.gain.linearRampToValueAtTime(0.0, t + 1.0);
        } catch (_) { /* already stopped */ }
        // Schedule cleanup
        setTimeout(() => {
          try {
            this.citizenAmbientNodes.source.stop();
          } catch (_) { /* already stopped */ }
          this.citizenAmbientNodes = null;
        }, 1200);
      }
      return;
    }

    // Target gain: scales with population, very subtle, max 0.04
    const targetGain = Math.min(0.04, 0.005 + population * 0.0003);

    if (this.citizenAmbientNodes) {
      // Already running — just update the volume
      const t = this._now();
      this.citizenAmbientNodes.gain.gain.linearRampToValueAtTime(targetGain, t + 0.5);
      return;
    }

    // Create new ambient murmur: long noise buffer through narrow bandpass
    const duration = 8.0; // will loop
    const noise = this._noiseSource(duration);
    noise.loop = true;

    // Bandpass filter: narrow band around 800-1200 Hz for crowd murmur
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1000;
    bp.Q.value = 2.5; // narrow — just the murmur band

    // Second filter to smooth it further
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    lp.Q.value = 0.5;

    const g = this._gain(0);
    const t = this._now();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(targetGain, t + 2.0); // slow fade in

    noise.connect(bp);
    bp.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    noise.start(t);

    this.citizenAmbientNodes = { source: noise, filter: bp, gain: g };
  }

  // ─── RAIN AMBIENT: Nature layer for rain weather ──────────────────
  // "Beats" Benny: SLATE BLUE. Like looking through a window at the rain.

  startRainAmbient() {
    if (!this.ctx) return;
    if (!this.musicEnabled) return;
    if (this.rainAmbientNodes) return; // already running

    const duration = 10.0;
    const noise = this._noiseSource(duration);
    noise.loop = true;

    // Filtered white noise — gentle rain patter
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2500;
    bp.Q.value = 0.4; // wide band for natural rain sound

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 400;
    hp.Q.value = 0.3;

    const g = this._gain(0);
    const t = this._now();
    // Slow volume envelope — fades in gently
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.02, t + 3.0); // gain 0.02, very subtle

    noise.connect(bp);
    bp.connect(hp);
    hp.connect(g);
    g.connect(this.musicGain);
    noise.start(t);

    this.rainAmbientNodes = { source: noise, filter: bp, gain: g };
  }

  stopRainAmbient() {
    if (!this.rainAmbientNodes) return;
    const t = this._now();
    try {
      this.rainAmbientNodes.gain.gain.linearRampToValueAtTime(0.0, t + 2.0);
    } catch (_) { /* already done */ }
    setTimeout(() => {
      try {
        this.rainAmbientNodes.source.stop();
      } catch (_) { /* already stopped */ }
      this.rainAmbientNodes = null;
    }, 2500);
  }

  // ─── AMBIENT MUSIC ──────────────────────────────────────────────
  //
  // Gentle, dreamy, lo-fi generative ambient.
  // Uses slow chord pads, a soft melody, and subtle evolving textures.

  // ─── Toggle convenience methods — "Beats" Benny ────────────────

  toggleSFX() {
    this.sfxEnabled = !this.sfxEnabled;
    return this.sfxEnabled;
  }

  toggleMusic() {
    this.musicEnabled = !this.musicEnabled;
    if (this.musicEnabled) {
      this.startMusic();
    } else {
      this.stopMusic();
    }
    return this.musicEnabled;
  }

  startMusic() {
    if (!this.ctx || this.musicPlaying) return;
    if (!this.musicEnabled) return;  // — "Beats" Benny: respect the toggle
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.musicPlaying = true;
    this._chordIndex = 0;
    this._currentChord = this._lofiChords()[0];
    this._musicScheduleChord();
    this._musicScheduleMelody();
    this._musicScheduleBass();
    this._musicScheduleTexture();
  }

  stopMusic() {
    this.musicPlaying = false;
    // Stop all scheduled timers
    this.musicTimers.forEach(id => clearTimeout(id));
    this.musicTimers = [];
    // Fade out any active music nodes
    const t = this._now();
    this.musicNodes.forEach(node => {
      try {
        if (node.gain) {
          node.gain.linearRampToValueAtTime(0, t + 0.5);
        }
      } catch (_) { /* node may already be done */ }
    });
    this.musicNodes = [];
  }

  // ─── Lo-fi chord voicings (Jazz 7th chords) ───────────────────
  // Each chord is [root, 3rd, 5th, 7th] for warm jazzy feel
  // Progression: Cmaj7 -> Am7 -> Dm7 -> G7 -> Fmaj7 -> Em7
  _lofiChords() {
    return [
      { name: 'Cmaj7', freqs: [130.81, 164.81, 196.00, 246.94], root: 130.81 },  // C3 E3 G3 B3
      { name: 'Am7',   freqs: [110.00, 130.81, 164.81, 196.00], root: 110.00 },  // A2 C3 E3 G3
      { name: 'Dm7',   freqs: [146.83, 174.61, 220.00, 261.63], root: 146.83 },  // D3 F3 A3 C4
      { name: 'G7',    freqs: [98.00,  123.47, 146.83, 174.61], root: 98.00  },  // G2 B2 D3 F3
      { name: 'Fmaj7', freqs: [130.81, 164.81, 196.00, 233.08], root: 87.31  },  // C3 E3 G3 Bb3 (over F bass)
      { name: 'Em7',   freqs: [123.47, 146.83, 196.00, 220.00], root: 82.41  },  // B2 D3 G3 A3 (over E bass)
    ];
  }

  _musicScheduleChord() {
    if (!this.musicPlaying) return;

    const chords = this._lofiChords();

    // Walk through the progression in order, with occasional variation
    if (this._chordIndex === undefined) this._chordIndex = 0;
    const chordData = chords[this._chordIndex % chords.length];
    this._chordIndex++;

    const t = this._now();
    const chordDur = 5.5 + Math.random() * 3.0; // 5.5 - 8.5 seconds — slow & dreamy

    // Store current chord info for melody/bass to reference
    this._currentChord = chordData;

    // ── Pad voices: detuned pairs through low-pass for that warm blanket feel
    chordData.freqs.forEach((freq, i) => {
      // Play each note in a slightly staggered way for a "strummed" feel
      const stagger = i * 0.08;

      for (let detune = -5; detune <= 5; detune += 10) {
        const osc = this._osc('sine', freq);
        osc.detune.value = detune + (Math.random() * 2 - 1); // slight random drift

        const g = this._gain(0);
        const attack = 1.2 + Math.random() * 0.6;
        const release = 1.5 + Math.random() * 0.8;
        const peakGain = 0.032 + Math.random() * 0.008; // gentle volume

        g.gain.setValueAtTime(0.001, t + stagger);
        g.gain.linearRampToValueAtTime(peakGain, t + stagger + attack);
        g.gain.setValueAtTime(peakGain, t + chordDur - release);
        g.gain.linearRampToValueAtTime(0.001, t + chordDur);

        // Warm low-pass — lo-fi speakers don't have much treble
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 600 + Math.random() * 300;
        lp.Q.value = 0.7;

        osc.connect(lp);
        lp.connect(g);
        g.connect(this.musicGain);
        osc.start(t + stagger);
        osc.stop(t + chordDur + 0.2);
        this.musicNodes.push(g);
      }
    });

    // Schedule next chord — overlap slightly for smooth crossfade
    const nextIn = (chordDur - 1.5) * 1000;
    const timerId = setTimeout(() => this._musicScheduleChord(), nextIn);
    this.musicTimers.push(timerId);
  }

  // ─── Melodic phrases — short arcs with direction ─────────────
  _musicScheduleMelody() {
    if (!this.musicPlaying) return;

    // Pentatonic scale degrees relative to the current chord
    // These are absolute frequencies for C major pentatonic in octave 4-5
    const melodyPool = [
      261.63, 293.66, 329.63, 392.00, 440.00,  // C4 D4 E4 G4 A4
      523.25, 587.33, 659.26, 783.99, 880.00,   // C5 D5 E5 G5 A5
    ];

    // Generate a short melodic phrase (4-7 notes) with an arc shape
    const phraseLength = 4 + Math.floor(Math.random() * 4);
    const startIdx = Math.floor(Math.random() * 5); // start in lower half
    const phrase = [];

    // Build an ascending-then-descending arc
    const peakOffset = Math.floor(phraseLength * 0.6);
    for (let i = 0; i < phraseLength; i++) {
      let idx;
      if (i <= peakOffset) {
        // Ascending phase — climb up the scale
        idx = Math.min(startIdx + i, melodyPool.length - 1);
      } else {
        // Descending phase — come back down
        const stepsDown = i - peakOffset;
        idx = Math.max(startIdx + peakOffset - stepsDown - 1, 0);
      }
      // Add slight randomness to index so it's not totally mechanical
      const jitter = Math.random() < 0.3 ? (Math.random() < 0.5 ? 1 : -1) : 0;
      idx = Math.max(0, Math.min(melodyPool.length - 1, idx + jitter));
      phrase.push(melodyPool[idx]);
    }

    const t = this._now();
    let offset = 0;

    phrase.forEach((freq, i) => {
      const noteDur = 0.8 + Math.random() * 1.0; // 0.8-1.8s per note — dreamy sustain
      const noteStart = t + offset;
      const peakVol = 0.025 + Math.random() * 0.012;

      // Main melody voice — soft triangle
      const osc = this._osc('triangle', freq);
      const g = this._gain(0);

      g.gain.setValueAtTime(0.001, noteStart);
      g.gain.linearRampToValueAtTime(peakVol, noteStart + 0.12);
      g.gain.setValueAtTime(peakVol * 0.7, noteStart + noteDur * 0.6);
      g.gain.exponentialRampToValueAtTime(0.001, noteStart + noteDur);

      // Gentle vibrato — slight frequency wobble for warmth
      const vibrato = this.ctx.createOscillator();
      vibrato.type = 'sine';
      vibrato.frequency.value = 4.5 + Math.random() * 1.5; // 4.5-6 Hz wobble
      const vibratoGain = this._gain(freq * 0.003); // very subtle pitch bend
      vibrato.connect(vibratoGain);
      vibratoGain.connect(osc.frequency);
      vibrato.start(noteStart);
      vibrato.stop(noteStart + noteDur + 0.1);

      // Warm low-pass filter
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900 + Math.random() * 400;
      lp.Q.value = 0.5;

      osc.connect(lp);
      lp.connect(g);
      g.connect(this.musicGain);
      osc.start(noteStart);
      osc.stop(noteStart + noteDur + 0.2);
      this.musicNodes.push(g);

      // Space between notes — let it breathe
      offset += noteDur + 0.15 + Math.random() * 0.4;
    });

    // Long pause after the phrase — lots of space, very zen
    const phraseDuration = offset;
    const restAfter = 3500 + Math.random() * 5000; // 3.5 - 8.5s of silence
    const nextIn = phraseDuration * 1000 + restAfter;
    const timerId = setTimeout(() => this._musicScheduleMelody(), nextIn);
    this.musicTimers.push(timerId);
  }

  // ─── Soft bass line — root note warmth ───────────────────────
  _musicScheduleBass() {
    if (!this.musicPlaying) return;

    const t = this._now();
    const chord = this._currentChord || this._lofiChords()[0];
    const rootFreq = chord.root; // Already low octave

    const dur = 4.0 + Math.random() * 2.0;

    // Main bass tone — pure sine for deep warmth
    const osc = this._osc('sine', rootFreq);
    // Slight detuning for analog warmth
    osc.detune.value = -3 + Math.random() * 6;

    const g = this._gain(0);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.04, t + 0.8);
    g.gain.setValueAtTime(0.04, t + dur - 1.2);
    g.gain.linearRampToValueAtTime(0.001, t + dur);

    // Sub-bass warmth — very low pass to keep it purely felt
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 250;
    lp.Q.value = 0.5;

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + dur + 0.2);
    this.musicNodes.push(g);

    // Second detuned layer for thickness
    const osc2 = this._osc('sine', rootFreq);
    osc2.detune.value = 7; // slightly sharp
    const g2 = this._gain(0);
    g2.gain.setValueAtTime(0.001, t + 0.1);
    g2.gain.linearRampToValueAtTime(0.015, t + 1.0);
    g2.gain.setValueAtTime(0.015, t + dur - 1.5);
    g2.gain.linearRampToValueAtTime(0.001, t + dur);

    osc2.connect(lp); // share the filter
    g2.connect(this.musicGain);
    osc2.start(t + 0.1);
    osc2.stop(t + dur + 0.2);
    this.musicNodes.push(g2);

    // Schedule next bass note
    const nextIn = (dur - 0.5 + Math.random() * 1.0) * 1000;
    const timerId = setTimeout(() => this._musicScheduleBass(), nextIn);
    this.musicTimers.push(timerId);
  }

  // ─── Textures: vinyl crackle + wind chime sparkles ───────────
  _musicScheduleTexture() {
    if (!this.musicPlaying) return;

    const t = this._now();

    // ── Vinyl crackle/hiss — continuous subtle lo-fi texture
    const crackleDur = 6 + Math.random() * 4;
    const noise = this._noiseSource(crackleDur + 1);

    // Bandpass filter to sound like vinyl surface noise (not white noise)
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3000 + Math.random() * 2000;
    bp.Q.value = 0.3;

    // High-pass to remove low rumble
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1000;
    hp.Q.value = 0.3;

    const crackleGain = this._gain(0);
    crackleGain.gain.setValueAtTime(0.001, t);
    crackleGain.gain.linearRampToValueAtTime(0.006, t + 1.0); // very subtle
    crackleGain.gain.setValueAtTime(0.006, t + crackleDur - 1.5);
    crackleGain.gain.linearRampToValueAtTime(0.001, t + crackleDur);

    noise.connect(bp);
    bp.connect(hp);
    hp.connect(crackleGain);
    crackleGain.connect(this.musicGain);
    noise.start(t);
    noise.stop(t + crackleDur + 0.2);
    this.musicNodes.push(crackleGain);

    // ── Wind chime sparkle — occasional high sine with fast decay
    if (Math.random() < 0.45) {
      const chimeDelay = 1.0 + Math.random() * 3.0;
      const chimeFreqs = [1318.5, 1568.0, 1760.0, 2093.0, 2349.3, 2637.0]; // E6-E7 range
      const chimeFreq = chimeFreqs[Math.floor(Math.random() * chimeFreqs.length)];
      const chimeStart = t + chimeDelay;

      const chime = this._osc('sine', chimeFreq);
      const chimeGain = this._gain(0);
      chimeGain.gain.setValueAtTime(0.001, chimeStart);
      chimeGain.gain.linearRampToValueAtTime(0.015 + Math.random() * 0.01, chimeStart + 0.01);
      chimeGain.gain.exponentialRampToValueAtTime(0.001, chimeStart + 0.8 + Math.random() * 0.6);

      chime.connect(chimeGain);
      chimeGain.connect(this.musicGain);
      chime.start(chimeStart);
      chime.stop(chimeStart + 1.8);
      this.musicNodes.push(chimeGain);

      // Sometimes a second chime a 5th higher for a bell-like quality
      if (Math.random() < 0.35) {
        const chime2 = this._osc('sine', chimeFreq * 1.5);
        const cg2 = this._gain(0);
        const c2Start = chimeStart + 0.02;
        cg2.gain.setValueAtTime(0.001, c2Start);
        cg2.gain.linearRampToValueAtTime(0.008, c2Start + 0.01);
        cg2.gain.exponentialRampToValueAtTime(0.001, c2Start + 0.5);
        chime2.connect(cg2);
        cg2.connect(this.musicGain);
        chime2.start(c2Start);
        chime2.stop(c2Start + 1.0);
        this.musicNodes.push(cg2);
      }
    }

    // Next texture layer in 5-9 seconds
    const nextIn = 5000 + Math.random() * 4000;
    const timerId = setTimeout(() => this._musicScheduleTexture(), nextIn);
    this.musicTimers.push(timerId);
  }
}
