// Top-down robot, facing right. Distances are for the drawing only: 8 units stand for 1 in.
export const UNITS_PER_INCH = 8;
export const VIEW = { width: 340, height: 160 };
const POCKET = 68; // from the robot's center to where a gripped bottle sits
const BUMPER = 48;

const START_POSES = {
  turn: { robot: { x: 78, y: 60 }, bottle: { x: 78 + 200 * Math.cos(14 * Math.PI / 180), y: 60 + 200 * Math.sin(14 * Math.PI / 180) } },
  drive: { robot: { x: 66, y: 80 }, bottle: { x: 66 + 12 * UNITS_PER_INCH + POCKET, y: 80 } },
  arm: { robot: { x: 130, y: 80 }, bottle: { x: 130 + POCKET, y: 80 } },
  stop: { robot: { x: 100, y: 80 }, bottle: { x: 100 + 12 * UNITS_PER_INCH + POCKET, y: 80 } },
};

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

// Where everything is a fraction `t` of the way through an action, from that command's start pose.
export function poseAt(command, action, t) {
  const start = START_POSES[command];
  const pose = { x: start.robot.x, y: start.robot.y, heading: 0, grip: 0, bottle: { ...start.bottle } };
  if (!action) return pose;
  const k = ease(Math.min(1, Math.max(0, t)));
  if (action.kind === "turn") pose.heading = action.value * k;
  if (action.kind === "drive") {
    pose.x += action.value * UNITS_PER_INCH * k;
    if (Math.abs(pose.bottle.y - pose.y) < 20) pose.bottle.x = Math.max(pose.bottle.x, pose.x + BUMPER);
  }
  if (action.kind === "arm") pose.grip = k;
  return pose;
}

const place = (pose) => `translate(${pose.x.toFixed(1)} ${pose.y.toFixed(1)}) rotate(${pose.heading.toFixed(1)})`;
// Fingers swing from splayed outward to closed around the bottle.
const finger = (side, grip) => `translate(56 ${side * 22}) rotate(${(side * (60 - 93 * grip)).toFixed(1)})`;

export function sceneAttributes(pose) {
  return { robot: place(pose), left: finger(-1, pose.grip), right: finger(1, pose.grip), bottle: `translate(${pose.bottle.x.toFixed(1)} ${pose.bottle.y.toFixed(1)})` };
}

const wheel = (x, y) => `<rect class="robot-wheel" x="${x - 12}" y="${y - 5}" width="24" height="10"/>`;

export function ghostMarkup(command, asked) {
  if (asked.kind === "stop") return "";
  const pose = poseAt(command, asked, 1);
  const at = sceneAttributes(pose);
  return `<g transform="${at.robot}"><rect x="-40" y="-22" width="80" height="44" rx="12"/><path d="M34-14 56-22M34 14 56 22"/><path transform="${at.left}" d="M0 0H34"/><path transform="${at.right}" d="M0 0H34"/></g>`;
}

export function sceneMarkup(command, asked, pose) {
  const at = sceneAttributes(pose);
  return `<svg class="robot-scene" viewBox="0 0 ${VIEW.width} ${VIEW.height}" aria-hidden="true" focusable="false">
    <g class="robot-ghost" data-ghost>${ghostMarkup(command, asked)}</g>
    <g class="robot-bottle" data-bottle transform="${at.bottle}"><circle r="8"/><circle class="robot-bottle-cap" r="3"/></g>
    <g data-robot transform="${at.robot}">
      ${wheel(-26, -29)}${wheel(24, -29)}${wheel(-26, 29)}${wheel(24, 29)}
      <rect class="robot-deck" x="-40" y="-22" width="80" height="44" rx="12"/>
      <rect class="robot-board" x="-28" y="-13" width="30" height="26"/>
      <rect class="robot-camera" x="24" y="-12" width="13" height="24"/>
      <g class="robot-arm"><path d="M34-14 56-22M34 14 56 22"/><path data-left transform="${at.left}" d="M0 0H34"/><path data-right transform="${at.right}" d="M0 0H34"/></g>
    </g>
  </svg>`;
}
