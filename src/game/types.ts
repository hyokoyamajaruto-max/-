import type { WeaponId } from '../lib/gameCatalog';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type EnemyType = 'sweeper' | 'sniper' | 'charger' | 'boss';

export type DeviceControlMode = 'pc' | 'touch' | 'hybrid';

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  aimAngle: number;
  hp: number;
  maxHp: number;
  invulnTimer: number;
  dashTimer: number;
  dashCooldown: number;
  dashMaxCooldown: number;
  dashDirX: number;
  dashDirY: number;
  fireCooldown: number;
  hitFlashTimer: number;
  squashX: number;
  squashY: number;
  weaponId: WeaponId;
  afterimages: Array<{ x: number; y: number; angle: number; alpha: number }>;
}

export interface Projectile {
  id: number;
  fromPlayer: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  life: number;
  homing: boolean;
  color: string;
}

export interface Enemy {
  id: number;
  type: EnemyType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  state: 'move' | 'windup' | 'attack' | 'recover' | 'dying';
  stateTimer: number;
  hitFlashTimer: number;
  dyingTimer: number;
  hasToken: boolean;
  targetX: number;
  targetY: number;
  phaseOffset: number;
}

export interface EnergyOrb {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  heal: boolean;
  life: number;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  ring: boolean;
}

export interface InputState {
  moveX: number;
  moveY: number;
  aimAngle: number;
  hasExplicitAim: boolean;
  firing: boolean;
  dashJustPressed: boolean;
}

export interface SoundEvents {
  shoot?: WeaponId;
  hit?: boolean;
  kill?: 'normal' | 'heavy';
  dash?: boolean;
  pickup?: boolean;
  playerHurt?: boolean;
  waveClear?: boolean;
  gameOver?: boolean;
}

export interface WorldState {
  phase: GamePhase;
  time: number;
  wave: number;
  waveKillsRemaining: number;
  waveSpawned: number;
  waveTotalToSpawn: number;
  spawnTimer: number;
  waveBannerTimer: number;
  score: number;
  kills: number;
  combo: number;
  comboTimer: number;
  hitstopTimer: number;
  cameraTrauma: number;
  nextEntityId: number;
  player: PlayerState;
  projectiles: Projectile[];
  enemies: Enemy[];
  orbs: EnergyOrb[];
  particles: Particle[];
  particleCursor: number;
  bossActive: boolean;
}

export interface GameHudSnapshot {
  phase: GamePhase;
  score: number;
  bestScore: number;
  wave: number;
  waveProgress: number;
  hp: number;
  maxHp: number;
  combo: number;
  kills: number;
  dashReadyRatio: number;
  weaponId: WeaponId;
  waveBanner: string | null;
  bossHpRatio: number | null;
  clearTimeSec: number;
}
