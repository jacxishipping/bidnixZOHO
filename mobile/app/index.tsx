import { Redirect } from 'expo-router';
import { getDefaultMobileRouteForRole } from '@/lib/role-access';
import { useAuthStore } from '@/store/auth-store';

export default function IndexPage() {
  const hydrated = useAuthStore((state) => state.hydrated);
  const token = useAuthStore((state) => state.token);
  const userRole = useAuthStore((state) => state.user?.role);

  if (!hydrated || (token && !userRole)) {
    return null;
  }

  return <Redirect href={token ? getDefaultMobileRouteForRole(userRole) : '/(auth)/login'} />;
}