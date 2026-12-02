// The web views of the reference: cssVariables, applyTokens, the font stacks and the Tailwind preset, as README 1.14 and
// theme.json state them.
import { GENERIC, ROLES, STEPS, get, over, parse } from "./reference.mjs";

const kebab = (name) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

// A font stack as CSS: every name in double quotes except generic families and keywords that start with a hyphen, such as
// -apple-system, which quoting would turn into family names.
export const fontStack = (names) => names.map((name) => (GENERIC.includes(name) || /^-[A-Za-z][A-Za-z0-9-]*$/.test(name) ? name : `"${name}"`)).join(", ");

export function cssVariables(tokens) {
  const vars = {};
  const base = parse(tokens.colour.surface.base);
  const colour = (name, value) => {
    const drawn = over(value, base);
    vars[`--colour-${name}`] = value;
    vars[`--colour-${name}-rgb`] = `${drawn.r} ${drawn.g} ${drawn.b}`;
  };
  for (const path of ROLES) colour(kebab(path.replace(".", "-")), get(tokens.colour, path));
  for (const [name, value] of Object.entries(tokens.colour.extra)) colour(`extra-${kebab(name)}`, value);
  vars["--font-heading"] = fontStack(tokens.font.heading);
  vars["--font-body"] = fontStack(tokens.font.body);
  for (const step of STEPS) {
    const t = tokens.type[step], name = `--type-${kebab(step)}`;
    Object.assign(vars, {
      [`${name}-family`]: `var(--font-${t.family})`, [`${name}-weight`]: `${t.weight}`, [`${name}-line-height`]: `${t.lineHeight}`,
      [`${name}-letter-spacing`]: `${t.letterSpacing}px`, [`${name}-size-regular`]: `${t.size}rem`, [`${name}-size-compact`]: `${t.compactSize}rem`,
      [`${name}-size`]: `var(${name}-size-regular)`,
    });
  }
  for (const path of ["inline.gap", "control.gap", "control.padding", "panel.padding", "section.gap"]) vars[`--space-${kebab(path.replace(".", "-"))}`] = `${get(tokens.space, path)}px`;
  for (const [name, value] of Object.entries(tokens.radius)) vars[`--radius-${name}`] = `${value}px`;
  for (const [name, list] of Object.entries(tokens.shadow)) vars[`--shadow-${name}`] = list.map((s) => `${s.inset ? "inset " : ""}${s.x}px ${s.y}px ${s.blur}px ${s.spread}px ${s.colour}`).join(", ");
  for (const [name, value] of Object.entries(tokens.motion.duration)) vars[`--motion-duration-${name}`] = `${value}ms`;
  for (const [name, curve] of Object.entries(tokens.motion.easing)) vars[`--motion-easing-${name}`] = `cubic-bezier(${curve.join(", ")})`;
  vars["--scheme"] = tokens.scheme;
  return vars;
}

// applyTokens: color-scheme and every variable of cssVariables on the element, and the variables it set there before that these
// tokens do not set removed, so a look's extras never outlive it.
const applied = new WeakMap();
export function applyTokens(tokens, element) {
  const vars = cssVariables(tokens);
  element.style.setProperty("color-scheme", tokens.scheme);
  for (const [name, value] of Object.entries(vars)) element.style.setProperty(name, value);
  for (const name of applied.get(element) ?? []) if (!Object.hasOwn(vars, name)) element.style.removeProperty(name);
  applied.set(element, new Set(Object.keys(vars)));
}

// The Tailwind preset's font sizes, one per type step named by the step in kebab case: text-body-large, text-body-small.
export const tailwindFontSizes = () => Object.fromEntries(STEPS.map((step) => {
  const v = `--type-${kebab(step)}`;
  return [kebab(step), [`var(${v}-size)`, { lineHeight: `var(${v}-line-height)`, fontWeight: `var(${v}-weight)`, letterSpacing: `var(${v}-letter-spacing)` }]];
}));

