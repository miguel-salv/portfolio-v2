import type { ProjectKey } from "./projects";
import { impedance } from "./chapters/impedance";
import { driveByWire } from "./chapters/drive-by-wire";
import { vehicle } from "./chapters/vehicle";
import { robot } from "./chapters/robot";
import { companion } from "./chapters/companion";
import { keychain } from "./chapters/keychain";

export const projectChapters: Record<ProjectKey, readonly { id: string; title: string }[]> = {
  impedance,
  "drive-by-wire": driveByWire,
  vehicle,
  robot,
  companion,
  keychain,
};
