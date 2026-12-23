// Markup shared by the live demo and the static version in the page, so both match.
import { BYTE_NAMES, COMMANDS, WEIGHTS, byteMeanings, evaluate, phrase, resultText, robotDid, waitingText } from "./link.js";
import { poseAt, sceneMarkup } from "./scene.js";

export function bitLabel(byte, weight, value, flipped) {
  return `${BYTE_NAMES[byte]}, ${weight} bit: ${value}${flipped ? ", flipped" : ""}`;
}

export function panelMarkup(state, { interactive }) {
  const result = evaluate(state);
  const { bytes, asked } = result;
  const meanings = byteMeanings(bytes);
  const verdict = interactive ? null : resultText(result);

  const picker = interactive
    ? `<div class="robot-pick" role="group" aria-label="Command the Pi sends">${Object.entries(COMMANDS).map(([id, item]) => `<button type="button" class="demo-button" data-command="${id}" aria-pressed="${id === state.command}">${item.button}</button>`).join("")}</div>`
    : `<div class="robot-pick robot-pick--static">The Pi sends “${phrase(asked)}”. One bit flips on the way.</div>`;

  const rows = BYTE_NAMES.map((name, i) => {
    const cells = WEIGHTS.map((weight, column) => {
      const value = bytes[i] & weight ? 1 : 0, flipped = Boolean(state.flips[i] & weight);
      const attrs = `class="robot-bit${flipped ? " is-flipped" : ""}" data-value="${value}"`;
      return interactive
        ? `<span role="gridcell"><button type="button" ${attrs} data-byte="${i}" data-column="${column}" tabindex="${i === 2 && column === 0 ? 0 : -1}" aria-label="${bitLabel(i, weight, value, flipped)}">${value}</button></span>`
        : `<span role="cell"><span ${attrs}>${value}</span></span>`;
    }).join("");
    return `<div class="robot-row" role="row" data-row="${i}"><span class="robot-row-name" role="rowheader">${name} <b data-meaning="${i}">${meanings[i]}</b></span>${cells}</div>`;
  }).join("");

  const parity = WEIGHTS.map((weight, column) => {
    const odd = Boolean(result.check.odd & weight);
    return `<span role="${interactive ? "gridcell" : "cell"}" class="robot-parity${odd ? " is-odd" : ""}" data-parity="${column}">${odd ? "odd" : "even"}</span>`;
  }).join("");

  return `<div class="demo-panel robot-link">
    ${picker}
    <div class="robot-stage">${sceneMarkup(state.command, asked, poseAt(state.command, null, 0))}<span class="robot-gone" data-gone aria-hidden="true" hidden>Off the drawing →</span></div>
    <div class="robot-side">
      <dl class="robot-outcome"><div><dt>Pi asked</dt><dd data-asked>${phrase(asked)}</dd></div><div><dt>Robot</dt><dd data-did>${interactive ? "waiting" : robotDid(result)}</dd></div></dl>
      <p class="demo-status robot-verdict" data-verdict${interactive ? ' role="status"' : ""}${verdict ? ` data-tone="${verdict.tone}"` : ""}>${verdict ? `<strong>${verdict.title}.</strong> ${verdict.text}` : waitingText(result)}</p>
    </div>
    ${interactive ? `<div class="robot-actions demo-controls"><button type="button" class="demo-button demo-button--primary" data-send>Send message</button><button type="button" class="demo-button" data-miss>Show an error it misses</button><button type="button" class="demo-button demo-button--quiet" data-reset>Reset</button></div>` : ""}
    <div class="robot-bits">
      <p class="robot-bits-title">The message${interactive ? ". Tap a bit to flip it." : ""}</p>
      <div class="robot-grid" role="${interactive ? "grid" : "table"}" aria-label="The message’s 32 bits as they arrive">
        ${rows}
        <div class="robot-row robot-row--parity" role="row"><span class="robot-row-name" role="rowheader">1s per column</span>${parity}</div>
      </div>
    </div>
  </div>`;
}
