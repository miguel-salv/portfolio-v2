// The demo's HTML. The page renders the same markup for its static version.
import { BUSES, FRONT, NODES, PI, REAR, busName, wireName, NAMES } from "./topology.js";

const COLUMNS = [FRONT, PI, REAR]; // front to back, as on the car
const PART = { [FRONT]: "STM32, steering", [PI]: "Raspberry Pi", [REAR]: "STM32, motor" };

const jumper = (node, bus) => `
  <div class="dbw-wire dbw-wire--${busName(bus).toLowerCase()}" data-wire="${node}${busName(bus)}">
    <button type="button" class="dbw-pull" data-node="${node}" data-bus="${bus}" aria-pressed="false" aria-label="Pull ${wireName(node, bus)}">
      <svg viewBox="0 0 44 44" aria-hidden="true"><path class="dbw-socket" d="M13 5h18v13H13z"/><g class="dbw-plug"><path class="dbw-pins" d="M18 24v-6m8 6v-6"/><path d="M13 23h18v14H13z"/></g></svg>
      <span><span class="dbw-pull-node">${NAMES[node]} </span>${busName(bus)}</span>
    </button>
  </div>`;

const card = (node) => `
  <div class="dbw-card" data-card="${node}">
    <p class="dbw-name"><strong>${node === PI ? "Cockpit Pi" : NAMES[node]}</strong><span>${PART[node]}</span></p>
    ${node === PI ? "" : `<span class="dbw-lamp" data-lamp="${node}" aria-hidden="true"></span>`}
    <p class="dbw-role" data-role>Follower</p>
    <p class="dbw-state" data-state>Normal</p>
    <div class="dbw-line"><span class="dbw-wait" aria-hidden="true"><i></i></span><span data-line></span></div>
    ${node === PI ? `<button type="button" class="demo-button dbw-pi" data-pi>Stop Pi</button>` : ""}
  </div>`;

export const network = () => `
  <div class="dbw-net" data-net>
    <p class="dbw-bus dbw-bus--a"><span>CAN A</span><span class="dbw-clock" data-clock></span></p>
    <div class="dbw-rail dbw-rail--a"><i data-rail="0"></i></div>
    <div class="dbw-columns">
      ${COLUMNS.map((node) => `<div class="dbw-column" role="group" aria-label="${node === PI ? "Cockpit Pi" : NAMES[node]}">${jumper(node, BUSES[0])}${card(node)}${jumper(node, BUSES[1])}</div>`).join("")}
    </div>
    <div class="dbw-rail dbw-rail--b"><i data-rail="1"></i></div>
    <p class="dbw-bus dbw-bus--b"><span>CAN B</span></p>
    <div class="dbw-dots" data-dots aria-hidden="true"></div>
  </div>`;

export const demo = () => `
  <div class="dbw-bar demo-controls">
    <button type="button" class="demo-button demo-button--primary" data-test="wires">Pull two wires</button>
    <button type="button" class="demo-button demo-button--quiet" data-reset>Reset</button>
    <button type="button" class="dbw-pause" data-pause aria-label="Pause"><svg viewBox="0 0 20 20" aria-hidden="true"><path class="dbw-icon-pause" d="M7 5v10m6-10v10"/><path class="dbw-icon-play" d="m7 5 8 5-8 5Z"/></svg></button>
  </div>
  <div class="dbw-status" role="status"><p class="dbw-headline" data-headline></p><p class="dbw-detail" data-detail></p></div>
  ${network()}
  <p class="sr-only" data-summary></p>
  <div class="dbw-bench" data-bench hidden></div>`;
