import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { Invoice, Profile } from '../types';
import { generateFacturXml } from './xml';
import { embedFacturX } from './api';

// ─── Formatage ───────────────────────────────────────────────────────────────
const formatCurrency = (amount: number) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(amount);

const formatDate = (dateStr: string) => {
  const d = new Date(dateStr);
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
};

// ─── Label selon type de document ────────────────────────────────────────────
function getDocLabel(invoice: Invoice): string {
  switch (invoice.document_type) {
    case 'quote': return 'Devis';
    case 'credit_note': return 'Avoir';
    default: return 'Facture';
  }
}

// ─── Labels contextuels selon type ───────────────────────────────────────────
interface DocLabels {
  issuedLabel: string;
  dueDateSection: string;    // HTML de la ligne date d'échéance (ou vide)
  billedToLabel: string;
  totalLabel: string;
  showSignatureBlock: boolean;
}

function getDocLabels(invoice: Invoice): DocLabels {
  switch (invoice.document_type) {
    case 'quote':
      return {
        issuedLabel: 'Établi le',
        dueDateSection: invoice.due_date
          ? `Valable jusqu'au ${formatDate(invoice.due_date)}`
          : 'Valable 30 jours',
        billedToLabel: 'Adressé à',
        totalLabel: "Montant de l'offre TTC",
        showSignatureBlock: true,
      };
    case 'credit_note':
      return {
        issuedLabel: 'Émis le',
        dueDateSection: '',   // pas d'échéance pour un avoir
        billedToLabel: 'Crédité à',
        totalLabel: 'Montant du crédit TTC',
        showSignatureBlock: false,
      };
    default:
      return {
        issuedLabel: 'Émise le',
        dueDateSection: invoice.due_date
          ? `Échéance : ${formatDate(invoice.due_date)}`
          : '',
        billedToLabel: 'Facturé à',
        totalLabel: 'Total TTC',
        showSignatureBlock: false,
      };
  }
}

// ─── Bloc "Bon pour accord" (devis uniquement) ────────────────────────────────
function signatureBlockHtml(accentColor: string): string {
  return `
<div style="margin-top:28px;border:1.5px dashed ${accentColor}55;border-radius:10px;padding:20px 24px;background:#fafafa">
  <div style="font-size:10px;font-weight:700;color:${accentColor};text-transform:uppercase;letter-spacing:1.5px;margin-bottom:18px">✎ Bon pour accord</div>
  <div style="display:flex;gap:24px;align-items:flex-end">
    <div style="flex:1">
      <div style="font-size:11px;color:#6b7280;margin-bottom:24px">Date :</div>
      <div style="height:1px;background:#d1d5db"></div>
    </div>
    <div style="flex:2">
      <div style="font-size:11px;color:#6b7280;margin-bottom:8px">Signature et cachet :</div>
      <div style="height:64px;border:1px dashed #d1d5db;border-radius:6px;background:#fff"></div>
    </div>
  </div>
</div>`;
}

// ─── Données communes ─────────────────────────────────────────────────────────
function buildInvoiceData(invoice: Invoice, profile: Profile) {
  const accentColor = profile.accent_color || '#1D9E75';
  const clientName = invoice.client?.name || invoice.client_name_override || 'Client non défini';
  const clientAddress = invoice.client
    ? [
        invoice.client.address,
        invoice.client.postal_code && invoice.client.city
          ? `${invoice.client.postal_code} ${invoice.client.city}`
          : invoice.client.city,
        invoice.client.country !== 'France' ? invoice.client.country : null,
      ].filter(Boolean).join('<br/>')
    : '';
  const legalMentions = getLegalMention(profile.legal_status, profile.siret, invoice.document_type);
  return { accentColor, clientName, clientAddress, legalMentions };
}

// ─── Template 1 : Minimaliste ─────────────────────────────────────────────────
function templateMinimaliste(invoice: Invoice, profile: Profile): string {
  const { accentColor, clientName, clientAddress, legalMentions } = buildInvoiceData(invoice, profile);
  const labels = getDocLabels(invoice);
  const logoHtml = profile.logo_url
    ? `<img src="${profile.logo_url}" alt="Logo" style="height:56px;max-width:160px;object-fit:contain;display:block;margin-bottom:10px"/>`
    : '';
  const itemsHtml = invoice.items.map((item) => `
    <tr>
      <td style="padding:10px 0;border-bottom:1px solid #e5e7eb;color:#111">${item.description}</td>
      <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;text-align:center;color:#374151">${item.quantity}</td>
      <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;text-align:right;color:#374151">${formatCurrency(item.unit_price)}</td>
      <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;text-align:center;color:#374151">${item.vat_rate}%</td>
      <td style="padding:10px 0;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:600;color:#111">${formatCurrency(item.total)}</td>
    </tr>`).join('');

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/>
<style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:'Helvetica Neue',Arial,sans-serif;font-size:13px;color:#111;background:#fff;padding:48px}</style>
</head><body>
<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:48px">
  <div>
    ${logoHtml}
    <div style="font-size:26px;font-weight:700;color:${accentColor};letter-spacing:-0.5px">${profile.company_name || 'Votre Entreprise'}</div>
    <div style="font-size:12px;color:#4b5563;margin-top:6px;line-height:1.8">
      ${profile.address ? profile.address + '<br/>' : ''}
      ${profile.postal_code && profile.city ? profile.postal_code + ' ' + profile.city + '<br/>' : ''}
      ${profile.phone ? profile.phone + '<br/>' : ''}
      ${profile.siret ? 'SIRET : ' + profile.siret : ''}
    </div>
  </div>
  <div style="text-align:right">
    <div style="font-size:11px;color:#6b7280;text-transform:uppercase;letter-spacing:2px;margin-bottom:4px">${getDocLabel(invoice)}</div>
    <div style="font-size:20px;font-weight:700;color:#111">${invoice.number}</div>
    <div style="font-size:12px;color:#4b5563;margin-top:8px;line-height:1.8">
      ${labels.issuedLabel} ${formatDate(invoice.issue_date)}<br/>
      ${labels.dueDateSection ? labels.dueDateSection : ''}
    </div>
  </div>
</div>
<div style="height:1px;background:${accentColor};margin-bottom:32px;opacity:0.5"></div>
<div style="display:flex;justify-content:space-between;margin-bottom:40px">
  <div style="width:48%">
    <div style="font-size:10px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:2px;margin-bottom:8px">De</div>
    <div style="font-weight:600;color:#111">${profile.company_name || ''}</div>
    <div style="font-size:12px;color:#4b5563;margin-top:4px;line-height:1.8">${profile.address || ''}<br/>${profile.postal_code && profile.city ? profile.postal_code + ' ' + profile.city : ''}</div>
  </div>
  <div style="width:48%">
    <div style="font-size:10px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:2px;margin-bottom:8px">${labels.billedToLabel}</div>
    <div style="font-weight:600;color:#111">${clientName}</div>
    <div style="font-size:12px;color:#4b5563;margin-top:4px;line-height:1.8">${clientAddress}${invoice.client?.email ? '<br/>' + invoice.client.email : ''}</div>
  </div>
</div>
<table style="width:100%;border-collapse:collapse;margin-bottom:24px">
  <thead><tr>
    <th style="padding:10px 0;font-size:10px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:1px;text-align:left;border-bottom:2px solid #e5e7eb">Description</th>
    <th style="padding:10px 8px;font-size:10px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:1px;text-align:center;border-bottom:2px solid #e5e7eb">Qté</th>
    <th style="padding:10px 8px;font-size:10px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:1px;text-align:right;border-bottom:2px solid #e5e7eb">P.U. HT</th>
    <th style="padding:10px 8px;font-size:10px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:1px;text-align:center;border-bottom:2px solid #e5e7eb">TVA</th>
    <th style="padding:10px 0;font-size:10px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:1px;text-align:right;border-bottom:2px solid #e5e7eb">Total HT</th>
  </tr></thead>
  <tbody>${itemsHtml}</tbody>
</table>
<div style="display:flex;justify-content:flex-end;margin-bottom:40px">
  <div style="width:240px">
    <div style="display:flex;justify-content:space-between;padding:6px 0;font-size:12px;color:#374151"><span>Sous-total HT</span><span>${formatCurrency(invoice.subtotal)}</span></div>
    <div style="display:flex;justify-content:space-between;padding:6px 0;font-size:12px;color:#374151"><span>TVA</span><span>${formatCurrency(invoice.vat_amount)}</span></div>
    <div style="display:flex;justify-content:space-between;padding:12px 0;margin-top:8px;border-top:2px solid #111;font-size:16px;font-weight:700;color:#111"><span>${labels.totalLabel}</span><span style="color:${accentColor}">${formatCurrency(invoice.total)}</span></div>
  </div>
</div>
${invoice.notes ? `<div style="background:#f9fafb;border-left:3px solid ${accentColor};padding:12px 16px;margin-bottom:32px;font-size:12px;color:#374151;line-height:1.6">${invoice.notes}</div>` : ''}
${invoice.payment_link ? stripePaymentButtonHtml(invoice.payment_link, invoice.total) : ''}
${labels.showSignatureBlock ? signatureBlockHtml(accentColor) : ''}
<div style="border-top:1px solid #e5e7eb;padding-top:16px;margin-top:32px;font-size:10px;color:#6b7280;text-align:center;line-height:1.7">${legalMentions}</div>
</body></html>`;
}

// ─── Template 2 : Classique ───────────────────────────────────────────────────
function templateClassique(invoice: Invoice, profile: Profile): string {
  const { accentColor, clientName, clientAddress, legalMentions } = buildInvoiceData(invoice, profile);
  const labels = getDocLabels(invoice);
  const logoHtml = profile.logo_url
    ? `<img src="${profile.logo_url}" alt="Logo" style="height:56px;max-width:160px;object-fit:contain;display:block;margin-bottom:10px"/>`
    : '';
  const itemsHtml = invoice.items.map((item) => `
    <tr>
      <td class="desc">${item.description}</td>
      <td class="center">${item.quantity}</td>
      <td class="right">${formatCurrency(item.unit_price)}</td>
      <td class="center">${item.vat_rate}%</td>
      <td class="right bold">${formatCurrency(item.total)}</td>
    </tr>`).join('');

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/>
<style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:'Helvetica Neue',Arial,sans-serif;font-size:13px;color:#111;background:#fff;padding:40px}.header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:40px}.company-name{font-size:28px;font-weight:700;color:${accentColor};letter-spacing:-0.5px}.company-details{font-size:12px;color:#374151;line-height:1.6;margin-top:6px}.invoice-meta{text-align:right}.invoice-number{font-size:22px;font-weight:700;color:#111}.invoice-label{font-size:11px;color:#6b7280;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px}.invoice-date{font-size:13px;color:#374151;margin-top:8px}.divider{height:2px;background:${accentColor};margin:24px 0;border-radius:2px}.parties{display:flex;justify-content:space-between;margin-bottom:32px}.party-block{width:48%}.party-label{font-size:10px;font-weight:700;color:${accentColor};text-transform:uppercase;letter-spacing:1.5px;margin-bottom:8px}.party-name{font-size:16px;font-weight:600;color:#111;margin-bottom:4px}.party-details{font-size:12px;color:#374151;line-height:1.7}table{width:100%;border-collapse:collapse;margin-bottom:24px}thead th{background:${accentColor};color:white;padding:10px 14px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px}thead th:first-child{border-radius:6px 0 0 6px;text-align:left}thead th:last-child{border-radius:0 6px 6px 0}tbody tr:nth-child(even){background:#f9fafb}tbody td{padding:10px 14px;border-bottom:1px solid #e5e7eb;font-size:13px;color:#111}td.desc{text-align:left}td.center{text-align:center;color:#374151}td.right{text-align:right;color:#374151}td.bold{font-weight:600;color:#111}.totals{display:flex;justify-content:flex-end;margin-bottom:32px}.totals-table{width:260px}.totals-row{display:flex;justify-content:space-between;padding:6px 0;font-size:13px;color:#374151}.totals-row.total{padding:12px 16px;background:${accentColor};border-radius:8px;color:white;font-size:16px;font-weight:700;margin-top:8px}.notes-section{background:#f9fafb;border-left:3px solid ${accentColor};padding:12px 16px;border-radius:0 8px 8px 0;margin-bottom:32px}.footer{border-top:1px solid #e5e7eb;padding-top:16px}.footer-legal{font-size:10px;color:#4b5563;line-height:1.7;text-align:center}</style>
</head><body>
<div class="header">
  <div>
    ${logoHtml}
    <div class="company-name">${profile.company_name || 'Votre entreprise'}</div>
    <div class="company-details">${profile.address ? profile.address + '<br/>' : ''}${profile.postal_code && profile.city ? profile.postal_code + ' ' + profile.city + '<br/>' : ''}${profile.phone ? 'Tél : ' + profile.phone + '<br/>' : ''}${profile.siret ? 'SIRET : ' + profile.siret + '<br/>' : ''}${profile.vat_number ? 'N° TVA : ' + profile.vat_number : ''}</div>
  </div>
  <div class="invoice-meta">
    <div class="invoice-label">${getDocLabel(invoice)}</div>
    <div class="invoice-number">${invoice.number}</div>
    <div class="invoice-date">${labels.issuedLabel} ${formatDate(invoice.issue_date)}<br/>${labels.dueDateSection}</div>
  </div>
</div>
<div class="divider"></div>
<div class="parties">
  <div class="party-block"><div class="party-label">Émetteur</div><div class="party-name">${profile.company_name || ''}</div><div class="party-details">${profile.address || ''}<br/>${profile.postal_code && profile.city ? profile.postal_code + ' ' + profile.city : ''}</div></div>
  <div class="party-block"><div class="party-label">${labels.billedToLabel}</div><div class="party-name">${clientName}</div><div class="party-details">${clientAddress}${invoice.client?.email ? '<br/>' + invoice.client.email : ''}${invoice.client?.vat_number ? '<br/>N° TVA : ' + invoice.client.vat_number : ''}</div></div>
</div>
<table><thead><tr><th style="width:45%">Description</th><th style="width:10%" class="center">Qté</th><th style="width:15%" class="right">P.U. HT</th><th style="width:10%" class="center">TVA</th><th style="width:20%" class="right">Total HT</th></tr></thead><tbody>${itemsHtml}</tbody></table>
<div class="totals"><div class="totals-table"><div class="totals-row"><span>Sous-total HT</span><span>${formatCurrency(invoice.subtotal)}</span></div><div class="totals-row"><span>TVA</span><span>${formatCurrency(invoice.vat_amount)}</span></div><div class="totals-row total"><span>${labels.totalLabel}</span><span>${formatCurrency(invoice.total)}</span></div></div></div>
${invoice.notes ? `<div class="notes-section"><div style="font-size:11px;font-weight:700;color:${accentColor};text-transform:uppercase;letter-spacing:1px;margin-bottom:6px">Notes</div><div style="font-size:12px;color:#4b5563;line-height:1.6">${invoice.notes}</div></div>` : ''}
${invoice.payment_link ? stripePaymentButtonHtml(invoice.payment_link, invoice.total) : ''}
${labels.showSignatureBlock ? signatureBlockHtml(accentColor) : ''}
<div class="footer"><div class="footer-legal">${legalMentions}</div></div>
</body></html>`;
}

// ─── Template 3 : Moderne ─────────────────────────────────────────────────────
function templateModerne(invoice: Invoice, profile: Profile): string {
  const { accentColor, clientName, clientAddress, legalMentions } = buildInvoiceData(invoice, profile);
  const labels = getDocLabels(invoice);
  const darkBg = '#1a1a2e';
  const logoHtml = profile.logo_url
    ? `<img src="${profile.logo_url}" alt="Logo" style="height:48px;max-width:150px;object-fit:contain;display:block;margin-bottom:10px;filter:brightness(0) invert(1)"/>`
    : '';
  const itemsHtml = invoice.items.map((item, i) => `
    <tr style="background:${i % 2 === 0 ? '#fff' : '#f8f9fa'}">
      <td style="padding:12px 16px;font-size:13px;color:#111;border-left:3px solid ${i % 2 === 0 ? 'transparent' : accentColor}">${item.description}</td>
      <td style="padding:12px 8px;text-align:center;font-size:13px;color:#374151">${item.quantity}</td>
      <td style="padding:12px 8px;text-align:right;font-size:13px;color:#374151">${formatCurrency(item.unit_price)}</td>
      <td style="padding:12px 8px;text-align:center;font-size:13px;color:#374151">${item.vat_rate}%</td>
      <td style="padding:12px 16px;text-align:right;font-size:13px;font-weight:700;color:#111">${formatCurrency(item.total)}</td>
    </tr>`).join('');

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/>
<style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:'Helvetica Neue',Arial,sans-serif;font-size:13px;color:#111;background:#f4f4f8}</style>
</head><body>
<!-- HEADER SOMBRE -->
<div style="background:${darkBg};padding:40px;display:flex;justify-content:space-between;align-items:center">
  <div>
    ${logoHtml}
    <div style="font-size:30px;font-weight:800;color:#fff;letter-spacing:-1px">${profile.company_name || 'Votre Entreprise'}</div>
    <div style="font-size:12px;color:rgba(255,255,255,0.85);margin-top:8px;line-height:1.8">
      ${profile.address ? profile.address + '<br/>' : ''}${profile.postal_code && profile.city ? profile.postal_code + ' ' + profile.city + ' · ' : ''}${profile.phone || ''}
      ${profile.siret ? '<br/>SIRET : ' + profile.siret : ''}
    </div>
  </div>
  <div style="text-align:right">
    <div style="background:${accentColor};display:inline-block;padding:4px 14px;border-radius:20px;font-size:10px;font-weight:700;color:#fff;text-transform:uppercase;letter-spacing:1px;margin-bottom:8px">${getDocLabel(invoice)}</div>
    <div style="font-size:24px;font-weight:800;color:#fff">${invoice.number}</div>
    <div style="font-size:11px;color:rgba(255,255,255,0.5);margin-top:6px;line-height:1.8">
      ${labels.issuedLabel} ${formatDate(invoice.issue_date)}<br/>
      ${labels.dueDateSection ? labels.dueDateSection : ''}
    </div>
  </div>
</div>
<!-- BANDE ACCENT -->
<div style="height:4px;background:${accentColor}"></div>
<!-- CORPS -->
<div style="background:#fff;padding:40px">
  <!-- Parties -->
  <div style="display:flex;justify-content:space-between;margin-bottom:40px">
    <div style="width:48%">
      <div style="font-size:9px;font-weight:700;color:${accentColor};text-transform:uppercase;letter-spacing:2px;margin-bottom:10px">Émetteur</div>
      <div style="font-size:15px;font-weight:700;color:#1a1a1a">${profile.company_name || ''}</div>
      <div style="font-size:11px;color:#888;margin-top:4px;line-height:1.8">${profile.address || ''}<br/>${profile.postal_code && profile.city ? profile.postal_code + ' ' + profile.city : ''}</div>
    </div>
    <div style="width:48%;padding:16px;background:#f8f9fa;border-radius:8px;border-left:4px solid ${accentColor}">
      <div style="font-size:9px;font-weight:700;color:${accentColor};text-transform:uppercase;letter-spacing:2px;margin-bottom:10px">${labels.billedToLabel}</div>
      <div style="font-size:15px;font-weight:700;color:#1a1a1a">${clientName}</div>
      <div style="font-size:11px;color:#888;margin-top:4px;line-height:1.8">${clientAddress}${invoice.client?.email ? '<br/>' + invoice.client.email : ''}</div>
    </div>
  </div>
  <!-- Table -->
  <table style="width:100%;border-collapse:collapse;margin-bottom:24px;border-radius:8px;overflow:hidden">
    <thead>
      <tr style="background:${darkBg}">
        <th style="padding:12px 16px;font-size:10px;font-weight:700;color:rgba(255,255,255,0.7);text-transform:uppercase;letter-spacing:1px;text-align:left">Description</th>
        <th style="padding:12px 8px;font-size:10px;font-weight:700;color:rgba(255,255,255,0.7);text-transform:uppercase;letter-spacing:1px;text-align:center">Qté</th>
        <th style="padding:12px 8px;font-size:10px;font-weight:700;color:rgba(255,255,255,0.7);text-transform:uppercase;letter-spacing:1px;text-align:right">P.U. HT</th>
        <th style="padding:12px 8px;font-size:10px;font-weight:700;color:rgba(255,255,255,0.7);text-transform:uppercase;letter-spacing:1px;text-align:center">TVA</th>
        <th style="padding:12px 16px;font-size:10px;font-weight:700;color:rgba(255,255,255,0.7);text-transform:uppercase;letter-spacing:1px;text-align:right">Total HT</th>
      </tr>
    </thead>
    <tbody>${itemsHtml}</tbody>
  </table>
  <!-- Totaux -->
  <div style="display:flex;justify-content:flex-end;margin-bottom:32px">
    <div style="width:280px">
      <div style="display:flex;justify-content:space-between;padding:8px 0;font-size:12px;color:#374151;border-bottom:1px solid #e5e7eb"><span>Sous-total HT</span><span>${formatCurrency(invoice.subtotal)}</span></div>
      <div style="display:flex;justify-content:space-between;padding:8px 0;font-size:12px;color:#374151;border-bottom:1px solid #e5e7eb"><span>TVA</span><span>${formatCurrency(invoice.vat_amount)}</span></div>
      <div style="display:flex;justify-content:space-between;align-items:center;padding:16px;background:${darkBg};border-radius:8px;margin-top:12px">
        <span style="font-size:14px;font-weight:700;color:#fff">${labels.totalLabel}</span>
        <span style="font-size:22px;font-weight:800;color:${accentColor}">${formatCurrency(invoice.total)}</span>
      </div>
    </div>
  </div>
  ${invoice.notes ? `<div style="background:#f8f9fa;border-left:4px solid ${accentColor};padding:14px 18px;border-radius:0 8px 8px 0;margin-bottom:24px;font-size:12px;color:#374151;line-height:1.6">${invoice.notes}</div>` : ''}
  ${invoice.payment_link ? stripePaymentButtonHtml(invoice.payment_link, invoice.total) : ''}
  ${labels.showSignatureBlock ? signatureBlockHtml(accentColor) : ''}
  <div style="border-top:1px solid #e5e7eb;padding-top:14px;margin-top:24px;font-size:10px;color:#4b5563;text-align:center;line-height:1.7">${legalMentions}</div>
</div>
</body></html>`;
}

// ─── Template 4 : Custom (généré par IA depuis PDF uploadé) ──────────────────
function injectCustomTemplate(html: string, invoice: Invoice, profile: Profile): string {
  const { clientName, clientAddress, legalMentions } = buildInvoiceData(invoice, profile);

  const companyAddress = [
    profile.address,
    profile.postal_code && profile.city ? `${profile.postal_code} ${profile.city}` : profile.city,
    profile.phone,
  ].filter(Boolean).join(', ');

  const itemsTableHtml = `
    <table style="width:100%;border-collapse:collapse;margin:16px 0">
      <thead><tr>
        <th style="padding:8px;text-align:left;border-bottom:2px solid #ddd;font-size:12px">Description</th>
        <th style="padding:8px;text-align:center;border-bottom:2px solid #ddd;font-size:12px">Qté</th>
        <th style="padding:8px;text-align:right;border-bottom:2px solid #ddd;font-size:12px">P.U. HT</th>
        <th style="padding:8px;text-align:center;border-bottom:2px solid #ddd;font-size:12px">TVA</th>
        <th style="padding:8px;text-align:right;border-bottom:2px solid #ddd;font-size:12px">Total HT</th>
      </tr></thead>
      <tbody>
        ${invoice.items.map((item) => `
        <tr>
          <td style="padding:8px;border-bottom:1px solid #eee;font-size:12px">${item.description}</td>
          <td style="padding:8px;text-align:center;border-bottom:1px solid #eee;font-size:12px">${item.quantity}</td>
          <td style="padding:8px;text-align:right;border-bottom:1px solid #eee;font-size:12px">${formatCurrency(item.unit_price)}</td>
          <td style="padding:8px;text-align:center;border-bottom:1px solid #eee;font-size:12px">${item.vat_rate}%</td>
          <td style="padding:8px;text-align:right;border-bottom:1px solid #eee;font-size:12px;font-weight:600">${formatCurrency(item.total)}</td>
        </tr>`).join('')}
      </tbody>
    </table>`;

  return html
    .replace(/\{\{COMPANY_NAME\}\}/g, profile.company_name || '')
    .replace(/\{\{COMPANY_ADDRESS\}\}/g, companyAddress)
    .replace(/\{\{SIRET\}\}/g, profile.siret || '')
    .replace(/\{\{INVOICE_NUMBER\}\}/g, invoice.number)
    .replace(/\{\{INVOICE_DATE\}\}/g, formatDate(invoice.issue_date))
    .replace(/\{\{DUE_DATE\}\}/g, invoice.due_date ? formatDate(invoice.due_date) : '')
    .replace(/\{\{CLIENT_NAME\}\}/g, clientName)
    .replace(/\{\{CLIENT_ADDRESS\}\}/g, clientAddress)
    .replace(/\{\{ITEMS_TABLE\}\}/g, itemsTableHtml)
    .replace(/\{\{SUBTOTAL\}\}/g, formatCurrency(invoice.subtotal))
    .replace(/\{\{VAT_AMOUNT\}\}/g, formatCurrency(invoice.vat_amount))
    .replace(/\{\{TOTAL\}\}/g, formatCurrency(invoice.total))
    .replace(/\{\{NOTES\}\}/g, invoice.notes || '')
    .replace(/\{\{LEGAL_MENTIONS\}\}/g, legalMentions);
}

// ─── Bouton paiement Stripe (Pro) ─────────────────────────────────────────────
function stripePaymentButtonHtml(paymentLink: string, total: number): string {
  return `
<div style="text-align:center;margin:28px 0 16px">
  <a href="${paymentLink}" style="background:#635BFF;color:#fff;padding:14px 32px;border-radius:8px;font-weight:700;font-size:14px;text-decoration:none;display:inline-block;letter-spacing:0.3px">
    💳 Payer maintenant — ${formatCurrency(total)}
  </a>
  <div style="font-size:10px;color:#9ca3af;margin-top:8px">Paiement sécurisé via Stripe</div>
</div>`;
}

// ─── Watermark plan gratuit ───────────────────────────────────────────────────
function addFreeWatermark(html: string): string {
  const watermark = `
<div style="position:fixed;bottom:24px;right:24px;background:rgba(0,0,0,0.06);border:1px solid rgba(0,0,0,0.1);border-radius:8px;padding:6px 12px;font-size:10px;color:#999;font-family:Arial,sans-serif;z-index:9999">
  Généré avec <strong style="color:#1D9E75">Factur'IA</strong> — Plan Gratuit
</div>`;
  return html.replace('</body>', watermark + '</body>');
}

// ─── Résolution du logo (file:// → base64 data URI) ──────────────────────────
async function resolveLogoUri(uri?: string): Promise<string | undefined> {
  if (!uri) return undefined;
  if (uri.startsWith('http://') || uri.startsWith('https://') || uri.startsWith('data:')) {
    return uri;
  }
  try {
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const ext = uri.split('.').pop()?.toLowerCase() || 'jpeg';
    const mime =
      ext === 'png' ? 'image/png'
      : ext === 'gif' ? 'image/gif'
      : ext === 'webp' ? 'image/webp'
      : 'image/jpeg';
    return `data:${mime};base64,${base64}`;
  } catch {
    return uri;
  }
}

// ─── Routeur de templates ─────────────────────────────────────────────────────
export async function generateInvoiceHtml(invoice: Invoice, profile: Profile): Promise<string> {
  const resolvedLogoUrl = await resolveLogoUri(profile.logo_url);
  const p = resolvedLogoUrl !== profile.logo_url
    ? { ...profile, logo_url: resolvedLogoUrl }
    : profile;

  let html: string;
  if (p.template_id === 4 && p.custom_template_html) {
    html = injectCustomTemplate(p.custom_template_html, invoice, p);
  } else {
    switch (p.template_id) {
      case 2: html = templateClassique(invoice, p); break;
      case 3: html = templateModerne(invoice, p); break;
      default: html = templateMinimaliste(invoice, p); break;
    }
  }
  if (p.subscription_tier === 'free') {
    html = addFreeWatermark(html);
  }
  return html;
}

// ─── Mentions légales selon statut et type de document ───────────────────────
function getLegalMention(legalStatus: string, siret?: string, documentType?: string): string {
  const siretMention = siret ? ` • SIRET ${siret}` : '';
  const base = `Document généré par Factur'IA${siretMention}`;

  if (documentType === 'quote') {
    return `${base} • Devis valable 30 jours à compter de sa date d'émission. Pour acceptation, retourner signé avec la mention "Bon pour accord". Conditions générales de vente disponibles sur demande.`;
  }
  if (documentType === 'credit_note') {
    return `${base} • Avoir émis en annulation ou correction partielle d'une facture précédente. Ce document vaut crédit auprès de notre établissement.`;
  }

  switch (legalStatus) {
    case 'auto-entrepreneur':
      return `${base} • Auto-entrepreneur • TVA non applicable, article 293 B du CGI • Pénalités de retard : 3x le taux légal • Pas d'escompte pour paiement anticipé`;
    case 'eurl':
    case 'sarl':
      return `${base} • En cas de retard de paiement, pénalités au taux BCE + 10 points • Indemnité forfaitaire pour frais de recouvrement : 40€`;
    default:
      return `${base} • En cas de retard de paiement, pénalités au taux légal en vigueur`;
  }
}

// ─── Génération et partage du PDF ────────────────────────────────────────────
export async function generateAndSharePdf(invoice: Invoice, profile: Profile): Promise<string> {
  const html = await generateInvoiceHtml(invoice, profile);

  const { uri } = await Print.printToFileAsync({
    html,
    base64: false,
  });

  const pdfPath = `${FileSystem.documentDirectory}${invoice.number}.pdf`;
  await FileSystem.moveAsync({ from: uri, to: pdfPath });

  return pdfPath;
}

export async function sharePdf(pdfUri: string): Promise<void> {
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) throw new Error("Le partage n'est pas disponible sur cet appareil");
  await Sharing.shareAsync(pdfUri, {
    mimeType: 'application/pdf',
    dialogTitle: 'Partager le document',
  });
}

// ─── Génération du PDF en base64 (pour email) ────────────────────────────────
export async function generatePdfBase64(invoice: Invoice, profile: Profile): Promise<string> {
  const html = await generateInvoiceHtml(invoice, profile);
  const { base64 } = await Print.printToFileAsync({ html, base64: true });
  return base64 || '';
}

// ─── Génération PDF Factur-X (PDF/A-3b + XML CII embarqué) ───────────────────
/**
 * Génère un vrai PDF Factur-X : le PDF lisible par les humains
 * avec le XML CII (EN 16931) embarqué — lisible par les machines.
 * Conforme à la réglementation e-invoicing française 2026.
 */
export async function generateAndShareFacturXPdf(
  invoice: Invoice,
  profile: Profile
): Promise<void> {
  // 1. Générer le HTML → PDF base64 (la partie "visuelle")
  const html = await generateInvoiceHtml(invoice, profile);
  const { base64: pdfBase64 } = await Print.printToFileAsync({ html, base64: true });
  if (!pdfBase64) throw new Error('Impossible de générer le PDF');

  // 2. Générer le XML Factur-X CII (la partie "machine")
  const xmlContent = generateFacturXml(invoice, profile);

  // 3. Envoyer les deux au backend pour fusion PDF/A-3 + XMP
  const { pdfBase64: facturXBase64 } = await embedFacturX({
    pdfBase64,
    xmlContent,
    invoiceNumber: invoice.number,
    documentType: invoice.document_type,
  });

  // 4. Écrire le fichier final et partager
  const filename = `${invoice.number.replace(/[^A-Z0-9-]/gi, '_')}_facturx.pdf`;
  const pdfPath = `${FileSystem.documentDirectory}${filename}`;
  await FileSystem.writeAsStringAsync(pdfPath, facturXBase64, {
    encoding: FileSystem.EncodingType.Base64,
  });
  await Sharing.shareAsync(pdfPath, {
    mimeType: 'application/pdf',
    dialogTitle: `Factur-X — ${invoice.number}`,
    UTI: 'com.adobe.pdf',
  });
}

// ─── HTML d'email ─────────────────────────────────────────────────────────────
export function generateEmailHtml(invoice: Invoice, profile: Profile): string {
  const accentColor = profile.accent_color || '#1D9E75';
  const clientName = invoice.client?.name || invoice.client_name_override || 'Client';
  const docLabel = getDocLabel(invoice);

  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"/></head>
<body style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 32px; background: #f9fafb;">
  <div style="background: white; border-radius: 12px; padding: 32px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
    <h1 style="color: ${accentColor}; font-size: 24px; margin-bottom: 8px;">${profile.company_name}</h1>
    <p style="color: #6b7280; margin-bottom: 24px;">Bonjour ${clientName},</p>
    <p style="color: #374151; line-height: 1.7; margin-bottom: 16px;">
      Veuillez trouver ci-joint votre ${docLabel.toLowerCase()} <strong>${invoice.number}</strong>
      d'un montant de <strong>${new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(invoice.total)}</strong>.
    </p>
    ${invoice.due_date ? `<p style="color: #374151;">Date d'échéance : <strong>${new Date(invoice.due_date).toLocaleDateString('fr-FR')}</strong></p>` : ''}
    <div style="background: #f3f4f6; border-radius: 8px; padding: 16px; margin: 24px 0;">
      <p style="color: #6b7280; font-size: 13px; margin: 0;">
        Pour toute question, n'hésitez pas à nous contacter.
      </p>
    </div>
    <p style="color: #374151; margin-bottom: 8px;">Cordialement,</p>
    <p style="color: ${accentColor}; font-weight: 700;">${profile.company_name}</p>
  </div>
  <p style="color: #9ca3af; font-size: 11px; text-align: center; margin-top: 16px;">
    Document généré avec Factur'IA — Tu parles, on facture.
  </p>
</body>
</html>`;
}
