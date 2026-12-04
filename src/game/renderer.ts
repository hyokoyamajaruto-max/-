import {
  ARENA_MARGIN,
  PARTICLE_POOL_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './rules';
import type { WorldState } from './types';

export interface ArenaTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export function computeArenaViewportTransform(
  canvasWidth: number,
  canvasHeight: number,
): ArenaTransform {
  const scale = Math.min(canvasWidth / WORLD_WIDTH, canvasHeight / WORLD_HEIGHT);
  const offsetX = (canvasWidth - WORLD_WIDTH * scale) * 0.5;
  const offsetY = (canvasHeight - WORLD_HEIGHT * scale) * 0.5;
  return { scale, offsetX, offsetY };
}

export function screenToWorldPoint(
  clientX: number,
  clientY: number,
  rect: DOMRect,
): { x: number; y: number } {
  const transform = computeArenaViewportTransform(rect.width, rect.height);
  const localX = clientX - rect.left;
  const localY = clientY - rect.top;
  return {
    x: (localX - transform.offsetX) / transform.scale,
    y: (localY - transform.offsetY) / transform.scale,
  };
}

interface Star {
  x: number;
  y: number;
  size: number;
  alpha: number;
  depth: number;
}

const STARS: Star[] = Array.from({ length: 110 }, (_, i) => ({
  x: ((i * 397) % 1000) / 1000,
  y: ((i * 613) % 1000) / 1000,
  size: (i % 3) * 0.8 + 0.8,
  alpha: 0.25 + ((i * 19) % 50) / 100,
  depth: 0.2 + ((i * 29) % 80) / 100,
}));

export function renderWorld(
  ctx: CanvasRenderingContext2D,
  world: WorldState,
  viewWidth: number,
  viewHeight: number,
  pointerWorld: { x: number; y: number } | null,
): void {
  ctx.save();

  // Base deep orbital canvas
  ctx.fillStyle = '#090D16';
  ctx.fillRect(0, 0, viewWidth, viewHeight);

  // Parallax starfield
  const camParallaxX = (world.player.x - WORLD_WIDTH * 0.5) * 0.04;
  const camParallaxY = (world.player.y - WORLD_HEIGHT * 0.5) * 0.04;
  for (const star of STARS) {
    const sx =
      ((star.x * viewWidth - camParallaxX * star.depth + world.time * 4 * star.depth) %
        viewWidth +
        viewWidth) %
      viewWidth;
    const sy =
      ((star.y * viewHeight - camParallaxY * star.depth) % viewHeight + viewHeight) %
      viewHeight;
    ctx.fillStyle = `rgba(203, 213, 225, ${star.alpha})`;
    ctx.beginPath();
    ctx.arc(sx, sy, star.size, 0, Math.PI * 2);
    ctx.fill();
  }

  const transform = computeArenaViewportTransform(viewWidth, viewHeight);
  const shakeMag = world.cameraTrauma * world.cameraTrauma * 14;
  const shakeX = (Math.random() * 2 - 1) * shakeMag;
  const shakeY = (Math.random() * 2 - 1) * shakeMag;

  ctx.translate(transform.offsetX + shakeX, transform.offsetY + shakeY);
  ctx.scale(transform.scale, transform.scale);

  // Arena Floor Grid & Orbital Rings
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.065)';
  ctx.lineWidth = 1.5;
  for (let gx = 160; gx < WORLD_WIDTH; gx += 160) {
    ctx.beginPath();
    ctx.moveTo(gx, ARENA_MARGIN);
    ctx.lineTo(gx, WORLD_HEIGHT - ARENA_MARGIN);
    ctx.stroke();
  }
  for (let gy = 160; gy < WORLD_HEIGHT; gy += 160) {
    ctx.beginPath();
    ctx.moveTo(ARENA_MARGIN, gy);
    ctx.lineTo(WORLD_WIDTH - ARENA_MARGIN, gy);
    ctx.stroke();
  }

  // Concentric orbital rings
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.08)';
  ctx.lineWidth = 2;
  for (const r of [180, 340, 480]) {
    ctx.beginPath();
    ctx.arc(WORLD_WIDTH * 0.5, WORLD_HEIGHT * 0.5, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Arena Perimeter Border
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.35)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(
    ARENA_MARGIN - 8,
    ARENA_MARGIN - 8,
    WORLD_WIDTH - (ARENA_MARGIN - 8) * 2,
    WORLD_HEIGHT - (ARENA_MARGIN - 8) * 2,
  );

  // Energy Orbs
  for (const orb of world.orbs) {
    const pulse = 1 + Math.sin(world.time * 8 + orb.id) * 0.15;
    ctx.save();
    ctx.translate(orb.x, orb.y);
    ctx.fillStyle = orb.heal ? '#10B981' : '#38BDF8';
    ctx.beginPath();
    ctx.arc(0, 0, 7 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  // Pooled Particles
  for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
    const pt = world.particles[i];
    if (!pt.active) continue;
    const t = Math.max(0, pt.life / pt.maxLife);
    ctx.save();
    ctx.globalAlpha = t;
    if (pt.ring) {
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size + (1 - t) * 44, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * t, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Projectiles
  for (const proj of world.projectiles) {
    ctx.save();
    ctx.translate(proj.x, proj.y);
    const angle = Math.atan2(proj.vy, proj.vx);
    ctx.rotate(angle);
    ctx.fillStyle = proj.color;
    ctx.beginPath();
    if (proj.fromPlayer) {
      ctx.roundRect(-9, -3, 18, 6, 3);
    } else {
      ctx.arc(0, 0, proj.radius, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(proj.fromPlayer ? 4 : 0, 0, proj.radius * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Enemies & Telegraphs
  for (const e of world.enemies) {
    ctx.save();
    if (e.state === 'dying') {
      ctx.globalAlpha = Math.max(0, e.dyingTimer / 0.26);
    }

    // Windup Telegraphs
    if (e.state === 'windup') {
      if (e.type === 'sniper') {
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.78)';
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 6]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(
          e.x + Math.cos(e.angle) * 850,
          e.y + Math.sin(e.angle) * 850,
        );
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (e.type === 'charger') {
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius + 10 + Math.sin(world.time * 28) * 4, 0, Math.PI * 2);
        ctx.stroke();
      } else if (e.type === 'boss') {
        ctx.strokeStyle = 'rgba(249, 115, 22, 0.85)';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius + 18, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.translate(e.x, e.y);
    ctx.rotate(e.angle);

    const flash = e.hitFlashTimer > 0;
    if (e.type === 'sweeper') {
      ctx.fillStyle = flash ? '#FFFFFF' : '#F43F5E';
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(18, 0);
      ctx.lineTo(-14, 13);
      ctx.lineTo(-8, 0);
      ctx.lineTo(-14, -13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.type === 'sniper') {
      ctx.fillStyle = flash ? '#FFFFFF' : '#A855F7';
      ctx.strokeStyle = '#E9D5FF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI * 2 * k) / 6;
        const px = Math.cos(a) * e.radius;
        const py = Math.sin(a) * e.radius;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = e.state === 'windup' ? '#EF4444' : '#38BDF8';
      ctx.beginPath();
      ctx.arc(6, 0, 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.type === 'charger') {
      ctx.fillStyle = flash ? '#FFFFFF' : '#F59E0B';
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(24, 0);
      ctx.lineTo(6, 18);
      ctx.lineTo(-18, 12);
      ctx.lineTo(-18, -12);
      ctx.lineTo(6, -18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.type === 'boss') {
      ctx.fillStyle = flash ? '#FFFFFF' : '#EA580C';
      ctx.strokeStyle = '#FDBA74';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (Math.PI * 2 * k) / 8;
        const r = k % 2 === 0 ? e.radius : e.radius * 0.72;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#090D16';
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // Player Afterimages
  const p = world.player;
  for (const ghost of p.afterimages) {
    ctx.save();
    ctx.translate(ghost.x, ghost.y);
    ctx.rotate(ghost.angle);
    ctx.globalAlpha = ghost.alpha * 0.45;
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(-14, 13);
    ctx.lineTo(-8, 0);
    ctx.lineTo(-14, -13);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Player Ship
  ctx.save();
  ctx.translate(p.x, p.y);
  if (p.invulnTimer > 0 && world.phase === 'playing') {
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.rotate(p.aimAngle);
  ctx.scale(p.squashX, p.squashY);

  // Thruster glow
  ctx.fillStyle = p.dashTimer > 0 ? '#F59E0B' : '#38BDF8';
  ctx.beginPath();
  ctx.moveTo(-11, -5);
  ctx.lineTo(-22 - Math.random() * 6, 0);
  ctx.lineTo(-11, 5);
  ctx.closePath();
  ctx.fill();

  // Hull
  ctx.fillStyle = p.hitFlashTimer > 0 ? '#EF4444' : '#E2E8F0';
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(22, 0);
  ctx.lineTo(-13, 14);
  ctx.lineTo(-8, 0);
  ctx.lineTo(-13, -14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cockpit visor
  ctx.fillStyle = '#22D3EE';
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(-1, 5);
  ctx.lineTo(-1, -5);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  // Pointer Aim Reticle (PC)
  if (world.phase === 'playing' && pointerWorld) {
    ctx.save();
    ctx.translate(pointerWorld.x, pointerWorld.y);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-18, 0);
    ctx.lineTo(-8, 0);
    ctx.moveTo(8, 0);
    ctx.lineTo(18, 0);
    ctx.moveTo(0, -18);
    ctx.lineTo(0, -8);
    ctx.moveTo(0, 8);
    ctx.lineTo(0, 18);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();

  // Peripheral Low-HP Vignette
  if (world.phase === 'playing' && world.player.hp <= 2) {
    const grad = ctx.createRadialGradient(
      viewWidth * 0.5,
      viewHeight * 0.5,
      Math.min(viewWidth, viewHeight) * 0.35,
      viewWidth * 0.5,
      viewHeight * 0.5,
      Math.max(viewWidth, viewHeight) * 0.72,
    );
    grad.addColorStop(0, 'rgba(239, 68, 68, 0)');
    grad.addColorStop(1, world.player.hp === 1 ? 'rgba(239, 68, 68, 0.36)' : 'rgba(239, 68, 68, 0.16)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, viewWidth, viewHeight);
  }
}
