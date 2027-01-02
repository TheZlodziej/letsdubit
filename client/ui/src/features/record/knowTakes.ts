import type { LineTake, TakesPort } from "../../ports";

const anyTake = (lines: LineTake[]) => lines.some((l) => l.number !== null || l.previous.length > 0);

/** `port`, telling whether the game has a take, by what it answers: closing one without any loses nothing (DUB-217). */
export function knowTakes(port: TakesPort, tell: (any: boolean) => void): TakesPort {
  return new Proxy(port, {
    get(of, name) {
      const what = of[name as keyof TakesPort] as unknown;
      if (typeof what !== "function") return what;
      return (...args: unknown[]) => {
        const answer = what.apply(of, args);
        if (answer instanceof Promise) answer.then((a: unknown) => {
          if (name === "start" || name === "end") tell(false);
          else if (name === "goOn" || (Array.isArray(a) && anyTake(a as LineTake[]))) tell(true);
        }, () => {});
        return answer;
      };
    },
  });
}
