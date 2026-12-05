import { useCallback, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Redirect, useFocusEffect } from 'expo-router';
import {
  Card,
  ErrorBox,
  Muted,
  ScreenScroll,
  SectionTitle,
} from '@/components/ui';
import {
  apiFetch,
  buildStockAlerts,
  type Product,
  type StockAlerts,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { canReadStock } from '@/lib/permissions';
import { colors } from '@/lib/theme';

export default function StockScreen() {
  const { token, user } = useAuth();
  const [alerts, setAlerts] = useState<StockAlerts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const allowed = canReadStock(user);

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    try {
      const res = await apiFetch<{ products: Product[] }>('/products', {
        token,
      });
      setAlerts(buildStockAlerts(res.products || []));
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
      <SectionTitle>Alertes stock</SectionTitle>
      <ErrorBox message={error} />
      {alerts ? (
        <Muted>
          Ruptures : {alerts.counts.outOfStock} · Sous seuil :{' '}
          {alerts.counts.lowStock}
        </Muted>
      ) : null}

      <SectionTitle>Ruptures</SectionTitle>
      {alerts?.outOfStock.length === 0 ? <Muted>Aucune.</Muted> : null}
      {alerts?.outOfStock.map((p) => (
        <Card key={p.id}>
          <Text style={styles.sku}>{p.sku}</Text>
          <Text style={styles.name}>{p.name}</Text>
          <Muted>Dispo : {p.quantity}</Muted>
        </Card>
      ))}

      <SectionTitle>Sous seuil</SectionTitle>
      {alerts?.lowStock.length === 0 ? <Muted>Aucune.</Muted> : null}
      {alerts?.lowStock.map((p) => (
        <Card key={p.id}>
          <Text style={styles.sku}>{p.sku}</Text>
          <Text style={styles.name}>{p.name}</Text>
          <Muted>
            Dispo : {p.quantity} · seuil {p.lowStockThreshold}
          </Muted>
        </Card>
      ))}
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  sku: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 12,
    color: colors.muted,
  },
  name: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 15,
    color: colors.ink,
  },
});
