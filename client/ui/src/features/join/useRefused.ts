import { useEffect, useRef } from "react";

/** After a try to join that failed, the keyboard goes to the field it was about, or back to the button, which was off
 *  meanwhile and lost it (DUB-217). `wrong`: the field's id. The form gets the ref. */
export function useRefused(joining: boolean, wrong: string | false | "") {
  const form = useRef<HTMLFormElement>(null);
  const was = useRef(false);
  useEffect(() => {
    const over = was.current && !joining;
    was.current = joining;
    const button = form.current?.querySelector<HTMLElement>("[type=submit]");
    const on = document.activeElement;
    if (over && (!on || on === document.body || on === button)) ((wrong && document.getElementById(wrong)) || button)?.focus();
  }, [joining]); // eslint-disable-line react-hooks/exhaustive-deps
  return form;
}
