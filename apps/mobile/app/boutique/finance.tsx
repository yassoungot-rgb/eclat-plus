import { useCallback, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Redirect, useFocusEffect } from 'expo-router';
import {
  formatFcfa,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from '@eclat-plus/shared';
import {
  Card,
  ErrorBox,
  Muted,
  RowBetween,
  ScreenScroll,
  SectionTitle,
} from '@/components/ui';
import { apiFetch, type CashStatus, type FinancePayment, type Order } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { canReadFinance } from '@/lib/permissions';
import { colors } from '@/lib/theme';

export default function FinanceScreen() {
  const { token, user } = useAuth();
  const [cash, setCash] = useState<CashStatus | null>(null);
  const [payments, setPayments] = useState<FinancePayment[]>([]);
  const [unpaid, setUnpaid] = useState<Order[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const allowed = canReadFinance(user);

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    try {
      const [c, p, u] = await Promise.all([
        apiFetch<CashStatus>('/finance/cash', { token }),
        apiFetch<FinancePayment[]>('/finance/payments?limit=20', { token }),
        apiFetch<Order[]>('/finance/payments/unpaid', { token }),
      ]);
      setCash(c);
      setPayments(p);
      setUnpaid(u);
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
      <SectionTitle>Caisse du jour</SectionTitle>
      <ErrorBox message={error} />
      {cash ? (
        <Card>
          <Muted>
            {cash.businessDate}
            {cash.locked ? ' · clôturée' : ''}
          </Muted>
          <RowBetween left="A ouverture" right={formatFcfa(cash.A_openingBalance)} />
          <RowBetween left="B encaissements" right={formatFcfa(cash.B_directReceipts)} />
          <RowBetween left="C reversements" right={formatFcfa(cash.C_remittances)} />
          <RowBetween left="D dépenses" right={formatFcfa(cash.D_expenses)} />
          <RowBetween left="E attendu" right={formatFcfa(cash.E_expectedBalance)} />
        </Card>
      ) : null}

      <SectionTitle>Derniers encaissements</SectionTitle>
      {payments.length === 0 ? <Muted>Aucun.</Muted> : null}
      {payments.map((p) => (
        <Card key={p.id}>
          <Text style={styles.amount}>{formatFcfa(p.amount)}</Text>
          <Muted>
            {PAYMENT_METHOD_LABELS[p.method as PaymentMethod] ?? p.method}
            {p.order ? ` · ${p.order.number}` : ''}
          </Muted>
        </Card>
      ))}

      <SectionTitle>Créances (impayés)</SectionTitle>
      {unpaid.length === 0 ? <Muted>Aucune.</Muted> : null}
      {unpaid.map((o) => (
        <Card key={o.id}>
          <Text style={styles.amount}>{o.number}</Text>
          <Muted>
            {o.customerName || 'Client'} · {formatFcfa(o.total)}
          </Muted>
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
