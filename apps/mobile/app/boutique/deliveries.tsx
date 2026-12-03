import { useCallback, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Redirect, useFocusEffect } from 'expo-router';
import { formatFcfa } from '@eclat-plus/shared';
import {
  Card,
  ErrorBox,
  Muted,
  ScreenScroll,
  SectionTitle,
} from '@/components/ui';
import { apiFetch, type Delivery } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { STATUS_LABELS } from '@/lib/labels';
import { canManageDeliveries } from '@/lib/permissions';
import { colors } from '@/lib/theme';

export default function DeliveriesScreen() {
  const { token, user } = useAuth();
  const [items, setItems] = useState<Delivery[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const allowed = canManageDeliveries(user);

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    try {
      const data = await apiFetch<Delivery[]>('/deliveries?limit=40', {
        token,
      });
      setItems(data);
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
      <SectionTitle>Suivi livraisons</SectionTitle>
      <ErrorBox message={error} />
      {items.length === 0 && !error ? <Muted>Aucune livraison.</Muted> : null}
      {items.map((d) => (
        <Card key={d.id}>
          <Text style={styles.code}>{d.trackingCode}</Text>
          <Muted>{STATUS_LABELS[d.status] ?? d.status}</Muted>
          <Text style={styles.name}>{d.recipientName}</Text>
          <Muted>
            {d.address}
            {d.city ? `, ${d.city}` : ''}
          </Muted>
          {d.order ? (
            <Text style={styles.total}>{formatFcfa(d.order.total)}</Text>
          ) : null}
        </Card>
      ))}
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  code: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 14,
    color: colors.roseDeep,
  },
  name: {
    marginTop: 4,
    fontFamily: 'Manrope_700Bold',
    fontSize: 16,
    color: colors.ink,
  },
  total: {
    marginTop: 6,
    fontFamily: 'Manrope_600SemiBold',
    color: colors.ink,
  },
});
