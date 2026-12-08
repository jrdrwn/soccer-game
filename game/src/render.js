// Pocket Pitch — rendering: everything drawn on the canvas.
// Pitch, players, ball, crowd, scoreboard, banners, menu and shootout UI.
// No game logic here: draw() only reads the state object game.js owns.

import {
  BALL_R,
  BOX_H,
  BOX_W,
  GOAL_DEPTH,
  GOAL_HALF,
  PITCH_H,
  PITCH_W,
  PLAYER_R,
  SIX_H,
  SIX_W,
  SPOT_DIST,
  TEAMS,
} from './config.js';

const CROW_COLORS = ['#ffd166', '#ef476f', '#06d6a0', '#f8f9fa', '#ff9f1c', '#4cc9f0'];

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fmtClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function drawPitch(ctx, state) {
  // Surround (stands) and pitch.
  ctx.fillStyle = '#123f22';
  ctx.fillRect(0, 0, PITCH_W, PITCH_H);
  ctx.fillStyle = '#1e7a38';
  ctx.fillRect(24, 24, PITCH_W - 48, PITCH_H - 48);

  // Mow stripes inside the pitch.
  const inner = { x: 24, y: 24, w: PITCH_W - 48, h: PITCH_H - 48 };
  for (let i = 0; i < 10; i++) {
    if (i % 2 === 0) continue;
    ctx.fillStyle = '#279144';
    ctx.fillRect(inner.x + (i * inner.w) / 10, inner.y, inner.w / 10, inner.h);
  }

  // Crowd: dots in the stands, bouncing with excitement.
  for (const dot of state.crowd) {
    const bounce = Math.sin(state.time * 7 + dot.phase) * state.crowdExcite * 7;
    ctx.fillStyle = dot.color;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y + bounce, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Line markings.
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2.5;
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  const L = 24;
  const R = PITCH_W - 24;
  const T = 24;
  const B = PITCH_H - 24;
  const CX = PITCH_W / 2;
  const CY = PITCH_H / 2;
  ctx.strokeRect(L, T, R - L, B - T);
  // Halfway line and centre circle.
  ctx.beginPath();
  ctx.moveTo(CX, T);
  ctx.lineTo(CX, B);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(CX, CY, 62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(CX, CY, 3, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes, six-yard boxes, spots and arcs (both ends).
  for (const side of [-1, 1]) {
    const gx = side < 0 ? L : R;
    const dir = side < 0 ? 1 : -1;
    ctx.strokeRect(side < 0 ? L : R - BOX_W, CY - BOX_H / 2, BOX_W, BOX_H);
    ctx.strokeRect(side < 0 ? L : R - SIX_W, CY - SIX_H / 2, SIX_W, SIX_H);
    ctx.beginPath();
    ctx.arc(gx + dir * SPOT_DIST, CY, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(gx + dir * SPOT_DIST, CY, 52, side < 0 ? -0.93 : Math.PI - 0.93, side < 0 ? 0.93 : Math.PI + 0.93);
    ctx.stroke();
  }
  // Corner arcs.
  for (const [cx, cy, a0, a1] of [
    [L, T, 0, Math.PI / 2],
    [R, T, Math.PI / 2, Math.PI],
    [R, B, Math.PI, (Math.PI * 3) / 2],
    [L, B, (Math.PI * 3) / 2, Math.PI * 2],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 14, a0, a1);
    ctx.stroke();
  }

  // Goals: white frames with net mesh, sticking out past each line.
  for (const side of [-1, 1]) {
    const gx = side < 0 ? L : R;
    const nx = side < 0 ? gx - GOAL_DEPTH : gx;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(nx, CY - GOAL_HALF, GOAL_DEPTH, GOAL_HALF * 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.strokeRect(nx, CY - GOAL_HALF, GOAL_DEPTH, GOAL_HALF * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(nx + (GOAL_DEPTH * i) / 4, CY - GOAL_HALF);
      ctx.lineTo(nx + (GOAL_DEPTH * i) / 4, CY + GOAL_HALF);
      ctx.stroke();
    }
    for (let i = 1; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(nx, CY - GOAL_HALF + (GOAL_HALF * 2 * i) / 5);
      ctx.lineTo(nx + GOAL_DEPTH, CY - GOAL_HALF + (GOAL_HALF * 2 * i) / 5);
      ctx.stroke();
    }
    ctx.lineWidth = 2.5;
  }
}

function drawPlayers(ctx, state) {
  for (const p of state.players) {
    const team = TEAMS[p.team];
    // Controlled player: gold ring and a small arrow above.
    if (state.controlled === p && state.mode === 'match') {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER_R + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - PLAYER_R - 16);
      ctx.lineTo(p.x - 6, p.y - PLAYER_R - 26);
      ctx.lineTo(p.x + 6, p.y - PLAYER_R - 26);
      ctx.closePath();
      ctx.fill();
    }
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(p.x + 2, p.y + PLAYER_R - 2, PLAYER_R * 0.9, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    // Kit: circle with trim ring and number.
    ctx.fillStyle = team.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), p.x, p.y + 0.5);
    // Facing tick.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + Math.cos(p.face) * (PLAYER_R + 4), p.y + Math.sin(p.face) * (PLAYER_R + 4));
    ctx.stroke();
  }
}

function drawBall(ctx, state) {
  const b = state.ball;
  // Ground shadow stays where the ball will land; the ball itself rises.
  const lift = b.z * 26;
  const scale = 1 + b.z * 0.35;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(b.x, b.y + BALL_R, BALL_R * 0.9, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  const by = b.y - lift;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(b.x, by, BALL_R * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#222222';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = '#222222';
  ctx.beginPath();
  ctx.arc(b.x, by, 2.4 * scale, 0, Math.PI * 2);
  ctx.fill();
  // Motion trail when the ball is fast.
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > 320) {
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(b.x, by);
    ctx.lineTo(b.x - (b.vx / speed) * 26, by - (b.vy / speed) * 26);
    ctx.stroke();
  }
}

function drawConfetti(ctx, state) {
  for (const c of state.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.globalAlpha = Math.max(0, c.life);
    ctx.fillRect(-c.size / 2, -c.size / 2, c.size, c.size * 0.6);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawScoreboard(ctx, state) {
  const w = 460;
  const x = (PITCH_W - w) / 2;
  const y = 6;
  ctx.fillStyle = 'rgba(10,20,14,0.82)';
  roundRect(ctx, x, y, w, 40, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillStyle = TEAMS.home.trim;
  ctx.fillText(TEAMS.home.short, x + 52, y + 21);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText(`${state.score.home}  -  ${state.score.away}`, x + w / 2 - 40, y + 21);
  ctx.fillStyle = TEAMS.away.trim;
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText(TEAMS.away.short, x + w - 52, y + 21);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText(fmtClock(state.clock), x + w / 2 + 78, y + 21);
  ctx.textAlign = 'left';
  // Mode tag: top-left corner of the pitch, clear of the scoreboard.
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillText(state.mode === 'penalty' ? 'PENALTIES' : 'MATCH', 34, 20);
  ctx.textAlign = 'center';
}

function drawChargeAndStamina(ctx, state) {
  if (state.mode !== 'match' || !state.controlled) return;
  const p = state.controlled;
  // Stamina bar under the controlled player.
  const w = 44;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  roundRect(ctx, p.x - w / 2, p.y + PLAYER_R + 10, w, 6, 3);
  ctx.fill();
  ctx.fillStyle = p.stamina > 30 ? '#06d6a0' : '#ef476f';
  roundRect(ctx, p.x - w / 2 + 1, p.y + PLAYER_R + 11, (w - 2) * (p.stamina / 100), 4, 2);
  ctx.fill();
  // Shot power meter while charging.
  if (state.charge > 0) {
    const mw = 120;
    const mx = (PITCH_W - mw) / 2;
    const my = PITCH_H - 46;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    roundRect(ctx, mx - 2, my - 2, mw + 4, 16, 8);
    ctx.fill();
    const grad = ctx.createLinearGradient(mx, 0, mx + mw, 0);
    grad.addColorStop(0, '#06d6a0');
    grad.addColorStop(0.6, '#ffd166');
    grad.addColorStop(1, '#ef476f');
    ctx.fillStyle = grad;
    roundRect(ctx, mx, my, mw * state.charge, 12, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SHOT POWER', PITCH_W / 2, my - 10);
  }
}

function drawBanner(ctx, state) {
  const b = state.banner;
  if (!b) return;
  const age = state.time - b.at;
  const pop = Math.min(1, age * 4);
  const scale = 0.7 + 0.3 * pop;
  ctx.save();
  ctx.translate(PITCH_W / 2, 250);
  ctx.scale(scale, scale);
  ctx.globalAlpha = Math.min(1, age * 3);
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.strokeText(b.text, 0, 0);
  ctx.fillStyle = b.color || '#ffd166';
  ctx.fillText(b.text, 0, 0);
  if (b.sub) {
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.lineWidth = 6;
    ctx.strokeText(b.sub, 0, 48);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(b.sub, 0, 48);
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawHint(ctx, state) {
  if (state.mode !== 'match') return;
  const text = 'WASD / arrows move   •   Shift sprint   •   X pass   •   hold Space, release to shoot — aim with Up/Down while charging   •   M mute';
  ctx.font = '13px system-ui, sans-serif';
  const w = ctx.measureText(text).width + 20;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  roundRect(ctx, (PITCH_W - w) / 2, PITCH_H - 24, w, 18, 9);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.textAlign = 'center';
  ctx.fillText(text, PITCH_W / 2, PITCH_H - 11);
}

function drawMenu(ctx, state) {
  ctx.fillStyle = 'rgba(6,26,14,0.72)';
  ctx.fillRect(0, 0, PITCH_W, PITCH_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 58px system-ui, sans-serif';
  ctx.fillText('POCKET PITCH', PITCH_W / 2, 150);
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('Five-a-side soccer — fast, scrappy, and yours to win.', PITCH_W / 2, 190);
  // Mode cards.
  const modes = [
    { key: 'match', title: '1  MATCH', desc: '2-minute match vs Azure United' },
    { key: 'penalty', title: '2  PENALTIES', desc: 'Best of 5 shootout — you shoot first' },
  ];
  modes.forEach((m, i) => {
    const y = 250 + i * 84;
    const sel = state.menu.mode === m.key;
    ctx.fillStyle = sel ? 'rgba(255,209,102,0.22)' : 'rgba(255,255,255,0.07)';
    roundRect(ctx, PITCH_W / 2 - 260, y, 520, 66, 12);
    ctx.fill();
    ctx.strokeStyle = sel ? '#ffd166' : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = sel ? 3 : 1.5;
    ctx.stroke();
    ctx.fillStyle = sel ? '#ffd166' : '#ffffff';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(m.title, PITCH_W / 2 - 240, y + 26);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(m.desc, PITCH_W / 2 - 240, y + 50);
  });
  // Difficulty row.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Difficulty  (3 to change)', PITCH_W / 2, 452);
  const diffs = ['easy', 'normal', 'hard'];
  diffs.forEach((d, i) => {
    const x = PITCH_W / 2 + (i - 1) * 130;
    const sel = state.menu.diff === d;
    ctx.fillStyle = sel ? '#ffd166' : 'rgba(255,255,255,0.12)';
    roundRect(ctx, x - 55, 468, 110, 36, 10);
    ctx.fill();
    ctx.fillStyle = sel ? '#1a1a1a' : '#ffffff';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText(d[0].toUpperCase() + d.slice(1), x, 487);
  });
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText('Click a mode or press 1 / 2 — Enter starts.  Mouse: click the pitch to aim a pass.', PITCH_W / 2, 540);
  ctx.textAlign = 'left';
}

function drawFullTime(ctx, state) {
  ctx.fillStyle = 'rgba(6,26,14,0.78)';
  ctx.fillRect(0, 0, PITCH_W, PITCH_H);
  ctx.textAlign = 'center';
  const win = state.winner;
  const title = win === 'home' ? 'YOU WIN!' : win === 'away' ? 'AZURE WINS' : 'DRAW';
  ctx.fillStyle = win === 'home' ? '#ffd166' : '#ffffff';
  ctx.font = 'bold 56px system-ui, sans-serif';
  ctx.fillText(title, PITCH_W / 2, 210);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText(`Ember FC  ${state.score.home}  -  ${state.score.away}  Azure United`, PITCH_W / 2, 275);
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText(state.fullTimeLine, PITCH_W / 2, 320);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('Press Enter or click to play again', PITCH_W / 2, 380);
  ctx.textAlign = 'left';
}

function drawPenaltyUI(ctx, state) {
  const pen = state.penalty;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  roundRect(ctx, PITCH_W / 2 - 190, 56, 380, 34, 10);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(pen.message, PITCH_W / 2, 74);
  // Round pips: each side's five kicks.
  const pip = (x, y, result) => {
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fillStyle = result === 'goal' ? '#06d6a0' : result === 'miss' ? '#ef476f' : 'rgba(255,255,255,0.35)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
  };
  pen.kicks.home.forEach((r, i) => pip(PITCH_W / 2 - 100 + i * 24, 150, r));
  pen.kicks.away.forEach((r, i) => pip(PITCH_W / 2 + 8 + i * 24, 150, r));
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('YOU', PITCH_W / 2 - 132, 150);
  ctx.fillStyle = '#90e0ef';
  ctx.fillText('AZU', PITCH_W / 2 + 132, 150);
  // Aim arrow when the player is shooting.
  if (pen.phase === 'aim' && pen.turn === 'home') {
    const k = state.players.find((p) => p.role === 'PK');
    if (k) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(k.x, k.y);
      ctx.lineTo(k.x + Math.cos(pen.aim) * 130, k.y + Math.sin(pen.aim) * 130);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  ctx.textAlign = 'left';
}

export function draw(ctx, state) {
  ctx.clearRect(0, 0, PITCH_W, PITCH_H);
  if (state.mode === 'menu') {
    drawPitch(ctx, state);
    drawPlayers(ctx, state);
    drawBall(ctx, state);
    drawMenu(ctx, state);
    return;
  }
  drawPitch(ctx, state);
  drawPlayers(ctx, state);
  drawBall(ctx, state);
  drawConfetti(ctx, state);
  drawScoreboard(ctx, state);
  if (state.mode === 'penalty') drawPenaltyUI(ctx, state);
  drawChargeAndStamina(ctx, state);
  drawBanner(ctx, state);
  drawHint(ctx, state);
  if (state.mode === 'fulltime') drawFullTime(ctx, state);
}

export { CROW_COLORS };
