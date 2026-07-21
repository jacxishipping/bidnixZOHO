import type { ReactNode } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import Colors from '@/constants/colors';

type Props = {
  title: string;
  leftLabel?: string;
  onLeftPress?: () => void;
  rightLabel?: string;
  onRightPress?: () => void;
  rightNode?: ReactNode;
};

export default function ReferenceTopBar({
  title,
  leftLabel,
  onLeftPress,
  rightLabel,
  onRightPress,
  rightNode,
}: Props) {
  return (
    <View style={styles.bar}>
      <View style={styles.side}>
        {leftLabel && onLeftPress ? (
          <TouchableOpacity style={styles.sideButton} onPress={onLeftPress}>
            <Ionicons name="chevron-back" size={22} color={Colors.white} />
            <Text style={styles.sideText}>{leftLabel}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>

      <View style={[styles.side, styles.sideRight]}>
        {rightNode ? rightNode : null}
        {!rightNode && rightLabel && onRightPress ? (
          <TouchableOpacity style={styles.sideButtonRight} onPress={onRightPress}>
            <Text style={styles.sideText}>{rightLabel}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 78,
    paddingTop: 14,
    paddingHorizontal: 12,
    backgroundColor: Colors.brandBlue,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: Colors.brandBlueDark,
  },
  side: {
    width: 96,
    justifyContent: 'center',
  },
  sideRight: {
    alignItems: 'flex-end',
  },
  sideButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  sideButtonRight: {
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  sideText: {
    fontSize: 14,
    fontWeight: '500',
    color: Colors.white,
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontSize: 18,
    fontWeight: '700',
    color: Colors.white,
    letterSpacing: -0.2,
  },
});
