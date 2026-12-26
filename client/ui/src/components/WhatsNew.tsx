import { newsBlocks, type NewsBlock } from "./newsBlocks";
import { t } from "../language";

const Line = ({ block }: { block: NewsBlock }) => <>{block.words.map((w, i) => w.bold ? <b key={i}>{w.text}</b> : w.text)}</>;

/** What's new in an update (DUB-146): plain text, whatever the release's description holds. A long one scrolls, by keyboard too. */
export function WhatsNew({ text }: { text: string }) {
  const blocks = newsBlocks(text);
  if (!blocks.length) return null;
  return (
    <div className="news" role="region" aria-label={t("update.news")} tabIndex={0}>
      {blocks.map((b, i) => b.kind === "item"
        ? <div key={i} className="news-item"><Line block={b} /></div>
        : <p key={i}>{b.kind === "heading" ? <b><Line block={b} /></b> : <Line block={b} />}</p>)}
    </div>
  );
}
