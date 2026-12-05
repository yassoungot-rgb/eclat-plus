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
import { apiFetch, type Delivery, type Livreur, type Product } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors } from '@/lib/theme';

type Line = { productId: string; quantity: number };

export default function DeliveryNewScreen() {
  const { token, canAccess, user } = useAuth();
  const router = useRouter();
  const allowed = canAccess('/livraisons') && user?.role !== 'livreur';
  const [products, setProducts] = useState<Product[]>([]);
  const [livreurs, setLivreurs] = useState<Livreur[]>([]);
  const [lines, setLines] = useState<Line[]>([{ productId: '', quantity: 1 }]);
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('Abidjan');
  const [carrierId, setCarrierId] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    const [p, l] = await Promise.all([
      apiFetch<{ products: Product[] }>('/products', { token }),
      apiFetch<{ livreurs: Livreur[] }>('/livreurs', { token }),
    ]);
    setProducts(p.products || []);
    setLivreurs((l.livreurs || []).filter((x) => x.active));
  }, [token, allowed]);

  useFocusEffect(
    useCallback(() => {
      void load().catch((e) =>
        setError(e instanceof Error ? e.message : 'Erreur'),
      );
    }, [load]),
  );

  if (!allowed) return <Redirect href="/boutique/deliveries" />;

  async function onSubmit() {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const items = lines
        .filter((l) => l.productId)
        .map((l) => ({ productId: l.productId, quantity: Number(l.quantity) || 1 }));
      if (!items.length) throw new Error('Ajoutez au moins un article.');
      if (!carrierId) throw new Error('Choisissez un livreur.');
      const res = await apiFetch<{ delivery: Delivery }>('/deliveries', {
        method: 'POST',
        token,
        body: JSON.stringify({
          customerName: customerName.trim() || 'Client',
          customerPhone: phone.trim(),
          address: address.trim(),
          city: city.trim(),
          carrierId,
          note: note.trim() || undefined,
          items,
        }),
      });
      router.replace('/boutique/deliveries');
      void res;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenScroll>
      <SectionTitle>Nouvelle livraison</SectionTitle>
      <ErrorBox message={error} />
      <Label>Client</Label>
      <Input value={customerName} onChangeText={setCustomerName} />
      <Label>Téléphone</Label>
      <Input value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <Label>Adresse</Label>
      <Input value={address} onChangeText={setAddress} />
      <Label>Ville</Label>
      <Input value={city} onChangeText={setCity} />
      <Label>Note</Label>
      <Input value={note} onChangeText={setNote} />

      {lines.map((line, idx) => (
        <Card key={idx}>
          <Label>Article #{idx + 1}</Label>
          <View style={styles.chips}>
            {products.slice(0, 40).map((p) => (
              <Text
                key={p.id}
                onPress={() => {
                  const next = [...lines];
                  next[idx] = { ...next[idx], productId: p.id };
                  setLines(next);
                }}
                style={[styles.chip, line.productId === p.id && styles.chipActive]}
              >
                {p.name} ({formatFcfa(p.price)})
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
        </Card>
      ))}
      <Button
        title="Ajouter une ligne"
        variant="secondary"
        onPress={() => setLines([...lines, { productId: '', quantity: 1 }])}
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

      <Button
        title={busy ? '…' : 'Créer la livraison'}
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
});
