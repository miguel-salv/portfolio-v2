// The Pi to Arduino message, with no DOM. The four example messages come from
// the project's protocol table; everything here is worked out from their bytes.

export const START = 0xaa;
export const BYTE_NAMES = ["Start", "Command", "Argument", "Checksum"];
export const WEIGHTS = [128, 64, 32, 16, 8, 4, 2, 1];

export const COMMANDS = {
  turn: { code: 0x01, argument: 0x0e, button: "Turn 14°" },
  drive: { code: 0x02, argument: 0x0c, button: "Drive 12 in" },
  arm: { code: 0x03, argument: 0x01, button: "Close arm" },
  stop: { code: 0x00, argument: 0x00, button: "Stop" },
};

// One pair of flips per command that the checksum cannot see: the same bit in two bytes.
export const MISSES = {
  turn: [0, 0, 0x40, 0x40], // 14 degrees reads as 78
  drive: [0, 0, 0x80, 0x80], // 12 in reads as 140
  arm: [0, 0x01, 0, 0x01], // close arm reads as drive 1 in
  stop: [0, 0x02, 0x02, 0], // stop reads as drive 2 in
};

export const OPENING = { command: "drive", flips: [0, 0, 0x80, 0] };

export const hex = (n) => n.toString(16).toUpperCase().padStart(2, "0");
export const xor = (bytes) => bytes.reduce((sum, byte) => sum ^ byte, 0);
export const countBits = (bytes) => bytes.reduce((n, byte) => n + byte.toString(2).replaceAll("0", "").length, 0);

export function frame(command) {
  const { code, argument } = COMMANDS[command];
  return [START, code, argument, xor([START, code, argument])];
}

export const applyFlips = (bytes, flips) => bytes.map((byte, i) => byte ^ flips[i]);

// The last byte should equal the XOR of the first three. That is the same as
// every column of bits holding an even number of 1s, so `odd` marks the bad columns.
export function check(bytes) {
  const odd = xor(bytes);
  return { startOk: bytes[0] === START, odd, ok: bytes[0] === START && odd === 0 };
}

// Only the meanings in the table are decoded. Anything else is "unknown".
// A turn's argument is read as a signed byte, which is this demo's assumption.
export function decode([, code, argument]) {
  if (code === 0x01) return { kind: "turn", value: argument > 127 ? argument - 256 : argument };
  if (code === 0x02) return { kind: "drive", value: argument };
  if (code === 0x03 && argument === 0x01) return { kind: "arm", value: 1 };
  if (code === 0x00 && argument === 0x00) return { kind: "stop", value: 0 };
  return { kind: "unknown", value: 0 };
}

const degrees = (n) => `${n < 0 ? "−" : ""}${Math.abs(n)}°`;

export function phrase({ kind, value }) {
  if (kind === "turn") return `turn ${degrees(value)}`;
  if (kind === "drive") return `drive ${value} in`;
  if (kind === "arm") return "close arm";
  if (kind === "stop") return "stop";
  return "not a known command";
}

// Short meanings for the command and argument rows.
export function byteMeanings(bytes) {
  const { kind, value } = decode(bytes);
  const command = { 0: "stop", 1: "turn", 2: "drive", 3: "arm" }[bytes[1]] ?? "unknown";
  const argument = kind === "turn" ? degrees(value) : kind === "drive" ? `${value} in` : kind === "arm" ? "close" : kind === "stop" ? "none" : "unknown";
  return ["", command, argument, ""];
}

export function evaluate({ command, flips }) {
  const sent = frame(command);
  const bytes = applyFlips(sent, flips);
  const result = check(bytes);
  const asked = decode(sent), read = decode(bytes);
  const flipped = countBits(flips);
  let outcome = "refused";
  if (result.ok) outcome = flipped === 0 ? "accepted" : read.kind === "unknown" ? "unknown" : "missed";
  // What the robot does. Nothing moves on a refusal or an unknown command.
  const action = outcome === "accepted" || outcome === "missed" ? read : null;
  return { sent, bytes, check: result, asked, read, flipped, outcome, action };
}

const did = {
  turn: (v) => `turned ${degrees(v)}`,
  drive: (v) => `drove ${v} in`,
  arm: () => "closed its arm",
  stop: () => "stopped",
};
export const robotDid = (result) => (result.action ? did[result.action.kind](result.action.value) : "stayed put");

export function waitingText(result) {
  if (result.flipped === 0) return "No bits are wrong. Send it, or tap a bit to flip it first.";
  const bits = result.flipped === 1 ? "One bit is wrong" : `${result.flipped} bits are wrong`;
  if (!result.check.startOk) return `${bits}, and one is in the start byte.`;
  if (result.check.odd === 0) return `${bits}, yet every column is still even. Send it.`;
  if (result.read.kind === "unknown") return `${bits}. The message is no longer a known command.`;
  if (phrase(result.read) === phrase(result.asked)) return `${bits}. The checksum no longer matches the command.`;
  return `${bits}. The message now reads “${phrase(result.read)}”. Send it.`;
}

export function resultText(result) {
  const { outcome, read, asked } = result;
  if (outcome === "accepted") return { tone: "ok", title: "Accepted", text: "Every column is even, so the Arduino acts on the message." };
  if (outcome === "missed") return { tone: "warning", title: "Accepted, and wrong", text: `The errors cancel out, so every column is even and the check passes. The Arduino obeys “${phrase(read)}”.` };
  if (outcome === "unknown") return { tone: "warning", title: "Passed, but meaningless", text: "The errors cancel out, so the check passes. The result isn’t a known command, so nothing happens." };
  if (!result.check.startOk) return { tone: "error", title: "Refused", text: "The start byte is wrong, so the Arduino never sees a message begin." };
  const columns = countBits([result.check.odd]);
  const where = columns === 1 ? "One column is odd" : `${columns} columns are odd`;
  const averted = read.kind === "unknown" || phrase(read) === phrase(asked) ? "" : ` Without the check, the robot would obey “${phrase(read)}”.`;
  return { tone: "error", title: "Refused", text: `${where}, so the message changed on the way.${averted}` };
}
