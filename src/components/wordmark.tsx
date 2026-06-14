// src/components/wordmark.tsx
// The "CCatcher" pixel wordmark (green leading C, white remainder) used on the
// boot and login screens. Requires the Silkscreen font (loaded at the root).
import { Text, View } from 'react-native';
import { colors, fonts, APP_VERSION } from '../theme';

export function Wordmark({
  size = 38,
  version = false,
}: {
  size?: number;
  version?: boolean;
}) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={{ fontFamily: fonts.pixel, fontSize: size }}>
        <Text style={{ color: colors.accent }}>C</Text>
        <Text style={{ color: colors.text }}>Catcher</Text>
      </Text>
      {version && (
        <Text
          style={{
            fontFamily: fonts.pixel,
            fontSize: Math.round(size * 0.3),
            color: colors.text,
            marginTop: 6,
            letterSpacing: 1,
          }}
        >
          Version {APP_VERSION}
        </Text>
      )}
    </View>
  );
}
