// What the demo says about a state, and which bench result belongs beside it.
import { ALL_ALIVE, BUSES, FRONT, NAMES, NODES, PI, REAR, outcome, relayer, sharedBuses, wire, wireName } from "./topology.js";

const the = (node) => (node === PI ? "the Pi" : `the ${NAMES[node].toLowerCase()}`);
const The = (node) => (node === PI ? "The Pi" : `The ${NAMES[node].toLowerCase()}`);
const listOf = (items) => items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
const SAFE = {
  [PI]: "It can no longer send commands.",
  [FRONT]: "It holds the last steering angle.",
  [REAR]: "It cuts the motor and brakes.",
};

export const pulledWires = (pulled) => NODES.flatMap((node) => BUSES
  .filter((bus) => pulled & wire(node, bus)).map((bus) => wireName(node, bus)));

/** The settled result in two short sentences. */
export function describe({ pulled, alive, leader, takeover, recovered, lampsOff }) {
  const { states } = outcome(pulled, alive);
  const cutOff = NODES.filter((node) => states[node] === "isolated");
  const working = NODES.filter((node) => alive[node]);

  if (!alive[PI]) {
    if (cutOff.length) return {
      tone: "error",
      headline: "Nobody leads, and the car has stopped.",
      detail: "With the Pi off, no wire joins the front to the rear. Each one goes to its safe state: steering held, motor off, brakes on. Restart the Pi or refit a wire.",
    };
    const after = takeover?.after && takeover.from === PI ? `, ${takeover.after} ms after the Pi’s last time reference` : "";
    return {
      tone: "warning",
      headline: takeover ? `${The(leader)} takes over${after}.` : `${The(leader)} still leads without the Pi.`,
      detail: "The motor is off and the brakes are on, because nobody is driving. The front and rear lamps switch to fast hazards together. Restart the Pi to bring it back.",
    };
  }
  if (cutOff.length === 3) return {
    tone: "error",
    headline: "Nobody can reach anybody.",
    detail: "No two controllers share a bus, so nobody can win a vote. Steering is held, the motor is off and the brakes are on. Refit a wire.",
  };
  if (cutOff.length) {
    const [node] = cutOff;
    const elected = takeover?.after ? ` ${The(takeover.node)} took over ${takeover.after} ms after the last time reference.` : "";
    return {
      tone: "error",
      headline: `${The(node)} is cut off, so the car stops safely.`,
      detail: `${SAFE[node]} The other two still agree, and report a system error.${node === REAR ? "" : " The motor is off and the brakes are on."}${elected}`,
    };
  }
  if (recovered) return {
    tone: "ok",
    headline: leader === PI ? "The Pi is back, and leads." : `The Pi is back as a follower. ${The(leader)} stays in charge.`,
    detail: `It caught up on what it missed. The hazards clear and the lamps go dark${pulled ? "" : ", as they did on the bench"}.`,
  };
  if (!pulled) return {
    tone: "ok",
    headline: `All six wires are in. ${The(leader)} leads.`,
    detail: lampsOff ? "Everyone is back to normal. The fault cleared the turn signal, so the lamps are dark."
      : "The front and rear lamps blink together. Pull any wire, or stop the Pi.",
  };
  for (const [a, b] of [[FRONT, REAR], [PI, REAR], [PI, FRONT]]) {
    if (sharedBuses(pulled, alive, a, b).length) continue;
    const middle = working.find((node) => node !== a && node !== b);
    return {
      tone: "ok",
      headline: `${The(middle)} is the only bridge, and the car still drives.`,
      detail: `${The(a)} and ${the(b)} no longer share a bus, so ${the(middle)} passes frames between them. ${middle === PI ? "Now stop the Pi." : `${The(leader)} still leads.`}`,
    };
  }
  const out = pulledWires(pulled);
  return {
    tone: "ok",
    headline: "The car still drives.",
    detail: `${listOf(out)} ${out.length > 1 ? "are" : "is"} out, but every pair still shares a bus. ${The(leader)} still leads.`,
  };
}

/** The bench evidence for exactly this state, if we have it. */
export function benchCase({ pulled, alive, leader, recovered }) {
  if (!alive[PI]) return pulled === 0 ? "outage" : "none";
  if (pulled === 0) return recovered ? "restart" : "none";
  if (leader === FRONT && pulled === (wire(FRONT, 1) | wire(REAR, 0))) return "front-split";
  if (leader === PI && pulled === (wire(PI, 1) | wire(REAR, 0))) return "pi-split";
  return "none";
}

/** One line per controller for screen readers, matching what the diagram shows. */
export function summary({ pulled, alive, leader }) {
  const { states } = outcome(pulled, alive);
  const word = { normal: "normal", error: "system error, safe state", isolated: "cut off, safe state", stopped: "stopped" };
  const bridge = NODES.find((node) => BUSES.some((bus) => leader && relayer(pulled, alive ?? ALL_ALIVE, leader, bus) === node));
  return NODES.map((node) => `${NAMES[node]}: ${node === leader ? "leader, " : ""}${node === bridge ? "forwarding, " : ""}${word[states[node]]}.`).join(" ");
}
