import { Fragment, type ReactNode } from "react";

/**
 * Minimal dependency-free markdown renderer.
 * Supports: headings (#..####), paragraphs, bold/italic/inline code/links,
 * fenced code blocks, blockquotes, ordered/unordered lists, horizontal rules.
 * Not a full CommonMark implementation — good enough for our artifacts/docs.
 */

type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "code"; lang?: string; text: string }
  | { kind: "quote"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[] }
  | { kind: "hr" };

function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const out: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code
    const fence = /^```(\w*)\s*$/.exec(line);
    if (fence) {
      const lang = fence[1] || undefined;
      i++;
      const buf: string[] = [];
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        buf.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // skip closing fence
      out.push({ kind: "code", lang, text: buf.join("\n") });
      continue;
    }

    // Blank line
    if (/^\s*$/.test(line)) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^---+\s*$/.test(line) || /^\*\*\*+\s*$/.test(line)) {
      out.push({ kind: "hr" });
      i++;
      continue;
    }

    // Heading
    const heading = /^(#{1,4})\s+(.+)$/.exec(line);
    if (heading) {
      out.push({ kind: "heading", level: heading[1].length, text: heading[2] });
      i++;
      continue;
    }

    // Blockquote
    if (line.startsWith(">")) {
      const buf: string[] = [];
      while (i < lines.length && lines[i].startsWith(">")) {
        buf.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      out.push({ kind: "quote", text: buf.join("\n") });
      continue;
    }

    // Unordered list
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ""));
        i++;
      }
      out.push({ kind: "ul", items });
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ""));
        i++;
      }
      out.push({ kind: "ol", items });
      continue;
    }

    // Paragraph — accumulate until blank line
    const para: string[] = [line];
    i++;
    while (
      i < lines.length &&
      !/^\s*$/.test(lines[i]) &&
      !/^```/.test(lines[i]) &&
      !/^#{1,4}\s/.test(lines[i]) &&
      !lines[i].startsWith(">") &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      para.push(lines[i]);
      i++;
    }
    out.push({ kind: "paragraph", text: para.join(" ") });
  }
  return out;
}

function renderInline(text: string, key = 0): ReactNode {
  // Order matters: code first (escapes other markers), then links, bold, italic.
  const nodes: ReactNode[] = [];
  let idx = 0;
  let k = key;

  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(([^)]+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > idx) nodes.push(text.slice(idx, match.index));
    if (match[1] !== undefined) {
      nodes.push(
        <code
          key={k++}
          className="font-code text-[0.92em] px-1 py-[1px] rounded-[4px] bg-white/[0.06] text-[#C4B5FD] border border-white/[0.08]"
        >
          {match[1]}
        </code>,
      );
    } else if (match[2] !== undefined) {
      nodes.push(<strong key={k++} className="font-semibold text-[#F1F5F9]">{match[2]}</strong>);
    } else if (match[3] !== undefined) {
      nodes.push(<em key={k++} className="italic">{match[3]}</em>);
    } else if (match[4] !== undefined && match[5] !== undefined) {
      nodes.push(
        <a
          key={k++}
          href={match[5]}
          target="_blank"
          rel="noreferrer"
          className="text-[#A5B4FC] underline decoration-[#A5B4FC]/40 hover:decoration-[#A5B4FC]"
        >
          {match[4]}
        </a>,
      );
    }
    idx = match.index + match[0].length;
  }
  if (idx < text.length) nodes.push(text.slice(idx));
  return nodes.map((n, i) => <Fragment key={i}>{n}</Fragment>);
}

interface Props {
  source: string;
  compact?: boolean;
  className?: string;
}

export function Markdown({ source, compact = false, className = "" }: Props) {
  const blocks = parseBlocks(source);
  const gap = compact ? "gap-2" : "gap-3.5";
  return (
    <div className={`flex flex-col ${gap} text-[13.5px] leading-[1.65] text-[#E2E8F0] ${className}`}>
      {blocks.map((b, i) => renderBlock(b, i))}
    </div>
  );
}

function renderBlock(b: Block, key: number): ReactNode {
  switch (b.kind) {
    case "heading": {
      const sizes = ["text-[22px]", "text-[18px]", "text-[15px]", "text-[13.5px]"];
      const cls = `${sizes[b.level - 1] ?? sizes[3]} font-semibold text-[#F1F5F9] mt-1.5 mb-0.5`;
      return (
        <div key={key} className={cls}>
          {renderInline(b.text)}
        </div>
      );
    }
    case "paragraph":
      return (
        <p key={key} className="text-[#E2E8F0]">
          {renderInline(b.text)}
        </p>
      );
    case "code":
      return (
        <pre
          key={key}
          className="font-code text-[12.5px] leading-[1.55] px-3.5 py-3 rounded-[8px] bg-black/40 border border-white/[0.08] overflow-x-auto whitespace-pre text-[#CBD5E1]"
        >
          {b.text}
        </pre>
      );
    case "quote":
      return (
        <blockquote
          key={key}
          className="border-l-2 border-[#6366F1]/50 pl-3.5 text-[#94A3B8] italic"
        >
          {renderInline(b.text)}
        </blockquote>
      );
    case "ul":
      return (
        <ul key={key} className="flex flex-col gap-1.5 pl-5 list-disc marker:text-[#64748B]">
          {b.items.map((it, i) => (
            <li key={i} className="text-[#E2E8F0]">
              {renderInline(it)}
            </li>
          ))}
        </ul>
      );
    case "ol":
      return (
        <ol key={key} className="flex flex-col gap-1.5 pl-5 list-decimal marker:text-[#64748B]">
          {b.items.map((it, i) => (
            <li key={i} className="text-[#E2E8F0]">
              {renderInline(it)}
            </li>
          ))}
        </ol>
      );
    case "hr":
      return <hr key={key} className="border-white/[0.08]" />;
  }
}
