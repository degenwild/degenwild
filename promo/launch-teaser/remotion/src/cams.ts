// Camera moves per shot, in source CSS pixels of the capture (landscape 1920x1080, vertical 540x960).
// cx/cy = point put at the frame centre, w = source width visible across the frame, rx/ry/rz = plane tilt (deg).
// Keys are [seconds from the shot's start, camera]; moves ease between keys.
export type Cam = { cx: number; cy: number; w: number; rx?: number; ry?: number; rz?: number };
export type Key = [number, Cam];

type Set = {
  lobby: Key[]; flip: Key[]; jackpot: Key[]; spin: Key[]; whale: Key[]; wagers: Key[]; board: Key[]; leaderboard: Key[];
  montage: { flip: Cam; spin: Cam; lobby: Cam; board: Cam; win: Cam };
};

const land: Set = {
  lobby: [
    [0, { cx: 900, cy: 600, w: 1750, rx: 8, ry: -18, rz: -1 }],
    [1.5, { cx: 640, cy: 690, w: 1050, rx: 4, ry: -8, rz: 0 }],
  ],
  flip: [
    [0, { cx: 960, cy: 520, w: 1000, rx: 12, ry: 10 }],
    [2.3, { cx: 960, cy: 545, w: 640, rx: 4, ry: 2 }],
    [3.0, { cx: 960, cy: 590, w: 760, rx: 2, ry: 0 }],
  ],
  jackpot: [
    [0, { cx: 960, cy: 640, w: 1800, rx: 8, ry: 16 }],
    [1.0, { cx: 800, cy: 760, w: 1250, rx: 4, ry: 9 }],
  ],
  spin: [
    // wheel sits right of centre so the text column on the left stays clear
    [0, { cx: 800, cy: 420, w: 1000, rx: 12, ry: -14 }],
    [3.2, { cx: 860, cy: 380, w: 640, rx: 3, ry: -6 }],
    [3.5, { cx: 830, cy: 450, w: 760, rx: 2, ry: -5 }],
    [4.0, { cx: 835, cy: 470, w: 720, rx: 2, ry: -5 }],
  ],
  whale: [
    [0, { cx: 900, cy: 650, w: 1800, rx: 8, ry: -16 }],
    [1.0, { cx: 700, cy: 760, w: 1200, rx: 4, ry: -8 }],
  ],
  wagers: [
    [0, { cx: 900, cy: 420, w: 1600, rx: 6, ry: 14 }],
    [0.5, { cx: 780, cy: 380, w: 1250, rx: 4, ry: 10 }],
  ],
  board: [
    [0, { cx: 1080, cy: 420, w: 1750, rx: 22, ry: 0 }],
    [1.0, { cx: 1080, cy: 760, w: 1500, rx: 14, ry: -4 }],
  ],
  leaderboard: [
    [0, { cx: 860, cy: 330, w: 1500, rx: 6, ry: -14 }],
    [0.75, { cx: 760, cy: 300, w: 1150, rx: 3, ry: -8 }],
  ],
  montage: {
    flip: { cx: 960, cy: 560, w: 620, rx: 4 },
    spin: { cx: 960, cy: 380, w: 620, rx: 4 },
    lobby: { cx: 560, cy: 660, w: 900, ry: -8 },
    board: { cx: 1080, cy: 650, w: 1300, rx: 14 },
    win: { cx: 960, cy: 470, w: 700 },
  },
};

// Vertical: the real mobile layout (540x960), so shots are framed tighter and the text sits above/below.
const vert: Set = {
  lobby: [
    [0, { cx: 270, cy: 420, w: 600, rx: 8, ry: -10 }],
    [1.5, { cx: 270, cy: 330, w: 440, rx: 3, ry: -4 }],
  ],
  flip: [
    [0, { cx: 270, cy: 470, w: 580, rx: 10, ry: 8 }],
    [2.3, { cx: 270, cy: 490, w: 400, rx: 3, ry: 1 }],
    [3.0, { cx: 270, cy: 540, w: 470, rx: 2, ry: 0 }],
  ],
  jackpot: [
    [0, { cx: 270, cy: 470, w: 600, rx: 8, ry: 12 }],
    [1.0, { cx: 270, cy: 640, w: 500, rx: 4, ry: 6 }],
  ],
  spin: [
    [0, { cx: 270, cy: 380, w: 580, rx: 10, ry: -6 }],
    [3.2, { cx: 270, cy: 320, w: 420, rx: 3, ry: 0 }],
    [3.5, { cx: 270, cy: 420, w: 500, rx: 2, ry: 0 }],
    [4.0, { cx: 270, cy: 430, w: 490, rx: 2, ry: 0 }],
  ],
  whale: [
    [0, { cx: 270, cy: 520, w: 600, rx: 8, ry: -10 }],
    [1.0, { cx: 270, cy: 650, w: 500, rx: 4, ry: -5 }],
  ],
  wagers: [
    [0, { cx: 270, cy: 400, w: 600, rx: 6, ry: 10 }],
    [0.5, { cx: 270, cy: 360, w: 500, rx: 4, ry: 6 }],
  ],
  board: [
    [0, { cx: 270, cy: 450, w: 600, rx: 18 }],
    [1.0, { cx: 270, cy: 650, w: 540, rx: 10 }],
  ],
  leaderboard: [
    [0, { cx: 270, cy: 330, w: 600, rx: 6, ry: -10 }],
    [0.75, { cx: 270, cy: 280, w: 500, rx: 3, ry: -5 }],
  ],
  montage: {
    flip: { cx: 270, cy: 500, w: 400, rx: 4 },
    spin: { cx: 270, cy: 310, w: 420, rx: 4 },
    lobby: { cx: 270, cy: 300, w: 420, ry: -6 },
    board: { cx: 270, cy: 600, w: 520, rx: 12 },
    win: { cx: 270, cy: 420, w: 480 },
  },
};

export const CAMS = { land, vert };
