// AC4: with only Docker, one compose command serves the web client on the .env port.
import { run } from "./helpers";

const compose = ["compose", "-f", "deploy/web/compose.yaml", "-p", "dubparty-e2e-web"];
const port = "18080";

describe("web client compose", () => {
  afterAll(() => {
    run("docker", [...compose, "down", "--rmi", "local", "--volumes"], { DUBPARTY_WEB_PORT: port });
  });

  it("starts and serves the start page on DUBPARTY_WEB_PORT", async () => {
    const up = run("docker", [...compose, "up", "-d", "--build", "--wait"], { DUBPARTY_WEB_PORT: port });
    expect(up.code, up.out).toBe(0);

    const res = await fetch(`http://localhost:${port}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<div id="root">');
  });
});
