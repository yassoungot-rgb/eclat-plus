import { useState } from 'react';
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
import {
  DEFAULT_API_URL,
  forgotPasswordRequest,
  initApiUrl,
  setApiUrl,
} from '@/lib/api';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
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
      const res = await forgotPasswordRequest({
        username,
        password,
        confirmPassword: confirm,
      });
      setOk(
        res.message ||
          'Demande enregistrée. Un gérant doit valider le nouveau mot de passe.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenScroll>
      <BrandTitle subtitle="Nouveau mot de passe" />
      <ErrorBox message={error} />
      {ok ? <Muted>{ok}</Muted> : null}
      <Label>Identifiant</Label>
      <Input autoCapitalize="none" value={username} onChangeText={setUsername} />
      <Label>Nouveau mot de passe</Label>
      <Input secureTextEntry value={password} onChangeText={setPassword} />
      <Label>Confirmer</Label>
      <Input secureTextEntry value={confirm} onChangeText={setConfirm} />
      <Button
        title={busy ? 'Envoi…' : 'Demander la validation'}
        onPress={() => void onSubmit()}
        disabled={busy || !username || !password || !confirm}
      />
      <Button title="Retour" variant="ghost" onPress={() => router.back()} />
    </ScreenScroll>
  );
}
