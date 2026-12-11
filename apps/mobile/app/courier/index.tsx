import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type AppStateStatus,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { formatFcfa } from '@eclat-plus/shared';
import { LivreurStatusPicker } from '@/components/livreur-status-picker';
import {
  BrandTitle,
  Button,
  ErrorBox,
  Muted,
  ScreenScroll,
} from '@/components/ui';
import { apiFetch, type Delivery } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  countNewDeliveries,
  loadSeenDeliveryIds,
  markAllSeen,
  saveSeenDeliveryIds,
} from '@/lib/courier-seen';
import {
  COURIER_DONE_STATUSES,
  STATUS_LABELS,
  isLivreurLockedStatus,
  type LivreurStatusValue,
} from '@/lib/labels';
import {
  computeLivreurSituationDuJour,
  shiftDayKey,
  todayKey,
  validationDayKey,
  type LivreurSituationDuJour,
} from '@/lib/livreur-situation';
import { colors, courierZones } from '@/lib/theme';

const POLL_MS = 20_000;

export default function CourierMissionsScreen() {
  const { token, user, logout } = useAuth();
  const router = useRouter();
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [situation, setSituation] = useState<LivreurSituationDuJour | null>(
    null,
  );
  const [seenIds, setSeenIds] = useState<Set<string>>(new Set());
  const [seenReady, setSeenReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [situationDay, setSituationDay] = useState(todayKey);
  const [validatedDay, setValidatedDay] = useState(todayKey);
  const seenRef = useRef(seenIds);
  seenRef.current = seenIds;

  useEffect(() => {
    void (async () => {
      const seen = await loadSeenDeliveryIds();
      setSeenIds(seen);
      setSeenReady(true);
    })();
  }, []);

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
        situationDay,
      );
      try {
        const sit = await apiFetch<{ situation: LivreurSituationDuJour }>(
          `/deliveries/mine/situation-du-jour?date=${encodeURIComponent(situationDay)}`,
          { token },
        );
        if (sit?.situation) nextSituation = sit.situation;
      } catch {
        /* local fallback */
      }
      setSituation(nextSituation);
      setError(null);

      // First sync on device: seed current courses as seen (no false flood).
      if (seenReady && seenRef.current.size === 0 && list.length > 0) {
        const seeded = markAllSeen(list, new Set());
        setSeenIds(seeded);
        await saveSeenDeliveryIds(seeded);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }, [token, seenReady, situationDay]);

  useFocusEffect(
    useCallback(() => {
      void load();
      const id = setInterval(() => void load(), POLL_MS);
      return () => clearInterval(id);
    }, [load]),
  );

  useEffect(() => {
    const onChange = (state: AppStateStatus) => {
      if (state === 'active') void load();
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, [load]);

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function acknowledgeNew() {
    const next = markAllSeen(deliveries, seenIds);
    setSeenIds(next);
    await saveSeenDeliveryIds(next);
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
  const doneAll = deliveries.filter((d) =>
    (COURIER_DONE_STATUSES as readonly string[]).includes(d.status),
  );
  const done = doneAll.filter((d) => validationDayKey(d) === validatedDay);
  const isTodayValidated = validatedDay === todayKey();
  const isTodaySituation = situationDay === todayKey();
  const newCount = seenReady ? countNewDeliveries(deliveries, seenIds) : 0;

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={() => void onRefresh()}>
      <BrandTitle subtitle={`Bonjour ${user?.name ?? ''}`} />
      <Muted>
        Choisissez un statut, confirmez, puis validez. « Livré et payé » et
        « Annulé » verrouillent la course.
      </Muted>
      <ErrorBox message={error} />

      {newCount > 0 ? (
        <Pressable
          onPress={() => void acknowledgeNew()}
          style={({ pressed }) => [
            styles.notifBanner,
            { opacity: pressed ? 0.9 : 1 },
          ]}
        >
          <View style={styles.notifBadge}>
            <Text style={styles.notifBadgeText}>{newCount}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.notifTitle}>
              {newCount === 1
                ? '1 nouvelle livraison assignée'
                : `${newCount} nouvelles livraisons assignées`}
            </Text>
            <Text style={styles.notifHint}>Appuyer pour marquer comme vues</Text>
          </View>
        </Pressable>
      ) : null}

      {/* 1 — Situation journalière (mint logo) */}
      {situation ? (
        <View
          style={[
            styles.zone,
            {
              backgroundColor: courierZones.situation.bg,
              borderColor: courierZones.situation.border,
            },
          ]}
        >
          <Text
            style={[styles.zoneTitle, { color: courierZones.situation.title }]}
          >
            Situation journalière
          </Text>
          <View style={{ marginBottom: 8 }}>
            <Muted>
              {isTodaySituation
                ? 'Aujourd’hui (par défaut). Choisissez une date pour un autre jour.'
                : `Jour sélectionné · ${situationDay}`}
            </Muted>
          </View>
          <View style={styles.dateRow}>
            <Pressable
              onPress={() => setSituationDay((d) => shiftDayKey(d, -1))}
              style={({ pressed }) => [
                styles.dateNav,
                { opacity: pressed ? 0.75 : 1 },
              ]}
              accessibilityLabel="Jour précédent (situation)"
            >
              <Text style={styles.dateNavText}>‹</Text>
            </Pressable>
            <TextInput
              value={situationDay}
              onChangeText={(t) => {
                const next = t.trim();
                if (/^\d{4}-\d{2}-\d{2}$/.test(next)) setSituationDay(next);
                else if (next.length <= 10) setSituationDay(next);
              }}
              onBlur={() => {
                if (!/^\d{4}-\d{2}-\d{2}$/.test(situationDay)) {
                  setSituationDay(todayKey());
                }
              }}
              keyboardType="numbers-and-punctuation"
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="AAAA-MM-JJ"
              placeholderTextColor={colors.muted}
              style={styles.dateInput}
              accessibilityLabel="Date de la situation journalière"
            />
            <Pressable
              onPress={() => setSituationDay((d) => shiftDayKey(d, 1))}
              style={({ pressed }) => [
                styles.dateNav,
                { opacity: pressed ? 0.75 : 1 },
              ]}
              accessibilityLabel="Jour suivant (situation)"
            >
              <Text style={styles.dateNavText}>›</Text>
            </Pressable>
            {!isTodaySituation ? (
              <Pressable
                onPress={() => setSituationDay(todayKey())}
                style={({ pressed }) => [
                  styles.todayBtn,
                  { opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <Text style={styles.todayBtnText}>Aujourd’hui</Text>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.situationGrid}>
            <SituationStat
              label="Confirmées"
              hint="Livré et payé (hors frais)"
              value={situation.ventesCumul}
              count={situation.confirmées.count}
              accent={courierZones.situation.accent}
            />
            <SituationStat
              label="Annulées"
              hint="Annulé"
              value={situation.annulées.salesTotal}
              count={situation.annulées.count}
              accent={colors.logoRed}
            />
            <SituationStat
              label="Non livrées"
              hint="Reporté / ouvert / non livré"
              value={situation.nonLivrées.salesTotal}
              count={situation.nonLivrées.count}
              accent={colors.ink}
            />
            <SituationStat
              label="Frais livraison"
              hint="Sur confirmées (hors ventes)"
              value={situation.fraisDeduits}
              count={situation.confirmées.count}
              accent={colors.gold}
            />
            <SituationStat
              label="Net après frais"
              hint={`Encaissé ${formatFcfa(
                situation.encaisséClient ??
                  situation.ventesCumul + situation.fraisDeduits,
              )} − ${formatFcfa(situation.fraisDeduits)} frais`}
              value={situation.netAprèsFrais}
              count={situation.confirmées.count}
              accent={courierZones.situation.title}
            />
          </View>
        </View>
      ) : null}

      {/* 2 — À valider (red logo) */}
      <View
        style={[
          styles.zone,
          {
            backgroundColor: courierZones.pending.bg,
            borderColor: courierZones.pending.border,
          },
        ]}
      >
        <View style={styles.zoneHeaderRow}>
          <Text
            style={[styles.zoneTitle, { color: courierZones.pending.title }]}
          >
            Livraisons à valider
          </Text>
          <View
            style={[
              styles.countPill,
              { backgroundColor: courierZones.pending.accent },
            ]}
          >
            <Text style={styles.countPillText}>{pending.length}</Text>
          </View>
        </View>
        {pending.length === 0 ? (
          <Muted>Aucune course ouverte.</Muted>
        ) : (
          pending.map((d) => {
            const isNew = seenReady && seenIds.size > 0 && !seenIds.has(d.id);
            return (
              <View
                key={d.id}
                style={[styles.innerCard, isNew && styles.innerCardNew]}
              >
                {isNew ? (
                  <Text style={styles.newTag}>Nouvelle</Text>
                ) : null}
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
                  <Text style={[styles.total, { color: colors.logoRed }]}>
                    {formatFcfa(d.total)}
                  </Text>
                </Pressable>
                <LivreurStatusPicker
                  currentStatus={d.status}
                  trackingCode={d.trackingCode}
                  saleId={d.saleId}
                  busy={busyId === d.id}
                  onConfirm={(status) => applyStatus(d, status)}
                />
              </View>
            );
          })
        )}
      </View>

      {/* 3 — Validées (black / charcoal), filtrées par jour */}
      <View
        style={[
          styles.zone,
          {
            backgroundColor: courierZones.done.bg,
            borderColor: courierZones.done.border,
          },
        ]}
      >
        <View style={styles.zoneHeaderRow}>
          <Text style={[styles.zoneTitle, { color: courierZones.done.title }]}>
            Livraisons déjà validées
          </Text>
          <View
            style={[
              styles.countPill,
              { backgroundColor: courierZones.done.accent },
            ]}
          >
            <Text style={styles.countPillText}>{done.length}</Text>
          </View>
        </View>
        <View style={{ marginBottom: 8 }}>
          <Muted>
            {isTodayValidated
              ? 'Aujourd’hui (par défaut). Choisissez une date pour un autre jour.'
              : `Jour sélectionné · ${validatedDay}`}
          </Muted>
        </View>
        <View style={styles.dateRow}>
          <Pressable
            onPress={() => setValidatedDay((d) => shiftDayKey(d, -1))}
            style={({ pressed }) => [
              styles.dateNav,
              { opacity: pressed ? 0.75 : 1 },
            ]}
            accessibilityLabel="Jour précédent"
          >
            <Text style={styles.dateNavText}>‹</Text>
          </Pressable>
          <TextInput
            value={validatedDay}
            onChangeText={(t) => {
              const next = t.trim();
              if (/^\d{4}-\d{2}-\d{2}$/.test(next)) setValidatedDay(next);
              else if (next.length <= 10) setValidatedDay(next);
            }}
            onBlur={() => {
              if (!/^\d{4}-\d{2}-\d{2}$/.test(validatedDay)) {
                setValidatedDay(todayKey());
              }
            }}
            keyboardType="numbers-and-punctuation"
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="AAAA-MM-JJ"
            placeholderTextColor={colors.muted}
            style={styles.dateInput}
            accessibilityLabel="Date des livraisons validées"
          />
          <Pressable
            onPress={() => setValidatedDay((d) => shiftDayKey(d, 1))}
            style={({ pressed }) => [
              styles.dateNav,
              { opacity: pressed ? 0.75 : 1 },
            ]}
            accessibilityLabel="Jour suivant"
          >
            <Text style={styles.dateNavText}>›</Text>
          </Pressable>
          {!isTodayValidated ? (
            <Pressable
              onPress={() => setValidatedDay(todayKey())}
              style={({ pressed }) => [
                styles.todayBtn,
                { opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <Text style={styles.todayBtnText}>Aujourd’hui</Text>
            </Pressable>
          ) : null}
        </View>
        {done.length === 0 ? (
          <Muted>
            {isTodayValidated
              ? 'Aucune course validée aujourd’hui.'
              : `Aucune course validée le ${validatedDay}.`}
          </Muted>
        ) : null}
        {done.map((d) => (
          <Pressable
            key={d.id}
            onPress={() => router.push(`/courier/mission/${d.id}`)}
            style={({ pressed }) => [
              styles.innerCard,
              { opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Text style={styles.badge}>
              {STATUS_LABELS[d.status] ?? d.status} · {d.trackingCode}
            </Text>
            <Text style={styles.name}>{d.customerName}</Text>
            <Muted>Verrouillé · {validationDayKey(d)}</Muted>
            <Text style={[styles.total, { color: colors.logoBlack }]}>
              {formatFcfa(d.total)}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={{ marginTop: 8 }}>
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
  accent,
}: {
  label: string;
  hint: string;
  value: number;
  count: number;
  accent: string;
}) {
  return (
    <View style={styles.situationStat}>
      <Text style={[styles.situationLabel, { color: accent }]}>{label}</Text>
      <Text style={styles.situationValue}>{formatFcfa(value)}</Text>
      <Text style={styles.situationHint}>
        {count} · {hint}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  notifBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.logoRed,
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
  },
  notifBadge: {
    minWidth: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  notifBadgeText: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 16,
    color: colors.logoRed,
  },
  notifTitle: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 15,
    color: colors.white,
  },
  notifHint: {
    marginTop: 2,
    fontFamily: 'Manrope_500Medium',
    fontSize: 12,
    color: 'rgba(255,255,255,0.88)',
  },
  zone: {
    borderRadius: 18,
    borderWidth: 1.5,
    padding: 14,
    marginBottom: 14,
  },
  zoneHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 10,
  },
  zoneTitle: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 17,
    flex: 1,
  },
  countPill: {
    minWidth: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  countPillText: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 13,
    color: colors.white,
  },
  innerCard: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    marginTop: 10,
  },
  innerCardNew: {
    borderColor: colors.logoRed,
    borderWidth: 1.5,
  },
  newTag: {
    alignSelf: 'flex-start',
    fontFamily: 'Manrope_700Bold',
    fontSize: 11,
    color: colors.white,
    backgroundColor: colors.logoRed,
    overflow: 'hidden',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginBottom: 6,
    textTransform: 'uppercase',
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
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
    flexWrap: 'wrap',
  },
  dateNav: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.logoBlack,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateNavText: {
    fontFamily: 'Fraunces_600SemiBold',
    fontSize: 22,
    color: colors.white,
    lineHeight: 26,
  },
  dateInput: {
    flexGrow: 1,
    minWidth: 120,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 15,
    color: colors.ink,
  },
  todayBtn: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.logoRed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayBtnText: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 13,
    color: colors.white,
  },
});
