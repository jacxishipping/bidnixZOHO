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
  danger: '#ff453a',
  dangerLight: 'rgba(255,69,58,0.15)',
  warning: '#ffd60a',
  warningLight: 'rgba(255,214,10,0.15)',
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

  // Tab bar
  tabBarBackground: 'rgba(255,255,255,0.96)',
  tabBarBorder: '#dbe3ed',

  // Shadows (Mapped exactly to Stitch Level 1)
  shadowDark: 'rgba(26, 32, 44, 0.05)',
  shadowMid: 'rgba(26, 32, 44, 0.03)',
  overlay: 'rgba(15, 23, 42, 0.18)',
} as const;

export default Colors;
