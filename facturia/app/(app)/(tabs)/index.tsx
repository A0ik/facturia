import React, { useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAuthStore } from '../../../stores/authStore';
import { useDataStore } from '../../../stores/dataStore';
import InvoiceCard from '../../../components/InvoiceCard';
import { Colors, FontSize, Spacing, Radius } from '../../../constants/Colors';
import { Ionicons } from '@expo/vector-icons';

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(amount);

export default function Dashboard() {
  const router = useRouter();
  const { profile } = useAuthStore();
  const { invoices, stats, fetchInvoices, fetchClients, computeStats } = useDataStore();
  const [refreshing, setRefreshing] = React.useState(false);

  useEffect(() => {
    fetchInvoices();
    fetchClients();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchInvoices();
    setRefreshing(false);
  };

  const recentInvoices = invoices.slice(0, 5);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Bonjour' : hour < 18 ? 'Bon après-midi' : 'Bonsoir';
  const firstName = profile?.company_name?.split(' ')[0] || '';

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>{greeting}</Text>
            <Text style={styles.companyName}>
              {profile?.company_name || 'Mon entreprise'}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push('/(app)/(tabs)/settings')}
            style={styles.avatarBtn}
          >
            {profile?.logo_url ? (
              <Image source={{ uri: profile.logo_url }} style={styles.avatarImg} />
            ) : (
              <Text style={styles.avatarText}>
                {(profile?.company_name || 'M').charAt(0).toUpperCase()}
              </Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Stats cards */}
        <View style={styles.statsGrid}>
          <View style={[styles.statCard, styles.statCardPrimary]}>
            <Text style={styles.statLabelLight}>CA ce mois</Text>
            <Text style={styles.statValueLight}>{formatCurrency(stats?.mrr || 0)}</Text>
          </View>

          <View style={styles.statCard}>
            <Text style={styles.statLabel}>En attente</Text>
            <Text style={styles.statValue}>{stats?.pendingCount || 0}</Text>
            <Text style={styles.statSub}>{formatCurrency(stats?.pendingRevenue || 0)}</Text>
          </View>

          <View style={[styles.statCard, stats?.overdueCount ? styles.statCardDanger : undefined]}>
            <Text style={[styles.statLabel, stats?.overdueCount ? styles.statLabelDanger : undefined]}>
              En retard
            </Text>
            <Text style={[styles.statValue, stats?.overdueCount ? styles.statValueDanger : undefined]}>
              {stats?.overdueCount || 0}
            </Text>
          </View>
        </View>

        {/* Quick actions */}
        <View style={styles.quickSection}>
          <View style={styles.quickHeader}>
            <Ionicons name="mic" size={15} color={Colors.textSecondary} />
            <Text style={styles.quickTitle}>Nouveau document vocal</Text>
          </View>
          <View style={styles.quickGrid}>
            <TouchableOpacity
              style={[styles.quickBtn, { backgroundColor: Colors.primary }]}
              onPress={() => router.push('/(app)/invoice/new?type=invoice')}
              activeOpacity={0.85}
            >
              <Ionicons name="document-text-outline" size={22} color={Colors.white} />
              <Text style={styles.quickBtnLabel}>Facture</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.quickBtn, { backgroundColor: '#3B82F6' }]}
              onPress={() => router.push('/(app)/invoice/new?type=quote')}
              activeOpacity={0.85}
            >
              <Ionicons name="clipboard-outline" size={22} color={Colors.white} />
              <Text style={styles.quickBtnLabel}>Devis</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.quickBtn, { backgroundColor: '#8B5CF6' }]}
              onPress={() => router.push('/(app)/invoice/new?type=credit_note')}
              activeOpacity={0.85}
            >
              <Ionicons name="refresh-circle-outline" size={22} color={Colors.white} />
              <Text style={styles.quickBtnLabel}>Avoir</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.quickSub}>Parlez, l'IA s'occupe du reste ✨</Text>
        </View>

        {/* Factures récentes */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Documents récents</Text>
            <TouchableOpacity onPress={() => router.push('/(app)/(tabs)/invoices')}>
              <Text style={styles.seeAll}>Voir tout</Text>
            </TouchableOpacity>
          </View>

          {recentInvoices.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="document-text-outline" size={40} color={Colors.textTertiary} />
              <Text style={styles.emptyTitle}>Aucun document pour l'instant</Text>
              <Text style={styles.emptyText}>
                Appuyez sur l'un des boutons ci-dessus pour créer votre premier document en parlant.
              </Text>
            </View>
          ) : (
            recentInvoices.map((inv) => <InvoiceCard key={inv.id} invoice={inv} />)
          )}
        </View>

        {/* Graphique CA mensuel simple */}
        {invoices.length > 0 && <MonthlyChart invoices={invoices} />}
      </ScrollView>
    </SafeAreaView>
  );
}

// Graphique mensuel simple
function MonthlyChart({ invoices }: { invoices: any[] }) {
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setMonth(d.getMonth() - (5 - i));
    return { month: d.toLocaleString('fr-FR', { month: 'short' }), total: 0 };
  });

  invoices
    .filter((inv) => inv.status === 'paid')
    .forEach((inv) => {
      const d = new Date(inv.paid_at || inv.created_at);
      const monthDiff =
        (new Date().getFullYear() - d.getFullYear()) * 12 +
        (new Date().getMonth() - d.getMonth());
      if (monthDiff >= 0 && monthDiff < 6) {
        months[5 - monthDiff].total += inv.total;
      }
    });

  const maxVal = Math.max(...months.map((m) => m.total), 1);

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>CA des 6 derniers mois</Text>
      <View style={styles.chart}>
        {months.map((m, i) => (
          <View key={i} style={styles.chartBar}>
            <Text style={styles.chartValue}>
              {m.total >= 1000 ? `${Math.round(m.total / 1000)}k` : ''}
            </Text>
            <View style={styles.barTrack}>
              <View
                style={[
                  styles.barFill,
                  { height: `${Math.max(4, (m.total / maxVal) * 100)}%` },
                ]}
              />
            </View>
            <Text style={styles.chartLabel}>{m.month}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.surface },
  scroll: { paddingBottom: Spacing.xxl },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.md,
    backgroundColor: Colors.white,
  },
  greeting: { fontSize: FontSize.md, color: Colors.textSecondary },
  companyName: { fontSize: FontSize.xl, fontWeight: '700', color: Colors.textPrimary },
  avatarBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: 44, height: 44, borderRadius: 22 },
  avatarText: { fontSize: FontSize.lg, fontWeight: '700', color: Colors.white },

  statsGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  statCard: {
    flex: 1,
    backgroundColor: Colors.white,
    borderRadius: Radius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 4,
  },
  statCardPrimary: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  statCardDanger: { backgroundColor: Colors.dangerLight, borderColor: Colors.danger },
  statLabel: { fontSize: FontSize.xs, color: Colors.textTertiary, fontWeight: '500' },
  statLabelLight: { fontSize: FontSize.xs, color: 'rgba(255,255,255,0.8)', fontWeight: '500' },
  statLabelDanger: { color: Colors.danger },
  statValue: { fontSize: FontSize.xl, fontWeight: '700', color: Colors.textPrimary },
  statValueLight: { fontSize: FontSize.lg, fontWeight: '700', color: Colors.white },
  statValueDanger: { color: Colors.danger },
  statSub: { fontSize: FontSize.xs, color: Colors.textTertiary },

  quickSection: {
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
    gap: 10,
  },
  quickHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickTitle: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.textSecondary },
  quickGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  quickBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
    borderRadius: Radius.md,
    shadowColor: Colors.black,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  quickBtnLabel: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.white },
  quickSub: { fontSize: FontSize.xs, color: Colors.textTertiary, textAlign: 'center' },

  section: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
    marginTop: Spacing.sm,
  },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '700', color: Colors.textPrimary },
  seeAll: { fontSize: FontSize.sm, color: Colors.primary, fontWeight: '600' },

  empty: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
    gap: 12,
    backgroundColor: Colors.white,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  emptyTitle: { fontSize: FontSize.md, fontWeight: '600', color: Colors.textPrimary },
  emptyText: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    textAlign: 'center',
    maxWidth: 260,
    lineHeight: 20,
  },

  chart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    height: 100,
    backgroundColor: Colors.white,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chartBar: { flex: 1, alignItems: 'center', height: '100%' },
  chartValue: { fontSize: 9, color: Colors.textTertiary, marginBottom: 2 },
  barTrack: {
    flex: 1,
    width: '80%',
    backgroundColor: Colors.gray100,
    borderRadius: 4,
    justifyContent: 'flex-end',
  },
  barFill: {
    backgroundColor: Colors.primary,
    borderRadius: 4,
    width: '100%',
  },
  chartLabel: { fontSize: 10, color: Colors.textTertiary, marginTop: 4 },
});
