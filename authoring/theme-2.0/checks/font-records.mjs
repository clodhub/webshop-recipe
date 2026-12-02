// The theme's font views as the draft states them: fontFiles, the records each host takes as `fonts` (web-host, apple-host and
// android-host take the same shape), and fontFaceRules, the text web-host takes as `fontCss` and writes to theme-fonts.css.
const FORMATS = { truetype: "truetype", opentype: "opentype", woff2: "woff2" };

// The files a platform loads, each with its licence. Sources, the same for every platform: components/<slot>/ and the installed path,
// from the application root. Destinations: theme- and the installed path for the web (theme-fonts/<folder>/<file>), the installed path
// (fonts/<folder>/<file>) for Apple and Android, whose files are TrueType or OpenType by the token file's rules.
export function fontFiles(tokens, platform, slot = "theme") {
  if (!["web", "apple", "android"].includes(platform)) throw new RangeError("platform must be web, apple or android");
  const destination = (installed) => (platform === "web" ? `theme-${installed}` : installed);
  const out = [];
  for (const record of tokens.fonts) {
    for (const file of record.files) {
      if (!file.platforms.includes(platform)) continue;
      out.push({
        source: `components/${slot}/${file.installed}`,
        destination: destination(file.installed),
        digest: file.sha256,
        licence: { source: `components/${slot}/${record.licence.installed}`, destination: destination(record.licence.installed), digest: record.licence.sha256 },
      });
    }
  }
  return out;
}

// One @font-face rule per web file, its url the base followed by the file's destination. "./" resolves from theme-fonts.css at the
// build's root; an application that serves the files itself passes the address of the folder it copied them to.
export function fontFaceRules(tokens, base = "./") {
  if (!/\/$/.test(base)) throw new RangeError("base must end with /");
  const rules = [];
  for (const record of tokens.fonts) {
    for (const file of record.files) {
      if (!file.platforms.includes("web")) continue;
      const weight = file.weight.min === file.weight.max ? `${file.weight.min}` : `${file.weight.min} ${file.weight.max}`;
      rules.push([
        "@font-face {",
        `  font-family: ${JSON.stringify(record.family)};`,
        `  src: url(${JSON.stringify(base + "theme-" + file.installed)}) format(${JSON.stringify(FORMATS[file.format])});`,
        `  font-weight: ${weight};`,
        `  font-style: ${file.style};`,
        "  font-display: swap;",
        "}",
      ].join("\n"));
    }
  }
  return rules.length ? rules.join("\n") + "\n" : "";
}
