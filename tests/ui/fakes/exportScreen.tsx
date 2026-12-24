import type { ComponentProps } from "react";
import { ExportScreen as Screen } from "../../../client/ui/src/features/export/ExportScreen";
import { useExport } from "../../../client/ui/src/features/export/useExport";

/** Result by itself, with the export the app keeps for it (DUB-119). */
export function ExportScreen(props: Omit<ComponentProps<typeof Screen>, "game">) {
  return <Screen {...props} game={useExport({ exporter: props.exporter, notify: () => {}, shown: () => true })} />;
}
