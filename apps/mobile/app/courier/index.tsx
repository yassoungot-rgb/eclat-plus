import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { formatFcfa } from '@eclat-plus/shared';
import { LivreurStatusPicker } from '@/components/livreur-status-picker';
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
  COURIER_DONE_STATUSES,
  STATUS_LABELS,
  isLivreurLockedStatus,
  type LivreurStatusValue,
} from '@/lib/labels';
import {
  computeLivreurSituationDuJour,
  type LivreurSituationDuJour,
} from '@/lib/livreur-situation';
import { colors } from '@/lib/theme';

export default function CourierMissionsScreen() {
  const { token, user, logout } = useAuth();
  const router = useRouter();
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [situation, setSituation] = useState<LivreurSituationDuJour | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiFetch<{ deliveries: Delivery[] }>(
        '/deliveries/mine',
        { token },
      );
      const list = res.deliveries || [];
      setDeliveries(list);

      let nextSituation = computeLivreurSituationDuJour(
        list.map((d) => ({
          status: d.status,
          total: d.total,
          deliveryFee: d.deliveryFee,
          createdAt: d.createdAt,
          updatedAt: d.updatedAt,
          deliveredAt: d.deliveredAt,
        })),
      );
      try {
        const sit = await apiFetch<{ situation: LivreurSituationDuJour }>(
          '/deliveries/mine/situation-du-jour',
          { token },
        );
        if (sit?.situation) nextSituation = sit.situation;
      } catch {
        // Endpoint may not be live yet — local compute stays as fallback.
      }
      setSituation(nextSituation);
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

  async function applyStatus(d: Delivery, status: LivreurStatusValue) {
    if (!token) return;
    setBusyId(d.id);
    setError(null);
    try {
      await apiFetch<{ delivery: Delivery }>(`/deliveries/${d.id}/status`, {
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

  const pending = deliveries.filter((d) => !isLivreurLockedStatus(d.status));
  const done = deliveries.filter((d) =>
    (COURIER_DONE_STATUSES as readonly string[]).includes(d.status),
  );

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={() => void onRefresh()}>
      <BrandTitle subtitle={`Bonjour ${user?.name ?? ''}`} />
      <Muted>
        Choisissez un statut, confirmez, puis validez. « Livré et payé » et
        « Annulé » verrouillent la course.
      </Muted>
      <ErrorBox message={error} />

      {situation ? (
        <Card>
          <Text style={styles.situationTitle}>Situation journalière</Text>
          <Muted>Aujourd’hui · {situation.date}</Muted>
          <View style={styles.situationGrid}>
            <SituationStat
              label="Confirmées"
              hint="Livré et payé"
              value={situation.confirmées.salesTotal}
              count={situation.confirmées.count}
            />
            <SituationStat
              label="Annulées"
              hint="Annulé"
              value={situation.annulées.salesTotal}
              count={situation.annulées.count}
            />
            <SituationStat
              label="Non livrées"
              hint="Reporté / ouvert / non livré"
              value={situation.nonLivrées.salesTotal}
              count={situation.nonLivrées.count}
            />
            <SituationStat
              label="Frais livraison"
              hint="Cumul du jour"
              value={situation.fraisLivraison.total}
              count={situation.fraisLivraison.count}
            />
          </View>
        </Card>
      ) : null}

      <SectionTitle>À valider ({pending.length})</SectionTitle>
      {pending.length === 0 ? <Muted>Aucune course ouverte.</Muted> : null}
      {pending.map((d) => (
        <Card key={d.id}>
          <Pressable
            onPress={() => router.push(`/courier/mission/${d.id}`)}
            style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
          >
            <Text style={styles.badge}>
              {STATUS_LABELS[d.status] ?? d.status} · {d.trackingCode}
            </Text>
            <Text style={styles.name}>{d.customerName}</Text>
            <Muted>
              {d.address}
              {d.city ? `, ${d.city}` : ''}
            </Muted>
            <Text style={styles.total}>{formatFcfa(d.total)}</Text>
          </Pressable>
          <LivreurStatusPicker
            currentStatus={d.status}
            trackingCode={d.trackingCode}
            saleId={d.saleId}
            busy={busyId === d.id}
            onConfirm={(status) => applyStatus(d, status)}
          />
        </Card>
      ))}

      <SectionTitle>Terminées / verrouillées ({done.length})</SectionTitle>
      {done.map((d) => (
        <Pressable
          key={d.id}
          onPress={() => router.push(`/courier/mission/${d.id}`)}
          style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
        >
          <Card>
            <Text style={styles.badge}>
              {STATUS_LABELS[d.status] ?? d.status} · {d.trackingCode}
            </Text>
            <Text style={styles.name}>{d.customerName}</Text>
            <Muted>Verrouillé</Muted>
            <Text style={styles.total}>{formatFcfa(d.total)}</Text>
          </Card>
        </Pressable>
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

function SituationStat({
  label,
  hint,
  value,
  count,
}: {
  label: string;
  hint: string;
  value: number;
  count: number;
}) {
  return (
    <View style={styles.situationStat}>
      <Text style={styles.situationLabel}>{label}</Text>
      <Text style={styles.situationValue}>{formatFcfa(value)}</Text>
      <Text style={styles.situationHint}>
        {count} · {hint}
      </Text>
    </View>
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
  situationTitle: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 16,
    color: colors.ink,
    marginBottom: 2,
  },
  situationGrid: {
    marginTop: 12,
    gap: 10,
  },
  situationStat: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: 10,
  },
  situationLabel: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 12,
    color: colors.muted,
    textTransform: 'uppercase',
  },
  situationValue: {
    marginTop: 2,
    fontFamily: 'Fraunces_600SemiBold',
    fontSize: 20,
    color: colors.ink,
  },
  situationHint: {
    marginTop: 2,
    fontFamily: 'Manrope_500Medium',
    fontSize: 12,
    color: colors.muted,
  },
});
