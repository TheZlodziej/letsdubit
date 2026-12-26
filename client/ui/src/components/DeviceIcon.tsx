import { Icon } from "./Icon";
import { t } from "../language";

/** A person's device as a grey icon, in the Connected list and the lobbies (Jakub, 17 Dec 20:24). */
export function DeviceIcon({ device }: { device: "desktop" | "browser" | string }) {
  const browser = device === "browser";
  const label = browser ? t("device.browser") : t("device.desktop");
  return (
    <span className="device" role="img" aria-label={label} title={label}>
      <Icon name={browser ? "browser" : "desktop"} />
    </span>
  );
}
