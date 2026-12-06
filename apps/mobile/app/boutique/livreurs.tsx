import { useCallback, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Redirect, useFocusEffect } from 'expo-router';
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
import { apiFetch, type Livreur } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors } from '@/lib/theme';

const empty = {
  name: '',
  contact1: '',
  contact2: '',
  residence: '',
  note: '',
  active: true,
};

export default function LivreursScreen() {
  const { token, canAccess } = useAuth();
  const allowed = canAccess('/livreurs');
  const [items, setItems] = useState<Livreur[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    const res = await apiFetch<{ livreurs: Livreur[] }>('/livreurs', { token });
    setItems(res.livreurs || []);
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
        await apiFetch(`/livreurs/${editId}`, {
          method: 'PATCH',
          token,
          body: JSON.stringify(form),
        });
      } else {
        await apiFetch('/livreurs', {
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
      <SectionTitle>Livreurs</SectionTitle>
      <ErrorBox message={error} />
      <Button
        title="Nouveau livreur"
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
          <Label>Contact 1</Label>
          <Input value={form.contact1} onChangeText={(t) => setForm({ ...form, contact1: t })} />
          <Label>Contact 2</Label>
          <Input value={form.contact2} onChangeText={(t) => setForm({ ...form, contact2: t })} />
          <Label>Résidence</Label>
          <Input value={form.residence} onChangeText={(t) => setForm({ ...form, residence: t })} />
          <Label>Note</Label>
          <Input value={form.note} onChangeText={(t) => setForm({ ...form, note: t })} />
          <Button
            title={form.active ? 'Actif' : 'Inactif'}
            variant="secondary"
            onPress={() => setForm({ ...form, active: !form.active })}
          />
          <Button title={busy ? '…' : 'Enregistrer'} onPress={() => void save()} disabled={busy} />
          <Button title="Fermer" variant="ghost" onPress={() => setShow(false)} />
        </Card>
      ) : null}
      {items.map((l) => (
        <Card key={l.id}>
          <Text style={styles.name}>{l.name}</Text>
          <Muted>
            {l.active ? 'Actif' : 'Inactif'}
            {l.contact1 ? ` · ${l.contact1}` : ''}
          </Muted>
          <Button
            title="Modifier"
            variant="secondary"
            onPress={() => {
              setEditId(l.id);
              setForm({
                name: l.name,
                contact1: l.contact1 || '',
                contact2: l.contact2 || '',
                residence: l.residence || '',
                note: l.note || '',
                active: l.active,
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
