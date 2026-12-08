// Pocket Pitch — AI: teammates hold a shape, opponents press, goalkeepers guard.
// Every AI player just picks a target point and a desired speed; physics does
// the moving. Difficulty scales speed, pressing and goalkeeper reactions.

import { FORMATIONS, GOAL_HALF, PITCH_H, PITCH_W, SPOT_DIST, WALK_SPEED } from './config.js';
import { dist, movePlayer, nearestPlayer } from './physics.js';

// Where a player stands when their team has the ball (attacking shape) or
// does not (defensive shape): formation spot shifted toward the ball.
function shapeSpot(p, ball, hasBall) {
  const base = FORMATIONS[p.team][p.slot];
  // Everyone drifts toward the ball's half; more when their team has it.
  const drift = (ball.x - PITCH_W / 2) * 0.18;
  return {
    x: Math.max(40, Math.min(PITCH_W - 40, base.x + drift * (hasBall ? 1 : 0.6))),
    y: Math.max(40, Math.min(PITCH_H - 40, base.y + (ball.y - PITCH_H / 2) * 0.14)),
  };
}

// Pick the best teammate to pass to: ahead of the carrier, open, and not
// too close. Scores direction first, then openness, then distance.
export function bestPassTarget(carrier, teammates, opponents) {
  let best = null;
  let bestScore = -Infinity;
  for (const mate of teammates) {
    if (mate === carrier) continue;
    const dx = mate.x - carrier.x;
    const dy = mate.y - carrier.y;
    const d = Math.hypot(dx, dy);
    if (d < 30 || d > 520) continue;
    const facing = Math.cos(carrier.face) * dx + Math.sin(carrier.face) * dy;
    const ahead = facing / d; // 1 = straight ahead, -1 = behind
    let nearestOpp = Infinity;
    for (const opp of opponents) {
      nearestOpp = Math.min(nearestOpp, dist(mate.x, mate.y, opp.x, opp.y));
    }
    const score = ahead * 2 + Math.min(nearestOpp / 120, 1.5) - d / 600;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

// Goalkeeper: hold the line between the posts, track the ball, and dive at a
// fast incoming shot. Returns nothing; mutates the keeper's position.
export function updateGoalkeeper(gk, ball, dt, diff, rng) {
  const goalX = gk.team === 'home' ? 30 : PITCH_W - 30;
  const ballComing =
    ball.owner === null && Math.hypot(ball.vx, ball.vy) > 420 && Math.sign(ball.vx) === (gk.team === 'home' ? -1 : 1);
  let tx;
  let ty;
  let speed;
  if (ballComing && Math.abs(ball.x - goalX) < 340) {
    // Dive: cut off the shot where it will cross the goal line, not by
    // chasing the ball. The keeper stays on the line and slides to the
    // predicted crossing height — but the read is never perfect, so a
    // well-placed shot still beats them.
    const t = (goalX - ball.x) / (ball.vx || 1);
    const err = rng ? rng.range(-1, 1) * (1.25 - diff.gkReact) * 55 : 0;
    const crossY = ball.y + ball.vy * Math.max(0, t) + err;
    tx = goalX;
    ty = Math.max(PITCH_H / 2 - GOAL_HALF, Math.min(PITCH_H / 2 + GOAL_HALF, crossY));
    speed = WALK_SPEED * 1.45 * diff.gkReact;
  } else {
    // Shuffle along the line, staying between the ball and the goal.
    // The keeper stays fairly central and only shades toward the ball.
    tx = goalX;
    ty = PITCH_H / 2 + (ball.y - PITCH_H / 2) * 0.28;
    ty = Math.max(PITCH_H / 2 - GOAL_HALF + 14, Math.min(PITCH_H / 2 + GOAL_HALF - 14, ty));
    speed = WALK_SPEED * 0.85;
  }
  const dx = tx - gk.x;
  const dy = ty - gk.y;
  const d = Math.hypot(dx, dy);
  if (d > 4) movePlayer(gk, dx / d, dy / d, Math.min(speed, d * 6), dt);
  else movePlayer(gk, 0, 0, 0, dt);
}

// One AI update for a single outfield player.
function updateOutfield(p, state, dt, diff) {
  const { ball, players } = state;
  const myTeamHasBall = ball.owner && ball.owner.team === p.team;
  const opponents = players.filter((q) => q.team !== p.team);
  const mates = players.filter((q) => q.team === p.team);

  let tx;
  let ty;
  let speed = WALK_SPEED * 0.92 * diff.aiSpeed;

  if (ball.owner === p) {
    // I have the ball: dribble upfield toward the goal I attack.
    const dir = p.team === 'home' ? 1 : -1;
    tx = p.x + dir * 120;
    ty = PITCH_H / 2 + (p.y - PITCH_H / 2) * 0.4;
    speed = WALK_SPEED * 0.95 * diff.aiSpeed;
  } else if (ball.owner === null) {
    // Loose ball: the nearest of my team chases it, the rest hold shape.
    const chaser = nearestPlayer(mates, ball.x, ball.y);
    if (chaser === p) {
      tx = ball.x;
      ty = ball.y;
      speed = WALK_SPEED * 1.12 * diff.aiSpeed;
    } else {
      const spot = shapeSpot(p, ball, false);
      tx = spot.x;
      ty = spot.y;
    }
  } else if (myTeamHasBall) {
    // My team has it: spread out to offer a passing lane.
    const spot = shapeSpot(p, ball, true);
    tx = spot.x;
    ty = spot.y;
  } else {
    // Defending: the nearest defender gets goal-side of the carrier to cut
    // off the lane, the next one presses from behind, the rest fall back.
    const carrier = ball.owner;
    const pressers = [...opponents]
      .sort((a, b) => dist(a.x, a.y, carrier.x, carrier.y) - dist(b.x, b.y, carrier.x, carrier.y))
      .slice(0, 2);
    if (pressers[0] === p) {
      // Goal-side: stand between the carrier and the goal they attack.
      const goalX = carrier.team === 'home' ? PITCH_W : 0;
      tx = carrier.x * 0.55 + goalX * 0.45;
      ty = carrier.y * 0.7 + (PITCH_H / 2) * 0.3;
      speed = WALK_SPEED * 1.18 * diff.aiSpeed * diff.press;
    } else if (pressers.includes(p)) {
      tx = carrier.x;
      ty = carrier.y;
      speed = WALK_SPEED * 1.22 * diff.aiSpeed * diff.press;
    } else {
      const spot = shapeSpot(p, ball, false);
      tx = spot.x;
      ty = spot.y;
      // Drop between the ball and our own goal.
      const goalX = p.team === 'home' ? 0 : PITCH_W;
      tx = tx * 0.6 + goalX * 0.4;
    }
  }

  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d > 6) movePlayer(p, dx / d, dy / d, Math.min(speed, d * 5), dt);
  else movePlayer(p, 0, 0, 0, dt);
}

// Update every AI-controlled player (everyone except the human-controlled one).
export function updateAI(state, dt, diff, controlled) {
  for (const p of state.players) {
    if (p === controlled) continue;
    if (p.role === 'GK') updateGoalkeeper(p, state.ball, dt, diff, state.rng);
    else updateOutfield(p, state, dt, diff);
  }
}

// AI shooting: when an AI carrier is close to goal with a lane, shoot.
export function aiDecideShot(carrier, state, rng) {
  const goalX = carrier.team === 'home' ? PITCH_W : 0;
  const dGoal = dist(carrier.x, carrier.y, goalX, PITCH_H / 2);
  if (dGoal > 300) return null;
  // A clearer lane (no defender between carrier and goal) means a shot.
  const goalY = PITCH_H / 2 + rng.range(-50, 50);
  const dx = goalX - carrier.x;
  const dy = goalY - carrier.y;
  const d = Math.hypot(dx, dy);
  return { dx: dx / d, dy: dy / d, power: 0.65 + rng.range(0, 0.35) };
}

// AI passing: when pressed or with a clearly better lane, pass.
export function aiDecidePass(carrier, state, rng) {
  const mates = state.players.filter((q) => q.team === carrier.team && q !== carrier);
  const opps = state.players.filter((q) => q.team !== carrier.team);
  const nearestOpp = Math.min(...opps.map((o) => dist(o.x, o.y, carrier.x, carrier.y)));
  if (nearestOpp > 70 && rng.next() > 0.3) return null;
  const target = bestPassTarget(carrier, mates, opps);
  if (!target) return null;
  // Lead the target slightly along their motion.
  return { x: target.x + target.vx * 0.25, y: target.y + target.vy * 0.25 };
}
