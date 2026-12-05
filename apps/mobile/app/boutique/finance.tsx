import { useCallback, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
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
import { canReadFinance } from '@/lib/permissions';
import { colors } from '@/lib/theme';

export default function FinanceScreen() {
  const { token, user } = useAuth();
  const [dash, setDash] = useState<FinanceDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const allowed = canReadFinance(user);

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    try {
      const today = new Date().toISOString().slice(0, 10);
      const res = await apiFetch<{ dashboard: FinanceDashboard }>(
        `/finance/dashboard?from=${today}&to=${today}`,
        { token },
      );
      setDash(res.dashboard);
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
      <SectionTitle>Finances du jour</SectionTitle>
      <ErrorBox message={error} />
      {dash ? (
        <Card>
          <Muted>
            {dash.period.from} → {dash.period.to}
          </Muted>
          <RowBetween left="CA (payé)" right={formatFcfa(dash.revenue)} />
          <RowBetween left="COGS" right={formatFcfa(dash.cogs)} />
          <RowBetween left="Marge brute" right={formatFcfa(dash.grossMargin)} />
          <RowBetween left="Dépenses" right={formatFcfa(dash.expenses)} />
          <RowBetween left="Achats" right={formatFcfa(dash.purchases)} />
          <RowBetween
            left="Trésorerie"
            right={formatFcfa(dash.treasuryBalance)}
          />
          <RowBetween
            left="Dettes fournisseurs"
            right={formatFcfa(dash.supplierDebt)}
          />
          <RowBetween
            left="Résultat estimé"
            right={formatFcfa(dash.estimatedResult)}
          />
        </Card>
      ) : null}

      <SectionTitle>Encaissements par moyen</SectionTitle>
      {dash && Object.keys(dash.revenueByMethod || {}).length === 0 ? (
        <Muted>Aucun.</Muted>
      ) : null}
      {dash
        ? Object.entries(dash.revenueByMethod || {}).map(([method, amount]) => (
            <Card key={method}>
              <Text style={styles.amount}>{formatFcfa(amount)}</Text>
              <Muted>{method}</Muted>
            </Card>
          ))
        : null}

      <SectionTitle>Dépenses par catégorie</SectionTitle>
      {(dash?.expensesByCategory || []).length === 0 ? (
        <Muted>Aucune.</Muted>
      ) : null}
      {(dash?.expensesByCategory || []).map((c) => (
        <Card key={c.name}>
          <Text style={styles.amount}>{formatFcfa(c.total)}</Text>
          <Muted>{c.name}</Muted>
        </Card>
      ))}
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  amount: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 15,
    color: colors.ink,
  },
});
