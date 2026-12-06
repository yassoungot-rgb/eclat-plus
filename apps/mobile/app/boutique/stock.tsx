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
  apiFetch,
  buildStockAlerts,
  type Product,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors } from '@/lib/theme';

const emptyForm = {
  name: '',
  brand: '',
  category: 'soins',
  sku: '',
  price: '0',
  cost: '0',
  quantity: '0',
  lowStockThreshold: '5',
  unit: 'unité',
};

export default function StockScreen() {
  const { token, canAccess } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [adjustId, setAdjustId] = useState<string | null>(null);
  const [delta, setDelta] = useState('0');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const allowed = canAccess('/stock');

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    try {
      const res = await apiFetch<{ products: Product[] }>('/products', { token });
      setProducts(res.products || []);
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

  if (!allowed) return <Redirect href="/boutique" />;

  const alerts = buildStockAlerts(products);

  async function saveProduct() {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const payload = {
        name: form.name.trim(),
        brand: form.brand.trim(),
        category: form.category,
        sku: form.sku.trim(),
        price: Number(form.price) || 0,
        cost: Number(form.cost) || 0,
        quantity: Number(form.quantity) || 0,
        lowStockThreshold: Number(form.lowStockThreshold) || 0,
        unit: form.unit.trim() || 'unité',
      };
      if (editId) {
        await apiFetch(`/products/${editId}`, {
          method: 'PATCH',
          token,
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/products', {
          method: 'POST',
          token,
          body: JSON.stringify(payload),
        });
      }
      setShowForm(false);
      setEditId(null);
      setForm(emptyForm);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  async function adjustStock() {
    if (!token || !adjustId) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/products/${adjustId}/adjust`, {
        method: 'POST',
        token,
        body: JSON.stringify({
          delta: Number(delta) || 0,
          note: note.trim() || undefined,
        }),
      });
      setAdjustId(null);
      setDelta('0');
      setNote('');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  async function removeProduct(id: string) {
    if (!token) return;
    setBusy(true);
    try {
      await apiFetch(`/products/${id}`, { method: 'DELETE', token });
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
        void load().finally(() => setRefreshing(false));
      }}
    >
      <SectionTitle>Stock</SectionTitle>
      <Muted>
        Ruptures : {alerts.counts.outOfStock} · Sous seuil : {alerts.counts.lowStock}
      </Muted>
      <ErrorBox message={error} />
      <Button
        title="Nouveau produit"
        onPress={() => {
          setEditId(null);
          setForm(emptyForm);
          setShowForm(true);
        }}
      />

      {showForm ? (
        <Card>
          <Label>Nom</Label>
          <Input value={form.name} onChangeText={(t) => setForm({ ...form, name: t })} />
          <Label>Marque</Label>
          <Input value={form.brand} onChangeText={(t) => setForm({ ...form, brand: t })} />
          <Label>SKU</Label>
          <Input value={form.sku} onChangeText={(t) => setForm({ ...form, sku: t })} />
          <Label>Prix</Label>
          <Input keyboardType="number-pad" value={form.price} onChangeText={(t) => setForm({ ...form, price: t })} />
          <Label>Coût</Label>
          <Input keyboardType="number-pad" value={form.cost} onChangeText={(t) => setForm({ ...form, cost: t })} />
          {!editId ? (
            <>
              <Label>Quantité initiale</Label>
              <Input keyboardType="number-pad" value={form.quantity} onChangeText={(t) => setForm({ ...form, quantity: t })} />
            </>
          ) : null}
          <Label>Seuil bas</Label>
          <Input
            keyboardType="number-pad"
            value={form.lowStockThreshold}
            onChangeText={(t) => setForm({ ...form, lowStockThreshold: t })}
          />
          <Button title={busy ? '…' : 'Enregistrer'} onPress={() => void saveProduct()} disabled={busy} />
          <Button title="Annuler" variant="ghost" onPress={() => setShowForm(false)} />
        </Card>
      ) : null}

      {adjustId ? (
        <Card>
          <SectionTitle>Ajuster stock</SectionTitle>
          <Label>Delta (+/−)</Label>
          <Input keyboardType="numbers-and-punctuation" value={delta} onChangeText={setDelta} />
          <Label>Note</Label>
          <Input value={note} onChangeText={setNote} />
          <Button title={busy ? '…' : 'Valider'} onPress={() => void adjustStock()} disabled={busy} />
          <Button title="Fermer" variant="ghost" onPress={() => setAdjustId(null)} />
        </Card>
      ) : null}

      {products.map((p) => (
        <Card key={p.id}>
          <Text style={styles.sku}>{p.sku}</Text>
          <Text style={styles.name}>{p.name}</Text>
          <Muted>
            {formatFcfa(p.price)} · {p.quantity} {p.unit || 'u'}
            {p.quantity <= p.lowStockThreshold ? ' · alerte' : ''}
          </Muted>
          <View style={styles.row}>
            <Button
              title="Modifier"
              variant="secondary"
              onPress={() => {
                setEditId(p.id);
                setForm({
                  name: p.name,
                  brand: p.brand || '',
                  category: p.category || 'soins',
                  sku: p.sku,
                  price: String(p.price),
                  cost: String(p.cost || 0),
                  quantity: String(p.quantity),
                  lowStockThreshold: String(p.lowStockThreshold),
                  unit: p.unit || 'unité',
                });
                setShowForm(true);
              }}
            />
            <Button title="Ajuster" variant="secondary" onPress={() => setAdjustId(p.id)} />
            <Button title="Suppr." variant="danger" onPress={() => void removeProduct(p.id)} />
          </View>
        </Card>
      ))}
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  sku: { fontFamily: 'Manrope_600SemiBold', fontSize: 12, color: colors.muted },
  name: { fontFamily: 'Manrope_700Bold', fontSize: 15, color: colors.ink },
  row: { marginTop: 8, gap: 8 },
});
