import type { Config } from 'tailwindcss';
import { tailwindPreset } from './components/site-theme/web/index.ts';

// Colours, fonts, radii and shadows come from the theme's CSS variables, so one build serves whichever theme is installed.
const config: Config = {
  presets: [tailwindPreset() as Config],
  content: ['./src/**/*.{ts,tsx}'],
};

export default config;
