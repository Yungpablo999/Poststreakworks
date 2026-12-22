import { Circle, HStack, Image, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  accessibilityElement, accessibilityLabel, containerBackground, font, foregroundStyle, frame, lineLimit,
  minimumScaleFactor, offset, opacity, padding, resizable, widgetAccentedRenderingMode, widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

// The home-screen and Lock Screen widget (iPhone). What it says comes from moods.ts through sync.ios.ts.
//
// The function below runs on its own inside the widget, not in the app: it can only use its props and
// what is written inside it (no constants from this file, no imports of ours, no hooks).

/** Saved by the phone as a property list: every value must be real (a null or undefined crashes it) */
export interface StreakWidgetProps {
  title: string;
  line: string;
  short: string;
  colors: string[];
  /** file:// pictures in the folder the app shares with the widget; '' when not there */
  art: string;
  mark: string;
  showMark: boolean;
  days: { letter: string; state: string }[];
  nextArt: string;
  nextIn: string;
  /** The whole widget in one sentence, for VoiceOver */
  spoken: string;
  /** What a tap opens */
  url: string;
}

const StreakWidget = (props: Partial<StreakWidgetProps>, environment: WidgetEnvironment) => {
  'widget';
  // Before the app has been opened once there is nothing to show yet
  const title = props.title || 'PostStreak';
  const line = props.line || 'Open me to begin.';
  const colors = props.colors && props.colors.length ? props.colors : ['#3B1A94', '#6D3BE0', '#B78BFF'];
  const mark = props.mark || '';
  const days = props.days || [];
  const family = environment.widgetFamily;
  const spoken = [
    accessibilityElement('ignore'),
    accessibilityLabel(props.spoken || 'PostStreak. Open the app to begin.'),
    widgetURL(props.url || 'poststreak://home'),
  ];
  const white = foregroundStyle('#FFFFFF');
  // Fills the widget exactly, whatever the size of what is inside (the ghost is taller than the widget)
  const fill = (alignment: 'topLeading' | 'topTrailing' | 'bottomLeading' | 'center') =>
    frame({ minWidth: 0, maxWidth: 10000, minHeight: 0, maxHeight: 10000, alignment });

  if (family === 'accessoryCircular') {
    return (
      <VStack spacing={0} modifiers={[fill('center'), containerBackground('#00000000', 'widget'), ...spoken]}>
        {mark ? <Image uiImage={mark} modifiers={[resizable(), frame({ width: 22, height: 22 })]} /> : null}
        <Text modifiers={[font({ size: 20, weight: 'heavy', design: 'rounded' }), lineLimit(1), minimumScaleFactor(0.5)]}>
          {props.showMark ? title.split(' ')[0] : 'Post'}
        </Text>
      </VStack>
    );
  }
  if (family === 'accessoryRectangular') {
    return (
      <HStack spacing={8} modifiers={[fill('center'), containerBackground('#00000000', 'widget'), ...spoken]}>
        {mark ? <Image uiImage={mark} modifiers={[resizable(), frame({ width: 40, height: 40 })]} /> : null}
        <VStack alignment="leading" spacing={0}>
          <Text modifiers={[font({ size: 18, weight: 'heavy', design: 'rounded' }), lineLimit(1), minimumScaleFactor(0.7)]}>{title}</Text>
          <Text modifiers={[font({ size: 13, weight: 'semibold', design: 'rounded' }), lineLimit(1), minimumScaleFactor(0.7)]}>{line}</Text>
        </VStack>
        <Spacer minLength={0} />
      </HStack>
    );
  }

  const small = family === 'systemSmall';
  const ghost = small ? 148 : 196;
  return (
    <ZStack
      alignment="topLeading"
      modifiers={[
        fill('topLeading'),
        containerBackground(
          { type: 'linearGradient', colors, startPoint: { x: 0, y: 0.2 }, endPoint: { x: 1, y: 0.8 } },
          'widget',
        ),
        ...spoken,
      ]}
    >
      <ZStack modifiers={[fill('topTrailing')]}>
        {props.art ? (
          <Image
            uiImage={props.art}
            modifiers={[
              resizable(),
              // Keep the ghost's own colours on tinted home screens
              widgetAccentedRenderingMode('fullColor'),
              frame({ width: ghost, height: ghost }),
              offset(small ? { x: 24, y: 50 } : { x: 22, y: 10 }),
            ]}
          />
        ) : null}
      </ZStack>
      <VStack alignment="leading" spacing={0} modifiers={[padding({ top: 12, leading: small ? 14 : 16, trailing: small ? 12 : 16 })]}>
        <HStack spacing={5}>
          {props.showMark && mark ? (
            <Image uiImage={mark} modifiers={[resizable(), frame({ width: small ? 20 : 24, height: small ? 20 : 24 })]} />
          ) : null}
          <Text modifiers={[font({ size: small ? 26 : 31, weight: 'heavy', design: 'rounded' }), white, lineLimit(1), minimumScaleFactor(0.6)]}>
            {title}
          </Text>
        </HStack>
        <Text modifiers={[font({ size: small ? 14 : 16, weight: 'semibold', design: 'rounded' }), white, lineLimit(1), minimumScaleFactor(0.8)]}>
          {small ? props.short || line : line}
        </Text>
      </VStack>
      {!small && days.length ? (
        <HStack alignment="bottom" spacing={6} modifiers={[padding({ leading: 16, bottom: 14 }), fill('bottomLeading')]}>
          {days.map((d, i) => (
            <VStack key={i} spacing={4}>
              <Text modifiers={[font({ size: 11, weight: 'heavy', design: 'rounded' }), white]}>{d.letter}</Text>
              {/* Cut-out ticks and rings, so they still read when the phone tints everything one colour */}
              {d.state === 'done' ? (
                <Image systemName="checkmark.circle.fill" modifiers={[font({ size: 23, weight: 'bold' }), white, frame({ width: 25, height: 25 })]} />
              ) : d.state === 'today' ? (
                <Image systemName="circle" modifiers={[font({ size: 23, weight: 'bold' }), white, frame({ width: 25, height: 25 })]} />
              ) : (
                <Circle modifiers={[white, frame({ width: 25, height: 25 }), opacity(0.25)]} />
              )}
            </VStack>
          ))}
          {props.nextArt ? (
            <VStack spacing={4}>
              <Text modifiers={[font({ size: 11, weight: 'heavy', design: 'rounded' }), white]}>{props.nextIn || ''}</Text>
              <Image uiImage={props.nextArt} modifiers={[resizable(), frame({ width: 27, height: 27 })]} />
            </VStack>
          ) : null}
        </HStack>
      ) : null}
    </ZStack>
  );
};

export default createWidget<Partial<StreakWidgetProps>>('StreakWidget', StreakWidget);
