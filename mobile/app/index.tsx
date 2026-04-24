import { Redirect } from 'expo-router';
import { getDefaultMobileRouteForRole } from '@/lib/role-access';
import { useAuthStore } from '@/store/auth-store';

export default function IndexPage() {
  const token = useAuthStore((state) => state.token);
  const userRole = useAuthStore((state) => state.user?.role);

  return <Redirect href={token ? getDefaultMobileRouteForRole(userRole) : '/(auth)/login'} />;
}