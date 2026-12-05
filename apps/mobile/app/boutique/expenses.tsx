import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Redirect, useFocusEffect } from 'expo-router';
import { formatFcfa } from '@eclat-plus/shared';
import {
  Button,
  Card,
  ErrorBox,
  Input,
  Label,
  Muted,
  ScreenScroll,
  SectionTitle,
} from '@/components/ui';
import {
  PAYMENT_METHODS,
  apiFetch,
  type Expense,
  type ExpenseCategory,
  type TreasuryAccount,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors } from '@/lib/theme';

export default function ExpensesScreen() {
  const { token, canAccess } = useAuth();
  const allowed = canAccess('/depenses');
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [accounts, setAccounts] = useState<TreasuryAccount[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [label, setLabel] = useState('');
  const [beneficiary, setBeneficiary] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('0');
  const [method, setMethod] = useState<string>('espèces');
  const [accountId, setAccountId] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    const [e, c, a] = await Promise.all([
      apiFetch<{ expenses: Expense[] }>('/expenses', { token }),
      apiFetch<{ categories: ExpenseCategory[] }>('/expenses/categories', {
        token,
      }),
      apiFetch<{ accounts: TreasuryAccount[] }>('/treasury/accounts', { token }),
    ]);
    setExpenses(e.expenses || []);
    setCategories(c.categories || []);
    setAccounts(a.accounts || []);
    if (!categoryId && c.categories?.[0]) setCategoryId(c.categories[0].id);
    if (!accountId && a.accounts?.[0]) setAccountId(a.accounts[0].id);
  }, [token, allowed, categoryId, accountId]);

  useFocusEffect(
    useCallback(() => {
      void load().catch((err) =>
        setError(err instanceof Error ? err.message : 'Erreur'),
      );
    }, [load]),
  );

  if (!allowed) return <Redirect href="/boutique" />;

  async function save() {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/expenses', {
        method: 'POST',
        token,
        body: JSON.stringify({
          label: label.trim(),
          beneficiary: beneficiary.trim() || undefined,
          categoryId,
          amount: Number(amount) || 0,
          method,
          accountId: accountId || undefined,
          expenseDate: new Date().toISOString().slice(0, 10),
        }),
      });
      setShow(false);
      setLabel('');
      setBeneficiary('');
      setAmount('0');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!token || !cancelId) return;
    setBusy(true);
    try {
      await apiFetch(`/expenses/${cancelId}/cancel`, {
        method: 'POST',
        token,
        body: JSON.stringify({ reason: cancelReason }),
      });
      setCancelId(null);
      setCancelReason('');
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
      <SectionTitle>Dépenses</SectionTitle>
      <ErrorBox message={error} />
      <Button title="Nouvelle dépense" onPress={() => setShow(true)} />

      {show ? (
        <Card>
          <Label>Désignation</Label>
          <Input value={label} onChangeText={setLabel} />
          <Label>Bénéficiaire</Label>
          <Input value={beneficiary} onChangeText={setBeneficiary} />
          <Label>Montant</Label>
          <Input keyboardType="number-pad" value={amount} onChangeText={setAmount} />
          <Label>Catégorie</Label>
          <View style={styles.chips}>
            {categories.map((c) => (
              <Text
                key={c.id}
                onPress={() => setCategoryId(c.id)}
                style={[styles.chip, categoryId === c.id && styles.chipActive]}
              >
                {c.name}
              </Text>
            ))}
          </View>
          <Label>Mode</Label>
          <View style={styles.chips}>
            {PAYMENT_METHODS.map((m) => (
              <Text
                key={m}
                onPress={() => setMethod(m)}
                style={[styles.chip, method === m && styles.chipActive]}
              >
                {m}
              </Text>
            ))}
          </View>
          <Label>Compte</Label>
          <View style={styles.chips}>
            {accounts.map((a) => (
              <Text
                key={a.id}
                onPress={() => setAccountId(a.id)}
                style={[styles.chip, accountId === a.id && styles.chipActive]}
              >
                {a.name}
              </Text>
            ))}
          </View>
          <Button title={busy ? '…' : 'Enregistrer'} onPress={() => void save()} disabled={busy} />
          <Button title="Fermer" variant="ghost" onPress={() => setShow(false)} />
        </Card>
      ) : null}

      {cancelId ? (
        <Card>
          <SectionTitle>Annuler dépense</SectionTitle>
          <Input
            placeholder="Motif"
            value={cancelReason}
            onChangeText={setCancelReason}
          />
          <Button title={busy ? '…' : 'Confirmer'} variant="danger" onPress={() => void cancel()} />
          <Button title="Fermer" variant="ghost" onPress={() => setCancelId(null)} />
        </Card>
      ) : null}

      {expenses.slice(0, 40).map((e) => (
        <Card key={e.id}>
          <Text style={styles.name}>{e.label}</Text>
          <Muted>
            {e.categoryName || '—'} · {e.status} · {e.expenseDate}
          </Muted>
          <Text style={styles.amount}>{formatFcfa(e.amount)}</Text>
          {e.status !== 'annulé' ? (
            <Button
              title="Annuler"
              variant="danger"
              onPress={() => setCancelId(e.id)}
            />
          ) : null}
        </Card>
      ))}
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    overflow: 'hidden',
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 12,
    color: colors.ink,
    backgroundColor: colors.white,
  },
  chipActive: {
    backgroundColor: colors.roseDeep,
    borderColor: colors.roseDeep,
    color: colors.white,
  },
  name: { fontFamily: 'Manrope_700Bold', fontSize: 15, color: colors.ink },
  amount: { marginTop: 4, fontFamily: 'Manrope_700Bold', color: colors.ink },
});
