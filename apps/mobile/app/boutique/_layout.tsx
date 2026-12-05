import { Redirect, Stack } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { isCourierOnly } from '@/lib/permissions';
import { LoadingBlock, Screen } from '@/components/ui';
import { colors } from '@/lib/theme';

export default function BoutiqueLayout() {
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

  if (isCourierOnly(user)) {
    return <Redirect href="/courier" />;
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
      <Stack.Screen name="index" options={{ title: 'ECLAT-PLUS' }} />
      <Stack.Screen name="orders" options={{ title: 'Commandes' }} />
      <Stack.Screen name="order/[id]" options={{ title: 'Commande' }} />
      <Stack.Screen name="stock" options={{ title: 'Stocks' }} />
      <Stack.Screen name="deliveries" options={{ title: 'Livraisons' }} />
      <Stack.Screen name="finance" options={{ title: 'Encaissements' }} />
      <Stack.Screen name="reports" options={{ title: 'Rapports' }} />
    </Stack>
  );
}
