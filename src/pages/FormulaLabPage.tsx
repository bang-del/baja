import React, { useEffect, useMemo, useState } from 'react';
import {
  Beaker,
  Calculator,
  Copy,
  Download,
  GitBranch,
  GitCompare,
  Plus,
  Save,
  Scale,
  Search,
  Trash2,
} from 'lucide-react';
import { useLab } from '../context/LabContext';
import type { Formula, FormulaItem, FormulaStatus, Material } from '../types/models';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  WarningBannerList,
} from '../components/UiPrimitives';
import {
  calculateFormulaCost,
  calculateFormulaNutrients,
  checkABCompatibility,
  NUTRIENT_CATALOG,
} from '../utils/calculations';
import { exportFormulaReportXlsx } from '../utils/exportUtils';
import {
  formatCurrency,
  formatDateDDMMYYYY,
  formatNumber,
  formatWeight,
  generateId,
} from '../utils/format';

function createEmptyFormula(ownerId: string, count: number): Formula {
  const now = new Date().toISOString();
  return {
    id: generateId('form'),
    ownerId,
    code: `AB-${String(count + 1).padStart(3, '0')}`,
    name: '',
    description: '',
    notes: '',
    status: 'draft',
    currentVersion: 1,
    itemsA: [],
    itemsB: [],
    defaultLaborCost: 0,
    defaultPackagingCost: 0,
    defaultOtherCost: 0,
    isDemo: false,
    createdAt: now,
    updatedAt: now,
  };
}

export const FormulaLabPage: React.FC = () => {
  const {
    formulas,
    materials,
    materialsMap,
    selectedFormulaId,
    setSelectedFormulaId,
    setActiveRoute,
    settings,
    unit,
    saveFormula,
    duplicateFormula,
    deleteFormula,
    saveMaterial,
    pushToast,
  } = useLab();

  const [draft, setDraft] = useState<Formula | null>(null);
  const [isNewMode, setIsNewMode] = useState(false);
  const [dirty, setDirty] = useState(false);

  // Add ingredient modal
  const [addModalSide, setAddModalSide] = useState<'A' | 'B' | null>(null);
  const [matSearch, setMatSearch] = useState('');
  const [chosenMatId, setChosenMatId] = useState('');
  const [chosenWeightInput, setChosenWeightInput] = useState('1000');
  const [chosenWeightUnit, setChosenWeightUnit] = useState<'g' | 'kg'>(unit);

  // Risky cross-tank warning confirmation when adding same/incompatible material
  const [pendingRiskAdd, setPendingRiskAdd] = useState<{
    side: 'A' | 'B';
    material: Material;
    weightGrams: number;
    warningMessage: string;
  } | null>(null);

  // Save as new version modal
  const [versionModalOpen, setVersionModalOpen] = useState(false);
  const [changeNote, setChangeNote] = useState('');

  // Quick-add new material modal directly inside Formula Lab
  const [quickMatOpen, setQuickMatOpen] = useState(false);
  const [quickMat, setQuickMat] = useState({
    nameTh: '',
    nameEn: '',
    chemicalFormula: '',
    grade: '',
    pricePerKg: '0',
    compatibilityGroup: 'other' as Material['compatibilityGroup'],
  });

  // Compare two formulas modal
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareLeftId, setCompareLeftId] = useState('');
  const [compareRightId, setCompareRightId] = useState('');

  // Delete confirm
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Sync draft when selectedFormulaId changes
  useEffect(() => {
    if (isNewMode) return;
    const found = formulas.find((f) => f.id === selectedFormulaId) || formulas[0] || null;
    if (found) {
      setDraft(JSON.parse(JSON.stringify(found)) as Formula);
      setDirty(false);
    } else {
      setDraft(null);
    }
  }, [selectedFormulaId, formulas, isNewMode]);

  const compatibilityWarnings = useMemo(() => {
    if (!draft) return [];
    return checkABCompatibility(draft.itemsA, draft.itemsB, materialsMap);
  }, [draft, materialsMap]);

  const costSummary = useMemo(() => {
    if (!draft) return null;
    return calculateFormulaCost(draft.itemsA, draft.itemsB, materialsMap, {
      laborCost: draft.defaultLaborCost,
      packagingCost: draft.defaultPackagingCost,
      otherCost: draft.defaultOtherCost,
    });
  }, [draft, materialsMap]);

  const totalWeightAGrams = useMemo(
    () => (draft ? draft.itemsA.reduce((s, i) => s + i.weightGrams, 0) : 0),
    [draft]
  );
  const totalWeightBGrams = useMemo(
    () => (draft ? draft.itemsB.reduce((s, i) => s + i.weightGrams, 0) : 0),
    [draft]
  );

  const searchableMaterials = useMemo(() => {
    const q = matSearch.trim().toLowerCase();
    return materials.filter(
      (m) =>
        !q ||
        m.nameTh.toLowerCase().includes(q) ||
        m.nameEn.toLowerCase().includes(q) ||
        m.chemicalFormula.toLowerCase().includes(q) ||
        m.grade.toLowerCase().includes(q)
    );
  }, [materials, matSearch]);

  const startNewFormula = () => {
    setDraft(createEmptyFormula(settings.ownerId, formulas.length));
    setIsNewMode(true);
    setDirty(true);
  };

  const selectFormula = (id: string) => {
    setIsNewMode(false);
    setSelectedFormulaId(id);
  };

  const commitAddItem = (side: 'A' | 'B', materialId: string, weightGrams: number) => {
    if (!draft) return;
    const newItem: FormulaItem = {
      id: generateId(side === 'A' ? 'fa' : 'fb'),
      materialId,
      weightGrams,
    };
    setDraft({
      ...draft,
      itemsA: side === 'A' ? [...draft.itemsA, newItem] : draft.itemsA,
      itemsB: side === 'B' ? [...draft.itemsB, newItem] : draft.itemsB,
    });
    setDirty(true);
    setAddModalSide(null);
    setPendingRiskAdd(null);
  };

  const handleRequestAddIngredient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || !addModalSide || !chosenMatId) return;
    const rawW = Number(chosenWeightInput);
    if (!Number.isFinite(rawW) || rawW <= 0) {
      pushToast({ type: 'error', title: 'น้ำหนักต้องเป็นค่าบวกมากกว่า 0' });
      return;
    }
    const weightGrams = chosenWeightUnit === 'kg' ? rawW * 1000 : rawW;
    const mat = materialsMap.get(chosenMatId);
    if (!mat) return;

    // Pre-check chemical precipitation & cross-tank duplication warnings BEFORE adding
    const simulatedA =
      addModalSide === 'A'
        ? [...draft.itemsA, { id: 'sim', materialId: chosenMatId, weightGrams }]
        : draft.itemsA;
    const simulatedB =
      addModalSide === 'B'
        ? [...draft.itemsB, { id: 'sim', materialId: chosenMatId, weightGrams }]
        : draft.itemsB;

    const currentCodes = new Set(compatibilityWarnings.map((w) => w.code));
    const nextWarnings = checkABCompatibility(simulatedA, simulatedB, materialsMap).filter(
      (w) => !currentCodes.has(w.code) && (w.severity === 'error' || w.severity === 'warning')
    );

    const existsInOtherSide =
      addModalSide === 'A'
        ? draft.itemsB.some((i) => i.materialId === chosenMatId)
        : draft.itemsA.some((i) => i.materialId === chosenMatId);

    if (nextWarnings.length > 0 || existsInOtherSide) {
      const reasons = nextWarnings.map((w) => `• ${w.title}\n  ${w.detail}`);
      if (existsInOtherSide && nextWarnings.length === 0) {
        reasons.push(
          `• พบสาร "${mat.nameTh}" อยู่ในสูตรฝั่ง ${addModalSide === 'A' ? 'B' : 'A'} อยู่แล้ว กรุณาตรวจสอบว่าสารนี้ไม่มีความเสี่ยงเกิดปฏิกิริยาหรือตกตะกอนเมื่ออยู่ใน Stock เข้มข้น`
        );
      }
      setPendingRiskAdd({
        side: addModalSide,
        material: mat,
        weightGrams,
        warningMessage: reasons.join('\n\n'),
      });
      return;
    }

    commitAddItem(addModalSide, chosenMatId, weightGrams);
  };

  const handleUpdateItemWeight = (side: 'A' | 'B', itemId: string, rawVal: string) => {
    if (!draft) return;
    const num = Number(rawVal);
    if (!Number.isFinite(num) || num < 0) return;
    const grams = unit === 'kg' ? num * 1000 : num;
    setDraft({
      ...draft,
      itemsA:
        side === 'A'
          ? draft.itemsA.map((i) => (i.id === itemId ? { ...i, weightGrams: grams } : i))
          : draft.itemsA,
      itemsB:
        side === 'B'
          ? draft.itemsB.map((i) => (i.id === itemId ? { ...i, weightGrams: grams } : i))
          : draft.itemsB,
    });
    setDirty(true);
  };

  const handleRemoveItem = (side: 'A' | 'B', itemId: string) => {
    if (!draft) return;
    setDraft({
      ...draft,
      itemsA: side === 'A' ? draft.itemsA.filter((i) => i.id !== itemId) : draft.itemsA,
      itemsB: side === 'B' ? draft.itemsB.filter((i) => i.id !== itemId) : draft.itemsB,
    });
    setDirty(true);
  };

  const handleSave = async (asNewVersion: boolean) => {
    if (!draft) return;
    if (!draft.code.trim() || !draft.name.trim()) {
      pushToast({ type: 'error', title: 'กรุณากรอกรหัสสูตรและชื่อสูตร' });
      return;
    }
    const invalidWeight = [...draft.itemsA, ...draft.itemsB].some((i) => i.weightGrams <= 0);
    if (invalidWeight) {
      pushToast({ type: 'error', title: 'น้ำหนักของวัตถุดิบทุกตัวต้องมากกว่า 0' });
      return;
    }
    await saveFormula(draft, isNewMode, asNewVersion, changeNote);
    setIsNewMode(false);
    setDirty(false);
    setVersionModalOpen(false);
    setChangeNote('');
  };

  const handleQuickCreateMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickMat.nameTh.trim()) return;
    const now = new Date().toISOString();
    const newMat: Material = {
      id: generateId('mat'),
      ownerId: settings.ownerId,
      nameTh: quickMat.nameTh.trim(),
      nameEn: quickMat.nameEn.trim(),
      chemicalFormula: quickMat.chemicalFormula.trim(),
      category: 'other',
      grade: quickMat.grade.trim(),
      purityPercent: null,
      nutrientBasis: 'elemental',
      nutrients: {},
      nutrientsAdjustedForPurity: true,
      nutrientSource: 'ยังไม่ระบุ (กรุณากรอกค่า COA ในหน้าคลังวัตถุดิบ)',
      pricePerKg: Math.max(0, Number(quickMat.pricePerKg) || 0),
      purchaseUnit: 'kg',
      stockGrams: 0,
      minStockGrams: 1000,
      supplierId: '',
      supplierName: '',
      expiryDate: '',
      compatibilityGroup: quickMat.compatibilityGroup,
      maxSolubilityGPerL: null,
      notes: 'สร้างด่วนจาก Formula Lab',
      isDemo: false,
      createdAt: now,
      updatedAt: now,
    };
    await saveMaterial(newMat, true);
    setChosenMatId(newMat.id);
    setQuickMatOpen(false);
    setQuickMat({ nameTh: '', nameEn: '', chemicalFormula: '', grade: '', pricePerKg: '0', compatibilityGroup: 'other' });
  };

  const renderNutrientSnippet = (m?: Material) => {
    if (!m) return '—';
    const entries = Object.entries(m.nutrients).filter(([, v]) => v !== null && v !== undefined && Number(v) > 0);
    if (entries.length === 0) return 'ยังไม่ระบุ COA';
    return entries
      .slice(0, 3)
      .map(([k, v]) => {
        const meta = NUTRIENT_CATALOG.find((n) => n.key === k);
        return `${meta?.symbol || k} ${v}%`;
      })
      .join(', ');
  };

  const renderFormulaSideTable = (side: 'A' | 'B', items: FormulaItem[], totalGrams: number, sideCost: number) => (
    <section className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] overflow-hidden flex flex-col">
      <div className="px-5 py-4 border-b border-[#D8E3E2] dark:border-white/10 flex items-center justify-between gap-3 bg-[#E5ECEB]/80 dark:bg-white/6">
        <div>
          <h2 className="text-base font-bold text-[#102423] dark:text-[#EEF4F3]">
            Formula {side} {side === 'A' ? '(กลุ่มแคลเซียม / เหล็กคีเลต)' : '(กลุ่มฟอสเฟต / ซัลเฟต / จุลธาตุ)'}
          </h2>
          <p className="text-xs font-mono tabular-nums text-[#536968] dark:text-[#97AEAC] mt-0.5">
            {items.length} รายการ · น้ำหนักรวม {formatWeight(totalGrams, unit, settings.decimalPlaces)} · ต้นทุน{' '}
            {formatCurrency(sideCost, settings.currency)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setAddModalSide(side);
            setMatSearch('');
            setChosenMatId(materials[0]?.id || '');
            setChosenWeightUnit(unit);
            setChosenWeightInput(unit === 'kg' ? '1' : '1000');
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>เพิ่มสารฝั่ง {side}</span>
        </button>
      </div>

      {items.length === 0 ? (
        <div className="p-8 text-center text-sm text-[#536968] dark:text-[#97AEAC]">
          ยังไม่มีวัตถุดิบในสูตร {side} กด "เพิ่มสารฝั่ง {side}" เพื่อเลือกจากคลังวัตถุดิบ
        </div>
      ) : (
        <div className="divide-y divide-[#D8E3E2] dark:divide-white/10">
          {items.map((item) => {
            const m = materialsMap.get(item.materialId);
            const displayW = unit === 'kg' ? Number((item.weightGrams / 1000).toFixed(4)) : item.weightGrams;
            const itemCost = (item.weightGrams / 1000) * (m?.pricePerKg || 0);
            return (
              <div
                key={item.id}
                className="p-3.5 sm:px-4 hover:bg-white/70 dark:hover:bg-white/5 transition-colors space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-[#102423] dark:text-[#EEF4F3] leading-snug">
                      {m?.nameTh || 'ไม่พบในคลัง'}
                    </div>
                    <div className="text-[11px] text-[#536968] dark:text-[#97AEAC] mt-0.5 break-words">
                      {m?.grade || m?.nameEn || '—'}
                      {m?.chemicalFormula ? ` · ${m.chemicalFormula}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(side, item.id)}
                    aria-label="ลบวัตถุดิบ"
                    className="p-1.5 rounded-full border border-[#D8E3E2] dark:border-white/15 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="text-[11px] font-mono text-[#4A5A50] dark:text-[#9CB0A4] break-words">
                  {renderNutrientSnippet(m)}
                </div>

                <div className="flex items-center justify-between gap-3 pt-0.5">
                  <div className="inline-flex items-center gap-1.5">
                    <input
                      type="number"
                      step={unit === 'kg' ? '0.001' : '0.1'}
                      min="0"
                      value={displayW}
                      onChange={(e) => handleUpdateItemWeight(side, item.id, e.target.value)}
                      className="w-24 px-2 py-1 text-right text-xs sm:text-sm font-mono tabular-nums rounded-md border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                    />
                    <span className="text-xs font-mono text-[#6B7B71]">{unit}</span>
                  </div>
                  <div className="text-right font-mono tabular-nums text-xs">
                    <span className="text-[#536968] dark:text-[#97AEAC] mr-1.5">ต้นทุน</span>
                    <span className="font-semibold text-[#144340] dark:text-[#9FD1CC]">
                      {formatCurrency(itemCost, settings.currency)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );

  const compareData = useMemo(() => {
    if (!compareOpen) return null;
    const f1 = formulas.find((f) => f.id === compareLeftId);
    const f2 = formulas.find((f) => f.id === compareRightId);
    if (!f1 || !f2) return null;
    return {
      f1,
      f2,
      n1: calculateFormulaNutrients(f1.itemsA, f1.itemsB, materialsMap),
      n2: calculateFormulaNutrients(f2.itemsA, f2.itemsB, materialsMap),
      c1: calculateFormulaCost(f1.itemsA, f1.itemsB, materialsMap),
      c2: calculateFormulaCost(f2.itemsA, f2.itemsB, materialsMap),
    };
  }, [compareOpen, compareLeftId, compareRightId, formulas, materialsMap]);

  return (
    <div className="space-y-6">
      {/* Page Header & Formula Selector */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#102423] dark:text-[#EEF4F3]">
            ห้องปรุงสูตรปุ๋ย A/B (Formula Lab)
          </h1>
          <p className="text-sm text-[#536968] dark:text-[#97AEAC] mt-1">
            ออกแบบและแยกสารละลายสูตร A และ B พร้อมตรวจสอบความเสี่ยงตกตะกอน ต้นทุน และระบบเวอร์ชัน
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={isNewMode ? '__new__' : draft?.id || ''}
            onChange={(e) => {
              if (e.target.value === '__new__') startNewFormula();
              else selectFormula(e.target.value);
            }}
            className="px-4 py-2 text-sm font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 backdrop-blur-md min-w-[220px]"
          >
            {isNewMode && <option value="__new__">+ กำลังสร้างสูตรใหม่...</option>}
            {formulas.map((f) => (
              <option key={f.id} value={f.id}>
                {f.code} — {f.name} (v{f.currentVersion})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={startNewFormula}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>สูตรใหม่</span>
          </button>

          {formulas.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                setCompareLeftId(formulas[0]?.id || '');
                setCompareRightId(formulas[1]?.id || '');
                setCompareOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 backdrop-blur-md hover:bg-white dark:hover:bg-white/20 whitespace-nowrap"
            >
              <GitCompare className="w-4 h-4" />
              <span>เปรียบเทียบสูตร</span>
            </button>
          )}
        </div>
      </div>

      {!draft ? (
        <EmptyState
          title="ยังไม่มีสูตรปุ๋ย A/B ในระบบ"
          description="เริ่มต้นสร้างสูตรปุ๋ย A/B แรกของคุณโดยเลือกวัตถุดิบจากคลัง"
          actionLabel="สร้างสูตรใหม่"
          onAction={startNewFormula}
        />
      ) : (
        <>
          {/* Metadata Editor Card */}
          <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#536968] dark:text-[#97AEAC] mb-1">
                  รหัสสูตร *
                </label>
                <input
                  type="text"
                  value={draft.code}
                  onChange={(e) => {
                    setDraft({ ...draft, code: e.target.value });
                    setDirty(true);
                  }}
                  placeholder="เช่น AB-SLD-01"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#536968] dark:text-[#97AEAC] mb-1">
                  ชื่อสูตร *
                </label>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => {
                    setDraft({ ...draft, name: e.target.value });
                    setDirty(true);
                  }}
                  placeholder="เช่น สูตรผักสลัดไฮโดรโปนิกส์มาตรฐาน"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#536968] dark:text-[#97AEAC] mb-1">
                  สถานะสูตร · เวอร์ชัน v{draft.currentVersion}
                </label>
                <select
                  value={draft.status}
                  onChange={(e) => {
                    setDraft({ ...draft, status: e.target.value as FormulaStatus });
                    setDirty(true);
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                >
                  <option value="draft">แบบร่าง (Draft)</option>
                  <option value="active">ใช้งานจริง (Active)</option>
                  <option value="archived">เก็บถาวร (Archived)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#536968] dark:text-[#97AEAC] mb-1">
                  รายละเอียดสูตร
                </label>
                <input
                  type="text"
                  value={draft.description}
                  onChange={(e) => {
                    setDraft({ ...draft, description: e.target.value });
                    setDirty(true);
                  }}
                  placeholder="คำอธิบายชนิดพืช ระยะเจริญเติบโต หรือการใช้งาน"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#536968] dark:text-[#97AEAC] mb-1">
                  หมายเหตุ · วันที่สร้าง {formatDateDDMMYYYY(draft.createdAt)}
                </label>
                <input
                  type="text"
                  value={draft.notes}
                  onChange={(e) => {
                    setDraft({ ...draft, notes: e.target.value });
                    setDirty(true);
                  }}
                  placeholder="บันทึกข้อสังเกตหรือเงื่อนไขการผสม"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
            </div>

            {/* Action Toolbar */}
            <div className="pt-3 border-t border-[#ECEFEC] dark:border-[#1E2A24] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums text-[#35453B] dark:text-[#C5D6CC]">
                <span>รวม A: {formatWeight(totalWeightAGrams, unit, settings.decimalPlaces)}</span>
                <span>·</span>
                <span>รวม B: {formatWeight(totalWeightBGrams, unit, settings.decimalPlaces)}</span>
                <span>·</span>
                <span className="font-semibold text-[#144340] dark:text-[#9FD1CC]">
                  ต้นทุนวัตถุดิบรวม: {formatCurrency(costSummary?.totalMaterialCost || 0, settings.currency)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSave(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isNewMode ? 'บันทึกสูตรใหม่' : dirty ? 'บันทึกการแก้ไข *' : 'บันทึกสูตร'}</span>
                </button>

                {!isNewMode && (
                  <>
                    <button
                      type="button"
                      onClick={() => setVersionModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 whitespace-nowrap"
                    >
                      <GitBranch className="w-3.5 h-3.5" />
                      <span>บันทึกเป็นเวอร์ชันใหม่ (v{draft.currentVersion + 1})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void duplicateFormula(draft)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>ทำสำเนา</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => exportFormulaReportXlsx(draft, materialsMap, unit, settings.decimalPlaces)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Excel</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>ลบ</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Chemical Compatibility Warnings */}
          <WarningBannerList warnings={compatibilityWarnings} />

          {/* Split Formula A and Formula B Tables */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {renderFormulaSideTable(
              'A',
              draft.itemsA,
              totalWeightAGrams,
              costSummary?.materialCostA.toNumber() || 0
            )}
            {renderFormulaSideTable(
              'B',
              draft.itemsB,
              totalWeightBGrams,
              costSummary?.materialCostB.toNumber() || 0
            )}
          </div>

          {/* Direct Module Handoff Bar */}
          {!isNewMode && (
            <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#536968] dark:text-[#97AEAC]">
                นำสูตร <strong className="text-[#102423] dark:text-[#EEF4F3]">{draft.code}</strong> ไปคำนวณต่อในโมดูลอื่น:
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFormulaId(draft.id);
                    setActiveRoute('nutrient-analysis');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20"
                >
                  <Beaker className="w-3.5 h-3.5" />
                  <span>วิเคราะห์ธาตุอาหาร</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFormulaId(draft.id);
                    setActiveRoute('formula-scaling');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20"
                >
                  <Scale className="w-3.5 h-3.5" />
                  <span>ขยาย-ย่อสูตร</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFormulaId(draft.id);
                    setActiveRoute('stock-calculator');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20"
                >
                  <Calculator className="w-3.5 h-3.5" />
                  <span>คำนวณ Stock Solution</span>
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal: Add Ingredient to Formula A or B */}
      <Modal
        open={addModalSide !== null}
        onClose={() => setAddModalSide(null)}
        title={`เพิ่มวัตถุดิบลงใน Formula ${addModalSide}`}
        subtitle="เลือกวัตถุดิบจากคลัง (แยกตามเกรด) หรือสร้างวัตถุดิบใหม่เข้าคลัง"
        size="lg"
      >
        <form onSubmit={handleRequestAddIngredient} className="space-y-4">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#738379] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={matSearch}
                onChange={(e) => setMatSearch(e.target.value)}
                placeholder="ค้นหาชื่อวัตถุดิบ เกรด หรือสูตรเคมี..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              />
            </div>
            <button
              type="button"
              onClick={() => setQuickMatOpen(true)}
              className="px-3.5 py-2 text-xs font-semibold rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 text-[#144340] dark:text-[#9FD1CC] whitespace-nowrap"
            >
              + วัตถุดิบใหม่
            </button>
          </div>

          <div className="max-h-56 overflow-y-auto border border-[#D8E3E2] dark:border-white/10 rounded-2xl divide-y divide-[#D8E3E2] dark:divide-white/10">
            {searchableMaterials.map((m) => (
              <label
                key={m.id}
                className={`flex items-start gap-3 p-3 cursor-pointer transition-colors ${
                  chosenMatId === m.id
                    ? 'bg-[#E5ECEB]/90 dark:bg-white/10'
                    : 'hover:bg-white/60 dark:hover:bg-white/5'
                }`}
              >
                <input
                  type="radio"
                  name="materialSelect"
                  checked={chosenMatId === m.id}
                  onChange={() => setChosenMatId(m.id)}
                  className="mt-1 accent-[#0F2D2B] dark:accent-[#9FD1CC]"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{m.nameTh}</span>
                    <span className="text-xs font-mono text-[#536968] dark:text-[#97AEAC]">
                      คงเหลือ {formatWeight(m.stockGrams, unit, settings.decimalPlaces)}
                    </span>
                  </div>
                  <div className="text-xs text-[#536968] dark:text-[#97AEAC]">
                    {m.nameEn} · เกรด: {m.grade || 'ไม่ระบุ'} · {m.chemicalFormula || '—'}
                  </div>
                  <div className="text-[11px] font-mono text-[#144340] dark:text-[#9FD1CC] mt-0.5">
                    {renderNutrientSnippet(m)} · {formatCurrency(m.pricePerKg, settings.currency)}/kg
                  </div>
                </div>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-medium mb-1">น้ำหนักที่ใช้ *</label>
              <input
                type="number"
                step="0.01"
                min="0.001"
                required
                value={chosenWeightInput}
                onChange={(e) => setChosenWeightInput(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">หน่วย</label>
              <select
                value={chosenWeightUnit}
                onChange={(e) => setChosenWeightUnit(e.target.value as 'g' | 'kg')}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              >
                <option value="g">g (กรัม)</option>
                <option value="kg">kg (กิโลกรัม)</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddModalSide(null)}
              className="px-4 py-2 text-sm rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={!chosenMatId}
              className="px-4 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] disabled:opacity-50"
            >
              เพิ่มลงสูตร {addModalSide}
            </button>
          </div>
        </form>
      </Modal>

      {/* Chemical Compatibility Risk Confirmation */}
      <ConfirmDialog
        open={Boolean(pendingRiskAdd)}
        title="คำเตือนความเข้ากันได้ทางเคมีและความเสี่ยงตกตะกอน"
        description={pendingRiskAdd?.warningMessage || ''}
        confirmLabel="รับทราบความเสี่ยงและเพิ่มสาร"
        cancelLabel="ยกเลิกการเพิ่ม"
        danger
        onCancel={() => setPendingRiskAdd(null)}
        onConfirm={() => {
          if (pendingRiskAdd) {
            commitAddItem(pendingRiskAdd.side, pendingRiskAdd.material.id, pendingRiskAdd.weightGrams);
          }
        }}
      />

      {/* Save As New Version Modal */}
      <Modal
        open={versionModalOpen}
        onClose={() => setVersionModalOpen(false)}
        title={`บันทึกเป็นเวอร์ชันใหม่ (v${(draft?.currentVersion || 1) + 1})`}
        subtitle="ระบบจะเก็บ Snapshot ของน้ำหนัก ราคา และค่าวิเคราะห์ธาตุอาหารในเวอร์ชันนี้ไว้ตรวจสอบย้อนหลัง"
        size="md"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">บันทึกการเปลี่ยนแปลง (Change Note)</label>
            <textarea
              rows={3}
              value={changeNote}
              onChange={(e) => setChangeNote(e.target.value)}
              placeholder="เช่น ปรับเพิ่มโพแทสเซียมและลดไนโตรเจนสำหรับช่วงอากาศร้อน"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setVersionModalOpen(false)}
              className="px-4 py-2 text-sm rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              onClick={() => void handleSave(true)}
              className="px-4 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B]"
            >
              ยืนยันบันทึกเวอร์ชันใหม่
            </button>
          </div>
        </div>
      </Modal>

      {/* Quick Create Material Modal */}
      <Modal
        open={quickMatOpen}
        onClose={() => setQuickMatOpen(false)}
        title="เพิ่มวัตถุดิบใหม่เข้าคลังอย่างรวดเร็ว"
        subtitle="สามารถเข้าไปกรอกเปอร์เซ็นต์ธาตุอาหารจาก COA เพิ่มเติมได้ในหน้าคลังวัตถุดิบ"
        size="md"
      >
        <form onSubmit={handleQuickCreateMaterial} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">ชื่อภาษาไทย *</label>
            <input
              type="text"
              required
              value={quickMat.nameTh}
              onChange={(e) => setQuickMat({ ...quickMat, nameTh: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">ชื่อภาษาอังกฤษ</label>
              <input
                type="text"
                value={quickMat.nameEn}
                onChange={(e) => setQuickMat({ ...quickMat, nameEn: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">สูตรเคมี</label>
              <input
                type="text"
                value={quickMat.chemicalFormula}
                onChange={(e) => setQuickMat({ ...quickMat, chemicalFormula: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">เกรดสินค้า</label>
              <input
                type="text"
                value={quickMat.grade}
                onChange={(e) => setQuickMat({ ...quickMat, grade: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">ราคา/kg ({settings.currency})</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={quickMat.pricePerKg}
                onChange={(e) => setQuickMat({ ...quickMat, pricePerKg: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setQuickMatOpen(false)}
              className="px-4 py-2 text-sm rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B]"
            >
              สร้างและเลือกใช้
            </button>
          </div>
        </form>
      </Modal>

      {/* Formula Comparison Modal */}
      <Modal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        title="เปรียบเทียบสูตรปุ๋ย A/B"
        subtitle="เปรียบเทียบน้ำหนักรวม ต้นทุนวัตถุดิบ และปริมาณธาตุอาหารรวม A+B (กรัม)"
        size="xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={compareLeftId}
              onChange={(e) => setCompareLeftId(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            >
              {formulas.map((f) => (
                <option key={f.id} value={f.id}>
                  สูตร 1: {f.code} — {f.name}
                </option>
              ))}
            </select>
            <select
              value={compareRightId}
              onChange={(e) => setCompareRightId(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            >
              {formulas.map((f) => (
                <option key={f.id} value={f.id}>
                  สูตร 2: {f.code} — {f.name}
                </option>
              ))}
            </select>
          </div>

          {compareData && (
            <div className="border border-[#D8E3E2] dark:border-white/10 rounded-2xl overflow-hidden text-[10px] sm:text-xs">
              <div className="grid grid-cols-[1.35fr_1fr_1fr_1fr] gap-2 px-3 py-2.5 bg-[#E5ECEB]/80 dark:bg-white/6 border-b border-[#D8E3E2] dark:border-white/10 font-semibold text-[#536968] dark:text-[#97AEAC]">
                <div>รายการ</div>
                <div className="text-right truncate">{compareData.f1.code}</div>
                <div className="text-right truncate">{compareData.f2.code}</div>
                <div className="text-right">ผลต่าง</div>
              </div>
              <div className="divide-y divide-[#D8E3E2] dark:divide-white/10 font-mono tabular-nums">
                <div className="grid grid-cols-[1.35fr_1fr_1fr_1fr] gap-2 px-3 py-2.5 items-center">
                  <div className="font-sans font-medium">น้ำหนักรวม A+B</div>
                  <div className="text-right">
                    {formatWeight(compareData.n1.combined.totalWeightGrams, unit, settings.decimalPlaces)}
                  </div>
                  <div className="text-right">
                    {formatWeight(compareData.n2.combined.totalWeightGrams, unit, settings.decimalPlaces)}
                  </div>
                  <div className="text-right">
                    {formatWeight(
                      compareData.n2.combined.totalWeightGrams.minus(compareData.n1.combined.totalWeightGrams),
                      unit,
                      settings.decimalPlaces
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-[1.35fr_1fr_1fr_1fr] gap-2 px-3 py-2.5 items-center">
                  <div className="font-sans font-medium">ต้นทุนวัตถุดิบ</div>
                  <div className="text-right">
                    {formatCurrency(compareData.c1.totalMaterialCost, settings.currency)}
                  </div>
                  <div className="text-right">
                    {formatCurrency(compareData.c2.totalMaterialCost, settings.currency)}
                  </div>
                  <div className="text-right">
                    {formatCurrency(
                      compareData.c2.totalMaterialCost.minus(compareData.c1.totalMaterialCost),
                      settings.currency
                    )}
                  </div>
                </div>
                {NUTRIENT_CATALOG.map((n) => {
                  const g1 = compareData.n1.combined.grams[n.key];
                  const g2 = compareData.n2.combined.grams[n.key];
                  if (g1.eq(0) && g2.eq(0)) return null;
                  const diff = g2.minus(g1);
                  return (
                    <div key={n.key} className="grid grid-cols-[1.35fr_1fr_1fr_1fr] gap-2 px-3 py-2 items-center">
                      <div className="font-sans min-w-0">
                        <span className="font-mono font-semibold">{n.symbol}</span>{' '}
                        <span className="text-[#536968] dark:text-[#97AEAC]">({n.labelTh})</span>
                      </div>
                      <div className="text-right">{formatNumber(g1, settings.decimalPlaces)} g</div>
                      <div className="text-right">{formatNumber(g2, settings.decimalPlaces)} g</div>
                      <div className="text-right">
                        {diff.gt(0) ? '+' : ''}
                        {formatNumber(diff, settings.decimalPlaces)} g
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        title="ยืนยันการลบสูตรปุ๋ย"
        description={`คุณต้องการลบสูตร "${draft?.code} — ${draft?.name}" ใช่หรือไม่? (ประวัติเวอร์ชันและการผลิตเดิมจะไม่ถูกลบ)`}
        confirmLabel="ยืนยันลบสูตร"
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          if (draft) await deleteFormula(draft.id);
          setConfirmDelete(false);
        }}
      />
    </div>
  );
};
