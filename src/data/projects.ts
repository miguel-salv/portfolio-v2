import driveByWireCover from "../assets/drive-by-wire-cover.jpg";

export interface ProjectMetric {
  text: string;
  count?: boolean;
}

export interface ProjectImage {
  jpg: string;
  webp?: string;
  alt: string;
  width: number;
  height: number;
  caption?: string;
}

export interface ProjectMeta {
  id: string;
  route: string;
  title: string;
  mapTitle: string;
  address: string;
  context: string;
  description: string;
  socialDescription: string;
  keywords: string;
  contributionNote?: string;
  hero: {
    eyebrow: string;
    lead: string;
    metrics: readonly ProjectMetric[];
    role: string;
    team: string;
    contribution: string;
    image: ProjectImage;
  };
  card: {
    eyebrow: string;
    summary: string;
    metrics: readonly ProjectMetric[];
  };
  links?: { source?: string; documentation?: string };
}

export const projectList = [
  {
    id: "impedance", route: "/project-impedance.html", title: "Automated Impedance Matcher", mapTitle: "Impedance Matcher", address: "0x1000", context: "CMU Hacker Fab",
    contributionNote: "At CMU Hacker Fab, I developed the control PCB, RF sensing integration, embedded interface, firmware, and matching control.",
    description: "A closed-loop RF matching network with coordinate descent control, stepper-driven capacitors, and a custom PCB, built for the CMU Hacker Fab sputtering chamber.",
    socialDescription: "Closed-loop RF matching network: ~1.2 VSWR at 95W forward power, built for $636.", keywords: "rf vswr matching hacker fab teensy",
    hero: { eyebrow: "4-month embedded project at CMU Hacker Fab", lead: "Our matcher turns two capacitors so a sputtering chamber’s plasma keeps absorbing RF power. In a logged run it sat still for 42 minutes, then recovered from two sudden changes in under 1.5 seconds each.", metrics: [{ text: "~1.2 VSWR", count: true }, { text: "95 W forward power", count: true }, { text: "$636 build", count: true }], role: "RF and embedded systems engineer", team: "CMU Hacker Fab project", contribution: "Control PCB, RF sensing integration, embedded interface, firmware, and matching control", image: { jpg: "/assets/projects/impedance/cover.jpg", webp: "/assets/projects/impedance/cover.webp", alt: "Open matcher enclosure with two air-variable capacitors and a coil", width: 1520, height: 1140 } },
    card: { eyebrow: "4-month embedded project at Hacker Fab", summary: "Two motors turn two capacitors to keep a sputtering chamber matched as its plasma changes. It recovered from two logged disturbances in under 1.5 seconds each.", metrics: [{ text: "~1.2 VSWR", count: true }, { text: "95 W forward power", count: true }, { text: "$636 build", count: true }] },
    links: { source: "https://github.com/hacker-fab/impedance-matcher", documentation: "https://docs.hackerfab.org/home/fab-toolkit/deposition/diy-rf-sputtering-chamber/add-ons-and-wip/automated-impedance-matching" }
  },
  {
    id: "drive-by-wire", route: "/project-drive-by-wire.html", title: "Fault-Tolerant Drive-by-Wire", mapTitle: "Fault-Tolerant Drive-by-Wire", address: "0x6000", context: "CMU 18-449",
    contributionNote: "I worked on PCB power and ground routing, qualified CAN timestamps for clock synchronization, and fixed Raft log catch-up after follower resets. Our CMU 18-449 team integrated the system and ran the bench tests.",
    description: "A three-controller drive-by-wire testbed with redundant CAN, Raft state replication, clock synchronization, and a four-layer controller PCB design.",
    socialDescription: "Three controllers, two CAN buses, and 15.5 µs maximum lamp skew over ten edges during a two-link failure bench test.",
    keywords: "18449 18-449 18-649 CAN Zephyr STM32 Raspberry Pi Raft redundancy consensus distributed embedded systems vehicle PCB",
    hero: {
      eyebrow: "Distributed embedded systems project for CMU 18-449",
      lead: "Our three controllers kept agreeing after we pulled two of their six network wires. The front and rear lamps still switched within 15.5 µs of each other, at worst over ten flashes.",
      metrics: [],
      role: "PCB and embedded firmware developer",
      team: "CMU 18-449 team project",
      contribution: "PCB power and ground routing, CAN timestamp qualification, and Raft log recovery",
      image: { jpg: driveByWireCover.src, alt: "The finished car on a lab floor, powered on, with the controller board and Raspberry Pi between its black nose and tail and two yellow lamps lit at the front", width: driveByWireCover.width, height: driveByWireCover.height, caption: "The finished car with its front lamps on." }
    },
    card: {
      eyebrow: "Distributed embedded systems project for CMU 18-449",
      summary: "Three controllers use redundant CAN to keep sharing state and stay in sync when links fail.",
      metrics: [{ text: "15.5 µs maximum lamp skew over ten measured edges" }]
    }
  },
  {
    id: "robot", route: "/project-robot.html", title: "Trash Collection Robot", mapTitle: "Trash Collection Robot", address: "0x3000", context: "CMU Build18",
    contributionNote: "On the CMU Build18 team, I led electronics and power systems, covering power delivery, motor-drive hardware, the UART protocol, and hardware-firmware integration.",
    description: "An autonomous bottle-collection robot built for CMU's Build18 competition, combining Raspberry Pi vision, Arduino motor control, a UART command protocol, and a custom 9V quad H-bridge power system.", socialDescription: "Autonomous trash-collection robot with Raspberry Pi vision, Arduino control, and custom power delivery.", keywords: "cv vision arduino raspberry pi",
    hero: { eyebrow: "2-month electrical build for CMU Build18", lead: "Our robot looks for water bottles with a camera, drives up and closes an arm around them. I led the electronics: the motor power, and the link between its two computers.", metrics: [{ text: "18 of 20 bottles detected" }, { text: "9 V motor drive" }], role: "Electronics and power systems lead", team: "CMU Build18 competition team", contribution: "Power delivery, motor-drive hardware, UART protocol, and hardware-firmware integration", image: { jpg: "/assets/projects/robot/cover.jpg", webp: "/assets/projects/robot/cover.webp", alt: "Four-wheeled robot seen from above, with a Raspberry Pi and wiring on a wooden deck and two open gripper arms at the front", width: 1820, height: 1112 } },
    card: { eyebrow: "2-month electrical build for Build18", summary: "A camera finds the bottle, a Raspberry Pi picks the move, and an Arduino runs the wheels and arm. I built the motor power and the checked link between the two.", metrics: [{ text: "Bottle detected in 18 of 20 trials" }] }
  },
  {
    id: "vehicle", route: "/project-vehicle.html", title: "Bare-Metal RTOS on STM32", mapTitle: "Bare-Metal RTOS on STM32", address: "0x2000", context: "CMU Embedded Systems",
    contributionNote: "For this CMU embedded systems course project, I developed the RTOS kernel, boot code, device drivers, carrier PCB, PID control, and system integration.",
    description: "A bare-metal STM32 operating system with a preemptive fixed-priority scheduler, ARMv7-M context switching, and register-level drivers.",
    socialDescription: "A custom STM32 RTOS with preemptive scheduling, ARMv7-M context switching, and an interactive scheduler demo.",
    keywords: "rtos stm32 scheduler pid real-time embedded vehicle arm cortex-m4",
    hero: { eyebrow: "4-month embedded project at CMU", lead: "I built a small operating system that lets one processor steady a car’s motors, report its speed and update a screen, each on its own deadline.", metrics: [{ text: "STM32 Cortex-M4" }, { text: "Preemptive scheduler" }, { text: "3 threads on the car" }], role: "Embedded systems engineer", team: "CMU embedded systems course project", contribution: "RTOS kernel, boot code, device drivers, carrier PCB, PID control, and system integration", image: { jpg: "/assets/projects/vehicle/cover.jpg", alt: "Small four-wheeled car chassis on a workbench, with a black top plate, foam bumper and loose motor cables, before its circuit boards were fitted", width: 1600, height: 1112 } },
    card: { eyebrow: "4-month embedded project at CMU", summary: "A small real-time operating system, from startup code to scheduler and drivers, running the motors, telemetry and screen of a model car.", metrics: [{ text: "STM32 Cortex-M4" }, { text: "Preemptive scheduler" }] }
  },
  {
    id: "companion", route: "/project-companion.html", title: "Kirby Companion", mapTitle: "Kirby Companion", address: "0x4000", context: "Personal Project",
    description: "An ESP32-S3 touchscreen clock in a 3D-printed Kirby case, with weather, an alarm, a timer, a small game and sound.", socialDescription: "ESP32-S3 smart display with touch UI, I2S audio, and a custom 3D-printed enclosure, built in two weeks.", keywords: "esp32 display touch smart",
    hero: { eyebrow: "Personal project, built in two weeks", lead: "A touchscreen desk clock in a 3D-printed Kirby. I designed the case, wired the electronics, and wrote the interface and firmware.", metrics: [], role: "Product designer and embedded developer", team: "Independent build", contribution: "Enclosure CAD, electronics integration, touch UI, firmware, networking, and audio", image: { jpg: "/assets/projects/companion/cover.jpg", alt: "Pink square Kirby desk clock with paper eyes, a screen for a mouth, a speaker in its side and red feet", width: 1600, height: 1075 } },
    card: { eyebrow: "Personal project, built in two weeks", summary: "A touchscreen desk clock in a 3D-printed Kirby case. It shows the weather, runs alarms and timers, and has a small game.", metrics: [{ text: "2-inch touch display" }, { text: "MAX98357 audio" }, { text: "3D-printed shell" }] }
  },
  {
    id: "keychain", route: "/project-keychain.html", title: "Kirby LED Keychain", mapTitle: "Kirby LED Keychain", address: "0x5000", context: "Personal Project",
    description: "A battery-powered LED chaser keychain on a custom Kirby-shaped PCB with exposed HASL art, 555 timer sequencing, and automatic shutoff. No microcontroller required.", socialDescription: "LED chaser with analog timing and discrete logic on a Kirby-shaped PCB, with custom HASL art and coin-cell auto-shutoff.", keywords: "555 pcb analog discrete logic led chaser",
    hero: { eyebrow: "3-week personal discrete-logic build", lead: "I designed a Kirby-shaped keychain that runs a light show at the press of a button, then turns itself off. It has a 555 timer and two counters, and no code.", metrics: [{ text: "No microcontroller" }, { text: "Turns itself off after 54 pulses" }, { text: "Custom PCB art" }], role: "Circuit and PCB designer", team: "Independent build", contribution: "Analog timing, discrete sequencing, auto-shutoff circuit, schematic, PCB layout, artwork, and fabrication", image: { jpg: "/assets/projects/keychain/cover.jpg", webp: "/assets/projects/keychain/cover.webp", alt: "Front of the Kirby LED keychain: a purple Kirby sitting on a silver star, with five round LED windows", width: 1254, height: 1254 } },
    card: { eyebrow: "3-week personal discrete-logic build", summary: "A Kirby-shaped circuit board that chases five LEDs and then cuts its own power, using a 555 timer and two counters.", metrics: [{ text: "No microcontroller" }, { text: "Auto-shutoff" }, { text: "Custom PCB art" }] }
  }
] as const satisfies readonly ProjectMeta[];

export type ProjectKey = (typeof projectList)[number]["id"];

export const projects = Object.fromEntries(
  projectList.map((project) => [project.id, project])
) as unknown as Record<ProjectKey, ProjectMeta>;

export function nextProject(project: ProjectMeta) {
  const index = projectList.findIndex((entry) => entry.id === project.id);
  return projectList[(index + 1) % projectList.length];
}
