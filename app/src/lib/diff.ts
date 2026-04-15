import { diffLines, type Change } from "diff";

export interface DiffLine {
  kind: "add" | "remove" | "context";
  text: string;
  oldNo?: number;
  newNo?: number;
}

export interface DiffStats {
  adds: number;
  removes: number;
}

export function computeDiff(before: string | null, after: string | null): {
  lines: DiffLine[];
  stats: DiffStats;
} {
  const b = before ?? "";
  const a = after ?? "";
  const changes: Change[] = diffLines(b, a);
  const lines: DiffLine[] = [];
  let oldNo = 1;
  let newNo = 1;
  let adds = 0;
  let removes = 0;
  for (const ch of changes) {
    const pieces = ch.value.split("\n");
    // diffLines typically leaves a trailing empty element for a trailing newline; drop it.
    if (pieces.length > 1 && pieces[pieces.length - 1] === "") pieces.pop();
    for (const text of pieces) {
      if (ch.added) {
        lines.push({ kind: "add", text, newNo: newNo++ });
        adds++;
      } else if (ch.removed) {
        lines.push({ kind: "remove", text, oldNo: oldNo++ });
        removes++;
      } else {
        lines.push({ kind: "context", text, oldNo: oldNo++, newNo: newNo++ });
      }
    }
  }
  return { lines, stats: { adds, removes } };
}

export function pairSideBySide(lines: DiffLine[]): Array<{ left?: DiffLine; right?: DiffLine }> {
  const out: Array<{ left?: DiffLine; right?: DiffLine }> = [];
  let i = 0;
  while (i < lines.length) {
    const cur = lines[i];
    if (cur.kind === "context") {
      out.push({ left: cur, right: cur });
      i++;
      continue;
    }
    // Collect run of removes then adds.
    const removes: DiffLine[] = [];
    const adds: DiffLine[] = [];
    while (i < lines.length && lines[i].kind === "remove") removes.push(lines[i++]);
    while (i < lines.length && lines[i].kind === "add") adds.push(lines[i++]);
    const max = Math.max(removes.length, adds.length);
    for (let k = 0; k < max; k++) {
      out.push({ left: removes[k], right: adds[k] });
    }
  }
  return out;
}
