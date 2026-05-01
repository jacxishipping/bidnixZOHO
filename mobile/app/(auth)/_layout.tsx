import { Redirect, Stack } from 'expo-router';
import { getDefaultMobileRouteForRole } from '@/lib/role-access';
import { useAuthStore } from '@/store/auth-store';

export default function AuthLayout() {
  const hydrated = useAuthStore((s) => s.hydrated);
  const token = useAuthStore((s) => s.token);
  const userRole = useAuthStore((s) => s.user?.role);

  if (!hydrated || (token && !userRole)) {
    return null;
  }

  if (token) {
    return <Redirect href={getDefaultMobileRouteForRole(userRole)} />;
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="reset-password" />
    </Stack>
  );
}
