export const site = {
  name: "Miguel Salvacion",
  email: "msalvacion@cmu.edu",
  description: "Embedded systems portfolio: EV hardware, firmware, PCB design, and RF automation.",
  portrait: "/assets/portrait.jpg",
  socialImage: "/assets/social-card.jpg",
  socialImageAlt: "Miguel’s impedance matcher on a workbench, its cable feeding a glowing plasma chamber. The bench reads: My machine keeps this lit.",
  navigation: [
    { label: "About", href: "/#about" },
    { label: "Projects", href: "/#project-matcher" },
    { label: "Career", href: "/#career" },
    { label: "Resume", href: "/resume/" },
    { label: "Contact", href: "/#contact" }
  ]
} as const;
