// jsdom loads no videos and says so (readyState 0). In the tests every video is there, unless a test says otherwise.
if (typeof HTMLMediaElement !== "undefined") {
  Object.defineProperty(HTMLMediaElement.prototype, "readyState", { configurable: true, get: () => 4 });
}
