import { andList } from "./andList";

const SHOWN = 3;

/** People in a question: "Ola, Sam", and with more than three "Ola, Sam, Marek, … (2 more)" (Jakub, 22 Dec). */
export const peopleList = (names: string[]) =>
  names.slice(0, SHOWN).join(", ") + (names.length > SHOWN ? `, … (${names.length - SHOWN} more)` : "");

/** People in a sentence: "Ola and Sam", and with more than three as peopleList has them. */
export const andPeople = (names: string[]) => (names.length > SHOWN ? peopleList(names) : andList(names));
