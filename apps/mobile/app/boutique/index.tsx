import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { formatFcfa } from '@eclat-plus/shared';
import {
  BrandTitle,
  Button,
  Card,
  ErrorBox,
  Muted,
  RowBetween,
  ScreenScroll,
  SectionTitle,
} from '@/components/ui';
import { apiFetch, type DashboardData } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  canManageDeliveries,
  canReadDashboard,
  canReadFinance,
  canReadOrders,
  canReadReports,
  canReadStock,
  isCourier,
} from '@/lib/permissions';
import { colors } from '@/lib/theme';

type NavItem = {
  href: '/boutique/orders' | '/boutique/stock' | '/boutique/deliveries' | '/boutique/finance' | '/boutique/reports' | '/courier';
  label: string;
  hint: string;
};

export default function BoutiqueHomeScreen() {
  const { token, user, logout } = useAuth();
  const router = useRouter();
  const [dash, setDash] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token || !canReadDashboard(user)) {
      setDash(null);
      return;
    }
    try {
      const d = await apiFetch<DashboardData>('/dashboard', { token });
      setDash(d);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }, [token, user]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const links: NavItem[] = [];
  if (canReadOrders(user)) {
    links.push({
      href: '/boutique/orders',
      label: 'Commandes',
      hint: 'Lecture des commandes',
    });
  }
  if (canReadStock(user)) {
    links.push({
      href: '/boutique/stock',
      label: 'Stocks & alertes',
      hint: 'Niveaux et ruptures',
    });
  }
  if (canManageDeliveries(user)) {
    links.push({
      href: '/boutique/deliveries',
      label: 'Livraisons',
      hint: 'Suivi des courses',
    });
  }
  if (canReadFinance(user)) {
    links.push({
      href: '/boutique/finance',
      label: 'Encaissements',
      hint: 'Recettes & créances',
    });
  }
  if (canReadReports(user)) {
    links.push({
      href: '/boutique/reports',
      label: 'Rapports',
      hint: 'Bilans période (lecture)',
    });
  }
  if (isCourier(user) || user?.roles.includes('SUPER_ADMIN')) {
    links.push({
      href: '/courier',
      label: 'Espace livreur',
      hint: 'Missions terrain',
    });
  }

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={() => void onRefresh()}>
      <BrandTitle subtitle={`${user?.name ?? ''} · ${user?.roles.join(', ')}`} />
      <ErrorBox message={error} />

      {canReadDashboard(user) && dash ? (
        <Card>
          <SectionTitle>Résumé</SectionTitle>
          <RowBetween left="CA (payé/livré)" right={formatFcfa(dash.ca.total)} />
          <RowBetween
            left="Encaissements"
            right={formatFcfa(dash.encaissements.total)}
          />
          <RowBetween
            left="Reversements"
            right={formatFcfa(dash.remittances.total)}
          />
          <RowBetween left="Dépenses" right={formatFcfa(dash.depenses.total)} />
          <RowBetween
            left="Caisse attendue (E)"
            right={formatFcfa(dash.caisse.E)}
          />
          <Muted>
            Livraisons actives : {dash.livraisons.active} · Alertes stock :{' '}
            {dash.stocks.lowStock + dash.stocks.outOfStock} · Impayés :{' '}
            {dash.commandes.unpaidOpen}
          </Muted>
        </Card>
      ) : null}

      {!canReadDashboard(user) && canReadStock(user) ? (
        <Muted>Accès stock — pas de dashboard financier.</Muted>
      ) : null}

      <SectionTitle>Modules</SectionTitle>
      {links.length === 0 ? (
        <Muted>Aucun module autorisé pour ce rôle.</Muted>
      ) : (
        links.map((l) => (
          <Pressable
            key={l.href}
            onPress={() => router.push(l.href)}
            style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
          >
            <Card>
              <Text style={styles.linkTitle}>{l.label}</Text>
              <Muted>{l.hint}</Muted>
            </Card>
          </Pressable>
        ))
      )}

      <View style={{ marginTop: 12 }}>
        <Button title="Se déconnecter" onPress={() => void logout()} variant="ghost" />
      </View>
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  linkTitle: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 16,
    color: colors.ink,
    marginBottom: 2,
  },
});
