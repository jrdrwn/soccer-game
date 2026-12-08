// Pocket Pitch — physics: players, the ball, collisions and goals.
// Pure movement math; no rendering, no input, no AI decisions here.

import {
  BALL_FRICTION,
  BALL_R,
  GOAL_DEPTH,
  GOAL_HALF,
  PITCH_H,
  PITCH_W,
  PLAYER_R,
} from './config.js';

export function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

// Move a player by a direction vector (already normalised) with acceleration
// feel: quick to start, eased to stop. Returns nothing; mutates the player.
export function movePlayer(p, dx, dy, speed, dt) {
  const targetVx = dx * speed;
  const targetVy = dy * speed;
  const k = 1 - Math.exp(-14 * dt);
  p.vx += (targetVx - p.vx) * k;
  p.vy += (targetVy - p.vy) * k;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  // Keep players on the pitch (goalkeepers may step into the mouth a little).
  const m = PLAYER_R;
  p.x = Math.max(m, Math.min(PITCH_W - m, p.x));
  p.y = Math.max(m, Math.min(PITCH_H - m, p.y));
  if (dx !== 0 || dy !== 0) p.face = Math.atan2(dy, dx);
}

// Gently push overlapping players apart so the pack never stacks.
export function separatePlayers(players) {
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER_R * 2 - 2;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }
}

// A free ball rolls with drag, bounces off the top and bottom boards, and
// crosses the goal line only inside a goal mouth. Returns 'home' or 'away'
// when a goal is scored (the side that scored), else null.
export function updateBall(ball, dt) {
  const drag = Math.exp(-BALL_FRICTION * dt);
  ball.vx *= drag;
  ball.vy *= drag;
  if (Math.hypot(ball.vx, ball.vy) < 4) {
    ball.vx = 0;
    ball.vy = 0;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  // The ball's "rise" (a hard shot lifts off the grass) decays back down.
  if (ball.z > 0) ball.z = Math.max(0, ball.z - dt * 2.2);

  // Top and bottom boards.
  if (ball.y < BALL_R) {
    ball.y = BALL_R;
    ball.vy = Math.abs(ball.vy) * 0.55;
  }
  if (ball.y > PITCH_H - BALL_R) {
    ball.y = PITCH_H - BALL_R;
    ball.vy = -Math.abs(ball.vy) * 0.55;
  }

  const inMouth = Math.abs(ball.y - PITCH_H / 2) < GOAL_HALF;
  // A goal counts when the whole ball crosses the line inside the mouth:
  // home attacks the right goal, away attacks the left one.
  if (inMouth && ball.x + BALL_R < 0) return 'away';
  if (inMouth && ball.x - BALL_R > PITCH_W) return 'home';
  if (!inMouth) {
    // Outside the mouth the goal lines are boards.
    if (ball.x < BALL_R) {
      ball.x = BALL_R;
      ball.vx = Math.abs(ball.vx) * 0.55;
    }
    if (ball.x > PITCH_W - BALL_R) {
      ball.x = PITCH_W - BALL_R;
      ball.vx = -Math.abs(ball.vx) * 0.55;
    }
  } else {
    // Inside the mouth the ball may roll into the net, never past its back.
    if (ball.x < -GOAL_DEPTH) ball.x = -GOAL_DEPTH;
    if (ball.x > PITCH_W + GOAL_DEPTH) ball.x = PITCH_W + GOAL_DEPTH;
  }
  return null;
}

// Where the ball sits while a player dribbles it: at their feet, in the
// direction they face.
export function dribblePosition(owner) {
  return {
    x: owner.x + Math.cos(owner.face) * (PLAYER_R + BALL_R - 2),
    y: owner.y + Math.sin(owner.face) * (PLAYER_R + BALL_R - 2),
  };
}

// Kick the ball free from its owner along a direction with a speed.
// power 0..1 lifts a hard shot off the grass (z) so it reads as rising.
export function kickBall(ball, owner, dx, dy, speed, power) {
  const len = Math.hypot(dx, dy) || 1;
  ball.owner = null;
  ball.vx = (dx / len) * speed;
  ball.vy = (dy / len) * speed;
  ball.z = power > 0.55 ? (power - 0.55) * 1.4 : 0;
  ball.x = owner.x + (dx / len) * (PLAYER_R + BALL_R);
  ball.y = owner.y + (dy / len) * (PLAYER_R + BALL_R);
  ball.lastTouch = owner.team;
}

// Nearest player to a point, optionally restricted to one team.
export function nearestPlayer(players, x, y, team) {
  let best = null;
  let bestD = Infinity;
  for (const p of players) {
    if (team && p.team !== team) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}
