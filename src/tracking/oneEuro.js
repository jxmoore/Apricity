// One Euro filter: low jitter when still, low lag when moving.
// https://gery.casiez.net/1euro/

function alpha(cutoff, dt) {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

export class OneEuroFilter {
  constructor({ minCutoff = 1.5, beta = 0.3, dCutoff = 1.0 } = {}) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.reset();
  }

  reset() {
    this.x = null;
    this.dx = 0;
    this.t = null;
  }

  /** @param {number} value @param {number} t seconds */
  filter(value, t) {
    if (this.x === null || this.t === null || t <= this.t) {
      this.x = value;
      this.t = t;
      this.dx = 0;
      return value;
    }
    const dt = t - this.t;
    this.t = t;
    const rawDx = (value - this.x) / dt;
    this.dx += alpha(this.dCutoff, dt) * (rawDx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += alpha(cutoff, dt) * (value - this.x);
    return this.x;
  }
}

/** Filters a fixed-length vector of values, one filter per channel. */
export class VectorFilter {
  constructor(size, options) {
    this.filters = Array.from({ length: size }, () => new OneEuroFilter(options));
    this.out = new Float32Array(size);
  }

  setOptions({ minCutoff, beta }) {
    for (const f of this.filters) {
      if (minCutoff !== undefined) f.minCutoff = minCutoff;
      if (beta !== undefined) f.beta = beta;
    }
  }

  reset() {
    for (const f of this.filters) f.reset();
  }

  filter(values, t) {
    for (let i = 0; i < values.length; i++) this.out[i] = this.filters[i].filter(values[i], t);
    return this.out;
  }
}
