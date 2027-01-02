import type { VideosPort } from "../../ports";

/** `port`, telling where the Library folder's videos went when they were moved (DUB-217). */
export function followMoves(port: VideosPort, tell: (videos: [from: string, to: string][], library: [from: string, to: string]) => void): VideosPort {
  const move: VideosPort["moveFolder"] = port.moveFolder && (async (to, progress, stop) => {
    const from = await port.folder!();
    const result = await port.moveFolder!(to, progress, stop);
    tell(result.moved ?? [], [from, to]);
    return result;
  });
  return new Proxy(port, {
    get(of, name) {
      if (name === "moveFolder") return move;
      const what = of[name as keyof VideosPort] as unknown;
      return typeof what === "function" ? what.bind(of) : what;
    },
  });
}
