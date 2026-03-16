import { create } from 'zustand';
import { supabase } from '../lib/supabase';
import { Client, Invoice, InvoiceFormData, InvoiceStatus, DashboardStats } from '../types';
// Génère un UUID simple sans dépendance
function generateId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

interface DataState {
  clients: Client[];
  invoices: Invoice[];
  loading: boolean;
  stats: DashboardStats | null;

  // Client actions
  fetchClients: () => Promise<void>;
  createClient: (data: Omit<Client, 'id' | 'user_id' | 'created_at' | 'updated_at'>) => Promise<Client>;
  updateClient: (id: string, data: Partial<Client>) => Promise<void>;
  deleteClient: (id: string) => Promise<void>;

  // Invoice actions
  fetchInvoices: () => Promise<void>;
  createInvoice: (data: InvoiceFormData, profile: any) => Promise<Invoice>;
  updateInvoice: (id: string, data: Partial<Invoice>) => Promise<void>;
  updateInvoiceStatus: (id: string, status: InvoiceStatus) => Promise<void>;
  deleteInvoice: (id: string) => Promise<void>;
  duplicateInvoice: (id: string, profile: any) => Promise<Invoice>;
  getNextInvoiceNumber: (prefix: string, count: number) => string;

  // Stats
  computeStats: () => void;
  clearData: () => void;
}

export const useDataStore = create<DataState>((set, get) => ({
  clients: [],
  invoices: [],
  loading: false,
  stats: null,

  clearData: () => set({ clients: [], invoices: [], stats: null }),

  // ── Clients ────────────────────────────────────────────────────────────────
  fetchClients: async () => {
    const { data, error } = await supabase
      .from('clients')
      .select('*')
      .order('name');

    if (error) { console.error('[dataStore] fetchClients:', error); return; }
    set({ clients: data || [] });
  },

  createClient: async (clientData) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Non authentifié');

    const { data, error } = await supabase
      .from('clients')
      .insert({ ...clientData, user_id: user.id })
      .select()
      .single();

    if (error) throw error;
    set((s) => ({ clients: [...s.clients, data].sort((a, b) => a.name.localeCompare(b.name)) }));
    return data;
  },

  updateClient: async (id, updates) => {
    const { data, error } = await supabase
      .from('clients')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    set((s) => ({ clients: s.clients.map((c) => (c.id === id ? data : c)) }));
  },

  deleteClient: async (id) => {
    const { error } = await supabase.from('clients').delete().eq('id', id);
    if (error) throw error;
    set((s) => ({ clients: s.clients.filter((c) => c.id !== id) }));
  },

  // ── Factures ───────────────────────────────────────────────────────────────
  fetchInvoices: async () => {
    const { data, error } = await supabase
      .from('invoices')
      .select('*, client:clients(*)')
      .order('created_at', { ascending: false });

    if (error) { console.error('[dataStore] fetchInvoices:', error); return; }
    const invoices = data || [];
    set({ invoices });
    get().computeStats();
  },

  getNextInvoiceNumber: (prefix, count) => {
    const year = new Date().getFullYear();
    const num = String(count + 1).padStart(3, '0');
    return `${prefix}-${year}-${num}`;
  },

  createInvoice: async (formData, profile) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Non authentifié');

    // Calculer les totaux
    const items = formData.items.map((item) => ({
      ...item,
      id: generateId(),
      total: item.quantity * item.unit_price,
    }));

    const subtotal = items.reduce((sum, item) => sum + item.total, 0);
    const vatAmount = items.reduce(
      (sum, item) => sum + item.total * (item.vat_rate / 100),
      0
    );
    const total = subtotal + vatAmount;

    const docType = formData.document_type || 'invoice';
    const prefix =
      docType === 'quote' ? 'DEVIS'
      : docType === 'credit_note' ? 'AVOIR'
      : (profile.invoice_prefix || 'FACT');

    const invoiceNumber = get().getNextInvoiceNumber(
      prefix,
      profile.invoice_count || 0
    );

    const invoiceData = {
      user_id: user.id,
      client_id: formData.client_id || null,
      client_name_override: formData.client_name_override || null,
      number: invoiceNumber,
      document_type: docType,
      status: 'draft' as InvoiceStatus,
      issue_date: formData.issue_date,
      due_date: formData.due_date || null,
      items,
      subtotal,
      vat_amount: vatAmount,
      total,
      notes: formData.notes || null,
      linked_invoice_id: formData.linked_invoice_id || null,
    };

    const { data, error } = await supabase
      .from('invoices')
      .insert(invoiceData)
      .select('*, client:clients(*)')
      .single();

    if (error) throw error;

    // Incrémenter le compteur de factures dans le profil
    await supabase
      .from('profiles')
      .update({ invoice_count: (profile.invoice_count || 0) + 1 })
      .eq('id', user.id);

    set((s) => ({ invoices: [data, ...s.invoices] }));
    get().computeStats();
    return data;
  },

  updateInvoice: async (id, updates) => {
    // Recalculer les totaux si items changent
    let computedUpdates = { ...updates, updated_at: new Date().toISOString() };
    if (updates.items) {
      const items = updates.items.map((item) => ({
        ...item,
        total: item.quantity * item.unit_price,
      }));
      const subtotal = items.reduce((sum, item) => sum + item.total, 0);
      const vatAmount = items.reduce(
        (sum, item) => sum + item.total * (item.vat_rate / 100),
        0
      );
      computedUpdates = {
        ...computedUpdates,
        items,
        subtotal,
        vat_amount: vatAmount,
        total: subtotal + vatAmount,
      };
    }

    const { data, error } = await supabase
      .from('invoices')
      .update(computedUpdates)
      .eq('id', id)
      .select('*, client:clients(*)')
      .single();

    if (error) throw error;
    set((s) => ({ invoices: s.invoices.map((inv) => (inv.id === id ? data : inv)) }));
    get().computeStats();
  },

  updateInvoiceStatus: async (id, status) => {
    const updates: Partial<Invoice> = {
      status,
      updated_at: new Date().toISOString(),
    };
    if (status === 'paid') updates.paid_at = new Date().toISOString();
    if (status === 'sent') updates.sent_at = new Date().toISOString();

    const { data, error } = await supabase
      .from('invoices')
      .update(updates)
      .eq('id', id)
      .select('*, client:clients(*)')
      .single();

    if (error) throw error;
    set((s) => ({ invoices: s.invoices.map((inv) => (inv.id === id ? data : inv)) }));
    get().computeStats();
  },

  deleteInvoice: async (id) => {
    const { error } = await supabase.from('invoices').delete().eq('id', id);
    if (error) throw error;
    set((s) => ({ invoices: s.invoices.filter((inv) => inv.id !== id) }));
    get().computeStats();
  },

  duplicateInvoice: async (id, profile) => {
    const { invoices } = get();
    const original = invoices.find((inv) => inv.id === id);
    if (!original) throw new Error('Facture introuvable');

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Non authentifié');

    const today = new Date().toISOString().split('T')[0];
    const due = new Date();
    due.setDate(due.getDate() + 30);

    const origDocType = original.document_type || 'invoice';
    const dupPrefix =
      origDocType === 'quote' ? 'DEVIS'
      : origDocType === 'credit_note' ? 'AVOIR'
      : (profile.invoice_prefix || 'FACT');

    const { data, error } = await supabase
      .from('invoices')
      .insert({
        user_id: user.id,
        client_id: original.client_id || null,
        client_name_override: original.client_name_override || null,
        number: get().getNextInvoiceNumber(dupPrefix, profile.invoice_count || 0),
        document_type: origDocType,
        status: 'draft' as InvoiceStatus,
        issue_date: today,
        due_date: due.toISOString().split('T')[0],
        items: original.items,
        subtotal: original.subtotal,
        vat_amount: original.vat_amount,
        total: original.total,
        notes: original.notes || null,
      })
      .select('*, client:clients(*)')
      .single();

    if (error) throw error;

    await supabase
      .from('profiles')
      .update({ invoice_count: (profile.invoice_count || 0) + 1 })
      .eq('id', user.id);

    set((s) => ({ invoices: [data, ...s.invoices] }));
    get().computeStats();
    return data;
  },

  // ── Stats ──────────────────────────────────────────────────────────────────
  computeStats: () => {
    const { invoices } = get();
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const thisMonthInvoices = invoices.filter(
      (inv) => new Date(inv.created_at) >= startOfMonth
    );

    const paid = invoices.filter((inv) => inv.status === 'paid');
    const pending = invoices.filter((inv) => inv.status === 'sent');
    const overdue = invoices.filter(
      (inv) =>
        inv.status === 'sent' &&
        inv.due_date &&
        new Date(inv.due_date) < now
    );

    const mrr = thisMonthInvoices
      .filter((inv) => inv.status === 'paid')
      .reduce((sum, inv) => sum + inv.total, 0);

    const totalRevenue = paid.reduce((sum, inv) => sum + inv.total, 0);
    const pendingRevenue = pending.reduce((sum, inv) => sum + inv.total, 0);

    set({
      stats: {
        mrr,
        pendingCount: pending.length,
        paidCount: paid.length,
        overdueCount: overdue.length,
        totalRevenue,
        pendingRevenue,
      },
    });
  },
}));
