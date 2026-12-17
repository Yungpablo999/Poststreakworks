// Jarvis replies arrive in markdown more and more (GPT-6 Luna, Claude Haiku 5.5). The chat shows
// it formatted (bold, italics, lists, headings, links) instead of raw asterisks, and copying a
// reply still gives plain text.
import React from 'react';
import { StyleSheet, type TextStyle } from 'react-native';
import { act } from 'react-test-renderer';
import { mount, visibleText } from './helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => true,
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));

const { parseInline, parseMarkdown, safeHref } = require('../utils/markdown');
const { Markdown } = require('../components/ai/Markdown');
const { toPlainText } = require('../utils/plainText');

const REPLY = [
  '**The thing I got wrong this week**',
  'I posted at *midnight* for a week.',
  '',
  'What to try:',
  '1. Post at 6pm',
  '2. Reply to every comment',
  '3. Pin your best hook',
  '',
  '- Keep it short',
  '- Read [the guide](https://poststreak.app/guide)',
].join('\n');

describe('parseInline', () => {
  it('reads bold, italic, code, strike and links', () => {
    expect(parseInline('**Bold** and *it* and `x` and ~~no~~ [go](https://a.b)')).toEqual([
      { text: 'Bold', bold: true },
      { text: ' and ' },
      { text: 'it', italic: true },
      { text: ' and ' },
      { text: 'x', code: true },
      { text: ' and ' },
      { text: 'no', strike: true },
      { text: ' ' },
      { text: 'go', href: 'https://a.b' },
    ]);
  });

  it('handles italics inside bold', () => {
    expect(parseInline('**big *deal* here**')).toEqual([
      { text: 'big ', bold: true },
      { text: 'deal', bold: true, italic: true },
      { text: ' here', bold: true },
    ]);
  });

  it('leaves hashtags, snake_case, maths and lone asterisks alone', () => {
    const text = '#gym_tok my_file 2 * 3 = 6 and a * star';
    expect(parseInline(text)).toEqual([{ text }]);
  });

  it('never makes a link out of a non-web scheme', () => {
    expect(safeHref('javascript:alert(1)')).toBeUndefined();
    expect(parseInline('[tap](javascript:alert(1))').some((p: { href?: string }) => p.href)).toBe(false);
    expect(safeHref('mailto:hi@poststreak.app')).toBe('mailto:hi@poststreak.app');
  });
});

describe('parseMarkdown', () => {
  it('splits a reply into paragraphs and lists', () => {
    const blocks = parseMarkdown(REPLY);
    expect(blocks.map((b: { type: string }) => b.type)).toEqual(['paragraph', 'paragraph', 'list', 'list']);
    expect(blocks[0].lines).toHaveLength(2); // a single line break stays a line break
    expect(blocks[2]).toMatchObject({ ordered: true, start: 1 });
    expect(blocks[2].items).toHaveLength(3);
    expect(blocks[3]).toMatchObject({ ordered: false });
  });

  it('keeps a numbered list together across blank lines and keeps its start number', () => {
    const blocks = parseMarkdown('3. Three\n\n4. Four');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ type: 'list', ordered: true, start: 3 });
  });

  it('reads headings, drops rules and shows fenced code as text', () => {
    const blocks = parseMarkdown('## Plan\n---\n```\nnpm test\n```');
    expect(blocks[0]).toMatchObject({ type: 'heading', level: 2, content: [{ text: 'Plan' }] });
    expect(blocks[1]).toMatchObject({ type: 'paragraph', lines: [[{ text: 'npm test', code: true }]] });
    expect(blocks).toHaveLength(2);
  });

  it('copes with empty and unfinished markdown (a reply still streaming in)', () => {
    expect(parseMarkdown('')).toEqual([]);
    expect(parseMarkdown('**half wri')).toEqual([{ type: 'paragraph', lines: [[{ text: '**half wri' }]] }]);
  });
});

describe('<Markdown> in a Jarvis bubble', () => {
  const styleOf = (node: { props: { style?: unknown } }): TextStyle => StyleSheet.flatten(node.props.style as TextStyle) ?? {};

  it('shows no markdown symbols, bolds the bold and numbers the list', async () => {
    const r = await mount(React.createElement(Markdown, { text: REPLY, style: { fontSize: 15, color: '#111' } }));
    const text = visibleText(r);
    expect(text).not.toContain('**');
    expect(text).not.toContain('](');
    expect(text).toContain('The thing I got wrong this week');
    ['1.', '2.', '3.', '•'].forEach((marker) => expect(text).toContain(marker));

    // The spans are the app's own Text, so the brand font picks the ExtraBold / Italic face
    const span = (t: string) => r.root.findAll((n) => typeof n.type !== 'string' && n.props.children === t)[0];
    expect(styleOf(span('The thing I got wrong this week')).fontWeight).toBe('800');
    expect(styleOf(span('midnight')).fontStyle).toBe('italic');

    const links = r.root.findAll((n) => typeof n.type !== 'string' && n.props.accessibilityRole === 'link' && typeof n.props.onPress === 'function');
    expect(links.length).toBeGreaterThan(0);
    act(() => r.unmount());
  });

  it('copying the same reply gives plain text', () => {
    const plain = toPlainText(REPLY);
    expect(plain).not.toContain('**');
    expect(plain).toContain('The thing I got wrong this week');
    expect(plain).toContain('1. Post at 6pm');
    expect(plain).toContain('Read the guide (https://poststreak.app/guide)');
  });
});
