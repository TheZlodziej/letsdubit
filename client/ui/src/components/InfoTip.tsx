import { Icon } from "./Icon";
import { Tip } from "./Tip";
import { t } from "../language";

/** An (i) that explains a setting. */
export const InfoTip = ({ about, children }: { /** The setting's name. */ about: string; children: string }) => (
  <Tip className="fld-btn" label={t("common.about", { what: about })} text={children}><Icon name="info" size={16} /></Tip>
);
