export const Typography = {
  // Display
  display: { fontSize: 32, lineHeight: 40, fontWeight: '800' as const, letterSpacing: -0.8 },
  h1: { fontSize: 28, lineHeight: 36, fontWeight: '700' as const, letterSpacing: -0.5 },
  h2: { fontSize: 22, lineHeight: 30, fontWeight: '700' as const, letterSpacing: -0.3 },
  h3: { fontSize: 18, lineHeight: 26, fontWeight: '700' as const, letterSpacing: -0.2 },
  h4: { fontSize: 16, lineHeight: 24, fontWeight: '700' as const },
  h5: { fontSize: 14, lineHeight: 20, fontWeight: '700' as const },

  // Body
  bodyLg: { fontSize: 16, lineHeight: 24, fontWeight: '400' as const },
  body: { fontSize: 14, lineHeight: 22, fontWeight: '400' as const },
  bodySm: { fontSize: 13, lineHeight: 20, fontWeight: '400' as const },

  // Labels / UI
  label: { fontSize: 12, lineHeight: 18, fontWeight: '700' as const, letterSpacing: 0.3 },
  labelSm: { fontSize: 11, lineHeight: 16, fontWeight: '700' as const, letterSpacing: 0.5 },
  eyebrow: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700' as const,
    letterSpacing: 0.8,
    textTransform: 'uppercase' as const,
  },

  // Numeric / Bid amounts
  bidLg: { fontSize: 36, lineHeight: 44, fontWeight: '800' as const, letterSpacing: -1 },
  bidMd: { fontSize: 28, lineHeight: 36, fontWeight: '800' as const, letterSpacing: -0.5 },
  bidSm: { fontSize: 20, lineHeight: 28, fontWeight: '700' as const },

  // Mono / codes
  mono: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '600' as const,
    fontVariant: ['tabular-nums'] as const,
  },
} as const;

export default Typography;
