import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { LinearGradientFallback } from '@/components/gradient';
import {
  BrandTitle,
  Button,
  ErrorBox,
  Input,
  Label,
  Muted,
  Screen,
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  DEFAULT_API_URL,
  getApiUrl,
  initApiUrl,
  setApiUrl,
} from '@/lib/api';
import { isCourierOnly } from '@/lib/permissions';
import { colors } from '@/lib/theme';

export default function LoginScreen() {
  const { ready, token, user, login } = useAuth();
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [apiUrl, setApiUrlField] = useState(DEFAULT_API_URL);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void initApiUrl().then((url) => setApiUrlField(url));
  }, []);

  if (ready && token && user) {
    return (
      <Redirect href={isCourierOnly(user) ? '/courier' : '/boutique'} />
    );
  }

  async function onSubmit() {
    setBusy(true);
    setError(null);
    try {
      await setApiUrl(apiUrl);
      const u = await login(username, password);
      router.replace(isCourierOnly(u) ? '/courier' : '/boutique');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Connexion impossible');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <LinearGradientFallback />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.wrap}
      >
        <BrandTitle subtitle="Gestion boutique · Côte d’Ivoire" />
        <View style={styles.panel}>
          <ErrorBox message={error} />
          <Label>URL API (réseau local)</Label>
          <Input
            autoCapitalize="none"
            autoCorrect={false}
            value={apiUrl}
            onChangeText={setApiUrlField}
            placeholder="http://192.168.1.20:3001/api/v1"
          />
          <Label>Identifiant</Label>
          <Input
            autoCapitalize="none"
            autoCorrect={false}
            value={username}
            onChangeText={setUsername}
            placeholder="livreur"
          />
          <Label>Mot de passe</Label>
          <Input
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            onSubmitEditing={() => void onSubmit()}
          />
          <Button
            title={busy ? 'Connexion…' : 'Se connecter'}
            onPress={() => void onSubmit()}
            disabled={busy || !username || !password || !apiUrl}
          />
          <Muted>
            Téléphone et PC sur le même Wi‑Fi. API active : {getApiUrl()}
          </Muted>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  panel: {
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    padding: 16,
  },
});
