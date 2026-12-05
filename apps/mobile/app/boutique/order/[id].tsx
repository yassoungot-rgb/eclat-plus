import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Redirect, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { formatFcfa } from '@eclat-plus/shared';
import {
  Card,
  ErrorBox,
  LoadingBlock,
  Muted,
  RowBetween,
  ScreenScroll,
  SectionTitle,
} from '@/components/ui';
import { apiFetch, type Order } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PAYMENT_STATUS_LABELS, STATUS_LABELS } from '@/lib/labels';
import { canReadOrders } from '@/lib/permissions';
import { colors } from '@/lib/theme';

export default function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token, user } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const allowed = canReadOrders(user);

  const load = useCallback(async () => {
    if (!token || !id || !allowed) return;
    try {
      const o = await apiFetch<Order>(`/orders/${id}`, { token });
      setOrder(o);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }, [token, id, allowed]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!allowed) {
    return <Redirect href="/boutique" />;
  }

  if (!order && !error) return <LoadingBlock />;

  if (!order) {
    return (
      <ScreenScroll>
        <ErrorBox message={error} />
      </ScreenScroll>
    );
  }

  return (
    <ScreenScroll>
      <Text style={styles.num}>{order.number}</Text>
      <Muted>
        {STATUS_LABELS[order.status] ?? order.status} ·{' '}
        {PAYMENT_STATUS_LABELS[order.paymentStatus] ?? order.paymentStatus}
      </Muted>
      <ErrorBox message={error} />
      <Card>
        <SectionTitle>Client</SectionTitle>
        <Text style={styles.name}>{order.customerName || '—'}</Text>
        <Muted>{order.customerPhone || 'Pas de téléphone'}</Muted>
        {order.deliveryAddress ? (
          <Muted>
            {order.deliveryAddress}
            {order.deliveryCity ? `, ${order.deliveryCity}` : ''}
          </Muted>
        ) : null}
      </Card>
      <Card>
        <SectionTitle>Lignes</SectionTitle>
        {order.items?.map((it) => (
          <View key={it.id} style={{ marginBottom: 6 }}>
            <Text style={styles.item}>
              {it.quantity}× {it.productName}
            </Text>
            <Muted>{formatFcfa(it.lineTotal)}</Muted>
          </View>
        ))}
        <RowBetween left="Total" right={formatFcfa(order.total)} />
      </Card>
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  num: {
    fontFamily: 'Fraunces_600SemiBold',
    fontSize: 24,
    color: colors.ink,
  },
  name: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 16,
    color: colors.ink,
  },
  item: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 14,
    color: colors.ink,
  },
});
