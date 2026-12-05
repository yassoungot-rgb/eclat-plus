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
import {
  apiFetch,
  buildStockAlerts,
  isCountedSale,
  isPendingSale,
  isSameDay,
  type Delivery,
  type Product,
  type Sale,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { MODULE_LABELS, roleLabel, type AppRoute } from '@/lib/roles';
import { colors } from '@/lib/theme';

type NavItem = {
  path: AppRoute;
  href:
    | '/boutique'
    | '/boutique/orders'
    | '/boutique/stock'
    | '/boutique/deliveries'
    | '/boutique/livreurs'
    | '/boutique/users'
    | '/boutique/finance'
    | '/boutique/suppliers'
    | '/boutique/purchases'
    | '/boutique/expenses'
    | '/boutique/treasury'
    | '/boutique/reports'
    | '/courier';
  hint: string;
};

const NAV: NavItem[] = [
  { path: '/ventes', href: '/boutique/orders', hint: 'Caisse & historique' },
  { path: '/stock', href: '/boutique/stock', hint: 'Produits & alertes' },
  { path: '/livraisons', href: '/boutique/deliveries', hint: 'Courses' },
  { path: '/livreurs', href: '/boutique/livreurs', hint: 'Carriers' },
  { path: '/finances', href: '/boutique/finance', hint: 'Bilans' },
  { path: '/fournisseurs', href: '/boutique/suppliers', hint: 'Fiches & dettes' },
  { path: '/achats', href: '/boutique/purchases', hint: 'Approvisionnement' },
  { path: '/depenses', href: '/boutique/expenses', hint: 'Charges' },
  { path: '/tresorerie', href: '/boutique/treasury', hint: 'Comptes' },
  { path: '/rapports', href: '/boutique/reports', hint: 'Stats période' },
  { path: '/utilisateurs', href: '/boutique/users', hint: 'Comptes & resets' },
];

export default function BoutiqueHomeScreen() {
  const { token, user, canAccess, logout } = useAuth();
  const router = useRouter();
  const [sales, setSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const tasks: Promise<void>[] = [];
      if (canAccess('/ventes') || canAccess('/rapports')) {
        tasks.push(
          apiFetch<{ sales: Sale[] }>('/sales', { token }).then((r) =>
            setSales(r.sales || []),
          ),
        );
      }
      if (canAccess('/stock')) {
        tasks.push(
          apiFetch<{ products: Product[] }>('/products', { token }).then((r) =>
            setProducts(r.products || []),
          ),
        );
      }
      if (canAccess('/livraisons')) {
        tasks.push(
          apiFetch<{ deliveries: Delivery[] }>('/deliveries', { token }).then(
            (r) => setDeliveries(r.deliveries || []),
          ),
        );
      }
      await Promise.all(tasks);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }, [token, canAccess]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const todayPaid = sales.filter((s) => isSameDay(s.createdAt) && isCountedSale(s));
  const todayPending = sales.filter(
    (s) => isSameDay(s.createdAt) && isPendingSale(s),
  );
  const todayRevenue = todayPaid.reduce((sum, s) => sum + Number(s.total || 0), 0);
  const alerts = buildStockAlerts(products);
  const openDeliveries = deliveries.filter(
    (d) => !['livrée', 'non_livrée', 'annulée'].includes(d.status),
  );
  const links = NAV.filter((n) => canAccess(n.path));
  if (user?.role === 'superadmin' || user?.role === 'livreur') {
    // space livreur shortcut for superadmin only if not already livreur-only
  }

  return (
    <ScreenScroll
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void load().finally(() => setRefreshing(false));
      }}
    >
      <BrandTitle subtitle={`${user?.name ?? ''} · ${roleLabel(user?.role)}`} />
      <Muted>ECLAT PLUS · tableau de bord mobile</Muted>
      <ErrorBox message={error} />

      <Card>
        <SectionTitle>Aujourd’hui</SectionTitle>
        {canAccess('/ventes') || canAccess('/rapports') ? (
          <>
            <RowBetween left="CA (payé)" right={formatFcfa(todayRevenue)} />
            <Muted>
              {todayPaid.length} payée(s)
              {todayPending.length
                ? ` · ${todayPending.length} en attente`
                : ''}
            </Muted>
          </>
        ) : null}
        {canAccess('/stock') ? (
          <RowBetween
            left="Alertes stock"
            right={String(alerts.counts.lowStock + alerts.counts.outOfStock)}
          />
        ) : null}
        {canAccess('/livraisons') ? (
          <RowBetween
            left="Livraisons ouvertes"
            right={String(openDeliveries.length)}
          />
        ) : null}
      </Card>

      {canAccess('/ventes') ? (
        <Button
          title="Nouvelle vente"
          onPress={() => router.push('/boutique/sale-new')}
        />
      ) : null}

      <SectionTitle>Modules</SectionTitle>
      {links.map((l) => (
        <Pressable
          key={l.path}
          onPress={() => router.push(l.href)}
          style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
        >
          <Card>
            <Text style={styles.linkTitle}>{MODULE_LABELS[l.path]}</Text>
            <Muted>{l.hint}</Muted>
          </Card>
        </Pressable>
      ))}

      {(user?.role === 'superadmin' || user?.role === 'admin') && (
        <Pressable onPress={() => router.push('/courier')}>
          <Card>
            <Text style={styles.linkTitle}>Espace livreur</Text>
            <Muted>Vue missions terrain</Muted>
          </Card>
        </Pressable>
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
