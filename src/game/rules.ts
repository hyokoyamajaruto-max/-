import type { WeaponId } from '../lib/gameCatalog';
import type {
  Enemy,
  EnemyType,
  InputState,
  Particle,
  SoundEvents,
  WorldState,
} from './types';

export const WORLD_WIDTH = 1600;
export const WORLD_HEIGHT = 1000;
export const ARENA_MARGIN = 44;
export const PARTICLE_POOL_SIZE = 256;
export const MAX_ATTACK_TOKENS = 3;

export function clampDt(rawDt: number): number {
  if (!Number.isFinite(rawDt) || rawDt <= 0) return 0;
  return Math.min(rawDt, 0.05);
}

function createParticlePool(): Particle[] {
  const pool: Particle[] = [];
  for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
    pool.push({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 2,
      life: 0,
      maxLife: 1,
      color: '#22D3EE',
      ring: false,
    });
  }
  return pool;
}

export function spawnParticle(
  world: WorldState,
  x: number,
  y: number,
  vx: number,
  vy: number,
  size: number,
  maxLife: number,
  color: string,
  ring = false,
): void {
  const p = world.particles[world.particleCursor];
  p.active = true;
  p.x = x;
  p.y = y;
  p.vx = vx;
  p.vy = vy;
  p.size = size;
  p.life = maxLife;
  p.maxLife = maxLife;
  p.color = color;
  p.ring = ring;
  world.particleCursor = (world.particleCursor + 1) % PARTICLE_POOL_SIZE;
}

export function spawnBurst(
  world: WorldState,
  x: number,
  y: number,
  count: number,
  speed: number,
  color: string,
  includeRing = false,
): void {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const spd = speed * (0.45 + Math.random() * 0.75);
    spawnParticle(
      world,
      x,
      y,
      Math.cos(angle) * spd,
      Math.sin(angle) * spd,
      2.5 + Math.random() * 3.5,
      0.24 + Math.random() * 0.32,
      color,
      false,
    );
  }
  if (includeRing) {
    spawnParticle(world, x, y, 0, 0, 14, 0.32, color, true);
  }
}

export function getWaveQuota(wave: number): number {
  if (wave % 3 === 0) {
    return 4 + Math.floor(wave * 1.3);
  }
  return 6 + Math.floor(wave * 2.2);
}

export function createInitialWorldState(weaponId: WeaponId = 'plasma'): WorldState {
  const quota = getWaveQuota(1);
  return {
    phase: 'title',
    time: 0,
    wave: 1,
    waveKillsRemaining: quota,
    waveSpawned: 0,
    waveTotalToSpawn: quota,
    spawnTimer: 0.9,
    waveBannerTimer: 1.8,
    score: 0,
    kills: 0,
    combo: 1,
    comboTimer: 0,
    hitstopTimer: 0,
    cameraTrauma: 0,
    nextEntityId: 1,
    player: {
      x: WORLD_WIDTH / 2,
      y: WORLD_HEIGHT / 2,
      vx: 0,
      vy: 0,
      aimAngle: -Math.PI / 2,
      hp: 5,
      maxHp: 5,
      invulnTimer: 1.4,
      dashTimer: 0,
      dashCooldown: 0,
      dashMaxCooldown: 1.5,
      dashDirX: 0,
      dashDirY: -1,
      fireCooldown: 0,
      hitFlashTimer: 0,
      squashX: 1,
      squashY: 1,
      weaponId,
      afterimages: [],
    },
    projectiles: [],
    enemies: [],
    orbs: [],
    particles: createParticlePool(),
    particleCursor: 0,
    bossActive: false,
  };
}

function pickEnemyType(world: WorldState): EnemyType {
  if (world.wave % 3 === 0 && !world.bossActive && world.waveSpawned === 0) {
    return 'boss';
  }
  if (world.wave === 1 && world.waveSpawned < 3) {
    return 'sweeper';
  }
  const r = Math.random();
  if (world.wave >= 3 && r < 0.25) return 'charger';
  if (world.wave >= 2 && r < 0.52) return 'sniper';
  if (world.wave >= 2 && r < 0.68) return 'charger';
  return 'sweeper';
}

export function spawnEnemy(world: WorldState, forcedType?: EnemyType): Enemy {
  const type = forcedType ?? pickEnemyType(world);
  const edge = Math.floor(Math.random() * 4);
  let x = WORLD_WIDTH / 2;
  let y = ARENA_MARGIN + 20;
  if (edge === 0) {
    x = ARENA_MARGIN + Math.random() * (WORLD_WIDTH - ARENA_MARGIN * 2);
    y = ARENA_MARGIN + 10;
  } else if (edge === 1) {
    x = WORLD_WIDTH - ARENA_MARGIN - 10;
    y = ARENA_MARGIN + Math.random() * (WORLD_HEIGHT - ARENA_MARGIN * 2);
  } else if (edge === 2) {
    x = ARENA_MARGIN + Math.random() * (WORLD_WIDTH - ARENA_MARGIN * 2);
    y = WORLD_HEIGHT - ARENA_MARGIN - 10;
  } else {
    x = ARENA_MARGIN + 10;
    y = ARENA_MARGIN + Math.random() * (WORLD_HEIGHT - ARENA_MARGIN * 2);
  }

  // Ensure safe spawn distance from player
  const dx = x - world.player.x;
  const dy = y - world.player.y;
  if (Math.hypot(dx, dy) < 340) {
    x = world.player.x < WORLD_WIDTH / 2 ? WORLD_WIDTH - 120 : 120;
    y = world.player.y < WORLD_HEIGHT / 2 ? WORLD_HEIGHT - 120 : 120;
  }

  const speedScale = 1 + Math.min(0.45, (world.wave - 1) * 0.055);
  const hpScale = 1 + Math.floor((world.wave - 1) / 3);

  let hp = 2 + hpScale;
  let radius = 18;
  let speed = 155 * speedScale;
  if (type === 'sniper') {
    hp = 3 + hpScale;
    radius = 20;
    speed = 115 * speedScale;
  } else if (type === 'charger') {
    hp = 4 + hpScale;
    radius = 22;
    speed = 130 * speedScale;
  } else if (type === 'boss') {
    hp = 26 + world.wave * 4;
    radius = 44;
    speed = 82 * speedScale;
    world.bossActive = true;
  }

  const enemy: Enemy = {
    id: world.nextEntityId++,
    type,
    x,
    y,
    vx: 0,
    vy: 0,
    angle: Math.atan2(world.player.y - y, world.player.x - x),
    radius,
    hp,
    maxHp: hp,
    speed,
    state: 'move',
    stateTimer: 0.7 + Math.random() * 0.7,
    hitFlashTimer: 0,
    dyingTimer: 0,
    hasToken: false,
    targetX: world.player.x,
    targetY: world.player.y,
    phaseOffset: Math.random() * Math.PI * 2,
  };

  world.enemies.push(enemy);
  return enemy;
}

function activeTokenCount(world: WorldState): number {
  let count = 0;
  for (const e of world.enemies) {
    if (e.hasToken && e.state !== 'dying') count++;
  }
  return count;
}

function findNearestEnemy(world: WorldState, x: number, y: number): Enemy | null {
  let best: Enemy | null = null;
  let bestDist = Infinity;
  for (const e of world.enemies) {
    if (e.state === 'dying') continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = e;
    }
  }
  return best;
}

function firePlayerWeapon(world: WorldState, sounds: SoundEvents): void {
  const p = world.player;
  const weapon = p.weaponId;
  sounds.shoot = weapon;

  // Subtle recoil squash
  p.squashX = 0.88;
  p.squashY = 1.14;

  const muzzleX = p.x + Math.cos(p.aimAngle) * 20;
  const muzzleY = p.y + Math.sin(p.aimAngle) * 20;

  if (weapon === 'plasma') {
    p.fireCooldown = 0.12;
    const perpX = -Math.sin(p.aimAngle) * 7;
    const perpY = Math.cos(p.aimAngle) * 7;
    const speed = 940;
    for (const sign of [-1, 1]) {
      world.projectiles.push({
        id: world.nextEntityId++,
        fromPlayer: true,
        x: muzzleX + perpX * sign,
        y: muzzleY + perpY * sign,
        vx: Math.cos(p.aimAngle) * speed,
        vy: Math.sin(p.aimAngle) * speed,
        radius: 5,
        damage: 1,
        life: 1.5,
        homing: false,
        color: '#22D3EE',
      });
    }
    spawnParticle(
      world,
      muzzleX,
      muzzleY,
      Math.cos(p.aimAngle) * 90,
      Math.sin(p.aimAngle) * 90,
      4,
      0.12,
      '#67E8F9',
    );
  } else if (weapon === 'scatter') {
    p.fireCooldown = 0.31;
    const spreadAngles = [-0.28, -0.14, 0, 0.14, 0.28];
    const speed = 780;
    for (const offset of spreadAngles) {
      const a = p.aimAngle + offset;
      world.projectiles.push({
        id: world.nextEntityId++,
        fromPlayer: true,
        x: muzzleX,
        y: muzzleY,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        radius: 6,
        damage: 1,
        life: 0.72,
        homing: false,
        color: '#F59E0B',
      });
    }
    spawnBurst(world, muzzleX, muzzleY, 5, 160, '#FBBF24');
  } else {
    // homing
    p.fireCooldown = 0.22;
    const speed = 580;
    for (const offset of [-0.22, 0.22]) {
      const a = p.aimAngle + offset;
      world.projectiles.push({
        id: world.nextEntityId++,
        fromPlayer: true,
        x: muzzleX,
        y: muzzleY,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        radius: 6,
        damage: 1.25,
        life: 2.1,
        homing: true,
        color: '#34D399',
      });
    }
  }
}

export function stepWorldSimulation(
  world: WorldState,
  input: InputState,
  rawDt: number,
): SoundEvents {
  const dt = clampDt(rawDt);
  const sounds: SoundEvents = {};

  if (world.phase === 'paused' || world.phase === 'gameover') {
    return sounds;
  }

  // Decay visual trauma and particles in real dt even during hitstop
  world.cameraTrauma = Math.max(0, world.cameraTrauma - dt * 2.1);
  if (world.waveBannerTimer > 0) {
    world.waveBannerTimer = Math.max(0, world.waveBannerTimer - dt);
  }
  for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
    const pt = world.particles[i];
    if (!pt.active) continue;
    pt.life -= dt;
    if (pt.life <= 0) {
      pt.active = false;
      continue;
    }
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= 0.94;
    pt.vy *= 0.94;
  }

  if (world.hitstopTimer > 0) {
    world.hitstopTimer = Math.max(0, world.hitstopTimer - dt);
    return sounds;
  }

  world.time += dt;

  // Title screen ambient orbital patrol
  if (world.phase === 'title') {
    const orbitAngle = world.time * 0.45;
    world.player.x = WORLD_WIDTH * 0.62 + Math.cos(orbitAngle) * 140;
    world.player.y = WORLD_HEIGHT * 0.5 + Math.sin(orbitAngle * 1.4) * 90;
    world.player.aimAngle = orbitAngle + Math.PI / 2;
    if (Math.random() < 0.35) {
      const backX = world.player.x - Math.cos(world.player.aimAngle) * 18;
      const backY = world.player.y - Math.sin(world.player.aimAngle) * 18;
      spawnParticle(
        world,
        backX,
        backY,
        -Math.cos(world.player.aimAngle) * 70 + (Math.random() - 0.5) * 30,
        -Math.sin(world.player.aimAngle) * 70 + (Math.random() - 0.5) * 30,
        3,
        0.35,
        '#22D3EE',
      );
    }
    return sounds;
  }

  // Active Playing Simulation
  const p = world.player;
  p.invulnTimer = Math.max(0, p.invulnTimer - dt);
  p.dashCooldown = Math.max(0, p.dashCooldown - dt);
  p.fireCooldown = Math.max(0, p.fireCooldown - dt);
  p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
  p.squashX += (1 - p.squashX) * Math.min(1, dt * 14);
  p.squashY += (1 - p.squashY) * Math.min(1, dt * 14);

  if (world.comboTimer > 0) {
    world.comboTimer -= dt;
    if (world.comboTimer <= 0) {
      world.combo = 1;
    }
  }

  // Update afterimages
  for (let i = p.afterimages.length - 1; i >= 0; i--) {
    p.afterimages[i].alpha -= dt * 4.5;
    if (p.afterimages[i].alpha <= 0) {
      p.afterimages.splice(i, 1);
    }
  }

  // Movement vector normalization
  const moveMag = Math.hypot(input.moveX, input.moveY);
  const normX = moveMag > 1 ? input.moveX / moveMag : input.moveX;
  const normY = moveMag > 1 ? input.moveY / moveMag : input.moveY;

  // Dash initiation
  if (input.dashJustPressed && p.dashCooldown <= 0 && p.dashTimer <= 0) {
    p.dashTimer = 0.17;
    p.dashCooldown = p.dashMaxCooldown;
    p.invulnTimer = Math.max(p.invulnTimer, 0.24);
    if (moveMag > 0.15) {
      p.dashDirX = normX / Math.max(moveMag, 0.001);
      p.dashDirY = normY / Math.max(moveMag, 0.001);
      const dm = Math.hypot(p.dashDirX, p.dashDirY);
      p.dashDirX /= dm;
      p.dashDirY /= dm;
    } else {
      p.dashDirX = Math.cos(p.aimAngle);
      p.dashDirY = Math.sin(p.aimAngle);
    }
    p.squashX = 1.32;
    p.squashY = 0.72;
    sounds.dash = true;
    spawnBurst(world, p.x, p.y, 10, 240, '#F59E0B', true);
  }

  if (p.dashTimer > 0) {
    p.dashTimer = Math.max(0, p.dashTimer - dt);
    const dashSpeed = 920;
    p.vx = p.dashDirX * dashSpeed;
    p.vy = p.dashDirY * dashSpeed;
    p.afterimages.push({ x: p.x, y: p.y, angle: p.aimAngle, alpha: 0.7 });
  } else {
    const targetVx = normX * 365;
    const targetVy = normY * 365;
    const accel = Math.min(1, dt * 14);
    p.vx += (targetVx - p.vx) * accel;
    p.vy += (targetVy - p.vy) * accel;
  }

  p.x = Math.max(ARENA_MARGIN, Math.min(WORLD_WIDTH - ARENA_MARGIN, p.x + p.vx * dt));
  p.y = Math.max(ARENA_MARGIN, Math.min(WORLD_HEIGHT - ARENA_MARGIN, p.y + p.vy * dt));

  // Aim handling (explicit pointer or auto-assist to nearest enemy on touch fire)
  if (input.hasExplicitAim) {
    p.aimAngle = input.aimAngle;
  } else if (input.firing) {
    const nearest = findNearestEnemy(world, p.x, p.y);
    if (nearest) {
      p.aimAngle = Math.atan2(nearest.y - p.y, nearest.x - p.x);
    } else if (moveMag > 0.2) {
      p.aimAngle = Math.atan2(normY, normX);
    }
  } else if (moveMag > 0.2) {
    p.aimAngle = Math.atan2(normY, normX);
  }

  // Thruster trail particles when moving
  if (moveMag > 0.2 && Math.random() < 0.55) {
    spawnParticle(
      world,
      p.x - Math.cos(p.aimAngle) * 14,
      p.y - Math.sin(p.aimAngle) * 14,
      -normX * 80 + (Math.random() - 0.5) * 35,
      -normY * 80 + (Math.random() - 0.5) * 35,
      2.6,
      0.22,
      p.dashTimer > 0 ? '#F59E0B' : '#38BDF8',
    );
  }

  // Weapon firing
  if (input.firing && p.fireCooldown <= 0) {
    firePlayerWeapon(world, sounds);
  }

  // Wave spawning
  if (world.waveSpawned < world.waveTotalToSpawn) {
    world.spawnTimer -= dt;
    const maxConcurrent = Math.min(12, 4 + world.wave * 2);
    if (world.spawnTimer <= 0 && world.enemies.length < maxConcurrent) {
      spawnEnemy(world);
      world.waveSpawned++;
      world.spawnTimer = Math.max(0.45, 1.35 - world.wave * 0.08);
    }
  }

  // Step projectiles
  for (let i = world.projectiles.length - 1; i >= 0; i--) {
    const proj = world.projectiles[i];
    proj.life -= dt;
    if (proj.life <= 0) {
      world.projectiles.splice(i, 1);
      continue;
    }

    if (proj.fromPlayer && proj.homing) {
      const target = findNearestEnemy(world, proj.x, proj.y);
      if (target) {
        const desired = Math.atan2(target.y - proj.y, target.x - proj.x);
        const cur = Math.atan2(proj.vy, proj.vx);
        let diff = desired - cur;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const speed = Math.hypot(proj.vx, proj.vy);
        const nextA = cur + Math.max(-5.5 * dt, Math.min(5.5 * dt, diff));
        proj.vx = Math.cos(nextA) * speed;
        proj.vy = Math.sin(nextA) * speed;
      }
    }

    proj.x += proj.vx * dt;
    proj.y += proj.vy * dt;

    if (
      proj.x < 0 ||
      proj.x > WORLD_WIDTH ||
      proj.y < 0 ||
      proj.y > WORLD_HEIGHT
    ) {
      world.projectiles.splice(i, 1);
      continue;
    }

    if (proj.fromPlayer) {
      let hit = false;
      for (const e of world.enemies) {
        if (e.state === 'dying') continue;
        if (Math.hypot(proj.x - e.x, proj.y - e.y) <= e.radius + proj.radius) {
          e.hp -= proj.damage;
          e.hitFlashTimer = 0.06;
          e.vx += (proj.vx / Math.max(1, Math.hypot(proj.vx, proj.vy))) * 45;
          e.vy += (proj.vy / Math.max(1, Math.hypot(proj.vx, proj.vy))) * 45;
          spawnBurst(world, proj.x, proj.y, 4, 150, proj.color);
          hit = true;
          sounds.hit = true;
          if (e.hp <= 0) {
            e.state = 'dying';
            e.dyingTimer = 0.26;
            e.hasToken = false;
            const isHeavy = e.type === 'boss' || e.type === 'charger';
            world.hitstopTimer = isHeavy ? 0.055 : 0.022;
            world.cameraTrauma = Math.min(1, world.cameraTrauma + (isHeavy ? 0.52 : 0.2));
            sounds.kill = isHeavy ? 'heavy' : 'normal';
            const basePts =
              e.type === 'boss' ? 800 : e.type === 'charger' ? 160 : e.type === 'sniper' ? 140 : 100;
            world.score += Math.round(basePts * world.combo);
            world.kills++;
            world.waveKillsRemaining = Math.max(0, world.waveKillsRemaining - 1);
            world.combo = Math.min(5, Math.round((world.combo + 0.25) * 100) / 100);
            world.comboTimer = 4.2;
            if (e.type === 'boss') {
              world.bossActive = false;
            }
            spawnBurst(
              world,
              e.x,
              e.y,
              isHeavy ? 22 : 12,
              isHeavy ? 320 : 210,
              e.type === 'boss' ? '#F59E0B' : '#EF4444',
              true,
            );
            // Spawn energy/heal orb
            world.orbs.push({
              id: world.nextEntityId++,
              x: e.x,
              y: e.y,
              vx: (Math.random() - 0.5) * 60,
              vy: (Math.random() - 0.5) * 60,
              value: e.type === 'boss' ? 250 : 40,
              heal: e.type === 'boss' || Math.random() < 0.14,
              life: 10,
            });
          }
          break;
        }
      }
      if (hit) {
        world.projectiles.splice(i, 1);
      }
    } else {
      // Enemy projectile hitting player
      if (
        p.invulnTimer <= 0 &&
        Math.hypot(proj.x - p.x, proj.y - p.y) <= proj.radius + 14
      ) {
        applyPlayerDamage(world, proj.x, proj.y, sounds);
        world.projectiles.splice(i, 1);
      }
    }
  }

  // Step enemies (4 distinct behavior policies + attack token pool)
  for (let i = world.enemies.length - 1; i >= 0; i--) {
    const e = world.enemies[i];
    e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);

    if (e.state === 'dying') {
      e.dyingTimer -= dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.vx *= 0.9;
      e.vy *= 0.9;
      if (e.dyingTimer <= 0) {
        world.enemies.splice(i, 1);
      }
      continue;
    }

    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const dirX = dx / dist;
    const dirY = dy / dist;

    if (e.type === 'sweeper') {
      const strafe = Math.sin(world.time * 3.5 + e.phaseOffset) * 0.45;
      const perpX = -dirY;
      const perpY = dirX;
      e.vx += ((dirX + perpX * strafe) * e.speed - e.vx) * Math.min(1, dt * 6);
      e.vy += ((dirY + perpY * strafe) * e.speed - e.vy) * Math.min(1, dt * 6);
      e.angle = Math.atan2(e.vy, e.vx);
    } else if (e.type === 'sniper') {
      if (e.state === 'move') {
        const desiredDist = 310;
        const radial = dist > desiredDist + 40 ? 1 : dist < desiredDist - 40 ? -0.9 : 0;
        const orbit = Math.sin(e.phaseOffset) >= 0 ? 1 : -1;
        const tx = dirX * radial - dirY * orbit * 0.7;
        const ty = dirY * radial + dirX * orbit * 0.7;
        e.vx += (tx * e.speed - e.vx) * Math.min(1, dt * 5);
        e.vy += (ty * e.speed - e.vy) * Math.min(1, dt * 5);
        e.angle = Math.atan2(dy, dx);
        e.stateTimer -= dt;
        if (e.stateTimer <= 0 && activeTokenCount(world) < MAX_ATTACK_TOKENS) {
          e.hasToken = true;
          e.state = 'windup';
          e.stateTimer = 0.6;
          e.targetX = p.x;
          e.targetY = p.y;
        }
      } else if (e.state === 'windup') {
        e.vx *= 0.85;
        e.vy *= 0.85;
        e.angle = Math.atan2(p.y - e.y, p.x - e.x);
        e.targetX = p.x;
        e.targetY = p.y;
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          world.projectiles.push({
            id: world.nextEntityId++,
            fromPlayer: false,
            x: e.x + Math.cos(e.angle) * 20,
            y: e.y + Math.sin(e.angle) * 20,
            vx: Math.cos(e.angle) * 460,
            vy: Math.sin(e.angle) * 460,
            radius: 6,
            damage: 1,
            life: 2.6,
            homing: false,
            color: '#EF4444',
          });
          e.hasToken = false;
          e.state = 'recover';
          e.stateTimer = 0.85;
        }
      } else if (e.state === 'recover') {
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.state = 'move';
          e.stateTimer = 1.4 + Math.random() * 0.8;
        }
      }
    } else if (e.type === 'charger') {
      if (e.state === 'move') {
        e.vx += (dirX * e.speed - e.vx) * Math.min(1, dt * 5);
        e.vy += (dirY * e.speed - e.vy) * Math.min(1, dt * 5);
        e.angle = Math.atan2(dy, dx);
        e.stateTimer -= dt;
        if (dist < 360 && e.stateTimer <= 0 && activeTokenCount(world) < MAX_ATTACK_TOKENS) {
          e.hasToken = true;
          e.state = 'windup';
          e.stateTimer = 0.65;
          e.targetX = dirX;
          e.targetY = dirY;
        }
      } else if (e.state === 'windup') {
        e.vx *= 0.8;
        e.vy *= 0.8;
        e.targetX = dirX;
        e.targetY = dirY;
        e.angle = Math.atan2(dy, dx);
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.state = 'attack';
          e.stateTimer = 0.42;
          e.vx = e.targetX * 620;
          e.vy = e.targetY * 620;
        }
      } else if (e.state === 'attack') {
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.hasToken = false;
          e.state = 'recover';
          e.stateTimer = 0.7;
        }
      } else if (e.state === 'recover') {
        e.vx *= 0.88;
        e.vy *= 0.88;
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.state = 'move';
          e.stateTimer = 1.2 + Math.random() * 0.6;
        }
      }
    } else if (e.type === 'boss') {
      e.angle += dt * 0.9;
      if (e.state === 'move') {
        const orbitX = Math.cos(world.time * 0.65) * 280;
        const orbitY = Math.sin(world.time * 0.85) * 180;
        const tx = WORLD_WIDTH / 2 + orbitX - e.x;
        const ty = WORLD_HEIGHT / 2 + orbitY - e.y;
        const td = Math.max(1, Math.hypot(tx, ty));
        e.vx += ((tx / td) * e.speed - e.vx) * Math.min(1, dt * 3);
        e.vy += ((ty / td) * e.speed - e.vy) * Math.min(1, dt * 3);
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.state = 'windup';
          e.stateTimer = 0.7;
        }
      } else if (e.state === 'windup') {
        e.vx *= 0.9;
        e.vy *= 0.9;
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          const bolts = 10;
          const baseA = Math.atan2(dy, dx);
          for (let b = 0; b < bolts; b++) {
            const a = baseA + (Math.PI * 2 * b) / bolts;
            world.projectiles.push({
              id: world.nextEntityId++,
              fromPlayer: false,
              x: e.x + Math.cos(a) * 38,
              y: e.y + Math.sin(a) * 38,
              vx: Math.cos(a) * 300,
              vy: Math.sin(a) * 300,
              radius: 7,
              damage: 1,
              life: 3.4,
              homing: false,
              color: '#F97316',
            });
          }
          e.state = 'move';
          e.stateTimer = 2.0;
        }
      }
    }

    e.x = Math.max(ARENA_MARGIN, Math.min(WORLD_WIDTH - ARENA_MARGIN, e.x + e.vx * dt));
    e.y = Math.max(ARENA_MARGIN, Math.min(WORLD_HEIGHT - ARENA_MARGIN, e.y + e.vy * dt));

    // Enemy-player collision
    if (p.invulnTimer <= 0 && Math.hypot(e.x - p.x, e.y - p.y) <= e.radius + 13) {
      applyPlayerDamage(world, e.x, e.y, sounds);
    }
  }

  // Step energy orbs
  for (let i = world.orbs.length - 1; i >= 0; i--) {
    const orb = world.orbs[i];
    orb.life -= dt;
    if (orb.life <= 0) {
      world.orbs.splice(i, 1);
      continue;
    }
    const dx = p.x - orb.x;
    const dy = p.y - orb.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 180 && dist > 1) {
      orb.vx += (dx / dist) * 760 * dt;
      orb.vy += (dy / dist) * 760 * dt;
    }
    orb.x += orb.vx * dt;
    orb.y += orb.vy * dt;
    orb.vx *= 0.94;
    orb.vy *= 0.94;

    if (dist < 28) {
      world.score += Math.round(orb.value * world.combo);
      if (orb.heal && p.hp < p.maxHp) {
        p.hp = Math.min(p.maxHp, p.hp + 1);
      }
      sounds.pickup = true;
      spawnBurst(world, orb.x, orb.y, 6, 120, orb.heal ? '#10B981' : '#38BDF8');
      world.orbs.splice(i, 1);
    }
  }

  // Wave clear transition
  if (world.waveSpawned >= world.waveTotalToSpawn && world.enemies.length === 0) {
    world.wave++;
    const nextQuota = getWaveQuota(world.wave);
    world.waveSpawned = 0;
    world.waveTotalToSpawn = nextQuota;
    world.waveKillsRemaining = nextQuota;
    world.spawnTimer = 1.2;
    world.waveBannerTimer = 2.0;
    world.score += world.wave * 150;
    sounds.waveClear = true;
  }

  return sounds;
}

function applyPlayerDamage(
  world: WorldState,
  sourceX: number,
  sourceY: number,
  sounds: SoundEvents,
): void {
  const p = world.player;
  p.hp = Math.max(0, p.hp - 1);
  p.invulnTimer = 1.15;
  p.hitFlashTimer = 0.16;
  world.hitstopTimer = 0.06;
  world.cameraTrauma = Math.min(1, world.cameraTrauma + 0.68);
  world.combo = 1;
  world.comboTimer = 0;

  const dx = p.x - sourceX;
  const dy = p.y - sourceY;
  const d = Math.max(1, Math.hypot(dx, dy));
  p.vx = (dx / d) * 420;
  p.vy = (dy / d) * 420;

  spawnBurst(world, p.x, p.y, 16, 280, '#EF4444', true);
  if (p.hp <= 0) {
    world.phase = 'gameover';
    sounds.gameOver = true;
  } else {
    sounds.playerHurt = true;
  }
}
