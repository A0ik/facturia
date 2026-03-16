require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const Groq = require('groq-sdk');
const OpenAI = require('openai');
const nodemailer = require('nodemailer');
const fs = require('fs');
const path = require('path');
const pdfParse = require('pdf-parse');

const app = express();
const PORT = process.env.PORT || 3000;

// ─── Middleware ────────────────────────────────────────────────────────────────
app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

const upload = multer({
  dest: 'uploads/',
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB max
});

if (!fs.existsSync('uploads')) fs.mkdirSync('uploads');

// ─── Clients IA ───────────────────────────────────────────────────────────────
// Groq pour Whisper (transcription audio — gratuit)
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

// OpenRouter pour LLM (parsing IA — gratuit avec modèles :free)
const openrouter = new OpenAI({
  baseURL: 'https://openrouter.ai/api/v1',
  apiKey: process.env.OPENROUTER_API_KEY,
  defaultHeaders: {
    'HTTP-Referer': 'https://facturia.app',
    'X-Title': "Factur'IA",
  },
});

const LLM_MODEL = process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.1-8b-instruct:free';

// ─── Contexte secteur → TVA et descriptions adaptés ───────────────────────────
function getSectorContext(sector) {
  if (!sector) return '';
  const sectorMap = {
    'Bâtiment & Travaux': 'TVA 10% pour rénovation (sauf amélioration énergétique 5.5%). Prestations typiques : maçonnerie, plomberie, électricité, peinture, carrelage, isolation.',
    'Plomberie': 'TVA 10% pour rénovation, 5.5% pour amélioration énergétique. Prestations : pose sanitaires, dépannage fuite, installation chauffe-eau.',
    'Électricité': 'TVA 10% pour rénovation. Prestations : installation tableau électrique, câblage, mise aux normes.',
    'Menuiserie': 'TVA 10% pour rénovation. Prestations : pose portes, fenêtres, parquet, escaliers.',
    'Peinture & Décoration': 'TVA 10% pour rénovation. Prestations : peinture intérieure/extérieure, enduits, papier peint.',
    'Restauration & Hôtellerie': 'TVA 10% sur la restauration. Prestations : repas, boissons, hébergement.',
    'Informatique & Tech': 'TVA 20%. Prestations : développement, maintenance, conseil, formation.',
    'Conseil & Formation': 'TVA 20%. Prestations : conseil stratégique, formation, coaching, audit.',
    'Santé & Bien-être': 'TVA 0% pour actes médicaux (médecin, infirmier). TVA 20% pour bien-être (coach, naturopathe).',
    'Transport & Livraison': 'TVA 20%. Prestations : transport de marchandises, livraison, déménagement.',
    'Jardinage & Paysagisme': 'TVA 10% pour entretien de jardins. Prestations : tonte, taille, création espaces verts.',
    'Nettoyage & Entretien': 'TVA 10% pour nettoyage chez particuliers. Prestations : ménage, nettoyage de vitres, entretien.',
    'Auto & Moto': 'TVA 20%. Prestations : réparation, entretien, contrôle technique.',
    'Coiffure & Beauté': 'TVA 20%. Prestations : coupe, coloration, soins, manucure.',
    'Photographie & Vidéo': 'TVA 20%. Prestations : reportage, shooting, montage, mariage.',
    'Communication & Marketing': 'TVA 20%. Prestations : création graphique, community management, rédaction, publicité.',
  };
  return sectorMap[sector] || `Secteur : ${sector}. TVA 20% par défaut.`;
}

// ─── ROUTE: Traitement vocal → JSON facture ────────────────────────────────────
app.post('/api/process-voice', upload.single('audio'), async (req, res) => {
  let audioPath = null;
  try {
    if (!req.file) return res.status(400).json({ error: 'Fichier audio manquant' });

    // Multer sauvegarde sans extension — Groq en a besoin pour détecter le format
    const ext = path.extname(req.file.originalname) || '.m4a';
    audioPath = req.file.path + ext;
    fs.renameSync(req.file.path, audioPath);

    const sector = req.body.sector || '';
    const sectorContext = getSectorContext(sector);

    // Étape 1 : Transcription avec Groq Whisper
    console.log('[Groq Whisper] Transcription en cours...');
    const transcription = await groq.audio.transcriptions.create({
      file: fs.createReadStream(audioPath),
      model: 'whisper-large-v3',
      language: 'fr',
      response_format: 'text',
    });
    const transcript = typeof transcription === 'string' ? transcription : (transcription.text || '');
    console.log('[Groq Whisper] :', transcript);

    // Étape 2 : Parsing avec OpenRouter LLM
    console.log(`[OpenRouter ${LLM_MODEL}] Extraction JSON... (secteur: ${sector || 'non défini'})`);
    const completion = await openrouter.chat.completions.create({
      model: LLM_MODEL,
      max_tokens: 1024,
      temperature: 0.1,
      messages: [
        {
          role: 'system',
          content: `Tu es un assistant de facturation français expert spécialisé dans le secteur "${sector || 'généraliste'}". Tu extrais des informations de facturation depuis une transcription vocale.${sectorContext ? ' ' + sectorContext : ''} Tu dois TOUJOURS répondre avec un JSON valide, rien d'autre. Pas d'introduction, pas d'explication, uniquement le JSON.`,
        },
        {
          role: 'user',
          content: `Extrais les informations de facturation de cette transcription et retourne UNIQUEMENT ce JSON :

Transcription : "${transcript}"
${sectorContext ? `\nContexte métier : ${sectorContext}` : ''}

JSON attendu :
{
  "client_name": "nom du client (string ou null si non mentionné)",
  "items": [
    {
      "description": "description de la prestation (utilise le vocabulaire professionnel du secteur)",
      "quantity": 1,
      "unit_price": 0,
      "vat_rate": 20
    }
  ],
  "notes": "notes additionnelles (string ou null)",
  "due_days": 30
}

Règles :
- TVA par défaut = 20%. 10% restauration/hôtellerie. 5.5% travaux rénovation. 0% si "sans TVA" mentionné.
- Adapte le taux de TVA selon le secteur métier si pertinent.
- Convertis les montants en nombres : "quatre cent cinquante euros" → 450
- Si quantité non mentionnée → 1
- due_days = délai de paiement (30 par défaut, 0 si "comptant" ou "immédiat")
- Réponds UNIQUEMENT avec le JSON, rien d'autre`,
        },
      ],
    });

    const rawContent = completion.choices[0]?.message?.content?.trim() || '{}';
    console.log('[OpenRouter] Réponse :', rawContent.slice(0, 300));

    let parsed;
    try {
      // Nettoyer les backticks markdown si présents
      const cleaned = rawContent
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();
      parsed = JSON.parse(cleaned);
    } catch (e) {
      console.error('[OpenRouter] Erreur JSON, fallback:', e.message);
      parsed = {
        client_name: null,
        items: [{ description: transcript, quantity: 1, unit_price: 0, vat_rate: 20 }],
        notes: null,
        due_days: 30,
      };
    }

    if (audioPath && fs.existsSync(audioPath)) fs.unlinkSync(audioPath);
    res.json({ transcript, parsed });
  } catch (error) {
    console.error('[process-voice] Erreur :', error.message);
    if (audioPath && fs.existsSync(audioPath)) fs.unlinkSync(audioPath);
    else if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(500).json({ error: error.message });
  }
});

// ─── ROUTE: Transcription seule ────────────────────────────────────────────────
app.post('/api/transcribe', upload.single('audio'), async (req, res) => {
  const filePath = req.file?.path;
  try {
    if (!req.file) return res.status(400).json({ error: 'Fichier audio manquant' });

    const transcription = await groq.audio.transcriptions.create({
      file: fs.createReadStream(filePath),
      model: 'whisper-large-v3',
      language: 'fr',
      response_format: 'text',
    });

    fs.unlinkSync(filePath);
    res.json({ transcript: typeof transcription === 'string' ? transcription : transcription.text });
  } catch (error) {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
    res.status(500).json({ error: error.message });
  }
});

// ─── ROUTE: Envoi de facture par email ────────────────────────────────────────
app.post('/api/send-invoice', async (req, res) => {
  try {
    const { to, toName, subject, htmlBody, pdfBase64, filename, fromName } = req.body;
    if (!to) return res.status(400).json({ error: 'Destinataire manquant' });

    if (!process.env.SMTP_HOST || !process.env.SMTP_USER) {
      console.log(`[Email] Simulation : envoi à ${to} — ${subject}`);
      return res.json({ success: true, simulated: true });
    }

    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '587'),
      secure: process.env.SMTP_PORT === '465',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });

    const mailOptions = {
      from: `"${fromName || process.env.FROM_NAME || "Factur'IA"}" <${process.env.SMTP_USER}>`,
      to: toName ? `"${toName}" <${to}>` : to,
      subject: subject || 'Votre facture',
      html: htmlBody || '<p>Veuillez trouver votre facture en pièce jointe.</p>',
      attachments: pdfBase64 && filename
        ? [{ filename, content: pdfBase64, encoding: 'base64', contentType: 'application/pdf' }]
        : [],
    };

    await transporter.sendMail(mailOptions);
    console.log(`[Email] Envoyé à ${to}`);
    res.json({ success: true });
  } catch (error) {
    console.error('[send-invoice] Erreur :', error.message);
    res.status(500).json({ error: error.message });
  }
});

// ─── ROUTE: Analyse PDF → Template HTML personnalisé ─────────────────────────
app.post('/api/analyze-template', upload.single('pdf'), async (req, res) => {
  const filePath = req.file?.path;
  try {
    if (!req.file) return res.status(400).json({ error: 'Fichier PDF manquant' });

    // Extraire le texte du PDF
    console.log('[analyze-template] Extraction du texte PDF...');
    const dataBuffer = fs.readFileSync(filePath);
    const pdfData = await pdfParse(dataBuffer);
    const pdfText = pdfData.text?.slice(0, 3000) || '';
    console.log('[analyze-template] Texte extrait :', pdfText.slice(0, 200));

    if (!pdfText.trim()) {
      return res.status(400).json({ error: 'Impossible d\'extraire le texte du PDF. Assurez-vous que le PDF contient du texte (pas une image scannée).' });
    }

    // Demander au LLM de générer le template HTML
    console.log(`[analyze-template] Génération du template HTML avec ${LLM_MODEL}...`);
    const completion = await openrouter.chat.completions.create({
      model: LLM_MODEL,
      max_tokens: 4096,
      temperature: 0.2,
      messages: [
        {
          role: 'system',
          content: `Tu es un expert en design de factures HTML pour entreprises françaises. Tu génères des templates HTML de factures professionnels et élégants.`,
        },
        {
          role: 'user',
          content: `Voici le contenu texte d'une facture/document existant. Génère un template HTML complet qui reproduit sa structure, ses couleurs et son style professionnel.

Contenu du document :
"""
${pdfText}
"""

IMPORTANT : Utilise EXACTEMENT ces placeholders dans le HTML (ils seront remplacés par les vraies données) :
- {{COMPANY_NAME}} : nom de l'entreprise
- {{COMPANY_ADDRESS}} : adresse de l'entreprise
- {{SIRET}} : numéro SIRET
- {{INVOICE_NUMBER}} : numéro de facture
- {{INVOICE_DATE}} : date d'émission
- {{DUE_DATE}} : date d'échéance
- {{CLIENT_NAME}} : nom du client
- {{CLIENT_ADDRESS}} : adresse du client
- {{ITEMS_TABLE}} : tableau HTML des lignes de prestation
- {{SUBTOTAL}} : total HT
- {{VAT_AMOUNT}} : montant TVA
- {{TOTAL}} : total TTC
- {{NOTES}} : notes additionnelles
- {{LEGAL_MENTIONS}} : mentions légales

Règles :
- HTML complet et auto-suffisant (inclure les styles CSS inline ou dans <style>)
- Design professionnel adapté à une facture française
- Réponds UNIQUEMENT avec le HTML complet, rien d'autre, pas de backticks`,
        },
      ],
    });

    let html = completion.choices[0]?.message?.content?.trim() || '';
    // Nettoyer les backticks markdown si présents
    html = html.replace(/^```html\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/, '').trim();

    if (!html.includes('<html') && !html.includes('<!DOCTYPE')) {
      return res.status(500).json({ error: 'Le modèle IA n\'a pas retourné un HTML valide. Réessayez.' });
    }

    console.log('[analyze-template] Template généré :', html.slice(0, 200));
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
    res.json({ html });
  } catch (error) {
    console.error('[analyze-template] Erreur :', error.message);
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
    res.status(500).json({ error: error.message });
  }
});

// ─── ROUTE: Génération PDF Factur-X (PDF/A-3 + XML embarqué) ─────────────────
app.post('/api/embed-facturx', async (req, res) => {
  try {
    const { pdfBase64, xmlContent, invoiceNumber, documentType } = req.body;
    if (!pdfBase64 || !xmlContent) {
      return res.status(400).json({ error: 'pdfBase64 et xmlContent requis' });
    }

    const { PDFDocument, PDFName } = require('pdf-lib');

    const pdfBytes = Buffer.from(pdfBase64, 'base64');
    const xmlBytes = Buffer.from(xmlContent, 'utf-8');

    const pdfDoc = await PDFDocument.load(pdfBytes);

    // Métadonnées du document
    pdfDoc.setProducer("Factur'IA");
    pdfDoc.setCreator("Factur'IA — urn:factur-x.eu:1p0:en16931");

    // Attacher le XML Factur-X comme fichier embarqué
    await pdfDoc.attach(xmlBytes, 'factur-x.xml', {
      mimeType: 'application/xml',
      description: 'Factur-X',
      creationDate: new Date(),
      modificationDate: new Date(),
      afRelationship: 'Data',
    });

    // Métadonnées XMP Factur-X (PDF/A-3b)
    const docType = documentType === 'credit_note' ? 'CREDITNOTE' : 'INVOICE';
    const safeNumber = (invoiceNumber || 'Document').replace(/[<>&'"]/g, (c) =>
      ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c] || c)
    );
    const xmp = `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about=""
      xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"
      xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#"
      xmlns:pdf="http://ns.adobe.com/pdf/1.3/"
      xmlns:dc="http://purl.org/dc/elements/1.1/">
      <pdfaid:part>3</pdfaid:part>
      <pdfaid:conformance>B</pdfaid:conformance>
      <fx:DocumentFileName>factur-x.xml</fx:DocumentFileName>
      <fx:DocumentType>${docType}</fx:DocumentType>
      <fx:Version>1.0</fx:Version>
      <fx:ConformanceLevel>EN 16931</fx:ConformanceLevel>
      <pdf:Producer>Factur'IA</pdf:Producer>
      <dc:title>
        <rdf:Alt><rdf:li xml:lang="x-default">${safeNumber}</rdf:li></rdf:Alt>
      </dc:title>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

    const xmpBytes = Buffer.from(xmp, 'utf-8');
    const metadataStream = pdfDoc.context.stream(xmpBytes, { Type: 'Metadata', Subtype: 'XML' });
    const metadataRef = pdfDoc.context.register(metadataStream);
    pdfDoc.catalog.set(PDFName.of('Metadata'), metadataRef);

    const resultBytes = await pdfDoc.save();
    console.log(`[embed-facturx] PDF Factur-X généré : ${invoiceNumber} (${resultBytes.length} bytes)`);
    return res.json({ pdfBase64: Buffer.from(resultBytes).toString('base64') });

  } catch (err) {
    console.error('[embed-facturx] Erreur :', err.message);
    return res.status(500).json({ error: err.message || 'Erreur génération Factur-X' });
  }
});

// ─── ROUTE: URL d'autorisation Stripe Connect ────────────────────────────────
app.get('/api/stripe/connect/url', (req, res) => {
  const clientId = process.env.STRIPE_CLIENT_ID;
  if (!clientId) return res.status(500).json({ error: 'STRIPE_CLIENT_ID non configuré sur le serveur' });

  const redirectUri = encodeURIComponent('facturia://stripe-connect');
  const url = `https://connect.stripe.com/oauth/authorize?response_type=code&client_id=${clientId}&scope=read_write&redirect_uri=${redirectUri}`;
  res.json({ url });
});

// ─── ROUTE: Échange du code OAuth Stripe Connect ──────────────────────────────
app.post('/api/stripe/connect/callback', async (req, res) => {
  try {
    const { code } = req.body;
    if (!code) return res.status(400).json({ error: 'Code OAuth manquant' });

    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey) return res.status(500).json({ error: 'STRIPE_SECRET_KEY non configuré' });

    const Stripe = require('stripe');
    const stripe = new Stripe(secretKey, { apiVersion: '2024-12-18.acacia' });

    const response = await stripe.oauth.token({ grant_type: 'authorization_code', code });
    const stripeAccountId = response.stripe_user_id;

    console.log(`[stripe/connect] Compte connecté : ${stripeAccountId}`);
    res.json({ stripe_account_id: stripeAccountId });
  } catch (error) {
    console.error('[stripe/connect/callback] Erreur :', error.message);
    res.status(500).json({ error: error.message });
  }
});

// ─── ROUTE: Création lien de paiement Stripe ─────────────────────────────────
app.post('/api/stripe/payment-link', async (req, res) => {
  try {
    const { stripeAccountId, amount, currency, invoiceNumber, description } = req.body;
    if (!stripeAccountId) return res.status(400).json({ error: 'Compte Stripe non connecté' });
    if (!amount || amount <= 0) return res.status(400).json({ error: 'Montant invalide' });

    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey) return res.status(500).json({ error: 'STRIPE_SECRET_KEY non configuré' });

    const Stripe = require('stripe');
    const stripe = new Stripe(secretKey, { apiVersion: '2024-12-18.acacia' });

    const price = await stripe.prices.create(
      {
        unit_amount: Math.round(amount * 100),
        currency: currency || 'eur',
        product_data: { name: description || `Facture ${invoiceNumber}` },
      },
      { stripeAccount: stripeAccountId }
    );

    const paymentLink = await stripe.paymentLinks.create(
      {
        line_items: [{ price: price.id, quantity: 1 }],
        metadata: { invoice_number: invoiceNumber || '' },
      },
      { stripeAccount: stripeAccountId }
    );

    console.log(`[stripe] Lien créé pour ${invoiceNumber} : ${paymentLink.url}`);
    res.json({ url: paymentLink.url });
  } catch (error) {
    console.error('[stripe/payment-link] Erreur :', error.message);
    res.status(500).json({ error: error.message });
  }
});

// ─── ROUTE: Health check ──────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    version: '1.0.0',
    services: {
      groq_whisper: !!process.env.GROQ_API_KEY,
      openrouter_llm: !!process.env.OPENROUTER_API_KEY,
      llm_model: LLM_MODEL,
      smtp: !!(process.env.SMTP_HOST && process.env.SMTP_USER),
    },
  });
});

app.listen(PORT, () => {
  console.log(`\n🎙️  Factur'IA Backend v1.0.0`);
  console.log(`📡 Serveur : http://localhost:${PORT}`);
  console.log(`\n   Groq Whisper   : ${process.env.GROQ_API_KEY ? '✅ OK' : '❌ Manquant → console.groq.com'}`);
  console.log(`   OpenRouter LLM : ${process.env.OPENROUTER_API_KEY ? '✅ OK' : '❌ Manquant → openrouter.ai'}`);
  console.log(`   Modèle         : ${LLM_MODEL}`);
  console.log(`   SMTP Email     : ${process.env.SMTP_HOST ? '✅ OK' : '⚠️  Non configuré (simulation)'}\n`);
});
