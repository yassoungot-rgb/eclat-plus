import { useCallback, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { formatFcfa } from '@eclat-plus/shared';
import {
  Button,
  Card,
  ErrorBox,
  Input,
  Label,
  LoadingBlock,
  Muted,
  ScreenScroll,
} from '@/components/ui';
import { apiFetch, type Delivery } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { STATUS_LABELS } from '@/lib/labels';
import { colors } from '@/lib/theme';

export default function MissionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useAuth();
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState('');

  const load = useCallback(async () => {
    if (!token || !id) return;
    try {
      const res = await apiFetch<{ deliveries: Delivery[] }>(
        '/deliveries/mine',
        { token },
      );
      const found = (res.deliveries || []).find((d) => d.id === id) || null;
      setDelivery(found);
      if (!found) setError('Livraison introuvable.');
      else setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }, [token, id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function setStatus(status: string) {
    if (!delivery || !token) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ delivery: Delivery }>(
        `/deliveries/${delivery.id}/status`,
        {
          method: 'PATCH',
          token,
          body: JSON.stringify({
            status,
            note: notes.trim() || undefined,
          }),
        },
      );
      setDelivery(res.delivery);
      setNotes('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  if (!delivery && !error) {
    return <LoadingBlock />;
  }

  if (!delivery) {
    return (
      <ScreenScroll>
        <ErrorBox message={error} />
      </ScreenScroll>
    );
  }

  const status = delivery.status;

  return (
    <ScreenScroll>
      <Text style={styles.badge}>
        {STATUS_LABELS[status] ?? status} · {delivery.trackingCode}
      </Text>
      <Text style={styles.title}>{delivery.customerName}</Text>
      {delivery.customerPhone ? (
        <Text
          style={styles.phone}
          onPress={() => void Linking.openURL(`tel:${delivery.customerPhone}`)}
        >
          {delivery.customerPhone}
        </Text>
      ) : null}

      <ErrorBox message={error} />

      <Card>
        <Text style={styles.address}>
          {delivery.address}
          {delivery.city ? `, ${delivery.city}` : ''}
        </Text>
        <Text style={styles.total}>
          À encaisser : {formatFcfa(delivery.total)}
        </Text>
        <Muted>Frais livraison : {formatFcfa(delivery.deliveryFee)}</Muted>
        {delivery.items?.length ? (
          <View style={styles.items}>
            {delivery.items.map((it, idx) => (
              <Text key={`${it.productId}-${idx}`} style={styles.item}>
                {it.quantity}× {it.productName}
              </Text>
            ))}
          </View>
        ) : null}
        {delivery.note ? <Muted>Note : {delivery.note}</Muted> : null}
        {delivery.paymentConfirmedAt ? (
          <Muted>Paiement confirmé · {delivery.paymentConfirmedAt.slice(0, 10)}</Muted>
        ) : null}
      </Card>

      <Label>Observation</Label>
      <Input
        value={notes}
        onChangeText={setNotes}
        placeholder="Client absent, paiement Wave…"
        multiline
        style={{ minHeight: 72, textAlignVertical: 'top' }}
      />

      {status === 'en_préparation' ? (
        <Button
          title={busy ? '…' : 'Expédier'}
          onPress={() => void setStatus('expédiée')}
          disabled={busy}
        />
      ) : null}

      {status === 'expédiée' ? (
        <Button
          title={busy ? '…' : 'En transit'}
          onPress={() => void setStatus('en_transit')}
          disabled={busy}
        />
      ) : null}

      {status === 'en_transit' || status === 'expédiée' ? (
        <View style={{ gap: 8, marginTop: 8 }}>
          <Button
            title={busy ? '…' : 'Livrée et payée'}
            onPress={() => void setStatus('livrée')}
            disabled={busy}
          />
          <Button
            title="Non livrée"
            variant="danger"
            onPress={() => void setStatus('non_livrée')}
            disabled={busy}
          />
        </View>
      ) : null}

      {status === 'en_préparation' ? (
        <View style={{ marginTop: 8 }}>
          <Button
            title={busy ? '…' : 'En transit direct'}
            variant="secondary"
            onPress={() => void setStatus('en_transit')}
            disabled={busy}
          />
        </View>
      ) : null}

      {status === 'livrée' || status === 'non_livrée' || status === 'annulée' ? (
        <Muted>
          Mission clôturée — plus de modification côté livreur.
        </Muted>
      ) : null}
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  badge: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 12,
    color: colors.muted,
    textTransform: 'uppercase',
  },
  title: {
    fontFamily: 'Fraunces_600SemiBold',
    fontSize: 26,
    color: colors.ink,
    marginTop: 4,
  },
  phone: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 18,
    color: colors.roseDeep,
    marginBottom: 12,
    marginTop: 4,
  },
  address: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 15,
    color: colors.ink,
    marginBottom: 8,
  },
  total: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 16,
    color: colors.ink,
  },
  items: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 4,
  },
  item: {
    fontFamily: 'Manrope_500Medium',
    fontSize: 14,
    color: colors.ink,
  },
});
