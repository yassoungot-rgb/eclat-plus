import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import {
  AccessModePicker,
  type AccessModeId,
} from '@/components/access-mode-picker';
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
  const [accessMode, setAccessMode] = useState<AccessModeId>('livreur');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [apiUrl, setApiUrlField] = useState(DEFAULT_API_URL);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [health, setHealth] = useState<string | null>(null);

  const showApiUrl = accessMode === 'superadmin';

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
      // Non–Super Admin always uses the persisted / default live API URL.
      const urlToUse = showApiUrl ? apiUrl : getApiUrl() || DEFAULT_API_URL;
      await setApiUrl(urlToUse);
      const h = await healthCheck();
      if (showApiUrl) {
        setHealth(h.ok ? `API OK · ${h.service || 'eclat-plus'}` : 'API indisponible');
      }
      const u = await login(username, password);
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
          <Label>Mode d’accès</Label>
          <AccessModePicker
            value={accessMode}
            onChange={(mode) => {
              setAccessMode(mode);
              setError(null);
              setHealth(null);
            }}
          />
          {showApiUrl ? (
            <>
              <Label>URL API</Label>
              <Input
                autoCapitalize="none"
                autoCorrect={false}
                value={apiUrl}
                onChangeText={setApiUrlField}
                placeholder="https://eclat-plus.apps.grok.bot/api"
              />
            </>
          ) : null}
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
            disabled={
              busy || !username || !password || (showApiUrl && !apiUrl)
            }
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
          {showApiUrl ? (
            <Muted>
              Défaut : {DEFAULT_API_URL}
              {'\n'}
              Actuelle : {getApiUrl()}
              {health ? `\n${health}` : ''}
            </Muted>
          ) : (
            <Muted>Mode : connexion à l’API ECLAT-PLUS live</Muted>
          )}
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
