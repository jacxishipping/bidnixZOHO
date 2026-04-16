import { Stack } from 'expo-router';

import Colors from '@/constants/colors';

export default function LotsStackLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        contentStyle: {
          backgroundColor: Colors.background,
        },
      }}
    >
      <Stack.Screen
        name="[id]"
        options={{
          presentation: 'card',
          gestureEnabled: true,
        }}
      />
    </Stack>
  );
}
