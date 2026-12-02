// Today's sources the examples come from, read only: site-theme's looks, fonts and notices, and the two OurPoker providers' looks.
// With what the drafts change on purpose: the shop's three readability changes (README section 3) and compact sizes (1.8).
import { pathToFileURL } from "node:url";
import { ROOT, read } from "./lib.mjs";

export const SITE_THEME = `${ROOT}/components/site-theme`;
const SHOP_WEB = `${SITE_THEME}/implementation/web`;
export const shop = (await import(pathToFileURL(`${SHOP_WEB}/themes.ts`).href)).themes;
export const pokerThemes = read(`${ROOT}/components/theme/implementation/web/themes.json`);
export const contrastThemes = read(`${ROOT}/components/theme-high-contrast/implementation/web/themes.json`);

// A packaged path of the examples (implementation/fonts/<folder>/<file>) to site-theme's file.
export const shopFile = (packaged) => `${SHOP_WEB}/fonts/${packaged.split("/").slice(2).join("/")}`;

export const SHOP_COMPACT = { display: 34 / 16, title: 28 / 16, heading: 22 / 16, subheading: 20 / 16 };
// By site-theme's colour names: accentLight is the hover colour, accentDark the pressed one.
export const SHOP_CHANGES = { noir: { accentDark: "#e1ce9a" }, ivory: { accentLight: "#68432d" }, sage: { accentLight: "#325139" } };
