'use client';

import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

interface AiMarkdownProps {
  content: string;
}

/**
 * Safe, lightweight React Markdown renderer designed for structured StudyMate AI exam notes.
 * Pure React JSX output (no dangerouslySetInnerHTML).
 */
export function AiMarkdown({ content }: AiMarkdownProps) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block ```lang
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(<CodeBlock key={`code-${i}`} lang={lang} code={codeLines.join('\n')} />);
      continue;
    }

    // Horizontal rule --- or ***
    if (/^([-*_]){3,}$/.test(trimmed)) {
      blocks.push(
        <div
          key={`hr-${i}`}
          className="my-4 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent"
        />,
      );
      i += 1;
      continue;
    }

    // Headings (# .. ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2].replace(/\s*#+\s*$/, '').trim();
      if (level === 1) {
        blocks.push(
          <h2
            key={`h1-${i}`}
            className="text-lg sm:text-xl font-extrabold text-white mt-5 mb-2.5 pb-2 border-b border-white/10 tracking-tight"
          >
            {renderInline(text)}
          </h2>,
        );
      } else if (level === 2) {
        blocks.push(
          <h3
            key={`h2-${i}`}
            className="flex items-center gap-2.5 text-base sm:text-[17px] font-bold text-white mt-5 mb-2.5 tracking-tight"
          >
            <span className="w-1 h-5 rounded-full bg-gradient-to-b from-indigo-400 to-purple-500 shrink-0" />
            <span>{renderInline(text)}</span>
          </h3>,
        );
      } else if (level === 3) {
        blocks.push(
          <h4
            key={`h3-${i}`}
            className="flex items-center gap-2 text-sm sm:text-[15px] font-bold text-indigo-200 mt-4 mb-2"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
            <span>{renderInline(text)}</span>
          </h4>,
        );
      } else {
        blocks.push(
          <h5
            key={`h4-${i}`}
            className="text-xs sm:text-[13px] font-bold uppercase tracking-wider text-sky-300 mt-3.5 mb-1.5"
          >
            {renderInline(text)}
          </h5>,
        );
      }
      i += 1;
      continue;
    }

    // Markdown table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1].trim())
    ) {
      const parseRow = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());

      const headers = parseRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(parseRow(lines[i]));
        i += 1;
      }

      blocks.push(
        <div
          key={`tbl-${i}`}
          className="my-3 overflow-x-auto rounded-xl border border-white/10 bg-black/25"
        >
          <table className="w-full text-left text-xs sm:text-[13px] border-collapse">
            <thead>
              <tr className="bg-indigo-500/15 border-b border-white/10">
                {headers.map((h, hi) => (
                  <th key={hi} className="px-3.5 py-2.5 font-bold text-indigo-200 whitespace-nowrap">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr
                  key={ri}
                  className={ri % 2 === 1 ? 'bg-white/[0.025] border-t border-white/[0.06]' : 'border-t border-white/[0.06]'}
                >
                  {r.map((cell, ci) => (
                    <td key={ci} className="px-3.5 py-2.5 text-slate-200 leading-relaxed">
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Blockquote (> ...)
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="my-3 pl-4 pr-3.5 py-2.5 rounded-r-xl border-l-2 border-indigo-400 bg-indigo-500/10 text-xs sm:text-[13.5px] text-indigo-100 leading-relaxed space-y-1"
        >
          {quoteLines.map((ql, idx) => (
            <p key={idx}>{renderInline(ql)}</p>
          ))}
        </blockquote>,
      );
      continue;
    }

    // Ordered list (1. ... possibly with indented/nested sub-bullets * ...)
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: Array<{ num: string; text: string; subBullets: string[] }> = [];
      while (i < lines.length) {
        const curRaw = lines[i];
        const curTrim = curRaw.trim();
        const numMatch = curTrim.match(/^(\d+)[.)]\s+(.+)$/);
        if (numMatch) {
          items.push({ num: numMatch[1], text: numMatch[2], subBullets: [] });
          i += 1;
          // Capture nested bullets directly beneath numbered item
          while (i < lines.length) {
            const subRaw = lines[i];
            const subTrim = subRaw.trim();
            if (!subTrim) break;
            const isIndentedBullet = /^(\s+)[*\-•]\s+(.+)$/.test(subRaw);
            const isSubBullet = isIndentedBullet || /^[*\-•]\s+/.test(subTrim);
            if (isSubBullet && !/^\d+[.)]\s+/.test(subTrim)) {
              items[items.length - 1].subBullets.push(subTrim.replace(/^[*\-•]\s+/, ''));
              i += 1;
            } else {
              break;
            }
          }
        } else {
          break;
        }
      }

      blocks.push(
        <ol key={`ol-${i}`} className="my-2.5 space-y-2.5">
          {items.map((item, idx) => (
            <li
              key={idx}
              className="rounded-xl bg-white/[0.03] border border-white/[0.07] px-3.5 py-2.5"
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 w-5 h-5 rounded-md bg-indigo-500/20 border border-indigo-400/35 text-indigo-200 text-[11px] font-bold flex items-center justify-center shrink-0">
                  {item.num}
                </span>
                <div className="text-[13.5px] sm:text-sm text-slate-100 leading-relaxed flex-1">
                  {renderInline(item.text)}
                </div>
              </div>
              {item.subBullets.length > 0 && (
                <ul className="mt-2 ml-7 space-y-1.5">
                  {item.subBullets.map((sb, sbi) => (
                    <li
                      key={sbi}
                      className="flex items-start gap-2 text-xs sm:text-[13.5px] text-slate-300 leading-relaxed"
                    >
                      <span className="mt-2 w-1.5 h-1.5 rounded-full bg-sky-400/80 shrink-0" />
                      <span>{renderInline(sb)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Unordered bullet list (* / - / •)
    if (/^[*\-•]\s+/.test(trimmed)) {
      const items: Array<{ text: string; level: number }> = [];
      while (i < lines.length) {
        const curRaw = lines[i];
        const curTrim = curRaw.trim();
        const bulletMatch = curTrim.match(/^[*\-•]\s+(.+)$/);
        if (!bulletMatch) break;
        const leadingSpaces = curRaw.match(/^\s*/)?.[0].length ?? 0;
        items.push({ text: bulletMatch[1], level: leadingSpaces >= 2 ? 1 : 0 });
        i += 1;
      }

      blocks.push(
        <ul key={`ul-${i}`} className="my-2 space-y-1.5">
          {items.map((item, idx) => (
            <li
              key={idx}
              className={`flex items-start gap-2.5 text-[13.5px] sm:text-sm leading-relaxed ${
                item.level > 0 ? 'ml-5 text-slate-300' : 'text-slate-200'
              }`}
            >
              <span
                className={`mt-2 rounded-full shrink-0 ${
                  item.level > 0
                    ? 'w-1.5 h-1.5 border border-sky-400/70'
                    : 'w-1.5 h-1.5 bg-indigo-400'
                }`}
              />
              <span>{renderInline(item.text)}</span>
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Normal paragraph
    const paraLines: string[] = [];
    while (i < lines.length) {
      const curTrim = lines[i].trim();
      if (
        !curTrim ||
        curTrim.startsWith('```') ||
        /^#{1,4}\s+/.test(curTrim) ||
        /^>\s?/.test(curTrim) ||
        /^[*\-•]\s+/.test(curTrim) ||
        /^\d+[.)]\s+/.test(curTrim) ||
        /^([-*_]){3,}$/.test(curTrim)
      ) {
        break;
      }
      paraLines.push(curTrim);
      i += 1;
    }

    blocks.push(
      <p key={`p-${i}`} className="text-[13.5px] sm:text-sm text-slate-200 leading-relaxed my-2">
        {renderInline(paraLines.join(' '))}
      </p>,
    );
  }

  return <div className="space-y-0.5 break-words">{blocks}</div>;
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    void navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="my-3 rounded-xl border border-white/10 bg-[#050814] overflow-hidden">
      <div className="flex items-center justify-between px-3.5 py-2 bg-white/[0.04] border-b border-white/[0.08] text-[10px] font-mono text-slate-400">
        <span className="uppercase tracking-wider">{lang || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-xs font-mono text-indigo-100 leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

/**
 * Safely renders inline markdown: **bold**, *italic*, `code`, and [link](https://...).
 */
function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern =
    /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^\s)]+)\))/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={keyIdx++} className="font-bold text-white">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={keyIdx++} className="italic text-sky-200 font-medium">
          {token.slice(1, -1)}
        </em>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={keyIdx++}
          className="px-1.5 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-400/25 text-indigo-200 font-mono text-[12px]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (linkMatch) {
        nodes.push(
          <a
            key={keyIdx++}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sky-300 underline underline-offset-2 hover:text-white"
          >
            {linkMatch[1]}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}
