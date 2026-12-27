// DUB-33: the Raspberry Pi compose file, its update script and the Publish workflow.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";

const root = resolve(__dirname, "../..");
const read = (p: string) => (existsSync(resolve(root, p)) ? readFileSync(resolve(root, p), "utf8") : "");
const yaml = (p: string) => (parse(read(p)) ?? {}) as Record<string, any>;

const compose = () => yaml("deploy/pi/compose.yaml");
const publish = () => yaml(".github/workflows/publish.yml");

describe("Pi compose file", () => {
  // AC1
  it("serves the web client on 127.0.0.1, port 8080 unless LETSDUBIT_WEB_PORT says otherwise", () => {
    expect(compose().services?.web?.ports).toEqual(["127.0.0.1:${LETSDUBIT_WEB_PORT:-8080}:80"]);
  });

  it("publishes no relay port; the web client reaches the relay by its service name", () => {
    const { relay, web } = compose().services ?? {};
    expect(relay).toBeDefined();
    expect(relay.ports).toBeUndefined();
    expect(web?.environment?.LETSDUBIT_RELAY_UPSTREAM).toBe("relay:7777");
  });

  // DUB-196: without the header every player looks like the tunnel, and one network has no limit of its own.
  it("tells the relay where a player's own address is, and holds its memory", () => {
    expect(compose().services?.relay?.environment?.LETSDUBIT_RELAY_IP_HEADER).toBe("CF-Connecting-IP");
    expect(compose().services?.relay?.mem_limit).toBe("1g");
    const own = yaml("deploy/server/compose.yaml").services?.relay;
    expect(own?.environment?.LETSDUBIT_RELAY_IP_HEADER).toBe("${LETSDUBIT_RELAY_IP_HEADER:-X-Forwarded-For}");
    expect(own?.mem_limit).toBe("1g");
    expect(read("server/relay/src/main.rs")).toContain('"LETSDUBIT_RELAY_IP_HEADER"');
  });

  it("uses published images and builds nothing", () => {
    expect(Object.keys(compose().services ?? {}).sort()).toEqual(["relay", "web"]);
    for (const s of Object.values<any>(compose().services ?? {})) {
      expect(s.image).toMatch(/^ghcr\.io\/thezlodziej\/letsdubit-(relay|web):\$\{LETSDUBIT_BRANCH:-main\}$/);
      expect(s.build).toBeUndefined();
      expect(s.restart).toBe("unless-stopped");
    }
  });

  it("names the compose project after the branch, so main and dev run side by side", () => {
    expect(compose().name).toBe("letsdubit-${LETSDUBIT_BRANCH:-main}");
  });

  it("has an update script that only takes main or dev", () => {
    const script = read("deploy/pi/update.sh");
    expect(script).toContain('branch="${1:-}"');
    expect(script).toMatch(/main\|dev\) ;;/);
    expect(script).toContain('cd "$HOME/letsdubit-$branch"');
  });

  it("has an update script that is executable and pulls before it restarts", () => {
    const script = read("deploy/pi/update.sh");
    // Git's file mode, which is what a clone on the Pi gets (Windows checkouts have no executable bit).
    const mode = execFileSync("git", ["ls-files", "-s", "deploy/pi/update.sh"], { cwd: root, encoding: "utf8" });
    expect(mode.split(" ")[0]).toBe("100755");
    const pull = script.indexOf("docker compose pull");
    const up = script.indexOf("docker compose up -d");
    expect(script).toContain("git pull --ff-only");
    expect(pull).toBeGreaterThan(-1);
    expect(up).toBeGreaterThan(pull);
  });
});

describe("Publish workflow", () => {
  // AC2
  it("follows CI on main and dev", () => {
    const on = publish().on ?? {};
    expect(on.workflow_run).toMatchObject({ workflows: ["CI"], types: ["completed"], branches: ["main", "dev"] });
  });

  it("builds ARM64 images on an ARM runner, under the names the Pi compose file uses", () => {
    const job = publish().jobs?.images ?? {};
    expect(job["runs-on"]).toBe("ubuntu-24.04-arm");
    const build = (job.steps ?? []).find((s: any) => String(s.uses).startsWith("docker/build-push-action"));
    expect(build?.with?.platforms).toBe("linux/arm64");
    expect(build?.with?.push).toBe(true);
    for (const { name } of job.strategy?.matrix?.include ?? []) {
      const tag = String(build.with.tags).split("\n")[0].replace("${{ matrix.name }}", name).replace("${{ env.BRANCH }}", "${LETSDUBIT_BRANCH:-main}");
      expect(Object.values<any>(compose().services).map((s) => s.image)).toContain(tag);
    }
    expect((job.strategy?.matrix?.include ?? []).map((m: any) => m.name).sort()).toEqual(["relay", "web"]);
  });

  // AC4
  it("only follows successful CI runs of pushes in this repository", () => {
    const cond = String(publish().jobs?.images?.if ?? "");
    expect(cond).toContain("github.event.workflow_run.conclusion == 'success'");
    expect(cond).toContain("github.event.workflow_run.event == 'push'");
    expect(cond).toContain("github.event.workflow_run.head_repository.full_name == github.repository");
  });

  // AC3
  it("deploys over SSH through the Cloudflare Tunnel, with the Access service token only if set, after the images", () => {
    const job = publish().jobs?.deploy ?? {};
    expect(job.needs).toBe("images");
    const run = (job.steps ?? []).map((s: any) => s.run ?? "").join("\n");
    expect(run).toContain('ProxyCommand="cloudflared access ssh --hostname %h"');
    // The Access service token is optional (Jakub, 18 Dec): passed on only when its secret is set.
    expect(run).toContain('if [ -n "$CF_ACCESS_CLIENT_ID" ]; then');
    expect(run).toContain('export TUNNEL_SERVICE_TOKEN_ID="$CF_ACCESS_CLIENT_ID" TUNNEL_SERVICE_TOKEN_SECRET="$CF_ACCESS_CLIENT_SECRET"');
  });

  it("tags images with the branch and tells the Pi which branch to update", () => {
    const wf = publish();
    expect(wf.env?.BRANCH).toBe("${{ github.event.workflow_run.head_branch || github.ref_name }}");
    const run = (wf.jobs?.deploy?.steps ?? []).map((s: any) => s.run ?? "").join("\n");
    expect(run).toContain('"$PI_SSH_USER@$PI_SSH_HOST" "~/letsdubit-main/deploy/pi/update.sh $BRANCH"');
  });

  it("only publishes main or dev when started by hand", () => {
    expect(String(publish().jobs?.images?.if)).toContain(`contains(fromJSON('["main", "dev"]'), github.ref_name)`);
  });

  it("logs in with the Pi user's password (Jakub, 18 Dec: no keys)", () => {
    const step = (publish().jobs?.deploy?.steps ?? []).find((s: any) => String(s.run ?? "").includes("sshpass -e"));
    expect(step?.env?.SSHPASS).toBe("${{ secrets.PI_SSH_PASSWORD }}");
    expect(step.run).toContain("sshpass -e ssh");
  });

  it("skips the deploy until the Pi's address is set", () => {
    expect(publish().jobs?.deploy?.if).toBe("vars.PI_SSH_HOST != ''");
  });
});
