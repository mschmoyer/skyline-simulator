// "Buttons" Boris — Weather Effects System
// INPUT COMBO: ↑↑ CLOUD ↓↓ RAIN ←→ SNOW SELECT CLEAR
// Weather cycles through states on a timer. Pure visual candy.

export class WeatherSystem {
  constructor(game) {
    this.game = game;

    // Weather states: 'clear', 'cloudy', 'rain', 'snow'
    this.state = 'clear';
    this.nextState = 'clear';
    this.transitionTimer = 0;
    this.transitionDuration = 3; // seconds to blend between states
    this.transitioning = false;
    this.stateTimer = 0;
    this.stateDuration = 60 + Math.random() * 60; // 60-120s per weather

    // Clouds
    this.clouds = [];
    this._initClouds();

    // Rain particles
    this.raindrops = [];
    this.splashes = [];

    // Snow particles
    this.snowflakes = [];

    // Intensity: 0 during clear/transition-out, 1 during full weather
    this.intensity = 0;

    // Rainbow state — appears after rain clears
    this._rainbowTimer = 0;       // counts down during display
    this._rainbowActive = false;
    this._rainbowFade = 0;        // 0-1 fade in/out
    this._prevState = 'clear';    // track previous weather to detect rain->clear
    this._rainbowDuration = 18;   // seconds visible

    // Puddle state — small reflective pools on ground after rain
    this._puddles = [];
    this._puddleDuration = 20;    // seconds until fully dried
  }

  _initClouds() {
    // Pre-generate 5 cloud shapes with varying properties
    this.clouds = [];
    for (let i = 0; i < 5; i++) {
      this.clouds.push({
        x: Math.random() * 1.4 - 0.2, // normalized 0-1 with overshoot
        y: 0.02 + Math.random() * 0.12,
        width: 80 + Math.random() * 120,
        height: 30 + Math.random() * 25,
        speed: 0.008 + Math.random() * 0.012, // normalized units/sec
        opacity: 0.3 + Math.random() * 0.3,
        // Cloud is made of overlapping circles — arcade-style puffy
        puffs: this._generatePuffs(),
      });
    }
  }

  _generatePuffs() {
    // 4-6 overlapping circles to make a puffy cloud
    const count = 4 + Math.floor(Math.random() * 3);
    const puffs = [];
    for (let i = 0; i < count; i++) {
      puffs.push({
        offsetX: (i / (count - 1) - 0.5) * 0.8, // spread across cloud width
        offsetY: (Math.random() - 0.5) * 0.3,
        radius: 0.3 + Math.random() * 0.3, // relative to cloud size
      });
    }
    return puffs;
  }

  update(dt) {
    this.stateTimer += dt;

    // Time to change weather? Hit that button combo!
    if (this.stateTimer >= this.stateDuration && !this.transitioning) {
      this._startTransition();
    }

    // Handle transition blending
    if (this.transitioning) {
      this.transitionTimer += dt;
      const progress = Math.min(1, this.transitionTimer / this.transitionDuration);

      if (this.nextState === 'clear') {
        this.intensity = 1 - progress;
      } else if (this.state === 'clear') {
        this.intensity = progress;
      } else {
        // Transitioning between two weather types — fade through
        this.intensity = progress < 0.5 ? 1 - progress * 2 : (progress - 0.5) * 2;
      }

      if (progress >= 1) {
        this._prevState = this.state;
        this.state = this.nextState;
        this.transitioning = false;
        this.stateTimer = 0;
        this.stateDuration = 60 + Math.random() * 60;
        this.intensity = this.state === 'clear' ? 0 : 1;

        // Trigger rainbow and puddles when rain clears
        if (this._prevState === 'rain' && (this.state === 'clear' || this.state === 'cloudy')) {
          this._rainbowActive = true;
          this._rainbowTimer = this._rainbowDuration;
          this._rainbowFade = 0;
          this.game.audio.play('rainbowChime');

          // Spawn puddles on random ground tiles
          this._puddles = [];
          const grid = this.game.grid;
          const PUDDLE_COUNT = 10;
          for (let i = 0; i < PUDDLE_COUNT; i++) {
            const gx = Math.floor(Math.random() * grid.width);
            const gy = Math.floor(Math.random() * grid.height);
            const terrain = grid.getTerrain(gx, gy);
            if (terrain === 'water' || terrain === 'riverbank') continue;
            this._puddles.push({ gridX: gx, gridY: gy, life: this._puddleDuration });
          }
        }
      }
    }

    // Update clouds (always present, but more visible in cloudy/rain)
    this._updateClouds(dt);

    // Update weather particles based on active state
    const activeWeather = this.transitioning ?
      (this.transitionTimer < this.transitionDuration / 2 ? this.state : this.nextState) :
      this.state;

    if (activeWeather === 'rain' || this.raindrops.length > 0) {
      this._updateRain(dt, activeWeather === 'rain');
    }
    if (activeWeather === 'snow' || this.snowflakes.length > 0) {
      this._updateSnow(dt, activeWeather === 'snow');
    }

    // Rainbow update
    if (this._rainbowActive) {
      this._rainbowTimer -= dt;
      // Fade in over 2s, fade out over 3s at the end
      const fadeInDur = 2;
      const fadeOutDur = 3;
      const elapsed = this._rainbowDuration - this._rainbowTimer;
      if (elapsed < fadeInDur) {
        this._rainbowFade = elapsed / fadeInDur;
      } else if (this._rainbowTimer < fadeOutDur) {
        this._rainbowFade = Math.max(0, this._rainbowTimer / fadeOutDur);
      } else {
        this._rainbowFade = 1;
      }
      if (this._rainbowTimer <= 0) {
        this._rainbowActive = false;
        this._rainbowFade = 0;
      }
    }

    // Puddle update — shrink and remove
    for (let i = this._puddles.length - 1; i >= 0; i--) {
      this._puddles[i].life -= dt;
      if (this._puddles[i].life <= 0) {
        this._puddles.splice(i, 1);
      }
    }
  }

  _startTransition() {
    this.transitioning = true;
    this.transitionTimer = 0;

    // Pick next weather — weighted random, avoid same state
    const states = ['clear', 'cloudy', 'rain', 'snow'];
    const weights = [3, 3, 2, 2]; // clear and cloudy more common
    let candidates = states.filter(s => s !== this.state);
    let candidateWeights = states.map((s, i) => s !== this.state ? weights[i] : 0).filter(w => w > 0);
    const totalWeight = candidateWeights.reduce((a, b) => a + b, 0);
    let roll = Math.random() * totalWeight;
    let idx = 0;
    for (let i = 0; i < candidateWeights.length; i++) {
      roll -= candidateWeights[i];
      if (roll <= 0) { idx = i; break; }
    }
    this.nextState = candidates[idx];
  }

  _updateClouds(dt) {
    const canvas = this.game.canvas;
    for (const cloud of this.clouds) {
      cloud.x += cloud.speed * dt;
      // Wrap around when cloud drifts off the right side
      if (cloud.x > 1.3) {
        cloud.x = -0.3;
        cloud.y = 0.02 + Math.random() * 0.12;
        cloud.speed = 0.008 + Math.random() * 0.012;
      }
    }
  }

  _updateRain(dt, spawning) {
    const canvas = this.game.canvas;

    // Spawn new raindrops
    if (spawning && this.intensity > 0.1) {
      const spawnCount = Math.floor(this.intensity * 8); // up to 8 per frame
      for (let i = 0; i < spawnCount; i++) {
        this.raindrops.push({
          x: Math.random() * canvas.width,
          y: -10,
          speed: 400 + Math.random() * 200,
          length: 8 + Math.random() * 12,
          opacity: 0.2 + Math.random() * 0.3,
        });
      }
    }

    // Update existing drops
    for (let i = this.raindrops.length - 1; i >= 0; i--) {
      const drop = this.raindrops[i];
      drop.y += drop.speed * dt;
      if (drop.y > canvas.height * 0.85) {
        // Splash effect on "ground"
        if (Math.random() < 0.3) {
          this.splashes.push({
            x: drop.x,
            y: drop.y,
            life: 1.0,
            radius: 2 + Math.random() * 3,
          });
        }
        this.raindrops.splice(i, 1);
      }
    }

    // Cap raindrop count to keep it performant — like limiting button inputs per frame
    if (this.raindrops.length > 300) {
      this.raindrops.splice(0, this.raindrops.length - 300);
    }

    // Update splashes
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const s = this.splashes[i];
      s.life -= dt * 4;
      s.radius += dt * 15;
      if (s.life <= 0) this.splashes.splice(i, 1);
    }
  }

  _updateSnow(dt, spawning) {
    const canvas = this.game.canvas;

    // Spawn snowflakes
    if (spawning && this.intensity > 0.1) {
      const spawnCount = Math.floor(this.intensity * 3); // gentler than rain
      for (let i = 0; i < spawnCount; i++) {
        this.snowflakes.push({
          x: Math.random() * canvas.width,
          y: -5,
          speed: 30 + Math.random() * 40,
          size: 1.5 + Math.random() * 3,
          swaySpeed: 1 + Math.random() * 2,
          swayAmp: 15 + Math.random() * 25,
          swayPhase: Math.random() * Math.PI * 2,
          opacity: 0.4 + Math.random() * 0.4,
          time: 0,
        });
      }
    }

    // Update flakes — they sway, they drift, like my joystick inputs
    for (let i = this.snowflakes.length - 1; i >= 0; i--) {
      const flake = this.snowflakes[i];
      flake.time += dt;
      flake.y += flake.speed * dt;
      flake.x += Math.sin(flake.time * flake.swaySpeed + flake.swayPhase) * flake.swayAmp * dt;
      if (flake.y > canvas.height * 0.9) {
        this.snowflakes.splice(i, 1);
      }
    }

    // Cap snowflake count
    if (this.snowflakes.length > 200) {
      this.snowflakes.splice(0, this.snowflakes.length - 200);
    }
  }

  // Get a sky color modifier based on weather — applied as an overlay
  getSkyOverlay() {
    if (this.intensity < 0.01) return null;

    const activeWeather = this.transitioning ?
      (this.transitionTimer < this.transitionDuration / 2 ? this.state : this.nextState) :
      this.state;

    switch (activeWeather) {
      case 'cloudy':
        return { r: 0, g: 0, b: 0, a: this.intensity * 0.15 }; // darken slightly
      case 'rain':
        return { r: 0, g: 0, b: 20, a: this.intensity * 0.2 }; // dark blue-ish
      case 'snow':
        return { r: 200, g: 210, b: 230, a: this.intensity * 0.1 }; // lighter
      default:
        return null;
    }
  }

  render(ctx) {
    const canvas = this.game.canvas;

    // Sky overlay
    const overlay = this.getSkyOverlay();
    if (overlay) {
      ctx.fillStyle = `rgba(${overlay.r},${overlay.g},${overlay.b},${overlay.a})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    // Always render clouds (visible count depends on weather)
    this._renderClouds(ctx, canvas);

    // Rain
    if (this.raindrops.length > 0) {
      this._renderRain(ctx, canvas);
    }

    // Snow
    if (this.snowflakes.length > 0) {
      this._renderSnow(ctx, canvas);
    }

    // Rainbow arc after rain
    if (this._rainbowActive && this._rainbowFade > 0.01) {
      this._renderRainbow(ctx, canvas);
    }
  }

  _renderClouds(ctx, canvas) {
    // Cloud visibility: more prominent in cloudy/rain, subtle otherwise
    const activeWeather = this.transitioning ?
      (this.transitionTimer < this.transitionDuration / 2 ? this.state : this.nextState) :
      this.state;

    let cloudAlpha;
    if (activeWeather === 'cloudy' || activeWeather === 'rain') {
      cloudAlpha = 0.25 + this.intensity * 0.45; // up to 0.7
    } else if (activeWeather === 'snow') {
      cloudAlpha = 0.15 + this.intensity * 0.3;
    } else {
      cloudAlpha = 0.12; // faint background clouds even in clear weather
    }

    // How many clouds to show
    const cloudCount = activeWeather === 'clear' ? 2 : this.clouds.length;

    for (let i = 0; i < cloudCount && i < this.clouds.length; i++) {
      const cloud = this.clouds[i];
      const cx = cloud.x * canvas.width;
      const cy = cloud.y * canvas.height;

      ctx.save();
      ctx.globalAlpha = cloud.opacity * cloudAlpha;

      // Draw cloud shadow on ground first
      if (activeWeather === 'cloudy' || activeWeather === 'rain') {
        ctx.save();
        ctx.globalAlpha = cloud.opacity * cloudAlpha * 0.08;
        ctx.fillStyle = '#000000';
        // Shadow is offset down and slightly stretched
        const shadowY = canvas.height * 0.55 + cloud.y * canvas.height * 0.3;
        ctx.beginPath();
        ctx.ellipse(cx, shadowY, cloud.width * 0.7, cloud.height * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Draw cloud puffs
      ctx.fillStyle = '#ffffff';
      for (const puff of cloud.puffs) {
        const px = cx + puff.offsetX * cloud.width;
        const py = cy + puff.offsetY * cloud.height;
        const pr = puff.radius * Math.min(cloud.width, cloud.height);
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  _renderRain(ctx, canvas) {
    ctx.save();

    // Raindrops — thin vertical blue-ish lines
    for (const drop of this.raindrops) {
      ctx.globalAlpha = drop.opacity * this.intensity;
      ctx.strokeStyle = '#7cafc2';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x, drop.y + drop.length);
      ctx.stroke();
    }

    // Splashes — small expanding circles
    for (const s of this.splashes) {
      ctx.globalAlpha = s.life * 0.3 * this.intensity;
      ctx.strokeStyle = '#88bbdd';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  _renderSnow(ctx, canvas) {
    ctx.save();

    for (const flake of this.snowflakes) {
      ctx.globalAlpha = flake.opacity * this.intensity;
      ctx.fillStyle = '#e8eef4';
      ctx.beginPath();
      ctx.arc(flake.x, flake.y, flake.size, 0, Math.PI * 2);
      ctx.fill();

      // Tiny highlight on bigger flakes for that sparkle factor
      if (flake.size > 2.5) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(flake.x - flake.size * 0.2, flake.y - flake.size * 0.2, flake.size * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  _renderRainbow(ctx, canvas) {
    const alpha = this._rainbowFade * 0.25;
    const cx = canvas.width * 0.55;
    const cy = canvas.height * 0.65;
    const baseRadius = Math.min(canvas.width, canvas.height) * 0.45;

    // ROYGBIV bands from outer to inner
    const bands = [
      'rgba(255, 0, 0,',     // red
      'rgba(255, 127, 0,',   // orange
      'rgba(255, 255, 0,',   // yellow
      'rgba(0, 255, 0,',     // green
      'rgba(0, 0, 255,',     // blue
      'rgba(75, 0, 130,',    // indigo
      'rgba(148, 0, 211,',   // violet
    ];

    const bandWidth = 6;
    ctx.save();

    for (let i = 0; i < bands.length; i++) {
      const r = baseRadius - i * bandWidth;
      ctx.beginPath();
      ctx.arc(cx, cy, r, Math.PI, 0); // upper half arc
      ctx.strokeStyle = `${bands[i]}${alpha})`;
      ctx.lineWidth = bandWidth;
      ctx.stroke();
    }

    ctx.restore();
  }

  // Get current weather label for UI display
  getWeatherLabel() {
    if (this.transitioning) {
      return `${this._stateLabel(this.state)} → ${this._stateLabel(this.nextState)}`;
    }
    return this._stateLabel(this.state);
  }

  _stateLabel(state) {
    switch (state) {
      case 'clear': return 'Clear';
      case 'cloudy': return 'Cloudy';
      case 'rain': return 'Rain';
      case 'snow': return 'Snow';
      default: return state;
    }
  }
}
