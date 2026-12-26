import type { FindHints, LinkPreview, VideoPreview } from "../../ports";
import { DETECT } from "../speech/FindOptions";

/** What was picked and typed in New project. It stays while the models download and another page is open (DUB-173). */
export interface Draft {
  name: string;
  source: "file" | "link";
  video: string | null;
  look: VideoPreview | null;
  /** A video still to be looked at: dropped on Projects, or left while that was going on. */
  pending: string | null;
  linkText: string;
  linked: LinkPreview | null;
  /** The link was being looked up. */
  looking: boolean;
  from: number | null;
  to: number | null;
  quality: number | null;
  find: FindHints;
  auto: boolean;
  error: string;
  /** It has waited for the models. */
  waited: boolean;
}

export const EMPTY: Draft = {
  name: "", source: "file", video: null, look: null, pending: null, linkText: "", linked: null, looking: false,
  from: null, to: null, quality: null, find: DETECT, auto: true, error: "", waited: false,
};
