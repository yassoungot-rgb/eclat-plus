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
import { apiFetch, type FinanceDashboard } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { canReadReports } from '@/lib/permissions';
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
  const { token, user } = useAuth();
  const [period, setPeriod] = useState<PeriodId>('day');
  const [dash, setDash] = useState<FinanceDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const allowed = canReadReports(user);

  const loadReport = useCallback(
    async (nextPeriod: PeriodId = period) => {
      if (!token || !allowed) return;
      setBusy(true);
      setError(null);
      try {
        const { from, to } = rangeFor(nextPeriod);
        const res = await apiFetch<{ dashboard: FinanceDashboard }>(
          `/finance/dashboard?from=${from}&to=${to}`,
          { token },
        );
        setDash(res.dashboard);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Erreur');
      } finally {
        setBusy(false);
      }
    },
    [token, allowed, period],
  );

  useFocusEffect(
    useCallback(() => {
      void loadReport(period);
    }, [loadReport, period]),
  );

  if (!allowed) {
    return <Redirect href="/boutique" />;
  }

  return (
    <ScreenScroll>
      <SectionTitle>Rapports (lecture)</SectionTitle>
      <Muted>Exports PDF/Excel disponibles sur le web.</Muted>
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
        <Text style={styles.loadText}>
          {busy ? 'Chargement…' : 'Actualiser'}
        </Text>
      </Pressable>

      {dash ? (
        <Card>
          <Text style={styles.title}>Bilan période</Text>
          <Muted>
            {dash.period.from} → {dash.period.to}
          </Muted>
          <RowBetween left="CA" right={formatFcfa(dash.revenue)} />
          <RowBetween left="Dépenses" right={formatFcfa(dash.expenses)} />
          <RowBetween left="Achats" right={formatFcfa(dash.purchases)} />
          <RowBetween left="Marge brute" right={formatFcfa(dash.grossMargin)} />
          <RowBetween
            left="Résultat estimé"
            right={formatFcfa(dash.estimatedResult)}
          />
          <RowBetween
            left="Trésorerie"
            right={formatFcfa(dash.treasuryBalance)}
          />
        </Card>
      ) : null}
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
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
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
  chipTextActive: {
    color: colors.white,
  },
  loadBtn: {
    marginVertical: 12,
    backgroundColor: colors.gold,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  loadText: {
    fontFamily: 'Manrope_700Bold',
    color: colors.white,
  },
  title: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 16,
    color: colors.ink,
    marginBottom: 4,
  },
});
