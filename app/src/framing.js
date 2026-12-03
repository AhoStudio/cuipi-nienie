// Visible resting bounds in the camera plane, including the toy's own wrapper.
class ToyFrame {
  constructor() {
    this.left = this.bottom = Infinity;
    this.right = this.top = -Infinity;
  }

  include(x, y) {
    this.left = Math.min(this.left, x);
    this.right = Math.max(this.right, x);
    this.bottom = Math.min(this.bottom, y);
    this.top = Math.max(this.top, y);
  }

  get centerX() { return (this.left + this.right) / 2; }
  get centerY() { return (this.bottom + this.top) / 2; }

  viewHeight(w, h) {
    const width = this.right - this.left, height = this.top - this.bottom;
    // Match bounding-box area across silhouettes. Keep room for the controls on short screens.
    const side = Math.min(w, h) * (h <= 500 && w > h ? 0.52 : 0.64);
    return Math.max(h * Math.sqrt(width * height) / side, width * h / (0.94 * w), height / 0.76);
  }

  includeGeometry(camera, positions, worldMatrix) {
    const toCamera = camera.matrixWorldInverse.clone().multiply(worldMatrix);
    const p = camera.position.clone();
    for (let i = 0; i < positions.length; i += 3) {
      p.fromArray(positions, i).applyMatrix4(toCamera);
      this.include(p.x / -p.z, p.y / -p.z);
    }
  }

  static fromMeshes(camera, meshes) {
    const frame = new ToyFrame();
    for (const mesh of meshes) {
      mesh.updateWorldMatrix(true, false);
      frame.includeGeometry(camera, mesh.geometry.attributes.position.array, mesh.matrixWorld);
    }
    return frame;
  }

  fitCamera(camera, w, h, displayScale = 1) {
    const height = this.viewHeight(w, h) / displayScale, pixels = h / height;
    camera.zoom = 2 * Math.tan(camera.fov * Math.PI / 360) / height;
    camera.setViewOffset(w, h, this.centerX * pixels, -this.centerY * pixels, w, h);
  }
}
