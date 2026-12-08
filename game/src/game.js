// Pocket Pitch — the game itself: state machine, rules, scoring and modes.
// Menu, 2-minute match, penalty shootout, full time. Rendering lives in
// render.js, movement in physics.js, decisions in ai.js.

import {
  BALL_R,
  CHARGE_TIME,
  DIFFICULTY,
  FORMATIONS,
  GOAL_HALF,
  MATCH_SECONDS,
  PASS_SPEED,
  PENALTY_ROUNDS,
  PITCH_H,
  PITCH_W,
  PLAYER_R,
  SHOT_MAX,
  SHOT_MIN,
  SPOT_DIST,
  STAMINA_DRAIN,
  STAMINA_MAX,
  STAMINA_REGEN,
  TEAMS,
  WALK_SPEED,
  SPRINT_MULT,
} from './config.js';
import { aiDecidePass, aiDecideShot, bestPassTarget, updateAI } from './ai.js';
import { CROW_COLORS } from './render.js';
import { makeRng } from './random.js';
import {
  dist,
  dribblePosition,
  kickBall,
  movePlayer,
  nearestPlayer,
  separatePlayers,
  updateBall,
} from './physics.js';

const CONFETTI_COLORS = ['#ffd166', '#ef476f', '#06d6a0', '#4cc9f0', '#f8f9fa'];

function makePlayers() {
  const players = [];
  for (const team of ['home', 'away']) {
    FORMATIONS[team].forEach((spot, i) => {
      players.push({
        x: spot.x,
        y: spot.y,
        vx: 0,
        vy: 0,
        team,
        role: spot.role,
        slot: i,
        number: team === 'home' ? [1, 2, 3, 9, 10][i] : [1, 4, 5, 7, 11][i],
        face: team === 'home' ? 0 : Math.PI,
        stamina: STAMINA_MAX,
      });
    });
  }
  return players;
}

function makeCrowd(rng) {
  const dots = [];
  const add = (x, y) => dots.push({ x, y, phase: rng.range(0, Math.PI * 2), color: rng.pick(CROW_COLORS) });
  for (let x = 30; x < PITCH_W - 24; x += 16) {
    add(x + rng.range(-4, 4), 10 + rng.range(-3, 3));
    add(x + rng.range(-4, 4), PITCH_H - 10 + rng.range(-3, 3));
  }
  for (let y = 40; y < PITCH_H - 30; y += 16) {
    if (Math.abs(y - PITCH_H / 2) > 95) {
      add(10 + rng.range(-3, 3), y + rng.range(-4, 4));
      add(PITCH_W - 10 + rng.range(-3, 3), y + rng.range(-4, 4));
    }
  }
  return dots;
}

export class Game {
  constructor(sfx) {
    this.sfx = sfx;
    this.rng = makeRng(20261208);
    this.mode = 'menu';
    this.time = 0;
    this.players = makePlayers();
    this.crowd = makeCrowd(this.rng);
    this.ball = { x: PITCH_W / 2, y: PITCH_H / 2, vx: 0, vy: 0, z: 0, owner: null, lastTouch: null };
    this.score = { home: 0, away: 0 };
    this.clock = MATCH_SECONDS;
    this.banner = null;
    this.crowdExcite = 0;
    this.confetti = [];
    this.menu = { mode: 'match', diff: 'normal' };
    this.diff = DIFFICULTY.normal;
    this.penalty = null;
    this.winner = null;
    this.fullTimeLine = '';
    this.charge = 0;
    this.aimOffset = 0; // -1 (top corner) .. 1 (bottom corner) while charging
    this.controlled = null;
    this.freeze = 0;
    this.ownerSince = 0;
    this.aiTimer = 0;
    this.pickupLockUntil = 0;
    this.pickupLockPlayer = null;
  }

  // ---- setup ------------------------------------------------------------

  resetPositions(kickoffTeam) {
    const fresh = makePlayers();
    for (let i = 0; i < this.players.length; i++) {
      Object.assign(this.players[i], fresh[i]);
      this.players[i].stamina = STAMINA_MAX;
    }
    this.ball.x = PITCH_W / 2;
    this.ball.y = PITCH_H / 2;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.z = 0;
    const kicker = this.players.find((p) => p.team === kickoffTeam && p.role === 'FW');
    this.ball.owner = kicker;
    this.ownerSince = this.time;
    this.controlled = kickoffTeam === 'home' ? kicker : nearestPlayer(this.players, this.ball.x, this.ball.y, 'home');
    this.charge = 0;
    this.aimOffset = 0;
  }

  startMatch(diffKey) {
    this.diff = DIFFICULTY[diffKey] || DIFFICULTY.normal;
    this.score = { home: 0, away: 0 };
    this.clock = MATCH_SECONDS;
    this.banner = null;
    this.confetti = [];
    this.crowdExcite = 0;
    this.mode = 'match';
    this.winner = null;
    this.resetPositions('home');
    this.sfx.whistle();
  }

  startPenalty() {
    this.score = { home: 0, away: 0 };
    this.banner = null;
    this.confetti = [];
    this.crowdExcite = 0;
    this.mode = 'penalty';
    this.winner = null;
    this.penalty = {
      round: 1,
      turn: 'home',
      phase: 'aim',
      aim: -Math.PI / 2 + 0.35,
      power: 0,
      kicks: { home: [], away: [] },
      message: 'Your kick — round 1 of 5. Aim with Left/Right, hold Space for power.',
      gkDive: 0,
      timer: 0,
    };
    this.setupPenaltyKick();
    this.sfx.whistle();
  }

  // Place the kicker at the spot and the keeper on the line for one kick.
  setupPenaltyKick() {
    const pen = this.penalty;
    const shootingHome = pen.turn === 'home';
    const attackX = shootingHome ? PITCH_W : 0;
    const spotX = shootingHome ? PITCH_W - 24 - SPOT_DIST : 24 + SPOT_DIST;
    // Clear the pitch: kicker, keeper, and the rest watch from the halfway line.
    for (const p of this.players) {
      p.vx = 0;
      p.vy = 0;
      p.stamina = STAMINA_MAX;
    }
    const kicker = this.players.find((p) => p.team === pen.turn && p.role === 'FW');
    const keeper = this.players.find((p) => p.team !== pen.turn && p.role === 'GK');
    kicker.role = 'PK';
    kicker.x = spotX;
    kicker.y = PITCH_H / 2;
    kicker.face = shootingHome ? 0 : Math.PI;
    keeper.x = attackX + (shootingHome ? -30 : 30);
    keeper.y = PITCH_H / 2;
    keeper.face = shootingHome ? Math.PI : 0;
    // Everyone else lines up along the halfway line.
    let i = 0;
    for (const p of this.players) {
      if (p === kicker || p === keeper) continue;
      p.x = PITCH_W / 2 - 120 + (i % 4) * 80;
      p.y = 200 + Math.floor(i / 4) * 260;
      p.face = shootingHome ? 0 : Math.PI;
      i++;
    }
    this.ball.x = spotX + (shootingHome ? -18 : 18);
    this.ball.y = PITCH_H / 2;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.z = 0;
    this.ball.owner = kicker;
    this.ownerSince = this.time;
    this.controlled = shootingHome ? kicker : null;
    pen.aim = shootingHome ? -0.35 : Math.PI + 0.35;
    pen.phase = 'aim';
    pen.power = 0;
    pen.gkDive = 0;
    pen.timer = 0;
    pen.message =
      shootingHome
        ? `Your kick — round ${pen.round} of 5. Aim with Left/Right, hold Space for power.`
        : `Azure's kick — round ${pen.round} of 5. Watch the keeper…`;
    // Restore the kicker's role after the kick resolves (done in resolvePenalty).
    this._penaltyKicker = kicker;
    this._penaltyKeeper = keeper;
  }

  // ---- goals ------------------------------------------------------------

  spawnConfetti(x, y, n = 90) {
    for (let i = 0; i < n; i++) {
      this.confetti.push({
        x: x + this.rng.range(-30, 30),
        y: y + this.rng.range(-20, 20),
        vx: this.rng.range(-90, 90),
        vy: this.rng.range(-260, -60),
        color: this.rng.pick(CONFETTI_COLORS),
        life: 1,
        size: this.rng.range(4, 8),
        rot: this.rng.range(0, Math.PI * 2),
        vr: this.rng.range(-6, 6),
      });
    }
  }

  onGoal(side) {
    this.score[side]++;
    const team = TEAMS[side];
    this.banner = {
      text: 'GOAL!',
      sub: `${team.name} — ${this.score.home} : ${this.score.away}`,
      color: side === 'home' ? '#ffd166' : '#90e0ef',
      at: this.time,
    };
    const gx = side === 'home' ? PITCH_W - 30 : 30;
    this.spawnConfetti(gx, PITCH_H / 2);
    this.crowdExcite = 1;
    this.freeze = 2.4;
    this.ball.owner = null;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.sfx.goal();
  }

  // ---- per-frame update -------------------------------------------------

  update(dt, input) {
    this.time += dt;
    if (input.pressed('KeyM')) this.sfx.muted = !this.sfx.muted;
    this.crowdExcite = Math.max(0, this.crowdExcite - dt * 0.35);
    // Confetti always falls.
    for (const c of this.confetti) {
      c.vy += 420 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vr * dt;
      c.life -= dt * 0.45;
    }
    this.confetti = this.confetti.filter((c) => c.life > 0 && c.y < PITCH_H + 20);
    if (this.banner && this.time - this.banner.at > 2.6) this.banner = null;

    if (this.mode === 'menu') this.updateMenu(dt, input);
    else if (this.mode === 'match') this.updateMatch(dt, input);
    else if (this.mode === 'penalty') this.updatePenalty(dt, input);
    else if (this.mode === 'fulltime') this.updateFullTime(dt, input);
  }

  updateMenu(dt, input) {
    // Idle players sway at their formation spots; the ball rests at centre.
    for (const p of this.players) {
      const base = FORMATIONS[p.team][p.slot];
      p.x += (base.x - p.x) * dt * 0.5 + Math.sin(this.time + p.slot) * 0.2;
      p.y += (base.y - p.y) * dt * 0.5;
    }
    if (input.pressed('Digit1')) {
      this.menu.mode = 'match';
      this.sfx.click();
    }
    if (input.pressed('Digit2')) {
      this.menu.mode = 'penalty';
      this.sfx.click();
    }
    if (input.pressed('Digit3')) {
      const order = ['easy', 'normal', 'hard'];
      this.menu.diff = order[(order.indexOf(this.menu.diff) + 1) % order.length];
      this.sfx.click();
    }
    if (input.pressed('Enter')) {
      if (this.menu.mode === 'match') this.startMatch(this.menu.diff);
      else this.startPenalty();
    }
    if (input.mouse.clicked) {
      // Click a mode card.
      const mx = input.mouse.x;
      const my = input.mouse.y;
      if (mx > PITCH_W / 2 - 260 && mx < PITCH_W / 2 + 260) {
        if (my > 250 && my < 316) {
          this.menu.mode = 'match';
          this.sfx.click();
        } else if (my > 334 && my < 400) {
          this.menu.mode = 'penalty';
          this.sfx.click();
        } else if (my > 468 && my < 504) {
          const order = ['easy', 'normal', 'hard'];
          const idx = Math.floor((mx - (PITCH_W / 2 - 195)) / 130);
          if (idx >= 0 && idx < 3) {
            this.menu.diff = order[idx];
            this.sfx.click();
          }
        }
      }
    }
  }

  updateFullTime(dt, input) {
    if (input.pressed('Enter') || input.mouse.clicked) {
      this.mode = 'menu';
      this.resetPositions('home');
      this.score = { home: 0, away: 0 };
      this.clock = MATCH_SECONDS;
      this.banner = null;
      this.sfx.click();
    }
  }

  // ---- match ------------------------------------------------------------

  updateMatch(dt, input) {
    if (this.freeze > 0) {
      this.freeze -= dt;
      if (this.freeze <= 0) {
        // Kick off to the team that conceded.
        this.resetPositions(this.ball.lastTouch === 'home' ? 'away' : 'home');
      }
      return;
    }
    this.clock -= dt;
    if (this.clock <= 0) {
      this.clock = 0;
      this.endMatch();
      return;
    }

    const ball = this.ball;
    const carrier = ball.owner;

    // --- human control ---------------------------------------------------
    if (this.controlled) {
      const p = this.controlled;
      const mv = input.moveVector();
      const wantSprint = input.sprinting && p.stamina > 1;
      if (wantSprint) p.stamina = Math.max(0, p.stamina - STAMINA_DRAIN * dt);
      else p.stamina = Math.min(STAMINA_MAX, p.stamina + STAMINA_REGEN * dt);
      const speed = WALK_SPEED * (wantSprint ? SPRINT_MULT : 1);
      movePlayer(p, mv.x, mv.y, speed, dt);

      if (carrier === p) {
        // Charge a shot while Space is held; release to shoot.
        // While charging, Up/Down (or W/S) places the shot toward a corner.
        if (input.shootHeld) {
          this.charge = Math.min(1, this.charge + dt / CHARGE_TIME);
          if (input.down('ArrowUp') || input.down('KeyW')) this.aimOffset = Math.max(-1, this.aimOffset - dt * 2.2);
          if (input.down('ArrowDown') || input.down('KeyS')) this.aimOffset = Math.min(1, this.aimOffset + dt * 2.2);
        } else if (this.charge > 0 && input.shootReleased) this.shoot(p);
        else if (this.charge > 0 && !input.shootHeld) this.charge = 0;
        if (input.pressed('KeyX') || input.touch.pass) this.pass(p);
        if (input.mouse.clicked) this.passToward(p, input.mouse.x, input.mouse.y);
      } else if (input.pressed('KeyX') || input.touch.pass) {
        // No ball: X calls for it — switch control to the nearest teammate.
        const near = nearestPlayer(this.players, ball.x, ball.y, 'home');
        if (near && near.role !== 'GK') this.controlled = near;
      }
    }

    // --- AI decisions for the away carrier -------------------------------
    this.aiTimer -= dt;
    if (carrier && carrier.team === 'away' && this.aiTimer <= 0) {
      this.aiTimer = 0.45;
      const shot = aiDecideShot(carrier, this, this.rng);
      if (shot) {
        kickBall(ball, carrier, shot.dx, shot.dy, SHOT_MIN + (SHOT_MAX - SHOT_MIN) * shot.power, shot.power);
        this.afterKick(carrier);
        this.sfx.kick(shot.power);
      } else {
        const target = aiDecidePass(carrier, this, this.rng);
        if (target) {
          this.passToPoint(carrier, target.x, target.y);
          this.sfx.pass();
        }
      }
    }

    // --- AI movement -----------------------------------------------------
    updateAI(this, dt, this.diff, this.controlled);

    // --- ball ------------------------------------------------------------
    if (ball.owner) {
      const pos = dribblePosition(ball.owner);
      ball.x = pos.x;
      ball.y = pos.y;
      ball.vx = ball.owner.vx;
      ball.vy = ball.owner.vy;
    } else {
      const scorer = updateBall(ball, dt);
      if (scorer) {
        this.onGoal(scorer);
        return;
      }
      this.tryPickup();
    }

    // --- stealing: an opponent glued to the carrier can win it -----------
    if (ball.owner && this.time - this.ownerSince > 0.4) {
      const carrier = ball.owner;
      for (const opp of this.players) {
        if (opp.team === carrier.team) continue;
        if (dist(opp.x, opp.y, carrier.x, carrier.y) < 20 && this.rng.next() < dt * 2.0) {
          ball.owner = opp;
          this.ownerSince = this.time;
          this.sfx.kick(0.2);
          break;
        }
      }
    }

    // --- switch control to the ball --------------------------------------
    if (ball.owner && ball.owner.team === 'home' && ball.owner.role !== 'GK') {
      this.controlled = ball.owner;
    } else if (!ball.owner) {
      const near = nearestPlayer(this.players, ball.x, ball.y, 'home');
      if (near && near.role !== 'GK') this.controlled = near;
    } else if (ball.owner.team === 'away') {
      const near = nearestPlayer(this.players, ball.x, ball.y, 'home');
      if (near && near.role !== 'GK') this.controlled = near;
    }

    separatePlayers(this.players);
  }

  tryPickup() {
    const ball = this.ball;
    if (this.time < this.pickupLockUntil) return;
    const speed = Math.hypot(ball.vx, ball.vy);
    for (const p of this.players) {
      const d = dist(p.x, p.y, ball.x, ball.y);
      // A hard shot beats a keeper who is not right on it: they can only
      // parry it, never catch it clean. (A shot still arrives fast even
      // after drag slows it on the way in.)
      if (p.role === 'GK' && speed > 350) {
        if (d < 16) {
          // Parry it wide, away from the goalmouth, so it is not a tap-in.
          ball.vx = -ball.vx * 0.5 + this.rng.range(-70, 70);
          ball.vy = (ball.y > PITCH_H / 2 ? 1 : -1) * this.rng.range(240, 380);
          ball.z = 0.3;
          this.pickupLockUntil = this.time + 0.15;
          this.sfx.kick(0.4);
        }
        continue;
      }
      const reach = p.role === 'GK' ? PLAYER_R + BALL_R + 12 : PLAYER_R + BALL_R + 2;
      if (speed > 520 && p.role !== 'GK') continue;
      if (d < reach) {
        ball.owner = p;
        ball.vx = 0;
        ball.vy = 0;
        this.ownerSince = this.time;
        return;
      }
    }
  }

  afterKick(kicker) {
    this.pickupLockUntil = this.time + 0.3;
    this.pickupLockPlayer = kicker;
    this.charge = 0;
  }

  shoot(p) {
    const power = 0.35 + 0.65 * this.charge;
    const goalX = p.team === 'home' ? PITCH_W : 0;
    // Aim at the goal mouth: the charge-time aim offset places the shot
    // toward a corner; without it the shot goes where the carrier stands.
    const aimY = PITCH_H / 2 + this.aimOffset * (GOAL_HALF - 14);
    const dx = goalX - p.x;
    const dy = aimY - p.y;
    kickBall(this.ball, p, dx, dy, SHOT_MIN + (SHOT_MAX - SHOT_MIN) * power, power);
    this.afterKick(p);
    this.sfx.kick(power);
    this.charge = 0;
    this.aimOffset = 0;
  }

  pass(p) {
    const mates = this.players.filter((q) => q.team === p.team && q !== p);
    const opps = this.players.filter((q) => q.team !== p.team);
    const target = bestPassTarget(p, mates, opps);
    if (!target) return;
    this.passToPoint(p, target.x + target.vx * 0.25, target.y + target.vy * 0.25);
    this.sfx.pass();
  }

  passToward(p, x, y) {
    // Click the pitch: pass to the teammate nearest the click.
    const mates = this.players.filter((q) => q.team === p.team && q !== p);
    const target = nearestPlayer(mates, x, y);
    if (!target) return;
    this.passToPoint(p, target.x, target.y);
    this.sfx.pass();
  }

  passToPoint(p, x, y) {
    const dx = x - p.x;
    const dy = y - p.y;
    kickBall(this.ball, p, dx, dy, PASS_SPEED, 0.3);
    this.afterKick(p);
  }

  endMatch() {
    this.mode = 'fulltime';
    this.winner = this.score.home > this.score.away ? 'home' : this.score.away > this.score.home ? 'away' : 'draw';
    const s = this.score;
    this.fullTimeLine =
      this.winner === 'home'
        ? 'Ember FC take the derby — the crowd is still singing.'
        : this.winner === 'away'
          ? 'Azure United nick it at the death. Rematch?'
          : 'Honours even after two minutes of end-to-end stuff.';
    this.banner = null;
    this.sfx.whistle(true);
  }

  // ---- penalty shootout ---------------------------------------------------

  updatePenalty(dt, input) {
    const pen = this.penalty;
    if (!pen) return;
    pen.timer += dt;

    if (pen.phase === 'aim') {
      if (pen.turn === 'home') {
        // Aim with Left/Right (or A/D); hold Space to charge, release to shoot.
        if (input.down('ArrowLeft') || input.down('KeyA')) pen.aim -= dt * 1.6;
        if (input.down('ArrowRight') || input.down('KeyD')) pen.aim += dt * 1.6;
        pen.aim = Math.max(-1.15, Math.min(1.15, pen.aim));
        if (input.shootHeld) pen.power = Math.min(1, pen.power + dt / CHARGE_TIME);
        else if (pen.power > 0 && input.shootReleased) this.takePenaltyShot();
        else if (pen.power > 0 && !input.shootHeld) pen.power = 0;
        if (input.mouse.clicked) {
          // Click inside the goal mouth to aim there, then shoot on release.
          pen.aim = Math.atan2(input.mouse.y - PITCH_H / 2, (PITCH_W - 40) - this.ball.x);
          pen.aim = Math.max(-1.15, Math.min(1.15, pen.aim));
        }
      } else if (pen.timer > 1.1) {
        // Azure shoots: pick an aim, the keeper guesses.
        pen.aim = this.rng.range(-1.05, 1.05);
        pen.power = this.rng.range(0.55, 0.95);
        this.takePenaltyShot();
      }
      // Keeper shuffles on the line while the shooter aims.
      const keeper = this._penaltyKeeper;
      keeper.y = PITCH_H / 2 + Math.sin(this.time * 3) * 26;
    } else if (pen.phase === 'flying') {
      const scorer = updateBall(this.ball, dt);
      // The keeper dives toward the chosen corner.
      const keeper = this._penaltyKeeper;
      const dive = pen.gkDive;
      keeper.y = Math.max(PITCH_H / 2 - GOAL_HALF, Math.min(PITCH_H / 2 + GOAL_HALF, keeper.y + dive * dt * 260));
      keeper.face = dive >= 0 ? Math.PI / 2 : -Math.PI / 2;
      if (scorer) {
        this.resolvePenalty('goal');
        return;
      }
      // Ball stopped or flew past: a save or a miss.
      const speed = Math.hypot(this.ball.vx, this.ball.vy);
      if (speed < 30 || this.ball.x < -4 || this.ball.x > PITCH_W + 4) {
        this.resolvePenalty(this._penaltySaved ? 'save' : 'miss');
        return;
      }
      // Keeper gets a glove on it.
      if (dist(keeper.x, keeper.y, this.ball.x, this.ball.y) < PLAYER_R + BALL_R + 8) {
        this._penaltySaved = true;
        this.ball.vx = -this.ball.vx * 0.4 + this.rng.range(-60, 60);
        this.ball.vy = this.rng.range(-160, 160);
        this.ball.z = 0.2;
      }
    } else if (pen.phase === 'done') {
      if (pen.timer > 1.6) this.nextPenaltyKick();
    }
  }

  takePenaltyShot() {
    const pen = this.penalty;
    const kicker = this._penaltyKicker;
    const keeper = this._penaltyKeeper;
    const shootingHome = pen.turn === 'home';
    const goalX = shootingHome ? PITCH_W + 10 : -10;
    // Aim is an angle off the straight line to goal centre.
    const base = shootingHome ? 0 : Math.PI;
    const ang = base + pen.aim * 0.5;
    const power = 0.45 + 0.55 * pen.power;
    // The keeper guesses a side; better difficulty reads the shot more often.
    const readChance = this.diff.gkReact * 0.55;
    const correctSide = this.rng.next() < readChance;
    const diveDir = correctSide ? Math.sign(pen.aim) || (this.rng.next() < 0.5 ? -1 : 1) : (this.rng.next() < 0.5 ? -1 : 1);
    pen.gkDive = diveDir * (0.7 + this.rng.range(0, 0.5));
    // A well-placed shot beats a keeper who guessed right if it is fast.
    this._penaltySaved = false;
    this._penaltyAimY = PITCH_H / 2 + Math.sin(ang) * 260;
    kickBall(this.ball, kicker, Math.cos(ang), Math.sin(ang), SHOT_MIN + (SHOT_MAX - SHOT_MIN) * power, power);
    this.afterKick(kicker);
    pen.phase = 'flying';
    pen.timer = 0;
    this.sfx.kick(power);
  }

  resolvePenalty(result) {
    const pen = this.penalty;
    const scoring = result === 'goal';
    pen.kicks[pen.turn].push(scoring ? 'goal' : 'miss');
    if (scoring) {
      this.score[pen.turn]++;
      this.banner = {
        text: 'GOAL!',
        sub: `${TEAMS[pen.turn].name} — ${this.score.home} : ${this.score.away}`,
        color: pen.turn === 'home' ? '#ffd166' : '#90e0ef',
        at: this.time,
      };
      this.spawnConfetti(pen.turn === 'home' ? PITCH_W - 30 : 30, PITCH_H / 2, 60);
      this.crowdExcite = 1;
      this.sfx.goal();
    } else {
      this.banner = {
        text: result === 'save' ? 'SAVED!' : 'WIDE!',
        sub: 'No goal this time.',
        color: '#ffffff',
        at: this.time,
      };
      this.sfx.whistle();
    }
    // Restore the kicker's role for the next kick.
    if (this._penaltyKicker) this._penaltyKicker.role = 'FW';
    pen.phase = 'done';
    pen.timer = 0;
  }

  nextPenaltyKick() {
    const pen = this.penalty;
    const homeKicks = pen.kicks.home.length;
    const awayKicks = pen.kicks.away.length;
    // Early clinch: one side cannot be caught.
    const homeGoals = pen.kicks.home.filter((r) => r === 'goal').length;
    const awayGoals = pen.kicks.away.filter((r) => r === 'goal').length;
    const homeLeft = PENALTY_ROUNDS - homeKicks;
    const awayLeft = PENALTY_ROUNDS - awayKicks;
    const decided =
      (homeKicks >= PENALTY_ROUNDS && awayKicks >= PENALTY_ROUNDS) ||
      homeGoals > awayGoals + awayLeft ||
      awayGoals > homeGoals + homeLeft;
    if (decided) {
      this.endPenaltyShootout();
      return;
    }
    pen.turn = pen.turn === 'home' ? 'away' : 'home';
    if (pen.turn === 'home') pen.round++;
    this.setupPenaltyKick();
  }

  endPenaltyShootout() {
    this.mode = 'fulltime';
    this.winner = this.score.home > this.score.away ? 'home' : this.score.away > this.score.home ? 'away' : 'draw';
    this.fullTimeLine =
      this.winner === 'home'
        ? 'Ember FC win the shootout — ice in their veins.'
        : this.winner === 'away'
          ? 'Azure United win the shootout. The keeper will want that one back.'
          : 'Dead level after five each — what a shootout.';
    this.banner = null;
    this.sfx.whistle(true);
  }

  // ---- screenshot scenes --------------------------------------------------
  // Deterministic set-ups for ?shot= renders: the game is drawn exactly as
  // its own code renders it, with the scene frozen at a chosen moment.

  setScene(name, seed) {
    this.rng = makeRng(seed);
    this.crowd = makeCrowd(this.rng);
    this.confetti = [];
    this.banner = null;
    this.crowdExcite = 0;
    if (name === 'menu') {
      this.mode = 'menu';
      this.resetPositions('home');
      this.score = { home: 0, away: 0 };
      this.clock = MATCH_SECONDS;
      this.menu = { mode: 'match', diff: 'normal' };
    } else if (name === 'play') {
      this.startMatch('normal');
      this.score = { home: 1, away: 0 };
      this.clock = 72;
      // A live moment: the home forward has the ball at the edge of the box.
      const fw = this.players.find((p) => p.team === 'home' && p.role === 'FW');
      fw.x = 690;
      fw.y = 330;
      fw.face = 0;
      this.ball.owner = fw;
      this.controlled = fw;
      const opp = this.players.find((p) => p.team === 'away' && p.role === 'DF');
      opp.x = 730;
      opp.y = 300;
      this.advance(0.4);
    } else if (name === 'goal') {
      this.startMatch('normal');
      this.score = { home: 2, away: 1 };
      this.clock = 47;
      this.banner = { text: 'GOAL!', sub: 'Ember FC — 2 : 1', color: '#ffd166', at: this.time };
      this.crowdExcite = 1;
      this.spawnConfetti(PITCH_W - 30, PITCH_H / 2, 90);
      this.ball.owner = null;
      this.ball.x = PITCH_W + 8;
      this.ball.y = PITCH_H / 2 - 12;
      this.ball.vx = 0;
      this.ball.vy = 0;
      const fw = this.players.find((p) => p.team === 'home' && p.role === 'FW');
      fw.x = 820;
      fw.y = 250;
      this.advance(0.5);
    } else if (name === 'penalty') {
      this.startPenalty();
      this.penalty.kicks.home = ['goal', 'goal', 'miss'];
      this.penalty.kicks.away = ['goal', 'goal'];
      this.penalty.round = 3;
      this.penalty.turn = 'home';
      this.score = { home: 2, away: 2 };
      this.penalty.message = 'Your kick — round 3 of 5. Aim with Left/Right, hold Space for power.';
      this.penalty.aim = -0.55;
      this.penalty.power = 0.6;
      this.advance(0.2);
    }
  }

  // Run the simulation forward without input (used to settle a scene).
  advance(seconds) {
    const steps = Math.round(seconds / (1 / 60));
    for (let i = 0; i < steps; i++) {
      if (this.mode === 'match' && this.freeze <= 0) {
        // Advance players and the ball only (no input, no clock).
        updateAI(this, 1 / 60, this.diff, null);
        if (this.ball.owner) {
          const pos = dribblePosition(this.ball.owner);
          this.ball.x = pos.x;
          this.ball.y = pos.y;
        } else updateBall(this.ball, 1 / 60);
        separatePlayers(this.players);
      }
      this.time += 1 / 60;
      for (const c of this.confetti) {
        c.vy += 420 / 60;
        c.x += c.vx / 60;
        c.y += c.vy / 60;
        c.rot += c.vr / 60;
        c.life -= 0.45 / 60;
      }
      this.confetti = this.confetti.filter((c) => c.life > 0);
    }
  }
}
