import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
import { apiFetch, type Delivery } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { STATUS_LABELS } from '@/lib/labels';
import { colors } from '@/lib/theme';

const STATUSES = [
  'en_préparation',
  'expédiée',
  'en_transit',
  'livrée',
  'non_livrée',
  'annulée',
] as const;

export default function DeliveriesScreen() {
  const { token, user, canAccess } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<Delivery[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const allowed = canAccess('/livraisons');
  const canManageStatus =
    user?.role === 'livreur' ||
    user?.role === 'admin' ||
    user?.role === 'superadmin';

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    try {
      const data = await apiFetch<{ deliveries: Delivery[] }>('/deliveries', {
        token,
      });
      setItems(data.deliveries || []);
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

  async function setStatus(id: string, status: string) {
    if (!token) return;
    setBusyId(id);
    setError(null);
    try {
      await apiFetch(`/deliveries/${id}/status`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ status }),
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusyId(null);
    }
  }

  async function confirmPayment(id: string) {
    if (!token) return;
    setBusyId(id);
    try {
      await apiFetch(`/deliveries/${id}/confirm-payment`, {
        method: 'POST',
        token,
        body: JSON.stringify({}),
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ScreenScroll
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void load().finally(() => setRefreshing(false));
      }}
    >
      <SectionTitle>Livraisons</SectionTitle>
      {user?.role !== 'livreur' ? (
        <Button
          title="Nouvelle livraison"
          onPress={() => router.push('/boutique/delivery-new')}
        />
      ) : null}
      <ErrorBox message={error} />
      {items.length === 0 && !error ? <Muted>Aucune livraison.</Muted> : null}
      {items.map((d) => {
        const locked = ['livrée', 'non_livrée', 'annulée'].includes(d.status);
        return (
          <Card key={d.id}>
            <Text style={styles.code}>{d.trackingCode}</Text>
            <Muted>{STATUS_LABELS[d.status] ?? d.status}</Muted>
            <Text style={styles.name}>{d.customerName}</Text>
            <Muted>
              {d.address}
              {d.city ? `, ${d.city}` : ''}
            </Muted>
            <Text style={styles.total}>{formatFcfa(d.total)}</Text>
            {canManageStatus && !locked ? (
              <View style={styles.chips}>
                {STATUSES.filter((s) => s !== 'annulée' || user?.role !== 'livreur').map(
                  (s) => (
                    <Button
                      key={s}
                      title={STATUS_LABELS[s] || s}
                      variant={d.status === s ? 'primary' : 'secondary'}
                      disabled={busyId === d.id}
                      onPress={() => void setStatus(d.id, s)}
                    />
                  ),
                )}
              </View>
            ) : null}
            {(user?.role === 'admin' || user?.role === 'superadmin') &&
            d.status === 'livrée' &&
            !d.paymentConfirmedAt ? (
              <Button
                title="Confirmer paiement"
                variant="secondary"
                disabled={busyId === d.id}
                onPress={() => void confirmPayment(d.id)}
              />
            ) : null}
          </Card>
        );
      })}
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  code: { fontFamily: 'Manrope_700Bold', fontSize: 14, color: colors.roseDeep },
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
  chips: { marginTop: 8, gap: 6 },
});
