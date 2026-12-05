import { useCallback, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  formatFcfa,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from '@eclat-plus/shared';
import {
  Button,
  Card,
  ErrorBox,
  Input,
  Label,
  LoadingBlock,
  Muted,
  ScreenScroll,
  SectionTitle,
} from '@/components/ui';
import { apiFetch, type CourierMission, type Delivery } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { STATUS_LABELS } from '@/lib/labels';
import { colors } from '@/lib/theme';

export default function MissionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useAuth();
  const [mission, setMission] = useState<CourierMission | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [showCollect, setShowCollect] = useState(false);

  const load = useCallback(async () => {
    if (!token || !id) return;
    try {
      const m = await apiFetch<CourierMission>(`/courier/missions/${id}`, {
        token,
      });
      setMission(m);
      if (m.delivery.order?.total) {
        setAmount(String(m.delivery.order.total));
      }
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }, [token, id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function setStatus(
    status: string,
    extra?: { collectedAmount?: number; paymentMethod?: PaymentMethod },
  ) {
    if (!mission || !token) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch<Delivery>(
        `/courier/missions/${mission.deliveryId}/status`,
        {
          method: 'POST',
          token,
          body: JSON.stringify({
            status,
            notes: notes.trim() || undefined,
            ...extra,
          }),
        },
      );
      setNotes('');
      setShowCollect(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  async function collectOnly() {
    if (!mission || !token || !amount) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/courier/missions/${mission.deliveryId}/collect`, {
        method: 'POST',
        token,
        body: JSON.stringify({
          amount: Number(amount),
          method,
          notes: notes.trim() || undefined,
        }),
      });
      setShowCollect(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  if (!mission && !error) {
    return <LoadingBlock />;
  }

  if (!mission) {
    return (
      <ScreenScroll>
        <ErrorBox message={error} />
      </ScreenScroll>
    );
  }

  const d = mission.delivery;
  const status = d.status;

  return (
    <ScreenScroll>
      <Text style={styles.badge}>
        {STATUS_LABELS[status] ?? status} · {d.trackingCode}
      </Text>
      <Text style={styles.title}>{d.recipientName}</Text>
      <Text
        style={styles.phone}
        onPress={() => void Linking.openURL(`tel:${d.recipientPhone}`)}
      >
        {d.recipientPhone}
      </Text>

      <ErrorBox message={error} />

      <Card>
        <Text style={styles.address}>
          {d.address}
          {d.city ? `, ${d.city}` : ''}
        </Text>
        <Text style={styles.total}>
          À encaisser : {d.order ? formatFcfa(d.order.total) : '—'}
        </Text>
        <Muted>Frais livraison : {formatFcfa(d.deliveryFee)}</Muted>
        {d.order?.items?.length ? (
          <View style={styles.items}>
            {d.order.items.map((it) => (
              <Text key={it.id} style={styles.item}>
                {it.quantity}× {it.productName}
              </Text>
            ))}
          </View>
        ) : null}
        {d.notes ? <Muted>Note : {d.notes}</Muted> : null}
      </Card>

      <Label>Observation</Label>
      <Input
        value={notes}
        onChangeText={setNotes}
        placeholder="Client absent, paiement Wave…"
        multiline
        style={{ minHeight: 72, textAlignVertical: 'top' }}
      />

      {status === 'ASSIGNED' ? (
        <Button
          title={busy ? '…' : 'Démarrer (en route)'}
          onPress={() => void setStatus('OUT_FOR_DELIVERY')}
          disabled={busy}
        />
      ) : null}

      {status === 'OUT_FOR_DELIVERY' ? (
        <View style={{ gap: 8 }}>
          {!showCollect ? (
            <>
              <Button
                title="Livrée + encaissement"
                onPress={() => setShowCollect(true)}
                disabled={busy}
              />
              <Button
                title="Échec de livraison"
                variant="danger"
                onPress={() => void setStatus('DELIVERY_FAILED')}
                disabled={busy}
              />
            </>
          ) : null}
        </View>
      ) : null}

      {(showCollect || status === 'DELIVERED') && status !== 'DELIVERY_FAILED' ? (
        <Card>
          <SectionTitle>
            {status === 'DELIVERED' ? 'Encaisser (complément)' : 'Encaissement'}
          </SectionTitle>
          <Label>Montant (FCFA)</Label>
          <Input
            keyboardType="number-pad"
            value={amount}
            onChangeText={setAmount}
          />
          <Label>Moyen de paiement</Label>
          <View style={styles.methods}>
            {PAYMENT_METHODS.map((m) => (
              <Text
                key={m}
                onPress={() => setMethod(m)}
                style={[
                  styles.methodChip,
                  method === m && styles.methodChipActive,
                ]}
              >
                {PAYMENT_METHOD_LABELS[m]}
              </Text>
            ))}
          </View>
          {status === 'OUT_FOR_DELIVERY' ? (
            <Button
              title={busy ? '…' : 'Confirmer livrée'}
              onPress={() =>
                void setStatus('DELIVERED', {
                  collectedAmount: Number(amount) || undefined,
                  paymentMethod: Number(amount) > 0 ? method : undefined,
                })
              }
              disabled={busy}
            />
          ) : (
            <Button
              title={busy ? '…' : 'Enregistrer encaissement'}
              onPress={() => void collectOnly()}
              disabled={busy || !amount}
            />
          )}
          {showCollect && status === 'OUT_FOR_DELIVERY' ? (
            <Button
              title="Annuler"
              variant="ghost"
              onPress={() => setShowCollect(false)}
            />
          ) : null}
        </Card>
      ) : null}

      {status === 'DELIVERY_FAILED' ? (
        <Muted>
          Échec enregistré. Le retour boutique se fait côté gérant (web).
        </Muted>
      ) : null}

      {d.payments?.length ? (
        <Card>
          <SectionTitle>Encaissements</SectionTitle>
          {d.payments.map((p) => (
            <Muted key={p.id}>
              {formatFcfa(p.amount)} ·{' '}
              {PAYMENT_METHOD_LABELS[p.method as PaymentMethod] ?? p.method}
              {p.remittedAt
                ? ' · reversé'
                : p.remittanceRequestedAt
                  ? ' · demande en cours'
                  : ' · détenu'}
            </Muted>
          ))}
        </Card>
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
  methods: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  methodChip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    overflow: 'hidden',
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 12,
    color: colors.ink,
    backgroundColor: colors.white,
  },
  methodChipActive: {
    backgroundColor: colors.gold,
    borderColor: colors.gold,
    color: colors.white,
  },
});
