export type TileSuit = 'man' | 'pin' | 'sou' | 'wind' | 'dragon';

export interface TileDef {
  id: number;
  suit: TileSuit;
  value: number; // 1-9 for suited, 1-4 for wind, 1-3 for dragon
  name: string;
  shortName: string;
}

const KANJI_NUMS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const WIND_NAMES = ['', '東', '南', '西', '北'];
const DRAGON_NAMES = ['', '白', '發', '中'];

export const TILE_DEFS: TileDef[] = [
  // 0..8: 萬子 (Manzu / Characters)
  ...Array.from({ length: 9 }, (_, i) => ({
    id: i,
    suit: 'man' as const,
    value: i + 1,
    name: `${KANJI_NUMS[i + 1]}萬`,
    shortName: `${i + 1}萬`,
  })),
  // 9..17: 筒子 (Pinzu / Dots)
  ...Array.from({ length: 9 }, (_, i) => ({
    id: 9 + i,
    suit: 'pin' as const,
    value: i + 1,
    name: `${KANJI_NUMS[i + 1]}筒`,
    shortName: `${i + 1}筒`,
  })),
  // 18..26: 索子 (Souzu / Bamboos)
  ...Array.from({ length: 9 }, (_, i) => ({
    id: 18 + i,
    suit: 'sou' as const,
    value: i + 1,
    name: `${KANJI_NUMS[i + 1]}索`,
    shortName: `${i + 1}索`,
  })),
  // 27..30: 風牌 (Winds)
  ...Array.from({ length: 4 }, (_, i) => ({
    id: 27 + i,
    suit: 'wind' as const,
    value: i + 1,
    name: WIND_NAMES[i + 1],
    shortName: WIND_NAMES[i + 1],
  })),
  // 31..33: 三元牌 (Dragons)
  ...Array.from({ length: 3 }, (_, i) => ({
    id: 31 + i,
    suit: 'dragon' as const,
    value: i + 1,
    name: DRAGON_NAMES[i + 1],
    shortName: DRAGON_NAMES[i + 1],
  })),
];

export function getTileDef(id: number): TileDef {
  return TILE_DEFS[id] ?? TILE_DEFS[0];
}
