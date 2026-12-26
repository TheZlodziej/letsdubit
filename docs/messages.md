# Texts and messages

Every text the app shows is in the language files, [`client/ui/src/language/en.yaml`](../client/ui/src/language/en.yaml) and [`pl.yaml`](../client/ui/src/language/pl.yaml), and reads as something a person would say. This page says how to write one.

## Formats

| Kind | Format | English | Polish |
| --- | --- | --- | --- |
| **Success** | {thing} successfully {done}. | “Pilot” successfully exported. | Pomyślnie wyeksportowano „Pilot”. |
| **Error** | Failed to {do it} because {reason}. | Failed to export “Pilot” because your disk is full. | Nie udało się wyeksportować „Pilot”, bo Twój dysk jest pełny. |
| **Warning** | What happened, so what it means. | Your disk is full, so new takes aren't saved. | Twój dysk jest pełny, więc nowe nagrania się nie zapisują. |
| **Information** | Who did what. | Ola joined the lobby. | Ola dołącza do lobby. |
| **Progress** | Doing it… | Sending to the players… | Wysyłanie do graczy… |
| **Waiting** | Waiting for {who} to {do it}. | Waiting for Ola to go back to the lobby. | Czekamy, aż Ola wróci do lobby. |
| **Wrong field** | What to type. | Type a name. | Wpisz nazwę. |
| **Not possible yet** | What to do first. | Pick a project first. | Najpierw wybierz projekt. |
| **Question** | A question as the title, what will happen under it, and the action itself on the button. | Delete “Pilot”? · Delete | Usunąć „Pilot”? · Usuń |

- An error can end with what to do next, as its own sentence: "Failed to open “clip.mkv” because its format can't be read. Pick another video."
- An error that nobody expected keeps the computer's own words, so it can be reported: "… because an unexpected error happened (os error 1455)."
- Never "Error: {text}" or "{name}: {text}".

## Rules

- A full sentence ends with a period. A label, a button or a title that isn't a sentence doesn't.
- A name that ends in its own mark, such as Let's dub it!, gets no period after it. `t()` leaves it out where the value comes last; in a written text, leave it out yourself.
- Short: say it once, without explaining the app.
- Names of projects and files are in quotes, “Pilot” in English and „Pilot” in Polish. Names of people and characters aren't.
- What players get and send is a clip, never a video.
- One name for one action, in every language: look for the words in the file first.
- Polish never says whether someone is a man or a woman: "Ola dołącza do lobby", not "dołączył" or "dołączyła".

## Adding a text

1. Add it under the same key to **every** language file, then use it: `t("export.done", { name })`. Nothing on the screen is written in the component, also not a tooltip or a name for screen readers.
2. A text with a number has a form for each one the language needs, under `one`, `few`, `many` and `other`. The number is `n`.
3. A button or a part of the page inside a sentence goes in with `tWith`.
4. Code outside the UI never sends a sentence. The desktop app and the server answer with a code, `reason("port_used", &[("port", "8080")])`, whose text is in the `reasons` section and fits after "because". `why(error)` gives the code for an error of the computer.

`tests/ui/languages.test.ts` and `tests/ui/reasons.test.ts` fail on a text that is missing in a language, isn't used, breaks a format, or is written in a component.

## Adding a language

Copy `en.yaml` to a file named by the language's code (`de.yaml`), change `language` on its first line to the language's own name, and translate the rest. The app finds the file by itself.
