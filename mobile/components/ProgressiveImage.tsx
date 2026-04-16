import { ReactNode, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Image,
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
          <Ionicons name={placeholderIcon} size={18} color={Colors.textMuted} />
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
    backgroundColor: Colors.inputBg,
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.inputBg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  placeholderText: {
    fontSize: 12,
    color: Colors.textMuted,
  },
});