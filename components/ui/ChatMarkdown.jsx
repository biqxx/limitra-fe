'use client';
/* Safe, zero-dependency Markdown renderer for Elo AI chat bubbles.
   Renders pure React elements (no dangerouslySetInnerHTML) for headings,
   paragraphs, bold/italic/code/links, ordered & unordered lists, quotes,
   horizontal rules, and bold-numbered product recommendation blocks. */
import { Fragment } from 'react';

const BOLD_NUMBERED_LINE_RE = /^\s*\*\*\d+\.\s+.+?\*\*\s*$/;
const HEADING_RE = /^(#{1,4})\s+(.+)$/;
const HR_RE = /^\s*(?:---+|\*\*\*+|___+)\s*$/;
const QUOTE_RE = /^>\s?(.*)$/;
const UL_RE = /^\s*[-*•]\s+(.+)$/;
const OL_RE = /^\s*(\d+)[.)]\s+(.+)$/;

function isSafeHref(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) || (trimmed.startsWith('/') && !trimmed.startsWith('//'));
}

function renderInline(text, keyPrefix = 'in') {
  if (!text) return null;
  const str = String(text);
  const tokenRe = /`([^`\n]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*\*\*([^*\n]+?)\*\*\*|\*\*([^*\n]+?)\*\*|__([^_\n]+?)__|~~([^~\n]+?)~~|\*([^\s*](?:[^*\n]*?[^\s*])?)\*/g;
  const out = [];
  let lastIndex = 0;
  let match;
  let idx = 0;

  while ((match = tokenRe.exec(str)) !== null) {
    if (match.index > lastIndex) {
      out.push(str.slice(lastIndex, match.index));
    }
    const key = `${keyPrefix}-${idx++}`;
    if (match[1] !== undefined) {
      out.push(<code key={key} className="chat-md-code">{match[1]}</code>);
    } else if (match[2] !== undefined && match[3] !== undefined) {
      const label = match[2];
      const href = match[3];
      if (isSafeHref(href)) {
        const external = /^https?:\/\//i.test(href);
        out.push(
          <a
            key={key}
            href={href}
            className="chat-md-link"
            target={external ? '_blank' : undefined}
            rel={external ? 'noopener noreferrer' : undefined}
          >
            {label}
          </a>
        );
      } else {
        out.push(label);
      }
    } else if (match[4] !== undefined) {
      out.push(<strong key={key}><em>{match[4]}</em></strong>);
    } else if (match[5] !== undefined) {
      out.push(<strong key={key}>{match[5]}</strong>);
    } else if (match[6] !== undefined) {
      out.push(<strong key={key}>{match[6]}</strong>);
    } else if (match[7] !== undefined) {
      out.push(<del key={key}>{match[7]}</del>);
    } else if (match[8] !== undefined) {
      out.push(<em key={key}>{match[8]}</em>);
    }
    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < str.length) {
    out.push(str.slice(lastIndex));
  }
  return out.length === 1 ? out[0] : out;
}

function renderLines(lines, keyPrefix) {
  return lines.map((line, idx) => (
    <Fragment key={`${keyPrefix}-l-${idx}`}>
      {idx > 0 && <br />}
      {renderInline(line, `${keyPrefix}-l-${idx}`)}
    </Fragment>
  ));
}

function normalizeText(raw) {
  let text = String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\s*\[\[PRODUCT_IDS:[^\]]*\]\]\s*/gi, '')
    .trim();

  // Defensive rescue: if an LLM ever returns bold numbered items collapsed onto
  // a single line (e.g. "...: **1. Item** Desc **2. Item** Desc"), split them
  // into distinct blocks so they still format cleanly.
  if (text && !text.includes('\n') && /\*\*\d+\.\s/.test(text)) {
    text = text
      .replace(/\s+(?=\*\*\d+\.\s)/g, '\n\n')
      .replace(/(\*\*\d+\.\s+[^*\n]+?\*\*)\s+(?=\S)/g, '$1\n');
  }

  return text;
}

function parseBlocks(raw) {
  const text = normalizeText(raw);
  if (!text) return [];

  const lines = text.split('\n');
  const blocks = [];
  let para = [];

  const flushPara = () => {
    if (!para.length) return;
    if (para.length >= 2 && BOLD_NUMBERED_LINE_RE.test(para[0])) {
      blocks.push({
        type: 'pick',
        title: para[0].trim().replace(/^\*\*|\*\*$/g, ''),
        lines: para.slice(1),
      });
    } else {
      blocks.push({ type: 'p', lines: para });
    }
    para = [];
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      flushPara();
      i++;
      continue;
    }

    if (HR_RE.test(trimmed)) {
      flushPara();
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    const headingMatch = trimmed.match(HEADING_RE);
    if (headingMatch) {
      flushPara();
      blocks.push({ type: 'heading', level: headingMatch[1].length, text: headingMatch[2].trim() });
      i++;
      continue;
    }

    if (QUOTE_RE.test(trimmed)) {
      flushPara();
      const qLines = [];
      while (i < lines.length && QUOTE_RE.test(lines[i].trim())) {
        qLines.push(lines[i].trim().replace(QUOTE_RE, '$1'));
        i++;
      }
      blocks.push({ type: 'quote', lines: qLines });
      continue;
    }

    if (UL_RE.test(line)) {
      flushPara();
      const items = [];
      while (i < lines.length) {
        const m = lines[i].match(UL_RE);
        const curTrim = lines[i].trim();
        if (m) {
          items.push([m[1].trim()]);
          i++;
        } else if (
          items.length > 0 &&
          curTrim !== '' &&
          !HR_RE.test(curTrim) &&
          !HEADING_RE.test(curTrim) &&
          !QUOTE_RE.test(curTrim) &&
          !OL_RE.test(lines[i]) &&
          !BOLD_NUMBERED_LINE_RE.test(curTrim)
        ) {
          items[items.length - 1].push(curTrim);
          i++;
        } else if (items.length > 0 && curTrim === '' && i + 1 < lines.length && UL_RE.test(lines[i + 1])) {
          i++;
        } else {
          break;
        }
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    if (OL_RE.test(line)) {
      flushPara();
      const items = [];
      let start = 1;
      while (i < lines.length) {
        const m = lines[i].match(OL_RE);
        const curTrim = lines[i].trim();
        if (m) {
          if (items.length === 0) start = Number(m[1]) || 1;
          items.push([m[2].trim()]);
          i++;
        } else if (
          items.length > 0 &&
          curTrim !== '' &&
          !HR_RE.test(curTrim) &&
          !HEADING_RE.test(curTrim) &&
          !QUOTE_RE.test(curTrim) &&
          !UL_RE.test(lines[i]) &&
          !BOLD_NUMBERED_LINE_RE.test(curTrim)
        ) {
          items[items.length - 1].push(curTrim);
          i++;
        } else if (items.length > 0 && curTrim === '' && i + 1 < lines.length && OL_RE.test(lines[i + 1])) {
          i++;
        } else {
          break;
        }
      }
      blocks.push({ type: 'ol', start, items });
      continue;
    }

    // Start a fresh block whenever a bold numbered pick title appears even if
    // only separated by a single newline from the previous sentence/item.
    if (BOLD_NUMBERED_LINE_RE.test(trimmed) && para.length > 0) {
      flushPara();
    }

    para.push(trimmed);
    i++;
  }

  flushPara();
  return blocks;
}

export function ChatMarkdown({ text, className = '' }) {
  const blocks = parseBlocks(text);
  if (!blocks.length) return null;

  return (
    <div className={'chat-md' + (className ? ` ${className}` : '')}>
      {blocks.map((block, idx) => {
        const key = `b-${idx}`;
        if (block.type === 'heading') {
          return (
            <div key={key} className={`chat-md-h h${block.level}`}>
              {renderInline(block.text, key)}
            </div>
          );
        }
        if (block.type === 'hr') {
          return <hr key={key} className="chat-md-hr" />;
        }
        if (block.type === 'quote') {
          return (
            <blockquote key={key} className="chat-md-quote">
              {renderLines(block.lines, key)}
            </blockquote>
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={key} className="chat-md-list">
              {block.items.map((itemLines, li) => (
                <li key={`${key}-i-${li}`}>{renderLines(itemLines, `${key}-i-${li}`)}</li>
              ))}
            </ul>
          );
        }
        if (block.type === 'ol') {
          return (
            <ol key={key} className="chat-md-list" start={block.start > 1 ? block.start : undefined}>
              {block.items.map((itemLines, li) => (
                <li key={`${key}-i-${li}`}>{renderLines(itemLines, `${key}-i-${li}`)}</li>
              ))}
            </ol>
          );
        }
        if (block.type === 'pick') {
          return (
            <div key={key} className="chat-md-pick">
              <div className="chat-md-pick-head">{renderInline(block.title, `${key}-t`)}</div>
              <div className="chat-md-pick-body">{renderLines(block.lines, `${key}-b`)}</div>
            </div>
          );
        }
        return (
          <p key={key} className="chat-md-p">
            {renderLines(block.lines, key)}
          </p>
        );
      })}
    </div>
  );
}
