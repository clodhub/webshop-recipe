// How an application uses the installed look (components/<slot>/), whichever look fills the slot.
import { cssVariables, fontFaceRules, renderCss, resolveTokens, tailwindPreset, tokenFile, tokens } from "../implementation/web/index.ts";

// tailwind.config.ts: the preset reads CSS variables, so one build serves whichever look is installed.
export const tailwindConfig = { presets: [tailwindPreset()], content: ["./src/**/*.{ts,tsx}"] };

// The root layout puts this in <head>: the installed look's variables, with the compact sizes below 600px.
export function themeStylesheet(): string {
  return renderCss(tokens());
}

// Also in <head>: the look's @font-face rules, the files served from `base` (the build copies fontFiles(tokens(), "web") there).
export function fontStylesheet(base = "/"): string {
  return fontFaceRules(tokens(), base);
}

// An owner's preview of another primary colour on one element, instead of the whole page; null keeps the look's own.
export function previewStyle(primaryColour: string | null): Record<string, string> {
  return cssVariables(resolveTokens(tokenFile(), { primaryColour }));
}
