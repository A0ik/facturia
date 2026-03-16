import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  RefreshControl,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import { useDataStore } from '../../../stores/dataStore';
import { useSubscription } from '../../../hooks/useSubscription';
import InvoiceCard from '../../../components/InvoiceCard';
import { Colors, FontSize, Spacing, Radius } from '../../../constants/Colors';
import { InvoiceStatus, DocumentType } from '../../../types';

type StatusFilter = 'all' | InvoiceStatus;

const DOC_TYPES: Array<{
  key: DocumentType;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  color: string;
  emptyText: string;
  newLabel: string;
}> = [
  {
    key: 'invoice',
    label: 'Factures',
    icon: 'document-text-outline',
    color: Colors.primary,
    emptyText: 'Créez votre première facture vocale.',
    newLabel: '+ Facture',
  },
  {
    key: 'quote',
    label: 'Devis',
    icon: 'clipboard-outline',
    color: '#3B82F6',
    emptyText: 'Créez votre premier devis vocal.',
    newLabel: '+ Devis',
  },
  {
    key: 'credit_note',
    label: 'Avoirs',
    icon: 'refresh-circle-outline',
    color: '#8B5CF6',
    emptyText: 'Créez votre premier avoir vocal.',
    newLabel: '+ Avoir',
  },
];

const INVOICE_FILTERS: Array<{ key: StatusFilter; label: string }> = [
  { key: 'all', label: 'Toutes' },
  { key: 'draft', label: 'Brouillons' },
  { key: 'sent', label: 'Envoyées' },
  { key: 'paid', label: 'Payées' },
  { key: 'overdue', label: 'En retard' },
];

const QUOTE_FILTERS: Array<{ key: StatusFilter; label: string }> = [
  { key: 'all', label: 'Tous' },
  { key: 'draft', label: 'Brouillons' },
  { key: 'sent', label: 'Envoyés' },
  { key: 'accepted', label: 'Acceptés' },
  { key: 'refused', label: 'Refusés' },
];

const CREDIT_FILTERS: Array<{ key: StatusFilter; label: string }> = [
  { key: 'all', label: 'Tous' },
  { key: 'draft', label: 'Brouillons' },
  { key: 'sent', label: 'Envoyés' },
];

export default function Documents() {
  const router = useRouter();
  const { invoices, fetchInvoices, deleteInvoice } = useDataStore();
  const sub = useSubscription();

  const [docType, setDocType] = useState<DocumentType>('invoice');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);

  const activeDoc = DOC_TYPES.find((d) => d.key === docType)!;
  const accentColor = activeDoc.color;

  const filters =
    docType === 'quote' ? QUOTE_FILTERS
    : docType === 'credit_note' ? CREDIT_FILTERS
    : INVOICE_FILTERS;

  const handleDocTypeChange = (type: DocumentType) => {
    setDocType(type);
    setStatusFilter('all');
    setSearch('');
  };

  const filtered = useMemo(() => {
    let list = invoices.filter((inv) => (inv.document_type || 'invoice') === docType);
    if (statusFilter !== 'all') list = list.filter((inv) => inv.status === statusFilter);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (inv) =>
          inv.number.toLowerCase().includes(q) ||
          inv.client?.name?.toLowerCase().includes(q) ||
          inv.client_name_override?.toLowerCase().includes(q)
      );
    }
    return list;
  }, [invoices, docType, statusFilter, search]);

  const totalFiltered = filtered.reduce((sum, inv) => sum + inv.total, 0);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchInvoices();
    setRefreshing(false);
  };

  const handleDelete = (id: string, number: string) => {
    Alert.alert(
      'Supprimer',
      `Supprimer définitivement "${number}" ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: async () => {
            try { await deleteInvoice(id); } catch (err: any) { Alert.alert('Erreur', err.message); }
          },
        },
      ]
    );
  };

  const handleNew = () => {
    if (sub.isFree && invoices.length >= sub.maxInvoices) {
      router.push('/(app)/paywall');
      return;
    }
    router.push(`/(app)/invoice/new?type=${docType}`);
  };

  const handleExportCsv = async () => {
    if (!sub.canExportCsv) { router.push('/(app)/paywall'); return; }
    if (filtered.length === 0) {
      Alert.alert('Vide', 'Aucun document à exporter.');
      return;
    }
    setExporting(true);
    try {
      const header = 'Numéro;Type;Client;Statut;Date émission;Échéance;HT;TVA;TTC\n';
      const rows = filtered.map((inv) => {
        const client = inv.client?.name || inv.client_name_override || '';
        return `${inv.number};${inv.document_type};${client};${inv.status};${inv.issue_date || ''};${inv.due_date || ''};${inv.subtotal.toFixed(2).replace('.', ',')};${inv.vat_amount.toFixed(2).replace('.', ',')};${inv.total.toFixed(2).replace('.', ',')}`;
      }).join('\n');
      const fileUri = `${FileSystem.documentDirectory}export_${docType}.csv`;
      await FileSystem.writeAsStringAsync(fileUri, header + rows, { encoding: FileSystem.EncodingType.UTF8 });
      await Sharing.shareAsync(fileUri, { mimeType: 'text/csv', dialogTitle: 'Exporter' });
    } catch (err: any) {
      if (!err.message?.includes('cancel') && !err.message?.includes('dismiss')) {
        Alert.alert('Erreur export', err.message);
      }
    } finally { setExporting(false); }
  };

  return (
    <SafeAreaView style={styles.safe}>

      {/* ── Header ── */}
      <View style={styles.header}>
        <Text style={styles.title}>Documents</Text>
        <View style={styles.headerActions}>
          <TouchableOpacity
            onPress={handleExportCsv}
            style={[styles.iconBtn, { borderColor: sub.canExportCsv ? accentColor : Colors.border }]}
            disabled={exporting}
          >
            <Ionicons
              name={sub.canExportCsv ? 'download-outline' : 'lock-closed-outline'}
              size={18}
              color={sub.canExportCsv ? accentColor : Colors.textTertiary}
            />
          </TouchableOpacity>
          <TouchableOpacity onPress={handleNew} style={[styles.newBtn, { backgroundColor: accentColor }]}>
            <Text style={styles.newBtnText}>{activeDoc.newLabel}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Onglets document ── */}
      <View style={styles.docTabs}>
        {DOC_TYPES.map((dt) => {
          const active = docType === dt.key;
          const count = invoices.filter((inv) => (inv.document_type || 'invoice') === dt.key).length;
          return (
            <TouchableOpacity
              key={dt.key}
              onPress={() => handleDocTypeChange(dt.key)}
              style={[styles.docTab, active && { borderBottomColor: dt.color }]}
            >
              <Ionicons name={dt.icon} size={15} color={active ? dt.color : Colors.textTertiary} />
              <Text style={[styles.docTabLabel, active && { color: dt.color, fontWeight: '700' }]}>
                {dt.label}
              </Text>
              {count > 0 && (
                <View style={[styles.countBadge, active && { backgroundColor: dt.color }]}>
                  <Text style={[styles.countBadgeText, active && { color: '#fff' }]}>{count}</Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* ── Recherche ── */}
      <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={15} color={Colors.textTertiary} />
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder={`Rechercher...`}
          placeholderTextColor={Colors.textTertiary}
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch('')}>
            <Ionicons name="close-circle" size={18} color={Colors.textTertiary} />
          </TouchableOpacity>
        )}
      </View>

      {/* ── Filtres statut ── */}
      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        data={filters}
        keyExtractor={(f) => f.key}
        style={{ flexGrow: 0, flexShrink: 0 }}
        contentContainerStyle={styles.filterList}
        renderItem={({ item }) => (
          <TouchableOpacity
            onPress={() => setStatusFilter(item.key)}
            style={[
              styles.filterChip,
              statusFilter === item.key && { backgroundColor: accentColor + '1A', borderColor: accentColor },
            ]}
          >
            <Text style={[
              styles.filterChipText,
              statusFilter === item.key && { color: accentColor, fontWeight: '700' },
            ]}>
              {item.label}
            </Text>
          </TouchableOpacity>
        )}
      />

      {/* ── Compteur ── */}
      {filtered.length > 0 && (
        <View style={styles.totalBar}>
          <Text style={styles.totalBarText}>
            {filtered.length} document{filtered.length > 1 ? 's' : ''}{' '}
            • {new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(totalFiltered)}
          </Text>
        </View>
      )}

      {/* ── Liste ── */}
      <FlatList
        style={{ flex: 1 }}
        data={filtered}
        keyExtractor={(inv) => inv.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <InvoiceCard
            invoice={item}
            accentColor={accentColor}
            onDelete={() => handleDelete(item.id, item.number)}
          />
        )}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={accentColor} />
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <View style={[styles.emptyIconWrap, { backgroundColor: accentColor + '18' }]}>
              <Ionicons name={activeDoc.icon} size={40} color={accentColor} />
            </View>
            <Text style={styles.emptyTitle}>
              {search ? 'Aucun résultat' : `Aucun ${activeDoc.label.toLowerCase().slice(0, -1)}`}
            </Text>
            <Text style={styles.emptyText}>
              {search
                ? `Aucun document ne correspond à "${search}"`
                : activeDoc.emptyText}
            </Text>
            {!search && (
              <TouchableOpacity onPress={handleNew} style={[styles.emptyNewBtn, { backgroundColor: accentColor }]}>
                <Text style={styles.emptyNewBtnText}>{activeDoc.newLabel}</Text>
              </TouchableOpacity>
            )}
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.surface },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.sm,
    backgroundColor: Colors.white,
  },
  title: { fontSize: FontSize.xxl, fontWeight: '700', color: Colors.textPrimary },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  newBtnText: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.white },

  docTabs: {
    flexDirection: 'row',
    backgroundColor: Colors.white,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  docTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 11,
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent',
  },
  docTabLabel: { fontSize: 12, color: Colors.textTertiary, fontWeight: '500' },
  countBadge: {
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: Colors.gray200,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  countBadgeText: { fontSize: 10, fontWeight: '700', color: Colors.textTertiary },

  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.white,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 8,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  searchInput: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: Radius.full,
    paddingHorizontal: 12,
    paddingVertical: 7,
    fontSize: FontSize.sm,
    color: Colors.textPrimary,
  },

  filterList: { paddingHorizontal: Spacing.lg, paddingVertical: 8, gap: 8 },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Colors.white,
    borderWidth: 1.5,
    borderColor: Colors.border,
  },
  filterChipText: { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: '500' },

  totalBar: { paddingHorizontal: Spacing.lg, paddingVertical: 4 },
  totalBarText: { fontSize: FontSize.xs, color: Colors.textTertiary },

  list: { padding: Spacing.lg, paddingTop: Spacing.sm },

  empty: { alignItems: 'center', paddingVertical: 60, gap: 14 },
  emptyIconWrap: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: FontSize.lg, fontWeight: '700', color: Colors.textPrimary },
  emptyText: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    textAlign: 'center',
    maxWidth: 260,
    lineHeight: 20,
  },
  emptyNewBtn: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: Radius.full,
    marginTop: 4,
  },
  emptyNewBtnText: { fontSize: FontSize.md, fontWeight: '700', color: Colors.white },
});
