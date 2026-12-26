import { andList } from "./andList";
import { t } from "../language";

const SHOWN = 3;

/** People in a question: "Ola, Sam", and with more than three "Ola, Sam, Marek, … (2 more)" (Jakub, 22 Dec). */
export const peopleList = (names: string[]) =>
  names.length > SHOWN ? t("common.and_more", { some: names.slice(0, SHOWN).join(", "), n: names.length - SHOWN }) : names.join(", ");

/** People in a sentence: "Ola and Sam", and with more than three as peopleList has them. */
export const andPeople = (names: string[]) => (names.length > SHOWN ? peopleList(names) : andList(names));
