import type { ReactNode } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import Colors from '@/constants/colors';

type MobileHeaderProps = {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  statusText?: string;
  backLabel?: string;
  onBackPress?: () => void;
  aside?: ReactNode;
};

type HeaderBackPillProps = {
  label: string;
  onPress: () => void;
};

export function HeaderBackPill({ label, onPress }: HeaderBackPillProps) {
  return (
    <TouchableOpacity style={styles.backButton} onPress={onPress}>
      <Ionicons name="chevron-back" size={16} color={Colors.highlightSoft} />
      <Text style={styles.backText}>{label}</Text>
    </TouchableOpacity>
  );
}

export default function MobileHeader({
  eyebrow,
  title,
  subtitle,
  statusText,
  backLabel,
  onBackPress,
  aside,
}: MobileHeaderProps) {
  return (
    <View style={styles.card}>
      {backLabel && onBackPress ? <HeaderBackPill label={backLabel} onPress={onBackPress} /> : null}
      <View style={styles.mainRow}>
        <View style={styles.copy}>
          {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {aside ? <View style={styles.aside}>{aside}</View> : null}
      </View>
      {statusText ? <Text style={styles.statusText}>{statusText}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 18,
    paddingVertical: 18,
    borderRadius: 20,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 12,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  backButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  backText: {
    fontSize: 12,
    color: Colors.highlightSoft,
    fontWeight: '700',
  },
  mainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  copy: {
    flex: 1,
    gap: 5,
  },
  eyebrow: {
    fontSize: 11,
    color: Colors.highlightSoft,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    fontWeight: '700',
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: Colors.textPrimary,
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 19,
  },
  aside: {
    alignSelf: 'stretch',
    justifyContent: 'flex-start',
  },
  statusText: {
    fontSize: 12,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
});