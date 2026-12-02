import type { Config } from 'tailwindcss';
import { tailwindPreset } from './components/theme/web/index.ts';

// Colours, fonts, type sizes, radii and shadows come from the look's CSS variables, so one build serves whichever look is installed.
const config: Config = {
  presets: [tailwindPreset() as Config],
  content: ['./src/**/*.{ts,tsx}'],
};

export default config;
