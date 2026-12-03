import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, useFocusEffect } from 'expo-router';
import { formatFcfa } from '@eclat-plus/shared';
import {
  Card,
  ErrorBox,
  Muted,
  ScreenScroll,
  SectionTitle,
} from '@/components/ui';
import { apiFetch, type ReportMeta, type ReportPayload } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { canReadReports } from '@/lib/permissions';
import { colors } from '@/lib/theme';

export default function ReportsScreen() {
  const { token, user } = useAuth();
  const [meta, setMeta] = useState<ReportMeta | null>(null);
  const [type, setType] = useState('bilan');
  const [period, setPeriod] = useState('day');
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const allowed = canReadReports(user);

  const loadMeta = useCallback(async () => {
    if (!token || !allowed) return;
    try {
      const m = await apiFetch<ReportMeta>('/reports/meta', { token });
      setMeta(m);
      if (m.kinds[0]) setType(m.kinds[0].id);
      if (m.periods[0]) setPeriod(m.periods[0].id);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    }
  }, [token, allowed]);

  useFocusEffect(
    useCallback(() => {
      void loadMeta();
    }, [loadMeta]),
  );

  async function loadReport(nextType = type, nextPeriod = period) {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const q = new URLSearchParams({ type: nextType, period: nextPeriod });
      const r = await apiFetch<ReportPayload>(`/reports?${q}`, { token });
      setReport(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  }

  const summary = extractSummary(report);

  if (!allowed) {
    return <Redirect href="/boutique" />;
  }

  return (
    <ScreenScroll>
      <SectionTitle>Rapports (lecture)</SectionTitle>
      <Muted>Exports PDF/Excel disponibles sur le web.</Muted>
      <ErrorBox message={error} />

      <Text style={styles.label}>Type</Text>
      <View style={styles.chips}>
        {(meta?.kinds ?? []).map((k) => (
          <Chip
            key={k.id}
            label={k.label}
            active={type === k.id}
            onPress={() => {
              setType(k.id);
              void loadReport(k.id, period);
            }}
          />
        ))}
      </View>

      <Text style={styles.label}>Période</Text>
      <View style={styles.chips}>
        {(meta?.periods ?? []).map((p) => (
          <Chip
            key={p.id}
            label={p.label}
            active={period === p.id}
            onPress={() => {
              setPeriod(p.id);
              void loadReport(type, p.id);
            }}
          />
        ))}
      </View>

      <Pressable
        onPress={() => void loadReport()}
        style={({ pressed }) => [
          styles.loadBtn,
          { opacity: busy || pressed ? 0.7 : 1 },
        ]}
      >
        <Text style={styles.loadText}>
          {busy ? 'Chargement…' : 'Afficher le rapport'}
        </Text>
      </Pressable>

      {report ? (
        <Card>
          <Text style={styles.title}>{report.label}</Text>
          <Muted>
            {report.period.from} → {report.period.to}
          </Muted>
          {summary.map((row) => (
            <View key={row.label} style={styles.row}>
              <Text style={styles.rowLabel}>{row.label}</Text>
              <Text style={styles.rowValue}>{row.value}</Text>
            </View>
          ))}
          {summary.length === 0 ? (
            <Muted>Rapport chargé — détail dense consultable sur le web.</Muted>
          ) : null}
        </Card>
      ) : null}
    </ScreenScroll>
  );
}

function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, active && styles.chipActive]}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

function extractSummary(
  report: ReportPayload | null,
): Array<{ label: string; value: string }> {
  if (!report?.data) return [];
  const d = report.data;
  const rows: Array<{ label: string; value: string }> = [];
  const pick = (label: string, key: string) => {
    const v = d[key];
    if (typeof v === 'number') rows.push({ label, value: formatFcfa(v) });
  };
  pick('CA', 'ca');
  pick('Encaissements', 'encaissements');
  pick('Dépenses', 'depenses');
  pick('Reversements', 'remittances');
  pick('Résultat', 'resultat');
  if (typeof d.total === 'number') {
    rows.push({ label: 'Total', value: formatFcfa(d.total) });
  }
  if (typeof d.count === 'number') {
    rows.push({ label: 'Lignes', value: String(d.count) });
  }
  // nested totals often used
  const totals = d.totals as Record<string, unknown> | undefined;
  if (totals) {
    for (const [k, v] of Object.entries(totals)) {
      if (typeof v === 'number') {
        rows.push({ label: k, value: formatFcfa(v) });
      }
    }
  }
  return rows.slice(0, 12);
}

const styles = StyleSheet.create({
  label: {
    marginTop: 8,
    marginBottom: 6,
    fontFamily: 'Manrope_600SemiBold',
    color: colors.ink,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.white,
  },
  chipActive: {
    backgroundColor: colors.roseDeep,
    borderColor: colors.roseDeep,
  },
  chipText: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 12,
    color: colors.ink,
  },
  chipTextActive: {
    color: colors.white,
  },
  loadBtn: {
    marginVertical: 12,
    backgroundColor: colors.gold,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  loadText: {
    fontFamily: 'Manrope_700Bold',
    color: colors.white,
  },
  title: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 16,
    color: colors.ink,
    marginBottom: 4,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
    gap: 8,
  },
  rowLabel: {
    flex: 1,
    fontFamily: 'Manrope_500Medium',
    color: colors.muted,
  },
  rowValue: {
    fontFamily: 'Manrope_700Bold',
    color: colors.ink,
  },
});
