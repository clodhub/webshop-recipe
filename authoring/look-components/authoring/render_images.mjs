// Renders the scenes of examples/images.ts to images/<name>.png in headless Chrome, with the look's own fonts: each web font
// file of fontFiles(tokens(), "web") is copied beside the page at its destination (theme-fonts/...), as a host serves it.
// The images and their captions are the ones authoring/spec.json lists. Every path comes from this script's own folder.
//   node authoring/render_images.mjs          (CHROME may name the Chrome binary; TMPDIR where scratch files go)
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const component = join(dirname(fileURLToPath(import.meta.url)), "..");
const chrome = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const LIMIT = 2 * 1024 * 1024;
const { scenes } = await import(pathToFileURL(join(component, "examples", "images.ts")).href);
const look = await import(pathToFileURL(join(component, "implementation", "web", "index.ts")).href);

function pngSize(file) {
  const head = readFileSync(file).subarray(0, 24);
  if (head.subarray(0, 8).toString("binary") !== "\x89PNG\r\n\x1a\n") throw new Error(`${file} is not a PNG`);
  return [head.readUInt32BE(16), head.readUInt32BE(20)];
}

function shoot(page, shot, width, height, profile) {
  const argv = ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--force-device-scale-factor=1",
    "--allow-file-access-from-files", `--user-data-dir=${profile}`, `--window-size=${width},${height}`, "--virtual-time-budget=4000",
    `--screenshot=${shot}`, pathToFileURL(page).href];
  for (let attempt = 1; ; attempt++) {
    try {
      execFileSync(chrome, argv, { stdio: "pipe", timeout: 120_000 });
      return;
    } catch (error) {
      if (attempt === 3) throw error;
    }
  }
}

const spec = JSON.parse(readFileSync(join(component, "authoring", "spec.json"), "utf8"));
const listed = new Map(spec.images.map((image) => [image.path, image]));
const images = join(component, "images");
const work = mkdtempSync(join(tmpdir(), "look-images-"));
try {
  for (const asset of look.fontFiles(look.tokens(), "web")) {
    for (const entry of [asset, asset.licence]) {
      const target = join(work, entry.destination);
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(join(component, "implementation", entry.source.replace(/^components\/[a-z][a-z0-9-]*\//, "")), target);
    }
  }
  mkdirSync(images, { recursive: true });
  for (const [index, scene] of scenes.entries()) {
    const path = `images/${scene.name}.png`;
    const record = listed.get(path);
    if (!record || record.caption !== scene.caption || record.width !== scene.width || record.height !== scene.height) {
      throw new Error(`${path}: authoring/spec.json lists another image or caption`);
    }
    const page = join(work, `${scene.name}.html`);
    writeFileSync(page, scene.html());
    const shot = join(component, path);
    shoot(page, shot, scene.width, scene.height, join(work, `profile-${index}`));
    const [width, height] = pngSize(shot);
    if (width !== scene.width || height !== scene.height) throw new Error(`${scene.name}: Chrome gave ${width}x${height}, not ${scene.width}x${scene.height}`);
    if (statSync(shot).size > LIMIT) throw new Error(`${scene.name}: the image is over 2 MiB`);
    console.log(`${path} ${width}x${height} ${statSync(shot).size} bytes`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
