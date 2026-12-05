import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { formatFcfa } from '@eclat-plus/shared';
import {
  BrandTitle,
  Button,
  Card,
  ErrorBox,
  Muted,
  ScreenScroll,
  SectionTitle,
} from '@/components/ui';
import { apiFetch, type Delivery } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  COURIER_ACTIVE_STATUSES,
  COURIER_DONE_STATUSES,
  STATUS_LABELS,
} from '@/lib/labels';
import { colors } from '@/lib/theme';

export default function CourierMissionsScreen() {
  const { token, user, logout } = useAuth();
  const router = useRouter();
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiFetch<{ deliveries: Delivery[] }>(
        '/deliveries/mine',
        { token },
      );
      setDeliveries(res.deliveries || []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const active = deliveries.filter((d) =>
    (COURIER_ACTIVE_STATUSES as readonly string[]).includes(d.status),
  );
  const done = deliveries.filter((d) =>
    (COURIER_DONE_STATUSES as readonly string[]).includes(d.status),
  );

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={() => void onRefresh()}>
      <BrandTitle subtitle={`Bonjour ${user?.name ?? ''}`} />
      <ErrorBox message={error} />

      <SectionTitle>En cours ({active.length})</SectionTitle>
      {active.length === 0 ? <Muted>Aucune mission active.</Muted> : null}
      {active.map((d) => (
        <MissionCard
          key={d.id}
          delivery={d}
          onPress={() => router.push(`/courier/mission/${d.id}`)}
        />
      ))}

      <SectionTitle>Terminées ({done.length})</SectionTitle>
      {done.map((d) => (
        <MissionCard
          key={d.id}
          delivery={d}
          onPress={() => router.push(`/courier/mission/${d.id}`)}
        />
      ))}

      <View style={{ marginTop: 16 }}>
        <Button
          title="Se déconnecter"
          onPress={() => void logout()}
          variant="ghost"
        />
      </View>
    </ScreenScroll>
  );
}

function MissionCard({
  delivery,
  onPress,
}: {
  delivery: Delivery;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
    >
      <Card>
        <Text style={styles.badge}>
          {STATUS_LABELS[delivery.status] ?? delivery.status} ·{' '}
          {delivery.trackingCode}
        </Text>
        <Text style={styles.name}>{delivery.customerName}</Text>
        <Muted>
          {delivery.address}
          {delivery.city ? `, ${delivery.city}` : ''}
        </Muted>
        <Text style={styles.total}>{formatFcfa(delivery.total)}</Text>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 12,
    color: colors.muted,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  name: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 17,
    color: colors.ink,
  },
  total: {
    marginTop: 8,
    fontFamily: 'Manrope_700Bold',
    fontSize: 15,
    color: colors.roseDeep,
  },
});
