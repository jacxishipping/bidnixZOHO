import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';

interface Props {
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  /** Primary message (alias for title) */
  message?: string;
  title?: string;
  subtitle?: string;
  /** When provided, shows a "Try again" button that calls this handler. */
  onRetry?: () => void;
}

export const EmptyState = ({
  icon = 'archive-outline',
  title,
  message,
  subtitle,
  onRetry,
}: Props) => (
  <View style={styles.container}>
    <View style={styles.card}>
      <View style={styles.eyebrow}>
        <Text style={styles.eyebrowText}>Status</Text>
      </View>
      <View style={styles.iconWrap}>
        <Ionicons name={icon} size={30} color={Colors.highlightSoft} />
      </View>
      <Text style={styles.title}>{title ?? message ?? 'Nothing here yet'}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      {onRetry ? (
        <TouchableOpacity style={styles.retryButton} onPress={onRetry}>
          <Ionicons name="refresh-outline" size={14} color={Colors.highlightSoft} />
          <Text style={styles.retryText}>Try again</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  </View>
);

export default EmptyState;

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingVertical: 64,
    paddingHorizontal: 20,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 24,
    borderRadius: Spacing.cardRadius,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.md,
  },
  eyebrow: {
    alignSelf: 'center',
    marginBottom: 16,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.18)',
  },
  eyebrowText: {
    fontSize: 11,
    color: Colors.highlightSoft,
    fontWeight: '700',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  iconWrap: {
    width: 80,
    height: 80,
    borderRadius: 16,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  title: {
    ...Typography.h3,
    color: Colors.slate,
    textAlign: 'center',
    marginBottom: 6,
  },
  subtitle: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: Typography.body.lineHeight,
    maxWidth: 280,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 16,
    minHeight: Spacing.btnHSm,
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.25)',
  },
  retryText: {
    color: Colors.highlightSoft,
    fontWeight: '700',
    fontSize: 13,
  },
});
