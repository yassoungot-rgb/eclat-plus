import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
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
  type Livreur,
  type Product,
  type Sale,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors } from '@/lib/theme';

type Line = { productId: string; quantity: number };

export default function SaleNewScreen() {
  const { token, user, canAccess } = useAuth();
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [livreurs, setLivreurs] = useState<Livreur[]>([]);
  const [lines, setLines] = useState<Line[]>([{ productId: '', quantity: 1 }]);
  const [paymentMethod, setPaymentMethod] = useState<string>('espèces');
  const [reduction, setReduction] = useState('0');
  const [customerName, setCustomerName] = useState('');
  const [note, setNote] = useState('');
  const [withDelivery, setWithDelivery] = useState(false);
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('Abidjan');
  const [carrierId, setCarrierId] = useState('');
  const [deliveryFee, setDeliveryFee] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const allowed = canAccess('/ventes');

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    try {
      const [p, l] = await Promise.all([
        apiFetch<{ products: Product[] }>('/products', { token }),
        apiFetch<{ livreurs: Livreur[] }>('/livreurs', { token }).catch(() => ({
          livreurs: [] as Livreur[],
        })),
      ]);
      setProducts(p.products || []);
      setLivreurs((l.livreurs || []).filter((x) => x.active));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }, [token, allowed]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!allowed) return <Redirect href="/boutique" />;

  const preview = lines.reduce((sum, line) => {
    const p = products.find((x) => x.id === line.productId);
    return sum + (p ? Number(p.price) * Number(line.quantity || 0) : 0);
  }, 0);
  const red = Math.max(0, Number(reduction) || 0);
  const fee = withDelivery ? Math.max(0, Number(deliveryFee) || 0) : 0;
  const total = Math.max(0, preview - red) + fee;

  async function onSubmit() {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const items = lines
        .filter((l) => l.productId)
        .map((l) => ({ productId: l.productId, quantity: Number(l.quantity) || 1 }));
      if (!items.length) throw new Error('Ajoutez au moins un article.');
      const body: Record<string, unknown> = {
        items,
        paymentMethod,
        reduction: red,
        customerName: customerName.trim() || undefined,
        note: note.trim() || undefined,
        sellerId: user?.id,
        sellerName: user?.name,
      };
      if (withDelivery) {
        if (!carrierId || !phone.trim() || !address.trim()) {
          throw new Error('Complétez téléphone, adresse et livreur.');
        }
        body.createDelivery = {
          customerPhone: phone.trim(),
          address: address.trim(),
          city: city.trim() || 'Abidjan',
          carrierId,
          deliveryFee: fee,
        };
      }
      const res = await apiFetch<{ sale: Sale }>('/sales', {
        method: 'POST',
        token,
        body: JSON.stringify(body),
      });
      router.replace(`/boutique/order/${res.sale.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenScroll>
      <SectionTitle>Nouvelle vente</SectionTitle>
      <ErrorBox message={error} />

      {lines.map((line, idx) => (
        <Card key={`line-${idx}`}>
          <Label>Produit #{idx + 1}</Label>
          <View style={styles.chips}>
            {products.slice(0, 40).map((p) => (
              <Text
                key={p.id}
                onPress={() => {
                  const next = [...lines];
                  next[idx] = { ...next[idx], productId: p.id };
                  setLines(next);
                }}
                style={[
                  styles.chip,
                  line.productId === p.id && styles.chipActive,
                ]}
              >
                {p.name} ({formatFcfa(p.price)})
              </Text>
            ))}
          </View>
          <Label>Quantité</Label>
          <Input
            keyboardType="number-pad"
            value={String(line.quantity)}
            onChangeText={(t) => {
              const next = [...lines];
              next[idx] = { ...next[idx], quantity: Number(t) || 0 };
              setLines(next);
            }}
          />
        </Card>
      ))}
      <Button
        title="Ajouter une ligne"
        variant="secondary"
        onPress={() => setLines([...lines, { productId: '', quantity: 1 }])}
      />

      <Label>Réduction (FCFA)</Label>
      <Input keyboardType="number-pad" value={reduction} onChangeText={setReduction} />
      <Label>Client</Label>
      <Input value={customerName} onChangeText={setCustomerName} />
      <Label>Note</Label>
      <Input value={note} onChangeText={setNote} />

      <Label>Paiement</Label>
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

      <Button
        title={withDelivery ? 'Sans livraison' : 'Avec livraison'}
        variant="secondary"
        onPress={() => setWithDelivery((v) => !v)}
      />

      {withDelivery ? (
        <Card>
          <Label>Téléphone</Label>
          <Input value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <Label>Adresse</Label>
          <Input value={address} onChangeText={setAddress} />
          <Label>Ville</Label>
          <Input value={city} onChangeText={setCity} />
          <Label>Frais livraison</Label>
          <Input
            keyboardType="number-pad"
            value={deliveryFee}
            onChangeText={setDeliveryFee}
          />
          <Label>Livreur</Label>
          <View style={styles.chips}>
            {livreurs.map((l) => (
              <Text
                key={l.id}
                onPress={() => setCarrierId(l.id)}
                style={[styles.chip, carrierId === l.id && styles.chipActive]}
              >
                {l.name}
              </Text>
            ))}
          </View>
          {!livreurs.length ? <Muted>Aucun livreur actif.</Muted> : null}
        </Card>
      ) : null}

      <Card>
        <Muted>Sous-total {formatFcfa(preview)}</Muted>
        <Text style={styles.total}>Total {formatFcfa(total)}</Text>
      </Card>

      <Button
        title={busy ? 'Enregistrement…' : 'Enregistrer la vente'}
        onPress={() => void onSubmit()}
        disabled={busy}
      />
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
  total: {
    marginTop: 6,
    fontFamily: 'Manrope_700Bold',
    fontSize: 18,
    color: colors.ink,
  },
});
