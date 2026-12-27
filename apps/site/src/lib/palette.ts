export const palette = [
  ["红", "#df5055"], ["橙", "#eb8c37"], ["黄", "#eac943"], ["绿", "#45a653"],
  ["青", "#19afbc"], ["蓝", "#5085eb"], ["紫", "#9463c9"], ["粉", "#e067ae"],
  ["浅灰", "#ccd0d8"], ["深灰", "#596071"],
] as const;

// Count broad hue families on a small thumbnail. Ignore transparent padding,
// and downweight desaturated backgrounds without discarding grayscale art.
export function dominantTone(rgba: Uint8ClampedArray): number | undefined {
  const weights = palette.map(() => 0);
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const alpha = rgba[i + 3]! / 255;
    if (alpha < .4) continue;
    const r = rgba[i]!, g = rgba[i + 1]!, b = rgba[i + 2]!;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const chroma = max - min;
    if (chroma < 26 || max < 40) {
      const bucket = max >= 152 ? 8 : 9;
      weights[bucket] = weights[bucket]! + .38 * alpha;
      continue;
    }
    const hue = ((max === r ? (g - b) / chroma : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4) * 60 + 360) % 360;
    const bucket = hue <= 15 || hue > 341 ? 0 : hue <= 43 ? 1 : hue <= 72 ? 2 : hue <= 158 ? 3
      : hue <= 195 ? 4 : hue <= 254 ? 5 : hue <= 295 ? 6 : 7;
    weights[bucket] = weights[bucket]! + (.5 + chroma / 255) * alpha;
  }
  const peak = Math.max(...weights);
  return peak ? weights.indexOf(peak) : undefined;
}
