/** Opens a WebSocket, sends "ping" and resolves with the first text reply. */
export function pingOnce(url: string, timeoutMs = 10_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => { ws.close(); reject(new Error(`no reply from ${url}`)); }, timeoutMs);
    ws.addEventListener("open", () => ws.send("ping"));
    ws.addEventListener("message", (e) => { clearTimeout(timer); ws.close(); resolve(String(e.data)); });
    ws.addEventListener("error", () => { clearTimeout(timer); reject(new Error(`cannot connect to ${url}`)); });
  });
}
