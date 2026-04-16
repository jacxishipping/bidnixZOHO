import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../constants/colors';

interface Props {
  label: string;
  value: string | number;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  /** Optional accent color (defaults to gold) */
  tint?: string;
  /** Legacy: use accent gold border/bg */
  accent?: boolean;
}

export const StatCard = ({ label, value, icon, tint, accent = false }: Props) => {
  const color = tint ?? (accent ? Colors.primary : Colors.textMuted);
  const iconBg = color + '22';
  const valueColor = accent || Boolean(tint) ? color : Colors.textPrimary;
  return (
    <View style={[styles.card, accent && styles.cardAccent, tint ? { borderColor: `${tint}30` } : undefined]}>
      <View style={styles.row}>
        <Text style={styles.label}>{label}</Text>
        <View style={[styles.iconWrap, { backgroundColor: iconBg }]}>
          <Ionicons name={icon} size={14} color={color} />
        </View>
      </View>
      <Text style={[styles.value, { color: valueColor }]}>{value}</Text>
    </View>
  );
};

export default StatCard;

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 10,
  },
  cardAccent: {
    borderColor: 'rgba(212,160,23,0.35)',
    backgroundColor: 'rgba(212,160,23,0.07)',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  iconWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 11,
    color: Colors.textSecondary,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    flex: 1,
  },
  value: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
});

