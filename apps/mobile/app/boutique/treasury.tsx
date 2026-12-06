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
  RowBetween,
  ScreenScroll,
  SectionTitle,
} from '@/components/ui';
import {
  apiFetch,
  type TreasuryAccount,
  type TreasuryTx,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors } from '@/lib/theme';

export default function TreasuryScreen() {
  const { token, canAccess } = useAuth();
  const allowed = canAccess('/tresorerie');
  const [accounts, setAccounts] = useState<TreasuryAccount[]>([]);
  const [txs, setTxs] = useState<TreasuryTx[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'transfer' | 'manual' | 'recon' | null>(null);
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('0');
  const [label, setLabel] = useState('');
  const [countedBalance, setCountedBalance] = useState('0');

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    const [a, t] = await Promise.all([
      apiFetch<{ accounts: TreasuryAccount[] }>('/treasury/accounts', { token }),
      apiFetch<{ transactions: TreasuryTx[] }>('/treasury/transactions', {
        token,
      }),
    ]);
    setAccounts(a.accounts || []);
    setTxs((t.transactions || []).slice(0, 30));
    if (!fromId && a.accounts?.[0]) setFromId(a.accounts[0].id);
    if (!toId && a.accounts?.[1]) setToId(a.accounts[1].id);
    if (!accountId && a.accounts?.[0]) setAccountId(a.accounts[0].id);
  }, [token, allowed, fromId, toId, accountId]);

  useFocusEffect(
    useCallback(() => {
      void load().catch((e) => setError(e instanceof Error ? e.message : 'Erreur'));
    }, [load]),
  );

  if (!allowed) return <Redirect href="/boutique" />;

  const total = accounts.reduce((sum, a) => sum + Number(a.balance || 0), 0);

  async function onTransfer() {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/treasury/transfer', {
        method: 'POST',
        token,
        body: JSON.stringify({
          fromAccountId: fromId,
          toAccountId: toId,
          amount: Number(amount) || 0,
          label: label.trim() || undefined,
        }),
      });
      setMode(null);
      setAmount('0');
      setLabel('');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  async function onManual() {
    if (!token) return;
    setBusy(true);
    try {
      await apiFetch('/treasury/manual', {
        method: 'POST',
        token,
        body: JSON.stringify({
          accountId,
          direction: 'entrée',
          amount: Number(amount) || 0,
          note: label.trim() || 'Entrée manuelle',
          method: 'espèces',
        }),
      });
      setMode(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  async function onRecon() {
    if (!token) return;
    setBusy(true);
    try {
      await apiFetch('/treasury/reconcile', {
        method: 'POST',
        token,
        body: JSON.stringify({
          accountId,
          actualBalance: Number(countedBalance) || 0,
          note: label.trim() || undefined,
        }),
      });
      setMode(null);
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
      <SectionTitle>Trésorerie</SectionTitle>
      <Muted>Total {formatFcfa(total)}</Muted>
      <ErrorBox message={error} />
      <Button title="Transfert" variant="secondary" onPress={() => setMode('transfer')} />
      <Button title="Entrée manuelle" variant="secondary" onPress={() => setMode('manual')} />
      <Button title="Rapprochement" variant="secondary" onPress={() => setMode('recon')} />

      {accounts.map((a) => (
        <Card key={a.id}>
          <Text style={styles.name}>{a.name}</Text>
          <Muted>
            {a.code} · {a.kind}
          </Muted>
          <RowBetween left="Solde" right={formatFcfa(a.balance)} />
        </Card>
      ))}

      {mode === 'transfer' ? (
        <Card>
          <SectionTitle>Transfert</SectionTitle>
          <Label>De</Label>
          <View style={styles.chips}>
            {accounts.map((a) => (
              <Text
                key={a.id}
                onPress={() => setFromId(a.id)}
                style={[styles.chip, fromId === a.id && styles.chipActive]}
              >
                {a.name}
              </Text>
            ))}
          </View>
          <Label>Vers</Label>
          <View style={styles.chips}>
            {accounts.map((a) => (
              <Text
                key={a.id}
                onPress={() => setToId(a.id)}
                style={[styles.chip, toId === a.id && styles.chipActive]}
              >
                {a.name}
              </Text>
            ))}
          </View>
          <Label>Montant</Label>
          <Input keyboardType="number-pad" value={amount} onChangeText={setAmount} />
          <Label>Libellé</Label>
          <Input value={label} onChangeText={setLabel} />
          <Button title={busy ? '…' : 'Valider'} onPress={() => void onTransfer()} disabled={busy} />
          <Button title="Fermer" variant="ghost" onPress={() => setMode(null)} />
        </Card>
      ) : null}

      {mode === 'manual' ? (
        <Card>
          <SectionTitle>Entrée manuelle</SectionTitle>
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
          <Label>Montant</Label>
          <Input keyboardType="number-pad" value={amount} onChangeText={setAmount} />
          <Label>Libellé</Label>
          <Input value={label} onChangeText={setLabel} />
          <Button title={busy ? '…' : 'Valider'} onPress={() => void onManual()} disabled={busy} />
          <Button title="Fermer" variant="ghost" onPress={() => setMode(null)} />
        </Card>
      ) : null}

      {mode === 'recon' ? (
        <Card>
          <SectionTitle>Rapprochement</SectionTitle>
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
          <Label>Solde compté</Label>
          <Input
            keyboardType="number-pad"
            value={countedBalance}
            onChangeText={setCountedBalance}
          />
          <Label>Note</Label>
          <Input value={label} onChangeText={setLabel} />
          <Button title={busy ? '…' : 'Valider'} onPress={() => void onRecon()} disabled={busy} />
          <Button title="Fermer" variant="ghost" onPress={() => setMode(null)} />
        </Card>
      ) : null}

      <SectionTitle>Mouvements récents</SectionTitle>
      {txs.length === 0 ? <Muted>Aucun.</Muted> : null}
      {txs.map((t) => (
        <Card key={t.id}>
          <Text style={styles.name}>
            {t.direction} · {formatFcfa(t.amount)}
          </Text>
          <Muted>
            {t.note || t.category || '—'} · {(t.txDate || t.createdAt)?.slice(0, 16)}
          </Muted>
        </Card>
      ))}
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  name: { fontFamily: 'Manrope_700Bold', fontSize: 15, color: colors.ink },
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
});
