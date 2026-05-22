import type { ReactNode } from 'react';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';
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
  containerStyle?: StyleProp<ViewStyle>;
  titleStyle?: StyleProp<TextStyle>;
};

type HeaderBackPillProps = {
  label: string;
  onPress: () => void;
};

export function HeaderBackPill({ label, onPress }: HeaderBackPillProps) {
  return (
    <TouchableOpacity style={styles.backPill} onPress={onPress} activeOpacity={0.85}>
      <Ionicons name="chevron-back" size={16} color={Colors.highlightSoft} />
      <Text style={styles.backPillText}>{label}</Text>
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
  containerStyle,
  titleStyle,
}: MobileHeaderProps) {
  return (
    <View style={[styles.card, containerStyle]}>
      {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}

      <View style={styles.mainRow}>
        <View style={styles.leftGroup}>
          {backLabel && onBackPress ? (
            <HeaderBackPill label={backLabel} onPress={onBackPress} />
          ) : null}

          <View style={styles.titleCopy}>
            <Text style={[styles.title, titleStyle]} numberOfLines={1}>
              {title}
            </Text>
            {subtitle ? (
              <Text style={styles.subtitle} numberOfLines={2}>
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>

        {statusText || aside ? (
          <View style={styles.rightGroup}>
            {statusText ? (
              <View style={styles.statusBadge}>
                <Text style={styles.statusBadgeText} numberOfLines={1}>
                  {statusText}
                </Text>
              </View>
            ) : null}
            {aside ? <View style={styles.aside}>{aside}</View> : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    borderRadius: 8,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: Colors.slate,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  eyebrow: {
    marginBottom: 6,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: Colors.highlightSoft,
  },
  mainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  leftGroup: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flex: 1,
    gap: 10,
    minWidth: 0,
  },
  titleCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  backPill: {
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
  backPillText: {
    fontSize: 12,
    color: Colors.highlightSoft,
    fontWeight: '700',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.slate,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
    color: Colors.textSecondary,
  },
  statusBadge: {
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.18)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    maxWidth: 140,
  },
  statusBadgeText: {
    fontSize: 11,
    color: Colors.highlightSoft,
    fontWeight: '700',
  },
  aside: {
    justifyContent: 'center',
  },
});
