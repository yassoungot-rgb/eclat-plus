import { useCallback, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { formatFcfa } from '@eclat-plus/shared';
import {
  Button,
  Card,
  ErrorBox,
  Muted,
  RowBetween,
  ScreenScroll,
  SectionTitle,
} from '@/components/ui';
import { apiFetch, type FinanceDashboard } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors } from '@/lib/theme';

export default function FinanceScreen() {
  const { token, canAccess } = useAuth();
  const router = useRouter();
  const [dash, setDash] = useState<FinanceDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const allowed = canAccess('/finances');

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    const today = new Date().toISOString().slice(0, 10);
    const res = await apiFetch<{ dashboard: FinanceDashboard }>(
      `/finance/dashboard?from=${today}&to=${today}`,
      { token },
    );
    setDash(res.dashboard);
  }, [token, allowed]);

  useFocusEffect(
    useCallback(() => {
      void load().catch((e) => setError(e instanceof Error ? e.message : 'Erreur'));
    }, [load]),
  );

  if (!allowed) return <Redirect href="/boutique" />;

  async function closeMonth() {
    if (!token) return;
    setBusy(true);
    try {
      const key = new Date().toISOString().slice(0, 7);
      await apiFetch('/finance/closures', {
        method: 'POST',
        token,
        body: JSON.stringify({ periodType: 'month', periodKey: key }),
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenScroll
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void load()
          .catch((e) => setError(e instanceof Error ? e.message : 'Erreur'))
          .finally(() => setRefreshing(false));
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
          <RowBetween left="Trésorerie" right={formatFcfa(dash.treasuryBalance)} />
          <RowBetween left="Dettes fournisseurs" right={formatFcfa(dash.supplierDebt)} />
          <RowBetween left="Résultat estimé" right={formatFcfa(dash.estimatedResult)} />
        </Card>
      ) : null}

      <SectionTitle>Raccourcis</SectionTitle>
      {canAccess('/fournisseurs') ? (
        <Button title="Fournisseurs" variant="secondary" onPress={() => router.push('/boutique/suppliers')} />
      ) : null}
      {canAccess('/achats') ? (
        <Button title="Achats" variant="secondary" onPress={() => router.push('/boutique/purchases')} />
      ) : null}
      {canAccess('/depenses') ? (
        <Button title="Dépenses" variant="secondary" onPress={() => router.push('/boutique/expenses')} />
      ) : null}
      {canAccess('/tresorerie') ? (
        <Button title="Trésorerie" variant="secondary" onPress={() => router.push('/boutique/treasury')} />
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

      <Button
        title={busy ? '…' : 'Clôturer le mois en cours'}
        variant="danger"
        onPress={() => void closeMonth()}
        disabled={busy}
      />
      <Muted>Exports PDF/CSV : version web uniquement.</Muted>
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  amount: { fontFamily: 'Manrope_700Bold', fontSize: 15, color: colors.ink },
});
