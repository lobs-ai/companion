// Lazy Shiki loader — keeps the cold-path bundle lean. Only loaded when the
// user opens a diff and highlighting is turned on.

let highlighterPromise: Promise<{
  codeToTokens: (code: string, lang: string) => { tokens: Array<Array<{ content: string; color?: string }>> };
}> | null = null;

const LANG_MAP: Record<string, string> = {
  ts: "typescript",
  tsx: "tsx",
  js: "javascript",
  jsx: "jsx",
  json: "json",
  md: "markdown",
  mdx: "mdx",
  py: "python",
  rs: "rust",
  go: "go",
  swift: "swift",
  css: "css",
  html: "html",
  sh: "shell",
  yml: "yaml",
  yaml: "yaml",
  toml: "toml",
};

export function langFromPath(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return LANG_MAP[ext] ?? "text";
}

export async function getHighlighter() {
  if (!highlighterPromise) {
    highlighterPromise = (async () => {
      const shiki = await import("shiki");
      const hl = await shiki.createHighlighter({
        themes: ["github-dark-dimmed"],
        langs: Object.values(LANG_MAP),
      });
      return {
        codeToTokens: (code: string, lang: string) => {
          const actualLang = hl.getLoadedLanguages().includes(lang as never) ? lang : "text";
          const result = hl.codeToTokens(code, {
            theme: "github-dark-dimmed",
            lang: actualLang as never,
          });
          return { tokens: result.tokens };
        },
      };
    })();
  }
  return highlighterPromise;
}
