import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, useFocusEffect } from 'expo-router';
import { formatFcfa } from '@eclat-plus/shared';
import {
  Card,
  ErrorBox,
  Muted,
  RowBetween,
  ScreenScroll,
  SectionTitle,
} from '@/components/ui';
import {
  apiFetch,
  buildStockAlerts,
  isCountedSale,
  type Delivery,
  type FinanceDashboard,
  type Product,
  type Sale,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors } from '@/lib/theme';

type PeriodId = 'day' | 'week' | 'month';

const PERIODS: Array<{ id: PeriodId; label: string }> = [
  { id: 'day', label: 'Jour' },
  { id: 'week', label: '7 jours' },
  { id: 'month', label: '30 jours' },
];

function rangeFor(period: PeriodId): { from: string; to: string } {
  const to = new Date();
  const from = new Date(to);
  if (period === 'week') from.setUTCDate(from.getUTCDate() - 6);
  if (period === 'month') from.setUTCDate(from.getUTCDate() - 29);
  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
  };
}

export default function ReportsScreen() {
  const { token, canAccess } = useAuth();
  const [period, setPeriod] = useState<PeriodId>('day');
  const [dash, setDash] = useState<FinanceDashboard | null>(null);
  const [sales, setSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const allowed = canAccess('/rapports');

  const loadReport = useCallback(
    async (nextPeriod: PeriodId = period) => {
      if (!token || !allowed) return;
      setBusy(true);
      setError(null);
      try {
        const { from, to } = rangeFor(nextPeriod);
        const tasks: Promise<void>[] = [];
        if (canAccess('/finances')) {
          tasks.push(
            apiFetch<{ dashboard: FinanceDashboard }>(
              `/finance/dashboard?from=${from}&to=${to}`,
              { token },
            ).then((res) => setDash(res.dashboard)),
          );
        } else {
          setDash(null);
        }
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
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Erreur');
      } finally {
        setBusy(false);
      }
    },
    [token, allowed, period, canAccess],
  );

  useFocusEffect(
    useCallback(() => {
      void loadReport(period);
    }, [loadReport, period]),
  );

  if (!allowed) return <Redirect href="/boutique" />;

  const { from, to } = rangeFor(period);
  const periodSales = sales.filter((s) => {
    const d = s.createdAt.slice(0, 10);
    return d >= from && d <= to && isCountedSale(s);
  });
  const alerts = buildStockAlerts(products);
  const openDeliveries = deliveries.filter(
    (d) => !['livrée', 'non_livrée', 'annulée'].includes(d.status),
  );

  return (
    <ScreenScroll>
      <SectionTitle>Rapports</SectionTitle>
      <Muted>Exports PDF/Excel sur le web uniquement.</Muted>
      <ErrorBox message={error} />

      <Text style={styles.label}>Période</Text>
      <View style={styles.chips}>
        {PERIODS.map((p) => (
          <Pressable
            key={p.id}
            onPress={() => {
              setPeriod(p.id);
              void loadReport(p.id);
            }}
            style={[styles.chip, period === p.id && styles.chipActive]}
          >
            <Text
              style={[
                styles.chipText,
                period === p.id && styles.chipTextActive,
              ]}
            >
              {p.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <Pressable
        onPress={() => void loadReport()}
        style={({ pressed }) => [
          styles.loadBtn,
          { opacity: busy || pressed ? 0.7 : 1 },
        ]}
      >
        <Text style={styles.loadText}>{busy ? 'Chargement…' : 'Actualiser'}</Text>
      </Pressable>

      <Card>
        <Text style={styles.title}>Activité boutique</Text>
        <Muted>
          {from} → {to}
        </Muted>
        <RowBetween left="Ventes payées" right={String(periodSales.length)} />
        <RowBetween
          left="CA ventes"
          right={formatFcfa(periodSales.reduce((s, x) => s + x.total, 0))}
        />
        <RowBetween
          left="Alertes stock"
          right={String(alerts.counts.lowStock + alerts.counts.outOfStock)}
        />
        <RowBetween left="Livraisons ouvertes" right={String(openDeliveries.length)} />
      </Card>

      {dash ? (
        <Card>
          <Text style={styles.title}>Bilan finance</Text>
          <RowBetween left="CA" right={formatFcfa(dash.revenue)} />
          <RowBetween left="Dépenses" right={formatFcfa(dash.expenses)} />
          <RowBetween left="Achats" right={formatFcfa(dash.purchases)} />
          <RowBetween left="Marge brute" right={formatFcfa(dash.grossMargin)} />
          <RowBetween
            left="Résultat estimé"
            right={formatFcfa(dash.estimatedResult)}
          />
          <RowBetween left="Trésorerie" right={formatFcfa(dash.treasuryBalance)} />
        </Card>
      ) : (
        <Muted>
          Module finance non accessible pour ce rôle — stats boutique ci-dessus.
        </Muted>
      )}
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  label: {
    marginTop: 8,
    marginBottom: 6,
    fontFamily: 'Manrope_600SemiBold',
    color: colors.ink,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.white,
  },
  chipActive: {
    backgroundColor: colors.roseDeep,
    borderColor: colors.roseDeep,
  },
  chipText: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 12,
    color: colors.ink,
  },
  chipTextActive: { color: colors.white },
  loadBtn: {
    marginVertical: 12,
    backgroundColor: colors.gold,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  loadText: { fontFamily: 'Manrope_700Bold', color: colors.white },
  title: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 16,
    color: colors.ink,
    marginBottom: 4,
  },
});
