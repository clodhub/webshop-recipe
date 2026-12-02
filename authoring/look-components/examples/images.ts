// The package's example images: the look on a shop's home page (header, service cards, buttons, status labels) and a sheet of
// its colours, type scale, corners and shadows. Every style reads the look's CSS variables, as pages built with the Tailwind
// preset do, and the fonts load from theme-fonts/ beside the page, where authoring/render_images.mjs copies them.
// Rendered to images/ by authoring/render_images.mjs in headless Chrome.
import { fontFaceRules, renderCss, tokens as installed } from "../implementation/web/index.ts";
import type { Tokens, TypeStepName } from "../implementation/web/index.ts";

export type Scene = { name: string; caption: string; width: number; height: number; html: () => string };

const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
const STEPS: TypeStepName[] = ["display", "title", "heading", "subheading", "label", "bodyLarge", "body", "bodySmall", "caption"];
const ROLES = ["surface.base", "surface.default", "surface.raised", "text.primary", "text.secondary", "text.muted", "action.primary",
  "action.onPrimary", "action.primaryHover", "action.primaryPressed", "border.default", "status.success", "status.warning", "status.error", "status.info"];
const variable = (path: string) => `--colour-${kebab(path.replace(".", "-"))}`;
const value = (tokens: Tokens, path: string) => {
  const [group, role] = path.split(".");
  return (tokens.colour as unknown as Record<string, Record<string, string>>)[group][role];
};

function styles(tokens: Tokens): string {
  const steps = STEPS.map((step) => `.type-${kebab(step)} { font-family: var(--type-${kebab(step)}-family); font-size: var(--type-${kebab(step)}-size); `
    + `line-height: var(--type-${kebab(step)}-line-height); font-weight: var(--type-${kebab(step)}-weight); letter-spacing: var(--type-${kebab(step)}-letter-spacing); }`).join("\n");
  return `${fontFaceRules(tokens, "./")}${renderCss(tokens)}${steps}
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; overflow: hidden; }
body { background: var(--colour-surface-base); color: var(--colour-text-secondary); font-family: var(--font-body); font-size: 16px; line-height: 1.6; -webkit-font-smoothing: antialiased; }
h1, h2, h3, h4 { margin: 0; color: var(--colour-text-primary); }
p { margin: 0; }
.header { display: flex; align-items: center; gap: 32px; padding: 18px 56px; background: rgb(var(--colour-surface-base-rgb) / 0.9); border-bottom: 1px solid var(--colour-border-default); }
.brand { font-family: var(--font-heading); font-size: 1.5rem; font-weight: 700; color: var(--colour-action-primary); }
.nav { display: flex; gap: 28px; margin-left: auto; font-size: 0.875rem; color: var(--colour-text-muted); }
.nav .current { color: var(--colour-text-primary); }
.languages { font-size: 0.75rem; letter-spacing: 0.05em; color: var(--colour-text-muted); border: 1px solid var(--colour-border-default); border-radius: var(--radius-pill); padding: 4px 12px; }
.button { display: inline-flex; align-items: center; justify-content: center; border: 1px solid transparent; border-radius: var(--radius-control); padding: 10px 20px; font-size: 1rem; font-weight: 500; line-height: 1.4; }
.small { padding: 6px 14px; font-size: 0.875rem; }
.primary { background: var(--colour-action-primary); color: var(--colour-action-on-primary); }
.hover { background: var(--colour-action-primary-hover); color: var(--colour-action-on-primary); }
.pressed { background: var(--colour-action-primary-pressed); color: var(--colour-action-on-primary); }
.secondary { border-color: var(--colour-action-primary); color: var(--colour-action-primary); }
.ghost { color: var(--colour-action-primary); }
.ghost-hover { color: var(--colour-action-primary-hover); text-decoration: underline; }
.disabled { opacity: 0.5; border-color: var(--colour-border-default); color: var(--colour-text-muted); }
.chip { display: inline-block; border-radius: var(--radius-pill); padding: 3px 12px; font-size: 0.75rem; font-weight: 600; background: var(--colour-surface-default); border: 1px solid var(--colour-border-default); }
${["success", "warning", "error", "info"].map((name) => `.${name} { color: var(--colour-status-${name}); }`).join("\n")}
.card { background: var(--colour-surface-default); border: 1px solid var(--colour-border-default); border-radius: var(--radius-panel); box-shadow: var(--shadow-floating); }
.muted { color: var(--colour-text-muted); }
`;
}

const page = (tokens: Tokens, body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${tokens.name}</title><style>${styles(tokens)}</style></head><body>${body}</body></html>`;

// The recipe's placeholder content: Example Shop and its example services.
const services = [
  { name: "Example service 1", text: "Lorem ipsum dolor sit amet, consectetur adipiscing elit.", options: [["30 min", "\u20ac30"], ["60 min", "\u20ac50"]] },
  { name: "Example service 2", text: "Sed do eiusmod tempor incididunt ut labore et dolore.", options: [["60 min", "\u20ac60"]] },
  { name: "Example service 3", text: "Ut enim ad minim veniam, quis nostrud exercitation.", options: [["90 min", "\u20ac90"]] },
];

function storefront(tokens: Tokens): string {
  const cards = services.map((service) => `
    <div class="card" style="padding: 28px; display: flex; flex-direction: column; gap: 14px;">
      <h3 class="type-label">${service.name}</h3>
      <p class="type-body-small muted">${service.text}</p>
      <div style="display: flex; flex-direction: column; gap: 6px; border-top: 1px solid var(--colour-border-default); padding-top: 14px;">
        ${service.options.map(([time, price]) => `<div style="display: flex; justify-content: space-between;"><span class="type-body-small">${time}</span><span style="color: var(--colour-action-primary); font-weight: 600;">${price}</span></div>`).join("")}
      </div>
      <div style="margin-top: auto;"><span class="button small primary">Book</span></div>
    </div>`).join("");
  return page(tokens, `
    <div class="header">
      <span class="brand">Example Shop</span>
      <nav class="nav"><span class="current">Services</span><span>Gift cards</span><span>Promotions</span><span>About</span></nav>
      <span class="languages">EN \u00b7 ES</span>
      <span class="button small primary">Book now</span>
    </div>
    <div style="padding: 44px 56px 28px; display: flex; flex-direction: column; gap: 18px; max-width: 900px;">
      <span class="chip info" style="align-self: flex-start;">New: evening appointments</span>
      <h1 class="type-display">Lorem ipsum dolor</h1>
      <p class="type-body-large muted">Sit amet, consectetur adipiscing elit, sed do eiusmod tempor at Example Shop.</p>
    </div>
    <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; padding: 0 56px;">${cards}</div>
    <div style="display: flex; align-items: center; gap: 16px; padding: 28px 56px 0;">
      <span class="button primary">Book now</span>
      <span class="button hover">Book now (hover)</span>
      <span class="button secondary">Buy a gift card</span>
      <span class="button ghost-hover">See all services</span>
      <span class="button disabled">Fully booked</span>
      <span style="margin-left: auto; display: flex; gap: 10px;"><span class="chip success">Confirmed</span><span class="chip warning">2 places left</span><span class="chip error">Payment failed</span></span>
    </div>
    <div style="margin: 28px 56px 0; padding: 22px 28px; display: flex; align-items: center; gap: 24px; background: var(--colour-surface-raised); border: 1px solid var(--colour-action-primary); border-radius: var(--radius-panel);">
      <h3 class="type-subheading">Gift cards</h3>
      <p class="type-body muted">From \u20ac30, sent by email in minutes, for any service.</p>
      <span class="button secondary" style="margin-left: auto;">Choose a gift card</span>
    </div>`);
}

function palette(tokens: Tokens): string {
  const swatches = ROLES.map((path) => `
    <div style="display: flex; flex-direction: column; gap: 6px;">
      <div style="height: 54px; border-radius: var(--radius-tag); background: var(${variable(path)}); border: 1px solid var(--colour-border-default);"></div>
      <span class="type-caption" style="color: var(--colour-text-primary);">${path}</span>
      <span class="type-caption muted">${value(tokens, path)}</span>
    </div>`).join("");
  const scale = STEPS.map((step) => `<div style="display: flex; align-items: baseline; gap: 18px;"><span class="type-caption muted" style="width: 84px;">${step}</span><span class="type-${kebab(step)}" style="color: var(--colour-text-primary); white-space: nowrap;">${step === "display" ? "Example Shop" : "Lorem ipsum dolor"}</span></div>`).join("");
  const corners = (["tag", "control", "panel", "pill"] as const).map((name) => `<div style="display: flex; flex-direction: column; align-items: center; gap: 6px;"><div style="width: 64px; height: 64px; background: var(--colour-surface-raised); border: 2px solid var(--colour-action-primary); border-radius: var(--radius-${name});"></div><span class="type-caption muted">${name}</span></div>`).join("");
  const shadows = (["raised", "floating", "overlay"] as const).map((name) => `<div style="display: flex; flex-direction: column; align-items: center; gap: 8px;"><div style="width: 96px; height: 64px; background: var(--colour-surface-default); border-radius: var(--radius-control); box-shadow: var(--shadow-${name});"></div><span class="type-caption muted">${name}</span></div>`).join("");
  return page(tokens, `
    <div style="padding: 36px 48px; display: flex; flex-direction: column; gap: 24px;">
      <div style="display: flex; align-items: baseline; gap: 16px;"><h2 class="type-heading">The ${tokens.name} look</h2><span class="muted type-body-small">${tokens.scheme} \u00b7 ${tokens.font.heading[0]} and ${tokens.font.body[0]}</span></div>
      <div style="display: grid; grid-template-columns: repeat(8, 1fr); gap: 14px;">${swatches}</div>
      <div style="display: grid; grid-template-columns: 1.4fr 1fr; gap: 32px;">
        <div class="card" style="padding: 20px 24px; display: flex; flex-direction: column; gap: 2px;">${scale}</div>
        <div style="display: flex; flex-direction: column; gap: 26px;">
          <div style="display: flex; gap: 22px;">${corners}</div>
          <div style="display: flex; gap: 28px; padding: 6px;">${shadows}</div>
          <div style="display: flex; gap: 12px;"><span class="button primary">Primary</span><span class="button hover">Hover</span><span class="button pressed">Pressed</span><span class="button secondary">Outline</span></div>
        </div>
      </div>
    </div>`);
}

const tokens = installed();
export const scenes: Scene[] = [
  { name: `${tokens.name}-storefront`, caption: `The ${tokens.name} look on a shop's home page: header, service cards, buttons with their hover colour, and status labels`,
    width: 1280, height: 800, html: () => storefront(tokens) },
  { name: `${tokens.name}-palette`, caption: `The ${tokens.name} look's colours, type scale, corners, shadows, and its primary, hover and pressed buttons`,
    width: 1280, height: 740, html: () => palette(tokens) },
];
