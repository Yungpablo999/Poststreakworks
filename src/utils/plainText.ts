// Turns AI-written text into plain text for the clipboard. Replies can carry markdown
// (**bold**, # headings, `code`, [links](…)); people paste them into captions and DMs, where
// the symbols would show. Hashtags, @handles, emoji and snake_case words stay as they are.

export function toPlainText(input: string): string {
  if (!input) return '';
  let s = input.replace(/\r\n?/g, '\n');

  // Code fences: keep what's inside, drop the ``` lines
  s = s.replace(/^[ \t]*```[^\n]*\n?/gm, '');
  // Images ![alt](url) → alt, links [text](url) → text (url), or just the url when they match
  s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_m, text: string, url: string) => (text === url ? url : `${text} (${url})`));

  // Line starts: headings ("# Title", not "#hashtag"), quotes, rules, bullets
  s = s.replace(/^[ \t]{0,3}#{1,6}[ \t]+(.*?)[ \t]*#*[ \t]*$/gm, '$1');
  s = s.replace(/^[ \t]*>[ \t]?/gm, '');
  s = s.replace(/^[ \t]*([-*_])([ \t]*\1){2,}[ \t]*$/gm, '');
  s = s.replace(/^([ \t]*)[*+][ \t]+/gm, '$1- ');

  // Inline: code, bold, italic, strikethrough
  s = s.replace(/`([^`\n]+)`/g, '$1');
  s = s.replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '$2');
  s = s.replace(/(^|[^\w*])\*(?=\S)([^*\n]*?\S)\*(?![\w*])/g, '$1$2');
  s = s.replace(/(^|[^\w])_(?=\S)([^_\n]*?\S)_(?!\w)/g, '$1$2');
  s = s.replace(/~~(?=\S)([^~\n]*?\S)~~/g, '$1');

  // Tidy: no trailing spaces, at most one blank line in a row
  s = s.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n');
  return s.trim();
}
