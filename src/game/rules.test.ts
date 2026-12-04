import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampDt,
  createInitialWorldState,
  getWaveQuota,
  spawnEnemy,
  stepWorldSimulation,
} from './rules';

const idleInput = {
  moveX: 0,
  moveY: 0,
  aimAngle: 0,
  hasExplicitAim: false,
  firing: false,
  dashJustPressed: false,
};

test('clampDt caps large frame deltas at 0.05s and rejects negatives', () => {
  assert.equal(clampDt(0.016), 0.016);
  assert.equal(clampDt(0.5), 0.05);
  assert.equal(clampDt(-1), 0);
  assert.equal(clampDt(Number.NaN), 0);
});

test('player survives opening seconds without input', () => {
  const world = createInitialWorldState('plasma');
  world.phase = 'playing';

  for (let i = 0; i < 180; i++) {
    stepWorldSimulation(world, idleInput, 1 / 60);
  }

  assert.equal(world.phase, 'playing');
  assert.ok(world.player.hp > 0);
});

test('player movement and phase dash update position and cooldown', () => {
  const world = createInitialWorldState('plasma');
  world.phase = 'playing';
  const startX = world.player.x;

  const sounds = stepWorldSimulation(
    world,
    {
      moveX: 1,
      moveY: 0,
      aimAngle: 0,
      hasExplicitAim: true,
      firing: false,
      dashJustPressed: true,
    },
    0.016,
  );

  assert.equal(sounds.dash, true);
  assert.ok(world.player.x > startX);
  assert.ok(world.player.dashCooldown > 0);
  assert.ok(world.player.invulnTimer > 0);
});

test('firing plasma weapon spawns projectiles and destroying enemy increments score', () => {
  const world = createInitialWorldState('plasma');
  world.phase = 'playing';

  // Place an enemy right in front of player
  const enemy = spawnEnemy(world, 'sweeper');
  enemy.x = world.player.x + 80;
  enemy.y = world.player.y;
  enemy.hp = 1;

  const fireSounds = stepWorldSimulation(
    world,
    {
      moveX: 0,
      moveY: 0,
      aimAngle: 0,
      hasExplicitAim: true,
      firing: true,
      dashJustPressed: false,
    },
    0.016,
  );

  assert.equal(fireSounds.shoot, 'plasma');
  assert.ok(world.projectiles.length >= 2);

  // Advance frames until projectile hits enemy
  for (let i = 0; i < 15; i++) {
    stepWorldSimulation(world, idleInput, 0.016);
  }

  assert.equal(world.kills, 1);
  assert.ok(world.score >= 100);
});

test('wave advances when quota is cleared', () => {
  const world = createInitialWorldState('scatter');
  world.phase = 'playing';
  world.waveSpawned = world.waveTotalToSpawn;
  world.enemies = [];

  const sounds = stepWorldSimulation(world, idleInput, 0.016);
  assert.equal(sounds.waveClear, true);
  assert.equal(world.wave, 2);
  assert.equal(world.waveTotalToSpawn, getWaveQuota(2));
});
