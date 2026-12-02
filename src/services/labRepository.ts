import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  AppSettings,
  FinancialRecord,
  Formula,
  FormulaVersion,
  InventoryTransaction,
  Material,
  PriceHistory,
  ProductionBatch,
  Supplier,
} from '../types/models';
import {
  createEmptyDataset,
  createInitialDemoDataset,
  DEMO_OWNER_ID,
  DEMO_RECORD_IDS,
  type LabDataset,
} from './demoData';
import { db, handleFirestoreError, OperationType } from './firebase';

const LOCAL_STORAGE_KEY = 'ab_fertilizer_lab_demo_dataset_v1';
const DEMO_PURGED_FLAG_KEY = 'ab_fertilizer_lab_demo_purged_v1';

function clip(val: string | undefined | null, max: number): string {
  const s = (val ?? '').toString().trim();
  return s.length > max ? s.slice(0, max) : s;
}

function sanitizeId(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}

function toIsoString(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function normalizeDocDates<T>(data: Record<string, unknown>): T {
  const copy = { ...data };
  if ('createdAt' in copy) copy.createdAt = toIsoString(copy.createdAt);
  if ('updatedAt' in copy) copy.updatedAt = toIsoString(copy.updatedAt);
  return copy as T;
}

// ---------- Local Demo Mode Persistence ----------

function stripDemoRecords(dataset: LabDataset): LabDataset {
  const isNonDemo = (item: { id: string; isDemo?: boolean }) =>
    !item.isDemo && !DEMO_RECORD_IDS.has(item.id);
  return {
    ...dataset,
    materials: dataset.materials.filter(isNonDemo),
    formulas: dataset.formulas.filter(isNonDemo),
    formulaVersions: dataset.formulaVersions.filter((v) => !DEMO_RECORD_IDS.has(v.id)),
    productions: dataset.productions.filter((p) => !DEMO_RECORD_IDS.has(p.id)),
    transactions: dataset.transactions.filter((t) => !DEMO_RECORD_IDS.has(t.id)),
    suppliers: dataset.suppliers.filter((s) => !DEMO_RECORD_IDS.has(s.id)),
    priceHistory: dataset.priceHistory.filter((ph) => !DEMO_RECORD_IDS.has(ph.id)),
    financialRecords: dataset.financialRecords.filter(isNonDemo),
  };
}

export function loadLocalDataset(): LabDataset {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      const empty = createEmptyDataset(DEMO_OWNER_ID);
      saveLocalDataset(empty);
      localStorage.setItem(DEMO_PURGED_FLAG_KEY, '1');
      return empty;
    }
    const parsed = JSON.parse(raw) as Partial<LabDataset>;
    const empty = createEmptyDataset(DEMO_OWNER_ID);
    let loaded: LabDataset = {
      materials: Array.isArray(parsed.materials) ? parsed.materials : empty.materials,
      formulas: Array.isArray(parsed.formulas) ? parsed.formulas : empty.formulas,
      formulaVersions: Array.isArray(parsed.formulaVersions) ? parsed.formulaVersions : empty.formulaVersions,
      productions: Array.isArray(parsed.productions) ? parsed.productions : empty.productions,
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : empty.transactions,
      suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : empty.suppliers,
      priceHistory: Array.isArray(parsed.priceHistory) ? parsed.priceHistory : empty.priceHistory,
      financialRecords: Array.isArray(parsed.financialRecords) ? parsed.financialRecords : empty.financialRecords,
      settings: parsed.settings ? { ...empty.settings, ...parsed.settings } : empty.settings,
    };

    if (!localStorage.getItem(DEMO_PURGED_FLAG_KEY)) {
      loaded = stripDemoRecords(loaded);
      saveLocalDataset(loaded);
      localStorage.setItem(DEMO_PURGED_FLAG_KEY, '1');
    }

    return loaded;
  } catch {
    const empty = createEmptyDataset(DEMO_OWNER_ID);
    saveLocalDataset(empty);
    return empty;
  }
}

export function saveLocalDataset(dataset: LabDataset): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(dataset));
  } catch (err) {
    console.error('Failed to save local dataset:', err);
  }
}

export function clearLocalDataset(currentSettings?: Partial<AppSettings>): LabDataset {
  const empty = createEmptyDataset(DEMO_OWNER_ID, currentSettings);
  saveLocalDataset(empty);
  try {
    localStorage.setItem(DEMO_PURGED_FLAG_KEY, '1');
  } catch {
    // ignore storage quota/availability errors
  }
  return empty;
}

export function resetLocalDataset(): LabDataset {
  const fresh = createInitialDemoDataset(DEMO_OWNER_ID);
  saveLocalDataset(fresh);
  return fresh;
}

// ---------- Sanitized Firestore Payload Builders (Synced with firebase-blueprint.json) ----------

function buildMaterialCreatePayload(m: Material, ownerId: string) {
  return {
    id: sanitizeId(m.id),
    ownerId,
    nameTh: clip(m.nameTh, 160) || 'วัตถุดิบใหม่',
    nameEn: clip(m.nameEn, 160),
    chemicalFormula: clip(m.chemicalFormula, 120),
    category: m.category,
    grade: clip(m.grade, 120),
    purityPercent: m.purityPercent === null || m.purityPercent === undefined ? null : Math.min(100, Math.max(0, Number(m.purityPercent))),
    nutrientBasis: m.nutrientBasis,
    nutrients: m.nutrients || {},
    nutrientsAdjustedForPurity: Boolean(m.nutrientsAdjustedForPurity),
    nutrientSource: clip(m.nutrientSource, 300),
    pricePerKg: Math.max(0, Number(m.pricePerKg) || 0),
    sellingPricePerKg:
      m.sellingPricePerKg === null || m.sellingPricePerKg === undefined
        ? null
        : Math.min(10000000, Math.max(0, Number(m.sellingPricePerKg) || 0)),
    purchaseUnit: m.purchaseUnit,
    stockGrams: Math.max(0, Number(m.stockGrams) || 0),
    minStockGrams: Math.max(0, Number(m.minStockGrams) || 0),
    supplierId: clip(m.supplierId, 128),
    supplierName: clip(m.supplierName, 160),
    expiryDate: clip(m.expiryDate, 40),
    compatibilityGroup: m.compatibilityGroup,
    maxSolubilityGPerL:
      m.maxSolubilityGPerL === null || m.maxSolubilityGPerL === undefined
        ? null
        : Math.max(0, Number(m.maxSolubilityGPerL)),
    notes: clip(m.notes, 1000),
    isDemo: Boolean(m.isDemo),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildFormulaCreatePayload(f: Formula, ownerId: string) {
  return {
    id: sanitizeId(f.id),
    ownerId,
    code: clip(f.code, 40) || 'AB-001',
    name: clip(f.name, 180) || 'สูตรใหม่',
    description: clip(f.description, 1000),
    notes: clip(f.notes, 1000),
    status: f.status,
    currentVersion: Math.max(1, Number(f.currentVersion) || 1),
    itemsA: (f.itemsA || []).slice(0, 50),
    itemsB: (f.itemsB || []).slice(0, 50),
    defaultLaborCost: Math.max(0, Number(f.defaultLaborCost) || 0),
    defaultPackagingCost: Math.max(0, Number(f.defaultPackagingCost) || 0),
    defaultOtherCost: Math.max(0, Number(f.defaultOtherCost) || 0),
    sellingPricePerSet:
      f.sellingPricePerSet === null || f.sellingPricePerSet === undefined
        ? null
        : Math.min(100000000, Math.max(0, Number(f.sellingPricePerSet) || 0)),
    isDemo: Boolean(f.isDemo),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildFormulaVersionPayload(v: FormulaVersion, ownerId: string) {
  return {
    id: sanitizeId(v.id),
    ownerId,
    formulaId: sanitizeId(v.formulaId),
    formulaCode: clip(v.formulaCode, 40) || 'AB-001',
    formulaName: clip(v.formulaName, 180) || 'สูตร',
    versionNumber: Math.max(1, Number(v.versionNumber) || 1),
    changeNote: clip(v.changeNote, 500),
    itemsA: (v.itemsA || []).slice(0, 50),
    itemsB: (v.itemsB || []).slice(0, 50),
    totalWeightAGrams: Math.max(0, Number(v.totalWeightAGrams) || 0),
    totalWeightBGrams: Math.max(0, Number(v.totalWeightBGrams) || 0),
    estimatedMaterialCost: Math.max(0, Number(v.estimatedMaterialCost) || 0),
    createdAt: serverTimestamp(),
  };
}

function buildProductionCreatePayload(p: ProductionBatch, ownerId: string) {
  return {
    id: sanitizeId(p.id),
    ownerId,
    batchNumber: clip(p.batchNumber, 64) || `BATCH-${Date.now()}`,
    productionDate: clip(p.productionDate, 40) || new Date().toISOString(),
    formulaId: sanitizeId(p.formulaId),
    formulaCode: clip(p.formulaCode, 40) || 'AB',
    formulaName: clip(p.formulaName, 180) || 'สูตรปุ๋ย',
    formulaVersion: Math.max(1, Number(p.formulaVersion) || 1),
    plannedWeightAGrams: Math.max(0, Number(p.plannedWeightAGrams) || 0),
    plannedWeightBGrams: Math.max(0, Number(p.plannedWeightBGrams) || 0),
    actualWeightAGrams: Math.max(0, Number(p.actualWeightAGrams) || 0),
    actualWeightBGrams: Math.max(0, Number(p.actualWeightBGrams) || 0),
    scaleFactorA: Math.max(0, Number(p.scaleFactorA) || 0),
    scaleFactorB: Math.max(0, Number(p.scaleFactorB) || 0),
    itemsA: (p.itemsA || []).slice(0, 50),
    itemsB: (p.itemsB || []).slice(0, 50),
    materialCostA: Math.max(0, Number(p.materialCostA) || 0),
    materialCostB: Math.max(0, Number(p.materialCostB) || 0),
    laborCost: Math.max(0, Number(p.laborCost) || 0),
    packagingCost: Math.max(0, Number(p.packagingCost) || 0),
    otherCost: Math.max(0, Number(p.otherCost) || 0),
    totalCost: Math.max(0, Number(p.totalCost) || 0),
    costPerKg: Math.max(0, Number(p.costPerKg) || 0),
    producerName: clip(p.producerName, 120),
    notes: clip(p.notes, 1000),
    status: p.status,
    stockDeducted: Boolean(p.stockDeducted),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildTransactionPayload(t: InventoryTransaction, ownerId: string) {
  return {
    id: sanitizeId(t.id),
    ownerId,
    materialId: sanitizeId(t.materialId),
    materialName: clip(t.materialName, 160) || 'วัตถุดิบ',
    type: t.type,
    quantityGrams: Number(t.quantityGrams) || 0,
    balanceBeforeGrams: Math.max(0, Number(t.balanceBeforeGrams) || 0),
    balanceAfterGrams: Math.max(0, Number(t.balanceAfterGrams) || 0),
    unitCostPerKg: Math.max(0, Number(t.unitCostPerKg) || 0),
    referenceId: clip(t.referenceId, 128),
    notes: clip(t.notes, 500),
    createdAt: serverTimestamp(),
  };
}

function buildSupplierPayload(s: Supplier, ownerId: string) {
  return {
    id: sanitizeId(s.id),
    ownerId,
    name: clip(s.name, 160) || 'ผู้จำหน่าย',
    contactName: clip(s.contactName, 120),
    phone: clip(s.phone, 40),
    email: clip(s.email, 160),
    notes: clip(s.notes, 500),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildPriceHistoryPayload(ph: PriceHistory, ownerId: string) {
  return {
    id: sanitizeId(ph.id),
    ownerId,
    materialId: sanitizeId(ph.materialId),
    materialName: clip(ph.materialName, 160) || 'วัตถุดิบ',
    oldPricePerKg: Math.max(0, Number(ph.oldPricePerKg) || 0),
    newPricePerKg: Math.max(0, Number(ph.newPricePerKg) || 0),
    effectiveDate: clip(ph.effectiveDate, 40) || new Date().toISOString(),
    notes: clip(ph.notes, 500),
    createdAt: serverTimestamp(),
  };
}

function buildSettingsPayload(s: AppSettings, ownerId: string) {
  return {
    id: sanitizeId(ownerId),
    ownerId,
    systemName: clip(s.systemName, 120) || 'AB Fertilizer Lab',
    currency: clip(s.currency, 10) || 'THB',
    defaultUnit: s.defaultUnit === 'kg' ? 'kg' : 'g',
    decimalPlaces: Math.min(6, Math.max(0, Math.round(Number(s.decimalPlaces) || 2))),
    lowStockThresholdGrams: Math.max(0, Number(s.lowStockThresholdGrams) || 0),
    darkMode: Boolean(s.darkMode),
    updatedAt: serverTimestamp(),
  };
}

function buildFinancialRecordPayload(fr: FinancialRecord, ownerId: string) {
  return {
    id: sanitizeId(fr.id),
    ownerId,
    type: fr.type === 'income' ? 'income' : 'expense',
    category: fr.category,
    title: clip(fr.title, 180) || 'รายการการเงิน',
    transactionDate: clip(fr.transactionDate, 40) || new Date().toISOString(),
    amount: Math.min(1000000000, Math.max(0, Number(fr.amount) || 0)),
    quantity: Math.min(1000000000, Math.max(0, Number(fr.quantity) || 0)),
    quantityUnit: clip(fr.quantityUnit, 24),
    unitPrice: Math.min(100000000, Math.max(0, Number(fr.unitPrice) || 0)),
    materialId: fr.materialId ? sanitizeId(fr.materialId) : '',
    materialName: clip(fr.materialName, 160),
    formulaId: fr.formulaId ? sanitizeId(fr.formulaId) : '',
    formulaName: clip(fr.formulaName, 180),
    counterparty: clip(fr.counterparty, 160),
    paymentMethod: fr.paymentMethod || 'transfer',
    referenceNo: clip(fr.referenceNo, 64),
    stockSynced: Boolean(fr.stockSynced),
    notes: clip(fr.notes, 1000),
    isDemo: Boolean(fr.isDemo),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

// ---------- Firestore Live Subscriptions ----------

export function subscribeOwnerCollections(
  ownerId: string,
  callbacks: {
    onMaterials: (items: Material[]) => void;
    onFormulas: (items: Formula[]) => void;
    onFormulaVersions: (items: FormulaVersion[]) => void;
    onProductions: (items: ProductionBatch[]) => void;
    onTransactions: (items: InventoryTransaction[]) => void;
    onSuppliers: (items: Supplier[]) => void;
    onPriceHistory: (items: PriceHistory[]) => void;
    onFinancialRecords: (items: FinancialRecord[]) => void;
    onSettings: (settings: AppSettings | null) => void;
    onError: (err: Error) => void;
  }
): Unsubscribe {
  if (!db) return () => {};

  const unsubs: Unsubscribe[] = [];

  const subList = <T,>(
    colName: string,
    cb: (items: T[]) => void
  ) => {
    const q = query(collection(db!, colName), where('ownerId', '==', ownerId));
    const u = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => normalizeDocDates<T>(d.data() as Record<string, unknown>));
        cb(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, colName);
        } catch (wrapped) {
          callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
    unsubs.push(u);
  };

  subList<Material>('materials', callbacks.onMaterials);
  subList<Formula>('formulas', callbacks.onFormulas);
  subList<FormulaVersion>('formula_versions', callbacks.onFormulaVersions);
  subList<ProductionBatch>('productions', callbacks.onProductions);
  subList<InventoryTransaction>('inventory_transactions', callbacks.onTransactions);
  subList<Supplier>('suppliers', callbacks.onSuppliers);
  subList<PriceHistory>('price_history', callbacks.onPriceHistory);
  subList<FinancialRecord>('financial_records', callbacks.onFinancialRecords);

  const settingsRef = doc(db, 'settings', sanitizeId(ownerId));
  unsubs.push(
    onSnapshot(
      settingsRef,
      (snap) => {
        if (snap.exists()) {
          callbacks.onSettings(normalizeDocDates(snap.data()) as AppSettings);
        } else {
          callbacks.onSettings(null);
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, `settings/${ownerId}`);
        } catch (wrapped) {
          callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}

// ---------- Firestore CRUD Operations ----------

export const firestoreApi = {
  async upsertMaterial(m: Material, ownerId: string, isNew: boolean) {
    if (!db) return;
    const id = sanitizeId(m.id);
    const ref = doc(db, 'materials', id);
    try {
      if (isNew) {
        await setDoc(ref, buildMaterialCreatePayload({ ...m, id }, ownerId));
      } else {
        const payload = buildMaterialCreatePayload({ ...m, id }, ownerId);
        const { id: _id, ownerId: _ownerId, createdAt: _c, ...updateFields } = payload;
        void _id;
        void _ownerId;
        void _c;
        await updateDoc(ref, updateFields);
      }
    } catch (err) {
      handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `materials/${id}`);
    }
  },

  async updateMaterialStock(materialId: string, stockGrams: number, pricePerKg?: number) {
    if (!db) return;
    const id = sanitizeId(materialId);
    try {
      const updates: Record<string, unknown> = {
        stockGrams: Math.max(0, stockGrams),
        updatedAt: serverTimestamp(),
      };
      if (pricePerKg !== undefined && pricePerKg >= 0) {
        updates.pricePerKg = pricePerKg;
      }
      await updateDoc(doc(db, 'materials', id), updates);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `materials/${id}`);
    }
  },

  async updateMaterialSellingPrice(materialId: string, sellingPricePerKg: number | null) {
    if (!db) return;
    const id = sanitizeId(materialId);
    try {
      await updateDoc(doc(db, 'materials', id), {
        sellingPricePerKg:
          sellingPricePerKg === null ? null : Math.min(10000000, Math.max(0, sellingPricePerKg)),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `materials/${id}`);
    }
  },

  async deleteMaterial(materialId: string) {
    if (!db) return;
    const id = sanitizeId(materialId);
    try {
      await deleteDoc(doc(db, 'materials', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `materials/${id}`);
    }
  },

  async upsertFormula(f: Formula, ownerId: string, isNew: boolean) {
    if (!db) return;
    const id = sanitizeId(f.id);
    const ref = doc(db, 'formulas', id);
    try {
      if (isNew) {
        await setDoc(ref, buildFormulaCreatePayload({ ...f, id }, ownerId));
      } else {
        const payload = buildFormulaCreatePayload({ ...f, id }, ownerId);
        const { id: _id, ownerId: _ownerId, createdAt: _c, ...updateFields } = payload;
        void _id;
        void _ownerId;
        void _c;
        await updateDoc(ref, updateFields);
      }
    } catch (err) {
      handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `formulas/${id}`);
    }
  },

  async updateFormulaSellingPrice(formulaId: string, sellingPricePerSet: number | null) {
    if (!db) return;
    const id = sanitizeId(formulaId);
    try {
      await updateDoc(doc(db, 'formulas', id), {
        sellingPricePerSet:
          sellingPricePerSet === null ? null : Math.min(100000000, Math.max(0, sellingPricePerSet)),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `formulas/${id}`);
    }
  },

  async deleteFormula(formulaId: string) {
    if (!db) return;
    const id = sanitizeId(formulaId);
    try {
      await deleteDoc(doc(db, 'formulas', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `formulas/${id}`);
    }
  },

  async createFormulaVersion(v: FormulaVersion, ownerId: string) {
    if (!db) return;
    const id = sanitizeId(v.id);
    try {
      await setDoc(doc(db, 'formula_versions', id), buildFormulaVersionPayload({ ...v, id }, ownerId));
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `formula_versions/${id}`);
    }
  },

  async createProduction(p: ProductionBatch, ownerId: string) {
    if (!db) return;
    const id = sanitizeId(p.id);
    try {
      await setDoc(doc(db, 'productions', id), buildProductionCreatePayload({ ...p, id }, ownerId));
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `productions/${id}`);
    }
  },

  async updateProduction(p: ProductionBatch) {
    if (!db) return;
    const id = sanitizeId(p.id);
    try {
      await updateDoc(doc(db, 'productions', id), {
        actualWeightAGrams: Math.max(0, Number(p.actualWeightAGrams) || 0),
        actualWeightBGrams: Math.max(0, Number(p.actualWeightBGrams) || 0),
        itemsA: (p.itemsA || []).slice(0, 50),
        itemsB: (p.itemsB || []).slice(0, 50),
        materialCostA: Math.max(0, Number(p.materialCostA) || 0),
        materialCostB: Math.max(0, Number(p.materialCostB) || 0),
        laborCost: Math.max(0, Number(p.laborCost) || 0),
        packagingCost: Math.max(0, Number(p.packagingCost) || 0),
        otherCost: Math.max(0, Number(p.otherCost) || 0),
        totalCost: Math.max(0, Number(p.totalCost) || 0),
        costPerKg: Math.max(0, Number(p.costPerKg) || 0),
        producerName: clip(p.producerName, 120),
        notes: clip(p.notes, 1000),
        status: p.status,
        stockDeducted: Boolean(p.stockDeducted),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `productions/${id}`);
    }
  },

  async deleteProduction(productionId: string) {
    if (!db) return;
    const id = sanitizeId(productionId);
    try {
      await deleteDoc(doc(db, 'productions', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `productions/${id}`);
    }
  },

  async createTransaction(t: InventoryTransaction, ownerId: string) {
    if (!db) return;
    const id = sanitizeId(t.id);
    try {
      await setDoc(doc(db, 'inventory_transactions', id), buildTransactionPayload({ ...t, id }, ownerId));
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `inventory_transactions/${id}`);
    }
  },

  async upsertSupplier(s: Supplier, ownerId: string, isNew: boolean) {
    if (!db) return;
    const id = sanitizeId(s.id);
    const ref = doc(db, 'suppliers', id);
    try {
      if (isNew) {
        await setDoc(ref, buildSupplierPayload({ ...s, id }, ownerId));
      } else {
        await updateDoc(ref, {
          name: clip(s.name, 160) || 'ผู้จำหน่าย',
          contactName: clip(s.contactName, 120),
          phone: clip(s.phone, 40),
          email: clip(s.email, 160),
          notes: clip(s.notes, 500),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `suppliers/${id}`);
    }
  },

  async deleteSupplier(supplierId: string) {
    if (!db) return;
    const id = sanitizeId(supplierId);
    try {
      await deleteDoc(doc(db, 'suppliers', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `suppliers/${id}`);
    }
  },

  async createPriceHistory(ph: PriceHistory, ownerId: string) {
    if (!db) return;
    const id = sanitizeId(ph.id);
    try {
      await setDoc(doc(db, 'price_history', id), buildPriceHistoryPayload({ ...ph, id }, ownerId));
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `price_history/${id}`);
    }
  },

  async upsertFinancialRecord(fr: FinancialRecord, ownerId: string, isNew: boolean) {
    if (!db) return;
    const id = sanitizeId(fr.id);
    const ref = doc(db, 'financial_records', id);
    try {
      if (isNew) {
        await setDoc(ref, buildFinancialRecordPayload({ ...fr, id }, ownerId));
      } else {
        const payload = buildFinancialRecordPayload({ ...fr, id }, ownerId);
        const { id: _id, ownerId: _ownerId, createdAt: _c, ...updateFields } = payload;
        void _id;
        void _ownerId;
        void _c;
        await updateDoc(ref, updateFields);
      }
    } catch (err) {
      handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `financial_records/${id}`);
    }
  },

  async deleteFinancialRecord(recordId: string) {
    if (!db) return;
    const id = sanitizeId(recordId);
    try {
      await deleteDoc(doc(db, 'financial_records', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `financial_records/${id}`);
    }
  },

  async saveSettings(s: AppSettings, ownerId: string) {
    if (!db) return;
    const id = sanitizeId(ownerId);
    const ref = doc(db, 'settings', id);
    try {
      const existing = await getDoc(ref);
      const payload = buildSettingsPayload(s, ownerId);
      if (existing.exists()) {
        const { id: _i, ownerId: _o, ...updateFields } = payload;
        void _i;
        void _o;
        await updateDoc(ref, updateFields);
      } else {
        await setDoc(ref, payload);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `settings/${id}`);
    }
  },

  /**
   * Deduplicated Demo-to-Firebase Migration:
   * Safely copies local Demo Mode records into the authenticated user's Firestore collections
   * without overwriting or duplicating any existing documents.
   */
  async migrateDatasetToFirebase(
    dataset: LabDataset,
    ownerId: string
  ): Promise<{ migratedCount: number; skippedCount: number }> {
    if (!db) throw new Error('Firebase Firestore ยังไม่ได้ตั้งค่า');

    let migratedCount = 0;
    let skippedCount = 0;

    const getExistingIds = async (colName: string): Promise<Set<string>> => {
      try {
        const snap = await getDocs(query(collection(db!, colName), where('ownerId', '==', ownerId)));
        return new Set(snap.docs.map((d) => d.id));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, colName);
      }
    };

    const existingMatIds = await getExistingIds('materials');
    const existingFormulaIds = await getExistingIds('formulas');
    const existingVersionIds = await getExistingIds('formula_versions');
    const existingProdIds = await getExistingIds('productions');
    const existingTxIds = await getExistingIds('inventory_transactions');
    const existingSupIds = await getExistingIds('suppliers');
    const existingPhIds = await getExistingIds('price_history');
    const existingFinIds = await getExistingIds('financial_records');

    const batch = writeBatch(db);
    let ops = 0;

    const enqueue = (colName: string, id: string, data: Record<string, unknown>, existingSet: Set<string>) => {
      const safeId = sanitizeId(id);
      if (existingSet.has(safeId)) {
        skippedCount += 1;
        return;
      }
      batch.set(doc(db!, colName, safeId), data);
      existingSet.add(safeId);
      migratedCount += 1;
      ops += 1;
    };

    for (const s of dataset.suppliers) {
      enqueue('suppliers', s.id, buildSupplierPayload(s, ownerId), existingSupIds);
    }
    for (const m of dataset.materials) {
      enqueue('materials', m.id, buildMaterialCreatePayload(m, ownerId), existingMatIds);
    }
    for (const f of dataset.formulas) {
      enqueue('formulas', f.id, buildFormulaCreatePayload(f, ownerId), existingFormulaIds);
    }
    for (const v of dataset.formulaVersions) {
      enqueue('formula_versions', v.id, buildFormulaVersionPayload(v, ownerId), existingVersionIds);
    }
    for (const p of dataset.productions) {
      enqueue('productions', p.id, buildProductionCreatePayload(p, ownerId), existingProdIds);
    }
    for (const t of dataset.transactions) {
      enqueue('inventory_transactions', t.id, buildTransactionPayload(t, ownerId), existingTxIds);
    }
    for (const ph of dataset.priceHistory) {
      enqueue('price_history', ph.id, buildPriceHistoryPayload(ph, ownerId), existingPhIds);
    }
    for (const fr of dataset.financialRecords || []) {
      enqueue('financial_records', fr.id, buildFinancialRecordPayload(fr, ownerId), existingFinIds);
    }

    if (ops > 0) {
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'batch_migration');
      }
    }

    await this.saveSettings(dataset.settings, ownerId);
    return { migratedCount, skippedCount };
  },

  async deleteDemoOwnerData(ownerId: string): Promise<number> {
    if (!db) return 0;
    const collectionsToClean = [
      'materials',
      'formulas',
      'formula_versions',
      'productions',
      'inventory_transactions',
      'suppliers',
      'price_history',
      'financial_records',
    ];

    const refsToDelete: ReturnType<typeof doc>[] = [];
    for (const colName of collectionsToClean) {
      try {
        const snap = await getDocs(query(collection(db, colName), where('ownerId', '==', ownerId)));
        for (const d of snap.docs) {
          const data = d.data() as { isDemo?: boolean };
          if (DEMO_RECORD_IDS.has(d.id) || data.isDemo === true) {
            refsToDelete.push(d.ref);
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, colName);
      }
    }

    for (let i = 0; i < refsToDelete.length; i += 450) {
      const chunk = refsToDelete.slice(i, i + 450);
      const batch = writeBatch(db);
      for (const ref of chunk) {
        batch.delete(ref);
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, 'batch_delete_demo');
      }
    }
    return refsToDelete.length;
  },

  async deleteAllOwnerData(ownerId: string): Promise<number> {
    if (!db) return 0;
    const collectionsToClear = [
      'materials',
      'formulas',
      'formula_versions',
      'productions',
      'inventory_transactions',
      'suppliers',
      'price_history',
      'financial_records',
    ];

    const refsToDelete: ReturnType<typeof doc>[] = [];
    for (const colName of collectionsToClear) {
      try {
        const snap = await getDocs(query(collection(db, colName), where('ownerId', '==', ownerId)));
        for (const d of snap.docs) {
          refsToDelete.push(d.ref);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, colName);
      }
    }

    for (let i = 0; i < refsToDelete.length; i += 450) {
      const chunk = refsToDelete.slice(i, i + 450);
      const batch = writeBatch(db);
      for (const ref of chunk) {
        batch.delete(ref);
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, 'batch_delete_all');
      }
    }
    return refsToDelete.length;
  },
};
