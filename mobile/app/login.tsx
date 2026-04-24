import { Redirect } from 'expo-router';

export default function LegacyLoginScreen() {
  return <Redirect href="/(auth)/login" />;
}
