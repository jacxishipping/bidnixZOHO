import { Redirect } from 'expo-router';
import { View, StyleSheet } from 'react-native';

import { ScreenLoadingState } from '@/components/LoadingState';
import Colors from '@/constants/colors';
import { getDefaultMobileRouteForRole } from '@/lib/role-access';
import { useAuthStore } from '@/store/auth-store';

export default function IndexPage() {
  const hydrated = useAuthStore((state) => state.hydrated);
  const token = useAuthStore((state) => state.token);
  const userRole = useAuthStore((state) => state.user?.role);

  if (!hydrated || (token && !userRole)) {
    return (
      <View style={styles.loaderRoot}>
        <ScreenLoadingState label="Restoring your workspace..." />
      </View>
    );
  }

  return <Redirect href={token ? getDefaultMobileRouteForRole(userRole) : '/(auth)/login'} />;
}

const styles = StyleSheet.create({
  loaderRoot: {
    flex: 1,
    backgroundColor: Colors.background,
  },
});
