export const Colors = {
  // Backgrounds
  background: '#f7f9fc',
  card: '#ffffff',
  cardAlt: '#f3f6fa',
  cardPressed: '#edf2f7',
  surface: '#f7f9fc',
  surfaceRaised: '#f8fafc',

  // Borders
  border: '#dbe3ed',
  borderSubtle: '#e8edf3',
  borderFocus: 'rgba(212,160,23,0.25)',

  // Brand
  primary: '#d4a017',
  gold: '#d4a017',
  goldDark: '#b8880f',
  primaryLight: 'rgba(212,160,23,0.12)',
  primaryDim: '#9a7610',

  // Slate / Secondary (from Stitch Design System)
  slate: '#1a202c',
  slateDark: '#111827',
  slateLight: '#374151',

  // Dark-mode surface (used in live auction & dark cards)
  darkSurface: '#111827',
  darkCard: '#1f2937',
  darkBorder: 'rgba(255,255,255,0.08)',

  // Inputs
  inputBg: '#ffffff',

  // Text (Mapped to Slate for high-stakes readability)
  textPrimary: '#1a202c',
  textSecondary: '#585e6c',
  textMuted: '#98a2b3',
  textInverse: '#ffffff',

  // Semantic
  success: '#30d158',
  successLight: 'rgba(48,209,88,0.15)',
  successDark: '#16a34a',
  danger: '#ff453a',
  dangerLight: 'rgba(255,69,58,0.15)',
  dangerDark: '#dc2626',
  warning: '#ffd60a',
  warningLight: 'rgba(255,214,10,0.15)',
  warningDark: '#d97706',
  highlight: '#0a84ff',
  highlightLight: 'rgba(10,132,255,0.15)',
  highlightSoft: '#d4a017',
  highlightSoftLight: 'rgba(212,160,23,0.12)',
  brandBlue: '#2f62d6',
  brandBlueDark: '#234fb4',
  brandBlueLight: '#9db7f4',

  // Misc
  white: '#ffffff',
  black: '#000000',
  transparent: 'transparent',

  // Neutral grays (for consistent text hierarchy)
  gray50: '#f9fafb',
  gray100: '#f3f4f6',
  gray200: '#e5e7eb',
  gray300: '#d1d5db',
  gray400: '#9ca3af',
  gray500: '#6b7280',
  gray600: '#4b5563',
  gray700: '#374151',
  gray800: '#1f2937',
  gray900: '#111827',

  // Tab bar
  tabBarBackground: 'rgba(255,255,255,0.96)',
  tabBarBorder: '#dbe3ed',

  // Shadows (Mapped exactly to Stitch Level 1)
  shadowDark: 'rgba(26, 32, 44, 0.05)',
  shadowMid: 'rgba(26, 32, 44, 0.03)',
  overlay: 'rgba(15, 23, 42, 0.18)',
  overlayLight: 'rgba(15, 23, 42, 0.08)',
  overlayMedium: 'rgba(15, 23, 42, 0.48)',
  overlayHeavy: 'rgba(15, 23, 42, 0.82)',
} as const;

export default Colors;
