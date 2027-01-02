import type { ComponentProps } from "react";
import { SavedDialog } from "../../../client/ui/src/components/SavedDialog";
import { ResultScreen as Screen } from "../../../client/ui/src/features/result/ResultScreen";
import { useDownloads } from "../../../client/ui/src/features/result/useDownloads";

/** Result with the downloads that the app keeps around it. */
export function ResultScreen(props: Omit<ComponentProps<typeof Screen>, "downloads">) {
  const downloads = useDownloads(props.view, props.player);
  return <><Screen {...props} downloads={downloads} />{downloads.told && <SavedDialog saved={downloads.told} onClose={() => downloads.setTold(null)} />}</>;
}
