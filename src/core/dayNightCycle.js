// Ship It Sam's Day/Night Cycle — fast, clean, done.
// Time flows 0-1: 0=midnight, 0.25=sunrise, 0.5=noon, 0.75=sunset

export class DayNightCycle {
  constructor(cycleDuration = 120) {
    // Full day in seconds. Default 2 minutes. Tweak if you want.
    this.cycleDuration = cycleDuration;
    // Start at dawn so players see something pretty right away
    this.time = 0.25;
  }

  update(dt) {
    // Advance time, wrap around at 1
    this.time = (this.time + dt / this.cycleDuration) % 1;
  }

  getTimeOfDay() {
    return this.time;
  }

  // Returns a label for the current period — keeps it simple
  getPeriodLabel() {
    const t = this.time;
    if (t < 0.2) return 'Night';
    if (t < 0.3) return 'Dawn';
    if (t < 0.45) return 'Morning';
    if (t < 0.55) return 'Noon';
    if (t < 0.7) return 'Afternoon';
    if (t < 0.8) return 'Dusk';
    return 'Night';
  }

  // Returns icon for UI — sun or moon, no overthinking it
  getIcon() {
    const t = this.time;
    if (t >= 0.22 && t <= 0.78) return '\u2600\uFE0F'; // sun
    return '\uD83C\uDF19'; // moon
  }

  // Lerp between color arrays. Ship it.
  static lerpColor(c1, c2, t) {
    return [
      Math.round(c1[0] + (c2[0] - c1[0]) * t),
      Math.round(c1[1] + (c2[1] - c1[1]) * t),
      Math.round(c1[2] + (c2[2] - c1[2]) * t),
    ];
  }

  static rgbStr(c) {
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }

  // Sky gradient: returns { top, mid, bottom } colors
  // Smooth transitions, no jank
  getSkyColors() {
    const t = this.time;
    const lerp = DayNightCycle.lerpColor;
    const rgb = DayNightCycle.rgbStr;

    // Color keyframes — top / mid / bottom for each time of day
    const keyframes = [
      { at: 0.0,  top: [5, 5, 20],     mid: [10, 10, 40],    bottom: [15, 15, 50] },      // midnight
      { at: 0.2,  top: [10, 10, 30],    mid: [20, 15, 50],    bottom: [30, 20, 60] },      // pre-dawn
      { at: 0.25, top: [60, 40, 80],    mid: [180, 100, 60],  bottom: [255, 150, 50] },    // sunrise
      { at: 0.35, top: [80, 150, 230],  mid: [130, 190, 240], bottom: [180, 210, 240] },   // morning
      { at: 0.5,  top: [60, 140, 230],  mid: [120, 180, 240], bottom: [170, 210, 250] },   // noon
      { at: 0.65, top: [80, 150, 230],  mid: [130, 190, 240], bottom: [180, 210, 240] },   // afternoon
      { at: 0.75, top: [80, 40, 100],   mid: [200, 80, 80],   bottom: [255, 130, 60] },    // sunset
      { at: 0.85, top: [20, 15, 50],    mid: [40, 20, 60],    bottom: [50, 25, 70] },      // twilight
      { at: 1.0,  top: [5, 5, 20],      mid: [10, 10, 40],    bottom: [15, 15, 50] },      // midnight again
    ];

    // Find the two keyframes we're between
    let a = keyframes[0], b = keyframes[1];
    for (let i = 0; i < keyframes.length - 1; i++) {
      if (t >= keyframes[i].at && t <= keyframes[i + 1].at) {
        a = keyframes[i];
        b = keyframes[i + 1];
        break;
      }
    }

    const range = b.at - a.at;
    const f = range > 0 ? (t - a.at) / range : 0;

    return {
      top: rgb(lerp(a.top, b.top, f)),
      mid: rgb(lerp(a.mid, b.mid, f)),
      bottom: rgb(lerp(a.bottom, b.bottom, f)),
    };
  }

  // Ambient light multiplier: 0.3 at night, 1.0 at noon
  getAmbientLight() {
    const t = this.time;
    // Simple sine-ish curve peaking at noon (0.5), lowest at midnight (0)
    // Using cosine: bright at 0.5, dark at 0 and 1
    const raw = 0.5 + 0.5 * Math.cos((t - 0.5) * Math.PI * 2);
    // Clamp to 0.3-1.0 so buildings don't go fully black
    return 0.3 + raw * 0.7;
  }

  // Star visibility: 1 at night, 0 during day. Smooth fade.
  getStarAlpha() {
    const t = this.time;
    if (t < 0.2 || t > 0.85) return 1.0;
    if (t < 0.3) return 1.0 - (t - 0.2) / 0.1; // fade out at dawn
    if (t > 0.75) return (t - 0.75) / 0.1;      // fade in at dusk
    return 0; // daytime = no stars
  }

  // Sun/moon position: returns {x: 0-1 across sky, y: 0-1 height}
  // Sun visible ~0.22-0.78, moon visible rest of the time
  getCelestialPosition() {
    const t = this.time;
    let bodyT, isSun;

    if (t >= 0.22 && t <= 0.78) {
      // Sun arc
      isSun = true;
      bodyT = (t - 0.22) / 0.56; // 0 to 1 across sun's visible arc
    } else {
      // Moon arc
      isSun = false;
      const moonT = t < 0.22 ? t + 0.22 : t - 0.78;
      bodyT = moonT / 0.44; // 0 to 1 across moon's visible arc
    }

    const x = bodyT; // 0=left, 1=right
    // Arc: highest at midpoint (sin curve)
    const y = Math.sin(bodyT * Math.PI);

    return { x, y, isSun };
  }
}
