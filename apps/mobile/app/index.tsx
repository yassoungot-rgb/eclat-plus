import { Redirect } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { isCourierOnly } from '@/lib/permissions';
import { LoadingBlock, Screen } from '@/components/ui';

export default function Index() {
  const { ready, token, user } = useAuth();

  if (!ready) {
    return (
      <Screen>
        <LoadingBlock label="ECLAT-PLUS…" />
      </Screen>
    );
  }

  if (!token || !user) {
    return <Redirect href="/login" />;
  }

  if (isCourierOnly(user)) {
    return <Redirect href="/courier" />;
  }

  return <Redirect href="/boutique" />;
}
