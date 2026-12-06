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
      <Stack.Screen name="index" options={{ title: 'GEST-ECLAT+' }} />
      <Stack.Screen name="orders" options={{ title: 'Ventes' }} />
      <Stack.Screen name="order/[id]" options={{ title: 'Vente' }} />
      <Stack.Screen name="sale-new" options={{ title: 'Nouvelle vente' }} />
      <Stack.Screen name="stock" options={{ title: 'Stock' }} />
      <Stack.Screen name="deliveries" options={{ title: 'Livraisons' }} />
      <Stack.Screen name="delivery-new" options={{ title: 'Nouvelle livraison' }} />
      <Stack.Screen name="livreurs" options={{ title: 'Livreurs' }} />
      <Stack.Screen name="users" options={{ title: 'Utilisateurs' }} />
      <Stack.Screen name="finance" options={{ title: 'Finances' }} />
      <Stack.Screen name="suppliers" options={{ title: 'Fournisseurs' }} />
      <Stack.Screen name="purchases" options={{ title: 'Achats' }} />
      <Stack.Screen name="expenses" options={{ title: 'Dépenses' }} />
      <Stack.Screen name="treasury" options={{ title: 'Trésorerie' }} />
      <Stack.Screen name="reports" options={{ title: 'Rapports' }} />
    </Stack>
  );
}
