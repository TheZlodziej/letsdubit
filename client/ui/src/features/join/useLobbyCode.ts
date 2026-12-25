import { useState } from "react";
import { partyMessage } from "../profile/rules";
import { codeIn, formatCode, isLocalLink } from "./code";

/** The Lobby code field of both Join a party forms (DUB-129): what is typed, the code in it, and what is wrong with it. */
export function useLobbyCode(initial = "") {
  const [code, setCode] = useState(initial);
  // An unfinished code isn't wrong while it is being typed.
  const [done, setDone] = useState(!!initial);
  const formatted = formatCode(code);
  const long = code.replace(/[\s-]/g, "").length >= 6;
  const wrong = !!code.trim() && !formatted && (done || long);
  return {
    code,
    /** "KXR-428", or null until it is one. */
    formatted,
    problem: !wrong ? "" : isLocalLink(code) ? partyMessage.localLink : code === initial ? partyMessage.badLink : partyMessage.badCode,
    /** Typed or pasted into the field: a link or a message gives its code. */
    type: (text: string) => { setCode(formatCode(text) ? text : codeIn(text) ?? text); setDone(false); },
    paste: (text: string) => { setCode(codeIn(text) ?? text.trim()); setDone(true); },
    leave: () => { if (formatted) setCode(formatted); setDone(true); },
  };
}
