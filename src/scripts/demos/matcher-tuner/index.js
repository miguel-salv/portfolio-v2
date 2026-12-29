// The homepage's tuner, on the matcher page.
import { init } from "../../instrument.js";

export function mount(frame) {
  frame.append(document.getElementById("matcher-tuner-panel").content.cloneNode(true));
  const tuner = init(frame.querySelector(".instrument"));
  if (!tuner) throw new Error("The tuner panel is incomplete");
  tuner.enable3D();
  return { pause: tuner.pause, resume: tuner.resume, destroy: tuner.dispose };
}
