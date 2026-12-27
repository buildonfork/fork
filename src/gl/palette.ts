/** Every color of the 3D scenes. Screen colors, 0 to 1. The page must be the same as --page in globals.css, or you see a box around the canvas. */
const hex = (h: number) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255] as const;
export const COLOR = {
  /** the page, and the empty room */ page: hex(0x1c1c1b),
  /** code on the walls, engraved lines */ cream: hex(0xeceae2),
  /** what is yours or has just changed, and the moon */ moon: hex(0xf6f1e3),
  /** text on a cream block */ ink: hex(0x1c1c1b),
  /** a layer in the moment it is pressed from code */ paper: hex(0xcfccc0),
  /** the shaded wall inside a cut letter that shines */ cut: hex(0x6b675b),
  /** names that are not yours: quieter than the moon */ quiet: hex(0xb4b1a6),
} as const;
