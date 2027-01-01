// Takes the README's pictures (docs/images) of the app as it is now: `pnpm screenshots`, or only some: `pnpm screenshots lobby`.
// Needs Playwright with its Chromium, installed globally (npm i -g playwright && playwright install chromium).
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { createServer } from "../../client/desktop/node_modules/vite/dist/node/index.js";

const { chromium, devices } = createRequire(join(execSync("npm root -g").toString().trim(), "/"))("playwright");
const out = resolve(import.meta.dirname, "../../docs/images");
const only = process.argv.slice(2);
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

const server = await createServer({ configFile: join(import.meta.dirname, "vite.config.ts") });
await server.listen();
const url = server.resolvedUrls.local[0];
const chrome = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"] });

async function open(look, path = "") {
  const page = await (await chrome.newContext({ colorScheme: "dark", locale: "en-GB", ...look })).newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(url + path);
  await page.waitForFunction(() => window.fakes);
  await pause(900);
  return page;
}
const WINDOW = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 };
const app = () => open(WINDOW);
const website = () => open({ ...WINDOW, viewport: { width: 1280, height: 752 } }, "?browser");
const phone = () => open(devices["iPhone 14"], "?browser");
const press = (page, name) => page.getByRole("button", { name }).last().click();
/** Stops the video at a second. */
async function stand(page, second) {
  await page.evaluate((s) => document.querySelectorAll("video").forEach((v) => { v.pause(); v.currentTime = s; }), second);
  await pause(900);
}

const PEOPLE = [{ peer: 2, name: "Sam", device: "browser", connected: true }, { peer: 3, name: "Max", device: "browser", connected: true }];
const CAST = { shaman: { kind: "host" }, sintel: { kind: "player", name: "Sam" }, scales: { kind: "player", name: "Max" } };

async function hostLobby(page) {
  await page.getByRole("link", { name: "Play", exact: true }).click();
  await press(page, "Host party");
  await pause(300);
  await page.evaluate((players) => fakes.host.emit({ status: "open", code: "KXR-428", joinLink: "https://play.letsdubit.pl/j/KXR-428", name: "Ola", players }), PEOPLE);
  await page.getByLabel("Project", { exact: true }).click();
  await page.locator('[role=option][data-value="a"]').click();
  await pause(500);
  await page.evaluate((parts) => fakes.host.emit({ cast: fakes.host.view.cast.map((c) => ({ ...c, part: parts[c.id], clips: { ...c.clips, sent: c.clips.total } })) }), CAST);
}
async function hostGame(page, kept) {
  await hostLobby(page);
  await press(page, "Start recording");
  await page.evaluate((k) => fakes.host.emit({ cast: fakes.host.view.cast.map((c) => ({ ...c, kept: k[c.id], takes: k[c.id], missing: c.clips.total - k[c.id] })) }), kept);
  await pause(500);
}
async function playerLobby(page) {
  const roles = [["Shaman", "#FFA36B", 7, "Ola", 5], ["Sintel", "#F57BBE", 4, "Sam", 1], ["Scales", "#4FD6BE", 3, "Max", 3]]
    .map(([name, colour, lines, playedBy, kept]) => ({ name, colour, lines, playedBy, kept, takes: kept }));
  await page.evaluate(([roles, people]) => fakes.player.emit({ status: "joined", me: 2, name: "Sam", code: "KXR-428", hostName: "Ola", project: "Sintel and the shaman", roles, clips: [{ character: "Sintel", count: 4 }], people }), [roles, PEOPLE]);
  await pause(500);
}
async function playerGame(page) {
  await playerLobby(page);
  await page.evaluate(() => fakes.player.emit({ recording: true, game: 1 }));
  await pause(500);
}

/** HTML around the pictures, as WebP. */
async function draw(name, width, html, shots) {
  const page = await open({ viewport: { width, height: 900 }, deviceScaleFactor: 2 });
  await page.setContent(`<style>*{box-sizing:border-box}body{margin:0;background:none}img{display:block;width:100%}#all{width:${width}px}
    .window{border:1px solid #3D435A;border-radius:12px;overflow:hidden}
    .bar{display:flex;align-items:center;gap:8px;height:48px;padding:0 16px;background:#212535;color:#C5CAD9;font:15px system-ui,sans-serif}
    .bar i{width:12px;height:12px;border-radius:50%;background:#3D435A}.bar b{margin-left:12px;flex:1;padding:6px 16px;border-radius:16px;background:#0F1118;font-weight:400}
    .phones{display:flex;gap:40px}.phone{flex:1;border:10px solid #272B3B;border-radius:44px;overflow:hidden;background:#0F1118;padding:22px 0 18px}</style><div id="all">${html(shots.map((s) => `<img src="data:image/png;base64,${s.toString("base64")}">`))}</div>`);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete));
  const png = await page.locator("#all").screenshot({ omitBackground: true });
  const webp = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const to = new OffscreenCanvas(Math.min(img.width, 1920), Math.round(img.height * Math.min(1, 1920 / img.width)));
    const c = to.getContext("2d");
    c.imageSmoothingQuality = "high";
    c.drawImage(img, 0, 0, to.width, to.height);
    const bytes = new Uint8Array(await (await to.convertToBlob({ type: "image/webp", quality: 0.88 })).arrayBuffer());
    let s = "";
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s);
  }, `data:image/png;base64,${png.toString("base64")}`);
  writeFileSync(join(out, `${name}.webp`), Buffer.from(webp, "base64"));
  console.log(`docs/images/${name}.webp`);
}
const inWindow = ([shot]) => `<div class="window">${shot}</div>`;
const inBrowser = ([shot]) => `<div class="window"><div class="bar"><i></i><i></i><i></i><b>play.letsdubit.pl/j/KXR-428</b></div>${shot}</div>`;
const inPhones = (shots) => `<div class="phones">${shots.map((s) => `<div class="phone">${s}</div>`).join("")}</div>`;

const pictures = {
  async record() {
    const page = await app();
    await hostLobby(page);
    await page.evaluate(() => { for (const l of script.lines.slice(0, 4)) fakes.takes.seed("a", l.id, "kept", l.startMs); });
    await press(page, "Start recording");
    await press(page, "Record your lines");
    await pause(1_500);
    await press(page, /^Record/);
    // The video plays a few seconds before the line, then the take begins.
    await page.waitForFunction(() => [...document.querySelectorAll("video")].some((v) => v.currentTime > 29.3));
    await draw("record", 1280, inWindow, [await page.screenshot()]);
  },
  async editor() {
    const page = await app();
    await page.getByRole("link", { name: "Projects", exact: true }).click();
    await press(page, "Edit Sintel and the shaman");
    await pause(1_200);
    await page.getByText("So, what brings you to the land of the").first().click();
    await stand(page, 28.2);
    await draw("editor", 1280, inWindow, [await page.screenshot()]);
  },
  async lobby() {
    const page = await app();
    await hostLobby(page);
    await pause(500);
    await draw("lobby", 1280, inWindow, [await page.screenshot()]);
  },
  async result() {
    const page = await app();
    await hostGame(page, { shaman: 7, sintel: 4, scales: 3 });
    await press(page, "End recording");
    await press(page, /^Export/);
    await pause(300);
    await page.evaluate(() => { fakes.exporter.progress(100); fakes.exporter.finish("C:\\Users\\Ola\\Videos\\Let's dub it!\\Sintel and the shaman 2027-01-01"); });
    await pause(1_000);
    await stand(page, 38.2);
    await draw("result", 1280, inWindow, [await page.screenshot()]);
  },
  async browser() {
    const page = await website();
    await playerGame(page);
    await press(page, "Record your lines");
    await pause(1_200);
    await page.getByRole("button", { name: /searching for someone/ }).click();
    await pause(900);
    await press(page, /^Record/);
    await page.waitForFunction(() => [...document.querySelectorAll("video")].some((v) => v.currentTime > 35.9));
    await draw("browser", 1280, inBrowser, [await page.screenshot()]);
  },
  async phone() {
    const join = await phone(), lobby = await phone(), record = await phone();
    await playerLobby(lobby);
    await playerGame(record);
    await press(record, "Record your lines");
    await pause(1_200);
    await record.locator(".ph-dock button").first().click();
    await pause(500);
    await record.getByRole("button", { name: /searching for someone/ }).click();
    await pause(900);
    await stand(record, 35.6);
    await draw("phone", 1180, inPhones, [await join.screenshot(), await lobby.screenshot(), await record.screenshot()]);
  },
};

const wrong = [];
await Promise.all(Object.entries(pictures).filter(([name]) => !only.length || only.includes(name)).map(([name, take]) => take().catch((e) => wrong.push(`${name}: ${e.message}`))));
await chrome.close();
await server.close();
if (wrong.length) { console.error(wrong.join("\n")); process.exit(1); }
process.exit(0);
