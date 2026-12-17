import React, { useMemo } from 'react';
import { Linking, Platform, StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';
import { Text } from '../ui/AppText';
import { ds } from '../../theme/colors';
import { parseInline, parseMarkdown, type Inline } from '../../utils/markdown';

// Shows an AI reply's markdown (bold, italics, lists, headings, links) in the app's own font
// and colours, on iOS, Android and the web. Built on src/utils/markdown.ts, which only ever
// makes text: nothing in a reply can run. The copy button copies plain text (toPlainText).

const open = (href: string) => {
  Linking.openURL(href).catch(() => {});
};

function Spans({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) => {
        const style: TextStyle[] = [];
        if (p.bold) style.push(styles.bold);
        if (p.italic) style.push(styles.italic);
        if (p.strike) style.push(styles.strike);
        if (p.code) style.push(styles.code);
        if (p.href) style.push(styles.link);
        return (
          <Text
            key={i}
            style={style}
            {...(p.href ? { onPress: () => open(p.href!), accessibilityRole: 'link' as const, ...(Platform.OS === 'web' ? { href: p.href, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } : {}) } : {})}
          >
            {p.text}
          </Text>
        );
      })}
    </>
  );
}

/** One line of inline markdown (no blocks), e.g. a list item Jarvis sent on its own */
export function MarkdownInline({ text, style }: { text: string; style?: StyleProp<TextStyle> }) {
  const parts = useMemo(() => parseInline(text), [text]);
  return (
    <Text style={style}>
      <Spans parts={parts} />
    </Text>
  );
}

/** A whole reply. `style` is the body text style (size, colour, line height). */
export function Markdown({ text, style }: { text: string; style?: StyleProp<TextStyle> }) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  const flat = StyleSheet.flatten(style) ?? {};
  const fontSize = flat.fontSize ?? 15;
  return (
    <View style={styles.blocks}>
      {blocks.map((b, i) => {
        if (b.type === 'heading') {
          return (
            <Text key={i} style={[style, styles.heading, { fontSize: fontSize + (b.level <= 2 ? 2 : 1) }]} accessibilityRole="header">
              <Spans parts={b.content} />
            </Text>
          );
        }
        if (b.type === 'list') {
          return (
            <View key={i} style={styles.list}>
              {b.items.map((item, j) => (
                <View key={j} style={styles.item}>
                  <Text style={[style, styles.marker, b.ordered ? { minWidth: fontSize * 1.3 } : null]}>{b.ordered ? `${b.start + j}.` : '•'}</Text>
                  <Text style={[style, styles.itemText]}>
                    <Spans parts={item} />
                  </Text>
                </View>
              ))}
            </View>
          );
        }
        return (
          <Text key={i} style={style}>
            {b.lines.map((line, j) => (
              <React.Fragment key={j}>
                {j > 0 ? '\n' : null}
                <Spans parts={line} />
              </React.Fragment>
            ))}
          </Text>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  blocks: { gap: 8 },
  heading: { fontWeight: '800', letterSpacing: -0.2 },
  bold: { fontWeight: '800' },
  italic: { fontStyle: 'italic' },
  strike: { textDecorationLine: 'line-through' },
  code: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, monospace' }), backgroundColor: 'rgba(91, 62, 232, 0.08)' },
  link: { color: ds.purple, textDecorationLine: 'underline' },
  list: { gap: 4 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  marker: { color: ds.purple, fontWeight: '800' },
  itemText: { flex: 1, minWidth: 0 },
});
