import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  BrandTitle,
  Button,
  ErrorBox,
  Input,
  Label,
  Muted,
  ScreenScroll,
} from '@/components/ui';
import { initApiUrl, registerRequest, setApiUrl, DEFAULT_API_URL } from '@/lib/api';
import { colors } from '@/lib/theme';

const ROLES = [
  { id: 'vendeur', label: 'Caissière' },
  { id: 'magasinier', label: 'Magasinier' },
  { id: 'livreur', label: 'Livreur' },
] as const;

export default function RegisterScreen() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<string>('vendeur');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit() {
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      await initApiUrl();
      await setApiUrl(DEFAULT_API_URL);
      const res = await registerRequest({ name, username, password, role });
      setOk(res.message || 'Demande enregistrée. Un gérant doit activer le compte.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenScroll>
      <BrandTitle subtitle="Demande d’accès staff" />
      <ErrorBox message={error} />
      {ok ? <Muted>{ok}</Muted> : null}
      <Label>Nom</Label>
      <Input value={name} onChangeText={setName} />
      <Label>Identifiant</Label>
      <Input
        autoCapitalize="none"
        value={username}
        onChangeText={setUsername}
      />
      <Label>Mot de passe</Label>
      <Input secureTextEntry value={password} onChangeText={setPassword} />
      <Label>Mode</Label>
      <View style={styles.chips}>
        {ROLES.map((r) => (
          <Button
            key={r.id}
            title={r.label}
            variant={role === r.id ? 'primary' : 'secondary'}
            onPress={() => setRole(r.id)}
          />
        ))}
      </View>
      <Button
        title={busy ? 'Envoi…' : 'Envoyer la demande'}
        onPress={() => void onSubmit()}
        disabled={busy || !name || !username || !password}
      />
      <Button title="Retour connexion" variant="ghost" onPress={() => router.back()} />
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  chips: { gap: 8, marginBottom: 12 },
});
