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
  healthCheck,
  initApiUrl,
  setApiUrl,
} from '@/lib/api';
import { colors } from '@/lib/theme';

export default function LoginScreen() {
  const { ready, token, user, login } = useAuth();
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [apiUrl, setApiUrlField] = useState(DEFAULT_API_URL);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [health, setHealth] = useState<string | null>(null);

  useEffect(() => {
    void initApiUrl().then((url) => setApiUrlField(url));
  }, []);

  if (ready && token && user) {
    return <Redirect href={user.role === 'livreur' ? '/courier' : '/boutique'} />;
  }

  async function onSubmit() {
    setBusy(true);
    setError(null);
    setHealth(null);
    try {
      await setApiUrl(apiUrl);
      const h = await healthCheck();
      setHealth(h.ok ? `API OK · ${h.service || 'eclat-plus'}` : 'API indisponible');
      const u = await login(username, password);
      // roleAccess is refreshed inside login(); livreur → courier, sinon boutique
      router.replace(u.role === 'livreur' ? '/courier' : '/boutique');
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
        <BrandTitle subtitle="GEST-ECLAT+ · Côte d’Ivoire" />
        <View style={styles.panel}>
          <ErrorBox message={error} />
          <Label>URL API</Label>
          <Input
            autoCapitalize="none"
            autoCorrect={false}
            value={apiUrl}
            onChangeText={setApiUrlField}
            placeholder="https://eclat-plus.apps.grok.bot/api"
          />
          <Label>Identifiant</Label>
          <Input
            autoCapitalize="none"
            autoCorrect={false}
            value={username}
            onChangeText={setUsername}
            placeholder="identifiant"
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
          <Button
            title="Demande d’accès"
            variant="secondary"
            onPress={() => router.push('/register')}
          />
          <Button
            title="Mot de passe oublié"
            variant="ghost"
            onPress={() => router.push('/forgot-password')}
          />
          <Muted>
            Défaut : {DEFAULT_API_URL}
            {'\n'}
            Actuelle : {getApiUrl()}
            {health ? `\n${health}` : ''}
          </Muted>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center', padding: 20 },
  panel: {
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    padding: 16,
    gap: 4,
  },
});
