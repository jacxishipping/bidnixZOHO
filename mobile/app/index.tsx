import { Redirect } from 'expo-router';
import { useAuthStore } from '@/store/auth-store';

export default function IndexPage() {
  const token = useAuthStore((state) => state.token);

  return <Redirect href={token ? '/(tabs)/dashboard' : '/(auth)/login'} />;
}