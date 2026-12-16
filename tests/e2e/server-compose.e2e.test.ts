// AC3, AC4: the relay runs from the server compose on the chosen port, healthy and non-root.
import { run } from "./helpers";
import { pingOnce } from "./ws";

const port = "17777";
const env = { LETSDUBIT_RELAY_PORT: port };
const compose = ["compose", "-f", "deploy/server/compose.yaml", "-p", "letsdubit-e2e-server"];

describe("server compose", () => {
  afterAll(() => {
    run("docker", [...compose, "down", "--rmi", "local", "--volumes"], env);
  });

  it("starts the relay and reports it healthy", () => {
    const up = run("docker", [...compose, "up", "-d", "--build", "--wait"], env);
    expect(up.code, up.out).toBe(0);
    const ps = run("docker", [...compose, "ps", "--format", "{{.Health}}"], env);
    expect(ps.out.trim()).toBe("healthy");
  });

  it("answers ping on LETSDUBIT_RELAY_PORT", async () => {
    expect(await pingOnce(`ws://localhost:${port}`)).toBe("pong");
  });

  it("runs as a non-root user", () => {
    const id = run("docker", [...compose, "exec", "-T", "relay", "/letsdubit-relay", "whoami"], env);
    expect(id.code, id.out).toBe(0);
    expect(id.out.trim()).not.toBe("0");
  });
});
