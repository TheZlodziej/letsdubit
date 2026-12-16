import "./StartScreen.css";

/** Placeholder start screen: the wordmark from the Brand artboard. */
export function StartScreen() {
  return (
    <main className="start">
      <h1 className="wordmark">
        <svg width="48" height="48" viewBox="0 0 32 32" aria-hidden="true">
          <path className="wordmark-bubble" d="M3 5h26v19H15l-6.5 5v-5H3z" />
          <g className="wordmark-bars">
            <rect x="9.5" y="11.5" width="3" height="6" />
            <rect x="14.5" y="9" width="3" height="11" />
            <rect x="19.5" y="12.5" width="3" height="4" />
          </g>
        </svg>
        Let&apos;s dub it!
      </h1>
    </main>
  );
}
