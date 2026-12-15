export type Camera = { x: number; y: number; scale: number };
export const CAMERA_MIN = 0.34;
export const CAMERA_MAX = 1.8;
export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
export function clampAxis(offset: number, viewportSize: number, scaledWorldSize: number, padding: number): number {
  if (scaledWorldSize <= viewportSize - padding * 2) return (viewportSize - scaledWorldSize) / 2;
  return clamp(offset, viewportSize - padding - scaledWorldSize, padding);
}

export function zoomAt(camera: Camera, nextScale: number, x: number, y: number, minimum = CAMERA_MIN): Camera {
  const scale = clamp(nextScale, minimum, CAMERA_MAX);
  return { x: x - (x - camera.x) / camera.scale * scale, y: y - (y - camera.y) / camera.scale * scale, scale };
}
