# 🎙️ Factur'IA — Application complète

> Tu parles, on facture. L'IA transcrit, structure, génère un PDF conforme e-invoicing 2026.

## Structure du projet

```
Factur'ia/
├── facturia/          # App Expo React Native (iOS/Android)
├── facturia-backend/  # API Node.js (Groq Whisper + OpenRouter LLM + Email)
└── facturia-plan.jsx  # Plan initial (référence)
```

---

## 🚀 Installation rapide

### 1. Supabase (base de données + auth)

1. Crée un projet sur [supabase.com](https://supabase.com)
2. Va dans **SQL Editor** et colle le contenu de `facturia/supabase/schema.sql`
3. Clique **Run** — toutes les tables et politiques sont créées
4. Récupère tes clés dans **Settings > API** :
   - `Project URL`
   - `anon public key`

### 2. Clés API gratuites (2 à créer)

**Groq (transcription Whisper) — gratuit**
1. Aller sur [console.groq.com](https://console.groq.com)
2. S'inscrire → **API Keys** → **Create API Key**
3. Copier la clé `gsk_...`

**OpenRouter (LLM parsing) — gratuit**
1. Aller sur [openrouter.ai](https://openrouter.ai)
2. S'inscrire → **Keys** → **Create Key**
3. Copier la clé `sk-or-v1-...`
4. Des dizaines de modèles gratuits disponibles (Llama, Qwen, Mistral...)

### 3. Backend Node.js

```bash
cd facturia-backend

# Copier et remplir les variables d'environnement
cp .env.example .env
# Remplir GROQ_API_KEY et OPENROUTER_API_KEY

# Installer les dépendances
npm install

# Démarrer (dev avec nodemon)
npm run dev
# → http://localhost:3000
```

### 3. App Expo

```bash
cd facturia

# Copier les variables d'environnement
cp .env.example .env
# Éditer .env avec l'URL Supabase et ta clé anon

# Installer les dépendances
npm install

# Démarrer
npm start
# → Scanner le QR code avec Expo Go (iOS/Android)
```

---

## 📱 Fonctionnalités implémentées

### Authentification
- [x] Inscription (email + mot de passe)
- [x] Connexion (email + mot de passe)
- [x] Déconnexion
- [x] Persistance de session (AsyncStorage)

### Onboarding
- [x] Profil entreprise (nom, SIRET, adresse, statut juridique)
- [x] Calcul automatique N° TVA intracommunautaire
- [x] Sélection du template de facture (3 designs)
- [x] Choix de la couleur d'accent

### Dashboard
- [x] CA du mois
- [x] Factures en attente / en retard
- [x] Bouton vocal pour nouvelle facture
- [x] Factures récentes
- [x] Graphique CA 6 derniers mois

### Facturation vocale (cœur de l'app)
- [x] Enregistrement audio avec expo-av
- [x] Animation waveform pendant l'enregistrement
- [x] Transcription via OpenAI Whisper
- [x] Parsing IA via Claude Haiku 4.5
- [x] Remplissage automatique des champs
- [x] Édition manuelle de tous les champs
- [x] Calcul automatique TVA / totaux
- [x] Sauvegarde en brouillon ou directement

### Gestion des factures
- [x] Liste avec filtres (toutes, envoyées, payées, en retard, brouillons)
- [x] Recherche par numéro ou client
- [x] Détail de facture
- [x] Génération PDF (expo-print)
- [x] Envoi par email (avec PDF en pièce jointe)
- [x] Marquer comme payée
- [x] Suppression
- [x] Numérotation automatique (FACT-2026-001)

### Gestion des clients
- [x] Répertoire des clients
- [x] Fiche client (email, téléphone, adresse, SIRET)
- [x] Historique des factures par client
- [x] CA par client
- [x] Ajout / modification / suppression

### Paramètres
- [x] Modification du profil entreprise
- [x] Affichage des plans tarifaires
- [x] Configuration URL du backend

---

## 🏗️ Architecture technique

| Couche | Tech | Détail |
|--------|------|--------|
| App mobile | Expo 52 + expo-router | iOS & Android |
| Auth + DB | Supabase | RLS par utilisateur |
| Transcription | Groq Whisper Large v3 | Via backend — GRATUIT |
| Parsing IA | OpenRouter (Llama 3.1 8B) | Via backend — GRATUIT |
| PDF | expo-print | HTML → PDF dans l'app |
| Email | Nodemailer | Via backend |
| État global | Zustand | authStore + dataStore |

---

## ⚙️ Variables d'environnement

### `facturia/.env`
```env
EXPO_PUBLIC_SUPABASE_URL=https://xxxxx.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=eyJxxx...
EXPO_PUBLIC_API_URL=http://localhost:3000
```

### `facturia-backend/.env`
```env
PORT=3000
GROQ_API_KEY=gsk_...                          # console.groq.com (gratuit)
OPENROUTER_API_KEY=sk-or-v1-...               # openrouter.ai (gratuit)
OPENROUTER_MODEL=meta-llama/llama-3.1-8b-instruct:free
SMTP_HOST=smtp.gmail.com                       # optionnel
SMTP_PORT=587
SMTP_USER=ton@email.com
SMTP_PASS=xxxx xxxx xxxx xxxx
```

---

## 🛣️ Prochaines étapes (Roadmap)

1. **Assets** : Créer icon.png, splash-icon.png (voir `facturia/assets/placeholder.md`)
2. **Paiement Stripe** : Intégrer @stripe/stripe-react-native pour le plan Pro
3. **OAuth** : Activer Google et Apple dans Supabase > Authentication > Providers
4. **Relances auto** : Cron job Supabase pour les factures en retard
5. **Export CSV/FEC** : Pour les comptables
6. **Factur-X** : Ajouter les métadonnées XML dans le PDF
7. **App Store** : Compte Apple Developer (99$/an)

---

## 💰 Coûts estimés (MVP)

| Service | Coût |
|---------|------|
| Supabase | Gratuit (500MB, 50k req/mois) |
| Groq Whisper | **Gratuit** (7 200 sec audio/jour) |
| OpenRouter LLM | **Gratuit** (modèles :free) |
| Hébergement backend | ~25€/mois (Railway) |
| Apple Developer | 99$/an |

**Total au démarrage : < 130€**

---

*Factur'IA v1.0.0 — Conforme e-invoicing France 2026 (Factur-X)*
