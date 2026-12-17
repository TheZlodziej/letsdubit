import type { ServerStatus } from "../../ports";

/** Where this computer's own app reaches the server. */
export const localUrl = (s: Pick<ServerStatus, "port">) => `ws://127.0.0.1:${s.port}`;
