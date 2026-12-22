import { Icon } from "./Icon";

/** A person's device as a grey icon, in the Connected list and the lobbies (Jakub, 17 Dec 20:24). */
export function DeviceIcon({ device }: { device: "desktop" | "browser" | string }) {
  const label = device.toLowerCase() === "browser" ? "Browser" : "Desktop";
  return (
    <span className="device" role="img" aria-label={label} title={label}>
      <Icon name={label === "Browser" ? "browser" : "desktop"} />
    </span>
  );
}
