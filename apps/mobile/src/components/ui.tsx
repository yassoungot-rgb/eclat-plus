import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewProps,
} from 'react-native';
import { colors } from '@/lib/theme';

export function Screen({
  children,
  ...rest
}: ViewProps & { children: React.ReactNode }) {
  return (
    <View style={styles.screen} {...rest}>
      {children}
    </View>
  );
}

export function ScreenScroll({
  children,
  refreshing,
  onRefresh,
}: {
  children: React.ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.scrollContent}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={!!refreshing}
            onRefresh={onRefresh}
            tintColor={colors.roseDeep}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  );
}

export function BrandTitle({ subtitle }: { subtitle?: string }) {
  return (
    <View style={styles.brandBlock}>
      <Image
        source={require('../../assets/logo-eclat-plus.jpg')}
        style={styles.brandLogo}
        accessibilityLabel="ECLAT-PLUS"
        resizeMode="contain"
      />
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

export function Card({ children }: { children: React.ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function Label({ children }: { children: React.ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function Input(props: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor={colors.muted}
      {...props}
      style={[styles.input, props.style]}
    />
  );
}

export function Button({
  title,
  onPress,
  disabled,
  variant = 'primary',
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
}) {
  const bg =
    variant === 'primary'
      ? colors.roseDeep
      : variant === 'secondary'
        ? colors.gold
        : variant === 'danger'
          ? colors.danger
          : 'transparent';
  const color = variant === 'ghost' ? colors.roseDeep : colors.white;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        variant === 'ghost' && styles.buttonGhost,
      ]}
    >
      <Text style={[styles.buttonText, { color }]}>{title}</Text>
    </Pressable>
  );
}

export function ErrorBox({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View style={styles.errorBox}>
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

export function Muted({ children }: { children: React.ReactNode }) {
  return <Text style={styles.muted}>{children}</Text>;
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

export function RowBetween({
  left,
  right,
}: {
  left: string;
  right: string;
}) {
  return (
    <View style={styles.rowBetween}>
      <Text style={styles.rowLeft}>{left}</Text>
      <Text style={styles.rowRight}>{right}</Text>
    </View>
  );
}

export function LoadingBlock({ label = 'Chargement…' }: { label?: string }) {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.roseDeep} />
      <Muted>{label}</Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.cream,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  brandBlock: {
    marginBottom: 16,
    alignItems: 'flex-start',
  },
  brandLogo: {
    width: 112,
    height: 112,
    borderRadius: 56,
  },
  subtitle: {
    marginTop: 8,
    fontFamily: 'Manrope_500Medium',
    fontSize: 14,
    color: colors.muted,
  },
  card: {
    backgroundColor: 'rgba(255,255,255,0.88)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    marginBottom: 12,
  },
  label: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 13,
    color: colors.ink,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontFamily: 'Manrope_500Medium',
    fontSize: 16,
    color: colors.ink,
    marginBottom: 12,
  },
  button: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  buttonGhost: {
    borderWidth: 1,
    borderColor: colors.goldBorder,
  },
  buttonText: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 15,
  },
  errorBox: {
    backgroundColor: colors.dangerBg,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  errorText: {
    color: colors.danger,
    fontFamily: 'Manrope_500Medium',
    fontSize: 14,
  },
  muted: {
    fontFamily: 'Manrope_500Medium',
    fontSize: 13,
    color: colors.muted,
  },
  sectionTitle: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 18,
    color: colors.ink,
    marginBottom: 10,
    marginTop: 4,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 6,
  },
  rowLeft: {
    flex: 1,
    fontFamily: 'Manrope_500Medium',
    color: colors.muted,
    fontSize: 14,
  },
  rowRight: {
    fontFamily: 'Manrope_700Bold',
    color: colors.ink,
    fontSize: 14,
  },
  loading: {
    padding: 24,
    alignItems: 'center',
    gap: 10,
  },
});
