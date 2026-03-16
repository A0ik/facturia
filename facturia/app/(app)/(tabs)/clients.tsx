import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useDataStore } from '../../../stores/dataStore';
import ClientCard from '../../../components/ClientCard';
import { Colors, FontSize, Spacing, Radius } from '../../../constants/Colors';
import { Ionicons } from '@expo/vector-icons';

export default function Clients() {
  const router = useRouter();
  const { clients, fetchClients } = useDataStore();
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const filtered = useMemo(() => {
    if (!search.trim()) return clients;
    const q = search.toLowerCase();
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.email?.toLowerCase().includes(q) ||
        c.city?.toLowerCase().includes(q)
    );
  }, [clients, search]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchClients();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.safe}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Clients</Text>
        <TouchableOpacity
          onPress={() => router.push('/(app)/client/new')}
          style={styles.newBtn}
        >
          <Text style={styles.newBtnText}>+ Ajouter</Text>
        </TouchableOpacity>
      </View>

      {/* Recherche */}
      <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={16} color={Colors.textTertiary} />
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Rechercher un client..."
          placeholderTextColor={Colors.textTertiary}
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch('')}>
            <Text style={styles.clearSearch}>✕</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Compteur */}
      {clients.length > 0 && (
        <View style={styles.countBar}>
          <Text style={styles.countText}>
            {filtered.length} client{filtered.length > 1 ? 's' : ''}
          </Text>
        </View>
      )}

      {/* Liste */}
      <FlatList
        data={filtered}
        keyExtractor={(c) => c.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => <ClientCard client={item} />}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="people-outline" size={48} color={Colors.textTertiary} />
            <Text style={styles.emptyTitle}>
              {search ? 'Aucun résultat' : 'Aucun client'}
            </Text>
            <Text style={styles.emptyText}>
              {search
                ? `Aucun client ne correspond à "${search}"`
                : 'Ajoutez votre premier client ou créez une facture — le client sera créé automatiquement.'}
            </Text>
            {!search && (
              <TouchableOpacity
                onPress={() => router.push('/(app)/client/new')}
                style={styles.emptyBtn}
              >
                <Text style={styles.emptyBtnText}>+ Ajouter un client</Text>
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
  newBtn: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  newBtnText: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.white },

  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.white,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  searchInput: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: Radius.full,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: FontSize.md,
    color: Colors.textPrimary,
  },
  clearSearch: { fontSize: 16, color: Colors.textTertiary, padding: 4 },
  countBar: { paddingHorizontal: Spacing.lg, paddingVertical: 8 },
  countText: { fontSize: FontSize.xs, color: Colors.textTertiary, fontWeight: '500' },

  list: { padding: Spacing.lg, paddingTop: Spacing.sm },
  empty: { alignItems: 'center', paddingVertical: 60, gap: 12 },
  emptyTitle: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.textPrimary },
  emptyText: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    textAlign: 'center',
    maxWidth: 260,
    lineHeight: 20,
  },
  emptyBtn: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: Radius.full,
    marginTop: 8,
  },
  emptyBtnText: { fontSize: FontSize.md, fontWeight: '700', color: Colors.white },
});
