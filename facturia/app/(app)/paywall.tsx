import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAuthStore } from '../../stores/authStore';
import { Colors, FontSize, Spacing, Radius } from '../../constants/Colors';
import { Ionicons } from '@expo/vector-icons';

type IoniconsName = React.ComponentProps<typeof Ionicons>['name'];

const PLANS = [
  {
    id: 'solo',
    name: 'Solo',
    price: '9,99€',
    period: '/mois',
    annual: '99€/an (−17%)',
    badge: '⭐ Populaire',
    badgeColor: Colors.primary,
    color: Colors.primary,
    features: [
      '✓ Documents illimités (factures, devis, avoirs)',
      '✓ Facturation vocale IA',
      '✓ Export PDF + XML Factur-X',
      '✓ 5 templates de facture',
      '✓ Relances automatiques',
      '✓ Sans marque Factur\'IA',
      '✓ Export comptable (CSV)',
      '✓ Support prioritaire',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    price: '24,99€',
    period: '/mois',
    annual: '249€/an (−17%)',
    badge: '🚀 Pour les équipes',
    badgeColor: Colors.accent,
    color: Colors.accent,
    features: [
      '✓ Tout Solo inclus',
      '✓ Jusqu\'à 5 utilisateurs',
      '✓ Paiement Stripe intégré',
      '✓ Signature électronique',
      '✓ WhatsApp Business',
      '✓ API comptable (Pennylane...)',
      '✓ Tableau de bord avancé',
      '✓ Gestionnaire de compte dédié',
    ],
  },
];


export default function Paywall() {
  const router = useRouter();
  const { profile } = useAuthStore();
  const [billing, setBilling] = useState<'monthly' | 'annual'>('monthly');
  const [selectedPlan, setSelectedPlan] = useState('solo');

  const handleSubscribe = (planId: string) => {
    Alert.alert(
      'Bientôt disponible',
      'Les abonnements in-app seront disponibles lors du lancement officiel sur l\'App Store.\n\nMerci de votre intérêt pour Factur\'IA !',
      [{ text: 'OK', style: 'default' }]
    );
  };

  const currentPlan = profile?.subscription_tier || 'free';

  return (
    <SafeAreaView style={styles.safe}>
      {/* Close */}
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.closeBtn}>
          <Text style={styles.closeText}>✕</Text>
        </TouchableOpacity>
        <Text style={styles.topTitle}>Choisissez votre plan</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.logo}>
            factur<Text style={{ color: Colors.accent }}>'</Text>ia
          </Text>
          <Text style={styles.tagline}>Tu parles, on facture.</Text>
          <Text style={styles.subtitle}>
            Passez au premium et débloquez toutes les fonctionnalités professionnelles.
          </Text>
        </View>

        {/* Toggle mensuel / annuel */}
        <View style={styles.billingToggle}>
          <TouchableOpacity
            onPress={() => setBilling('monthly')}
            style={[styles.toggleBtn, billing === 'monthly' && styles.toggleBtnActive]}
          >
            <Text style={[styles.toggleText, billing === 'monthly' && styles.toggleTextActive]}>
              Mensuel
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setBilling('annual')}
            style={[styles.toggleBtn, billing === 'annual' && styles.toggleBtnActive]}
          >
            <Text style={[styles.toggleText, billing === 'annual' && styles.toggleTextActive]}>
              Annuel{' '}
              <Text style={styles.toggleSave}>−17%</Text>
            </Text>
          </TouchableOpacity>
        </View>

        {/* Plans */}
        {PLANS.map((plan) => (
          <TouchableOpacity
            key={plan.id}
            onPress={() => setSelectedPlan(plan.id)}
            activeOpacity={0.9}
            style={[
              styles.planCard,
              selectedPlan === plan.id && { borderColor: plan.color, borderWidth: 2.5 },
            ]}
          >
            {/* Badge */}
            <View style={[styles.planBadge, { backgroundColor: plan.color }]}>
              <Text style={styles.planBadgeText}>{plan.badge}</Text>
            </View>

            <View style={styles.planHeader}>
              <Text style={[styles.planName, { color: plan.color }]}>{plan.name}</Text>
              <View style={styles.planPricing}>
                <Text style={styles.planPrice}>{plan.price}</Text>
                <Text style={styles.planPeriod}>{plan.period}</Text>
              </View>
            </View>

            {billing === 'annual' && (
              <Text style={[styles.annualNote, { color: plan.color }]}>{plan.annual}</Text>
            )}

            <View style={styles.planFeatures}>
              {plan.features.map((f, i) => (
                <Text key={i} style={styles.planFeature}>{f}</Text>
              ))}
            </View>

            {selectedPlan === plan.id && (
              <TouchableOpacity
                style={[styles.subscribeBtn, { backgroundColor: plan.color }]}
                onPress={() => handleSubscribe(plan.id)}
              >
                <Text style={styles.subscribeBtnText}>
                  Commencer avec {plan.name} →
                </Text>
              </TouchableOpacity>
            )}
          </TouchableOpacity>
        ))}

        {/* Tableau comparatif */}
        <View style={styles.compareSection}>
          <Text style={styles.compareTitle}>Comparatif des plans</Text>

          {/* En-tête */}
          <View style={styles.compareHeader}>
            <View style={{ flex: 2 }} />
            <View style={styles.compareHeaderCell}>
              <Text style={styles.compareHeaderFree}>Gratuit</Text>
            </View>
            <View style={styles.compareHeaderCell}>
              <Text style={[styles.compareHeaderPlan, { color: Colors.primary }]}>Solo</Text>
            </View>
            <View style={styles.compareHeaderCell}>
              <Text style={[styles.compareHeaderPlan, { color: Colors.accent }]}>Pro</Text>
            </View>
          </View>

          {[
            { label: 'Documents / mois', free: '5', solo: '∞', pro: '∞' },
            { label: 'Devis & avoirs', free: false, solo: true, pro: true },
            { label: 'Facturation vocale IA', free: true, solo: true, pro: true },
            { label: 'PDF + XML Factur-X', free: true, solo: true, pro: true },
            { label: 'Sans filigrane', free: false, solo: true, pro: true },
            { label: 'Templates personnalisés', free: false, solo: true, pro: true },
            { label: 'Export CSV comptable', free: false, solo: true, pro: true },
            { label: 'Relances automatiques', free: false, solo: true, pro: true },
            { label: 'WhatsApp Business', free: false, solo: false, pro: true },
            { label: 'Paiement Stripe intégré', free: false, solo: false, pro: true },
            { label: 'Jusqu\'à 5 utilisateurs', free: false, solo: false, pro: true },
          ].map((row, i) => (
            <View key={i} style={[styles.compareRow, i % 2 === 0 && styles.compareRowAlt]}>
              <Text style={styles.compareRowLabel} numberOfLines={1}>{row.label}</Text>
              <View style={styles.compareCell}>
                {typeof row.free === 'boolean'
                  ? <Text style={row.free ? styles.checkYes : styles.checkNo}>{row.free ? '✓' : '✗'}</Text>
                  : <Text style={styles.compareVal}>{row.free}</Text>
                }
              </View>
              <View style={styles.compareCell}>
                {typeof row.solo === 'boolean'
                  ? <Text style={row.solo ? styles.checkYes : styles.checkNo}>{row.solo ? '✓' : '✗'}</Text>
                  : <Text style={[styles.compareVal, { color: Colors.primary }]}>{row.solo}</Text>
                }
              </View>
              <View style={styles.compareCell}>
                {typeof row.pro === 'boolean'
                  ? <Text style={row.pro ? styles.checkYes : styles.checkNo}>{row.pro ? '✓' : '✗'}</Text>
                  : <Text style={[styles.compareVal, { color: Colors.accent }]}>{row.pro}</Text>
                }
              </View>
            </View>
          ))}
        </View>

        {/* Confiance */}
        <View style={styles.trustSection}>
          <Text style={styles.trustTitle}>Pourquoi Factur'IA ?</Text>
          <View style={styles.trustGrid}>
            {[
              { icon: 'mic-outline' as IoniconsName, text: 'Facture en 30 sec par la voix' },
              { icon: 'hardware-chip-outline' as IoniconsName, text: 'IA qui comprend votre métier' },
              { icon: 'document-text-outline' as IoniconsName, text: 'Conforme e-invoicing 2026' },
              { icon: 'shield-checkmark-outline' as IoniconsName, text: 'Données sécurisées (RGPD)' },
              { icon: 'phone-portrait-outline' as IoniconsName, text: 'iOS & Android' },
              { icon: 'refresh-outline' as IoniconsName, text: 'Annuler à tout moment' },
            ].map((item, i) => (
              <View key={i} style={styles.trustItem}>
                <Ionicons name={item.icon} size={20} color={Colors.primary} />
                <Text style={styles.trustText}>{item.text}</Text>
              </View>
            ))}
          </View>
        </View>

        <Text style={styles.legalText}>
          Abonnement mensuel ou annuel. Sans engagement. Annulable à tout moment depuis l'App Store.
          Paiement sécurisé via Apple Pay / Carte bancaire.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.white },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.gray100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { fontSize: 16, color: Colors.textSecondary, fontWeight: '600' },
  topTitle: { fontSize: FontSize.md, fontWeight: '700', color: Colors.textPrimary },
  scroll: { padding: Spacing.lg, paddingBottom: 60, gap: Spacing.lg },
  header: { alignItems: 'center', gap: 8 },
  logo: { fontSize: 36, fontWeight: '800', color: Colors.primary, letterSpacing: -1 },
  tagline: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.textPrimary },
  subtitle: { fontSize: FontSize.sm, color: Colors.textSecondary, textAlign: 'center', lineHeight: 20 },
  // Toggle
  billingToggle: {
    flexDirection: 'row',
    backgroundColor: Colors.gray100,
    borderRadius: Radius.full,
    padding: 3,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radius.full,
    alignItems: 'center',
  },
  toggleBtnActive: { backgroundColor: Colors.white, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, elevation: 2 },
  toggleText: { fontSize: FontSize.sm, fontWeight: '600', color: Colors.textSecondary },
  toggleTextActive: { color: Colors.textPrimary },
  toggleSave: { color: Colors.primary, fontWeight: '700' },
  // Plan card
  planCard: {
    backgroundColor: Colors.white,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1.5,
    borderColor: Colors.border,
    gap: 12,
    position: 'relative',
    paddingTop: 40,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  planBadge: {
    position: 'absolute',
    top: -12,
    left: Spacing.lg,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  planBadgeText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.white },
  planHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  planName: { fontSize: FontSize.xxl, fontWeight: '800' },
  planPricing: { alignItems: 'flex-end' },
  planPrice: { fontSize: 28, fontWeight: '800', color: Colors.textPrimary },
  planPeriod: { fontSize: FontSize.sm, color: Colors.textSecondary },
  annualNote: { fontSize: FontSize.xs, fontWeight: '600' },
  planFeatures: { gap: 6 },
  planFeature: { fontSize: FontSize.sm, color: Colors.textSecondary, lineHeight: 22 },
  subscribeBtn: {
    borderRadius: Radius.md,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 4,
  },
  subscribeBtnText: { fontSize: FontSize.md, fontWeight: '700', color: Colors.white },
  // Comparison table
  compareSection: {
    backgroundColor: Colors.white,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  compareTitle: {
    fontSize: FontSize.md,
    fontWeight: '700',
    color: Colors.textPrimary,
    padding: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  compareHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  compareHeaderCell: { flex: 1, alignItems: 'center' },
  compareHeaderFree: { fontSize: FontSize.xs, fontWeight: '600', color: Colors.textTertiary },
  compareHeaderPlan: { fontSize: FontSize.sm, fontWeight: '800' },
  compareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
  },
  compareRowAlt: { backgroundColor: Colors.surface },
  compareRowLabel: { flex: 2, fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: '500' },
  compareCell: { flex: 1, alignItems: 'center' },
  compareVal: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.textPrimary },
  checkYes: { fontSize: FontSize.md, color: Colors.success, fontWeight: '700' },
  checkNo: { fontSize: FontSize.md, color: Colors.gray300, fontWeight: '700' },
  // Trust
  trustSection: { gap: 14 },
  trustTitle: { fontSize: FontSize.md, fontWeight: '700', color: Colors.textPrimary, textAlign: 'center' },
  trustGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  trustItem: {
    width: '47%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: 12,
  },
  trustText: { fontSize: FontSize.xs, color: Colors.textSecondary, flex: 1, lineHeight: 16 },
  legalText: { fontSize: FontSize.xs, color: Colors.textTertiary, textAlign: 'center', lineHeight: 18 },
});
