import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Boxes,
  Calculator,
  Calendar,
  Check,
  CreditCard,
  Download,
  Edit3,
  Landmark,
  PackagePlus,
  Plus,
  Printer,
  Search,
  ShoppingBag,
  Tag,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  FinancialCategory,
  FinancialRecord,
  FinancialRecordType,
  PaymentMethod,
} from '../types/models';
import { useLab } from '../context/LabContext';
import { ConfirmDialog, EmptyState, LoadingSkeleton, Modal } from '../components/UiPrimitives';
import { calculateFormulaCost } from '../utils/calculations';
import { exportFinancialRecordsXlsx, triggerPrintDocument } from '../utils/exportUtils';
import { formatCurrency, formatDateDDMMYYYY, formatWeight, generateId } from '../utils/format';

type LedgerFilter = 'all' | 'income' | 'expense' | 'fertilizer_sale' | 'stock_purchase';
type StockPurchaseUnit = 'kg' | 'g' | 'กระสอบ 25 kg' | 'ถุง 1 kg';
type SaleMode = 'mixed_ab' | 'single';
type MixSalePart = 'ab' | 'a_only' | 'b_only';

const CATEGORY_LABELS: Record<FinancialCategory, string> = {
  fertilizer_sale: 'ขายปุ๋ย',
  stock_purchase: 'ซื้อวัตถุดิบเข้าสต็อก',
  production_cost: 'ต้นทุนการผลิต',
  other_income: 'รายรับอื่นๆ',
  other_expense: 'รายจ่ายอื่นๆ',
};

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: 'เงินสด',
  transfer: 'โอนเงิน',
  credit: 'เครดิต / วางบิล',
  other: 'อื่นๆ',
};

function todayInputValue(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isoToInputDate(iso: string): string {
  if (!iso) return todayInputValue();
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return todayInputValue();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function unitMultiplierToGrams(unitLabel: StockPurchaseUnit): number {
  switch (unitLabel) {
    case 'g':
      return 1;
    case 'กระสอบ 25 kg':
      return 25000;
    case 'ถุง 1 kg':
    case 'kg':
    default:
      return 1000;
  }
}

export const FinancePage: React.FC = () => {
  const {
    financialRecords,
    materials,
    materialsMap,
    formulas,
    settings,
    unit,
    loadingData,
    pendingFinanceIntent,
    setPendingFinanceIntent,
    recordStockPurchase,
    recordFertilizerSale,
    saveFinancialRecord,
    deleteFinancialRecord,
    updateMaterialSellingPrice,
    updateFormulaSellingPrice,
    pushToast,
  } = useLab();

  const [filter, setFilter] = useState<LedgerFilter>('all');
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState<string>('all');

  // Selling Price Catalog & Profit Analyzer State
  const [priceCatalogOpen, setPriceCatalogOpen] = useState(false);
  const [catalogTab, setCatalogTab] = useState<SaleMode>('mixed_ab');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [draftPrices, setDraftPrices] = useState<Record<string, string>>({});
  const [savingPriceKey, setSavingPriceKey] = useState<string | null>(null);
  const [analyzerOpen, setAnalyzerOpen] = useState(false);
  const [analyzerKind, setAnalyzerKind] = useState<SaleMode>('mixed_ab');
  const [analyzerTargetId, setAnalyzerTargetId] = useState<string>('');
  const [analyzerSimPrice, setAnalyzerSimPrice] = useState<string>('');
  const [analyzerSimQty, setAnalyzerSimQty] = useState<string>('10');

  // Modals
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [saleOpen, setSaleOpen] = useState(false);
  const [generalOpen, setGeneralOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<FinancialRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FinancialRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Stock Purchase Form State
  const [purMaterialId, setPurMaterialId] = useState<string>('');
  const [purUnit, setPurUnit] = useState<StockPurchaseUnit>('kg');
  const [purQty, setPurQty] = useState<string>('25');
  const [purTotalAmount, setPurTotalAmount] = useState<string>('0');
  const [purPayment, setPurPayment] = useState<PaymentMethod>('transfer');
  const [purDate, setPurDate] = useState<string>(todayInputValue());
  const [purNotes, setPurNotes] = useState<string>('');
  const [purSyncStock, setPurSyncStock] = useState<boolean>(true);
  const [purUpdatePrice, setPurUpdatePrice] = useState<boolean>(true);

  // Fertilizer Sale Form State
  const [saleMode, setSaleMode] = useState<SaleMode>('mixed_ab');
  const [saleMaterialId, setSaleMaterialId] = useState<string>('');
  const [saleSingleUnit, setSaleSingleUnit] = useState<StockPurchaseUnit>('kg');
  const [saleFormulaId, setSaleFormulaId] = useState<string>('');
  const [saleMixType, setSaleMixType] = useState<MixSalePart>('ab');
  const [saleTitle, setSaleTitle] = useState<string>('');
  const [saleQty, setSaleQty] = useState<string>('5');
  const [saleUnit, setSaleUnit] = useState<string>('ชุด A+B');
  const [saleTotalAmount, setSaleTotalAmount] = useState<string>('1600');
  const [salePayment, setSalePayment] = useState<PaymentMethod>('transfer');
  const [saleDate, setSaleDate] = useState<string>(todayInputValue());
  const [saleNotes, setSaleNotes] = useState<string>('');
  const [saleSyncStock, setSaleSyncStock] = useState<boolean>(true);

  // General / Edit Form State
  const [genType, setGenType] = useState<FinancialRecordType>('expense');
  const [genCategory, setGenCategory] = useState<FinancialCategory>('other_expense');
  const [genTitle, setGenTitle] = useState<string>('');
  const [genAmount, setGenAmount] = useState<string>('0');
  const [genQty, setGenQty] = useState<string>('1');
  const [genQtyUnit, setGenQtyUnit] = useState<string>('รายการ');
  const [genCounterparty, setGenCounterparty] = useState<string>('');
  const [genPayment, setGenPayment] = useState<PaymentMethod>('transfer');
  const [genRef, setGenRef] = useState<string>('');
  const [genDate, setGenDate] = useState<string>(todayInputValue());
  const [genNotes, setGenNotes] = useState<string>('');

  const openStockPurchaseModal = (preselectMaterialId?: string) => {
    const targetMat =
      materials.find((m) => m.id === preselectMaterialId) || materials[0] || null;
    const defaultUnit: StockPurchaseUnit =
      targetMat?.purchaseUnit === 'bag_25kg'
        ? 'กระสอบ 25 kg'
        : targetMat?.purchaseUnit === 'bag_1kg'
        ? 'ถุง 1 kg'
        : targetMat?.purchaseUnit === 'g'
        ? 'g'
        : 'kg';
    const defaultQty = defaultUnit === 'กระสอบ 25 kg' ? 1 : 25;
    const grams = defaultQty * unitMultiplierToGrams(defaultUnit);
    const priceKg = targetMat?.pricePerKg ?? 0;
    const estTotal = (grams / 1000) * priceKg;

    setPurMaterialId(targetMat?.id || '');
    setPurUnit(defaultUnit);
    setPurQty(String(defaultQty));
    setPurTotalAmount(estTotal > 0 ? estTotal.toFixed(2) : '');
    setPurPayment('transfer');
    setPurDate(todayInputValue());
    setPurNotes('');
    setPurSyncStock(true);
    setPurUpdatePrice(true);
    setPurchaseOpen(true);
  };

  const openFertilizerSaleModal = (opts?: {
    mode?: SaleMode;
    formulaId?: string;
    materialId?: string;
  }) => {
    const modeChoice: SaleMode = opts?.mode || 'mixed_ab';
    const targetFormula =
      formulas.find((f) => f.id === opts?.formulaId) ||
      formulas.find((f) => f.status === 'active') ||
      formulas[0] ||
      null;
    const targetMat =
      materials.find((m) => m.id === opts?.materialId) || materials[0] || null;

    setSaleMode(modeChoice);
    setSaleMixType('ab');
    setSaleFormulaId(targetFormula?.id || '');
    setSaleMaterialId(targetMat?.id || '');
    setSaleSingleUnit('kg');
    setSaleUnit('ชุด A+B');

    if (modeChoice === 'single') {
      const qty = 5;
      const savedPrice = targetMat?.sellingPricePerKg ?? 0;
      setSaleTitle(targetMat ? `ขาย ${targetMat.nameTh}` : 'ขายปุ๋ยชนิดเดียว');
      setSaleQty(String(qty));
      setSaleTotalAmount(savedPrice > 0 ? (qty * savedPrice).toFixed(2) : '');
    } else {
      const qty = 5;
      const savedSetPrice = targetFormula?.sellingPricePerSet ?? 0;
      setSaleTitle(
        targetFormula ? `ขายปุ๋ยสูตร ${targetFormula.code} (ชุด A+B)` : 'ขายชุดปุ๋ย A+B'
      );
      setSaleQty(String(qty));
      setSaleTotalAmount(savedSetPrice > 0 ? (qty * savedSetPrice).toFixed(2) : '');
    }

    setSalePayment('transfer');
    setSaleDate(todayInputValue());
    setSaleNotes('');
    setSaleSyncStock(true);
    setSaleOpen(true);
  };

  const openPriceAnalyzer = (kind: SaleMode, id?: string) => {
    setAnalyzerKind(kind);
    if (kind === 'single') {
      const mat = materials.find((m) => m.id === id) || materials[0] || null;
      setAnalyzerTargetId(mat?.id || '');
      const initialPrice =
        mat?.sellingPricePerKg && mat.sellingPricePerKg > 0
          ? mat.sellingPricePerKg
          : mat
          ? Number((mat.pricePerKg * 1.4).toFixed(2))
          : 0;
      setAnalyzerSimPrice(initialPrice > 0 ? String(initialPrice) : '');
    } else {
      const formula = formulas.find((f) => f.id === id) || formulas[0] || null;
      setAnalyzerTargetId(formula?.id || '');
      if (formula) {
        const c = calculateFormulaCost(formula.itemsA, formula.itemsB, materialsMap);
        const matCost = c.materialCostA.plus(c.materialCostB).toNumber();
        const initialPrice =
          formula.sellingPricePerSet && formula.sellingPricePerSet > 0
            ? formula.sellingPricePerSet
            : matCost > 0
            ? Math.round(matCost * 1.4)
            : 0;
        setAnalyzerSimPrice(initialPrice > 0 ? String(initialPrice) : '');
      } else {
        setAnalyzerSimPrice('');
      }
    }
    setAnalyzerSimQty('10');
    setAnalyzerOpen(true);
  };

  const openGeneralModal = (record?: FinancialRecord) => {
    if (record) {
      setEditingRecord(record);
      setGenType(record.type);
      setGenCategory(record.category);
      setGenTitle(record.title);
      setGenAmount(String(record.amount));
      setGenQty(String(record.quantity || 1));
      setGenQtyUnit(record.quantityUnit || 'รายการ');
      setGenCounterparty(record.counterparty || '');
      setGenPayment(record.paymentMethod);
      setGenRef(record.referenceNo || '');
      setGenDate(isoToInputDate(record.transactionDate));
      setGenNotes(record.notes || '');
    } else {
      setEditingRecord(null);
      setGenType('expense');
      setGenCategory('other_expense');
      setGenTitle('');
      setGenAmount('');
      setGenQty('1');
      setGenQtyUnit('รายการ');
      setGenCounterparty('');
      setGenPayment('transfer');
      setGenRef('');
      setGenDate(todayInputValue());
      setGenNotes('');
    }
    setGeneralOpen(true);
  };

  // Handle cross-page deep-link intents from Dashboard or Inventory
  useEffect(() => {
    if (!pendingFinanceIntent) return;
    if (pendingFinanceIntent.action === 'stock_purchase') {
      openStockPurchaseModal(pendingFinanceIntent.materialId);
    } else if (pendingFinanceIntent.action === 'fertilizer_sale') {
      openFertilizerSaleModal();
    } else {
      openGeneralModal();
    }
    setPendingFinanceIntent(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingFinanceIntent]);

  // Available months for selector
  const availableMonths = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of financialRecords) {
      const d = new Date(r.transactionDate);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });
      map.set(key, label);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [financialRecords]);

  // Summary metrics + chart + filtered rows
  const analytics = useMemo(() => {
    const inPeriod = financialRecords.filter((r) => {
      if (monthFilter === 'all') return true;
      const d = new Date(r.transactionDate);
      if (Number.isNaN(d.getTime())) return false;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      return key === monthFilter;
    });

    let totalIncome = 0;
    let incomeTransferTotal = 0;
    let incomeCashTotal = 0;
    let incomeOtherTotal = 0;
    let totalExpense = 0;
    let stockPurchaseTotal = 0;
    let fertilizerSaleTotal = 0;

    for (const r of inPeriod) {
      if (r.type === 'income') {
        totalIncome += r.amount;
        if (r.paymentMethod === 'transfer') {
          incomeTransferTotal += r.amount;
        } else if (r.paymentMethod === 'cash') {
          incomeCashTotal += r.amount;
        } else {
          incomeOtherTotal += r.amount;
        }
        if (r.category === 'fertilizer_sale') fertilizerSaleTotal += r.amount;
      } else {
        totalExpense += r.amount;
        if (r.category === 'stock_purchase') stockPurchaseTotal += r.amount;
      }
    }

    const netCashflow = totalIncome - totalExpense;

    // Monthly chart across all records (up to last 6 months)
    const monthBuckets = new Map<
      string,
      { month: string; sortKey: string; รายรับ: number; รายจ่าย: number }
    >();
    for (const r of financialRecords) {
      const d = new Date(r.transactionDate);
      if (Number.isNaN(d.getTime())) continue;
      const sortKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('th-TH', { month: 'short', year: '2-digit' });
      const prev = monthBuckets.get(sortKey) || { month: label, sortKey, รายรับ: 0, รายจ่าย: 0 };
      if (r.type === 'income') prev.รายรับ += r.amount;
      else prev.รายจ่าย += r.amount;
      monthBuckets.set(sortKey, prev);
    }
    const monthlyChart = Array.from(monthBuckets.values())
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
      .slice(-6)
      .map((b) => ({
        month: b.month,
        รายรับ: Number(b.รายรับ.toFixed(2)),
        รายจ่าย: Number(b.รายจ่าย.toFixed(2)),
      }));

    // Filtered rows for ledger
    const q = search.trim().toLowerCase();
    const filtered = inPeriod
      .filter((r) => {
        if (filter === 'income') return r.type === 'income';
        if (filter === 'expense') return r.type === 'expense';
        if (filter === 'fertilizer_sale') return r.category === 'fertilizer_sale';
        if (filter === 'stock_purchase') return r.category === 'stock_purchase';
        return true;
      })
      .filter((r) => {
        if (!q) return true;
        return (
          r.title.toLowerCase().includes(q) ||
          r.counterparty.toLowerCase().includes(q) ||
          r.referenceNo.toLowerCase().includes(q) ||
          r.materialName.toLowerCase().includes(q) ||
          r.formulaName.toLowerCase().includes(q) ||
          r.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.transactionDate).getTime() - new Date(a.transactionDate).getTime());

    return {
      totalIncome,
      incomeTransferTotal,
      incomeCashTotal,
      incomeOtherTotal,
      totalExpense,
      stockPurchaseTotal,
      fertilizerSaleTotal,
      netCashflow,
      monthlyChart,
      filtered,
    };
  }, [financialRecords, monthFilter, filter, search]);

  const lowStockMaterials = useMemo(
    () =>
      materials
        .filter((m) => m.stockGrams <= m.minStockGrams)
        .sort((a, b) => a.stockGrams - b.stockGrams),
    [materials]
  );

  // Selected material preview for Stock Purchase modal
  const selectedPurchaseMat = materialsMap.get(purMaterialId);
  const purchaseGrams = useMemo(() => {
    const qtyNum = Number(purQty) || 0;
    return Math.max(0, qtyNum * unitMultiplierToGrams(purUnit));
  }, [purQty, purUnit]);

  const computedPricePerKg = useMemo(() => {
    const totalNum = Number(purTotalAmount) || 0;
    const totalKg = purchaseGrams / 1000;
    if (totalKg <= 0 || totalNum <= 0) return 0;
    return Number((totalNum / totalKg).toFixed(2));
  }, [purTotalAmount, purchaseGrams]);

  const computedSaleUnitPrice = useMemo(() => {
    const qtyNum = Number(saleQty) || 0;
    const totalNum = Number(saleTotalAmount) || 0;
    if (qtyNum <= 0 || totalNum <= 0) return 0;
    return Number((totalNum / qtyNum).toFixed(2));
  }, [saleQty, saleTotalAmount]);

  const selectedSaleMat = materialsMap.get(saleMaterialId);
  const saleSingleGrams = useMemo(() => {
    const qtyNum = Number(saleQty) || 0;
    return Math.max(0, qtyNum * unitMultiplierToGrams(saleSingleUnit));
  }, [saleQty, saleSingleUnit]);

  const computedSinglePricePerKg = useMemo(() => {
    const totalNum = Number(saleTotalAmount) || 0;
    const totalKg = saleSingleGrams / 1000;
    if (totalKg <= 0 || totalNum <= 0) return 0;
    return Number((totalNum / totalKg).toFixed(2));
  }, [saleTotalAmount, saleSingleGrams]);

  // Selected formula cost & ingredient deduction preview (RAW MATERIAL COST ONLY)
  const selectedSaleFormula = useMemo(
    () => formulas.find((f) => f.id === saleFormulaId) || null,
    [formulas, saleFormulaId]
  );

  const mixedSaleDeductionPreview = useMemo(() => {
    if (saleMode !== 'mixed_ab' || !selectedSaleFormula) return null;
    const qtySets = Math.max(0, Number(saleQty) || 0);
    const items = [
      ...(saleMixType === 'ab' || saleMixType === 'a_only' ? selectedSaleFormula.itemsA : []),
      ...(saleMixType === 'ab' || saleMixType === 'b_only' ? selectedSaleFormula.itemsB : []),
    ];
    const usageMap = new Map<string, number>();
    for (const item of items) {
      const used = Math.max(0, item.weightGrams) * qtySets;
      if (used > 0) {
        usageMap.set(item.materialId, (usageMap.get(item.materialId) || 0) + used);
      }
    }
    const rows = Array.from(usageMap.entries()).map(([matId, reqGrams]) => {
      const mat = materialsMap.get(matId);
      const stockGrams = mat?.stockGrams ?? 0;
      const cost = mat ? (reqGrams / 1000) * mat.pricePerKg : 0;
      return {
        matId,
        name: mat?.nameTh || matId,
        reqGrams,
        stockGrams,
        insufficient: !mat || stockGrams < reqGrams,
        cost,
      };
    });
    const materialCostTotal = rows.reduce((s, r) => s + r.cost, 0);
    const totalWeightKg = rows.reduce((s, r) => s + r.reqGrams, 0) / 1000;
    const materialCostPerKg = totalWeightKg > 0 ? materialCostTotal / totalWeightKg : 0;
    const totalRevenue = Number(saleTotalAmount) || 0;
    const estProfit = totalRevenue > 0 ? totalRevenue - materialCostTotal : null;
    return {
      rows,
      insufficientCount: rows.filter((r) => r.insufficient).length,
      materialCostTotal,
      materialCostPerKg,
      estProfit,
    };
  }, [saleMode, selectedSaleFormula, saleQty, saleMixType, materialsMap, saleTotalAmount]);

  // Price Catalog rows (comparing strictly against raw material cost only)
  const formulaPriceRows = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return formulas
      .filter((f) => {
        if (!q) return true;
        return (
          f.code.toLowerCase().includes(q) ||
          f.name.toLowerCase().includes(q)
        );
      })
      .map((f) => {
        const c = calculateFormulaCost(f.itemsA, f.itemsB, materialsMap);
        const rawCostPerSet = c.materialCostA.plus(c.materialCostB).toNumber();
        const totalKg = c.totalWeightKg.toNumber();
        const rawCostPerKg = totalKg > 0 ? rawCostPerSet / totalKg : 0;
        const draftKey = `f_${f.id}`;
        const hasDraft = draftKey in draftPrices;
        const rawDraftVal = hasDraft
          ? draftPrices[draftKey]
          : f.sellingPricePerSet != null && f.sellingPricePerSet > 0
          ? String(f.sellingPricePerSet)
          : '';
        const activePrice = rawDraftVal.trim() !== '' ? Number(rawDraftVal) : null;
        const validPrice = activePrice !== null && Number.isFinite(activePrice) && activePrice > 0 ? activePrice : null;
        const profitPerSet = validPrice !== null ? validPrice - rawCostPerSet : null;
        const marginPct = validPrice !== null && profitPerSet !== null ? (profitPerSet / validPrice) * 100 : null;
        const sellingPerKg = validPrice !== null && totalKg > 0 ? validPrice / totalKg : null;
        return {
          formula: f,
          draftKey,
          hasDraft,
          inputValue: rawDraftVal,
          totalKg,
          rawCostPerSet,
          rawCostPerKg,
          savedPrice: f.sellingPricePerSet ?? null,
          validPrice,
          profitPerSet,
          marginPct,
          sellingPerKg,
        };
      });
  }, [formulas, materialsMap, catalogSearch, draftPrices]);

  const materialPriceRows = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return materials
      .filter((m) => {
        if (!q) return true;
        return (
          m.nameTh.toLowerCase().includes(q) ||
          m.nameEn.toLowerCase().includes(q) ||
          m.chemicalFormula.toLowerCase().includes(q)
        );
      })
      .map((m) => {
        const rawCostPerKg = m.pricePerKg;
        const draftKey = `m_${m.id}`;
        const hasDraft = draftKey in draftPrices;
        const rawDraftVal = hasDraft
          ? draftPrices[draftKey]
          : m.sellingPricePerKg != null && m.sellingPricePerKg > 0
          ? String(m.sellingPricePerKg)
          : '';
        const activePrice = rawDraftVal.trim() !== '' ? Number(rawDraftVal) : null;
        const validPrice = activePrice !== null && Number.isFinite(activePrice) && activePrice > 0 ? activePrice : null;
        const profitPerKg = validPrice !== null ? validPrice - rawCostPerKg : null;
        const marginPct = validPrice !== null && profitPerKg !== null ? (profitPerKg / validPrice) * 100 : null;
        return {
          material: m,
          draftKey,
          hasDraft,
          inputValue: rawDraftVal,
          rawCostPerKg,
          savedPrice: m.sellingPricePerKg ?? null,
          validPrice,
          profitPerKg,
          marginPct,
        };
      });
  }, [materials, catalogSearch, draftPrices]);

  // What-If Pricing Analyzer computations (raw material cost only)
  const analyzerMetrics = useMemo(() => {
    const simPrice = Number(analyzerSimPrice) || 0;
    const simQty = Math.max(0, Number(analyzerSimQty) || 0);
    if (analyzerKind === 'single') {
      const mat = materialsMap.get(analyzerTargetId) || materials[0] || null;
      if (!mat) return null;
      const unitCost = mat.pricePerKg;
      const unitProfit = simPrice > 0 ? simPrice - unitCost : 0;
      const markupPct = unitCost > 0 && simPrice > 0 ? (unitProfit / unitCost) * 100 : 0;
      const marginPct = simPrice > 0 ? (unitProfit / simPrice) * 100 : 0;
      return {
        kind: 'single' as const,
        id: mat.id,
        label: mat.nameTh,
        subLabel: `${mat.chemicalFormula || mat.nameEn} · คงเหลือ ${formatWeight(mat.stockGrams, unit, settings.decimalPlaces)}`,
        unitLabel: 'kg',
        unitCost,
        costPerKg: unitCost,
        totalKg: 1,
        savedPrice: mat.sellingPricePerKg ?? null,
        simPrice,
        simQty,
        unitProfit,
        markupPct,
        marginPct,
        totalRevenue: simPrice * simQty,
        totalCost: unitCost * simQty,
        totalProfit: unitProfit * simQty,
      };
    }

    const formula = formulas.find((f) => f.id === analyzerTargetId) || formulas[0] || null;
    if (!formula) return null;
    const c = calculateFormulaCost(formula.itemsA, formula.itemsB, materialsMap);
    const unitCost = c.materialCostA.plus(c.materialCostB).toNumber();
    const totalKg = c.totalWeightKg.toNumber();
    const costPerKg = totalKg > 0 ? unitCost / totalKg : 0;
    const unitProfit = simPrice > 0 ? simPrice - unitCost : 0;
    const markupPct = unitCost > 0 && simPrice > 0 ? (unitProfit / unitCost) * 100 : 0;
    const marginPct = simPrice > 0 ? (unitProfit / simPrice) * 100 : 0;
    return {
      kind: 'mixed_ab' as const,
      id: formula.id,
      label: `${formula.code} — ${formula.name}`,
      subLabel: `น้ำหนักรวมต่อชุด ${totalKg.toFixed(2)} kg (เทียบเฉพาะต้นทุนเนื้อปุ๋ย)`,
      unitLabel: 'ชุด',
      unitCost,
      costPerKg,
      totalKg,
      savedPrice: formula.sellingPricePerSet ?? null,
      simPrice,
      simQty,
      unitProfit,
      markupPct,
      marginPct,
      totalRevenue: simPrice * simQty,
      totalCost: unitCost * simQty,
      totalProfit: unitProfit * simQty,
    };
  }, [analyzerKind, analyzerTargetId, analyzerSimPrice, analyzerSimQty, materialsMap, materials, formulas, unit, settings.decimalPlaces]);

  const handleSaveInlinePrice = async (kind: SaleMode, id: string, draftKey: string, rawVal: string) => {
    const trimmed = rawVal.trim();
    const num = trimmed === '' ? null : Number(trimmed);
    if (num !== null && (!Number.isFinite(num) || num < 0)) {
      pushToast({ type: 'warning', title: 'กรุณาระบุราคาขายเป็นตัวเลขที่ถูกต้อง' });
      return;
    }
    setSavingPriceKey(draftKey);
    try {
      if (kind === 'single') {
        await updateMaterialSellingPrice(id, num);
      } else {
        await updateFormulaSellingPrice(id, num);
      }
      setDraftPrices((prev) => {
        const next = { ...prev };
        delete next[draftKey];
        return next;
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'บันทึกราคาขายไม่สำเร็จ',
        detail: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingPriceKey(null);
    }
  };

  const handleSubmitStockPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!purMaterialId) {
      pushToast({ type: 'warning', title: 'กรุณาเลือกวัตถุดิบที่สั่งซื้อ' });
      return;
    }
    const qtyNum = Number(purQty);
    const totalNum = Number(purTotalAmount);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      pushToast({ type: 'warning', title: 'กรุณาระบุปริมาณที่สั่งซื้อให้ถูกต้อง' });
      return;
    }
    if (!Number.isFinite(totalNum) || totalNum <= 0) {
      pushToast({ type: 'warning', title: 'กรุณาระบุยอดจ่ายรวมสุทธิให้มากกว่า 0 บาท' });
      return;
    }

    setSubmitting(true);
    try {
      await recordStockPurchase({
        materialId: purMaterialId,
        quantityGrams: purchaseGrams,
        quantityDisplay: qtyNum,
        quantityUnit: purUnit,
        unitPricePerKg: computedPricePerKg,
        totalAmount: totalNum,
        supplierName: '',
        paymentMethod: purPayment,
        referenceNo: '',
        transactionDate: new Date(`${purDate}T10:00:00`).toISOString(),
        notes: purNotes.trim(),
        syncStock: purSyncStock,
        updateMaterialPrice: purUpdatePrice,
      });
      setPurchaseOpen(false);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'บันทึกรายจ่ายซื้อสต็อกไม่สำเร็จ',
        detail: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitFertilizerSale = async (e: React.FormEvent) => {
    e.preventDefault();
    const qtyNum = Number(saleQty);
    const totalNum = Number(saleTotalAmount);
    if (saleMode === 'single' && !saleMaterialId) {
      pushToast({ type: 'warning', title: 'กรุณาเลือกปุ๋ย / วัตถุดิบที่ต้องการขาย' });
      return;
    }
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      pushToast({ type: 'warning', title: 'กรุณาระบุจำนวนที่ขายให้มากกว่า 0' });
      return;
    }
    if (!Number.isFinite(totalNum) || totalNum <= 0) {
      pushToast({ type: 'warning', title: 'กรุณาระบุยอดขายให้มากกว่า 0 บาท' });
      return;
    }

    setSubmitting(true);
    try {
      await recordFertilizerSale({
        saleMode,
        materialId: saleMode === 'single' ? saleMaterialId : undefined,
        quantityGrams: saleMode === 'single' ? saleSingleGrams : undefined,
        formulaId: saleMode === 'mixed_ab' ? saleFormulaId : undefined,
        mixType: saleMode === 'mixed_ab' ? saleMixType : undefined,
        title: saleTitle.trim(),
        quantity: qtyNum,
        quantityUnit: saleMode === 'single' ? saleSingleUnit : saleUnit.trim() || 'ชุด A+B',
        unitPrice: computedSaleUnitPrice,
        totalAmount: totalNum,
        customerName: '',
        paymentMethod: salePayment,
        referenceNo: '',
        transactionDate: new Date(`${saleDate}T14:00:00`).toISOString(),
        notes: saleNotes.trim(),
        syncStock: saleSyncStock,
      });
      setSaleOpen(false);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'บันทึกรายรับขายปุ๋ยไม่สำเร็จ',
        detail: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitGeneralOrEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genTitle.trim()) {
      pushToast({ type: 'warning', title: 'กรุณาระบุชื่อรายการ' });
      return;
    }
    const amt = Number(genAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      pushToast({ type: 'warning', title: 'กรุณาระบุจำนวนเงินให้ถูกต้อง' });
      return;
    }

    setSubmitting(true);
    try {
      const qtyNum = Math.max(0, Number(genQty) || 1);
      const record: FinancialRecord = editingRecord
        ? {
            ...editingRecord,
            type: genType,
            category: genCategory,
            title: genTitle.trim(),
            transactionDate: new Date(`${genDate}T12:00:00`).toISOString(),
            amount: Number(amt.toFixed(2)),
            quantity: qtyNum,
            quantityUnit: genQtyUnit.trim() || 'รายการ',
            unitPrice: qtyNum > 0 ? Number((amt / qtyNum).toFixed(2)) : Number(amt.toFixed(2)),
            counterparty: genCounterparty.trim(),
            paymentMethod: genPayment,
            referenceNo: genRef.trim(),
            notes: genNotes.trim(),
          }
        : {
            id: generateId('fin'),
            ownerId: '',
            type: genType,
            category: genCategory,
            title: genTitle.trim(),
            transactionDate: new Date(`${genDate}T12:00:00`).toISOString(),
            amount: Number(amt.toFixed(2)),
            quantity: qtyNum,
            quantityUnit: genQtyUnit.trim() || 'รายการ',
            unitPrice: qtyNum > 0 ? Number((amt / qtyNum).toFixed(2)) : Number(amt.toFixed(2)),
            materialId: '',
            materialName: '',
            formulaId: '',
            formulaName: '',
            counterparty: genCounterparty.trim(),
            paymentMethod: genPayment,
            referenceNo: genRef.trim(),
            stockSynced: false,
            notes: genNotes.trim(),
            isDemo: false,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };

      await saveFinancialRecord(record, !editingRecord);
      setGeneralOpen(false);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'บันทึกรายการไม่สำเร็จ',
        detail: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingData) {
    return <LoadingSkeleton rows={6} />;
  }

  return (
    <div className="space-y-6">
      {/* Print Header */}
      <div className="hidden print-only border-b border-gray-300 pb-3 mb-4">
        <h1 className="text-xl font-bold">
          {settings.systemName} — รายงานรายรับ-รายจ่าย (ซื้อเข้าสต็อก & ขายปุ๋ย A/B)
        </h1>
        <p className="text-xs text-gray-600 mt-1">
          วันที่พิมพ์: {formatDateDDMMYYYY(new Date())} · จำนวน {analytics.filtered.length} รายการ
        </p>
      </div>

      {/* Header + Action Buttons */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
        <div>
          <p className="text-xs font-medium tracking-wide text-[#536968] dark:text-[#97AEAC]">
            Cashflow · Stock Purchasing · Fertilizer Sales
          </p>
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-[#102423] dark:text-[#EEF4F3] mt-0.5">
            บัญชีรายรับ-รายจ่าย (ซื้อเข้าสต๊อก & ขายปุ๋ย)
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openFertilizerSaleModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] shadow-sm transition-colors whitespace-nowrap shrink-0"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>+ ขายปุ๋ย A/B</span>
          </button>
          <button
            type="button"
            onClick={() => openStockPurchaseModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-full glass-surface text-[#0F2D2B] dark:text-[#EEF4F3] hover:bg-white dark:hover:bg-white/15 transition-colors whitespace-nowrap shrink-0"
          >
            <PackagePlus className="w-4 h-4" />
            <span>+ ซื้อปุ๋ยเข้าสต๊อก</span>
          </button>
          <button
            type="button"
            onClick={() => openGeneralModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-full glass-surface text-[#314A48] dark:text-[#CFE3E0] hover:bg-white dark:hover:bg-white/15 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>รายรับ/จ่ายอื่น</span>
          </button>
          <button
            type="button"
            onClick={() => setPriceCatalogOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold rounded-full glass-surface text-[#0F2D2B] dark:text-[#EEF4F3] hover:bg-white dark:hover:bg-white/15 transition-colors whitespace-nowrap shrink-0"
          >
            <Tag className="w-4 h-4" />
            <span>ราคาขาย & กำไร</span>
          </button>
          <button
            type="button"
            onClick={() => exportFinancialRecordsXlsx(analytics.filtered)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-full glass-surface text-[#314A48] dark:text-[#CFE3E0] hover:bg-white dark:hover:bg-white/15 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={triggerPrintDocument}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-full glass-surface text-[#314A48] dark:text-[#CFE3E0] hover:bg-white dark:hover:bg-white/15 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            <span>พิมพ์</span>
          </button>
        </div>
      </div>

      {/* 4 Frosted KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="glass-surface rounded-[26px] p-5 flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-xs text-[#536968] dark:text-[#97AEAC]">รายรับทั้งหมด</p>
            <p className="text-2xl font-mono font-bold tabular-nums text-[#0F2D2B] dark:text-[#B4DFDA] mt-1">
              {formatCurrency(analytics.totalIncome, settings.currency)}
            </p>
            <div className="mt-2 pt-2 border-t border-[#D4DFDE]/75 dark:border-white/10 space-y-1 text-[11px]">
              <div className="flex items-center justify-between gap-2 text-[#536968] dark:text-[#97AEAC]">
                <span>โอนเงิน</span>
                <span className="font-mono font-semibold tabular-nums text-[#0F514C] dark:text-[#9FD1CC] whitespace-nowrap">
                  {formatCurrency(analytics.incomeTransferTotal, settings.currency)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[#536968] dark:text-[#97AEAC]">
                <span>เงินสด</span>
                <span className="font-mono font-semibold tabular-nums text-[#102423] dark:text-[#EEF4F3] whitespace-nowrap">
                  {formatCurrency(analytics.incomeCashTotal, settings.currency)}
                </span>
              </div>
              {analytics.incomeOtherTotal > 0 && (
                <div className="flex items-center justify-between gap-2 text-[#536968] dark:text-[#97AEAC]">
                  <span>อื่นๆ / เครดิต</span>
                  <span className="font-mono font-semibold tabular-nums text-[#102423] dark:text-[#EEF4F3] whitespace-nowrap">
                    {formatCurrency(analytics.incomeOtherTotal, settings.currency)}
                  </span>
                </div>
              )}
            </div>
          </div>
          <div className="w-10 h-10 rounded-full bg-[#E3F1EE] dark:bg-[#1E403D] text-[#0F514C] dark:text-[#9FD1CC] flex items-center justify-center shrink-0">
            <ArrowDownLeft className="w-4 h-4" />
          </div>
        </div>

        <div className="glass-surface rounded-[26px] p-5 flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-[#536968] dark:text-[#97AEAC]">รายจ่ายทั้งหมด</p>
            <p className="text-2xl font-mono font-bold tabular-nums text-[#102423] dark:text-[#EEF4F3] mt-1">
              {formatCurrency(analytics.totalExpense, settings.currency)}
            </p>
            <p className="text-[11px] text-[#536968] dark:text-[#97AEAC] mt-1">
              รวมค่าสารและค่าใช้จ่ายอื่นๆ
            </p>
          </div>
          <div className="w-10 h-10 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
            <ArrowUpRight className="w-4 h-4" />
          </div>
        </div>

        <div className="glass-surface rounded-[26px] p-5 flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-[#536968] dark:text-[#97AEAC]">ซื้อวัตถุดิบเข้าสต๊อก</p>
            <p className="text-2xl font-mono font-bold tabular-nums text-[#102423] dark:text-[#EEF4F3] mt-1">
              {formatCurrency(analytics.stockPurchaseTotal, settings.currency)}
            </p>
            <p className="text-[11px] text-[#536968] dark:text-[#97AEAC] mt-1">
              ซิงค์ยอดเข้าคลังสารเคมี
            </p>
          </div>
          <div className="w-10 h-10 rounded-full bg-[#E8EFEF] dark:bg-white/10 text-[#1F4A47] dark:text-[#B4DFDA] flex items-center justify-center shrink-0">
            <Boxes className="w-4 h-4" />
          </div>
        </div>

        <div className="rounded-[26px] p-5 bg-gradient-to-br from-[#0F2D2B] via-[#1C4744] to-[#3A6562] text-white shadow-[0_14px_34px_-14px_rgba(15,45,43,0.45)] border border-white/15 flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-[#CBE3E0]">กระแสเงินสดสุทธิ</p>
            <p className="text-2xl font-mono font-bold tabular-nums text-white mt-1">
              {analytics.netCashflow >= 0 ? '+' : ''}
              {formatCurrency(analytics.netCashflow, settings.currency)}
            </p>
            <p className="text-[11px] text-[#CBE3E0] mt-1">
              {analytics.netCashflow >= 0 ? 'รายรับสูงกว่ารายจ่าย' : 'รายจ่ายสูงกว่ารายรับ'}
            </p>
          </div>
          <div className="w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center shrink-0">
            <TrendingUp className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Analytics Chart + Low-Stock Quick Restock */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 no-print">
        <div className="lg:col-span-2 glass-surface rounded-[28px] p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-[#102423] dark:text-[#EEF4F3]">
                เปรียบเทียบรายรับ – รายจ่ายรายเดือน ({settings.currency})
              </h2>
              <p className="text-xs text-[#536968] dark:text-[#97AEAC] mt-0.5">
                ติดตามยอดขายปุ๋ย A/B เทียบกับต้นทุนสั่งซื้อวัตถุดิบเข้าสต็อก
              </p>
            </div>
            <Wallet className="w-4 h-4 text-[#4A7572] dark:text-[#9FD1CC]" />
          </div>

          {analytics.monthlyChart.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-[#536968] dark:text-[#97AEAC]">
              ยังไม่มีข้อมูลรายรับ-รายจ่ายเพียงพอสำหรับแสดงกราฟ
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.monthlyChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(74,117,114,0.16)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#5B7472' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#5B7472' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `฿${v}`}
                  />
                  <Tooltip
                    formatter={(val, name) => [
                      formatCurrency(Number(val), settings.currency),
                      String(name),
                    ]}
                    contentStyle={{
                      borderRadius: '16px',
                      border: '1px solid rgba(201,214,213,0.9)',
                      backgroundColor: 'rgba(255,255,255,0.95)',
                      color: '#102423',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="รายรับ"
                    fill={settings.darkMode ? '#9FD1CC' : '#0F2D2B'}
                    radius={[10, 10, 10, 10]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="รายจ่าย"
                    fill={settings.darkMode ? 'rgba(255,255,255,0.28)' : 'rgba(15,45,43,0.22)'}
                    radius={[10, 10, 10, 10]}
                    maxBarSize={28}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Quick Restock Card */}
        <div className="glass-surface rounded-[28px] p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-base font-bold text-[#102423] dark:text-[#EEF4F3]">
                วัตถุดิบใกล้หมด / ควรสั่งซื้อเพิ่ม
              </h2>
              <span className="text-xs font-mono tabular-nums text-[#536968] dark:text-[#97AEAC]">
                {lowStockMaterials.length} รายการ
              </span>
            </div>

            {lowStockMaterials.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-sm font-semibold text-[#0F2D2B] dark:text-[#B4DFDA]">
                  สต็อกทุกรายการเพียงพอแล้ว
                </p>
                <p className="text-xs text-[#536968] dark:text-[#97AEAC]">
                  คุณยังสามารถกดสั่งซื้อวัตถุดิบเพิ่มเติมเข้าสต็อกได้ตลอดเวลา
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {lowStockMaterials.slice(0, 4).map((m) => (
                  <div
                    key={m.id}
                    className="glass-subtle rounded-2xl p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#102423] dark:text-[#EEF4F3] truncate">
                        {m.nameTh}
                      </p>
                      <p className="text-xs font-mono tabular-nums text-[#536968] dark:text-[#97AEAC]">
                        เหลือ {formatWeight(m.stockGrams, unit, settings.decimalPlaces)} ·{' '}
                        {formatCurrency(m.pricePerKg, settings.currency)}/kg
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openStockPurchaseModal(m.id)}
                      className="px-3 py-1.5 text-xs font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] transition-colors whitespace-nowrap shrink-0"
                    >
                      สั่งซื้อ
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => openStockPurchaseModal()}
            className="mt-4 w-full py-2.5 px-4 rounded-full border border-[#C6D5D4] dark:border-white/15 bg-white/75 dark:bg-white/8 hover:bg-white dark:hover:bg-white/15 text-xs font-semibold text-[#0F2D2B] dark:text-[#EEF4F3] transition-colors"
          >
            + ซื้อวัตถุดิบเข้าสต็อกรายการใหม่
          </button>
        </div>
      </div>

      {/* Filter Toolbar + Clean Card-List Ledger (Zero Horizontal Scroll) */}
      <div className="glass-surface rounded-[28px] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#102423] dark:text-[#EEF4F3]">
              ประวัติรายรับ-รายจ่าย ({analytics.filtered.length})
            </h2>
            <p className="text-xs text-[#536968] dark:text-[#97AEAC] mt-0.5">
              แยกชัดเจนระหว่างเงินโอนและเงินสด แตะปุ่มแก้ไขเพื่อเปลี่ยนช่องทางหรือรายละเอียดได้
            </p>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
          {/* Segmented Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'ทั้งหมด' },
                { id: 'fertilizer_sale', label: 'ขายปุ๋ย A/B' },
                { id: 'stock_purchase', label: 'ซื้อเข้าสต๊อก' },
                { id: 'income', label: 'รายรับทั้งหมด' },
                { id: 'expense', label: 'รายจ่ายทั้งหมด' },
              ] as { id: LedgerFilter; label: string }[]
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#0F2D2B] text-white dark:bg-[#EFF5F4] dark:text-[#0F2D2B] shadow-xs'
                      : 'bg-white/75 dark:bg-white/8 border border-[#D4DFDE] dark:border-white/12 text-[#314A48] dark:text-[#C5DAD8] hover:bg-white dark:hover:bg-white/15'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Search & Month Picker */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial sm:w-56">
              <Search className="w-3.5 h-3.5 text-[#536968] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหารายการ, สูตร, วัตถุดิบ..."
                className="w-full pl-9 pr-3.5 py-1.5 text-xs rounded-full bg-white/85 dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3] focus:outline-none focus:ring-2 focus:ring-[#2F6A65]"
              />
            </div>

            <div className="relative flex items-center">
              <Calendar className="w-3.5 h-3.5 text-[#536968] absolute left-3 pointer-events-none" />
              <select
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                aria-label="กรองตามเดือน"
                className="pl-8 pr-3 py-1.5 text-xs rounded-full bg-white/85 dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3] focus:outline-none focus:ring-2 focus:ring-[#2F6A65]"
              >
                <option value="all">ทุกเดือน</option>
                {availableMonths.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Stacked Transaction Cards */}
        {analytics.filtered.length === 0 ? (
          <EmptyState
            title="ยังไม่มีรายการรายรับ-รายจ่ายในตัวกรองนี้"
            description="เริ่มต้นบันทึกการขายปุ๋ย A/B หรือสั่งซื้อวัตถุดิบเข้าสต็อกเพื่อติดตามกำไรขาดทุนและกระแสเงินสดแบบเรียลไทม์"
            actionLabel="+ ซื้อปุ๋ยเข้าสต๊อก"
            onAction={() => openStockPurchaseModal()}
          />
        ) : (
          <div className="space-y-3">
            {analytics.filtered.map((r) => {
              const isIncome = r.type === 'income';
              const PaymentIcon =
                r.paymentMethod === 'cash'
                  ? Banknote
                  : r.paymentMethod === 'transfer'
                  ? Landmark
                  : CreditCard;

              const detailParts = [
                r.materialName || r.formulaName || r.counterparty,
                r.notes,
              ].filter(Boolean);

              return (
                <div
                  key={r.id}
                  className="rounded-[22px] p-4 bg-white/80 dark:bg-white/[0.04] border border-[#E0EBE9] dark:border-white/10 hover:bg-white dark:hover:bg-white/[0.07] transition-colors"
                >
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                        isIncome
                          ? 'bg-[#E5F2EE] dark:bg-[#1E403D] text-[#0F5C55] dark:text-[#9FD1CC]'
                          : 'bg-amber-50 dark:bg-amber-950/60 text-[#9B511E] dark:text-amber-300'
                      }`}
                    >
                      {isIncome ? (
                        <Wallet className="w-5 h-5" />
                      ) : (
                        <PackagePlus className="w-5 h-5" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="text-sm sm:text-[15px] font-bold text-[#102423] dark:text-[#EEF4F3] leading-snug break-words">
                        {r.title}
                        {r.quantity > 0 && (
                          <span className="ml-1.5 text-xs font-mono font-medium text-[#536968] dark:text-[#97AEAC]">
                            ({r.quantity} {r.quantityUnit}
                            {r.unitPrice > 0
                              ? ` × ${formatCurrency(r.unitPrice, settings.currency)}`
                              : ''}
                            )
                          </span>
                        )}
                      </p>

                      {detailParts.length > 0 && (
                        <p className="text-xs text-[#536968] dark:text-[#97AEAC] mt-0.5 break-words">
                          {detailParts.join(' · ')}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5 text-xs">
                        <span className="font-mono tabular-nums text-[#536968] dark:text-[#97AEAC]">
                          {formatDateDDMMYYYY(r.transactionDate)}
                        </span>
                        <span className="text-[#B7C8C6] dark:text-white/25">·</span>
                        <span
                          className={`font-semibold ${
                            isIncome
                              ? 'text-[#0F5C55] dark:text-[#9FD1CC]'
                              : 'text-[#9B511E] dark:text-amber-300'
                          }`}
                        >
                          {CATEGORY_LABELS[r.category]}
                        </span>
                        <span className="text-[#B7C8C6] dark:text-white/25">·</span>
                        <span className="inline-flex items-center gap-1 font-semibold text-[#102423] dark:text-[#DFECEA]">
                          <PaymentIcon className="w-3.5 h-3.5 text-[#0F5C55] dark:text-[#9FD1CC]" />
                          <span>{PAYMENT_LABELS[r.paymentMethod]}</span>
                        </span>
                        {r.stockSynced && (
                          <>
                            <span className="text-[#B7C8C6] dark:text-white/25">·</span>
                            <span className="text-[11px] text-[#536968] dark:text-[#86A19E]">
                              {isIncome ? 'ตัดสต็อกแล้ว' : 'ซิงค์เข้าคลังแล้ว'}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-[#E6F0EE] dark:border-white/8 flex items-center justify-between gap-3 sm:pl-[58px]">
                    <p
                      className={`text-base sm:text-lg font-mono font-bold tabular-nums ${
                        isIncome
                          ? 'text-[#0D5B53] dark:text-[#9FD1CC]'
                          : 'text-[#102423] dark:text-[#EEF4F3]'
                      }`}
                    >
                      {isIncome ? '+' : '-'}
                      {formatCurrency(r.amount, settings.currency)}
                    </p>

                    <div className="inline-flex items-center gap-2 no-print shrink-0">
                      <button
                        type="button"
                        onClick={() => openGeneralModal(r)}
                        aria-label="แก้ไขรายการ"
                        className="w-9 h-9 rounded-full flex items-center justify-center bg-[#EBF3F1] dark:bg-white/10 text-[#0F514C] dark:text-[#CFE3E0] hover:bg-[#DDECE9] dark:hover:bg-white/20 transition-colors"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(r)}
                        aria-label="ลบรายการ"
                        className="w-9 h-9 rounded-full flex items-center justify-center bg-red-50 dark:bg-red-950/45 text-red-600 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/70 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal 1: Buy Fertilizer / Raw Material into Stock */}
      <Modal
        open={purchaseOpen}
        onClose={() => setPurchaseOpen(false)}
        title="ซื้อปุ๋ย / วัตถุดิบเข้าสต๊อก"
        subtitle="บันทึกบิลรายจ่ายพร้อมเพิ่มน้ำหนักเข้าคลังวัตถุดิบและอัปเดตราคาทุนอัตโนมัติ"
        size="lg"
      >
        <form onSubmit={handleSubmitStockPurchase} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                เลือกวัตถุดิบ / ปุ๋ยที่จะซื้อเข้าสต๊อก
              </label>
              <select
                value={purMaterialId}
                onChange={(e) => {
                  const id = e.target.value;
                  setPurMaterialId(id);
                  const mat = materialsMap.get(id);
                  if (mat && (!purTotalAmount || Number(purTotalAmount) === 0)) {
                    const grams = (Number(purQty) || 0) * unitMultiplierToGrams(purUnit);
                    const est = (grams / 1000) * mat.pricePerKg;
                    if (est > 0) setPurTotalAmount(est.toFixed(2));
                  }
                }}
                required
                className="w-full px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nameTh} ({m.chemicalFormula || m.nameEn}) — คงเหลือ{' '}
                    {formatWeight(m.stockGrams, unit, settings.decimalPlaces)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                ปริมาณที่ซื้อ
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                value={purQty}
                onChange={(e) => setPurQty(e.target.value)}
                required
                className="w-full px-3.5 py-2 text-sm font-mono rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                หน่วยสั่งซื้อ
              </label>
              <select
                value={purUnit}
                onChange={(e) => setPurUnit(e.target.value as StockPurchaseUnit)}
                className="w-full px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              >
                <option value="kg">กิโลกรัม (kg)</option>
                <option value="g">กรัม (g)</option>
                <option value="กระสอบ 25 kg">กระสอบ 25 kg</option>
                <option value="ถุง 1 kg">ถุง 1 kg</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                ยอดจ่ายรวมสุทธิ (THB)
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                value={purTotalAmount}
                onChange={(e) => setPurTotalAmount(e.target.value)}
                placeholder="ใส่ยอดรวมที่จ่ายจริง"
                required
                className="w-full px-3.5 py-2 text-sm font-mono font-semibold rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                ราคาต่อกิโลกรัม (หารอัตโนมัติ)
              </label>
              <div className="w-full px-3.5 py-2 text-sm font-mono font-semibold rounded-xl bg-[#EDF3F2] dark:bg-white/8 border border-[#C9D6D5] dark:border-white/12 text-[#0F2D2B] dark:text-[#C4DEA4] tabular-nums">
                {computedPricePerKg > 0
                  ? `${formatCurrency(computedPricePerKg, settings.currency)} / kg`
                  : '—'}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                วันที่สั่งซื้อ
              </label>
              <input
                type="date"
                value={purDate}
                onChange={(e) => setPurDate(e.target.value)}
                required
                className="w-full px-3.5 py-2 text-sm font-mono rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                วิธีชำระเงิน
              </label>
              <select
                value={purPayment}
                onChange={(e) => setPurPayment(e.target.value as PaymentMethod)}
                className="w-full px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              >
                <option value="transfer">โอนเงิน</option>
                <option value="cash">เงินสด</option>
                <option value="credit">เครดิต / วางบิล</option>
                <option value="other">อื่นๆ</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                หมายเหตุ
              </label>
              <input
                type="text"
                value={purNotes}
                onChange={(e) => setPurNotes(e.target.value)}
                placeholder="รายละเอียด Lot, ค่าขนส่ง หรือเงื่อนไข"
                className="w-full px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              />
            </div>
          </div>

          {selectedPurchaseMat && (
            <div className="glass-subtle rounded-2xl p-3.5 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums text-[#102423] dark:text-[#EEF4F3]">
                <span>
                  เพิ่มเข้าคลัง:{' '}
                  <strong>+{formatWeight(purchaseGrams, unit, settings.decimalPlaces)}</strong>
                </span>
                <span>
                  สต็อกใหม่คาดการณ์:{' '}
                  <strong>
                    {formatWeight(
                      selectedPurchaseMat.stockGrams + (purSyncStock ? purchaseGrams : 0),
                      unit,
                      settings.decimalPlaces
                    )}
                  </strong>
                </span>
              </div>
              <label className="flex items-center gap-2 cursor-pointer text-[#314A48] dark:text-[#CFE3E0]">
                <input
                  type="checkbox"
                  checked={purSyncStock}
                  onChange={(e) => setPurSyncStock(e.target.checked)}
                  className="rounded border-[#9FB5B3]"
                />
                <span>เพิ่มน้ำหนักเข้าคลังวัตถุดิบอัตโนมัติ (Inventory Stock-In)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-[#314A48] dark:text-[#CFE3E0]">
                <input
                  type="checkbox"
                  checked={purUpdatePrice}
                  onChange={(e) => setPurUpdatePrice(e.target.checked)}
                  disabled={!purSyncStock}
                  className="rounded border-[#9FB5B3]"
                />
                <span>อัปเดตราคาต่อ กก. ในคลังและบันทึกประวัติราคาเมื่อราคาเปลี่ยน</span>
              </label>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPurchaseOpen(false)}
              className="px-4 py-2 text-sm rounded-full border border-[#C9D6D5] dark:border-white/15 text-[#314A48] dark:text-[#CFE3E0]"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:text-[#0F2D2B] disabled:opacity-60"
            >
              {submitting ? 'กำลังบันทึก...' : 'บันทึกรายจ่ายและรับเข้าสต็อก'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal 2: Fertilizer Sale (Single or Mixed A+B) */}
      <Modal
        open={saleOpen}
        onClose={() => setSaleOpen(false)}
        title="บันทึกรายรับ — ขายปุ๋ย"
        subtitle="รองรับทั้งขายปุ๋ยผสมชุด A+B (ผสมตามออเดอร์) และขายปุ๋ยชนิดเดียว พร้อมตัดสต็อกคลังอัตโนมัติ"
        size="lg"
      >
        <form onSubmit={handleSubmitFertilizerSale} className="space-y-4">
          {/* Sale Mode Switcher */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#EDF3F2] dark:bg-white/6 border border-[#D4DFDE] dark:border-white/10">
            <button
              type="button"
              onClick={() => {
                setSaleMode('mixed_ab');
                setSaleMixType('ab');
                setSaleUnit('ชุด A+B');
                const qty = 5;
                setSaleQty(String(qty));
                const f = formulas.find((item) => item.id === saleFormulaId) || formulas[0] || null;
                if (f) {
                  setSaleFormulaId(f.id);
                  setSaleTitle(`ขายปุ๋ยสูตร ${f.code} (ชุด A+B)`);
                  setSaleTotalAmount(
                    f.sellingPricePerSet && f.sellingPricePerSet > 0
                      ? (qty * f.sellingPricePerSet).toFixed(2)
                      : ''
                  );
                } else {
                  setSaleTitle('ขายชุดปุ๋ย A+B');
                  setSaleTotalAmount('');
                }
              }}
              className={`py-2 px-3 rounded-xl text-xs font-semibold transition-all ${
                saleMode === 'mixed_ab'
                  ? 'bg-[#0F2D2B] text-white dark:bg-[#C3DDA4] dark:text-[#0B1811] shadow-xs'
                  : 'text-[#314A48] dark:text-[#CFE3E0] hover:bg-white/60 dark:hover:bg-white/8'
              }`}
            >
              ปุ๋ยผสมสูตร (ชุด A+B)
            </button>
            <button
              type="button"
              onClick={() => {
                setSaleMode('single');
                const qty = 5;
                setSaleQty(String(qty));
                setSaleSingleUnit('kg');
                const m = materialsMap.get(saleMaterialId) || materials[0] || null;
                if (m) {
                  setSaleMaterialId(m.id);
                  setSaleTitle(`ขาย ${m.nameTh}`);
                  setSaleTotalAmount(
                    m.sellingPricePerKg && m.sellingPricePerKg > 0
                      ? (qty * m.sellingPricePerKg).toFixed(2)
                      : ''
                  );
                } else {
                  setSaleTitle('ขายปุ๋ยชนิดเดียว');
                  setSaleTotalAmount('');
                }
              }}
              className={`py-2 px-3 rounded-xl text-xs font-semibold transition-all ${
                saleMode === 'single'
                  ? 'bg-[#0F2D2B] text-white dark:bg-[#C3DDA4] dark:text-[#0B1811] shadow-xs'
                  : 'text-[#314A48] dark:text-[#CFE3E0] hover:bg-white/60 dark:hover:bg-white/8'
              }`}
            >
              ปุ๋ยชนิดเดียว (บาท/กก.)
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {saleMode === 'mixed_ab' ? (
              <>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                    สูตรปุ๋ยผสม (หรือเลือกไม่ผูกสูตร)
                  </label>
                  <select
                    value={saleFormulaId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSaleFormulaId(id);
                      const f = formulas.find((item) => item.id === id);
                      const partLabel =
                        saleMixType === 'a_only'
                          ? 'เฉพาะ A'
                          : saleMixType === 'b_only'
                          ? 'เฉพาะ B'
                          : 'ชุด A+B';
                      if (f) {
                        setSaleTitle(`ขายปุ๋ยสูตร ${f.code} (${partLabel})`);
                        if (saleMixType === 'ab' && f.sellingPricePerSet && f.sellingPricePerSet > 0) {
                          const qtyNum = Number(saleQty) || 0;
                          if (qtyNum > 0) {
                            setSaleTotalAmount((qtyNum * f.sellingPricePerSet).toFixed(2));
                          }
                        }
                      }
                    }}
                    className="w-full px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
                  >
                    <option value="">-- สินค้าปุ๋ยทั่วไป / ไม่ผูกสูตร --</option>
                    {formulas.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.code} — {f.name}
                        {f.sellingPricePerSet && f.sellingPricePerSet > 0
                          ? ` (${formatCurrency(f.sellingPricePerSet, settings.currency)}/ชุด)`
                          : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                    รูปแบบที่ขาย
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'ab', label: 'ชุด A+B (หลัก)', unit: 'ชุด A+B' },
                        { id: 'a_only', label: 'เฉพาะปุ๋ย A', unit: 'ชุด A' },
                        { id: 'b_only', label: 'เฉพาะปุ๋ย B', unit: 'ชุด B' },
                      ] as { id: MixSalePart; label: string; unit: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setSaleMixType(opt.id);
                          setSaleUnit(opt.unit);
                          if (selectedSaleFormula) {
                            const shortPart =
                              opt.id === 'a_only'
                                ? 'เฉพาะ A'
                                : opt.id === 'b_only'
                                ? 'เฉพาะ B'
                                : 'ชุด A+B';
                            setSaleTitle(`ขายปุ๋ยสูตร ${selectedSaleFormula.code} (${shortPart})`);
                            if (
                              opt.id === 'ab' &&
                              selectedSaleFormula.sellingPricePerSet &&
                              selectedSaleFormula.sellingPricePerSet > 0
                            ) {
                              const qtyNum = Number(saleQty) || 0;
                              if (qtyNum > 0) {
                                setSaleTotalAmount(
                                  (qtyNum * selectedSaleFormula.sellingPricePerSet).toFixed(2)
                                );
                              }
                            }
                          }
                        }}
                        className={`py-2 px-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                          saleMixType === opt.id
                            ? 'bg-[#0F2D2B]/10 dark:bg-[#C3DDA4]/15 border-[#0F2D2B] dark:border-[#C3DDA4] text-[#0F2D2B] dark:text-[#C3DDA4]'
                            : 'bg-white dark:bg-[#112221] border-[#C9D6D5] dark:border-white/15 text-[#536968] dark:text-[#97AEAC]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                  เลือกปุ๋ย / วัตถุดิบชนิดเดียวจากคลัง
                </label>
                <select
                  value={saleMaterialId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSaleMaterialId(id);
                    const m = materialsMap.get(id);
                    if (m) {
                      setSaleTitle(`ขาย ${m.nameTh}`);
                      if (m.sellingPricePerKg && m.sellingPricePerKg > 0) {
                        const qtyNum = Number(saleQty) || 0;
                        if (qtyNum > 0) {
                          setSaleTotalAmount((qtyNum * m.sellingPricePerKg).toFixed(2));
                        }
                      }
                    }
                  }}
                  required
                  className="w-full px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
                >
                  {materials.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nameTh} — คงเหลือ {formatWeight(m.stockGrams, unit, settings.decimalPlaces)}
                      {m.sellingPricePerKg && m.sellingPricePerKg > 0
                        ? ` · ขาย ${formatCurrency(m.sellingPricePerKg, settings.currency)}/kg`
                        : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                ชื่อรายการขาย
              </label>
              <input
                type="text"
                value={saleTitle}
                onChange={(e) => setSaleTitle(e.target.value)}
                required
                placeholder={
                  saleMode === 'single'
                    ? 'เช่น ขายแคลเซียมไนเตรต 5 kg'
                    : 'เช่น ขายชุดปุ๋ย A+B สูตรสลัด'
                }
                className="w-full px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                {saleMode === 'mixed_ab' ? 'จำนวนที่ขาย (ชุด)' : 'ปริมาณที่ขาย (กิโลกรัม / kg)'}
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                value={saleQty}
                onChange={(e) => {
                  const val = e.target.value;
                  setSaleQty(val);
                  const qtyNum = Number(val) || 0;
                  if (qtyNum > 0) {
                    if (
                      saleMode === 'single' &&
                      selectedSaleMat?.sellingPricePerKg &&
                      selectedSaleMat.sellingPricePerKg > 0
                    ) {
                      setSaleTotalAmount((qtyNum * selectedSaleMat.sellingPricePerKg).toFixed(2));
                    } else if (
                      saleMode === 'mixed_ab' &&
                      saleMixType === 'ab' &&
                      selectedSaleFormula?.sellingPricePerSet &&
                      selectedSaleFormula.sellingPricePerSet > 0
                    ) {
                      setSaleTotalAmount(
                        (qtyNum * selectedSaleFormula.sellingPricePerSet).toFixed(2)
                      );
                    }
                  }
                }}
                required
                className="w-full px-3.5 py-2 text-sm font-mono rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              />
            </div>

            {saleMode === 'mixed_ab' ? (
              <div>
                <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                  หน่วยขาย
                </label>
                <input
                  type="text"
                  value={saleUnit}
                  onChange={(e) => setSaleUnit(e.target.value)}
                  required
                  className="w-full px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                  หน่วยขาย
                </label>
                <div className="w-full px-3.5 py-2 text-sm font-medium rounded-xl bg-[#EDF3F2] dark:bg-white/8 border border-[#C9D6D5] dark:border-white/12 text-[#314A48] dark:text-[#CFE3E0]">
                  กิโลกรัม (kg)
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                ยอดรับเงินสุทธิ (THB)
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                value={saleTotalAmount}
                onChange={(e) => setSaleTotalAmount(e.target.value)}
                placeholder="ใส่ยอดรวมที่รับจริง"
                required
                className="w-full px-3.5 py-2 text-sm font-mono font-semibold rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              />
              {saleMode === 'single' &&
                selectedSaleMat?.sellingPricePerKg &&
                selectedSaleMat.sellingPricePerKg > 0 && (
                  <p className="text-[11px] text-[#0F5C55] dark:text-[#C3DDA4] mt-1 font-mono">
                    ราคาตั้งไว้: {formatCurrency(selectedSaleMat.sellingPricePerKg, settings.currency)}/kg
                  </p>
                )}
              {saleMode === 'mixed_ab' &&
                saleMixType === 'ab' &&
                selectedSaleFormula?.sellingPricePerSet &&
                selectedSaleFormula.sellingPricePerSet > 0 && (
                  <p className="text-[11px] text-[#0F5C55] dark:text-[#C3DDA4] mt-1 font-mono">
                    ราคาตั้งไว้: {formatCurrency(selectedSaleFormula.sellingPricePerSet, settings.currency)}/ชุด
                  </p>
                )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                {saleMode === 'single' && saleSingleUnit !== 'kg'
                  ? 'ราคาต่อหน่วย / ต่อ กก. (หารอัตโนมัติ)'
                  : 'ราคาต่อหน่วย (หารอัตโนมัติ)'}
              </label>
              <div className="w-full px-3.5 py-2 text-sm font-mono font-semibold rounded-xl bg-[#EDF3F2] dark:bg-white/8 border border-[#C9D6D5] dark:border-white/12 text-[#0F2D2B] dark:text-[#C4DEA4] tabular-nums">
                {computedSaleUnitPrice > 0 ? (
                  <>
                    {formatCurrency(computedSaleUnitPrice, settings.currency)} /{' '}
                    {saleMode === 'single' ? saleSingleUnit : saleUnit.trim() || 'หน่วย'}
                    {saleMode === 'single' &&
                      saleSingleUnit !== 'kg' &&
                      computedSinglePricePerKg > 0 && (
                        <span className="ml-2 text-xs opacity-75">
                          ({formatCurrency(computedSinglePricePerKg, settings.currency)}/kg)
                        </span>
                      )}
                  </>
                ) : (
                  '—'
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                วันที่ขาย
              </label>
              <input
                type="date"
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                required
                className="w-full px-3.5 py-2 text-sm font-mono rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                ช่องทางรับเงิน
              </label>
              <select
                value={salePayment}
                onChange={(e) => setSalePayment(e.target.value as PaymentMethod)}
                className="w-full px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              >
                <option value="transfer">โอนเงิน</option>
                <option value="cash">เงินสด</option>
                <option value="credit">เครดิต / วางบิล</option>
                <option value="other">อื่นๆ</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                หมายเหตุ
              </label>
              <input
                type="text"
                value={saleNotes}
                onChange={(e) => setSaleNotes(e.target.value)}
                placeholder="บันทึกการจัดส่งหรือรายละเอียดเพิ่มเติม"
                className="w-full px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              />
            </div>
          </div>

          {/* Stock Deduction & Profit Preview Box */}
          {saleMode === 'single' && selectedSaleMat && (
            <div className="glass-subtle rounded-2xl p-3.5 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums text-[#102423] dark:text-[#EEF4F3]">
                <span>
                  ตัดออกจากคลัง:{' '}
                  <strong>-{formatWeight(saleSingleGrams, unit, settings.decimalPlaces)}</strong>
                </span>
                <span>
                  คงเหลือหลังขาย:{' '}
                  <strong
                    className={
                      saleSyncStock && selectedSaleMat.stockGrams < saleSingleGrams
                        ? 'text-red-600 dark:text-red-400'
                        : ''
                    }
                  >
                    {saleSyncStock
                      ? selectedSaleMat.stockGrams < saleSingleGrams
                        ? `ไม่พอ (มี ${formatWeight(selectedSaleMat.stockGrams, unit, settings.decimalPlaces)})`
                        : formatWeight(
                            selectedSaleMat.stockGrams - saleSingleGrams,
                            unit,
                            settings.decimalPlaces
                          )
                      : formatWeight(selectedSaleMat.stockGrams, unit, settings.decimalPlaces)}
                  </strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums text-[#314A48] dark:text-[#CFE3E0]">
                <span>
                  ต้นทุนวัตถุดิบ ({formatCurrency(selectedSaleMat.pricePerKg, settings.currency)}/kg):{' '}
                  <strong>
                    {formatCurrency(
                      (saleSingleGrams / 1000) * selectedSaleMat.pricePerKg,
                      settings.currency
                    )}
                  </strong>
                </span>
                {(Number(saleTotalAmount) || 0) > 0 && (
                  <span>
                    กำไรเบื้องต้น:{' '}
                    <strong className="text-[#0D5B53] dark:text-[#C4DEA4]">
                      {formatCurrency(
                        (Number(saleTotalAmount) || 0) -
                          (saleSingleGrams / 1000) * selectedSaleMat.pricePerKg,
                        settings.currency
                      )}
                    </strong>
                  </span>
                )}
              </div>
              <label className="flex items-center gap-2 cursor-pointer text-[#314A48] dark:text-[#CFE3E0] pt-0.5">
                <input
                  type="checkbox"
                  checked={saleSyncStock}
                  onChange={(e) => setSaleSyncStock(e.target.checked)}
                  className="rounded border-[#9FB5B3]"
                />
                <span>ตัดสต็อกออกจากคลังวัตถุดิบอัตโนมัติ (Inventory Stock-Out)</span>
              </label>
            </div>
          )}

          {saleMode === 'mixed_ab' && selectedSaleFormula && mixedSaleDeductionPreview && (
            <div className="glass-subtle rounded-2xl p-3.5 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums text-[#102423] dark:text-[#EEF4F3]">
                <span>
                  ต้นทุนเนื้อปุ๋ยรวม ({saleQty || 0} ชุด):{' '}
                  <strong>
                    {formatCurrency(mixedSaleDeductionPreview.materialCostTotal, settings.currency)}
                  </strong>
                  {mixedSaleDeductionPreview.materialCostPerKg > 0 && (
                    <span className="opacity-70 ml-1.5">
                      ({formatCurrency(mixedSaleDeductionPreview.materialCostPerKg, settings.currency)}/kg)
                    </span>
                  )}
                </span>
                {mixedSaleDeductionPreview.estProfit !== null && (
                  <span>
                    กำไรเบื้องต้น (เทียบเนื้อปุ๋ย):{' '}
                    <strong
                      className={
                        mixedSaleDeductionPreview.estProfit >= 0
                          ? 'text-[#0D5B53] dark:text-[#C4DEA4]'
                          : 'text-red-600 dark:text-red-400'
                      }
                    >
                      {formatCurrency(mixedSaleDeductionPreview.estProfit, settings.currency)}
                    </strong>
                  </span>
                )}
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-[#314A48] dark:text-[#CFE3E0]">
                <input
                  type="checkbox"
                  checked={saleSyncStock}
                  onChange={(e) => setSaleSyncStock(e.target.checked)}
                  className="rounded border-[#9FB5B3]"
                />
                <span>ตัดสต็อกวัตถุดิบตามสูตรอัตโนมัติ (ผสมตามออเดอร์)</span>
              </label>

              {saleSyncStock && mixedSaleDeductionPreview.rows.length > 0 && (
                <div className="pt-1 border-t border-[#D4DFDE] dark:border-white/10 space-y-1 max-h-28 overflow-y-auto">
                  <p className="text-[11px] font-semibold text-[#536968] dark:text-[#97AEAC]">
                    วัตถุดิบที่จะตัดออกจากคลัง ({mixedSaleDeductionPreview.rows.length} รายการ)
                    {mixedSaleDeductionPreview.insufficientCount > 0 && (
                      <span className="ml-2 text-red-600 dark:text-red-400">
                        · สต็อกไม่พอ {mixedSaleDeductionPreview.insufficientCount} รายการ
                      </span>
                    )}
                  </p>
                  {mixedSaleDeductionPreview.rows.map((row) => (
                    <div
                      key={row.matId}
                      className={`flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums ${
                        row.insufficient
                          ? 'text-red-600 dark:text-red-400 font-semibold'
                          : 'text-[#314A48] dark:text-[#CFE3E0]'
                      }`}
                    >
                      <span className="truncate">{row.name}</span>
                      <span className="whitespace-nowrap">
                        -{formatWeight(row.reqGrams, unit, settings.decimalPlaces)} (มี{' '}
                        {formatWeight(row.stockGrams, unit, settings.decimalPlaces)})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSaleOpen(false)}
              className="px-4 py-2 text-sm rounded-full border border-[#C9D6D5] dark:border-white/15 text-[#314A48] dark:text-[#CFE3E0]"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:text-[#0F2D2B] disabled:opacity-60"
            >
              {submitting
                ? 'กำลังบันทึก...'
                : saleSyncStock && (saleMode === 'single' || Boolean(selectedSaleFormula))
                ? 'บันทึกรายรับและตัดสต็อก'
                : 'บันทึกรายรับขายปุ๋ย'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal 3: General Income/Expense or Edit */}
      <Modal
        open={generalOpen}
        onClose={() => setGeneralOpen(false)}
        title={editingRecord ? 'แก้ไขรายการทางการเงิน' : 'บันทึกรายรับ / รายจ่ายทั่วไป'}
        subtitle="บันทึกค่าบรรจุภัณฑ์ ค่าขนส่ง ค่าแรง หรือแก้ไขรายการในสมุดบัญชี"
        size="lg"
      >
        <form onSubmit={handleSubmitGeneralOrEdit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                ประเภทรายการ
              </label>
              <select
                value={genType}
                onChange={(e) => {
                  const nextT = e.target.value as FinancialRecordType;
                  setGenType(nextT);
                  if (nextT === 'income' && genCategory !== 'fertilizer_sale') {
                    setGenCategory('other_income');
                  } else if (nextT === 'expense' && genCategory === 'other_income') {
                    setGenCategory('other_expense');
                  }
                }}
                className="w-full px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              >
                <option value="income">รายรับ</option>
                <option value="expense">รายจ่าย</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                หมวดหมู่
              </label>
              <select
                value={genCategory}
                onChange={(e) => setGenCategory(e.target.value as FinancialCategory)}
                className="w-full px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              >
                {genType === 'income' ? (
                  <>
                    <option value="fertilizer_sale">ขายปุ๋ย A/B</option>
                    <option value="other_income">รายรับอื่นๆ</option>
                  </>
                ) : (
                  <>
                    <option value="stock_purchase">ซื้อวัตถุดิบเข้าสต็อก</option>
                    <option value="production_cost">ต้นทุนการผลิต / บรรจุภัณฑ์</option>
                    <option value="other_expense">รายจ่ายอื่นๆ</option>
                  </>
                )}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                ชื่อรายการ
              </label>
              <input
                type="text"
                value={genTitle}
                onChange={(e) => setGenTitle(e.target.value)}
                required
                placeholder="เช่น ซื้อแกลลอน 5 ลิตร พร้อมสติ๊กเกอร์ A/B"
                className="w-full px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                จำนวนเงิน (THB)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={genAmount}
                onChange={(e) => setGenAmount(e.target.value)}
                required
                className="w-full px-3.5 py-2 text-sm font-mono font-semibold rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                วันที่ทำรายการ
              </label>
              <input
                type="date"
                value={genDate}
                onChange={(e) => setGenDate(e.target.value)}
                required
                className="w-full px-3.5 py-2 text-sm font-mono rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                จำนวน
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={genQty}
                onChange={(e) => setGenQty(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                หน่วย
              </label>
              <input
                type="text"
                value={genQtyUnit}
                onChange={(e) => setGenQtyUnit(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                คู่ค้า / ลูกค้า
              </label>
              <input
                type="text"
                value={genCounterparty}
                onChange={(e) => setGenCounterparty(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                ช่องทางชำระเงิน
              </label>
              <select
                value={genPayment}
                onChange={(e) => setGenPayment(e.target.value as PaymentMethod)}
                className="w-full px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              >
                <option value="transfer">โอนเงิน</option>
                <option value="cash">เงินสด</option>
                <option value="credit">เครดิต / วางบิล</option>
                <option value="other">อื่นๆ</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                เลขที่อ้างอิง
              </label>
              <input
                type="text"
                value={genRef}
                onChange={(e) => setGenRef(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                หมายเหตุ
              </label>
              <input
                type="text"
                value={genNotes}
                onChange={(e) => setGenNotes(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setGeneralOpen(false)}
              className="px-4 py-2 text-sm rounded-full border border-[#C9D6D5] dark:border-white/15 text-[#314A48] dark:text-[#CFE3E0]"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:text-[#0F2D2B] disabled:opacity-60"
            >
              {submitting ? 'กำลังบันทึก...' : 'บันทึกรายการ'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal 4: Selling Price Catalog & Profit Table */}
      <Modal
        open={priceCatalogOpen}
        onClose={() => setPriceCatalogOpen(false)}
        title="ตารางราคาขาย & วิเคราะห์กำไร (เทียบต้นทุนเนื้อปุ๋ย)"
        subtitle="บันทึกราคาขายมาตรฐานเพื่อดูราคาต่อหน่วย เทียบต้นทุนเนื้อปุ๋ยจริงจากคลัง และดึงราคาเข้าบิลขายอัตโนมัติ"
        size="xl"
      >
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCatalogTab('mixed_ab')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap ${
                  catalogTab === 'mixed_ab'
                    ? 'bg-[#0F2D2B] text-white dark:bg-[#EFF5F4] dark:text-[#0F2D2B] shadow-xs'
                    : 'bg-white/75 dark:bg-white/8 border border-[#D4DFDE] dark:border-white/12 text-[#314A48] dark:text-[#C5DAD8] hover:bg-white dark:hover:bg-white/15'
                }`}
              >
                ปุ๋ยผสม (ชุด A+B) · {formulas.length}
              </button>
              <button
                type="button"
                onClick={() => setCatalogTab('single')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap ${
                  catalogTab === 'single'
                    ? 'bg-[#0F2D2B] text-white dark:bg-[#EFF5F4] dark:text-[#0F2D2B] shadow-xs'
                    : 'bg-white/75 dark:bg-white/8 border border-[#D4DFDE] dark:border-white/12 text-[#314A48] dark:text-[#C5DAD8] hover:bg-white dark:hover:bg-white/15'
                }`}
              >
                ปุ๋ยชนิดเดียว (บาท/กก.) · {materials.length}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-3.5 h-3.5 text-[#536968] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder={
                    catalogTab === 'mixed_ab' ? 'ค้นหาสูตรปุ๋ย A/B...' : 'ค้นหาชื่อปุ๋ยชนิดเดียว...'
                  }
                  className="w-full pl-9 pr-3.5 py-1.5 text-xs rounded-full bg-white/85 dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3] focus:outline-none focus:ring-2 focus:ring-[#2F6A65]"
                />
              </div>
              <button
                type="button"
                onClick={() => openPriceAnalyzer(catalogTab)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#C3DDA4] dark:hover:bg-[#d2e7b9] dark:text-[#0B1811] shadow-xs transition-colors whitespace-nowrap shrink-0"
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>จำลองราคา</span>
              </button>
            </div>
          </div>

          {catalogTab === 'mixed_ab' ? (
            formulaPriceRows.length === 0 ? (
              <p className="text-xs text-[#536968] dark:text-[#97AEAC] py-6 text-center">
                ไม่พบสูตรปุ๋ยที่ค้นหา
              </p>
            ) : (
              <div className="space-y-2.5">
                {formulaPriceRows.map((row) => (
                  <div
                    key={row.formula.id}
                    className="rounded-2xl p-3.5 bg-white/80 dark:bg-white/[0.04] border border-[#E0EBE9] dark:border-white/10 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#102423] dark:text-[#EEF4F3] leading-snug">
                          {row.formula.code} — {row.formula.name}
                        </p>
                        <p className="text-[11px] font-mono text-[#536968] dark:text-[#97AEAC] mt-0.5">
                          น้ำหนักเนื้อปุ๋ย {row.totalKg.toFixed(2)} kg/ชุด · ต้นทุน{' '}
                          <strong className="text-[#102423] dark:text-[#EEF4F3]">
                            {formatCurrency(row.rawCostPerSet, settings.currency)}
                          </strong>{' '}
                          ({formatCurrency(row.rawCostPerKg, settings.currency)}/kg)
                        </p>
                      </div>

                      <div className="text-right font-mono tabular-nums shrink-0">
                        {row.profitPerSet !== null && row.marginPct !== null ? (
                          <>
                            <p
                              className={`text-sm font-bold ${
                                row.profitPerSet >= 0
                                  ? 'text-[#0D5B53] dark:text-[#C4DEA4]'
                                  : 'text-red-600 dark:text-red-400'
                              }`}
                            >
                              {row.profitPerSet >= 0 ? '+' : ''}
                              {formatCurrency(row.profitPerSet, settings.currency)}/ชุด
                            </p>
                            <p className="text-[11px] text-[#536968] dark:text-[#97AEAC]">
                              Margin {row.marginPct.toFixed(1)}%
                            </p>
                          </>
                        ) : (
                          <span className="text-[11px] text-[#647D7B] dark:text-[#86A19E]">
                            ยังไม่ตั้งราคา
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#E6F0EE] dark:border-white/8 flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5">
                        <span className="text-[11px] text-[#536968] dark:text-[#97AEAC]">ขาย (฿/ชุด):</span>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={row.inputValue}
                          onChange={(e) =>
                            setDraftPrices((prev) => ({
                              ...prev,
                              [row.draftKey]: e.target.value,
                            }))
                          }
                          placeholder="ยังไม่ตั้งราคา"
                          aria-label={`ราคาขายต่อชุด ${row.formula.code}`}
                          className="w-24 px-2 py-1 text-right text-xs font-mono font-semibold rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
                        />
                        {row.hasDraft && (
                          <button
                            type="button"
                            disabled={savingPriceKey === row.draftKey}
                            onClick={() =>
                              handleSaveInlinePrice(
                                'mixed_ab',
                                row.formula.id,
                                row.draftKey,
                                row.inputValue
                              )
                            }
                            title="บันทึกราคาขาย"
                            className="w-7 h-7 rounded-full flex items-center justify-center bg-[#0F2D2B] text-white dark:bg-[#C3DDA4] dark:text-[#0B1811] hover:opacity-90 disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {row.sellingPerKg !== null && (
                          <span className="text-[10px] font-mono text-[#536968] dark:text-[#97AEAC]">
                            ({formatCurrency(row.sellingPerKg, settings.currency)}/kg)
                          </span>
                        )}
                      </div>

                      <div className="inline-flex items-center gap-1.5 ml-auto">
                        <button
                          type="button"
                          onClick={() => openPriceAnalyzer('mixed_ab', row.formula.id)}
                          className="px-2.5 py-1 text-xs font-semibold rounded-full bg-white/80 dark:bg-white/10 border border-[#D4DFDE] dark:border-white/15 text-[#314A48] dark:text-[#CFE3E0] hover:bg-white dark:hover:bg-white/20"
                        >
                          วิเคราะห์
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPriceCatalogOpen(false);
                            openFertilizerSaleModal({
                              mode: 'mixed_ab',
                              formulaId: row.formula.id,
                            });
                          }}
                          className="px-3 py-1 text-xs font-semibold rounded-full bg-[#0F2D2B] text-white dark:bg-[#EFF5F4] dark:text-[#0F2D2B] hover:opacity-90"
                        >
                          ขาย
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : materialPriceRows.length === 0 ? (
            <p className="text-xs text-[#536968] dark:text-[#97AEAC] py-6 text-center">
              ไม่พบปุ๋ยชนิดเดียวที่ค้นหา
            </p>
          ) : (
            <div className="space-y-2.5">
              {materialPriceRows.map((row) => (
                <div
                  key={row.material.id}
                  className="rounded-2xl p-3.5 bg-white/80 dark:bg-white/[0.04] border border-[#E0EBE9] dark:border-white/10 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#102423] dark:text-[#EEF4F3] leading-snug">
                        {row.material.nameTh}
                      </p>
                      <p className="text-[11px] font-mono text-[#536968] dark:text-[#97AEAC] mt-0.5">
                        {row.material.chemicalFormula || row.material.nameEn} · เหลือ{' '}
                        {formatWeight(row.material.stockGrams, unit, settings.decimalPlaces)} · ทุน{' '}
                        <strong className="text-[#102423] dark:text-[#EEF4F3]">
                          {formatCurrency(row.rawCostPerKg, settings.currency)}/kg
                        </strong>
                      </p>
                    </div>

                    <div className="text-right font-mono tabular-nums shrink-0">
                      {row.profitPerKg !== null && row.marginPct !== null ? (
                        <>
                          <p
                            className={`text-sm font-bold ${
                              row.profitPerKg >= 0
                                ? 'text-[#0D5B53] dark:text-[#C4DEA4]'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {row.profitPerKg >= 0 ? '+' : ''}
                            {formatCurrency(row.profitPerKg, settings.currency)}/kg
                          </p>
                          <p className="text-[11px] text-[#536968] dark:text-[#97AEAC]">
                            Margin {row.marginPct.toFixed(1)}%
                          </p>
                        </>
                      ) : (
                        <span className="text-[11px] text-[#647D7B] dark:text-[#86A19E]">
                          ยังไม่ตั้งราคา
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#E6F0EE] dark:border-white/8 flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5">
                      <span className="text-[11px] text-[#536968] dark:text-[#97AEAC]">ขาย (฿/kg):</span>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={row.inputValue}
                        onChange={(e) =>
                          setDraftPrices((prev) => ({
                            ...prev,
                            [row.draftKey]: e.target.value,
                          }))
                        }
                        placeholder="ยังไม่ตั้งราคา"
                        aria-label={`ราคาขายต่อ กก. ${row.material.nameTh}`}
                        className="w-24 px-2 py-1 text-right text-xs font-mono font-semibold rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
                      />
                      {row.hasDraft && (
                        <button
                          type="button"
                          disabled={savingPriceKey === row.draftKey}
                          onClick={() =>
                            handleSaveInlinePrice(
                              'single',
                              row.material.id,
                              row.draftKey,
                              row.inputValue
                            )
                          }
                          title="บันทึกราคาขาย"
                          className="w-7 h-7 rounded-full flex items-center justify-center bg-[#0F2D2B] text-white dark:bg-[#C3DDA4] dark:text-[#0B1811] hover:opacity-90 disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="inline-flex items-center gap-1.5 ml-auto">
                      <button
                        type="button"
                        onClick={() => openPriceAnalyzer('single', row.material.id)}
                        className="px-2.5 py-1 text-xs font-semibold rounded-full bg-white/80 dark:bg-white/10 border border-[#D4DFDE] dark:border-white/15 text-[#314A48] dark:text-[#CFE3E0] hover:bg-white dark:hover:bg-white/20"
                      >
                        วิเคราะห์
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPriceCatalogOpen(false);
                          openFertilizerSaleModal({
                            mode: 'single',
                            materialId: row.material.id,
                          });
                        }}
                        className="px-3 py-1 text-xs font-semibold rounded-full bg-[#0F2D2B] text-white dark:bg-[#EFF5F4] dark:text-[#0F2D2B] hover:opacity-90"
                      >
                        ขาย
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {/* Modal 5: What-If Pricing & Profit Analyzer (Raw Material Cost Only) */}
      <Modal
        open={analyzerOpen}
        onClose={() => setAnalyzerOpen(false)}
        title="วิเคราะห์ราคาขาย & จำลองกำไร (เทียบต้นทุนเนื้อปุ๋ย)"
        subtitle="ลองปรับราคาขายหรือเลือก % กำไรเป้าหมาย เพื่อดูต้นทุนเนื้อปุ๋ยจริงและกำไรต่อหน่วยทันที"
        size="lg"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#EDF3F2] dark:bg-white/6 border border-[#D4DFDE] dark:border-white/10">
            <button
              type="button"
              onClick={() => openPriceAnalyzer('mixed_ab')}
              className={`py-2 px-3 rounded-xl text-xs font-semibold transition-all ${
                analyzerKind === 'mixed_ab'
                  ? 'bg-[#0F2D2B] text-white dark:bg-[#C3DDA4] dark:text-[#0B1811] shadow-xs'
                  : 'text-[#314A48] dark:text-[#CFE3E0] hover:bg-white/60 dark:hover:bg-white/8'
              }`}
            >
              ปุ๋ยผสม (ชุด A+B)
            </button>
            <button
              type="button"
              onClick={() => openPriceAnalyzer('single')}
              className={`py-2 px-3 rounded-xl text-xs font-semibold transition-all ${
                analyzerKind === 'single'
                  ? 'bg-[#0F2D2B] text-white dark:bg-[#C3DDA4] dark:text-[#0B1811] shadow-xs'
                  : 'text-[#314A48] dark:text-[#CFE3E0] hover:bg-white/60 dark:hover:bg-white/8'
              }`}
            >
              ปุ๋ยชนิดเดียว (บาท/กก.)
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
              {analyzerKind === 'mixed_ab' ? 'เลือกสูตรปุ๋ย A+B' : 'เลือกปุ๋ยชนิดเดียว'}
            </label>
            <select
              value={analyzerTargetId}
              onChange={(e) => openPriceAnalyzer(analyzerKind, e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
            >
              {analyzerKind === 'mixed_ab'
                ? formulas.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.code} — {f.name}
                    </option>
                  ))
                : materials.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nameTh} ({m.chemicalFormula || m.nameEn})
                    </option>
                  ))}
            </select>
          </div>

          {analyzerMetrics && (
            <>
              <div className="glass-subtle rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-[#536968] dark:text-[#97AEAC]">
                    ต้นทุนเนื้อปุ๋ยจริง ({analyzerMetrics.subLabel})
                  </p>
                  <p className="text-xl font-mono font-bold tabular-nums text-[#102423] dark:text-[#EEF4F3] mt-0.5">
                    {formatCurrency(analyzerMetrics.unitCost, settings.currency)} /{' '}
                    {analyzerMetrics.unitLabel}
                    {analyzerMetrics.kind === 'mixed_ab' && analyzerMetrics.costPerKg > 0 && (
                      <span className="ml-2 text-xs font-normal text-[#536968] dark:text-[#97AEAC]">
                        ({formatCurrency(analyzerMetrics.costPerKg, settings.currency)}/kg)
                      </span>
                    )}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-[#536968] dark:text-[#97AEAC]">ราคาที่ตั้งไว้ปัจจุบัน</p>
                  <p className="text-sm font-mono font-semibold text-[#0F5C55] dark:text-[#C3DDA4]">
                    {analyzerMetrics.savedPrice && analyzerMetrics.savedPrice > 0
                      ? `${formatCurrency(analyzerMetrics.savedPrice, settings.currency)} / ${analyzerMetrics.unitLabel}`
                      : 'ยังไม่ตั้งราคา'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                    ลองตั้งราคาขาย (THB / {analyzerMetrics.unitLabel})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={analyzerSimPrice}
                    onChange={(e) => setAnalyzerSimPrice(e.target.value)}
                    placeholder="กรอกราคาขายที่ต้องการทดลอง"
                    className="w-full px-3.5 py-2 text-sm font-mono font-semibold rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#314A48] dark:text-[#CFE3E0] mb-1">
                    จำนวนจำลองที่ขาย ({analyzerMetrics.unitLabel})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="1"
                    value={analyzerSimQty}
                    onChange={(e) => setAnalyzerSimQty(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm font-mono rounded-xl bg-white dark:bg-[#112221] border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3]"
                  />
                </div>
              </div>

              {/* Quick Markup Preset Chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-[#536968] dark:text-[#97AEAC] mr-1">
                  ตั้งราคาตามกำไรเทียบต้นทุน:
                </span>
                {[20, 30, 40, 50, 80, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() =>
                      setAnalyzerSimPrice(
                        (analyzerMetrics.unitCost * (1 + pct / 100)).toFixed(2)
                      )
                    }
                    className="px-2.5 py-1 text-[11px] font-mono font-semibold rounded-full bg-white/80 dark:bg-white/10 border border-[#C9D6D5] dark:border-white/15 text-[#0F2D2B] dark:text-[#CFE3E0] hover:bg-[#0F2D2B] hover:text-white dark:hover:bg-[#C3DDA4] dark:hover:text-[#0B1811] transition-colors"
                  >
                    +{pct}%
                  </button>
                ))}
              </div>

              {/* Simulation Breakdown */}
              <div className="rounded-2xl p-4 bg-[#0F2D2B] text-white dark:bg-[#0B1710] border border-white/15 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <p className="text-[11px] text-[#CBE3E0]">
                      กำไรต่อ {analyzerMetrics.unitLabel}
                    </p>
                    <p
                      className={`text-lg font-mono font-bold tabular-nums mt-0.5 ${
                        analyzerMetrics.unitProfit >= 0 ? 'text-[#C3DDA4]' : 'text-red-300'
                      }`}
                    >
                      {analyzerMetrics.unitProfit >= 0 ? '+' : ''}
                      {formatCurrency(analyzerMetrics.unitProfit, settings.currency)}
                    </p>
                    <p className="text-[11px] text-[#CBE3E0]/80 font-mono">
                      Markup {analyzerMetrics.markupPct.toFixed(1)}% · Margin{' '}
                      {analyzerMetrics.marginPct.toFixed(1)}%
                    </p>
                  </div>

                  <div>
                    <p className="text-[11px] text-[#CBE3E0]">
                      ยอดขายรวม ({analyzerMetrics.simQty} {analyzerMetrics.unitLabel})
                    </p>
                    <p className="text-lg font-mono font-bold tabular-nums mt-0.5 text-white">
                      {formatCurrency(analyzerMetrics.totalRevenue, settings.currency)}
                    </p>
                    <p className="text-[11px] text-[#CBE3E0]/80 font-mono">
                      ต้นทุนเนื้อปุ๋ยรวม {formatCurrency(analyzerMetrics.totalCost, settings.currency)}
                    </p>
                  </div>

                  <div>
                    <p className="text-[11px] text-[#CBE3E0]">
                      กำไรรวม ({analyzerMetrics.simQty} {analyzerMetrics.unitLabel})
                    </p>
                    <p
                      className={`text-lg font-mono font-bold tabular-nums mt-0.5 ${
                        analyzerMetrics.totalProfit >= 0 ? 'text-[#C3DDA4]' : 'text-red-300'
                      }`}
                    >
                      {analyzerMetrics.totalProfit >= 0 ? '+' : ''}
                      {formatCurrency(analyzerMetrics.totalProfit, settings.currency)}
                    </p>
                    <p className="text-[11px] text-[#CBE3E0]/80 font-mono">
                      จุดคุ้มทุน ≥ {formatCurrency(analyzerMetrics.unitCost, settings.currency)}/
                      {analyzerMetrics.unitLabel}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAnalyzerOpen(false)}
                  className="px-4 py-2 text-sm rounded-full border border-[#C9D6D5] dark:border-white/15 text-[#314A48] dark:text-[#CFE3E0]"
                >
                  ปิด
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (analyzerMetrics.simPrice <= 0) {
                      pushToast({ type: 'warning', title: 'กรุณาระบุราคาขายที่มากกว่า 0 บาท' });
                      return;
                    }
                    if (analyzerMetrics.kind === 'single') {
                      await updateMaterialSellingPrice(analyzerMetrics.id, analyzerMetrics.simPrice);
                    } else {
                      await updateFormulaSellingPrice(analyzerMetrics.id, analyzerMetrics.simPrice);
                    }
                    setAnalyzerOpen(false);
                  }}
                  className="px-5 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#C3DDA4] dark:hover:bg-[#d2e7b9] dark:text-[#0B1811]"
                >
                  บันทึกราคานี้เป็นราคาขายมาตรฐาน
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ยืนยันการลบรายการบัญชี"
        description={
          deleteTarget
            ? `ต้องการลบรายการ "${deleteTarget.title}" มูลค่า ${formatCurrency(
                deleteTarget.amount,
                settings.currency
              )} ใช่หรือไม่?\n(การลบรายการบัญชีจะไม่ย้อนกลับยอดสต็อกในคลังวัตถุดิบ)`
            : ''
        }
        confirmLabel="ลบรายการ"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteFinancialRecord(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
