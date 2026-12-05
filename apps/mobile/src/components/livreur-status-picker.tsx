import { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Button, Muted } from '@/components/ui';
import {
  LIVREUR_STATUS_OPTIONS,
  STATUS_LABELS,
  isLivreurLockedStatus,
  livreurOptionLabel,
  type LivreurStatusValue,
} from '@/lib/labels';
import { colors } from '@/lib/theme';

function draftFromStatus(status: string): LivreurStatusValue {
  if (LIVREUR_STATUS_OPTIONS.some((o) => o.value === status)) {
    return status as LivreurStatusValue;
  }
  return 'en_transit';
}

type Props = {
  currentStatus: string;
  trackingCode: string;
  saleId?: string;
  busy?: boolean;
  onConfirm: (status: LivreurStatusValue) => Promise<void> | void;
};

export function LivreurStatusPicker({
  currentStatus,
  trackingCode,
  saleId,
  busy,
  onConfirm,
}: Props) {
  const locked = isLivreurLockedStatus(currentStatus);
  const [draft, setDraft] = useState<LivreurStatusValue>(() =>
    draftFromStatus(currentStatus),
  );
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setDraft(draftFromStatus(currentStatus));
  }, [currentStatus]);

  if (locked) {
    return (
      <Muted>
        Statut : {livreurOptionLabel(currentStatus)} · verrouillé
      </Muted>
    );
  }

  function askConfirm() {
    if (draft === currentStatus) {
      Alert.alert('Statut', 'Choisissez un nouveau statut avant de valider.');
      return;
    }
    const label = livreurOptionLabel(draft);
    const locks =
      LIVREUR_STATUS_OPTIONS.find((o) => o.value === draft)?.locks ?? false;
    const saleBit = saleId ? ` (vente ${saleId})` : '';
    const lockBit = locks
      ? `\n\nAprès « ${label} », vous ne pourrez plus modifier ce statut.`
      : '\n\nVous pourrez encore changer le statut tant qu’il reste « Reporté ».';

    Alert.alert(
      'Confirmer le statut',
      `Confirmer « ${label} » pour ${trackingCode}${saleBit} ?${lockBit}`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Confirmer',
          style: locks ? 'destructive' : 'default',
          onPress: () => {
            void onConfirm(draft);
          },
        },
      ],
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.current}>
        Actuel : {livreurOptionLabel(currentStatus)}
      </Text>
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.select, { opacity: pressed ? 0.85 : 1 }]}
      >
        <Text style={styles.selectText}>{livreurOptionLabel(draft)}</Text>
        <Text style={styles.chevron}>▾</Text>
      </Pressable>

      <Button
        title={busy ? 'Validation…' : 'Valider'}
        onPress={askConfirm}
        disabled={!!busy || draft === currentStatus}
      />

      <Modal visible={open} transparent animationType="fade">
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Choisir le statut</Text>
            {LIVREUR_STATUS_OPTIONS.map((opt) => (
              <Pressable
                key={opt.value}
                onPress={() => {
                  setDraft(opt.value);
                  setOpen(false);
                }}
                style={[
                  styles.option,
                  draft === opt.value && styles.optionActive,
                ]}
              >
                <Text
                  style={[
                    styles.optionText,
                    draft === opt.value && styles.optionTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
                {opt.locks ? (
                  <Text style={styles.optionHint}>verrouille</Text>
                ) : (
                  <Text style={styles.optionHint}>modifiable ensuite</Text>
                )}
              </Pressable>
            ))}
            <Button title="Fermer" variant="ghost" onPress={() => setOpen(false)} />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8, marginTop: 8 },
  current: {
    fontFamily: 'Manrope_500Medium',
    fontSize: 13,
    color: colors.muted,
  },
  select: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectText: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 15,
    color: colors.ink,
  },
  chevron: {
    fontFamily: 'Manrope_700Bold',
    color: colors.muted,
    fontSize: 14,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.cream,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    gap: 8,
  },
  sheetTitle: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 16,
    color: colors.ink,
    marginBottom: 4,
  },
  option: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 12,
    backgroundColor: colors.white,
  },
  optionActive: {
    borderColor: colors.roseDeep,
    backgroundColor: 'rgba(176, 74, 99, 0.08)',
  },
  optionText: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 15,
    color: colors.ink,
  },
  optionTextActive: { color: colors.roseDeep },
  optionHint: {
    marginTop: 2,
    fontFamily: 'Manrope_500Medium',
    fontSize: 12,
    color: colors.muted,
  },
});
