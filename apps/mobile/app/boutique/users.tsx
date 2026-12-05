import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
import {
  apiFetch,
  type Livreur,
  type ManagedUser,
  type PasswordReset,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ROLE_LABELS, type UserRole } from '@/lib/roles';
import { colors } from '@/lib/theme';

const ROLES = Object.keys(ROLE_LABELS) as UserRole[];

const emptyForm = {
  name: '',
  username: '',
  password: '',
  role: 'vendeur' as UserRole,
  livreurId: '',
  active: true,
};

export default function UsersScreen() {
  const { token, canAccess, refreshMe } = useAuth();
  const allowed = canAccess('/utilisateurs');
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [resets, setResets] = useState<PasswordReset[]>([]);
  const [livreurs, setLivreurs] = useState<Livreur[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    const [u, r, l] = await Promise.all([
      apiFetch<{ users: ManagedUser[] }>('/users', { token }),
      apiFetch<{ resets: PasswordReset[] }>('/password-resets', { token }).catch(
        () => ({ resets: [] as PasswordReset[] }),
      ),
      apiFetch<{ livreurs: Livreur[] }>('/livreurs', { token }).catch(() => ({
        livreurs: [] as Livreur[],
      })),
    ]);
    setUsers(u.users || []);
    setResets((r.resets || []).filter((x) => x.status === 'pending'));
    setLivreurs(l.livreurs || []);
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
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        username: form.username.trim(),
        role: form.role,
        active: form.active,
        livreurId: form.role === 'livreur' ? form.livreurId || undefined : undefined,
      };
      if (form.password.trim()) payload.password = form.password.trim();
      if (editId) {
        await apiFetch(`/users/${editId}`, {
          method: 'PATCH',
          token,
          body: JSON.stringify(payload),
        });
      } else {
        if (!form.password.trim()) throw new Error('Mot de passe requis.');
        await apiFetch('/users', {
          method: 'POST',
          token,
          body: JSON.stringify(payload),
        });
      }
      setShow(false);
      setEditId(null);
      setForm(emptyForm);
      await load();
      await refreshMe();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  async function resolveReset(id: string, action: 'approve' | 'reject') {
    if (!token) return;
    setBusy(true);
    try {
      await apiFetch(`/password-resets/${id}/${action}`, {
        method: 'POST',
        token,
        body: JSON.stringify({}),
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
      <SectionTitle>Utilisateurs</SectionTitle>
      <ErrorBox message={error} />
      <Button
        title="Nouvel utilisateur"
        onPress={() => {
          setEditId(null);
          setForm(emptyForm);
          setShow(true);
        }}
      />

      {resets.length ? (
        <Card>
          <SectionTitle>Resets en attente</SectionTitle>
          {resets.map((r) => (
            <View key={r.id} style={{ marginBottom: 8 }}>
              <Text style={styles.name}>{r.username}</Text>
              <Muted>{r.createdAt?.slice(0, 16)}</Muted>
              <Button
                title="Approuver"
                onPress={() => void resolveReset(r.id, 'approve')}
                disabled={busy}
              />
              <Button
                title="Rejeter"
                variant="danger"
                onPress={() => void resolveReset(r.id, 'reject')}
                disabled={busy}
              />
            </View>
          ))}
        </Card>
      ) : null}

      {show ? (
        <Card>
          <Label>Nom</Label>
          <Input value={form.name} onChangeText={(t) => setForm({ ...form, name: t })} />
          <Label>Identifiant</Label>
          <Input
            autoCapitalize="none"
            value={form.username}
            onChangeText={(t) => setForm({ ...form, username: t })}
          />
          <Label>Mot de passe {editId ? '(optionnel)' : ''}</Label>
          <Input
            secureTextEntry
            value={form.password}
            onChangeText={(t) => setForm({ ...form, password: t })}
          />
          <Label>Rôle</Label>
          <View style={styles.chips}>
            {ROLES.map((r) => (
              <Button
                key={r}
                title={ROLE_LABELS[r]}
                variant={form.role === r ? 'primary' : 'secondary'}
                onPress={() => setForm({ ...form, role: r })}
              />
            ))}
          </View>
          {form.role === 'livreur' ? (
            <>
              <Label>Livreur lié</Label>
              {livreurs.map((l) => (
                <Button
                  key={l.id}
                  title={l.name}
                  variant={form.livreurId === l.id ? 'primary' : 'secondary'}
                  onPress={() => setForm({ ...form, livreurId: l.id })}
                />
              ))}
            </>
          ) : null}
          <Button
            title={form.active ? 'Compte actif' : 'Compte inactif'}
            variant="secondary"
            onPress={() => setForm({ ...form, active: !form.active })}
          />
          <Button title={busy ? '…' : 'Enregistrer'} onPress={() => void save()} disabled={busy} />
          <Button title="Fermer" variant="ghost" onPress={() => setShow(false)} />
        </Card>
      ) : null}

      {users.map((u) => (
        <Card key={u.id}>
          <Text style={styles.name}>{u.name}</Text>
          <Muted>
            @{u.username} · {ROLE_LABELS[u.role as UserRole] || u.role}
            {u.active ? '' : ' · inactif'}
          </Muted>
          <Button
            title="Modifier"
            variant="secondary"
            onPress={() => {
              setEditId(u.id);
              setForm({
                name: u.name,
                username: u.username,
                password: '',
                role: (u.role as UserRole) || 'vendeur',
                livreurId: u.livreurId || '',
                active: u.active,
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
  chips: { gap: 6, marginBottom: 8 },
});
