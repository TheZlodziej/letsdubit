import { createContext, useContext } from "react";
import type { Place } from "../../components/Sidebar";
import type { NewNote } from "./notes";

/** `to`: the screen its button opens; "models" is where they are waited for, New project or Settings. `seen`: its screen is open, so it only goes in the list. */
export type Notify = (note: NewNote & { to?: Place | "models" }, seen?: boolean) => void;

const Context = createContext<Notify>(() => {});
export const NotifyProvider = Context.Provider;
export const useNotify = () => useContext(Context);
