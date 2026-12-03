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
import { apiFetch, type CourierCollections, type CourierMission } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { STATUS_LABELS } from '@/lib/labels';
import { colors } from '@/lib/theme';

export default function CourierMissionsScreen() {
  const { token, user, logout } = useAuth();
  const router = useRouter();
  const [missions, setMissions] = useState<CourierMission[]>([]);
  const [collections, setCollections] = useState<CourierCollections | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [m, c] = await Promise.all([
        apiFetch<CourierMission[]>('/courier/missions', { token }),
        apiFetch<CourierCollections>('/courier/collections', { token }),
      ]);
      setMissions(m);
      setCollections(c);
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

  async function requestRemittance() {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/courier/remittance/request', {
        method: 'POST',
        token,
        body: JSON.stringify({}),
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  const active = missions.filter((m) =>
    ['ASSIGNED', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED'].includes(
      m.delivery.status,
    ),
  );
  const done = missions.filter((m) =>
    ['DELIVERED', 'RETURNED_TO_STORE', 'CANCELLED'].includes(
      m.delivery.status,
    ),
  );

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={() => void onRefresh()}>
      <BrandTitle subtitle={`Bonjour ${user?.name ?? ''}`} />
      <ErrorBox message={error} />

      {collections ? (
        <Card>
          <Text style={styles.amount}>
            Détenu : {formatFcfa(collections.heldAmount)}
          </Text>
          <Muted>
            Demande en cours : {formatFcfa(collections.requestedAmount)} · Déjà
            reversé : {formatFcfa(collections.remittedAmount)}
          </Muted>
          {collections.heldAmount > 0 ? (
            <Button
              title={busy ? 'Demande…' : 'Demander reversement'}
              onPress={() => void requestRemittance()}
              disabled={busy}
              variant="secondary"
            />
          ) : null}
        </Card>
      ) : null}

      <SectionTitle>En cours ({active.length})</SectionTitle>
      {active.length === 0 ? <Muted>Aucune mission active.</Muted> : null}
      {active.map((m) => (
        <MissionCard
          key={m.id}
          mission={m}
          onPress={() => router.push(`/courier/mission/${m.deliveryId}`)}
        />
      ))}

      <SectionTitle>Terminées ({done.length})</SectionTitle>
      {done.map((m) => (
        <MissionCard
          key={m.id}
          mission={m}
          onPress={() => router.push(`/courier/mission/${m.deliveryId}`)}
        />
      ))}

      <View style={{ marginTop: 16 }}>
        <Button title="Se déconnecter" onPress={() => void logout()} variant="ghost" />
      </View>
    </ScreenScroll>
  );
}

function MissionCard({
  mission,
  onPress,
}: {
  mission: CourierMission;
  onPress: () => void;
}) {
  const d = mission.delivery;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}>
      <Card>
        <Text style={styles.badge}>
          {STATUS_LABELS[d.status] ?? d.status} · {d.trackingCode}
        </Text>
        <Text style={styles.name}>{d.recipientName}</Text>
        <Muted>
          {d.address}
          {d.city ? `, ${d.city}` : ''}
        </Muted>
        <Text style={styles.total}>
          {d.order ? formatFcfa(d.order.total) : '—'}
        </Text>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  amount: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 16,
    color: colors.ink,
    marginBottom: 4,
  },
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
