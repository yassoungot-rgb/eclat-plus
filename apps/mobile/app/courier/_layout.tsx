import { Redirect, Stack } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { isCourier } from '@/lib/permissions';
import { LoadingBlock, Screen } from '@/components/ui';
import { colors } from '@/lib/theme';

export default function CourierLayout() {
  const { ready, token, user } = useAuth();

  if (!ready) {
    return (
      <Screen>
        <LoadingBlock />
      </Screen>
    );
  }

  if (!token || !user) {
    return <Redirect href="/login" />;
  }

  if (!isCourier(user) && !user.roles.includes('SUPER_ADMIN')) {
    return <Redirect href="/boutique" />;
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.cream },
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: 'Manrope_700Bold' },
        contentStyle: { backgroundColor: colors.cream },
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Mes courses' }} />
      <Stack.Screen name="mission/[id]" options={{ title: 'Mission' }} />
    </Stack>
  );
}
