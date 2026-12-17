// A small markdown reader for AI replies: just what the models actually send.
// Blocks: paragraphs (single line breaks kept), # headings, - / * / + bullets, 1. numbered
// lists, > quotes (shown as plain paragraphs), ``` fences (the code shown as text), --- rules
// (dropped). Inline: **bold** / __bold__, *italic* / _italic_, ~~strike~~, `code`, and
// [links](https://…). Anything else is shown exactly as written. No HTML is ever produced,
// so nothing in a reply can run.

export type Inline = { text: string; bold?: boolean; italic?: boolean; strike?: boolean; code?: boolean; href?: string };
export type Block =
  | { type: 'paragraph'; lines: Inline[][] }
  | { type: 'heading'; level: number; content: Inline[] }
  | { type: 'list'; ordered: boolean; start: number; items: Inline[][] };

type Style = Omit<Inline, 'text'>;

// One alternation per inline form. Italic forms carry the character before them (group 6 / 8),
// so `2 * 3`, snake_case and #hash_tags are left alone.
const INLINE =
  /`([^`\n]+)`|\[([^\]\n]+)\]\(([^)\s]+)\)|(\*\*|__)(?=\S)([\s\S]*?\S)\4|(^|[^\w*])\*(?=\S)([^*\n]*?\S)\*(?![\w*])|(^|[^\w])_(?=\S)([^_\n]*?\S)_(?!\w)|~~(?=\S)([^~\n]*?\S)~~/g;

/** Only web and mail links open; anything else (javascript:, app schemes) stays plain text. */
export const safeHref = (url: string): string | undefined => (/^(https?:\/\/|mailto:)/i.test(url) ? url : undefined);

export function parseInline(src: string, base: Style = {}): Inline[] {
  const out: Inline[] = [];
  const push = (text: string, style: Style = base) => {
    if (!text) return;
    const last = out[out.length - 1];
    const same = last && !last.bold === !style.bold && !last.italic === !style.italic && !last.strike === !style.strike && !last.code === !style.code && last.href === style.href;
    if (same) last.text += text;
    else out.push({ text, ...style });
  };
  const re = new RegExp(INLINE.source, 'g');
  let at = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    push(src.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1] !== undefined) push(m[1], { ...base, code: true });
    else if (m[2] !== undefined) {
      const href = safeHref(m[3]);
      if (href) parseInline(m[2], { ...base, href }).forEach((p) => push(p.text, p));
      else push(m[0]);
    } else if (m[5] !== undefined) parseInline(m[5], { ...base, bold: true }).forEach((p) => push(p.text, p));
    else if (m[7] !== undefined) {
      push(m[6]);
      parseInline(m[7], { ...base, italic: true }).forEach((p) => push(p.text, p));
    } else if (m[9] !== undefined) {
      push(m[8]);
      parseInline(m[9], { ...base, italic: true }).forEach((p) => push(p.text, p));
    } else if (m[10] !== undefined) parseInline(m[10], { ...base, strike: true }).forEach((p) => push(p.text, p));
  }
  push(src.slice(at));
  return out;
}

const BULLET = /^\s*[-*+•]\s+(.*)$/;
const NUMBER = /^\s*(\d{1,3})[.)]\s+(.*)$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const FENCE = /^\s*```/;

export function parseMarkdown(src: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: { ordered: boolean; start: number; items: string[] } | null = null;
  let inFence = false;

  const flushPara = () => {
    if (para.length) blocks.push({ type: 'paragraph', lines: para.map((l) => parseInline(l)) });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push({ type: 'list', ordered: list.ordered, start: list.start, items: list.items.map((i) => parseInline(i)) });
    list = null;
  };
  const flush = () => {
    flushPara();
    flushList();
  };

  for (const raw of (src ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    if (FENCE.test(raw)) {
      inFence = !inFence;
      flush();
      continue;
    }
    if (inFence) {
      if (raw.trim()) blocks.push({ type: 'paragraph', lines: [[{ text: raw, code: true }]] });
      continue;
    }
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) {
      // A blank line ends a paragraph; a list may carry on after one ("1." … blank … "2.")
      flushPara();
      continue;
    }
    if (RULE.test(line)) {
      flush();
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      flush();
      blocks.push({ type: 'heading', level: h[1].length, content: parseInline(h[2]) });
      continue;
    }
    const b = BULLET.exec(line);
    const n = b ? null : NUMBER.exec(line);
    if (b || n) {
      const ordered = !!n;
      flushPara();
      if (!list || list.ordered !== ordered) {
        flushList();
        list = { ordered, start: n ? Number(n[1]) : 1, items: [] };
      }
      list.items.push(b ? b[1] : n![2]);
      continue;
    }
    const text = line.replace(/^\s*>\s?/, '');
    // An indented line right after a list item continues that item
    if (list && !para.length && /^\s{2,}/.test(raw)) {
      list.items[list.items.length - 1] += `\n${text.trim()}`;
      continue;
    }
    flushList();
    para.push(text);
  }
  flush();
  return blocks;
}
