// The text of public/resume/miguel-salvacion-resume.pdf, shown on phones, where the
// PDF page is too small to read. tests/resume-text.test.mjs fails if the two differ.
export interface ResumeEntry {
  title: string;
  /** What follows the title in the PDF, after the bar. */
  focus: string;
  dates: string;
  place?: string;
  location?: string;
  points: string[];
}

export const education = {
  school: "Carnegie Mellon University",
  location: "Pittsburgh, PA",
  degree: "B.S. and M.S. in Electrical and Computer Engineering — GPA: 3.81/4.00 — Dean’s List",
  dates: "May 2027",
  leadership: "Filipino Student Association Treasurer – Managed $9,000 budget for 150+ member organization",
};

export const skills: [string, string][] = [
  ["Languages", "C/C++, ARM Assembly (ARMv7-M Thumb-2), Python, SystemVerilog, MATLAB"],
  ["Protocols & Interfaces", "CAN, I2C, SPI, UART, PWM, ADC, DMA"],
  ["Embedded & RTOS", "Zephyr RTOS, STM32 (Cortex-M4), Teensy 4.1, Linux, GDB, OpenOCD, JTAG"],
  ["Hardware & EDA", "KiCad, Cadence Virtuoso, Vivado, FPGA, SolidWorks, Autodesk Fusion, PCB Design"],
];

export const experience: ResumeEntry[] = [
  {
    title: "Hardware Systems Engineering Intern",
    focus: "eDrive Units, Diagnostics",
    dates: "Summer 2025 & 2026",
    place: "Ford Motor Company",
    location: "Detroit, MI",
    points: [
      "Resolved a 5.8 V drop across an EV control unit via schematic review, identifying elevated temperatures and undersized wiring as root causes and specifying upgraded wire gauges and routing changes.",
      "Analyzed field warranty data and hardware teardowns across production EV platforms, isolating a mechanical park-lock mechanism fault and presenting an 8D root-cause analysis for engineering leadership.",
      "Authored secondary electric drive unit teardown and service procedures, establishing a modular eMotor sub-assembly repair path to eliminate full-unit replacements in the field.",
    ],
  },
  {
    title: "Embedded Systems Researcher",
    focus: "Semiconductor Fab, RF Hardware",
    dates: "Jan 2026 – Present",
    place: "CMU Hacker Fab",
    location: "Pittsburgh, PA",
    points: [
      "Designed and built an open-source, automated RF impedance matching network for $636 (80%+ cost reduction over commercial units), eliminating manual tuning during thin-film depositions.",
      "Achieved a 1.2 VSWR at 95–100 W and sustained a stable plasma for 60+ minutes by implementing real-time coordinate descent on a Teensy 4.1 driving variable capacitors.",
      "Designed a custom control PCB in KiCad and verified SWR sensing and power-protection circuits in ngspice, ensuring ADC inputs never exceeded the 3.3 V rail across parasitic and component corner runs.",
    ],
  },
  {
    title: "Head Teaching Assistant",
    focus: "RTOS, Firmware, ARM Architecture",
    dates: "Jan 2026 – Present",
    place: "CMU 18-349: Introduction to Embedded Systems",
    location: "Pittsburgh, PA",
    points: [
      "Managed 10 TAs and mentored 60+ students debugging custom preemptive RTOS kernels, resolving PendSV context-switch faults, RMS bugs, and HLP priority-inversion edge cases using GDB and OpenOCD over JTAG.",
      "Guided bare-metal driver development on STM32 Cortex-M4 targets, covering direct MMIO register configuration, interrupt-driven serial buses (UART/SPI/I2C), and hardware PWM timers.",
      "Conducted schematic and layout reviews for student 2-layer PCBs, assisting hardware-software integration for closed-loop PID motor control and encoder feedback.",
    ],
  },
];

export const resumeProjects: ResumeEntry[] = [
  {
    title: "Distributed Drive-by-Wire System",
    focus: "C, Zephyr RTOS, STM32, Raspberry Pi, CAN",
    dates: "Aug 2026 – Present",
    points: [
      "Developed a three-node steering and drivetrain control system using STM32 microcontrollers, Zephyr RTOS, and a Raspberry Pi cockpit over dual redundant CAN buses.",
      "Implemented message freshness and relay logic for redundant CAN communication; tested the relay fix over two 180-second runs with no CAN error frames.",
      "Designed a four-layer PCB with two STM32 zones, six CAN interfaces, power conversion, and current sensing.",
    ],
  },
  {
    title: "Custom RTOS & Vehicle Control",
    focus: "ARM Assembly, C, RMS, Fusion 360",
    dates: "Aug 2025 – Dec 2025",
    points: [
      "Built a preemptive real-time kernel for STM32 in C and ARM Assembly, featuring PendSV context switching, newlib SVC syscalls, and Highest Locker Protocol mutexes.",
      "Implemented Rate-Monotonic Scheduling to ensure zero deadline misses across concurrent closed-loop PID speed control, UART telemetry, and I2C LCD tasks.",
      "Designed a 2-layer PCB in Fusion and wrote bare-metal drivers for quadrature decoding, PWM, UART, and I2C.",
    ],
  },
];
