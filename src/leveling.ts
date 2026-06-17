// src/leveling.ts
// XP → level math. Reaching level 1 costs 100 XP, and each subsequent level
// costs 15% more XP than the previous one. Below 100 XP you are level 0.
const BASE = 100;
const GROWTH = 1.15;

/** Cumulative XP needed to BE at `level` (level 0 = 0 XP). */
function thresholdFor(level: number): number {
  if (level <= 0) return 0;
  // Σ_{k=1..level} BASE·GROWTH^(k-1) = BASE·(GROWTH^level − 1)/(GROWTH − 1)
  return Math.round((BASE * (Math.pow(GROWTH, level) - 1)) / (GROWTH - 1));
}

export function levelForScore(score: number): number {
  let level = 0;
  while (thresholdFor(level + 1) <= score) level++;
  return level;
}

export type LevelInfo = {
  level: number;
  floor: number; // XP at the start of this level
  ceiling: number; // XP needed to reach the next level
  intoLevel: number; // XP earned within the current level
  span: number; // XP between this level and the next
  progress: number; // 0..1 toward the next level
};

export function levelInfo(score: number): LevelInfo {
  const level = levelForScore(score);
  const floor = thresholdFor(level);
  const ceiling = thresholdFor(level + 1);
  const span = ceiling - floor;
  const intoLevel = score - floor;
  return {
    level,
    floor,
    ceiling,
    intoLevel,
    span,
    progress: span > 0 ? Math.min(1, intoLevel / span) : 0,
  };
}
