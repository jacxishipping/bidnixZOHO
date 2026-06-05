import { ReactNode, useEffect, useRef, useState } from 'react';
import {
  Animated,
  ImageResizeMode,
  ImageStyle,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import Colors from '@/constants/colors';
import AnimatedSkeleton from '@/components/AnimatedSkeleton';
import Typography from '@/constants/typography';

type Props = {
  uri?: string | null;
  style: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  resizeMode?: ImageResizeMode;
  placeholderLabel?: string;
  placeholderIcon?: React.ComponentProps<typeof Ionicons>['name'];
  children?: ReactNode;
};

export default function ProgressiveImage({
  uri,
  style,
  imageStyle,
  resizeMode = 'cover',
  placeholderLabel = 'No photo',
  placeholderIcon = 'image-outline',
  children,
}: Props) {
  const fade = useRef(new Animated.Value(uri ? 0 : 1)).current;
  const [loaded, setLoaded] = useState(!uri);

  useEffect(() => {
    setLoaded(!uri);
    fade.setValue(uri ? 0 : 1);
  }, [fade, uri]);

  const handleLoadEnd = () => {
    setLoaded(true);
    Animated.timing(fade, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    }).start();
  };

  return (
    <View style={[styles.container, style]}>
      {uri ? (
        <>
          {!loaded ? <AnimatedSkeleton style={StyleSheet.absoluteFillObject} /> : null}
          <Animated.Image
            source={{ uri }}
            style={[StyleSheet.absoluteFillObject, imageStyle, { opacity: fade }]}
            resizeMode={resizeMode}
            onLoadEnd={handleLoadEnd}
          />
        </>
      ) : (
        <View style={styles.placeholder}>
          <View style={styles.placeholderIconWrap}>
            <Ionicons name={placeholderIcon} size={18} color={Colors.highlightSoft} />
          </View>
          <Text style={styles.placeholderText}>{placeholderLabel}</Text>
        </View>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    backgroundColor: Colors.surfaceRaised,
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  placeholderIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.18)',
  },
  placeholderText: {
    ...Typography.label,
    color: Colors.textSecondary,
  },
});
