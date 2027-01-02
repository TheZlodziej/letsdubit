import { useState } from "react";
import { Icon } from "./Icon";
import { t } from "../language";
import { store, stored } from "./stored";

type Column = "name" | "date";
export interface Sort { by: Column; down: boolean }

/** Newest first until another order is picked (Jakub, 26 Dec 02:21). */
const USUAL: Sort = { by: "date", down: true };

/** A table's order, kept like its column widths. Pressing the column it's sorted by turns it round. */
export function useSort(table: string): [Sort, (by: Column) => void] {
  const key = `letsdubit.${table}.sort`;
  const [sort, setSort] = useState<Sort>(() => {
    const [by, way] = (stored(key) ?? "").split(" ");
    return by === "name" || by === "date" ? { by, down: way === "down" } : USUAL;
  });
  return [sort, (by) => {
    const next = { by, down: sort.by === by ? !sort.down : by === "date" };
    store(key, `${next.by} ${next.down ? "down" : "up"}`);
    setSort(next);
  }];
}

const names = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** The rows in that order; the same name goes newest first. */
export function sorted<T>(rows: T[], { by, down }: Sort, name: (row: T) => string, date: (row: T) => number): T[] {
  const newest = (a: T, b: T) => date(b) - date(a);
  return [...rows].sort(by === "date" ? (a, b) => (down ? 1 : -1) * newest(a, b) : (a, b) => (down ? -1 : 1) * names.compare(name(a), name(b)) || newest(a, b));
}

const ORDER = { name: ["sort.az", "sort.za"], date: ["sort.oldest", "sort.newest"] };

/** A column's title that sorts its table when pressed. */
export function SortHead({ by, title, sort, onSort }: { by: Column; title: string; sort: Sort; onSort: (by: Column) => void }) {
  const on = sort.by === by;
  return (
    <button type="button" className="sort" aria-label={on ? `${title}, ${t(ORDER[by][+sort.down])}` : title} onClick={() => onSort(by)}>
      <span>{title}</span>{on && <span className="sort-way" data-up={!sort.down || undefined}><Icon name="down" size={12} /></span>}
    </button>
  );
}
