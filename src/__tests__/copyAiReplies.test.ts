// One-tap copy on what the AI wrote: the text goes to the clipboard as plain text (no markdown
// symbols), the button says "Copied" for a moment, then goes back to "Copy".
import React from 'react';
import { act } from 'react-test-renderer';
import { mount, visibleText } from './helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => true,
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));

const mockSetString = jest.fn(async (_text: string) => true);
jest.mock('expo-clipboard', () => ({ setStringAsync: (text: string) => mockSetString(text), getStringAsync: async () => '' }));

jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const { toPlainText } = require('../utils/plainText');
const { CopyButton, COPIED_MS } = require('../components/ai/CopyButton');
const { ReportAIButton } = require('../components/ai/ReportAIButton');
const { replyText } = require('../jarvis/chat');

beforeEach(() => {
  mockSetString.mockReset();
  mockSetString.mockResolvedValue(true);
});

describe('toPlainText', () => {
  it('drops markdown symbols', () => {
    const md = [
      '## Three hooks',
      '',
      '**Stop scrolling.** This is _the_ one.',
      '* Use `#morningroutine`',
      '+ Read [the guide](https://poststreak.app/guide)',
      '> Post daily',
      '---',
      '```',
      'code here',
      '```',
      '~~old~~ new',
    ].join('\n');
    expect(toPlainText(md)).toBe(
      [
        'Three hooks',
        '',
        'Stop scrolling. This is the one.',
        '- Use #morningroutine',
        '- Read the guide (https://poststreak.app/guide)',
        'Post daily',
        '',
        'code here',
        'old new',
      ].join('\n'),
    );
  });

  it('leaves hashtags, handles, emoji, snake_case and maths alone', () => {
    const text = '#fitness #gymtok @sam_rivers 🔥 my_file_name 2 * 3 = 6';
    expect(toPlainText(text)).toBe(text);
  });

  it('keeps a plain reply exactly as written, minus outer blank space', () => {
    expect(toPlainText('\n  Post at 6pm tonight.\n\nThen reply to comments.  \n')).toBe('Post at 6pm tonight.\n\nThen reply to comments.');
  });
});

describe('replyText (a whole Jarvis reply)', () => {
  it('joins the answer, its list and its caption', () => {
    expect(replyText({ text: 'Try these:', list: ['Hook one', 'Hook two'], caption: 'A caption' })).toBe('Try these:\n\n- Hook one\n- Hook two\n\nA caption');
    expect(replyText({ text: 'Just text' })).toBe('Just text');
  });
});

const copyBtns = (r: Awaited<ReturnType<typeof mount>>) =>
  r.root.findAll(
    (n) => typeof n.type !== 'string' && typeof n.props.onPress === 'function' && typeof n.props.accessibilityLabel === 'string' && /^Cop(y|ied)/.test(n.props.accessibilityLabel),
  );
const copyBtn = (r: Awaited<ReturnType<typeof mount>>) => {
  const found = copyBtns(r);
  if (!found.length) throw new Error('no copy button');
  return found[0];
};

describe('CopyButton', () => {
  it('copies the plain text and shows "Copied", then goes back', async () => {
    const r = await mount(React.createElement(CopyButton, { text: '**Bold** answer', what: 'reply' }));
    expect(visibleText(r)).toBe('Copy');
    expect(copyBtn(r).props.accessibilityLabel).toBe('Copy reply');

    await act(async () => {
      await copyBtn(r).props.onPress();
    });
    expect(mockSetString).toHaveBeenCalledWith('Bold answer');
    expect(visibleText(r)).toBe('Copied');
    expect(copyBtn(r).props.accessibilityLabel).toBe('Copied');

    act(() => jest.advanceTimersByTime(COPIED_MS + 10));
    expect(visibleText(r)).toBe('Copy');
    act(() => r.unmount());
  });

  it('says so when the clipboard refuses', async () => {
    mockSetString.mockRejectedValue(new Error('denied'));
    const r = await mount(React.createElement(CopyButton, { text: 'Hello' }));
    await act(async () => {
      await copyBtn(r).props.onPress();
    });
    expect(visibleText(r)).toBe('Couldn’t copy');
    act(() => r.unmount());
  });
});

describe('AI result row (ReportAIButton)', () => {
  it('has a copy button next to the thumbs', async () => {
    const r = await mount(React.createElement(ReportAIButton, { surface: 'jarvis', content: 'A reply', align: 'left' }));
    expect(copyBtn(r).props.accessibilityLabel).toBe('Copy reply');
    await act(async () => {
      await copyBtn(r).props.onPress();
    });
    expect(mockSetString).toHaveBeenCalledWith('A reply');
    act(() => r.unmount());
  });

  it('leaves it out where the screen has its own copy button', async () => {
    const r = await mount(React.createElement(ReportAIButton, { surface: 'script', content: 'Hook: hi', copy: false }));
    expect(copyBtns(r)).toHaveLength(0);
    act(() => r.unmount());
  });
});
