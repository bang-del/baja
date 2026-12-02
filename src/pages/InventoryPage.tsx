import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpDown,
  ArrowUpFromLine,
  Download,
  Edit3,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { useLab } from '../context/LabContext';
import type {
  CompatibilityGroup,
  InventoryTransactionType,
  Material,
  MaterialCategory,
  NutrientBasis,
  NutrientKey,
  PurchaseUnit,
  Supplier,
} from '../types/models';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
} from '../components/UiPrimitives';
import { NUTRIENT_CATALOG, resolveMaterialNutrients } from '../utils/calculations';
import { exportInventoryXlsx } from '../utils/exportUtils';
import {
  formatCurrency,
  formatDateDDMMYYYY,
  formatDateTimeDDMMYYYY,
  formatWeight,
  generateId,
} from '../utils/format';

const CATEGORY_LABELS: Record<MaterialCategory, string> = {
  macronutrient: 'ธาตุหลัก (Macro)',
  secondary: 'ธาตุรอง (Secondary)',
  micronutrient: 'จุลธาตุ (Micro)',
  chelate_mix: 'ธาตุเสริมรวม (Mix Chelate)',
  acid_base: 'กรด-ด่างปรับ pH',
  other: 'อื่นๆ',
};

const COMPAT_LABELS: Record<CompatibilityGroup, string> = {
  calcium: 'กลุ่มแคลเซียม (เฉพาะถัง A)',
  phosphate: 'กลุ่มฟอสเฟต (เฉพาะถัง B)',
  sulfate: 'กลุ่มซัลเฟต (เฉพาะถัง B)',
  nitrate: 'กลุ่มไนเตรต (เข้าได้ทั้ง A/B)',
  chelate: 'กลุ่มคีเลต EDTA/EDDHA',
  micro: 'จุลธาตุทั่วไป',
  other: 'อื่นๆ',
};

const PURCHASE_UNIT_LABELS: Record<PurchaseUnit, string> = {
  kg: 'กิโลกรัม (kg)',
  g: 'กรัม (g)',
  bag_25kg: 'กระสอบ 25 kg',
  bag_1kg: 'ถุง 1 kg',
};

function createBlankMaterial(ownerId: string): Material {
  const now = new Date().toISOString();
  return {
    id: generateId('mat'),
    ownerId,
    nameTh: '',
    nameEn: '',
    chemicalFormula: '',
    category: 'macronutrient',
    grade: '',
    purityPercent: null,
    nutrientBasis: 'elemental',
    nutrients: {},
    nutrientsAdjustedForPurity: true,
    nutrientSource: '',
    pricePerKg: 0,
    purchaseUnit: 'kg',
    stockGrams: 0,
    minStockGrams: 5000,
    supplierId: '',
    supplierName: '',
    expiryDate: '',
    compatibilityGroup: 'other',
    maxSolubilityGPerL: null,
    notes: '',
    isDemo: false,
    createdAt: now,
    updatedAt: now,
  };
}

export const InventoryPage: React.FC = () => {
  const {
    materials,
    transactions,
    suppliers,
    settings,
    unit,
    saveMaterial,
    deleteMaterial,
    recordInventoryMovement,
    saveSupplier,
    deleteSupplier,
    pushToast,
  } = useLab();

  const [activeTab, setActiveTab] = useState<'materials' | 'movements' | 'suppliers'>('materials');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MaterialCategory | 'low_stock'>('all');
  const [sortBy, setSortBy] = useState<'nameTh' | 'stockGrams' | 'pricePerKg'>('nameTh');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Material Form Modal
  const [materialModalOpen, setMaterialModalOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null);
  const [isNewMaterial, setIsNewMaterial] = useState(false);
  const [priceChangeNote, setPriceChangeNote] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Stock Movement Modal
  const [moveModal, setMoveModal] = useState<{
    open: boolean;
    material: Material | null;
    type: InventoryTransactionType;
    amountInput: string;
    inputUnit: 'g' | 'kg';
    referenceId: string;
    notes: string;
  }>({
    open: false,
    material: null,
    type: 'in',
    amountInput: '',
    inputUnit: 'kg',
    referenceId: '',
    notes: '',
  });

  // Delete Confirm
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'material' | 'supplier'; id: string; name: string } | null>(null);

  // Supplier Modal
  const [supplierModal, setSupplierModal] = useState<{ open: boolean; isNew: boolean; data: Supplier | null }>({
    open: false,
    isNew: true,
    data: null,
  });

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials
      .filter((m) => {
        if (categoryFilter === 'low_stock' && m.stockGrams > m.minStockGrams) return false;
        if (categoryFilter !== 'all' && categoryFilter !== 'low_stock' && m.category !== categoryFilter) {
          return false;
        }
        if (!q) return true;
        return (
          m.nameTh.toLowerCase().includes(q) ||
          m.nameEn.toLowerCase().includes(q) ||
          m.chemicalFormula.toLowerCase().includes(q) ||
          m.grade.toLowerCase().includes(q) ||
          m.supplierName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const dir = sortDir === 'asc' ? 1 : -1;
        if (sortBy === 'nameTh') return a.nameTh.localeCompare(b.nameTh, 'th') * dir;
        return (a[sortBy] - b[sortBy]) * dir;
      });
  }, [materials, search, categoryFilter, sortBy, sortDir]);

  const lowStockCount = useMemo(
    () => materials.filter((m) => m.stockGrams <= m.minStockGrams).length,
    [materials]
  );

  const totalInventoryValue = useMemo(
    () => materials.reduce((sum, m) => sum + (m.stockGrams / 1000) * m.pricePerKg, 0),
    [materials]
  );

  const toggleSort = (col: typeof sortBy) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
  };

  const openNewMaterial = () => {
    setEditingMaterial(createBlankMaterial(settings.ownerId));
    setIsNewMaterial(true);
    setPriceChangeNote('');
    setFormError('');
    setMaterialModalOpen(true);
  };

  const openEditMaterial = (m: Material) => {
    setEditingMaterial({ ...m, nutrients: { ...m.nutrients } });
    setIsNewMaterial(false);
    setPriceChangeNote('');
    setFormError('');
    setMaterialModalOpen(true);
  };

  const handleSaveMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMaterial) return;
    if (!editingMaterial.nameTh.trim()) {
      setFormError('กรุณากรอกชื่อวัตถุดิบภาษาไทย');
      return;
    }
    if (editingMaterial.pricePerKg < 0 || editingMaterial.stockGrams < 0 || editingMaterial.minStockGrams < 0) {
      setFormError('ราคา ปริมาณคงเหลือ และจุดแจ้งเตือนต้องไม่เป็นค่าติดลบ');
      return;
    }
    setSaving(true);
    try {
      const sup = suppliers.find((s) => s.id === editingMaterial.supplierId);
      await saveMaterial(
        {
          ...editingMaterial,
          supplierName: sup ? sup.name : editingMaterial.supplierName,
        },
        isNewMaterial,
        priceChangeNote
      );
      setMaterialModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'บันทึกข้อมูลไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const openMovement = (m: Material, type: InventoryTransactionType) => {
    setMoveModal({
      open: true,
      material: m,
      type,
      amountInput:
        type === 'adjust'
          ? String(unit === 'kg' ? Number((m.stockGrams / 1000).toFixed(3)) : m.stockGrams)
          : '',
      inputUnit: unit,
      referenceId: '',
      notes: '',
    });
  };

  const handleConfirmMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveModal.material) return;
    const rawVal = Number(moveModal.amountInput);
    if (!Number.isFinite(rawVal) || (moveModal.type !== 'adjust' && rawVal <= 0) || (moveModal.type === 'adjust' && rawVal < 0)) {
      pushToast({ type: 'error', title: 'กรุณากรอกปริมาณที่ถูกต้อง' });
      return;
    }
    const grams = moveModal.inputUnit === 'kg' ? rawVal * 1000 : rawVal;
    await recordInventoryMovement({
      materialId: moveModal.material.id,
      type: moveModal.type,
      quantityGrams: grams,
      referenceId: moveModal.referenceId.trim() || (moveModal.type === 'in' ? 'STOCK-IN' : moveModal.type === 'out' ? 'STOCK-OUT' : 'STOCK-ADJ'),
      notes: moveModal.notes.trim(),
    });
    setMoveModal((prev) => ({ ...prev, open: false }));
  };

  const handleNutrientChange = (key: NutrientKey, val: string) => {
    if (!editingMaterial) return;
    const next = { ...editingMaterial.nutrients };
    if (val.trim() === '') {
      delete next[key];
    } else {
      const num = Number(val);
      if (Number.isFinite(num) && num >= 0 && num <= 100) {
        next[key] = num;
      }
    }
    setEditingMaterial({ ...editingMaterial, nutrients: next });
  };

  const summarizeNutrients = (m: Material): { text: string; unverified: boolean } => {
    const resolved = resolveMaterialNutrients(m);
    if (!resolved.hasAnyVerifiedData) {
      return { text: 'ยังไม่ระบุ % ธาตุอาหาร (รอ COA)', unverified: true };
    }
    const parts = Object.entries(m.nutrients)
      .filter(([, v]) => v !== null && v !== undefined && Number(v) > 0)
      .map(([k, v]) => {
        const meta = NUTRIENT_CATALOG.find((n) => n.key === k);
        return `${meta?.symbol || k} ${v}%`;
      });
    return { text: parts.join(' · '), unverified: false };
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#102423] dark:text-[#EEF4F3]">
            คลังวัตถุดิบเคมีและสต็อก
          </h1>
          <p className="text-sm text-[#536968] dark:text-[#97AEAC] mt-1">
            แยกเก็บวัตถุดิบตามเกรดสินค้า ค่าวิเคราะห์ COA ความบริสุทธิ์ ราคา และประวัติการเคลื่อนไหวสต็อก
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportInventoryXlsx(materials, unit, settings.decimalPlaces)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 backdrop-blur-md text-[#102423] dark:text-[#EEF4F3] hover:bg-white dark:hover:bg-white/20 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>ส่งออก Excel</span>
          </button>
          <button
            type="button"
            onClick={openNewMaterial}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>เพิ่มวัตถุดิบใหม่</span>
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-4">
          <p className="text-xs text-[#536968] dark:text-[#97AEAC]">จำนวนรายการวัตถุดิบ (แยกเกรด)</p>
          <p className="text-xl font-mono font-semibold tabular-nums mt-1">{materials.length} รายการ</p>
        </div>
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-4">
          <p className="text-xs text-[#536968] dark:text-[#97AEAC]">มูลค่าสต็อกคงเหลือรวม</p>
          <p className="text-xl font-mono font-semibold tabular-nums mt-1 text-[#144340] dark:text-[#9FD1CC]">
            {formatCurrency(totalInventoryValue, settings.currency)}
          </p>
        </div>
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-4">
          <p className="text-xs text-[#536968] dark:text-[#97AEAC]">รายการต่ำกว่าจุดแจ้งเตือน</p>
          <p className={`text-xl font-mono font-semibold tabular-nums mt-1 ${lowStockCount > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
            {lowStockCount} รายการ
          </p>
        </div>
      </div>

      {/* Segmented View Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 rounded-full bg-white/75 dark:bg-white/8 backdrop-blur-md border border-[#C9D6D5] dark:border-white/15">
          {[
            { id: 'materials', label: `รายการวัตถุดิบ (${materials.length})` },
            { id: 'movements', label: `ประวัติเข้า-ออก (${transactions.length})` },
            { id: 'suppliers', label: `ผู้จำหน่าย (${suppliers.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`px-4 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-[#0F2D2B] dark:bg-[#EFF5F4] text-white dark:text-[#0F2D2B] shadow-xs'
                  : 'text-[#536968] dark:text-[#97AEAC] hover:text-[#102423] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'materials' && (
          <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-[#738379] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหาชื่อสาร เกรด สูตรเคมี..."
                className="w-full pl-9 pr-4 py-2 text-sm rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85 focus:outline-none focus:ring-2 focus:ring-[#4A7572]/30"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as typeof categoryFilter)}
              className="px-4 py-2 text-sm rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            >
              <option value="all">ทุกประเภท</option>
              <option value="low_stock">ใกล้หมดสต็อก ({lowStockCount})</option>
              {(Object.keys(CATEGORY_LABELS) as MaterialCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Tab 1: Materials List */}
      {activeTab === 'materials' && (
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] overflow-hidden">
          {filteredMaterials.length === 0 ? (
            <div className="p-8">
              <EmptyState
                title="ไม่พบวัตถุดิบที่ตรงเงื่อนไข"
                description="ลองเปลี่ยนคำค้นหาหรือเพิ่มวัตถุดิบเคมีรายการใหม่เข้าคลัง"
                actionLabel="เพิ่มวัตถุดิบใหม่"
                onAction={openNewMaterial}
              />
            </div>
          ) : (
            <div>
              {/* Compact Sort Strip */}
              <div className="px-4 py-2.5 border-b border-[#D8E3E2] dark:border-white/10 bg-[#E5ECEB]/75 dark:bg-white/6 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#536968] dark:text-[#97AEAC]">
                <span>ทั้งหมด {filteredMaterials.length} รายการ</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="hidden sm:inline">เรียงตาม:</span>
                  {(
                    [
                      { key: 'nameTh', label: 'ชื่อ' },
                      { key: 'pricePerKg', label: 'ราคา/kg' },
                      { key: 'stockGrams', label: `คงเหลือ (${unit})` },
                    ] as const
                  ).map((s) => {
                    const active = sortBy === s.key;
                    return (
                      <button
                        key={s.key}
                        type="button"
                        onClick={() => toggleSort(s.key)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border transition-colors ${
                          active
                            ? 'bg-[#0F2D2B] text-white border-[#0F2D2B] dark:bg-[#EFF5F4] dark:text-[#0F2D2B] dark:border-[#EFF5F4] font-semibold'
                            : 'bg-white/75 dark:bg-white/8 border-[#C9D6D5] dark:border-white/15 hover:bg-white dark:hover:bg-white/15'
                        }`}
                      >
                        <span>{s.label}</span>
                        <ArrowUpDown className="w-3 h-3" />
                        {active && <span>{sortDir === 'asc' ? '↑' : '↓'}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="divide-y divide-[#D8E3E2] dark:divide-white/10">
                {filteredMaterials.map((m) => {
                  const isLow = m.stockGrams <= m.minStockGrams;
                  const nut = summarizeNutrients(m);
                  return (
                    <div
                      key={m.id}
                      className="p-4 sm:px-5 hover:bg-white/70 dark:hover:bg-white/5 transition-colors space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-[#102423] dark:text-[#EEF4F3] leading-snug">
                            {m.nameTh}
                          </div>
                          <div className="text-[11px] text-[#536968] dark:text-[#97AEAC] mt-0.5 break-words">
                            {m.nameEn}
                            {m.chemicalFormula ? ` · ${m.chemicalFormula}` : ''}
                          </div>
                          <div className="text-[11px] text-[#6B7B71] dark:text-[#7E9487] mt-0.5">
                            เกรด: {m.grade || 'ไม่ระบุ'} · {CATEGORY_LABELS[m.category]}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div
                            className={`font-mono font-bold text-sm sm:text-base tabular-nums ${
                              isLow
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-[#102423] dark:text-[#EEF4F3]'
                            }`}
                          >
                            {formatWeight(m.stockGrams, unit, settings.decimalPlaces)}
                          </div>
                          <div className="text-[11px] font-mono text-[#144340] dark:text-[#9FD1CC] tabular-nums">
                            {formatCurrency(m.pricePerKg, settings.currency)}/kg
                          </div>
                          <div className="text-[10px] font-mono text-[#6B7B71] dark:text-[#8FA397] mt-0.5">
                            {isLow ? (
                              <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-400 font-semibold">
                                <AlertTriangle className="w-3 h-3" />
                                ต่ำกว่า {formatWeight(m.minStockGrams, unit, settings.decimalPlaces)}
                              </span>
                            ) : (
                              `ขั้นต่ำ ${formatWeight(m.minStockGrams, unit, settings.decimalPlaces)}`
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl bg-[#F4F8F7] dark:bg-white/5 px-3 py-2 space-y-0.5">
                        <div
                          className={`text-[11px] font-mono break-words ${
                            nut.unverified
                              ? 'text-amber-700 dark:text-amber-400 font-semibold'
                              : 'text-[#144340] dark:text-[#9FD1CC]'
                          }`}
                        >
                          {nut.text}
                        </div>
                        <div className="text-[10px] text-[#6B7B71] dark:text-[#7E9487]">
                          ฐาน: {m.nutrientBasis} ·{' '}
                          {m.nutrientsAdjustedForPurity
                            ? 'ปรับตามความบริสุทธิ์แล้ว'
                            : `ฐานสารบริสุทธิ์ (${m.purityPercent ?? '?'}%)`}{' '}
                          · แหล่งข้อมูล: {m.nutrientSource || 'ยังไม่ระบุ'}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="text-[11px] text-[#536968] dark:text-[#97AEAC] min-w-0">
                          <span className="truncate">{m.supplierName || 'ไม่ระบุผู้จำหน่าย'}</span>
                          <span className="mx-1.5">·</span>
                          <span className="font-mono">
                            หมดอายุ: {m.expiryDate ? formatDateDDMMYYYY(m.expiryDate) : '—'}
                          </span>
                        </div>

                        <div className="inline-flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openMovement(m, 'in')}
                            title="รับสินค้าเข้า"
                            className="p-1.5 rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                          >
                            <ArrowDownToLine className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openMovement(m, 'out')}
                            title="เบิกสินค้าออก"
                            className="p-1.5 rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                          >
                            <ArrowUpFromLine className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openMovement(m, 'adjust')}
                            title="ปรับยอดคงเหลือ"
                            className="p-1.5 rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 text-[#536968] dark:text-[#97AEAC] hover:bg-white dark:hover:bg-white/20"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditMaterial(m)}
                            title="แก้ไขวัตถุดิบ / กรอก COA"
                            className="p-1.5 rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 text-[#144340] dark:text-[#9FD1CC] hover:bg-white dark:hover:bg-white/20"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({ type: 'material', id: m.id, name: `${m.nameTh} (${m.grade})` })
                            }
                            title="ลบวัตถุดิบ"
                            className="p-1.5 rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Stock Movement History */}
      {activeTab === 'movements' && (
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] overflow-hidden">
          {transactions.length === 0 ? (
            <div className="p-8">
              <EmptyState
                title="ยังไม่มีประวัติการเคลื่อนไหวสต็อก"
                description="เมื่อรับเข้า เบิกออก ปรับยอด หรือผลิตปุ๋ย ประวัติทั้งหมดจะถูกบันทึกที่นี่โดยอัตโนมัติ"
              />
            </div>
          ) : (
            <div className="divide-y divide-[#D8E3E2] dark:divide-white/10">
              {[...transactions]
                .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
                .map((tx) => (
                  <div key={tx.id} className="p-4 sm:px-5 flex items-start justify-between gap-3 hover:bg-white/70 dark:hover:bg-white/5 transition-colors">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-sm text-[#102423] dark:text-[#EEF4F3] leading-snug">
                          {tx.materialName}
                        </span>
                        <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#E5ECEB] dark:bg-white/10 text-[#144340] dark:text-[#9FD1CC]">
                          {tx.type === 'in'
                            ? 'รับสินค้าเข้า'
                            : tx.type === 'out'
                            ? 'เบิกสินค้าออก'
                            : tx.type === 'production'
                            ? 'ตัดสต็อกการผลิต'
                            : 'ปรับยอดคงเหลือ'}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-[#536968] dark:text-[#97AEAC]">
                        {formatDateTimeDDMMYYYY(tx.createdAt)}
                        {tx.referenceId ? ` · ${tx.referenceId}` : ''}
                      </div>
                      {tx.notes && (
                        <div className="text-[11px] text-[#6B7B71] dark:text-[#8FA397] break-words">
                          {tx.notes}
                        </div>
                      )}
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`font-mono font-bold text-sm tabular-nums ${
                          tx.quantityGrams >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {tx.quantityGrams >= 0 ? '+' : ''}
                        {formatWeight(tx.quantityGrams, unit, settings.decimalPlaces)}
                      </div>
                      <div className="text-[10px] font-mono text-[#536968] dark:text-[#97AEAC] tabular-nums mt-0.5">
                        เหลือ {formatWeight(tx.balanceAfterGrams, unit, settings.decimalPlaces)}
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Suppliers */}
      {activeTab === 'suppliers' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                setSupplierModal({
                  open: true,
                  isNew: true,
                  data: {
                    id: generateId('sup'),
                    ownerId: settings.ownerId,
                    name: '',
                    contactName: '',
                    phone: '',
                    email: '',
                    notes: '',
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                  },
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B]"
            >
              <Plus className="w-4 h-4" />
              <span>เพิ่มผู้จำหน่าย</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {suppliers.map((s) => (
              <div
                key={s.id}
                className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-5 flex items-start justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <p className="font-semibold text-[#102423] dark:text-[#EEF4F3]">{s.name}</p>
                  <p className="text-xs text-[#536968] dark:text-[#97AEAC]">
                    ผู้ติดต่อ: {s.contactName || '—'} · โทร: {s.phone || '—'}
                  </p>
                  <p className="text-xs font-mono text-[#536968] dark:text-[#97AEAC]">
                    {s.email || '—'}
                  </p>
                  {s.notes && (
                    <p className="text-xs text-[#6B7B71] dark:text-[#7E9487] pt-1">{s.notes}</p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSupplierModal({ open: true, isNew: false, data: { ...s } })}
                    className="p-1.5 rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 text-[#144340] dark:text-[#9FD1CC] hover:bg-white dark:hover:bg-white/20"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ type: 'supplier', id: s.id, name: s.name })}
                    className="p-1.5 rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal: Add/Edit Material */}
      <Modal
        open={materialModalOpen && Boolean(editingMaterial)}
        onClose={() => setMaterialModalOpen(false)}
        title={isNewMaterial ? 'เพิ่มวัตถุดิบเคมีใหม่เข้าคลัง' : `แก้ไขวัตถุดิบ: ${editingMaterial?.nameTh}`}
        subtitle="แยกข้อมูลตามเกรดสินค้าและกรอกเปอร์เซ็นต์ธาตุอาหารตามฉลากหรือ COA จริงเท่านั้น (เว้นว่างหากยังไม่ทราบค่า)"
        size="xl"
      >
        {editingMaterial && (
          <form onSubmit={handleSaveMaterial} className="space-y-6">
            {formError && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                {formError}
              </div>
            )}

            {/* Section 1: Basic Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">ชื่อสินค้า (ภาษาไทย) *</label>
                <input
                  type="text"
                  required
                  value={editingMaterial.nameTh}
                  onChange={(e) => setEditingMaterial({ ...editingMaterial, nameTh: e.target.value })}
                  placeholder="เช่น แคลเซียมไนเตรต"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">ชื่อภาษาอังกฤษ</label>
                <input
                  type="text"
                  value={editingMaterial.nameEn}
                  onChange={(e) => setEditingMaterial({ ...editingMaterial, nameEn: e.target.value })}
                  placeholder="e.g. Calcium Nitrate"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">สูตรเคมี (Chemical Formula)</label>
                <input
                  type="text"
                  value={editingMaterial.chemicalFormula}
                  onChange={(e) => setEditingMaterial({ ...editingMaterial, chemicalFormula: e.target.value })}
                  placeholder="เช่น KH₂PO₄ หรือ Ca(NO₃)₂"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">เกรดสินค้า (แยกแต่ละเกรดชัดเจน)</label>
                <input
                  type="text"
                  value={editingMaterial.grade}
                  onChange={(e) => setEditingMaterial({ ...editingMaterial, grade: e.target.value })}
                  placeholder="เช่น Fe EDTA 13% หรือ Hydroponic Grade"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">ประเภทวัตถุดิบ</label>
                <select
                  value={editingMaterial.category}
                  onChange={(e) =>
                    setEditingMaterial({ ...editingMaterial, category: e.target.value as MaterialCategory })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                >
                  {(Object.keys(CATEGORY_LABELS) as MaterialCategory[]).map((k) => (
                    <option key={k} value={k}>
                      {CATEGORY_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">กลุ่มความเข้ากันได้ทางเคมี (A/B)</label>
                <select
                  value={editingMaterial.compatibilityGroup}
                  onChange={(e) =>
                    setEditingMaterial({
                      ...editingMaterial,
                      compatibilityGroup: e.target.value as CompatibilityGroup,
                    })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                >
                  {(Object.keys(COMPAT_LABELS) as CompatibilityGroup[]).map((k) => (
                    <option key={k} value={k}>
                      {COMPAT_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Section 2: Pricing, Stock & Logistics */}
            <div className="pt-4 border-t border-[#D8E3E2] dark:border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">ราคา ({settings.currency}/kg) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={editingMaterial.pricePerKg}
                  onChange={(e) =>
                    setEditingMaterial({ ...editingMaterial, pricePerKg: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">หน่วยซื้อ</label>
                <select
                  value={editingMaterial.purchaseUnit}
                  onChange={(e) =>
                    setEditingMaterial({ ...editingMaterial, purchaseUnit: e.target.value as PurchaseUnit })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                >
                  {(Object.keys(PURCHASE_UNIT_LABELS) as PurchaseUnit[]).map((u) => (
                    <option key={u} value={u}>
                      {PURCHASE_UNIT_LABELS[u]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">ปริมาณคงเหลือ (กรัม g)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={editingMaterial.stockGrams}
                  onChange={(e) =>
                    setEditingMaterial({ ...editingMaterial, stockGrams: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">จุดแจ้งเตือนใกล้หมด (กรัม g)</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={editingMaterial.minStockGrams}
                  onChange={(e) =>
                    setEditingMaterial({ ...editingMaterial, minStockGrams: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">ความบริสุทธิ์ (% Purity)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={editingMaterial.purityPercent ?? ''}
                  onChange={(e) =>
                    setEditingMaterial({
                      ...editingMaterial,
                      purityPercent: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                  placeholder="เว้นว่างได้"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">การละลายสูงสุด (g/L ที่ 20°C)</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={editingMaterial.maxSolubilityGPerL ?? ''}
                  onChange={(e) =>
                    setEditingMaterial({
                      ...editingMaterial,
                      maxSolubilityGPerL: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                  placeholder="เช่น 316"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">ผู้จำหน่าย</label>
                <select
                  value={editingMaterial.supplierId}
                  onChange={(e) => setEditingMaterial({ ...editingMaterial, supplierId: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                >
                  <option value="">— ไม่ระบุผู้จำหน่าย —</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">วันหมดอายุ</label>
                <input
                  type="date"
                  value={editingMaterial.expiryDate}
                  onChange={(e) => setEditingMaterial({ ...editingMaterial, expiryDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
            </div>

            {!isNewMaterial && (
              <div>
                <label className="block text-xs font-medium mb-1">หมายเหตุการเปลี่ยนราคา (ถ้ามีการปรับราคา)</label>
                <input
                  type="text"
                  value={priceChangeNote}
                  onChange={(e) => setPriceChangeNote(e.target.value)}
                  placeholder="เช่น ปรับราคาตามใบเสนอราคารอบใหม่"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
            )}

            {/* Section 3: Nutrient Profile & COA Basis */}
            <div className="pt-4 border-t border-[#D8E3E2] dark:border-white/10 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-[#102423] dark:text-[#EEF4F3]">
                    เปอร์เซ็นต์ธาตุอาหารตาม COA / ฉลาก (%)
                  </h4>
                  <p className="text-xs text-[#536968] dark:text-[#97AEAC]">
                    กรอกเฉพาะธาตุที่ทราบค่าจริงเท่านั้น แยกช่อง P กับ P₂O₅ และ K กับ K₂O (ระบบแปลงหน่วยให้อัตโนมัติโดยไม่บวกซ้ำ)
                  </p>
                </div>
                <select
                  value={editingMaterial.nutrientBasis}
                  onChange={(e) =>
                    setEditingMaterial({
                      ...editingMaterial,
                      nutrientBasis: e.target.value as NutrientBasis,
                    })
                  }
                  className="px-3 py-1.5 text-xs rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                >
                  <option value="elemental">ระบุเป็น Elemental Basis (N, P, K, Ca...)</option>
                  <option value="oxide">ระบุเป็น Oxide Basis (P₂O₅, K₂O)</option>
                  <option value="mixed">ระบุผสมทั้ง Elemental & Oxide</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">แหล่งข้อมูลเปอร์เซ็นต์ธาตุอาหาร (COA / ฉลาก)</label>
                  <input
                    type="text"
                    value={editingMaterial.nutrientSource}
                    onChange={(e) =>
                      setEditingMaterial({ ...editingMaterial, nutrientSource: e.target.value })
                    }
                    placeholder="เช่น COA Lot #2026-04 จากผู้ผลิต"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                  />
                </div>
                <label className="flex items-start gap-2.5 p-3 rounded-2xl border border-[#D8E3E2] dark:border-white/10 bg-[#E5ECEB]/80 dark:bg-white/6 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingMaterial.nutrientsAdjustedForPurity}
                    onChange={(e) =>
                      setEditingMaterial({
                        ...editingMaterial,
                        nutrientsAdjustedForPurity: e.target.checked,
                      })
                    }
                    className="mt-1 accent-[#0F2D2B] dark:accent-[#9FD1CC]"
                  />
                  <span className="text-xs leading-relaxed text-[#354E4C] dark:text-[#C5D6D4]">
                    <strong>ค่า % นี้ปรับตามความบริสุทธิ์สินค้าแล้ว (ตามฉลาก/COA)</strong> — ป้องกันการคูณค่าความบริสุทธิ์ซ้ำ
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {NUTRIENT_CATALOG.map((n) => (
                  <div key={n.key}>
                    <label className="block text-[11px] font-medium text-[#4A5A50] dark:text-[#A4B8AC] mb-1 truncate">
                      {n.symbol} ({n.labelTh}) %
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      max="100"
                      value={editingMaterial.nutrients[n.key] ?? ''}
                      onChange={(e) => handleNutrientChange(n.key, e.target.value)}
                      placeholder="—"
                      className="w-full px-2.5 py-1.5 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">หมายเหตุเพิ่มเติม</label>
              <textarea
                rows={2}
                value={editingMaterial.notes}
                onChange={(e) => setEditingMaterial({ ...editingMaterial, notes: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#D8E3E2] dark:border-white/10">
              <button
                type="button"
                onClick={() => setMaterialModalOpen(false)}
                className="px-4 py-2 text-sm font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] disabled:opacity-50"
              >
                {saving ? 'กำลังบันทึก...' : 'บันทึกข้อมูลวัตถุดิบ'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal: Stock Movement (In / Out / Adjust) */}
      <Modal
        open={moveModal.open && Boolean(moveModal.material)}
        onClose={() => setMoveModal((p) => ({ ...p, open: false }))}
        title={
          moveModal.type === 'in'
            ? 'รับวัตถุดิบเข้าคลัง'
            : moveModal.type === 'out'
            ? 'เบิกวัตถุดิบออกจากคลัง'
            : 'ปรับยอดสต็อกคงเหลือ'
        }
        subtitle={
          moveModal.material
            ? `${moveModal.material.nameTh} (${moveModal.material.grade}) · คงเหลือปัจจุบัน ${formatWeight(moveModal.material.stockGrams, unit, settings.decimalPlaces)}`
            : ''
        }
        size="md"
      >
        <form onSubmit={handleConfirmMovement} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-medium mb-1">
                {moveModal.type === 'adjust' ? 'ยอดคงเหลือใหม่ที่ตรวจนับได้' : 'ปริมาณ'}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={moveModal.amountInput}
                onChange={(e) => setMoveModal((p) => ({ ...p, amountInput: e.target.value }))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">หน่วย</label>
              <select
                value={moveModal.inputUnit}
                onChange={(e) =>
                  setMoveModal((p) => ({ ...p, inputUnit: e.target.value as 'g' | 'kg' }))
                }
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              >
                <option value="g">g (กรัม)</option>
                <option value="kg">kg (กิโลกรัม)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">เลขที่เอกสารอ้างอิง (PO / ใบเบิก)</label>
            <input
              type="text"
              value={moveModal.referenceId}
              onChange={(e) => setMoveModal((p) => ({ ...p, referenceId: e.target.value }))}
              placeholder="เช่น PO-2026-112"
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">หมายเหตุ</label>
            <input
              type="text"
              value={moveModal.notes}
              onChange={(e) => setMoveModal((p) => ({ ...p, notes: e.target.value }))}
              placeholder="เหตุผลหรือรายละเอียดเพิ่มเติม"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setMoveModal((p) => ({ ...p, open: false }))}
              className="px-4 py-2 text-sm rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B]"
            >
              ยืนยันการทำรายการ
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Supplier Add/Edit */}
      <Modal
        open={supplierModal.open && Boolean(supplierModal.data)}
        onClose={() => setSupplierModal({ open: false, isNew: true, data: null })}
        title={supplierModal.isNew ? 'เพิ่มผู้จำหน่ายใหม่' : 'แก้ไขข้อมูลผู้จำหน่าย'}
        size="md"
      >
        {supplierModal.data && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!supplierModal.data?.name.trim()) return;
              await saveSupplier(supplierModal.data, supplierModal.isNew);
              setSupplierModal({ open: false, isNew: true, data: null });
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-medium mb-1">ชื่อบริษัท / ร้านค้า *</label>
              <input
                type="text"
                required
                value={supplierModal.data.name}
                onChange={(e) =>
                  setSupplierModal((p) => (p.data ? { ...p, data: { ...p.data, name: e.target.value } } : p))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">ชื่อผู้ติดต่อ</label>
                <input
                  type="text"
                  value={supplierModal.data.contactName}
                  onChange={(e) =>
                    setSupplierModal((p) =>
                      p.data ? { ...p, data: { ...p.data, contactName: e.target.value } } : p
                    )
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">เบอร์โทรศัพท์</label>
                <input
                  type="text"
                  value={supplierModal.data.phone}
                  onChange={(e) =>
                    setSupplierModal((p) =>
                      p.data ? { ...p, data: { ...p.data, phone: e.target.value } } : p
                    )
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">อีเมล</label>
              <input
                type="email"
                value={supplierModal.data.email}
                onChange={(e) =>
                  setSupplierModal((p) =>
                    p.data ? { ...p, data: { ...p.data, email: e.target.value } } : p
                  )
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">หมายเหตุ</label>
              <input
                type="text"
                value={supplierModal.data.notes}
                onChange={(e) =>
                  setSupplierModal((p) =>
                    p.data ? { ...p, data: { ...p.data, notes: e.target.value } } : p
                  )
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSupplierModal({ open: false, isNew: true, data: null })}
                className="px-4 py-2 text-sm rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B]"
              >
                บันทึกผู้จำหน่าย
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ยืนยันการลบข้อมูล"
        description={`คุณต้องการลบ "${deleteTarget?.name}" ออกจากระบบใช่หรือไม่? การลบนี้ไม่สามารถย้อนกลับได้`}
        confirmLabel="ยืนยันการลบ"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          if (deleteTarget.type === 'material') {
            await deleteMaterial(deleteTarget.id);
          } else {
            await deleteSupplier(deleteTarget.id);
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
