// Pocket Pitch — configuration: pitch geometry, teams, physics and match rules.
// Every number the game tunes lives here, so balancing is one file.

export const PITCH_W = 960;
export const PITCH_H = 600;
export const GOAL_HALF = 70; // half the goal mouth height (mouth is 140 tall)
export const GOAL_DEPTH = 26; // how far the net sticks out past the line
export const BOX_W = 130; // penalty box depth from the goal line
export const BOX_H = 260; // penalty box height
export const SIX_W = 52; // six-yard box depth
export const SIX_H = 160; // six-yard box height
export const SPOT_DIST = 92; // penalty spot distance from the goal line

export const MATCH_SECONDS = 120; // a full match lasts two minutes
export const PENALTY_ROUNDS = 5; // kicks per side in a shootout

export const PLAYER_R = 13;
export const BALL_R = 7;
export const WALK_SPEED = 205;
export const SPRINT_MULT = 1.32;
export const STAMINA_MAX = 100;
export const STAMINA_DRAIN = 45; // per second while sprinting
export const STAMINA_REGEN = 22; // per second while not sprinting
export const BALL_FRICTION = 1.9; // exponential drag on a free ball
export const PASS_SPEED = 560;
export const SHOT_MIN = 480;
export const SHOT_MAX = 980;
export const CHARGE_TIME = 0.8; // seconds holding shoot to reach full power

export const TEAMS = {
  home: {
    name: 'Ember FC',
    short: 'EMB',
    color: '#e63946',
    dark: '#8f1d27',
    trim: '#ffd166',
    attacks: 1, // attacks the right-hand goal
  },
  away: {
    name: 'Azure United',
    short: 'AZU',
    color: '#4361ee',
    dark: '#1d2f7a',
    trim: '#90e0ef',
    attacks: -1, // attacks the left-hand goal
  },
};

// 5-a-side formations: [goalkeeper, defender, defender, forward, forward].
// Home attacks right, away is the mirror image.
export const FORMATIONS = {
  home: [
    { role: 'GK', x: 42, y: 300 },
    { role: 'DF', x: 250, y: 175 },
    { role: 'DF', x: 250, y: 425 },
    { role: 'FW', x: 520, y: 215 },
    { role: 'FW', x: 520, y: 385 },
  ],
  away: [
    { role: 'GK', x: 918, y: 300 },
    { role: 'DF', x: 710, y: 175 },
    { role: 'DF', x: 710, y: 425 },
    { role: 'FW', x: 440, y: 215 },
    { role: 'FW', x: 440, y: 385 },
  ],
};

export const DIFFICULTY = {
  easy: { label: 'Easy', aiSpeed: 0.82, gkReact: 0.55, press: 0.6 },
  normal: { label: 'Normal', aiSpeed: 1.0, gkReact: 0.8, press: 0.85 },
  hard: { label: 'Hard', aiSpeed: 1.14, gkReact: 1.0, press: 1.1 },
};
