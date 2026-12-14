import "../styles/award-effects.css";
import { tiers, type AchievementTier } from "../data/achievements";

function stars(count: number, level: number) {
  return Array.from({ length: count }, (_, i) => {
    const angle = i * 137.508;
    const radius = 54 + ((i * 23) % 54);
    const size = 4 + ((i * 7) % 10);
    const delay = 90 + ((i * 139) % (260 + level * 100));
    return `<i class="award-spark" style="--angle:${angle}deg;--radius:${radius}%;--size:${size}px;--wait:${delay}ms"></i>`;
  }).join("");
}

// Decoration is built only for the active notification or an unlocked detail.
export function awardArt(tier: AchievementTier) {
  const level = tiers.indexOf(tier);
  const sparks = stars([3, 7, 12, 20, 32][level] ?? 0, level);
  const feathers = Array.from({ length: 5 }, (_, i) =>
    `<i style="--plume:${i};--slope:${i * 12 - 26}deg"></i>`
  ).join("");
  return `<span aria-hidden="true" class="award-aura"><span class="award-art">
    <span class="award-bloom"></span>
    ${level >= 1 ? '<span class="award-wave"></span>' : ""}
    ${level >= 2 ? '<span class="award-orbit"></span><span class="award-flare"></span>' : ""}
    ${level >= 3 ? '<span class="award-dial"></span><span class="award-prisms"></span>' : ""}
    ${level === 4 ? `<span class="award-wing">${feathers}</span><span class="award-wing mirror">${feathers}</span><span class="award-corona"></span>` : ""}
    ${sparks}
  </span></span>`;
}

export function salute(tier: AchievementTier) {
  if (tier !== "专家" && tier !== "大师") return "";
  const burst = stars(tier === "大师" ? 14 : 8, 2);
  return `<span class="award-salute" aria-hidden="true"><span>${burst}</span><span>${burst}</span></span>`;
}
