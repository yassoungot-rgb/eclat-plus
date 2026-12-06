import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/lib/theme';

export const ACCESS_MODES = [
  { id: 'superadmin', label: 'Super Admin' },
  { id: 'admin', label: 'Admin' },
  { id: 'livreur', label: 'Livreur' },
  { id: 'caissiere', label: 'Caissière' },
  { id: 'gerant', label: 'Gérant' },
] as const;

export type AccessModeId = (typeof ACCESS_MODES)[number]['id'];

export function accessModeLabel(id: AccessModeId): string {
  return ACCESS_MODES.find((m) => m.id === id)?.label ?? id;
}

type Props = {
  value: AccessModeId;
  onChange: (mode: AccessModeId) => void;
};

export function AccessModePicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.select, { opacity: pressed ? 0.85 : 1 }]}
        accessibilityRole="button"
        accessibilityLabel="Mode d’accès"
      >
        <Text style={styles.selectText}>{accessModeLabel(value)}</Text>
        <Text style={styles.chevron}>▾</Text>
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Mode d’accès</Text>
            {ACCESS_MODES.map((mode) => {
              const selected = mode.id === value;
              return (
                <Pressable
                  key={mode.id}
                  onPress={() => {
                    onChange(mode.id);
                    setOpen(false);
                  }}
                  style={({ pressed }) => [
                    styles.option,
                    selected && styles.optionSelected,
                    { opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <Text
                    style={[
                      styles.optionText,
                      selected && styles.optionTextSelected,
                    ]}
                  >
                    {mode.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 8 },
  select: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectText: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 16,
    color: colors.ink,
  },
  chevron: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 14,
    color: colors.muted,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(44,36,32,0.45)',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: {
    backgroundColor: colors.cream,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    padding: 14,
    gap: 6,
  },
  sheetTitle: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 16,
    color: colors.ink,
    marginBottom: 6,
  },
  option: {
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  optionSelected: {
    borderColor: colors.logoRed,
    backgroundColor: colors.logoRedSoft,
  },
  optionText: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 15,
    color: colors.ink,
  },
  optionTextSelected: {
    color: colors.logoRed,
  },
});
