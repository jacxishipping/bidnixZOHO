import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../constants/colors';

export type Tone = 'success' | 'danger' | 'warning' | 'highlight' | 'muted' | 'primary';

const toneMap: Record<Tone, { bg: string; text: string }> = {
  success:   { bg: Colors.successLight,   text: Colors.success   },
  danger:    { bg: Colors.dangerLight,    text: Colors.danger    },
  warning:   { bg: Colors.warningLight,   text: Colors.warning   },
  highlight: { bg: Colors.highlightSoftLight, text: Colors.highlightSoft },
  muted:     { bg: 'rgba(142,142,147,0.15)', text: Colors.textSecondary },
  primary:   { bg: Colors.primaryLight,   text: Colors.primary   },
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
  const { bg, text } = toneMap[resolvedTone];
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.label, { color: text }]}>{resolvedLabel.toUpperCase()}</Text>
    </View>
  );
};

export default StatusBadge;

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  label: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
});
