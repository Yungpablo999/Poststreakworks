import React from 'react';
import { JarvisMascot, type JarvisMood, type JarvisShape } from './jarvis/JarvisMascot';

// Jarvis, the AI assistant: a soft blob with eyes (see jarvis/JarvisMascot).
// It replaced the glowing flame orb, then the violet square. The ghost is
// still the PostStreak brand mascot; don't use it to represent Jarvis.
//
// Kept under its old name so every place that showed Jarvis gets the blob.
// It's alive on its own: it bobs, breathes, blinks and looks around.

interface JarvisOrbProps {
  size?: number;
  mood?: JarvisMood;
  shape?: JarvisShape;
  animated?: boolean;
}

export function JarvisOrb({ size = 32, mood, shape, animated }: JarvisOrbProps) {
  return <JarvisMascot size={size} mood={mood} shape={shape} animated={animated} />;
}
