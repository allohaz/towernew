export const WORLD = 5000;          // размер мира, м
export const REGION = 1000;         // размер региона, м (сетка 5x5)
export const GRID = 5;
export const CHUNK = 250;           // размер чанка рельефа, м (4x4 чанка на регион)
export const CHUNK_SEGS = 48;       // сегментов на чанк (~5.2 м)
export const LOAD_R = 800;          // радиус подгрузки чанков вокруг игрока
export const UNLOAD_R = 980;
export const VIEW_DIST = 1200;      // дальность отрисовки (far + туман)
export const MAX_H = 800;
export const WATER_Y = 82;
export const SEED = 1337;

export interface Cost { gold: number; wood: number; stone: number }

export type TowerKind = 'arrow' | 'mage' | 'cannon' | 'ballista';
export interface TowerDef {
  name: string;
  desc: string;
  cost: Cost;
  range: number;
  damage: number;
  cooldown: number;
  hp: number;
  splash: number;
  slow: number;       // 0 = нет замедления
  projSpeed: number;
  arc: number;
  color: number;
}
export const TOWER_ORDER: TowerKind[] = ['arrow', 'mage', 'cannon', 'ballista'];
export const TOWERS: Record<TowerKind, TowerDef> = {
  arrow:    { name: 'Лучная башня', desc: 'Быстрые стрелы', cost: { gold: 150, wood: 40, stone: 10 }, range: 38, damage: 22, cooldown: 0.7, hp: 300, splash: 0, slow: 0, projSpeed: 60, arc: 3, color: 0xd9c08a },
  mage:     { name: 'Башня магии', desc: 'Урон и замедление', cost: { gold: 250, wood: 20, stone: 40 }, range: 34, damage: 30, cooldown: 1.3, hp: 260, splash: 0, slow: 0.45, projSpeed: 45, arc: 0, color: 0x6fb4ff },
  cannon:   { name: 'Пушка', desc: 'Урон по площади', cost: { gold: 300, wood: 30, stone: 60 }, range: 44, damage: 70, cooldown: 2.6, hp: 420, splash: 7, slow: 0, projSpeed: 40, arc: 14, color: 0x555555 },
  ballista: { name: 'Баллиста', desc: 'Дальний мощный выстрел', cost: { gold: 200, wood: 60, stone: 30 }, range: 62, damage: 150, cooldown: 3.2, hp: 280, splash: 0, slow: 0, projSpeed: 90, arc: 1.5, color: 0x9b6b3a },
};

export type EnemyKind = 'goblin' | 'orc' | 'brute' | 'ram';
export interface EnemyDef {
  name: string;
  hp: number;
  speed: number;
  damage: number;
  attackCd: number;
  reward: number;
  scale: number;
  aggro: number;           // радиус интереса к башням/игроку
  targetsPlayer: boolean;
  towersOnly: boolean;     // только сооружения
  fortressOnly: boolean;
}
export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  goblin: { name: 'Гоблин', hp: 60, speed: 7, damage: 8, attackCd: 0.8, reward: 15, scale: 0.8, aggro: 10, targetsPlayer: true, towersOnly: false, fortressOnly: false },
  orc:    { name: 'Орк', hp: 170, speed: 4.8, damage: 16, attackCd: 1.1, reward: 32, scale: 1.05, aggro: 14, targetsPlayer: true, towersOnly: false, fortressOnly: false },
  brute:  { name: 'Огр', hp: 560, speed: 3.2, damage: 42, attackCd: 1.6, reward: 75, scale: 1.7, aggro: 20, targetsPlayer: false, towersOnly: true, fortressOnly: false },
  ram:    { name: 'Таран', hp: 950, speed: 2.7, damage: 120, attackCd: 2.0, reward: 120, scale: 1.0, aggro: 0, targetsPlayer: false, towersOnly: false, fortressOnly: true },
};

export const START_RES: Cost = { gold: 800, wood: 400, stone: 250 };
export const WAVE_COUNT = 6;
export const PREP_TIME = 40;
export const FORTRESS_HP = 1500;
export const FORTRESS_RADIUS = 27;
