// ---------- One Euro filter ----------
// Smooths hard when the hand is still (kills jitter), barely at all when it moves
// fast (no lag on a pluck). Casiez et al., CHI 2012.
export class OneEuro {
  x: number | null = null; // last output
  dx = 0;                  // smoothed speed
  t = 0;                   // time of the last sample, in seconds
  constructor(public minCutoff = 1.4, public beta = 0.012, public dCutoff = 1.0) {}
  static alpha(cutoff: number, dt: number) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  filter(x: number, t: number) {
    if (this.x === null) { this.x = x; this.t = t; return x; }
    const dt = Math.max(1e-3, t - this.t); this.t = t;
    this.dx += OneEuro.alpha(this.dCutoff, dt) * ((x - this.x) / dt - this.dx);
    this.x = this.x + OneEuro.alpha(this.minCutoff + this.beta * Math.abs(this.dx), dt) * (x - this.x);
    return this.x;
  }
}
