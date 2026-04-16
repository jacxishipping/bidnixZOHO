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
    padding: 16,
    borderRadius: 22,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 10,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 0.22,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 10 },
    elevation: 9,
  },
  backButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 7,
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
    gap: 3,
  },
  eyebrow: {
    fontSize: 10,
    color: Colors.highlightSoft,
    textTransform: 'uppercase',
    letterSpacing: 0.9,
    fontWeight: '700',
  },
  title: {
    fontSize: 25,
    fontWeight: '700',
    color: Colors.textPrimary,
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  aside: {
    alignSelf: 'stretch',
    justifyContent: 'flex-start',
  },
  statusText: {
    fontSize: 11,
    color: Colors.highlightSoft,
    fontWeight: '700',
  },
});