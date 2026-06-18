// src/theme.ts
// CCatcher design tokens (from the Figma color scheme). Imported by screens so
// colors stay consistent and are changed in one place.

export const colors = {
  bg: '#0A0B18', // screen background
  text: '#FFFFFF', // main text
  accent: '#06EE57', // score values, primary buttons
  accentInactive: '#8FB99D', // inactive buttons / disabled
  danger: '#F00000', // delete / dissolve / destructive
  linkMuted: '#949494', // boot/login bottom links
  inputBg: '#D9D9D9', // text input fill
  inputText: '#111111', // text typed into a light input
  placeholder: '#808080', // placeholder text
  // Derived helpers
  card: '#121426', // slightly lifted panel over bg
  onAccent: '#0A0B18', // text/!icon on top of an accent-filled button
};

// Pixel display font (the CCatcher wordmark, screen titles, big XP). Loaded at
// the app root via useFonts in app/_layout.tsx.
export const fonts = {
  pixel: 'Silkscreen_700Bold',
  pixelRegular: 'Silkscreen_400Regular',
};

// Shown on the boot + login screens. Not a semver — purely a display label.
export const APP_VERSION = '0.1A';

// Consistent top padding for the screen-title element across all tab screens
// (clears the status bar with breathing room).
export const SCREEN_TOP = 64;
