import type { ReactNode } from 'react';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';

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
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.lg,
    borderRadius: Spacing.cardRadius,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.md,
  },
  eyebrow: {
    marginBottom: 6,
    ...Typography.eyebrow,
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
    minHeight: 36,
    paddingHorizontal: 11,
    paddingVertical: 10,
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
    ...Typography.h3,
    color: Colors.slate,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: Typography.bodySm.lineHeight,
    color: Colors.textSecondary,
  },
  statusBadge: {
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.18)',
    paddingHorizontal: 8,
    paddingVertical: 6,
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
