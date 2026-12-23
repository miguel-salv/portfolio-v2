// Which controllers can still talk, given the wires that are out. No DOM, no time.
// Bench names: 1 is the cockpit Pi, 2 the front STM32, 3 the rear STM32.
// Bus 0 is CAN A, bus 1 is CAN B. A wire is one controller's jumper to one bus.
export const PI = 1;
export const FRONT = 2;
export const REAR = 3;
export const NODES = [PI, FRONT, REAR];
export const BUSES = [0, 1];
export const NAMES = { [PI]: "Pi", [FRONT]: "Front", [REAR]: "Rear" };
export const ALL_ALIVE = { [PI]: true, [FRONT]: true, [REAR]: true };

export const wire = (node, bus) => 1 << ((node - 1) * 2 + bus);
export const busName = (bus) => (bus === 0 ? "A" : "B");
export const wireName = (node, bus) => `${NAMES[node]} ${busName(bus)}`;

export function onBus(pulled, alive, node, bus) {
  return Boolean(alive[node]) && !(pulled & wire(node, bus));
}

/** Buses two controllers are both on. */
export function sharedBuses(pulled, alive, a, b) {
  return BUSES.filter((bus) => onBus(pulled, alive, a, bus) && onBus(pulled, alive, b, bus));
}

/** The one controller that forwards what `origin` sends on `fromBus`: the lowest-numbered
    controller on both buses, and only when somebody can be reached no other way. */
export function relayer(pulled, alive, origin, fromBus) {
  const toBus = 1 - fromBus;
  if (!onBus(pulled, alive, origin, fromBus) || onBus(pulled, alive, origin, toBus)) return 0;
  const needed = NODES.some((node) => node !== origin
    && onBus(pulled, alive, node, toBus) && !onBus(pulled, alive, node, fromBus));
  if (!needed) return 0;
  return NODES.find((node) => node !== origin
    && onBus(pulled, alive, node, fromBus) && onBus(pulled, alive, node, toBus)) ?? 0;
}

/** How a frame gets from one controller to another, or null if it cannot. */
export function route(pulled, alive, from, to) {
  const shared = sharedBuses(pulled, alive, from, to);
  if (shared.length) return { bus: shared[0], relay: 0 };
  for (const bus of BUSES) {
    const relay = relayer(pulled, alive, from, bus);
    if (relay && relay !== to && onBus(pulled, alive, to, 1 - bus)) return { bus, relay };
  }
  return null;
}

/** Where every controller ends up once the fault has been noticed. */
export function outcome(pulled, alive = ALL_ALIVE) {
  const states = {};
  const silent = [];
  const cutOff = NODES.filter((node) => alive[node]
    && !NODES.some((other) => other !== node && sharedBuses(pulled, alive, node, other).length));
  for (const node of NODES) {
    if (!alive[node]) { states[node] = "stopped"; continue; }
    const missing = NODES.some((other) => other !== node && (!alive[other] || cutOff.includes(other)));
    states[node] = cutOff.includes(node) ? "isolated" : missing ? "error" : "normal";
    for (const bus of BUSES) {
      const heard = onBus(pulled, alive, node, bus)
        && NODES.some((other) => other !== node && onBus(pulled, alive, other, bus));
      if (!heard) silent.push(`${node}${busName(bus)}`);
    }
  }
  return { states, silent };
}
