export function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const abs = Math.abs(diff);
  const future = diff < 0;
  const units: [number, string][] = [
    [1000 * 60 * 60 * 24 * 7, "w"],
    [1000 * 60 * 60 * 24, "d"],
    [1000 * 60 * 60, "h"],
    [1000 * 60, "m"],
    [1000, "s"],
  ];
  for (const [ms, label] of units) {
    if (abs >= ms) {
      const n = Math.round(abs / ms);
      return future ? `in ${n}${label}` : `${n}${label} ago`;
    }
  }
  return future ? "soon" : "just now";
}

export function shortTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

const cronHints: Record<string, string> = {
  "0 8 * * 1-5": "Weekdays at 8:00 AM",
  "0 10 * * 1": "Mondays at 10:00 AM",
  "0 9 * * *": "Every day at 9:00 AM",
  "0 * * * *": "Every hour",
  "*/15 * * * *": "Every 15 minutes",
};

export function describeCron(cron: string): string {
  return cronHints[cron] ?? cron;
}
