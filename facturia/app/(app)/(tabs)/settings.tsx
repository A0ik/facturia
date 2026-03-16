import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Image,
  ActivityIndicator,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { useAuthStore } from '../../../stores/authStore';
import Button from '../../../components/ui/Button';
import Input from '../../../components/ui/Input';
import { Colors, FontSize, Spacing, Radius } from '../../../constants/Colors';
import { LegalStatus } from '../../../types';
import { useSubscription } from '../../../hooks/useSubscription';
import { Ionicons } from '@expo/vector-icons';
import { analyzeTemplate, getStripeConnectUrl, exchangeStripeCode } from '../../../lib/api';
import { searchEntreprises, fetchBySiret, SireneResult } from '../../../lib/sirene';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';

type IoniconsName = React.ComponentProps<typeof Ionicons>['name'];

const TEMPLATES: Array<{ id: number; name: string; desc: string; icon: IoniconsName; pro?: boolean }> = [
  { id: 1, name: 'Minimaliste', desc: 'Épuré, moderne.', icon: 'remove-outline' },
  { id: 2, name: 'Classique', desc: 'Structure traditionnelle.', icon: 'document-text-outline' },
  { id: 3, name: 'Moderne', desc: 'Coloré et dynamique.', icon: 'color-palette-outline' },
  { id: 4, name: 'Custom IA', desc: 'Votre propre template analysé par l\'IA.', icon: 'sparkles-outline', pro: true },
];

const ACCENT_COLORS = [
  '#1D9E75', '#3B82F6', '#8B5CF6', '#EF9F27', '#EF4444', '#06B6D4', '#1F2937',
];

const LEGAL_STATUSES: Array<{ value: LegalStatus; label: string }> = [
  { value: 'auto-entrepreneur', label: 'Auto-entrepreneur' },
  { value: 'eirl', label: 'EIRL' },
  { value: 'eurl', label: 'EURL' },
  { value: 'sarl', label: 'SARL' },
  { value: 'sas', label: 'SAS' },
  { value: 'sasu', label: 'SASU' },
  { value: 'sa', label: 'SA' },
  { value: 'autre', label: 'Autre' },
];

const PLANS = [
  {
    id: 'free',
    name: 'Gratuit',
    price: '0€/mois',
    features: ['5 factures/mois', 'Facturation vocale IA', '1 template'],
    color: Colors.gray500,
  },
  {
    id: 'solo',
    name: 'Solo',
    price: '9,99€/mois',
    features: ['Factures illimitées', 'Sans marque', '5 templates', 'Relances auto', 'Export comptable'],
    color: Colors.primary,
    recommended: true,
  },
  {
    id: 'pro',
    name: 'Pro',
    price: '24,99€/mois',
    features: ['Tout Solo +', '5 utilisateurs', 'Paiement Stripe', 'WhatsApp Business', 'API comptable'],
    color: Colors.accent,
  },
];

type Section = 'profile' | 'company' | 'plans' | null;

export default function Settings() {
  const router = useRouter();
  const { profile, updateProfile, signOut, loading } = useAuthStore();

  const [activeSection, setActiveSection] = useState<Section>(null);
  const [savingSection, setSavingSection] = useState<Section>(null);

  // Apparence
  const [selectedTemplate, setSelectedTemplate] = useState(profile?.template_id || 1);
  const [selectedColor, setSelectedColor] = useState(profile?.accent_color || Colors.primary);
  const [analyzingTemplate, setAnalyzingTemplate] = useState(false);

  // Champs profil
  const [email, setEmail] = useState(profile?.email || '');

  // Champs entreprise
  const [companyName, setCompanyName] = useState(profile?.company_name || '');
  const [siret, setSiret] = useState(profile?.siret || '');
  const [address, setAddress] = useState(profile?.address || '');
  const [city, setCity] = useState(profile?.city || '');
  const [postalCode, setPostalCode] = useState(profile?.postal_code || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [legalStatus, setLegalStatus] = useState<LegalStatus>(
    (profile?.legal_status as LegalStatus) || 'auto-entrepreneur'
  );
  const [logoUri, setLogoUri] = useState<string | null>(profile?.logo_url || null);
  const [invoicePrefix, setInvoicePrefix] = useState(profile?.invoice_prefix || 'FACT');
  const [savingPrefix, setSavingPrefix] = useState(false);
  const [vatNumber, setVatNumber] = useState(profile?.vat_number || '');

  // ----- Recherche Sirene -----
  const [searchResults, setSearchResults] = useState<SireneResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (companyName.trim().length < 2) {
      setSearchResults([]);
      setShowDropdown(false);
      return;
    }
    searchTimer.current = setTimeout(async () => {
      setSearching(true);
      const results = await searchEntreprises(companyName);
      setSearchResults(results);
      setShowDropdown(results.length > 0);
      setSearching(false);
    }, 500);
  }, [companyName]);

  useEffect(() => {
    const clean = siret.replace(/\s/g, '');
    if (clean.length === 14) {
      fetchBySiret(clean).then((result) => {
        if (result) {
          setCompanyName(result.nom_complet || companyName);
          setAddress(result.adresse || address);
          setCity(result.ville || city);
          setPostalCode(result.code_postal || postalCode);
        }
      });
    }
  }, [siret]);

  const selectEntreprise = (item: SireneResult) => {
    let vatNum = '';
    if (item.siret && legalStatus !== 'auto-entrepreneur') {
      const siren = item.siret.slice(0, 9);
      const key = (12 + 3 * (parseInt(siren) % 97)) % 97;
      vatNum = `FR${String(key).padStart(2, '0')}${siren}`;
    }

    setCompanyName(item.nom_complet);
    setSiret(item.siret || '');
    setAddress(item.adresse || '');
    setCity(item.ville || '');
    setPostalCode(item.code_postal || '');
    if (vatNum) setVatNumber(vatNum);
    setShowDropdown(false);
    setSearchResults([]);
  };
  // -----------------------------

  useEffect(() => {
    if (profile) {
      setEmail(profile.email || '');
      setCompanyName(profile.company_name || '');
      setSiret(profile.siret || '');
      setAddress(profile.address || '');
      setCity(profile.city || '');
      setPostalCode(profile.postal_code || '');
      setPhone(profile.phone || '');
      setLegalStatus((profile.legal_status as LegalStatus) || 'auto-entrepreneur');
      setLogoUri(profile.logo_url || null);
      setSelectedTemplate(profile.template_id || 1);
      setSelectedColor(profile.accent_color || Colors.primary);
      setInvoicePrefix(profile.invoice_prefix || 'FACT');
      setVatNumber(profile.vat_number || '');
    }
  }, [profile]);

  const pickLogo = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission refusée', 'Autorisez l\'accès à vos photos pour importer un logo.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: 'images',
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (!result.canceled && result.assets[0]) {
      setLogoUri(result.assets[0].uri);
    }
  };

  const handleSaveCompany = async () => {
    if (!companyName.trim()) {
      Alert.alert('Erreur', 'Le nom de l\'entreprise est requis.');
      return;
    }
    setSavingSection('company');
    try {
      let finalVatNumber = vatNumber;
      if (!finalVatNumber && siret && legalStatus !== 'auto-entrepreneur') {
        const siren = siret.slice(0, 9);
        const key = (12 + 3 * (parseInt(siren) % 97)) % 97;
        finalVatNumber = `FR${String(key).padStart(2, '0')}${siren}`;
      }
      await updateProfile({
        company_name: companyName,
        siret,
        address,
        city,
        postal_code: postalCode,
        phone,
        legal_status: legalStatus,
        vat_number: finalVatNumber,
        logo_url: logoUri || undefined,
      } as any);
      setActiveSection(null);
      Alert.alert('Sauvegardé ✓', 'Informations entreprise mises à jour.');
    } catch (err: any) {
      Alert.alert('Erreur', err.message);
    } finally {
      setSavingSection(null);
    }
  };

  const handleSaveAppearance = async () => {
    setSavingSection('plans');
    try {
      await updateProfile({ template_id: selectedTemplate, accent_color: selectedColor } as any);
      setActiveSection(null);
      Alert.alert('Sauvegardé ✓', 'Apparence mise à jour.');
    } catch (err: any) {
      Alert.alert('Erreur', err.message);
    } finally {
      setSavingSection(null);
    }
  };

  const handleUploadCustomTemplate = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;

      const pdfUri = result.assets[0].uri;
      setAnalyzingTemplate(true);
      const { html } = await analyzeTemplate(pdfUri);
      await updateProfile({ custom_template_html: html, template_id: 4 } as any);
      setSelectedTemplate(4);
      Alert.alert('Template prêt !', 'Votre template personnalisé a été analysé et sauvegardé. Il sera utilisé pour vos prochaines factures.');
    } catch (err: any) {
      Alert.alert('Erreur', err.message || 'Impossible d\'analyser le PDF.');
    } finally {
      setAnalyzingTemplate(false);
    }
  };

  const handleSavePrefix = async () => {
    const prefix = invoicePrefix.trim().toUpperCase().replace(/[^A-Z0-9\-]/g, '').slice(0, 8) || 'FACT';
    setInvoicePrefix(prefix);
    setSavingPrefix(true);
    try {
      await updateProfile({ invoice_prefix: prefix } as any);
      Alert.alert('Sauvegardé ✓', `Vos prochaines factures commenceront par ${prefix}-${new Date().getFullYear()}-...`);
    } catch (err: any) {
      Alert.alert('Erreur', err.message);
    } finally {
      setSavingPrefix(false);
    }
  };

  const handleSignOut = () => {
    Alert.alert('Déconnexion', 'Voulez-vous vous déconnecter ?', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Déconnecter',
        style: 'destructive',
        onPress: async () => {
          await signOut();
          router.replace('/(auth)/welcome');
        },
      },
    ]);
  };

  const sub = useSubscription();
  const [stripeConnecting, setStripeConnecting] = useState(false);

  const handleStripeConnect = async () => {
    setStripeConnecting(true);
    try {
      const { url } = await getStripeConnectUrl();
      const redirectUri = Linking.createURL('stripe-connect');
      const result = await WebBrowser.openAuthSessionAsync(url, redirectUri);
      if (result.type === 'success' && result.url) {
        const parsed = Linking.parse(result.url);
        const code = parsed.queryParams?.code as string | undefined;
        if (!code) throw new Error('Code OAuth manquant dans la réponse Stripe');
        const { stripe_account_id } = await exchangeStripeCode(code);
        await updateProfile({ stripe_account_id } as any);
        Alert.alert('Stripe connecté ! ✓', 'Votre compte Stripe est maintenant lié. Vous pouvez ajouter des boutons de paiement dans vos PDF.');
      }
    } catch (err: any) {
      if (!err.message?.includes('cancel') && !err.message?.includes('dismiss')) {
        Alert.alert('Erreur Stripe Connect', err.message);
      }
    } finally {
      setStripeConnecting(false);
    }
  };

  const handleStripeDisconnect = () => {
    Alert.alert('Déconnecter Stripe', 'Voulez-vous déconnecter votre compte Stripe ?', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Déconnecter',
        style: 'destructive',
        onPress: async () => {
          try {
            await updateProfile({ stripe_account_id: undefined } as any);
          } catch (err: any) {
            Alert.alert('Erreur', err.message);
          }
        },
      },
    ]);
  };

  const currentPlan = profile?.subscription_tier || 'free';
  const initials = (profile?.company_name || profile?.email || 'M').charAt(0).toUpperCase();

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.pageTitle}>Réglages</Text>

        {/* === MON PROFIL === */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Mon profil</Text>
          <View style={styles.card}>
            {/* Avatar / logo */}
            <View style={styles.profileHeader}>
              <TouchableOpacity onPress={pickLogo} activeOpacity={0.8}>
                {logoUri ? (
                  <Image source={{ uri: logoUri }} style={styles.avatarLogo} />
                ) : (
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{initials}</Text>
                  </View>
                )}
                <View style={styles.avatarEditBadge}>
                  <Ionicons name="pencil" size={10} color={Colors.textPrimary} />
                </View>
              </TouchableOpacity>

              <View style={styles.profileInfo}>
                <Text style={styles.profileName}>
                  {profile?.company_name || 'Mon entreprise'}
                </Text>
                <Text style={styles.profileEmail}>{profile?.email}</Text>
                <Text style={styles.profilePlan}>
                  Plan {currentPlan.charAt(0).toUpperCase() + currentPlan.slice(1)}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* === INFORMATIONS ENTREPRISE === */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Informations entreprise</Text>
          <View style={styles.card}>
            {activeSection !== 'company' ? (
              <>
                <InfoRow label="Nom" value={profile?.company_name || '—'} />
                <InfoRow label="SIRET" value={profile?.siret || 'Non renseigné'} />
                <InfoRow label="N° TVA" value={profile?.vat_number || 'Non calculé'} />
                <InfoRow
                  label="Adresse"
                  value={
                    [
                      profile?.address,
                      profile?.postal_code && profile?.city
                        ? `${profile.postal_code} ${profile.city}`
                        : profile?.city || profile?.postal_code,
                    ]
                      .filter(Boolean)
                      .join(', ') || 'Non renseignée'
                  }
                />
                <InfoRow label="Téléphone" value={profile?.phone || 'Non renseigné'} />
                <InfoRow
                  label="Statut juridique"
                  value={
                    LEGAL_STATUSES.find((s) => s.value === profile?.legal_status)?.label ||
                    'Auto-entrepreneur'
                  }
                  last
                />
                <TouchableOpacity
                  style={styles.editTrigger}
                  onPress={() => setActiveSection('company')}
                >
                  <Text style={styles.editTriggerText}>Modifier les informations →</Text>
                </TouchableOpacity>
              </>
            ) : (
              <View style={styles.editForm}>
                {/* Logo dans le formulaire */}
                <View style={styles.logoSection}>
                  <Text style={styles.fieldLabel}>Logo (facultatif)</Text>
                  <View style={styles.logoRow}>
                    <TouchableOpacity onPress={pickLogo} style={styles.logoBox}>
                      {logoUri ? (
                        <Image source={{ uri: logoUri }} style={styles.logoImage} />
                      ) : (
                        <View style={styles.logoPlaceholder}>
                          <Ionicons name="business-outline" size={24} color={Colors.textTertiary} />
                        </View>
                      )}
                    </TouchableOpacity>
                    <View style={{ gap: 8, flex: 1 }}>
                      <Button onPress={pickLogo} variant="outline" size="sm">
                        {logoUri ? 'Changer' : 'Importer un logo'}
                      </Button>
                      {logoUri && (
                        <Button
                          onPress={() => setLogoUri(null)}
                          variant="ghost"
                          size="sm"
                        >
                          Supprimer
                        </Button>
                      )}
                    </View>
                  </View>
                </View>

                <View style={{ zIndex: 10 }}>
                  <Input
                    label="Nom de l'entreprise *"
                    value={companyName}
                    onChangeText={setCompanyName}
                    placeholder="Dupont Plomberie"
                    rightIcon={searching ? <ActivityIndicator size="small" color={Colors.primary} /> : undefined}
                  />
                  {showDropdown && searchResults.length > 0 && (
                    <View style={styles.dropdown}>
                      {searchResults.map((item, i) => (
                        <TouchableOpacity
                          key={item.siret || i}
                          style={[styles.dropdownItem, i < searchResults.length - 1 && styles.dropdownItemBorder]}
                          onPress={() => selectEntreprise(item)}
                        >
                          <Text style={styles.dropdownName} numberOfLines={1}>
                            {item.nom_complet}
                          </Text>
                          <Text style={styles.dropdownSub} numberOfLines={1}>
                            {item.siret ? `SIRET ${item.siret}` : ''}{item.code_postal ? ` · ${item.code_postal} ${item.ville}` : ''}
                          </Text>
                        </TouchableOpacity>
                      ))}
                      <TouchableOpacity
                        style={styles.dropdownClose}
                        onPress={() => setShowDropdown(false)}
                      >
                        <Text style={styles.dropdownCloseText}>Fermer</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
                <Input
                  label="SIRET"
                  value={siret}
                  onChangeText={(v) => setSiret(v.replace(/\D/g, ''))}
                  placeholder="12345678901234"
                  keyboardType="numeric"
                  maxLength={14}
                />
                <Input
                  label="N° TVA intracommunautaire"
                  value={vatNumber}
                  onChangeText={setVatNumber}
                  placeholder="FR12345678901"
                  autoCapitalize="characters"
                />
                <Input
                  label="Adresse"
                  value={address}
                  onChangeText={setAddress}
                  placeholder="12 rue de la Paix"
                />
                <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
                  <Input
                    label="Code postal"
                    value={postalCode}
                    onChangeText={setPostalCode}
                    placeholder="75001"
                    keyboardType="numeric"
                    maxLength={5}
                    containerStyle={{ flex: 1 }}
                  />
                  <Input
                    label="Ville"
                    value={city}
                    onChangeText={setCity}
                    placeholder="Paris"
                    containerStyle={{ flex: 2 }}
                  />
                </View>
                <Input
                  label="Téléphone"
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="06 12 34 56 78"
                  keyboardType="phone-pad"
                />

                <Text style={styles.fieldLabel}>Statut juridique</Text>
                <View style={styles.statusGrid}>
                  {LEGAL_STATUSES.map((s) => (
                    <TouchableOpacity
                      key={s.value}
                      onPress={() => setLegalStatus(s.value)}
                      style={[
                        styles.statusChip,
                        legalStatus === s.value && styles.statusChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusChipText,
                          legalStatus === s.value && styles.statusChipTextActive,
                        ]}
                      >
                        {s.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
                  <Button
                    onPress={() => setActiveSection(null)}
                    variant="outline"
                    style={{ flex: 1 }}
                  >
                    Annuler
                  </Button>
                  <Button
                    onPress={handleSaveCompany}
                    loading={savingSection === 'company'}
                    style={{ flex: 2 }}
                  >
                    Sauvegarder
                  </Button>
                </View>
              </View>
            )}
          </View>
        </View>

        {/* === APPARENCE === */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Apparence des factures</Text>
          <View style={styles.card}>
            <Text style={[styles.fieldLabel, { marginBottom: 12 }]}>Design</Text>
            <View style={{ gap: 10 }}>
              {TEMPLATES.map((t) => {
                const isLocked = t.pro && currentPlan === 'free';
                const isActive = selectedTemplate === t.id;
                return (
                  <TouchableOpacity
                    key={t.id}
                    onPress={() => {
                      if (isLocked) {
                        Alert.alert('Fonctionnalité Solo+', 'Passez au plan Solo ou Pro pour utiliser votre propre template.');
                        return;
                      }
                      setSelectedTemplate(t.id);
                    }}
                    style={[
                      styles.templateCard,
                      isActive && styles.templateCardActive,
                      isLocked && { opacity: 0.5 },
                    ]}
                    activeOpacity={0.8}
                  >
                    <Ionicons name={t.icon} size={22} color={isActive ? Colors.primary : Colors.textTertiary} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.templateCardName, isActive && { color: Colors.primary }]}>{t.name}</Text>
                      <Text style={styles.templateCardDesc}>{t.desc}</Text>
                    </View>
                    {isLocked && (
                      <View style={styles.lockedBadge}>
                        <Text style={styles.lockedBadgeText}>Solo+</Text>
                      </View>
                    )}
                    {isActive && !isLocked && (
                      <Ionicons name="checkmark-circle" size={20} color={Colors.primary} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Upload PDF Custom — visible si solo/pro */}
            {(currentPlan === 'solo' || currentPlan === 'pro') && selectedTemplate === 4 && (
              <View style={styles.customTemplateBox}>
                {analyzingTemplate ? (
                  <View style={{ alignItems: 'center', gap: 8, padding: 16 }}>
                    <ActivityIndicator color={Colors.primary} />
                    <Text style={{ fontSize: FontSize.sm, color: Colors.textSecondary }}>
                      L'IA analyse votre document...
                    </Text>
                  </View>
                ) : profile?.custom_template_html ? (
                  <View style={{ gap: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Ionicons name="checkmark-circle" size={18} color={Colors.primary} />
                      <Text style={{ fontSize: FontSize.sm, fontWeight: '600', color: Colors.primary }}>
                        Template IA actif
                      </Text>
                    </View>
                    <Button onPress={handleUploadCustomTemplate} variant="outline" size="sm">
                      Remplacer le template
                    </Button>
                  </View>
                ) : (
                  <View style={{ gap: 8 }}>
                    <Text style={{ fontSize: FontSize.sm, color: Colors.textSecondary, lineHeight: 18 }}>
                      Importez une de vos factures ou fiches en PDF. L'IA va analyser sa mise en page et créer votre template.
                    </Text>
                    <Button onPress={handleUploadCustomTemplate} size="sm">
                      Importer un PDF
                    </Button>
                  </View>
                )}
              </View>
            )}

            {/* Couleur accent */}
            <Text style={[styles.fieldLabel, { marginTop: 20, marginBottom: 12 }]}>Couleur d'accent</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              {ACCENT_COLORS.map((color) => (
                <TouchableOpacity
                  key={color}
                  onPress={() => setSelectedColor(color)}
                  style={[
                    styles.colorSwatch,
                    { backgroundColor: color },
                    selectedColor === color && styles.colorSwatchActive,
                  ]}
                >
                  {selectedColor === color && (
                    <Ionicons name="checkmark" size={16} color={Colors.white} />
                  )}
                </TouchableOpacity>
              ))}
            </View>

            <Button
              onPress={handleSaveAppearance}
              loading={savingSection === 'plans'}
              fullWidth
              style={{ marginTop: 16 }}
            >
              Enregistrer l'apparence
            </Button>
          </View>
        </View>

        {/* === FACTURATION === */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Numérotation des factures</Text>
          <View style={styles.card}>
            <Text style={styles.fieldLabel}>Préfixe du numéro</Text>
            <Text style={[styles.infoValue, { marginBottom: 10, fontSize: 12 }]}>
              Format : {invoicePrefix.trim().toUpperCase() || 'FACT'}-{new Date().getFullYear()}-001
            </Text>
            <View style={{ flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' }}>
              <TextInput
                style={[styles.prefixInput]}
                value={invoicePrefix}
                onChangeText={(v) => setInvoicePrefix(v.toUpperCase().replace(/[^A-Z0-9\-]/g, '').slice(0, 8))}
                placeholder="FACT"
                placeholderTextColor={Colors.textTertiary}
                autoCapitalize="characters"
                maxLength={8}
              />
              <Button onPress={handleSavePrefix} loading={savingPrefix} size="sm" style={{ flex: 1 }}>
                Sauvegarder
              </Button>
            </View>
            <Text style={styles.hintText}>
              Max 8 caractères. Lettres, chiffres et tirets uniquement.
              Exemples : FACT, CLI, INV-2026, MON-CO
            </Text>
          </View>
        </View>

        {/* === BANNIÈRE UPGRADE (si plan gratuit) === */}
        {currentPlan === 'free' && (
          <TouchableOpacity
            style={styles.upgradeBanner}
            onPress={() => router.push('/(app)/paywall')}
            activeOpacity={0.9}
          >
            <View>
              <Text style={styles.upgradeBannerTitle}>Passez au Solo ou Pro</Text>
              <Text style={styles.upgradeBannerSub}>Factures illimitées, sans marque, XML e-facture...</Text>
            </View>
            <Text style={styles.upgradeBannerArrow}>→</Text>
          </TouchableOpacity>
        )}

        {/* === ABONNEMENT === */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Abonnement</Text>
          {PLANS.map((plan) => (
            <View
              key={plan.id}
              style={[
                styles.planCard,
                currentPlan === plan.id && { borderColor: plan.color, borderWidth: 2 },
              ]}
            >
              {plan.recommended && currentPlan !== plan.id && (
                <View style={[styles.badge, { backgroundColor: plan.color }]}>
                  <Text style={styles.badgeText}>Recommandé</Text>
                </View>
              )}
              {currentPlan === plan.id && (
                <View style={[styles.badge, { backgroundColor: plan.color }]}>
                  <Text style={styles.badgeText}>Plan actuel</Text>
                </View>
              )}
              <View style={styles.planHeader}>
                <Text style={[styles.planName, { color: plan.color }]}>{plan.name}</Text>
                <Text style={styles.planPrice}>{plan.price}</Text>
              </View>
              {plan.features.map((f, i) => (
                <View key={i} style={styles.planFeatureRow}>
                  <Text style={[styles.planFeatureDot, { color: plan.color }]}>●</Text>
                  <Text style={styles.planFeatureText}>{f}</Text>
                </View>
              ))}
              {currentPlan !== plan.id && plan.id !== 'free' && (
                <Button
                  onPress={() =>
                    Alert.alert(
                      'Bientôt disponible',
                      'Les abonnements seront disponibles lors du lancement officiel.'
                    )
                  }
                  size="sm"
                  style={{ backgroundColor: plan.color, marginTop: 8 }}
                  fullWidth
                >
                  Passer à {plan.name}
                </Button>
              )}
            </View>
          ))}
        </View>

        {/* === PAIEMENT STRIPE (Pro) === */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Paiement Stripe</Text>
          <View style={styles.card}>
            {sub.isPro ? (
              <>
                {profile?.stripe_account_id ? (
                  <View style={{ gap: 12 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.successLight, borderRadius: Radius.md, padding: Spacing.md }}>
                      <Ionicons name="checkmark-circle" size={22} color={Colors.success} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: FontSize.sm, fontWeight: '700', color: Colors.success }}>
                          Stripe connecté
                        </Text>
                        <Text style={{ fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 }}>
                          Compte : {profile.stripe_account_id}
                        </Text>
                      </View>
                    </View>
                    <Text style={{ fontSize: FontSize.xs, color: Colors.textSecondary, lineHeight: 17 }}>
                      Sur chaque facture, vous pouvez activer le bouton de paiement Stripe qui sera intégré dans le PDF envoyé à votre client.
                    </Text>
                    <TouchableOpacity onPress={handleStripeDisconnect} style={{ alignItems: 'center', paddingVertical: 6 }}>
                      <Text style={{ fontSize: FontSize.xs, color: Colors.danger }}>Déconnecter Stripe</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={{ gap: 12 }}>
                    <Text style={{ fontSize: FontSize.sm, color: Colors.textSecondary, lineHeight: 18 }}>
                      Connectez votre compte Stripe pour ajouter un bouton de paiement cliquable dans vos PDF. Vos clients pourront payer directement depuis la facture.
                    </Text>
                    <Button
                      onPress={handleStripeConnect}
                      loading={stripeConnecting}
                      fullWidth
                      style={{ backgroundColor: '#635BFF' }}
                    >
                      Connecter avec Stripe →
                    </Button>
                    <Text style={{ fontSize: FontSize.xs, color: Colors.textTertiary, textAlign: 'center', lineHeight: 16 }}>
                      Vous serez redirigé vers Stripe pour autoriser l'accès. Aucune donnée bancaire ne transite par nos serveurs.
                    </Text>
                  </View>
                )}
              </>
            ) : (
              <TouchableOpacity onPress={() => router.push('/(app)/paywall')} activeOpacity={0.8}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Ionicons name="lock-closed-outline" size={20} color={Colors.textTertiary} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: FontSize.sm, fontWeight: '700', color: Colors.textPrimary }}>
                      Fonctionnalité Pro
                    </Text>
                    <Text style={{ fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 }}>
                      Passez au plan Pro pour intégrer Stripe et ajouter des boutons de paiement dans vos PDF.
                    </Text>
                  </View>
                  <Text style={{ color: Colors.primary, fontWeight: '700' }}>→</Text>
                </View>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* === À PROPOS === */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>À propos</Text>
          <View style={styles.card}>
            <InfoRow label="Factur'IA" value="Version 1.0.0" />
            <InfoRow label="Conformité" value="e-invoicing 2026 (Factur-X)" />
            <InfoRow label="Contact" value="support@facturia.fr" last />
          </View>
        </View>

        {/* === DÉCONNEXION === */}
        <Button onPress={handleSignOut} variant="danger" fullWidth size="lg" style={{ marginTop: 8 }}>
          Se déconnecter
        </Button>

        <Text style={styles.footerText}>factur'ia — Tu parles, on facture. ™</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function InfoRow({
  label,
  value,
  last,
}: {
  label: string;
  value: string;
  last?: boolean;
}) {
  return (
    <View style={[infoStyles.row, !last && infoStyles.border]}>
      <Text style={infoStyles.label}>{label}</Text>
      <Text style={infoStyles.value} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

const infoStyles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 },
  border: { borderBottomWidth: 1, borderBottomColor: Colors.border },
  label: { fontSize: FontSize.sm, color: Colors.textSecondary },
  value: {
    fontSize: FontSize.sm,
    color: Colors.textPrimary,
    fontWeight: '500',
    maxWidth: '60%',
    textAlign: 'right',
  },
});

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.surface },
  scroll: { padding: Spacing.lg, paddingBottom: 60 },
  pageTitle: {
    fontSize: FontSize.xxl,
    fontWeight: '700',
    color: Colors.textPrimary,
    marginBottom: Spacing.xl,
  },
  section: { marginBottom: Spacing.xl, gap: Spacing.md },
  sectionTitle: { fontSize: FontSize.md, fontWeight: '700', color: Colors.textPrimary },
  card: {
    backgroundColor: Colors.white,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 4,
  },
  // Profil header
  profileHeader: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLogo: { width: 56, height: 56, borderRadius: 28 },
  avatarText: { fontSize: FontSize.xl, fontWeight: '700', color: Colors.white },
  avatarEditBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  profileInfo: { flex: 1 },
  profileName: { fontSize: FontSize.md, fontWeight: '700', color: Colors.textPrimary },
  profileEmail: { fontSize: FontSize.sm, color: Colors.textSecondary },
  profilePlan: { fontSize: FontSize.xs, color: Colors.primary, fontWeight: '600', marginTop: 2 },
  // Edit trigger
  editTrigger: { paddingTop: 8, marginTop: 4 },
  editTriggerText: { fontSize: FontSize.sm, color: Colors.primary, fontWeight: '500' },
  // Edit form
  editForm: { gap: Spacing.md },
  fieldLabel: {
    fontSize: FontSize.sm,
    fontWeight: '600',
    color: Colors.textPrimary,
    marginBottom: 4,
  },
  // Logo
  logoSection: { gap: 8 },
  logoRow: { flexDirection: 'row', gap: Spacing.md, alignItems: 'center' },
  logoBox: {
    width: 64,
    height: 64,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: Colors.border,
    overflow: 'hidden',
    backgroundColor: Colors.surface,
  },
  logoImage: { width: 64, height: 64 },
  logoPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  // Status chips
  statusGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statusChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.full,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
  },
  statusChipActive: { borderColor: Colors.primary, backgroundColor: Colors.primaryLight },
  statusChipText: { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: '500' },
  statusChipTextActive: { color: Colors.primary, fontWeight: '600' },
  // Plans
  planCard: {
    backgroundColor: Colors.white,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1.5,
    borderColor: Colors.border,
    gap: 6,
    position: 'relative',
    marginBottom: Spacing.sm,
  },
  badge: {
    position: 'absolute',
    top: -10,
    right: 16,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  badgeText: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.white },
  planHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  planName: { fontSize: FontSize.lg, fontWeight: '700' },
  planPrice: { fontSize: FontSize.md, fontWeight: '600', color: Colors.textPrimary },
  planFeatureRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  planFeatureDot: { fontSize: 8 },
  planFeatureText: { fontSize: FontSize.sm, color: Colors.textSecondary },
  upgradeBanner: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.md,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.xl,
  },
  upgradeBannerTitle: { fontSize: FontSize.md, fontWeight: '700', color: Colors.white },
  upgradeBannerSub: { fontSize: FontSize.xs, color: 'rgba(255,255,255,0.8)', marginTop: 2 },
  upgradeBannerArrow: { fontSize: 22, color: Colors.white },
  footerText: {
    fontSize: FontSize.xs,
    color: Colors.textTertiary,
    textAlign: 'center',
    marginTop: Spacing.lg,
  },
  // Template cards
  templateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  templateCardActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryLight,
  },
  templateCardName: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  templateCardDesc: {
    fontSize: FontSize.xs,
    color: Colors.textTertiary,
    marginTop: 1,
  },
  lockedBadge: {
    backgroundColor: Colors.gray200,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  lockedBadgeText: {
    fontSize: FontSize.xs,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  customTemplateBox: {
    marginTop: 12,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderStyle: 'dashed',
  },
  // Prefix input
  prefixInput: {
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: FontSize.md,
    color: Colors.textPrimary,
    backgroundColor: Colors.white,
    fontWeight: '700',
    letterSpacing: 1,
    width: 120,
  },
  infoValue: { fontSize: FontSize.sm, color: Colors.textSecondary, lineHeight: 20 },
  hintText: { fontSize: FontSize.xs, color: Colors.textTertiary, lineHeight: 17, marginTop: 6 },
  // Color swatches
  colorSwatch: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorSwatchActive: {
    borderWidth: 3,
    borderColor: Colors.textPrimary,
  },
  
  // Dropdown
  dropdown: {
    position: 'absolute',
    top: '100%',
    left: 0,
    right: 0,
    backgroundColor: Colors.white,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    borderRadius: Radius.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 8,
    zIndex: 999,
  },
  dropdownItem: { paddingHorizontal: Spacing.md, paddingVertical: 12 },
  dropdownItemBorder: { borderBottomWidth: 1, borderBottomColor: Colors.border },
  dropdownName: { fontSize: FontSize.sm, fontWeight: '600', color: Colors.textPrimary },
  dropdownSub: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  dropdownClose: {
    paddingVertical: 10,
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  dropdownCloseText: { fontSize: FontSize.sm, color: Colors.textSecondary },
});
