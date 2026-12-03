// A local pressure field shared by tabletop toys. Neighbours exchange load and a hard press leaves a dent.
class ClayPressureField {
  constructor(size = 21) {
    this.size = size;
    this.extent = 1.34;
    this.step = 2 * this.extent / (this.size - 1);
    const n = this.size ** 2;
    this.dent = new Float32Array(n);
    this.plastic = new Float32Array(n);
    this.velocity = new Float32Array(n);
    this.load = new Float32Array(n);
    this.dx = new Float32Array(n);
    this.dy = new Float32Array(n);
  }

  bind(x, y) {
    const u = Math.min(this.size - 1.001, Math.max(0, (x + this.extent) / this.step));
    const v = Math.min(this.size - 1.001, Math.max(0, (y + this.extent) / this.step));
    return {i: Math.floor(v) * this.size + Math.floor(u), x: u % 1, y: v % 1};
  }

  read(data, b) {
    const j = b.i + this.size, a = data[b.i] + b.x * (data[b.i + 1] - data[b.i]);
    return a + b.y * (data[j] + b.x * (data[j + 1] - data[j]) - a);
  }

  press(x, y, strength, spread) {
    const r = 0.69 * spread, s = this.size;
    const minX = Math.max(1, Math.floor((x - r + this.extent) / this.step));
    const maxX = Math.min(s - 2, Math.ceil((x + r + this.extent) / this.step));
    const minY = Math.max(1, Math.floor((y - r + this.extent) / this.step));
    const maxY = Math.min(s - 2, Math.ceil((y + r + this.extent) / this.step));
    for (let row = minY; row <= maxY; row++) {
      for (let col = minX; col <= maxX; col++) {
        const dx = col * this.step - this.extent - x, dy = row * this.step - this.extent - y;
        const w = Math.max(0, 1 - (dx * dx + dy * dy) / (r * r)), k = row * s + col;
        this.load[k] = Math.min(1, this.load[k] + strength * w * w);
      }
    }
  }

  advance(h) {
    const s = this.size, d = this.dent, v = this.velocity, rest = this.plastic;
    let changed = false;
    for (let row = 1; row < s - 1; row++) {
      for (let col = 1; col < s - 1; col++) {
        const i = row * s + col, p = this.load[i];
        const target = Math.max(rest[i], 0.045 * p + 0.114 * Math.max(0, p - 0.21));
        const neighbours = (d[i - s] + d[i + s] + d[i - 1] + d[i + 1]) * 0.25;
        v[i] += h * (330 * (target - d[i]) + 47 * (neighbours - d[i]) - 32 * v[i]);
        if (p > 0.12 && d[i] > rest[i] + 0.019) rest[i] += h * 12 * (d[i] - rest[i] - 0.019);
        if (Math.abs(v[i]) > 0.00012) changed = true;
      }
    }
    for (let i = 0; i < d.length; i++) d[i] = Math.max(0, d[i] + h * v[i]);
    return changed;
  }

  gradients() {
    const s = this.size, d = this.dent, scale = 0.5 / this.step;
    for (let i = s + 1; i < d.length - s - 1; i++) {
      this.dx[i] = (d[i + 1] - d[i - 1]) * scale;
      this.dy[i] = (d[i + s] - d[i - s]) * scale;
    }
  }
}
