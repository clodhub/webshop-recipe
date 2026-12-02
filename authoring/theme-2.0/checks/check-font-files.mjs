// The examples' font files and licences against the files in components/site-theme: sha256, header, PostScript name, family, weights
// and axes (read from the name and fvar tables by fontinfo.py), the licence text, its copyright line and its notice copy.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { CHECKS, examples } from "./lib.mjs";
import { SITE_THEME, shopFile } from "./sources.mjs";

const sha = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
const MAGIC = { truetype: ["00010000", "74727565"], opentype: ["4f54544f"], woff2: ["774f4632"] };

export async function check(t) {
  let files = 0, licences = 0;
  for (const [name, file] of Object.entries(examples)) {
    for (const record of file.$extensions["com.clodhub.theme"].fonts) {
      for (const f of record.files) {
        const path = shopFile(f.packaged);
        if (!t.ok(existsSync(path), `${name} ${f.packaged} has no source file`)) continue;
        t.ok(sha(path) === f.sha256, `${name} ${f.installed}: sha256`);
        t.ok(MAGIC[f.format].includes(readFileSync(path).subarray(0, 4).toString("hex")), `${name} ${f.installed} is not ${f.format}`);
        const run = spawnSync("python3.12", ["-B", `${CHECKS}/fontinfo.py`, path], { encoding: "utf8" });
        if (!t.ok(run.status === 0, `fontinfo.py on ${path}: ${run.stderr}`)) continue;
        const info = JSON.parse(run.stdout)[0];
        t.ok(info.postScriptName === f.postScriptName, `${name} ${f.installed}: PostScript name ${info.postScriptName}`);
        t.ok(info.family === record.family, `${name} ${f.installed}: family ${info.family}`);
        if (info.axes) {
          const axis = (a) => `${a.tag} ${a.min} ${a.max} ${a.default}`;
          t.ok(JSON.stringify(info.axes.map(axis)) === JSON.stringify((f.axes ?? []).map(axis)), `${name} ${f.installed}: axes`);
        } else {
          t.ok(f.weight.min === info.usWeightClass && f.weight.max === info.usWeightClass && !f.axes, `${name} ${f.installed}: static weight`);
        }
        files++;
      }
      const licence = shopFile(record.licence.packaged);
      t.ok(sha(licence) === record.licence.sha256, `${name} ${record.family}: licence sha256`);
      const notice = `${SITE_THEME}/${record.licence.notice}`;
      t.ok(existsSync(notice) && sha(notice) === record.licence.sha256, `${name} ${record.family}: notice copy`);
      t.ok(readFileSync(licence, "utf8").split("\n")[0].trim() === record.licence.copyright, `${name} ${record.family}: copyright line`);
      licences++;
    }
  }
  t.facts = { files, licences };
  t.summary = `${files} font files match site-theme's in sha256, header, family, PostScript name, weights and axes; ${licences} licences and their notices match`;
}
