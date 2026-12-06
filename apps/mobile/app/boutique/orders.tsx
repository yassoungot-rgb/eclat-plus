import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { formatFcfa } from '@eclat-plus/shared';
import {
  Button,
  Card,
  ErrorBox,
  Muted,
  ScreenScroll,
  SectionTitle,
} from '@/components/ui';
import { apiFetch, type Sale } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { SALE_STATUS_LABELS } from '@/lib/labels';
import { colors } from '@/lib/theme';

export default function OrdersScreen() {
  const { token, canAccess } = useAuth();
  const router = useRouter();
  const [sales, setSales] = useState<Sale[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const allowed = canAccess('/ventes');

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    try {
      const data = await apiFetch<{ sales: Sale[] }>('/sales', { token });
      setSales((data.sales || []).slice(0, 60));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }, [token, allowed]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!allowed) return <Redirect href="/boutique" />;

  return (
    <ScreenScroll
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void load().finally(() => setRefreshing(false));
      }}
    >
      <SectionTitle>Ventes</SectionTitle>
      <Button title="Nouvelle vente" onPress={() => router.push('/boutique/sale-new')} />
      <ErrorBox message={error} />
      {sales.length === 0 && !error ? <Muted>Aucune vente.</Muted> : null}
      {sales.map((o) => (
        <Pressable
          key={o.id}
          onPress={() => router.push(`/boutique/order/${o.id}`)}
          style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
        >
          <Card>
            <Text style={styles.num}>{o.id}</Text>
            <Muted>
              {SALE_STATUS_LABELS[o.status] ?? o.status}
              {o.paymentMethod ? ` · ${o.paymentMethod}` : ''}
              {o.withDelivery ? ' · livraison' : ''}
            </Muted>
            <Text style={styles.name}>
              {o.customerName || 'Client'} · {formatFcfa(o.total)}
            </Text>
          </Card>
        </Pressable>
      ))}
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  num: { fontFamily: 'Manrope_700Bold', fontSize: 15, color: colors.roseDeep },
  name: {
    marginTop: 4,
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 15,
    color: colors.ink,
  },
});
