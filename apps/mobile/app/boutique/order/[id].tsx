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
import { apiFetch, type Sale } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { SALE_STATUS_LABELS } from '@/lib/labels';
import { canReadOrders } from '@/lib/permissions';
import { colors } from '@/lib/theme';

export default function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token, user } = useAuth();
  const [sale, setSale] = useState<Sale | null>(null);
  const [error, setError] = useState<string | null>(null);
  const allowed = canReadOrders(user);

  const load = useCallback(async () => {
    if (!token || !id || !allowed) return;
    try {
      const data = await apiFetch<{ sales: Sale[] }>('/sales', { token });
      const found = (data.sales || []).find((s) => s.id === id) || null;
      setSale(found);
      if (!found) setError('Vente introuvable.');
      else setError(null);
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

  if (!sale && !error) return <LoadingBlock />;

  if (!sale) {
    return (
      <ScreenScroll>
        <ErrorBox message={error} />
      </ScreenScroll>
    );
  }

  return (
    <ScreenScroll>
      <Text style={styles.num}>{sale.id}</Text>
      <Muted>
        {SALE_STATUS_LABELS[sale.status] ?? sale.status}
        {sale.paymentMethod ? ` · ${sale.paymentMethod}` : ''}
      </Muted>
      <ErrorBox message={error} />
      <Card>
        <SectionTitle>Client</SectionTitle>
        <Text style={styles.name}>{sale.customerName || '—'}</Text>
        {sale.sellerName ? <Muted>Vendeur : {sale.sellerName}</Muted> : null}
        {sale.note ? <Muted>Note : {sale.note}</Muted> : null}
      </Card>
      <Card>
        <SectionTitle>Lignes</SectionTitle>
        {sale.items?.map((it, idx) => (
          <View key={`${it.productId}-${idx}`} style={{ marginBottom: 6 }}>
            <Text style={styles.item}>
              {it.quantity}× {it.productName}
            </Text>
            <Muted>{formatFcfa(it.lineTotal)}</Muted>
          </View>
        ))}
        <RowBetween left="Sous-total" right={formatFcfa(sale.subtotal)} />
        {sale.reduction ? (
          <RowBetween left="Réduction" right={formatFcfa(sale.reduction)} />
        ) : null}
        {sale.deliveryFee ? (
          <RowBetween
            left="Livraison"
            right={formatFcfa(sale.deliveryFee)}
          />
        ) : null}
        <RowBetween left="Total" right={formatFcfa(sale.total)} />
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
