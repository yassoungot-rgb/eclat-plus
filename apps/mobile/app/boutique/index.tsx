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
import { apiFetch, type FinanceDashboard } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  canManageDeliveries,
  canReadDashboard,
  canReadFinance,
  canReadOrders,
  canReadReports,
  canReadStock,
  isCourier,
  roleLabel,
} from '@/lib/permissions';
import { colors } from '@/lib/theme';

type NavItem = {
  href:
    | '/boutique/orders'
    | '/boutique/stock'
    | '/boutique/deliveries'
    | '/boutique/finance'
    | '/boutique/reports'
    | '/courier';
  label: string;
  hint: string;
};

export default function BoutiqueHomeScreen() {
  const { token, user, logout } = useAuth();
  const router = useRouter();
  const [dash, setDash] = useState<FinanceDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token || !canReadDashboard(user)) {
      setDash(null);
      return;
    }
    try {
      const today = new Date().toISOString().slice(0, 10);
      const res = await apiFetch<{ dashboard: FinanceDashboard }>(
        `/finance/dashboard?from=${today}&to=${today}`,
        { token },
      );
      setDash(res.dashboard);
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
      label: 'Ventes',
      hint: 'Lecture des ventes',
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
      label: 'Finances',
      hint: 'CA, trésorerie, dépenses',
    });
  }
  if (canReadReports(user)) {
    links.push({
      href: '/boutique/reports',
      label: 'Rapports',
      hint: 'Bilan période (lecture)',
    });
  }
  if (isCourier(user) || user?.role === 'superadmin') {
    links.push({
      href: '/courier',
      label: 'Espace livreur',
      hint: 'Missions terrain',
    });
  }

  return (
    <ScreenScroll refreshing={refreshing} onRefresh={() => void onRefresh()}>
      <BrandTitle
        subtitle={`${user?.name ?? ''} · ${roleLabel(user?.role)}`}
      />
      <ErrorBox message={error} />

      {canReadDashboard(user) && dash ? (
        <Card>
          <SectionTitle>Résumé du jour</SectionTitle>
          <RowBetween left="CA (payé)" right={formatFcfa(dash.revenue)} />
          <RowBetween left="Dépenses" right={formatFcfa(dash.expenses)} />
          <RowBetween left="Achats" right={formatFcfa(dash.purchases)} />
          <RowBetween
            left="Trésorerie"
            right={formatFcfa(dash.treasuryBalance)}
          />
          <RowBetween
            left="Résultat estimé"
            right={formatFcfa(dash.estimatedResult)}
          />
          <Muted>
            Ventes : {dash.salesCount} · Unités : {dash.unitsSold} · Dettes
            fournisseurs : {formatFcfa(dash.supplierDebt)}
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
        <Button
          title="Se déconnecter"
          onPress={() => void logout()}
          variant="ghost"
        />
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
