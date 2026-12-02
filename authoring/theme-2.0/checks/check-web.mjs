// The web choices of README 1.14 against fixtures/web.json: the font stacks as CSS, the Tailwind font size classes, durations as
// whole milliseconds, applyTokens removing what it set before, and fontFiles with a slot.
import { CHECKS, applyPatch, look, read } from "./lib.mjs";
import * as R from "./reference.mjs";
import { applyTokens, cssVariables, fontStack, tailwindFontSizes } from "./web.mjs";
import { fontFiles } from "./font-records.mjs";

export async function check(t) {
  const web = read(`${CHECKS}/fixtures/web.json`);
  for (const item of web.fontStacks) {
    if (item.look) {
      const file = look(item.look);
      t.ok(fontStack(file.font.heading.$value) === item.heading && fontStack(file.font.body.$value) === item.body, `${item.look}: the font stacks`);
      const vars = cssVariables(R.resolve(file));
      t.ok(vars["--font-heading"] === item.heading && vars["--font-body"] === item.body, `${item.look}: cssVariables' font stacks`);
    } else t.ok(fontStack(item.names) === item.css, `the stack ${item.names.join(", ")}`);
  }
  const sizes = Object.keys(tailwindFontSizes()).map((name) => `text-${name}`);
  t.ok(JSON.stringify(sizes) === JSON.stringify(web.tailwindFontSizes) && sizes.includes("text-body-large") && sizes.includes("text-body-small"), "the Tailwind font size classes");

  const timed = R.resolve(applyPatch(look(web.durations.look), web.durations.patch));
  t.ok(JSON.stringify(timed.motion.duration) === JSON.stringify(web.durations.milliseconds), "durations as whole milliseconds");
  t.ok(Object.values(timed.motion.duration).every(Number.isInteger), "a duration is not a whole number of milliseconds");
  const vars = cssVariables(timed);
  t.ok(Object.entries(web.durations.variables).every(([name, value]) => vars[name] === value), "the duration variables");

  for (const item of web.applyTokens) {
    const style = { set: new Map(), removed: [], setProperty(name, value) { this.set.set(name, value); }, removeProperty(name) { this.removed.push(name); this.set.delete(name); } };
    const element = { style };
    item.looks.forEach((name, i) => { if (i === item.looks.length - 1) style.removed = []; applyTokens(R.resolve(look(name)), element); });
    const last = cssVariables(R.resolve(look(item.looks.at(-1))));
    t.ok(JSON.stringify(style.removed) === JSON.stringify(item.removed), `${item.looks.join(" then ")}: removed ${style.removed.length}, not ${item.removed.length}`);
    t.ok(JSON.stringify([...style.set.keys()].sort()) === JSON.stringify(item.set), `${item.looks.join(" then ")}: the variables set`);
    t.ok([...style.set.keys()].filter((name) => name !== "color-scheme").every((name) => Object.hasOwn(last, name)), `${item.looks.join(" then ")}: a stale variable stays`);
  }
  const removedExtras = web.applyTokens[0].removed;
  t.ok(removedExtras.length > 0 && removedExtras.every((name) => name.startsWith("--colour-extra-")), "the extras of the first look are not what applyTokens removes");

  const files = fontFiles(R.resolve(look(web.fontFiles.look)), web.fontFiles.platform, web.fontFiles.slot);
  t.ok(JSON.stringify(files) === JSON.stringify(web.fontFiles.fonts) && files.every((f) => f.source.startsWith(`components/${web.fontFiles.slot}/`)), "fontFiles with a slot");
  t.facts = { stacks: web.fontStacks.length, sequences: web.applyTokens.length, removed: removedExtras.length };
  t.summary = `${web.fontStacks.length} font stacks quoted as 1.14 states; the Tailwind classes ${sizes.filter((s) => s.includes("-body-")).join(" and ")} among the nine; durations ${Object.values(timed.motion.duration).join(", ")}ms from ${web.durations.patch.map((p) => `${p.value.value}${p.value.unit}`).join(", ")}; applyTokens removes the ${removedExtras.length} extra variables of the look before; fontFiles binds slot ${web.fontFiles.slot}`;
}
