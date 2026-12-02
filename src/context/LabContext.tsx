import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import Decimal from 'decimal.js';
import type {
  AppSettings,
  FinancialRecord,
  Formula,
  FormulaVersion,
  InventoryTransaction,
  InventoryTransactionType,
  Material,
  ModuleRoute,
  PaymentMethod,
  PriceHistory,
  ProductionBatch,
  ProductionItemSnapshot,
  Supplier,
  WeightUnit,
} from '../types/models';
import {
  auth,
  consumeGoogleRedirectResult,
  formatFirebaseAuthError,
  isFirebaseConfigured,
  signInWithGoogle,
  signOutFirebase,
  testFirestoreConnection,
  type AuthDiagnostic,
} from '../services/firebase';
import { createEmptyDataset, DEMO_OWNER_ID, type LabDataset } from '../services/demoData';
import {
  clearLocalDataset,
  firestoreApi,
  loadLocalDataset,
  resetLocalDataset,
  saveLocalDataset,
  subscribeOwnerCollections,
} from '../services/labRepository';
import { calculateFormulaCost } from '../utils/calculations';
import { generateBatchNumber, generateId } from '../utils/format';

export interface ToastItem {
  id: string;
  type: 'success' | 'warning' | 'error' | 'info';
  title: string;
  detail?: string;
}

export interface ScalingDraftForProduction {
  formulaId: string;
  targetWeightAGrams: number;
  targetWeightBGrams: number;
}

export interface FinanceIntent {
  action: 'stock_purchase' | 'fertilizer_sale' | 'general';
  materialId?: string;
}

interface LabContextValue {
  // Navigation & Shared Cross-Module State
  activeRoute: ModuleRoute;
  setActiveRoute: (route: ModuleRoute) => void;
  selectedFormulaId: string | null;
  setSelectedFormulaId: (id: string | null) => void;
  scalingDraft: ScalingDraftForProduction | null;
  setScalingDraft: (draft: ScalingDraftForProduction | null) => void;
  pendingFinanceIntent: FinanceIntent | null;
  setPendingFinanceIntent: (intent: FinanceIntent | null) => void;

  // Storage & Auth State
  mode: 'firebase' | 'demo';
  firebaseConnected: boolean;
  firebaseError: string | null;
  authError: AuthDiagnostic | null;
  clearAuthError: () => void;
  user: User | null;
  authReady: boolean;
  loadingData: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  migrateDemoToFirebase: () => Promise<{ migratedCount: number; skippedCount: number }>;

  // Core Data Collections
  materials: Material[];
  materialsMap: Map<string, Material>;
  formulas: Formula[];
  formulaVersions: FormulaVersion[];
  productions: ProductionBatch[];
  transactions: InventoryTransaction[];
  suppliers: Supplier[];
  priceHistory: PriceHistory[];
  financialRecords: FinancialRecord[];
  settings: AppSettings;

  // Unit & Theme Quick Controls
  unit: WeightUnit;
  setUnit: (unit: WeightUnit) => void;
  toggleDarkMode: () => void;

  // CRUD Actions
  saveMaterial: (material: Material, isNew: boolean, priceChangeNote?: string) => Promise<void>;
  deleteMaterial: (materialId: string) => Promise<void>;
  recordInventoryMovement: (params: {
    materialId: string;
    type: InventoryTransactionType;
    quantityGrams: number;
    referenceId: string;
    notes: string;
    unitCostPerKg?: number;
  }) => Promise<void>;

  saveFormula: (formula: Formula, isNew: boolean, saveAsNewVersion?: boolean, changeNote?: string) => Promise<void>;
  duplicateFormula: (formula: Formula) => Promise<Formula>;
  deleteFormula: (formulaId: string) => Promise<void>;

  createProductionBatch: (params: {
    formula: Formula;
    formulaVersion: number;
    plannedWeightAGrams: number;
    plannedWeightBGrams: number;
    scaleFactorA: number;
    scaleFactorB: number;
    itemsA: ProductionItemSnapshot[];
    itemsB: ProductionItemSnapshot[];
    laborCost: number;
    packagingCost: number;
    otherCost: number;
    producerName: string;
    productionDate: string;
    notes: string;
  }) => Promise<ProductionBatch>;
  completeProductionBatch: (
    batchId: string,
    actualItemsA: ProductionItemSnapshot[],
    actualItemsB: ProductionItemSnapshot[],
    costs: { laborCost: number; packagingCost: number; otherCost: number },
    producerName: string,
    notes: string
  ) => Promise<void>;
  cancelProductionBatch: (batchId: string, reason: string) => Promise<void>;
  deleteProductionBatch: (batchId: string) => Promise<void>;

  saveSupplier: (supplier: Supplier, isNew: boolean) => Promise<void>;
  deleteSupplier: (supplierId: string) => Promise<void>;

  recordStockPurchase: (params: {
    materialId: string;
    quantityGrams: number;
    quantityDisplay: number;
    quantityUnit: string;
    unitPricePerKg: number;
    totalAmount: number;
    supplierName: string;
    paymentMethod: PaymentMethod;
    referenceNo: string;
    transactionDate: string;
    notes: string;
    syncStock: boolean;
    updateMaterialPrice: boolean;
  }) => Promise<void>;
  recordFertilizerSale: (params: {
    saleMode: 'mixed_ab' | 'single';
    materialId?: string;
    quantityGrams?: number;
    formulaId?: string;
    mixType?: 'ab' | 'a_only' | 'b_only';
    title: string;
    quantity: number;
    quantityUnit: string;
    unitPrice: number;
    totalAmount: number;
    customerName: string;
    paymentMethod: PaymentMethod;
    referenceNo: string;
    transactionDate: string;
    notes: string;
    syncStock: boolean;
  }) => Promise<void>;
  saveFinancialRecord: (record: FinancialRecord, isNew: boolean) => Promise<void>;
  deleteFinancialRecord: (recordId: string) => Promise<void>;
  updateMaterialSellingPrice: (materialId: string, sellingPricePerKg: number | null) => Promise<void>;
  updateFormulaSellingPrice: (formulaId: string, sellingPricePerSet: number | null) => Promise<void>;

  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  importFullDataset: (data: LabDataset) => Promise<void>;
  resetDemoData: () => void;
  clearAllData: () => Promise<void>;

  // Toast Notifications
  toasts: ToastItem[];
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const LabContext = createContext<LabContextValue | null>(null);

export const LabProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeRoute, setActiveRoute] = useState<ModuleRoute>('dashboard');
  const [selectedFormulaId, setSelectedFormulaId] = useState<string | null>(null);
  const [scalingDraft, setScalingDraft] = useState<ScalingDraftForProduction | null>(null);
  const [pendingFinanceIntent, setPendingFinanceIntent] = useState<FinanceIntent | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [firebaseConnected, setFirebaseConnected] = useState(false);
  const [firebaseError, setFirebaseError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<AuthDiagnostic | null>(null);
  const [loadingData, setLoadingData] = useState(true);

  const initialLocal = useMemo(() => loadLocalDataset(), []);
  const [dataset, setDataset] = useState<LabDataset>(initialLocal);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Track in-flight batch completion IDs to strictly prevent double stock deduction on rapid clicks
  const completingBatchesRef = useRef<Set<string>>(new Set());

  const mode: 'firebase' | 'demo' = isFirebaseConfigured && user && user.emailVerified ? 'firebase' : 'demo';

  const pushToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = generateId('toast');
    setToasts((prev) => [...prev.slice(-4), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Apply Dark Mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (dataset.settings.darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [dataset.settings.darkMode]);

  // Test Firebase connectivity on boot & listen for Auth state
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthReady(true);
      setLoadingData(false);
      return;
    }

    testFirestoreConnection().then((res) => {
      setFirebaseConnected(res.connected);
      if (!res.connected && res.message) {
        setFirebaseError(res.message);
      }
    });

    consumeGoogleRedirectResult()
      .then((cred) => {
        if (cred?.user) {
          setAuthError(null);
          pushToast({
            type: 'success',
            title: 'เข้าสู่ระบบ Firebase สำเร็จ',
            detail: `บัญชี ${cred.user.email || ''} เชื่อมต่อกับฐานข้อมูล Firestore แล้ว`,
          });
        }
      })
      .catch((err) => {
        const diag = formatFirebaseAuthError(err);
        setAuthError(diag);
        pushToast({ type: 'error', title: diag.title, detail: diag.detail });
      });

    const unsubAuth = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (u && !u.emailVerified) {
        setAuthError({
          code: 'auth/unverified-email',
          title: 'บัญชีนี้ยังไม่ได้ยืนยันอีเมล',
          detail: 'กรุณาใช้อีเมลที่ยืนยันแล้ว หรือลงชื่อเข้าใช้ด้วยบัญชี Google เพื่อเชื่อมต่อฐานข้อมูล',
        });
      } else if (u) {
        setAuthError(null);
      }
      if (!u) {
        setDataset(loadLocalDataset());
        setLoadingData(false);
      }
    });

    return () => unsubAuth();
  }, [pushToast]);

  // Subscribe to Firestore collections when authenticated
  useEffect(() => {
    if (!authReady) return;
    if (mode !== 'firebase' || !user) {
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    setFirebaseError(null);
    let loadedFirst = false;

    const unsub = subscribeOwnerCollections(user.uid, {
      onMaterials: (materials) => {
        setDataset((prev) => ({ ...prev, materials }));
        if (!loadedFirst) {
          loadedFirst = true;
          setLoadingData(false);
        }
      },
      onFormulas: (formulas) => setDataset((prev) => ({ ...prev, formulas })),
      onFormulaVersions: (formulaVersions) => setDataset((prev) => ({ ...prev, formulaVersions })),
      onProductions: (productions) => setDataset((prev) => ({ ...prev, productions })),
      onTransactions: (transactions) => setDataset((prev) => ({ ...prev, transactions })),
      onSuppliers: (suppliers) => setDataset((prev) => ({ ...prev, suppliers })),
      onPriceHistory: (priceHistory) => setDataset((prev) => ({ ...prev, priceHistory })),
      onFinancialRecords: (financialRecords) => setDataset((prev) => ({ ...prev, financialRecords })),
      onSettings: (settings) => {
        if (settings) {
          setDataset((prev) => ({ ...prev, settings }));
        }
      },
      onError: (err) => {
        setFirebaseError(err.message);
        setLoadingData(false);
        pushToast({
          type: 'error',
          title: 'เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล Firebase',
          detail: 'กรุณาตรวจสอบสิทธิ์การเข้าถึงหรือลองเข้าสู่ระบบใหม่',
        });
      },
    });

    const fbPurgeKey = `ab_fertilizer_lab_firebase_demo_purged_${user.uid}`;
    if (!localStorage.getItem(fbPurgeKey)) {
      void firestoreApi
        .deleteDemoOwnerData(user.uid)
        .then(() => {
          try {
            localStorage.setItem(fbPurgeKey, '1');
          } catch {
            // ignore storage errors
          }
        })
        .catch(() => {
          // handled silently or via standard error logging
        });
    }

    const safetyTimer = window.setTimeout(() => setLoadingData(false), 1800);
    return () => {
      window.clearTimeout(safetyTimer);
      unsub();
    };
  }, [authReady, mode, user, pushToast]);

  // Persist local demo state whenever in demo mode
  const updateLocal = useCallback(
    (updater: (prev: LabDataset) => LabDataset) => {
      setDataset((prev) => {
        const next = updater(prev);
        if (mode === 'demo') {
          saveLocalDataset(next);
        }
        return next;
      });
    },
    [mode]
  );

  // Default selectedFormulaId
  useEffect(() => {
    if (dataset.formulas.length === 0) {
      if (selectedFormulaId !== null) {
        setSelectedFormulaId(null);
      }
    } else if (!selectedFormulaId) {
      setSelectedFormulaId(dataset.formulas[0].id);
    } else if (!dataset.formulas.some((f) => f.id === selectedFormulaId)) {
      setSelectedFormulaId(dataset.formulas[0].id);
    }
  }, [dataset.formulas, selectedFormulaId]);

  const materialsMap = useMemo(() => {
    const map = new Map<string, Material>();
    for (const m of dataset.materials) map.set(m.id, m);
    return map;
  }, [dataset.materials]);

  const ownerId = mode === 'firebase' && user ? user.uid : DEMO_OWNER_ID;

  // ---------- Auth & Migration ----------

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const signIn = useCallback(async () => {
    setAuthError(null);
    try {
      const cred = await signInWithGoogle();
      if (cred?.user) {
        pushToast({
          type: 'success',
          title: 'เข้าสู่ระบบ Firebase สำเร็จ',
          detail: `บัญชี ${cred.user.email || ''} เชื่อมต่อกับฐานข้อมูล Firestore แล้ว`,
        });
      }
    } catch (err) {
      const diag = formatFirebaseAuthError(err);
      setAuthError(diag);
      pushToast({ type: 'error', title: diag.title, detail: diag.detail });
    }
  }, [pushToast]);

  const signOut = useCallback(async () => {
    await signOutFirebase();
    setAuthError(null);
    setDataset(loadLocalDataset());
    pushToast({
      type: 'info',
      title: 'ออกจากระบบแล้ว',
      detail: 'สลับกลับไปทำงานใน Demo Mode (Local Storage)',
    });
  }, [pushToast]);

  const migrateDemoToFirebase = useCallback(async () => {
    if (mode !== 'firebase' || !user) {
      throw new Error('กรุณาเข้าสู่ระบบ Firebase ด้วยบัญชีกูเกิลก่อนย้ายข้อมูล');
    }
    const localData = loadLocalDataset();
    const result = await firestoreApi.migrateDatasetToFirebase(localData, user.uid);
    pushToast({
      type: 'success',
      title: 'ย้ายข้อมูลไปยัง Firebase สำเร็จ',
      detail: `เพิ่มข้อมูลใหม่ ${result.migratedCount} รายการ (ข้ามรายการที่มีอยู่แล้ว ${result.skippedCount} รายการ)`,
    });
    return result;
  }, [mode, user, pushToast]);

  // ---------- Materials & Inventory CRUD ----------

  const saveMaterial = useCallback(
    async (material: Material, isNew: boolean, priceChangeNote?: string) => {
      const now = new Date().toISOString();
      const prevMat = materialsMap.get(material.id);
      const record: Material = {
        ...material,
        ownerId,
        createdAt: isNew ? now : material.createdAt || now,
        updatedAt: now,
      };

      const priceChanged = !isNew && prevMat && Number(prevMat.pricePerKg) !== Number(record.pricePerKg);
      let priceHistoryEntry: PriceHistory | null = null;
      if (priceChanged && prevMat) {
        priceHistoryEntry = {
          id: generateId('ph'),
          ownerId,
          materialId: record.id,
          materialName: record.nameTh,
          oldPricePerKg: prevMat.pricePerKg,
          newPricePerKg: record.pricePerKg,
          effectiveDate: now,
          notes: priceChangeNote || 'อัปเดตราคาวัตถุดิบ',
          createdAt: now,
        };
      }

      if (mode === 'firebase' && user) {
        await firestoreApi.upsertMaterial(record, user.uid, isNew);
        if (priceHistoryEntry) {
          await firestoreApi.createPriceHistory(priceHistoryEntry, user.uid);
        }
      } else {
        updateLocal((prev) => ({
          ...prev,
          materials: isNew
            ? [record, ...prev.materials]
            : prev.materials.map((m) => (m.id === record.id ? record : m)),
          priceHistory: priceHistoryEntry
            ? [priceHistoryEntry, ...prev.priceHistory]
            : prev.priceHistory,
        }));
      }

      pushToast({
        type: 'success',
        title: isNew ? 'เพิ่มวัตถุดิบสำเร็จ' : 'บันทึกข้อมูลวัตถุดิบสำเร็จ',
        detail: `${record.nameTh} (${record.grade || record.nameEn})`,
      });
    },
    [materialsMap, ownerId, mode, user, updateLocal, pushToast]
  );

  const deleteMaterial = useCallback(
    async (materialId: string) => {
      if (mode === 'firebase' && user) {
        await firestoreApi.deleteMaterial(materialId);
      } else {
        updateLocal((prev) => ({
          ...prev,
          materials: prev.materials.filter((m) => m.id !== materialId),
        }));
      }
      pushToast({ type: 'info', title: 'ลบวัตถุดิบเรียบร้อยแล้ว' });
    },
    [mode, user, updateLocal, pushToast]
  );

  const recordInventoryMovement = useCallback(
    async (params: {
      materialId: string;
      type: InventoryTransactionType;
      quantityGrams: number;
      referenceId: string;
      notes: string;
      unitCostPerKg?: number;
    }) => {
      const mat = materialsMap.get(params.materialId);
      if (!mat) throw new Error('ไม่พบวัตถุดิบที่ระบุ');

      const before = new Decimal(mat.stockGrams || 0);
      const qty = new Decimal(params.quantityGrams);
      let after: Decimal;
      let signedDelta: Decimal;

      if (params.type === 'in') {
        signedDelta = qty.abs();
        after = before.plus(signedDelta);
      } else if (params.type === 'out' || params.type === 'production') {
        signedDelta = qty.abs().neg();
        after = Decimal.max(0, before.plus(signedDelta));
      } else {
        // adjust: quantityGrams is the new absolute target stock balance
        after = Decimal.max(0, qty);
        signedDelta = after.minus(before);
      }

      const now = new Date().toISOString();
      const tx: InventoryTransaction = {
        id: generateId('tx'),
        ownerId,
        materialId: mat.id,
        materialName: mat.nameTh,
        type: params.type,
        quantityGrams: signedDelta.toNumber(),
        balanceBeforeGrams: before.toNumber(),
        balanceAfterGrams: after.toNumber(),
        unitCostPerKg: params.unitCostPerKg ?? mat.pricePerKg,
        referenceId: params.referenceId,
        notes: params.notes,
        createdAt: now,
      };

      if (mode === 'firebase' && user) {
        await firestoreApi.updateMaterialStock(mat.id, after.toNumber());
        await firestoreApi.createTransaction(tx, user.uid);
      } else {
        updateLocal((prev) => ({
          ...prev,
          materials: prev.materials.map((m) =>
            m.id === mat.id ? { ...m, stockGrams: after.toNumber(), updatedAt: now } : m
          ),
          transactions: [tx, ...prev.transactions],
        }));
      }

      pushToast({
        type: 'success',
        title: 'อัปเดตยอดสต็อกเรียบร้อย',
        detail: `${mat.nameTh}: คงเหลือใหม่ ${after.toFixed(2)} g`,
      });
    },
    [materialsMap, ownerId, mode, user, updateLocal, pushToast]
  );

  // ---------- Formulas & Versioning CRUD ----------

  const buildVersionSnapshot = useCallback(
    (formula: Formula, versionNumber: number, changeNote: string): FormulaVersion => {
      const now = new Date().toISOString();
      const mapSnap = (items: Formula['itemsA']) =>
        items.map((item) => {
          const m = materialsMap.get(item.materialId);
          return {
            materialId: item.materialId,
            nameTh: m?.nameTh || 'ไม่พบวัตถุดิบ',
            nameEn: m?.nameEn || '',
            grade: m?.grade || '',
            chemicalFormula: m?.chemicalFormula || '',
            weightGrams: item.weightGrams,
            pricePerKgSnapshot: m?.pricePerKg ?? 0,
            nutrientsSnapshot: m?.nutrients ?? {},
            nutrientsAdjustedForPurity: m?.nutrientsAdjustedForPurity ?? true,
            purityPercent: m?.purityPercent ?? null,
            nutrientSource: m?.nutrientSource ?? '',
          };
        });

      const cost = calculateFormulaCost(formula.itemsA, formula.itemsB, materialsMap);
      const totalA = formula.itemsA.reduce((acc, i) => acc + i.weightGrams, 0);
      const totalB = formula.itemsB.reduce((acc, i) => acc + i.weightGrams, 0);

      return {
        id: generateId('fv'),
        ownerId,
        formulaId: formula.id,
        formulaCode: formula.code,
        formulaName: formula.name,
        versionNumber,
        changeNote: changeNote || `บันทึกเวอร์ชัน v${versionNumber}`,
        itemsA: mapSnap(formula.itemsA),
        itemsB: mapSnap(formula.itemsB),
        totalWeightAGrams: totalA,
        totalWeightBGrams: totalB,
        estimatedMaterialCost: Number(cost.totalMaterialCost.toFixed(2)),
        createdAt: now,
      };
    },
    [materialsMap, ownerId]
  );

  const saveFormula = useCallback(
    async (formula: Formula, isNew: boolean, saveAsNewVersion = false, changeNote = '') => {
      const now = new Date().toISOString();
      const nextVersion = isNew
        ? 1
        : saveAsNewVersion
        ? formula.currentVersion + 1
        : formula.currentVersion;

      const record: Formula = {
        ...formula,
        ownerId,
        currentVersion: nextVersion,
        createdAt: isNew ? now : formula.createdAt || now,
        updatedAt: now,
      };

      const shouldSnapshot = isNew || saveAsNewVersion;
      const versionDoc = shouldSnapshot
        ? buildVersionSnapshot(record, nextVersion, changeNote || (isNew ? 'สร้างสูตรเริ่มต้น' : `อัปเดตเป็น v${nextVersion}`))
        : null;

      if (mode === 'firebase' && user) {
        await firestoreApi.upsertFormula(record, user.uid, isNew);
        if (versionDoc) {
          await firestoreApi.createFormulaVersion(versionDoc, user.uid);
        }
      } else {
        updateLocal((prev) => ({
          ...prev,
          formulas: isNew
            ? [record, ...prev.formulas]
            : prev.formulas.map((f) => (f.id === record.id ? record : f)),
          formulaVersions: versionDoc
            ? [versionDoc, ...prev.formulaVersions]
            : prev.formulaVersions,
        }));
      }

      setSelectedFormulaId(record.id);
      pushToast({
        type: 'success',
        title: isNew
          ? 'สร้างสูตรใหม่สำเร็จ'
          : saveAsNewVersion
          ? `บันทึกเวอร์ชันใหม่ v${nextVersion} สำเร็จ`
          : 'บันทึกการแก้ไขสูตรสำเร็จ',
        detail: `${record.code} — ${record.name}`,
      });
    },
    [ownerId, buildVersionSnapshot, mode, user, updateLocal, pushToast]
  );

  const duplicateFormula = useCallback(
    async (formula: Formula): Promise<Formula> => {
      const now = new Date().toISOString();
      const copy: Formula = {
        ...formula,
        id: generateId('form'),
        ownerId,
        code: `${formula.code}-COPY`,
        name: `${formula.name} (สำเนา)`,
        status: 'draft',
        currentVersion: 1,
        itemsA: formula.itemsA.map((i) => ({ ...i, id: generateId('fa') })),
        itemsB: formula.itemsB.map((i) => ({ ...i, id: generateId('fb') })),
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      };
      await saveFormula(copy, true, true, `ทำสำเนาจาก ${formula.code} v${formula.currentVersion}`);
      return copy;
    },
    [ownerId, saveFormula]
  );

  const deleteFormula = useCallback(
    async (formulaId: string) => {
      if (mode === 'firebase' && user) {
        await firestoreApi.deleteFormula(formulaId);
      } else {
        updateLocal((prev) => ({
          ...prev,
          formulas: prev.formulas.filter((f) => f.id !== formulaId),
        }));
      }
      pushToast({ type: 'info', title: 'ลบสูตรเรียบร้อยแล้ว' });
    },
    [mode, user, updateLocal, pushToast]
  );

  // ---------- Productions (Snapshot + Anti-Double-Deduction) ----------

  const createProductionBatch = useCallback(
    async (params: {
      formula: Formula;
      formulaVersion: number;
      plannedWeightAGrams: number;
      plannedWeightBGrams: number;
      scaleFactorA: number;
      scaleFactorB: number;
      itemsA: ProductionItemSnapshot[];
      itemsB: ProductionItemSnapshot[];
      laborCost: number;
      packagingCost: number;
      otherCost: number;
      producerName: string;
      productionDate: string;
      notes: string;
    }): Promise<ProductionBatch> => {
      const now = new Date().toISOString();
      const matCostA = params.itemsA.reduce((s, i) => s + i.costSnapshot, 0);
      const matCostB = params.itemsB.reduce((s, i) => s + i.costSnapshot, 0);
      const totalCost = matCostA + matCostB + params.laborCost + params.packagingCost + params.otherCost;
      const totalKg = (params.plannedWeightAGrams + params.plannedWeightBGrams) / 1000;
      const costPerKg = totalKg > 0 ? totalCost / totalKg : 0;

      const batch: ProductionBatch = {
        id: generateId('prod'),
        ownerId,
        batchNumber: generateBatchNumber(dataset.productions.length),
        productionDate: params.productionDate || now,
        formulaId: params.formula.id,
        formulaCode: params.formula.code,
        formulaName: params.formula.name,
        formulaVersion: params.formulaVersion,
        plannedWeightAGrams: params.plannedWeightAGrams,
        plannedWeightBGrams: params.plannedWeightBGrams,
        actualWeightAGrams: params.plannedWeightAGrams,
        actualWeightBGrams: params.plannedWeightBGrams,
        scaleFactorA: params.scaleFactorA,
        scaleFactorB: params.scaleFactorB,
        itemsA: params.itemsA,
        itemsB: params.itemsB,
        materialCostA: Number(matCostA.toFixed(2)),
        materialCostB: Number(matCostB.toFixed(2)),
        laborCost: params.laborCost,
        packagingCost: params.packagingCost,
        otherCost: params.otherCost,
        totalCost: Number(totalCost.toFixed(2)),
        costPerKg: Number(costPerKg.toFixed(2)),
        producerName: params.producerName,
        notes: params.notes,
        status: 'weighing',
        stockDeducted: false,
        createdAt: now,
        updatedAt: now,
      };

      if (mode === 'firebase' && user) {
        await firestoreApi.createProduction(batch, user.uid);
      } else {
        updateLocal((prev) => ({
          ...prev,
          productions: [batch, ...prev.productions],
        }));
      }

      pushToast({
        type: 'success',
        title: `สร้างใบสั่งผลิต ${batch.batchNumber} สำเร็จ`,
        detail: 'กรุณาตรวจสอบน้ำหนักชั่งจริงและกดยืนยันเพื่อตัดสต็อก',
      });
      return batch;
    },
    [ownerId, dataset.productions.length, mode, user, updateLocal, pushToast]
  );

  const completeProductionBatch = useCallback(
    async (
      batchId: string,
      actualItemsA: ProductionItemSnapshot[],
      actualItemsB: ProductionItemSnapshot[],
      costs: { laborCost: number; packagingCost: number; otherCost: number },
      producerName: string,
      notes: string
    ) => {
      // Strict idempotency guard against rapid double clicks
      if (completingBatchesRef.current.has(batchId)) {
        return;
      }

      const target = dataset.productions.find((p) => p.id === batchId);
      if (!target) throw new Error('ไม่พบใบสั่งผลิต');
      if (target.stockDeducted || target.status === 'completed') {
        pushToast({
          type: 'warning',
          title: 'Batch นี้ยืนยันและตัดสต็อกไปแล้ว',
          detail: 'ระบบป้องกันการตัดสต็อกซ้ำอัตโนมัติ',
        });
        return;
      }

      completingBatchesRef.current.add(batchId);
      try {
        // Aggregate required grams per materialId across both A and B (e.g. KNO3 in both A & B)
        const usageByMaterial = new Map<string, Decimal>();
        const recalcItems = (items: ProductionItemSnapshot[]) =>
          items.map((item) => {
            const actual = new Decimal(Math.max(0, item.actualGrams));
            const cost = actual.div(1000).mul(new Decimal(item.unitPricePerKgSnapshot));
            const prevUsed = usageByMaterial.get(item.materialId) || new Decimal(0);
            usageByMaterial.set(item.materialId, prevUsed.plus(actual));
            return {
              ...item,
              actualGrams: actual.toNumber(),
              costSnapshot: Number(cost.toFixed(2)),
            };
          });

        const finalItemsA = recalcItems(actualItemsA);
        const finalItemsB = recalcItems(actualItemsB);

        // Verify stock sufficiency before deducting
        const insufficient: string[] = [];
        for (const [matId, usedDec] of usageByMaterial.entries()) {
          const mat = materialsMap.get(matId);
          if (!mat) {
            insufficient.push(`ไม่พบวัตถุดิบ ${matId}`);
          } else if (new Decimal(mat.stockGrams).lt(usedDec)) {
            insufficient.push(
              `${mat.nameTh} (ต้องการ ${usedDec.toFixed(2)} g แต่คงเหลือ ${mat.stockGrams.toFixed(2)} g)`
            );
          }
        }
        if (insufficient.length > 0) {
          throw new Error(`สต็อกวัตถุดิบไม่เพียงพอ:\n• ${insufficient.join('\n• ')}`);
        }

        const actualWeightA = finalItemsA.reduce((s, i) => s + i.actualGrams, 0);
        const actualWeightB = finalItemsB.reduce((s, i) => s + i.actualGrams, 0);
        const matCostA = finalItemsA.reduce((s, i) => s + i.costSnapshot, 0);
        const matCostB = finalItemsB.reduce((s, i) => s + i.costSnapshot, 0);
        const totalCost = matCostA + matCostB + costs.laborCost + costs.packagingCost + costs.otherCost;
        const totalKg = (actualWeightA + actualWeightB) / 1000;
        const costPerKg = totalKg > 0 ? totalCost / totalKg : 0;

        const now = new Date().toISOString();
        const completedBatch: ProductionBatch = {
          ...target,
          actualWeightAGrams: Number(actualWeightA.toFixed(4)),
          actualWeightBGrams: Number(actualWeightB.toFixed(4)),
          itemsA: finalItemsA,
          itemsB: finalItemsB,
          materialCostA: Number(matCostA.toFixed(2)),
          materialCostB: Number(matCostB.toFixed(2)),
          laborCost: costs.laborCost,
          packagingCost: costs.packagingCost,
          otherCost: costs.otherCost,
          totalCost: Number(totalCost.toFixed(2)),
          costPerKg: Number(costPerKg.toFixed(2)),
          producerName,
          notes,
          status: 'completed',
          stockDeducted: true,
          updatedAt: now,
        };

        const newTxs: InventoryTransaction[] = [];
        const updatedStockMap = new Map<string, number>();

        for (const [matId, usedDec] of usageByMaterial.entries()) {
          const mat = materialsMap.get(matId)!;
          const before = new Decimal(mat.stockGrams);
          const after = Decimal.max(0, before.minus(usedDec));
          updatedStockMap.set(matId, after.toNumber());
          newTxs.push({
            id: generateId('tx'),
            ownerId,
            materialId: matId,
            materialName: mat.nameTh,
            type: 'production',
            quantityGrams: usedDec.neg().toNumber(),
            balanceBeforeGrams: before.toNumber(),
            balanceAfterGrams: after.toNumber(),
            unitCostPerKg: mat.pricePerKg,
            referenceId: target.batchNumber,
            notes: `ตัดสต็อกผลิตจริง ${target.formulaCode} v${target.formulaVersion}`,
            createdAt: now,
          });
        }

        if (mode === 'firebase' && user) {
          await firestoreApi.updateProduction(completedBatch);
          for (const [matId, newBalance] of updatedStockMap.entries()) {
            await firestoreApi.updateMaterialStock(matId, newBalance);
          }
          for (const tx of newTxs) {
            await firestoreApi.createTransaction(tx, user.uid);
          }
        } else {
          updateLocal((prev) => ({
            ...prev,
            productions: prev.productions.map((p) => (p.id === batchId ? completedBatch : p)),
            materials: prev.materials.map((m) =>
              updatedStockMap.has(m.id)
                ? { ...m, stockGrams: updatedStockMap.get(m.id)!, updatedAt: now }
                : m
            ),
            transactions: [...newTxs, ...prev.transactions],
          }));
        }

        pushToast({
          type: 'success',
          title: `ยืนยันการผลิต ${target.batchNumber} สำเร็จ`,
          detail: `ตัดสต็อกวัตถุดิบ ${newTxs.length} รายการ และล็อก Snapshot ประวัติเรียบร้อยแล้ว`,
        });
      } finally {
        completingBatchesRef.current.delete(batchId);
      }
    },
    [dataset.productions, materialsMap, ownerId, mode, user, updateLocal, pushToast]
  );

  const cancelProductionBatch = useCallback(
    async (batchId: string, reason: string) => {
      const target = dataset.productions.find((p) => p.id === batchId);
      if (!target || target.status === 'completed') return;
      const now = new Date().toISOString();
      const updated: ProductionBatch = {
        ...target,
        status: 'cancelled',
        notes: reason ? `${target.notes ? `${target.notes} | ` : ''}ยกเลิก: ${reason}` : target.notes,
        updatedAt: now,
      };
      if (mode === 'firebase' && user) {
        await firestoreApi.updateProduction(updated);
      } else {
        updateLocal((prev) => ({
          ...prev,
          productions: prev.productions.map((p) => (p.id === batchId ? updated : p)),
        }));
      }
      pushToast({ type: 'info', title: `ยกเลิกใบสั่งผลิต ${target.batchNumber} แล้ว` });
    },
    [dataset.productions, mode, user, updateLocal, pushToast]
  );

  const deleteProductionBatch = useCallback(
    async (batchId: string) => {
      const target = dataset.productions.find((p) => p.id === batchId);
      if (target?.status === 'completed') {
        pushToast({
          type: 'warning',
          title: 'ไม่สามารถลบประวัติ Batch ที่ผลิตเสร็จสมบูรณ์ได้',
          detail: 'เพื่อรักษาความถูกต้องของประวัติการผลิตและการตรวจสอบย้อนหลัง',
        });
        return;
      }
      if (mode === 'firebase' && user) {
        await firestoreApi.deleteProduction(batchId);
      } else {
        updateLocal((prev) => ({
          ...prev,
          productions: prev.productions.filter((p) => p.id !== batchId),
        }));
      }
      pushToast({ type: 'info', title: 'ลบใบสั่งผลิตเรียบร้อยแล้ว' });
    },
    [dataset.productions, mode, user, updateLocal, pushToast]
  );

  // ---------- Suppliers & Settings ----------

  const saveSupplier = useCallback(
    async (supplier: Supplier, isNew: boolean) => {
      const now = new Date().toISOString();
      const record: Supplier = {
        ...supplier,
        ownerId,
        createdAt: isNew ? now : supplier.createdAt || now,
        updatedAt: now,
      };
      if (mode === 'firebase' && user) {
        await firestoreApi.upsertSupplier(record, user.uid, isNew);
      } else {
        updateLocal((prev) => ({
          ...prev,
          suppliers: isNew
            ? [record, ...prev.suppliers]
            : prev.suppliers.map((s) => (s.id === record.id ? record : s)),
        }));
      }
      pushToast({ type: 'success', title: isNew ? 'เพิ่มผู้จำหน่ายสำเร็จ' : 'บันทึกผู้จำหน่ายสำเร็จ' });
    },
    [ownerId, mode, user, updateLocal, pushToast]
  );

  const deleteSupplier = useCallback(
    async (supplierId: string) => {
      if (mode === 'firebase' && user) {
        await firestoreApi.deleteSupplier(supplierId);
      } else {
        updateLocal((prev) => ({
          ...prev,
          suppliers: prev.suppliers.filter((s) => s.id !== supplierId),
        }));
      }
      pushToast({ type: 'info', title: 'ลบผู้จำหน่ายเรียบร้อยแล้ว' });
    },
    [mode, user, updateLocal, pushToast]
  );

  // ---------- Finance (Income/Expense, Stock Purchase, Fertilizer Sale) ----------

  const recordStockPurchase = useCallback(
    async (params: {
      materialId: string;
      quantityGrams: number;
      quantityDisplay: number;
      quantityUnit: string;
      unitPricePerKg: number;
      totalAmount: number;
      supplierName: string;
      paymentMethod: PaymentMethod;
      referenceNo: string;
      transactionDate: string;
      notes: string;
      syncStock: boolean;
      updateMaterialPrice: boolean;
    }) => {
      const mat = materialsMap.get(params.materialId);
      if (!mat) throw new Error('ไม่พบวัตถุดิบที่ต้องการสั่งซื้อเข้าคลัง');

      const now = new Date().toISOString();
      const addedGrams = new Decimal(Math.max(0, params.quantityGrams));
      const beforeGrams = new Decimal(mat.stockGrams || 0);
      const afterGrams = params.syncStock ? beforeGrams.plus(addedGrams) : beforeGrams;
      const shouldUpdatePrice =
        params.syncStock &&
        params.updateMaterialPrice &&
        params.unitPricePerKg > 0 &&
        Number(params.unitPricePerKg) !== Number(mat.pricePerKg);

      const finRecord: FinancialRecord = {
        id: generateId('fin'),
        ownerId,
        type: 'expense',
        category: 'stock_purchase',
        title: `ซื้อ ${mat.nameTh} เข้าสต็อก (${params.quantityDisplay} ${params.quantityUnit})`,
        transactionDate: params.transactionDate || now,
        amount: Number(Math.max(0, params.totalAmount).toFixed(2)),
        quantity: Number(params.quantityDisplay) || 0,
        quantityUnit: params.quantityUnit || 'kg',
        unitPrice: Number(Math.max(0, params.unitPricePerKg).toFixed(2)),
        materialId: mat.id,
        materialName: mat.nameTh,
        formulaId: '',
        formulaName: '',
        counterparty: params.supplierName || mat.supplierName || '',
        paymentMethod: params.paymentMethod,
        referenceNo: params.referenceNo,
        stockSynced: params.syncStock,
        notes: params.notes,
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      };

      const tx: InventoryTransaction | null = params.syncStock
        ? {
            id: generateId('tx'),
            ownerId,
            materialId: mat.id,
            materialName: mat.nameTh,
            type: 'in',
            quantityGrams: addedGrams.toNumber(),
            balanceBeforeGrams: beforeGrams.toNumber(),
            balanceAfterGrams: afterGrams.toNumber(),
            unitCostPerKg: params.unitPricePerKg > 0 ? params.unitPricePerKg : mat.pricePerKg,
            referenceId: params.referenceNo || finRecord.id,
            notes: `ซื้อเข้าสต็อก (${params.supplierName || 'ไม่ระบุผู้จำหน่าย'})`,
            createdAt: now,
          }
        : null;

      const priceHist: PriceHistory | null = shouldUpdatePrice
        ? {
            id: generateId('ph'),
            ownerId,
            materialId: mat.id,
            materialName: mat.nameTh,
            oldPricePerKg: mat.pricePerKg,
            newPricePerKg: params.unitPricePerKg,
            effectiveDate: params.transactionDate || now,
            notes: `อัปเดตราคาจากบิลซื้อ ${params.referenceNo || finRecord.id}`,
            createdAt: now,
          }
        : null;

      if (mode === 'firebase' && user) {
        await firestoreApi.upsertFinancialRecord(finRecord, user.uid, true);
        if (params.syncStock) {
          await firestoreApi.updateMaterialStock(
            mat.id,
            afterGrams.toNumber(),
            shouldUpdatePrice ? params.unitPricePerKg : undefined
          );
          if (tx) await firestoreApi.createTransaction(tx, user.uid);
          if (priceHist) await firestoreApi.createPriceHistory(priceHist, user.uid);
        }
      } else {
        updateLocal((prev) => ({
          ...prev,
          financialRecords: [finRecord, ...prev.financialRecords],
          materials: params.syncStock
            ? prev.materials.map((m) =>
                m.id === mat.id
                  ? {
                      ...m,
                      stockGrams: afterGrams.toNumber(),
                      pricePerKg: shouldUpdatePrice ? params.unitPricePerKg : m.pricePerKg,
                      updatedAt: now,
                    }
                  : m
              )
            : prev.materials,
          transactions: tx ? [tx, ...prev.transactions] : prev.transactions,
          priceHistory: priceHist ? [priceHist, ...prev.priceHistory] : prev.priceHistory,
        }));
      }

      pushToast({
        type: 'success',
        title: 'บันทึกรายจ่ายซื้อปุ๋ยเข้าสต็อกสำเร็จ',
        detail: params.syncStock
          ? `${mat.nameTh} +${params.quantityDisplay} ${params.quantityUnit} · ยอดจ่าย ${finRecord.amount.toLocaleString()} บาท`
          : `บันทึกยอดรายจ่าย ${finRecord.amount.toLocaleString()} บาท เรียบร้อย`,
      });
    },
    [materialsMap, ownerId, mode, user, updateLocal, pushToast]
  );

  const recordFertilizerSale = useCallback(
    async (params: {
      saleMode: 'mixed_ab' | 'single';
      materialId?: string;
      quantityGrams?: number;
      formulaId?: string;
      mixType?: 'ab' | 'a_only' | 'b_only';
      title: string;
      quantity: number;
      quantityUnit: string;
      unitPrice: number;
      totalAmount: number;
      customerName: string;
      paymentMethod: PaymentMethod;
      referenceNo: string;
      transactionDate: string;
      notes: string;
      syncStock: boolean;
    }) => {
      const now = new Date().toISOString();
      const finId = generateId('fin');
      const formula =
        params.saleMode === 'mixed_ab' && params.formulaId
          ? dataset.formulas.find((f) => f.id === params.formulaId)
          : undefined;
      const singleMat =
        params.saleMode === 'single' && params.materialId
          ? materialsMap.get(params.materialId)
          : undefined;
      const mixType = params.mixType || 'ab';
      const mixLabel =
        mixType === 'a_only' ? 'เฉพาะ A' : mixType === 'b_only' ? 'เฉพาะ B' : 'ชุด A+B';

      const usageByMaterial = new Map<string, Decimal>();

      if (params.syncStock) {
        if (params.saleMode === 'single') {
          if (!singleMat) {
            throw new Error('กรุณาเลือกปุ๋ย/วัตถุดิบที่ต้องการขายและตัดสต็อก');
          }
          const soldGrams = new Decimal(Math.max(0, Number(params.quantityGrams) || 0));
          if (soldGrams.lte(0)) {
            throw new Error('ปริมาณที่ขายต้องมากกว่า 0');
          }
          usageByMaterial.set(singleMat.id, soldGrams);
        } else if (formula) {
          const qtySets = new Decimal(Math.max(0, Number(params.quantity) || 0));
          if (qtySets.lte(0)) {
            throw new Error('จำนวนชุดที่ขายต้องมากกว่า 0');
          }
          const targetItems = [
            ...(mixType === 'ab' || mixType === 'a_only' ? formula.itemsA : []),
            ...(mixType === 'ab' || mixType === 'b_only' ? formula.itemsB : []),
          ];
          for (const item of targetItems) {
            const used = new Decimal(Math.max(0, item.weightGrams)).mul(qtySets);
            if (used.gt(0)) {
              const prev = usageByMaterial.get(item.materialId) || new Decimal(0);
              usageByMaterial.set(item.materialId, prev.plus(used));
            }
          }
        }

        // Verify stock sufficiency before deducting
        const insufficient: string[] = [];
        for (const [matId, usedDec] of usageByMaterial.entries()) {
          const mat = materialsMap.get(matId);
          if (!mat) {
            insufficient.push(`ไม่พบวัตถุดิบ ${matId}`);
          } else if (new Decimal(mat.stockGrams).lt(usedDec)) {
            insufficient.push(
              `${mat.nameTh} (ต้องการ ${usedDec.toFixed(2)} g แต่คงเหลือ ${mat.stockGrams.toFixed(2)} g)`
            );
          }
        }
        if (insufficient.length > 0) {
          throw new Error(`สต็อกวัตถุดิบไม่เพียงพอสำหรับขาย:\n• ${insufficient.join('\n• ')}`);
        }
      }

      const newTxs: InventoryTransaction[] = [];
      const updatedStockMap = new Map<string, number>();

      for (const [matId, usedDec] of usageByMaterial.entries()) {
        const mat = materialsMap.get(matId)!;
        const before = new Decimal(mat.stockGrams);
        const after = Decimal.max(0, before.minus(usedDec));
        updatedStockMap.set(matId, after.toNumber());
        newTxs.push({
          id: generateId('tx'),
          ownerId,
          materialId: matId,
          materialName: mat.nameTh,
          type: 'out',
          quantityGrams: usedDec.neg().toNumber(),
          balanceBeforeGrams: before.toNumber(),
          balanceAfterGrams: after.toNumber(),
          unitCostPerKg: mat.pricePerKg,
          referenceId: params.referenceNo || finId,
          notes:
            params.saleMode === 'single'
              ? `ตัดสต็อกขายปุ๋ยชนิดเดียว (${params.quantity} ${params.quantityUnit})`
              : `ตัดสต็อกขายปุ๋ยผสม ${formula?.code || ''} (${mixLabel} x${params.quantity})`,
          createdAt: now,
        });
      }

      const defaultTitle =
        params.saleMode === 'single'
          ? singleMat
            ? `ขาย ${singleMat.nameTh} (${params.quantity} ${params.quantityUnit})`
            : 'ขายปุ๋ยชนิดเดียว'
          : formula
          ? `ขายปุ๋ยสูตร ${formula.code} (${mixLabel})`
          : 'ขายปุ๋ย A/B';

      const record: FinancialRecord = {
        id: finId,
        ownerId,
        type: 'income',
        category: 'fertilizer_sale',
        title: params.title.trim() || defaultTitle,
        transactionDate: params.transactionDate || now,
        amount: Number(Math.max(0, params.totalAmount).toFixed(2)),
        quantity: Math.max(0, Number(params.quantity) || 0),
        quantityUnit: params.quantityUnit || 'ชุด',
        unitPrice: Number(Math.max(0, params.unitPrice).toFixed(2)),
        materialId: singleMat ? singleMat.id : '',
        materialName: singleMat ? singleMat.nameTh : '',
        formulaId: formula ? formula.id : '',
        formulaName: formula ? formula.name : '',
        counterparty: params.customerName,
        paymentMethod: params.paymentMethod,
        referenceNo: params.referenceNo,
        stockSynced: newTxs.length > 0,
        notes: params.notes,
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      };

      if (mode === 'firebase' && user) {
        await firestoreApi.upsertFinancialRecord(record, user.uid, true);
        for (const [matId, newBalance] of updatedStockMap.entries()) {
          await firestoreApi.updateMaterialStock(matId, newBalance);
        }
        for (const tx of newTxs) {
          await firestoreApi.createTransaction(tx, user.uid);
        }
      } else {
        updateLocal((prev) => ({
          ...prev,
          financialRecords: [record, ...prev.financialRecords],
          materials:
            updatedStockMap.size > 0
              ? prev.materials.map((m) =>
                  updatedStockMap.has(m.id)
                    ? { ...m, stockGrams: updatedStockMap.get(m.id)!, updatedAt: now }
                    : m
                )
              : prev.materials,
          transactions: newTxs.length > 0 ? [...newTxs, ...prev.transactions] : prev.transactions,
        }));
      }

      pushToast({
        type: 'success',
        title: 'บันทึกรายรับขายปุ๋ยสำเร็จ',
        detail:
          newTxs.length > 0
            ? `${record.title} · +${record.amount.toLocaleString()} บาท (ตัดสต็อก ${newTxs.length} รายการ)`
            : `${record.title} · +${record.amount.toLocaleString()} บาท`,
      });
    },
    [dataset.formulas, materialsMap, ownerId, mode, user, updateLocal, pushToast]
  );

  const saveFinancialRecord = useCallback(
    async (record: FinancialRecord, isNew: boolean) => {
      const now = new Date().toISOString();
      const entry: FinancialRecord = {
        ...record,
        ownerId,
        createdAt: isNew ? now : record.createdAt || now,
        updatedAt: now,
      };
      if (mode === 'firebase' && user) {
        await firestoreApi.upsertFinancialRecord(entry, user.uid, isNew);
      } else {
        updateLocal((prev) => ({
          ...prev,
          financialRecords: isNew
            ? [entry, ...prev.financialRecords]
            : prev.financialRecords.map((r) => (r.id === entry.id ? entry : r)),
        }));
      }
      pushToast({
        type: 'success',
        title: isNew ? 'บันทึกรายการการเงินสำเร็จ' : 'อัปเดตรายการการเงินสำเร็จ',
        detail: entry.title,
      });
    },
    [ownerId, mode, user, updateLocal, pushToast]
  );

  const deleteFinancialRecord = useCallback(
    async (recordId: string) => {
      if (mode === 'firebase' && user) {
        await firestoreApi.deleteFinancialRecord(recordId);
      } else {
        updateLocal((prev) => ({
          ...prev,
          financialRecords: prev.financialRecords.filter((r) => r.id !== recordId),
        }));
      }
      pushToast({ type: 'info', title: 'ลบรายการการเงินเรียบร้อยแล้ว' });
    },
    [mode, user, updateLocal, pushToast]
  );

  const updateMaterialSellingPrice = useCallback(
    async (materialId: string, sellingPricePerKg: number | null) => {
      const mat = materialsMap.get(materialId);
      if (!mat) return;
      const now = new Date().toISOString();
      const nextVal = sellingPricePerKg === null ? null : Math.max(0, Number(sellingPricePerKg) || 0);
      if (mode === 'firebase' && user) {
        await firestoreApi.updateMaterialSellingPrice(materialId, nextVal);
      } else {
        updateLocal((prev) => ({
          ...prev,
          materials: prev.materials.map((m) =>
            m.id === materialId ? { ...m, sellingPricePerKg: nextVal, updatedAt: now } : m
          ),
        }));
      }
      pushToast({
        type: 'success',
        title: 'บันทึกราคาขายปุ๋ยชนิดเดียวสำเร็จ',
        detail:
          nextVal !== null
            ? `${mat.nameTh} · ${nextVal.toLocaleString()} บาท/กก.`
            : `${mat.nameTh} · ล้างราคาขายแล้ว`,
      });
    },
    [materialsMap, mode, user, updateLocal, pushToast]
  );

  const updateFormulaSellingPrice = useCallback(
    async (formulaId: string, sellingPricePerSet: number | null) => {
      const formula = dataset.formulas.find((f) => f.id === formulaId);
      if (!formula) return;
      const now = new Date().toISOString();
      const nextVal = sellingPricePerSet === null ? null : Math.max(0, Number(sellingPricePerSet) || 0);
      if (mode === 'firebase' && user) {
        await firestoreApi.updateFormulaSellingPrice(formulaId, nextVal);
      } else {
        updateLocal((prev) => ({
          ...prev,
          formulas: prev.formulas.map((f) =>
            f.id === formulaId ? { ...f, sellingPricePerSet: nextVal, updatedAt: now } : f
          ),
        }));
      }
      pushToast({
        type: 'success',
        title: 'บันทึกราคาขายสูตร A/B สำเร็จ',
        detail:
          nextVal !== null
            ? `${formula.code} · ${nextVal.toLocaleString()} บาท/ชุด`
            : `${formula.code} · ล้างราคาขายแล้ว`,
      });
    },
    [dataset.formulas, mode, user, updateLocal, pushToast]
  );

  const updateSettings = useCallback(
    async (partial: Partial<AppSettings>) => {
      const now = new Date().toISOString();
      const next: AppSettings = {
        ...dataset.settings,
        ...partial,
        id: ownerId,
        ownerId,
        updatedAt: now,
      };
      if (mode === 'firebase' && user) {
        setDataset((prev) => ({ ...prev, settings: next }));
        await firestoreApi.saveSettings(next, user.uid);
      } else {
        updateLocal((prev) => ({ ...prev, settings: next }));
      }
    },
    [dataset.settings, ownerId, mode, user, updateLocal]
  );

  const setUnit = useCallback(
    (u: WeightUnit) => {
      void updateSettings({ defaultUnit: u });
    },
    [updateSettings]
  );

  const toggleDarkMode = useCallback(() => {
    void updateSettings({ darkMode: !dataset.settings.darkMode });
  }, [dataset.settings.darkMode, updateSettings]);

  const importFullDataset = useCallback(
    async (data: LabDataset) => {
      if (mode === 'firebase' && user) {
        await firestoreApi.migrateDatasetToFirebase(data, user.uid);
      } else {
        saveLocalDataset(data);
        setDataset(data);
      }
      pushToast({ type: 'success', title: 'นำเข้าข้อมูลสำรองสำเร็จ' });
    },
    [mode, user, pushToast]
  );

  const resetDemoData = useCallback(() => {
    const fresh = resetLocalDataset();
    if (mode === 'demo') {
      setDataset(fresh);
    }
    pushToast({ type: 'info', title: 'รีเซ็ตข้อมูลตัวอย่างเริ่มต้นเรียบร้อยแล้ว' });
  }, [mode, pushToast]);

  const clearAllData = useCallback(async () => {
    if (mode === 'firebase' && user) {
      await firestoreApi.deleteAllOwnerData(user.uid);
      clearLocalDataset(dataset.settings);
      setDataset(createEmptyDataset(user.uid, dataset.settings));
    } else {
      const empty = clearLocalDataset(dataset.settings);
      setDataset(empty);
    }
    setSelectedFormulaId(null);
    setScalingDraft(null);
    pushToast({
      type: 'info',
      title: 'ลบข้อมูลทั้งหมดเรียบร้อยแล้ว',
      detail: 'ระบบพร้อมสำหรับเริ่มต้นบันทึกข้อมูลจริงของคุณ',
    });
  }, [mode, user, dataset.settings, pushToast]);

  const value: LabContextValue = {
    activeRoute,
    setActiveRoute,
    selectedFormulaId,
    setSelectedFormulaId,
    scalingDraft,
    setScalingDraft,
    pendingFinanceIntent,
    setPendingFinanceIntent,
    mode,
    firebaseConnected,
    firebaseError,
    authError,
    clearAuthError,
    user,
    authReady,
    loadingData,
    signIn,
    signOut,
    migrateDemoToFirebase,
    materials: dataset.materials,
    materialsMap,
    formulas: dataset.formulas,
    formulaVersions: dataset.formulaVersions,
    productions: dataset.productions,
    transactions: dataset.transactions,
    suppliers: dataset.suppliers,
    priceHistory: dataset.priceHistory,
    financialRecords: dataset.financialRecords,
    settings: dataset.settings,
    unit: dataset.settings.defaultUnit,
    setUnit,
    toggleDarkMode,
    saveMaterial,
    deleteMaterial,
    recordInventoryMovement,
    saveFormula,
    duplicateFormula,
    deleteFormula,
    createProductionBatch,
    completeProductionBatch,
    cancelProductionBatch,
    deleteProductionBatch,
    saveSupplier,
    deleteSupplier,
    recordStockPurchase,
    recordFertilizerSale,
    saveFinancialRecord,
    deleteFinancialRecord,
    updateMaterialSellingPrice,
    updateFormulaSellingPrice,
    updateSettings,
    importFullDataset,
    resetDemoData,
    clearAllData,
    toasts,
    pushToast,
    dismissToast,
  };

  return <LabContext.Provider value={value}>{children}</LabContext.Provider>;
};

export function useLab(): LabContextValue {
  const ctx = useContext(LabContext);
  if (!ctx) throw new Error('useLab must be used inside LabProvider');
  return ctx;
}
