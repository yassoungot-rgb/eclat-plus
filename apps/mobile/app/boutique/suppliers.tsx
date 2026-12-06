import { useCallback, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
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
import { apiFetch, type Supplier } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors } from '@/lib/theme';

const empty = {
  name: '',
  contactName: '',
  phone: '',
  whatsapp: '',
  email: '',
  address: '',
  city: 'Abidjan',
  country: 'Côte d’Ivoire',
  note: '',
  active: true,
};

export default function SuppliersScreen() {
  const { token, canAccess } = useAuth();
  const allowed = canAccess('/fournisseurs');
  const [items, setItems] = useState<Supplier[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    const res = await apiFetch<{ suppliers: Supplier[] }>('/suppliers', { token });
    setItems(res.suppliers || []);
  }, [token, allowed]);

  useFocusEffect(
    useCallback(() => {
      void load().catch((e) => setError(e instanceof Error ? e.message : 'Erreur'));
    }, [load]),
  );

  if (!allowed) return <Redirect href="/boutique" />;

  async function save() {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      if (editId) {
        await apiFetch(`/suppliers/${editId}`, {
          method: 'PATCH',
          token,
          body: JSON.stringify(form),
        });
      } else {
        await apiFetch('/suppliers', {
          method: 'POST',
          token,
          body: JSON.stringify(form),
        });
      }
      setShow(false);
      setEditId(null);
      setForm(empty);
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
      <SectionTitle>Fournisseurs</SectionTitle>
      <ErrorBox message={error} />
      <Button
        title="Nouveau fournisseur"
        onPress={() => {
          setEditId(null);
          setForm(empty);
          setShow(true);
        }}
      />
      {show ? (
        <Card>
          <Label>Nom</Label>
          <Input value={form.name} onChangeText={(t) => setForm({ ...form, name: t })} />
          <Label>Contact</Label>
          <Input
            value={form.contactName}
            onChangeText={(t) => setForm({ ...form, contactName: t })}
          />
          <Label>Téléphone</Label>
          <Input value={form.phone} onChangeText={(t) => setForm({ ...form, phone: t })} />
          <Label>Ville</Label>
          <Input value={form.city} onChangeText={(t) => setForm({ ...form, city: t })} />
          <Label>Note</Label>
          <Input value={form.note} onChangeText={(t) => setForm({ ...form, note: t })} />
          <Button title={busy ? '…' : 'Enregistrer'} onPress={() => void save()} disabled={busy} />
          <Button title="Fermer" variant="ghost" onPress={() => setShow(false)} />
        </Card>
      ) : null}
      {items.map((s) => (
        <Card key={s.id}>
          <Text style={styles.name}>{s.name}</Text>
          <Muted>
            {s.code}
            {s.phone ? ` · ${s.phone}` : ''}
            {s.active ? '' : ' · inactif'}
          </Muted>
          {s.stats ? (
            <Muted>
              Dettes {formatFcfa(Number(s.stats.balanceDue || 0))} · payé{' '}
              {formatFcfa(Number(s.stats.paidTotal || 0))}
            </Muted>
          ) : null}
          <Button
            title="Modifier"
            variant="secondary"
            onPress={() => {
              setEditId(s.id);
              setForm({
                name: s.name,
                contactName: s.contactName || '',
                phone: s.phone || '',
                whatsapp: s.whatsapp || '',
                email: s.email || '',
                address: s.address || '',
                city: s.city || 'Abidjan',
                country: s.country || 'Côte d’Ivoire',
                note: s.note || '',
                active: s.active,
              });
              setShow(true);
            }}
          />
        </Card>
      ))}
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  name: { fontFamily: 'Manrope_700Bold', fontSize: 16, color: colors.ink },
});
