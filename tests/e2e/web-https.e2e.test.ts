// AC5: the web compose's HTTPS profile serves the page and proxies /relay to the relay.
import { run } from "./helpers";
import { pingOnce } from "./ws";

const env = {
  LETSDUBIT_DOMAIN: "localhost",
  LETSDUBIT_HTTP_PORT: "18081",
  LETSDUBIT_HTTPS_PORT: "18443",
  LETSDUBIT_RELAY_PORT: "17778",
  LETSDUBIT_RELAY_UPSTREAM: "host.docker.internal:17778",
};
const server = ["compose", "-f", "deploy/server/compose.yaml", "-p", "letsdubit-e2e-https-relay"];
const web = ["compose", "-f", "deploy/web/compose.yaml", "-p", "letsdubit-e2e-https-web", "--profile", "https"];

describe("web client over HTTPS", () => {
  beforeAll(() => {
    // Caddy uses its own local certificate authority for "localhost".
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
    const relay = run("docker", [...server, "up", "-d", "--build", "--wait"], env);
    expect(relay.code, relay.out).toBe(0);
    const up = run("docker", [...web, "up", "-d", "--build", "--wait"], env);
    expect(up.code, up.out).toBe(0);
  });

  afterAll(() => {
    run("docker", [...web, "down", "--rmi", "local", "--volumes"], env);
    run("docker", [...server, "down", "--rmi", "local", "--volumes"], env);
    delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  });

  it("serves the web page on https", async () => {
    const res = await fetch(`https://localhost:${env.LETSDUBIT_HTTPS_PORT}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<div id="root">');
  });

  it("proxies wss /relay to the relay", async () => {
    expect(await pingOnce(`wss://localhost:${env.LETSDUBIT_HTTPS_PORT}/relay`)).toBe("pong");
  });
});
