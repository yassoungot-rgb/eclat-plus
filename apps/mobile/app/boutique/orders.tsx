import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { formatFcfa } from '@eclat-plus/shared';
import {
  Card,
  ErrorBox,
  Muted,
  ScreenScroll,
  SectionTitle,
} from '@/components/ui';
import { apiFetch, type Order } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PAYMENT_STATUS_LABELS, STATUS_LABELS } from '@/lib/labels';
import { canReadOrders } from '@/lib/permissions';
import { colors } from '@/lib/theme';

export default function OrdersScreen() {
  const { token, user } = useAuth();
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const allowed = canReadOrders(user);

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    try {
      const data = await apiFetch<Order[]>('/orders?limit=40', { token });
      setOrders(data);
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

  if (!allowed) {
    return <Redirect href="/boutique" />;
  }

  return (
    <ScreenScroll
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void load().finally(() => setRefreshing(false));
      }}
    >
      <SectionTitle>Commandes (lecture)</SectionTitle>
      <ErrorBox message={error} />
      {orders.length === 0 && !error ? <Muted>Aucune commande.</Muted> : null}
      {orders.map((o) => (
        <Pressable
          key={o.id}
          onPress={() => router.push(`/boutique/order/${o.id}`)}
          style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
        >
          <Card>
            <Text style={styles.num}>{o.number}</Text>
            <Muted>
              {STATUS_LABELS[o.status] ?? o.status} ·{' '}
              {PAYMENT_STATUS_LABELS[o.paymentStatus] ?? o.paymentStatus}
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
  num: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 15,
    color: colors.roseDeep,
  },
  name: {
    marginTop: 4,
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 15,
    color: colors.ink,
  },
});
