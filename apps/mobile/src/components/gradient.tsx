import { StyleSheet, View } from 'react-native';
import { colors } from '@/lib/theme';

/** Atmosphère beige / rose / doré (sans dépendance expo-linear-gradient). */
export function LinearGradientFallback() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.blob, styles.rose]} />
      <View style={[styles.blob, styles.gold]} />
      <View style={styles.base} />
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.cream,
    zIndex: -2,
  },
  blob: {
    position: 'absolute',
    borderRadius: 999,
    zIndex: -1,
  },
  rose: {
    width: 280,
    height: 280,
    top: -60,
    left: -40,
    backgroundColor: 'rgba(232,180,184,0.45)',
  },
  gold: {
    width: 220,
    height: 220,
    top: 40,
    right: -50,
    backgroundColor: 'rgba(184,148,63,0.18)',
  },
});
