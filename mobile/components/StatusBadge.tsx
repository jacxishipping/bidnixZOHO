import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../constants/colors';

export type Tone = 'success' | 'danger' | 'warning' | 'highlight' | 'muted' | 'primary';

const toneMap: Record<Tone, { bg: string; text: string; border: string }> = {
  success:   { bg: Colors.successLight, text: Colors.success, border: 'rgba(39,174,96,0.18)' },
  danger:    { bg: Colors.dangerLight, text: Colors.danger, border: 'rgba(231,76,60,0.18)' },
  warning:   { bg: Colors.warningLight, text: Colors.warning, border: 'rgba(243,156,18,0.18)' },
  highlight: { bg: Colors.highlightSoftLight, text: Colors.highlightSoft, border: 'rgba(212,160,23,0.18)' },
  muted:     { bg: Colors.surfaceRaised, text: Colors.textSecondary, border: Colors.border },
  primary:   { bg: Colors.primaryLight, text: Colors.primary, border: 'rgba(212,160,23,0.18)' },
};

const statusToneMap: Record<string, Tone> = {
  // Vehicle / lot status
  PENDING:   'warning',
  ACTIVE:    'highlight',
  watching:  'warning',
  bidding:   'highlight',
  WON:       'success',
  LOST:      'danger',
  won:       'success',
  lost:      'danger',
  DELIVERED: 'muted',
  // Bid status
  PLACED:    'primary',
  pending:   'warning',
  submitted: 'primary',
  outbid:    'highlight',
  cancelled: 'muted',
  CANCELLED: 'muted',
  // Generic
  success:   'success',
  failed:    'danger',
  error:     'danger',
  // Auction account status
  INACTIVE:  'muted',
  SUSPENDED: 'danger',
};

interface Props {
  /** Explicit label + tone (lower-level usage) */
  label?: string;
  tone?: Tone;
  /** High-level usage: pass API status string, label + tone are derived automatically */
  status?: string;
}

export const StatusBadge = ({ label, tone, status }: Props) => {
  const resolvedLabel = (label ?? status ?? '').replace(/_/g, ' ');
  const resolvedTone: Tone = tone ?? (status ? (statusToneMap[status] ?? 'muted') : 'muted');
  const { bg, text, border } = toneMap[resolvedTone];
  return (
    <View style={[styles.badge, { backgroundColor: bg, borderColor: border }]}>
      <Text style={[styles.label, { color: text }]}>{resolvedLabel.toUpperCase()}</Text>
    </View>
  );
};

export default StatusBadge;

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  label: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
});
