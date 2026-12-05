import { useCallback, useMemo, useState } from 'react';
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
  type Product,
  type Purchase,
  type Supplier,
  type TreasuryAccount,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors } from '@/lib/theme';

type Line = { productId: string; quantity: number; unitCost: number };

export default function PurchasesScreen() {
  const { token, canAccess } = useAuth();
  const allowed = canAccess('/achats');
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [accounts, setAccounts] = useState<TreasuryAccount[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [lines, setLines] = useState<Line[]>([{ productId: '', quantity: 1, unitCost: 0 }]);
  const [discount, setDiscount] = useState('0');
  const [shippingFee, setShippingFee] = useState('0');
  const [paymentTerms, setPaymentTerms] = useState<'comptant' | 'crédit'>('comptant');
  const [paymentMethod, setPaymentMethod] = useState<string>('espèces');
  const [accountId, setAccountId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [payTarget, setPayTarget] = useState<Purchase | null>(null);
  const [payAmount, setPayAmount] = useState('0');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    const [p, s, pr, a] = await Promise.all([
      apiFetch<{ purchases: Purchase[] }>('/purchases', { token }),
      apiFetch<{ suppliers: Supplier[] }>('/suppliers', { token }),
      apiFetch<{ products: Product[] }>('/products', { token }),
      apiFetch<{ accounts: TreasuryAccount[] }>('/treasury/accounts', { token }),
    ]);
    setPurchases(p.purchases || []);
    setSuppliers((s.suppliers || []).filter((x) => x.active !== false));
    setProducts(pr.products || []);
    setAccounts(a.accounts || []);
    if (!accountId && a.accounts?.[0]) setAccountId(a.accounts[0].id);
  }, [token, allowed, accountId]);

  useFocusEffect(
    useCallback(() => {
      void load().catch((e) => setError(e instanceof Error ? e.message : 'Erreur'));
    }, [load]),
  );

  const preview = useMemo(() => {
    const subtotal = lines.reduce(
      (sum, l) => sum + (Number(l.quantity) || 0) * (Number(l.unitCost) || 0),
      0,
    );
    const total =
      Math.max(0, subtotal - (Number(discount) || 0)) + (Number(shippingFee) || 0);
    return { subtotal, total };
  }, [lines, discount, shippingFee]);

  if (!allowed) return <Redirect href="/boutique" />;

  async function save() {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      if (!supplierId) throw new Error('Choisissez un fournisseur.');
      const items = lines
        .filter((l) => l.productId)
        .map((l) => ({
          productId: l.productId,
          quantity: Number(l.quantity) || 1,
          unitCost: Number(l.unitCost) || 0,
        }));
      if (!items.length) throw new Error('Ajoutez au moins une ligne.');
      await apiFetch('/purchases', {
        method: 'POST',
        token,
        body: JSON.stringify({
          supplierId,
          purchaseDate: new Date().toISOString().slice(0, 10),
          discount: Number(discount) || 0,
          shippingFee: Number(shippingFee) || 0,
          otherFees: 0,
          paymentTerms,
          amountPaid: paymentTerms === 'comptant' ? preview.total : 0,
          paymentMethod,
          accountId: accountId || undefined,
          note: note.trim() || undefined,
          items,
        }),
      });
      setShow(false);
      setLines([{ productId: '', quantity: 1, unitCost: 0 }]);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  async function pay() {
    if (!token || !payTarget) return;
    setBusy(true);
    try {
      await apiFetch('/finance/supplier-payments', {
        method: 'POST',
        token,
        body: JSON.stringify({
          purchaseId: payTarget.id,
          amount: Number(payAmount) || 0,
          method: paymentMethod,
          accountId: accountId || undefined,
          paymentDate: new Date().toISOString().slice(0, 10),
        }),
      });
      setPayTarget(null);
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
      <SectionTitle>Achats</SectionTitle>
      <ErrorBox message={error} />
      <Button title="Nouvel achat" onPress={() => setShow(true)} />

      {show ? (
        <Card>
          <Label>Fournisseur</Label>
          <View style={styles.chips}>
            {suppliers.map((s) => (
              <Text
                key={s.id}
                onPress={() => setSupplierId(s.id)}
                style={[styles.chip, supplierId === s.id && styles.chipActive]}
              >
                {s.name}
              </Text>
            ))}
          </View>
          {lines.map((line, idx) => (
            <View key={idx} style={{ marginBottom: 8 }}>
              <Label>Produit #{idx + 1}</Label>
              <View style={styles.chips}>
                {products.slice(0, 30).map((p) => (
                  <Text
                    key={p.id}
                    onPress={() => {
                      const next = [...lines];
                      next[idx] = {
                        ...next[idx],
                        productId: p.id,
                        unitCost: Number(p.cost || 0),
                      };
                      setLines(next);
                    }}
                    style={[
                      styles.chip,
                      line.productId === p.id && styles.chipActive,
                    ]}
                  >
                    {p.name}
                  </Text>
                ))}
              </View>
              <Label>Qté</Label>
              <Input
                keyboardType="number-pad"
                value={String(line.quantity)}
                onChangeText={(t) => {
                  const next = [...lines];
                  next[idx] = { ...next[idx], quantity: Number(t) || 0 };
                  setLines(next);
                }}
              />
              <Label>Coût unitaire</Label>
              <Input
                keyboardType="number-pad"
                value={String(line.unitCost)}
                onChangeText={(t) => {
                  const next = [...lines];
                  next[idx] = { ...next[idx], unitCost: Number(t) || 0 };
                  setLines(next);
                }}
              />
            </View>
          ))}
          <Button
            title="Ajouter ligne"
            variant="secondary"
            onPress={() =>
              setLines([...lines, { productId: '', quantity: 1, unitCost: 0 }])
            }
          />
          <Label>Remise</Label>
          <Input keyboardType="number-pad" value={discount} onChangeText={setDiscount} />
          <Label>Frais transport</Label>
          <Input
            keyboardType="number-pad"
            value={shippingFee}
            onChangeText={setShippingFee}
          />
          <Button
            title={paymentTerms === 'comptant' ? 'Comptant' : 'Crédit'}
            variant="secondary"
            onPress={() =>
              setPaymentTerms((v) => (v === 'comptant' ? 'crédit' : 'comptant'))
            }
          />
          <Label>Compte trésorerie</Label>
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
          <Label>Note</Label>
          <Input value={note} onChangeText={setNote} />
          <Muted>Total {formatFcfa(preview.total)}</Muted>
          <Button title={busy ? '…' : 'Enregistrer'} onPress={() => void save()} disabled={busy} />
          <Button title="Fermer" variant="ghost" onPress={() => setShow(false)} />
        </Card>
      ) : null}

      {payTarget ? (
        <Card>
          <SectionTitle>Paiement fournisseur</SectionTitle>
          <Muted>
            {payTarget.id} · solde {formatFcfa(payTarget.balanceDue)}
          </Muted>
          <Label>Montant</Label>
          <Input keyboardType="number-pad" value={payAmount} onChangeText={setPayAmount} />
          <View style={styles.chips}>
            {PAYMENT_METHODS.map((m) => (
              <Text
                key={m}
                onPress={() => setPaymentMethod(m)}
                style={[styles.chip, paymentMethod === m && styles.chipActive]}
              >
                {m}
              </Text>
            ))}
          </View>
          <Button title={busy ? '…' : 'Payer'} onPress={() => void pay()} disabled={busy} />
          <Button title="Annuler" variant="ghost" onPress={() => setPayTarget(null)} />
        </Card>
      ) : null}

      {purchases.slice(0, 40).map((p) => (
        <Card key={p.id}>
          <Text style={styles.name}>{p.id}</Text>
          <Muted>
            {p.status} · {p.paymentStatus} · {p.purchaseDate}
          </Muted>
          <Text style={styles.total}>
            {formatFcfa(p.total)} · solde {formatFcfa(p.balanceDue)}
          </Text>
          {p.status !== 'annulé' && p.balanceDue > 0 ? (
            <Button
              title="Régler"
              variant="secondary"
              onPress={() => {
                setPayTarget(p);
                setPayAmount(String(p.balanceDue));
              }}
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
  total: { marginTop: 4, fontFamily: 'Manrope_600SemiBold', color: colors.ink },
});
