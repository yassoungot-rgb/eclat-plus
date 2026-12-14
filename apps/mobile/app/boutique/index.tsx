import { useCallback, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { formatFcfa } from '@eclat-plus/shared';
import {
  BrandTitle,
  Button,
  Card,
  ErrorBox,
  Label,
  Muted,
  RowBetween,
  ScreenScroll,
  SectionTitle,
} from '@/components/ui';
import {
  apiFetch,
  buildStockAlerts,
  isCountedSale,
  isPendingSale,
  type Delivery,
  type Product,
  type Sale,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  EXERCISE_YEARS,
  clampYmdToYear,
  defaultExerciseYear,
  isInDateRange,
  normalizeRange,
  periodPreset,
  rangeForExerciseYear,
  todayKey,
  yearBounds,
} from '@/lib/exercice-year';
import { MODULE_LABELS, roleLabel, type AppRoute } from '@/lib/roles';
import { colors } from '@/lib/theme';

type NavItem = {
  path: AppRoute;
  href:
    | '/boutique'
    | '/boutique/orders'
    | '/boutique/stock'
    | '/boutique/deliveries'
    | '/boutique/livreurs'
    | '/boutique/users'
    | '/boutique/finance'
    | '/boutique/suppliers'
    | '/boutique/purchases'
    | '/boutique/expenses'
    | '/boutique/treasury'
    | '/boutique/reports'
    | '/courier';
  hint: string;
};

const NAV: NavItem[] = [
  { path: '/ventes', href: '/boutique/orders', hint: 'Caisse & historique' },
  { path: '/stock', href: '/boutique/stock', hint: 'Produits & alertes' },
  { path: '/livraisons', href: '/boutique/deliveries', hint: 'Courses' },
  { path: '/livreurs', href: '/boutique/livreurs', hint: 'Carriers' },
  { path: '/finances', href: '/boutique/finance', hint: 'Bilans' },
  { path: '/fournisseurs', href: '/boutique/suppliers', hint: 'Fiches & dettes' },
  { path: '/achats', href: '/boutique/purchases', hint: 'Approvisionnement' },
  { path: '/depenses', href: '/boutique/expenses', hint: 'Charges' },
  { path: '/tresorerie', href: '/boutique/treasury', hint: 'Comptes' },
  { path: '/rapports', href: '/boutique/reports', hint: 'Stats période' },
  { path: '/utilisateurs', href: '/boutique/users', hint: 'Comptes & resets' },
];

const PRESETS = [
  ['day', 'Jour'],
  ['week', 'Semaine'],
  ['month', 'Mois'],
  ['quarter', 'Trimestre'],
  ['year', 'Année'],
] as const;

export default function BoutiqueHomeScreen() {
  const { token, user, canAccess, logout } = useAuth();
  const router = useRouter();
  const [sales, setSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const today = todayKey();
  const currentCalendarYear = new Date().getFullYear();
  const [exerciseYear, setExerciseYear] = useState(defaultExerciseYear);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [yearPickerOpen, setYearPickerOpen] = useState(false);
  const yearMinMax = yearBounds(exerciseYear);
  const range = useMemo(() => normalizeRange(from, to), [from, to]);
  const isSingleDay = range.from === range.to;
  const isTodayRange = isSingleDay && range.from === today;

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const tasks: Promise<void>[] = [];
      if (canAccess('/ventes') || canAccess('/rapports')) {
        tasks.push(
          apiFetch<{ sales: Sale[] }>('/sales', { token }).then((r) =>
            setSales(r.sales || []),
          ),
        );
      }
      if (canAccess('/stock')) {
        tasks.push(
          apiFetch<{ products: Product[] }>('/products', { token }).then((r) =>
            setProducts(r.products || []),
          ),
        );
      }
      if (canAccess('/livraisons')) {
        tasks.push(
          apiFetch<{ deliveries: Delivery[] }>('/deliveries', { token }).then(
            (r) => setDeliveries(r.deliveries || []),
          ),
        );
      }
      await Promise.all(tasks);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }, [token, canAccess]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  function applyExerciseYear(year: number) {
    setExerciseYear(year);
    const next = rangeForExerciseYear(year);
    setFrom(next.from);
    setTo(next.to);
    setYearPickerOpen(false);
  }

  function applyPreset(kind: (typeof PRESETS)[number][0]) {
    const p = periodPreset(kind, exerciseYear);
    setFrom(p.from);
    setTo(p.to);
  }

  const periodPaid = sales.filter(
    (s) => isInDateRange(s.createdAt, range.from, range.to) && isCountedSale(s),
  );
  const periodPending = sales.filter(
    (s) => isInDateRange(s.createdAt, range.from, range.to) && isPendingSale(s),
  );
  const periodRevenue = periodPaid.reduce(
    (sum, s) => sum + Number(s.total || 0),
    0,
  );
  const alerts = buildStockAlerts(products);
  const openDeliveries = deliveries.filter(
    (d) =>
      !['livrée', 'non_livrée', 'annulée'].includes(d.status) &&
      isInDateRange(d.createdAt, range.from, range.to),
  );
  const links = NAV.filter((n) => canAccess(n.path));
  const periodLabel = isTodayRange
    ? 'Aujourd’hui'
    : isSingleDay
      ? range.from
      : `${range.from} → ${range.to}`;

  return (
    <ScreenScroll
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void load().finally(() => setRefreshing(false));
      }}
    >
      <BrandTitle subtitle={`${user?.name ?? ''} · ${roleLabel(user?.role)}`} />
      <Muted>ECLAT PLUS · tableau de bord mobile</Muted>
      <ErrorBox message={error} />

      <Card>
        <View style={styles.filterHeader}>
          <SectionTitle>Période</SectionTitle>
          <View style={styles.yearBlock}>
            <Label>Année d’exercice</Label>
            <Pressable
              onPress={() => setYearPickerOpen(true)}
              style={({ pressed }) => [
                styles.yearSelect,
                { opacity: pressed ? 0.85 : 1 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Année d’exercice"
            >
              <Text style={styles.yearSelectText}>{exerciseYear}</Text>
              <Text style={styles.yearChevron}>▾</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.dateRow}>
          <View style={styles.dateField}>
            <Label>Du</Label>
            <TextInput
              value={from}
              onChangeText={(t) => {
                const next = t.trim();
                if (/^\d{4}-\d{2}-\d{2}$/.test(next)) {
                  setFrom(clampYmdToYear(next, exerciseYear));
                } else if (next.length <= 10) {
                  setFrom(next);
                }
              }}
              onBlur={() => {
                if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) {
                  setFrom(yearMinMax.from);
                } else {
                  setFrom(clampYmdToYear(from, exerciseYear));
                }
              }}
              keyboardType="numbers-and-punctuation"
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="AAAA-MM-JJ"
              placeholderTextColor={colors.muted}
              style={styles.dateInput}
              accessibilityLabel="Date de début"
            />
          </View>
          <View style={styles.dateField}>
            <Label>Au</Label>
            <TextInput
              value={to}
              onChangeText={(t) => {
                const next = t.trim();
                if (/^\d{4}-\d{2}-\d{2}$/.test(next)) {
                  setTo(clampYmdToYear(next, exerciseYear));
                } else if (next.length <= 10) {
                  setTo(next);
                }
              }}
              onBlur={() => {
                if (!/^\d{4}-\d{2}-\d{2}$/.test(to)) {
                  setTo(yearMinMax.to);
                } else {
                  setTo(clampYmdToYear(to, exerciseYear));
                }
              }}
              keyboardType="numbers-and-punctuation"
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="AAAA-MM-JJ"
              placeholderTextColor={colors.muted}
              style={styles.dateInput}
              accessibilityLabel="Date de fin"
            />
          </View>
        </View>

        <View style={styles.chips}>
          {PRESETS.map(([k, label]) => (
            <Pressable
              key={k}
              onPress={() => applyPreset(k)}
              style={({ pressed }) => [
                styles.chip,
                { opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <Text style={styles.chipText}>{label}</Text>
            </Pressable>
          ))}
          {!isTodayRange && exerciseYear === currentCalendarYear ? (
            <Pressable
              onPress={() => applyPreset('day')}
              style={({ pressed }) => [
                styles.chipToday,
                { opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <Text style={styles.chipTodayText}>Aujourd’hui</Text>
            </Pressable>
          ) : null}
        </View>
      </Card>

      <Card>
        <SectionTitle>{periodLabel}</SectionTitle>
        {canAccess('/ventes') || canAccess('/rapports') ? (
          <>
            <RowBetween left="CA (payé)" right={formatFcfa(periodRevenue)} />
            <Muted>
              {periodPaid.length} payée(s)
              {periodPending.length
                ? ` · ${periodPending.length} en attente`
                : ''}
            </Muted>
          </>
        ) : null}
        {canAccess('/stock') ? (
          <RowBetween
            left="Alertes stock"
            right={String(alerts.counts.lowStock + alerts.counts.outOfStock)}
          />
        ) : null}
        {canAccess('/livraisons') ? (
          <RowBetween
            left="Livraisons ouvertes"
            right={String(openDeliveries.length)}
          />
        ) : null}
      </Card>

      {canAccess('/ventes') ? (
        <Button
          title="Nouvelle vente"
          onPress={() => router.push('/boutique/sale-new')}
        />
      ) : null}

      <SectionTitle>Modules</SectionTitle>
      {links.map((l) => (
        <Pressable
          key={l.path}
          onPress={() => router.push(l.href)}
          style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
        >
          <Card>
            <Text style={styles.linkTitle}>{MODULE_LABELS[l.path]}</Text>
            <Muted>{l.hint}</Muted>
          </Card>
        </Pressable>
      ))}

      {(user?.role === 'superadmin' || user?.role === 'admin') && (
        <Pressable onPress={() => router.push('/courier')}>
          <Card>
            <Text style={styles.linkTitle}>Espace livreur</Text>
            <Muted>Vue missions terrain</Muted>
          </Card>
        </Pressable>
      )}

      <View style={{ marginTop: 12 }}>
        <Button
          title="Se déconnecter"
          onPress={() => void logout()}
          variant="ghost"
        />
      </View>

      <Modal
        visible={yearPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setYearPickerOpen(false)}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => setYearPickerOpen(false)}
        >
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Année d’exercice</Text>
            {EXERCISE_YEARS.map((y) => {
              const selected = y === exerciseYear;
              return (
                <Pressable
                  key={y}
                  onPress={() => applyExerciseYear(y)}
                  style={({ pressed }) => [
                    styles.yearOption,
                    selected && styles.yearOptionSelected,
                    { opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <Text
                    style={[
                      styles.yearOptionText,
                      selected && styles.yearOptionTextSelected,
                    ]}
                  >
                    {y}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  linkTitle: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 16,
    color: colors.ink,
    marginBottom: 2,
  },
  filterHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 8,
  },
  yearBlock: {
    alignItems: 'flex-end',
    minWidth: 120,
  },
  yearSelect: {
    marginTop: 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 100,
  },
  yearSelectText: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 16,
    color: colors.ink,
  },
  yearChevron: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 13,
    color: colors.muted,
  },
  dateRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  dateField: {
    flex: 1,
  },
  dateInput: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 15,
    color: colors.ink,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipText: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 13,
    color: colors.ink,
  },
  chipToday: {
    borderRadius: 999,
    backgroundColor: colors.logoRed,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipTodayText: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 13,
    color: colors.white,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(44,36,32,0.45)',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: {
    backgroundColor: colors.cream,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    padding: 14,
    gap: 6,
    maxHeight: '80%',
  },
  sheetTitle: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 16,
    color: colors.ink,
    marginBottom: 6,
  },
  yearOption: {
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  yearOptionSelected: {
    borderColor: colors.logoRed,
    backgroundColor: colors.logoRedSoft,
  },
  yearOptionText: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 15,
    color: colors.ink,
  },
  yearOptionTextSelected: {
    color: colors.logoRed,
  },
});
