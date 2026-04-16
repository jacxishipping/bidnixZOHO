import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import Colors from '@/constants/colors';

type ScreenLoadingStateProps = {
  label?: string;
};

type InlineLoaderProps = {
  label: string;
  tone?: 'highlight' | 'danger' | 'inverse';
};

type MiniSpinnerProps = {
  tone?: 'highlight' | 'danger' | 'inverse';
};

const inlineToneMap = {
  highlight: {
    bg: Colors.highlightSoftLight,
    border: Colors.highlightSoft,
    text: Colors.highlightSoft,
    spinner: Colors.highlightSoft,
  },
  danger: {
    bg: Colors.dangerLight,
    border: Colors.danger,
    text: Colors.danger,
    spinner: Colors.danger,
  },
  inverse: {
    bg: Colors.surfaceRaised,
    border: Colors.border,
    text: Colors.textPrimary,
    spinner: Colors.highlightSoft,
  },
} as const;

export function ScreenLoadingState({ label = 'Loading…' }: ScreenLoadingStateProps) {
  return (
    <View style={styles.screenWrap}>
      <View style={styles.screenCard}>
        <View style={styles.screenIconWrap}>
          <ActivityIndicator color={Colors.highlightSoft} size="small" />
        </View>
        <Text style={styles.screenLabel}>{label}</Text>
      </View>
    </View>
  );
}

export function InlineLoader({ label, tone = 'highlight' }: InlineLoaderProps) {
  const palette = inlineToneMap[tone];

  return (
    <View style={[styles.inlineWrap, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <ActivityIndicator size="small" color={palette.spinner} />
      <Text style={[styles.inlineLabel, { color: palette.text }]}>{label}</Text>
    </View>
  );
}

export function MiniSpinner({ tone = 'highlight' }: MiniSpinnerProps) {
  const palette = inlineToneMap[tone];

  return (
    <View style={[styles.miniWrap, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <ActivityIndicator size="small" color={palette.spinner} />
    </View>
  );
}

const styles = StyleSheet.create({
  screenWrap: {
    paddingHorizontal: 16,
    paddingTop: 24,
  },
  screenCard: {
    borderRadius: 24,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 20,
    paddingVertical: 24,
    alignItems: 'center',
    gap: 12,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 0.22,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  screenIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 18,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  screenLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  inlineWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  inlineLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  miniWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});