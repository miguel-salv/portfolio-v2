// The three controllers in simulated time, one step per millisecond. No DOM.
// Thresholds are the ones the lab software was configured with.
import { BUSES, FRONT, NAMES, NODES, PI, REAR, busName, onBus, outcome, relayer, route, sharedBuses, wire, wireName } from "./topology.js";

export const HEARTBEAT = 20;      // time reference and heartbeat period, ms
export const TIMEOUT_MIN = 60;    // three missed heartbeats, ms
export const TIMEOUT_JITTER = 39; // random extra wait, so two controllers rarely tie, ms
export const BUS_SILENT = 60;     // nothing heard on a bus, or on both, ms
export const PEER_FAILED = 68;    // no heartbeat from one controller, ms
export const LOST_MAJORITY = 300; // a leader nobody answers steps down, ms
export const LAMP_HALF = { turn: 500, hazard: 250, failure: 125 }; // 1, 2 and 4 Hz

const VOTE_TIME = 3;              // a round of votes on the bus, ms
const SETTLE = 60;                // steady heartbeats before going back to normal, ms
const BOOT_QUIET = 100;           // a controller that just started does not vote, ms
const FRAME_PHASE = { [PI]: 0, [FRONT]: 7, [REAR]: 13 }; // so the three never send at once

function randomSource(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
}

export function createSim({ seed = 1, leader = PI } = {}) {
  const random = randomSource(seed);
  for (let i = 0; i < 8; i++) random();
  const newTimeout = () => TIMEOUT_MIN + Math.floor(random() * (TIMEOUT_JITTER + 1));

  let t = 1000;
  let changedAt = t;
  let pulled = 0;
  let latest = "";           // what was just changed, in words
  let frames = [];
  let signal = true;
  let pending = null;      // { node, at, heard }
  let lastReference = { from: leader, at: t }; // the last one anybody received
  let takeover = null;     // { node, after }
  let recovered = false;   // the cockpit came back and nothing has been touched since
  const alive = { [PI]: true, [FRONT]: true, [REAR]: true };
  const shared = { up: { ...alive }, silent: 0, cockpitOk: true }; // what the log says

  const nodes = Object.fromEntries(NODES.map((id) => [id, {
    id, state: "normal", term: 1, role: id === leader ? "leader" : "follower",
    contact: t, wait: newTimeout(), deadline: 0, log: 9, becameLeader: t - 1000,
    heard: Object.fromEntries(NODES.map((other) => [other, t])),
    since: Object.fromEntries(NODES.map((other) => [other, t - 1000])),
    bus: [t, t], answered: Object.fromEntries(NODES.map((other) => [other, t])),
    started: -Infinity, failure: false, failureNext: null,
  }]));
  for (const node of NODES) nodes[node].deadline = t + nodes[node].wait;

  const others = (id) => NODES.filter((node) => node !== id);
  const inContact = (node) => alive[node.id] && (node.role === "leader" || t - node.contact < TIMEOUT_MIN + TIMEOUT_JITTER);
  const currentLeader = () => {
    const leading = NODES.filter((id) => alive[id] && nodes[id].role === "leader");
    return leading.sort((a, b) => nodes[b].term - nodes[a].term)[0] ?? 0;
  };

  function sendHeartbeat(id) {
    for (const other of others(id)) {
      if (!alive[other] || !route(pulled, alive, id, other)) continue;
      nodes[other].heard[id] = t;
      nodes[other].since[id] ??= t;
      for (const bus of sharedBuses(pulled, alive, id, other)) nodes[other].bus[bus] = t;
    }
  }

  // Time references cross between buses only once the log shows who needs them.
  function referenceRoute(from, to) {
    const direct = sharedBuses(pulled, alive, from, to);
    if (direct.length) return { bus: direct[0], relay: 0 };
    for (const bus of BUSES) {
      const relay = relayer(shared.silent, shared.up, from, bus);
      if (relay && relay !== to && alive[relay] && onBus(pulled, alive, from, bus) && onBus(pulled, alive, relay, bus)
        && onBus(pulled, alive, relay, 1 - bus) && onBus(pulled, alive, to, 1 - bus)) return { bus, relay };
    }
    return null;
  }

  function sendReference(id) {
    const from = nodes[id];
    const sent = [];
    for (const other of others(id)) {
      const path = alive[other] && referenceRoute(id, other);
      if (!path) continue;
      const node = nodes[other];
      if (node.term > from.term) { from.role = "follower"; from.term = node.term; from.contact = -Infinity; return; }
      node.role = "follower";
      node.term = from.term;
      node.contact = t;
      node.wait = newTimeout();
      node.deadline = t + node.wait;
      from.answered[other] = t;
      sent.push({ to: other, ...path });
    }
    if (!sent.length) return;
    lastReference = { from: id, at: t };
    frames.push({ from: id, sent });
  }

  function askForVotes(node) {
    node.wait = newTimeout();
    node.deadline = t + node.wait;
    if (pending) return;
    let votes = 1;
    for (const other of others(node.id)) {
      if (!alive[other] || !route(pulled, alive, node.id, other)) continue;
      const voter = nodes[other];
      if (voter.role === "leader" || t - voter.contact < TIMEOUT_MIN) continue;
      else if (t - voter.started < BOOT_QUIET) continue;
      else if (node.log >= voter.log) votes++;
    }
    if (votes >= 2) {
      pending = { node: node.id, at: t + VOTE_TIME };
    }
  }

  function finishElection() {
    const node = nodes[pending.node];
    pending = null;
    const voters = others(node.id).filter((other) => alive[other] && route(pulled, alive, node.id, other));
    if (!alive[node.id] || !voters.length) return;
    node.term = Math.max(node.term, ...voters.map((other) => nodes[other].term)) + 1;
    node.role = "leader";
    node.becameLeader = t;
    node.log++;
    for (const other of voters) { node.answered[other] = t; nodes[other].contact = t; nodes[other].deadline = t + newTimeout(); }
    // Only a handover from a leader that just went quiet has a time worth quoting.
    const after = t - lastReference.at;
    takeover = { node: node.id, from: lastReference.from, after: lastReference.from !== node.id && after <= LOST_MAJORITY ? after : null };
    sendReference(node.id);
  }

  // The leader writes a change down only while a second controller is there to store it.
  function updateLog(id) {
    const leading = nodes[id];
    if (!others(id).some((other) => t - leading.answered[other] <= HEARTBEAT)) return;
    for (const node of NODES) {
      const present = node === id || t - leading.heard[node] < PEER_FAILED;
      if (present !== shared.up[node]) {
        shared.up[node] = present;
        leading.log++;
        if (!present) for (const bus of BUSES) shared.silent |= wire(node, bus);
        if (node === PI) { shared.cockpitOk = present; scheduleFailure(id, !present); }
      }
      if (!present) continue;
      // Each controller reports only its own two connections.
      for (const bus of BUSES) {
        const silent = t - nodes[node].bus[bus] >= BUS_SILENT;
        const bit = wire(node, bus);
        if (silent === Boolean(shared.silent & bit)) continue;
        shared.silent ^= bit;
        leading.log++;
      }
    }
  }

  // Both zones change flash rate on the same whole second.
  function scheduleFailure(id, on) {
    const at = (Math.floor(t / 1000) + 1) * 1000;
    for (const node of NODES) if (node === id || t - nodes[id].answered[node] <= HEARTBEAT) nodes[node].failureNext = { on, at };
  }

  function updateState(node) {
    const before = node.state;
    const isolated = BUSES.every((bus) => t - node.bus[bus] >= BUS_SILENT);
    for (const other of others(node.id)) if (t - node.heard[other] >= PEER_FAILED) node.since[other] = null;
    const missing = others(node.id).some((other) => node.since[other] === null);
    const steady = others(node.id).every((other) => node.since[other] !== null && t - node.since[other] >= SETTLE);
    if (isolated) node.state = "isolated";
    else if (missing || (before !== "normal" && !steady)) node.state = "error";
    else node.state = "normal";
  }

  const lampMode = (id) => {
    const node = nodes[id];
    if (!alive[id]) return "off";
    if (node.state === "normal") return signal ? "turn" : "off";
    return node.failure ? "failure" : "hazard";
  };
  function updateLamps() {
    const allNormal = NODES.every((id) => alive[id] && nodes[id].state === "normal");
    if (!allNormal) signal = false; // a fault clears the turn signal, and it stays cleared
    for (const id of NODES) {
      const node = nodes[id];
      if (node.failureNext && t >= node.failureNext.at) { node.failure = node.failureNext.on; node.failureNext = null; }
    }
  }

  function step() {
    t++;
    if (pending && t >= pending.at) finishElection();
    for (const id of NODES) {
      if (!alive[id]) continue;
      if (t % HEARTBEAT === FRAME_PHASE[id]) {
        sendHeartbeat(id);
        if (nodes[id].role === "leader") { sendReference(id); updateLog(id); }
      }
    }
    for (const id of NODES) {
      const node = nodes[id];
      if (!alive[id]) continue;
      updateState(node);
      if (node.role === "leader") {
        const answered = others(id).some((other) => t - node.answered[other] < LOST_MAJORITY);
        if (!answered && t - node.becameLeader >= LOST_MAJORITY) {
          node.role = "follower"; node.contact = -Infinity; node.wait = newTimeout(); node.deadline = t + node.wait;
        }
        // One missed entry every 2 ms, oldest first.
        if (t % 2 === 0) for (const other of others(id)) {
          if (alive[other] && t - node.answered[other] <= HEARTBEAT && nodes[other].log < node.log) nodes[other].log++;
        }
      } else if (t >= node.deadline) askForVotes(node);
    }
    updateLamps();
  }

  function begin(text) {
    changedAt = t;
    takeover = null;
    recovered = false;
    latest = text;
  }

  return {
    step,
    advance(ms) { for (let i = 0; i < ms; i++) step(); },
    toggleWire(node, bus) {
      pulled ^= wire(node, bus);
      begin(`${wireName(node, bus)} ${pulled & wire(node, bus) ? "pulled" : "refitted"}.`);
    },
    setPi(on) {
      if (alive[PI] === on) return;
      const pi = nodes[PI];
      alive[PI] = on;
      if (on) {
        // The program restarts with the log it had saved, then fetches what it missed.
        for (const other of others(PI)) { pi.since[other] = null; pi.heard[other] = -Infinity; }
        Object.assign(pi, { state: "error", role: "follower", contact: -Infinity, bus: [-Infinity, -Infinity], failure: false, failureNext: null });
        pi.bus = [t, t];
        pi.wait = newTimeout();
        pi.deadline = t + 100 + pi.wait;
        pi.started = t;
      } else { pi.role = "follower"; if (pending?.node === PI) pending = null; }
      begin(on ? "Pi restarted." : "Pi stopped.");
      recovered = on;
    },
    /** Everything the rules predict has happened and the log agrees with it. */
    settled() {
      const { states: expected, silent } = outcome(pulled, alive);
      if (NODES.some((id) => alive[id] && nodes[id].state !== expected[id])) return false;
      const leading = currentLeader();
      const majority = NODES.some((a) => NODES.some((b) => a !== b && route(pulled, alive, a, b)));
      if (!majority) return leading === 0;
      if (!leading || pending) return false;
      return NODES.every((id) => !alive[id] || expected[id] === "isolated"
        || (inContact(nodes[id]) && nodes[id].log === nodes[leading].log && (id === leading || t - nodes[id].contact <= HEARTBEAT + 1)))
        && NODES.every((id) => shared.up[id] === (alive[id] && expected[id] !== "isolated"))
        && NODES.every((id) => !shared.up[id] || BUSES.every((bus) =>
          Boolean(shared.silent & wire(id, bus)) === silent.includes(`${id}${busName(bus)}`)));
    },
    lampMode,
    lampOn(id) { const half = LAMP_HALF[lampMode(id)]; return Boolean(half) && Math.floor(t / half) % 2 === 0; },
    /** Frames sent since the last call, for drawing. */
    takeFrames() { const sent = frames; frames = []; return sent; },
    referenceRoute,
    leader: currentLeader,
    inContact: (id) => inContact(nodes[id]),
    get nodes() { return nodes; },
    get alive() { return alive; },
    get pulled() { return pulled; },
    get time() { return t; },
    get since() { return t - changedAt; },
    get latest() { return latest; },
    get takeover() { return takeover; },
    get recovered() { return recovered; },
    get shared() { return shared; },
  };
}
