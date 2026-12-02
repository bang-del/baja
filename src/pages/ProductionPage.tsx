import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Factory,
  Lock,
  Plus,
  Printer,
  Trash2,
  XCircle,
} from 'lucide-react';
import Decimal from 'decimal.js';
import { useLab } from '../context/LabContext';
import type { ProductionBatch, ProductionItemSnapshot } from '../types/models';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
} from '../components/UiPrimitives';
import { scaleFormula } from '../utils/calculations';
import { triggerPrintDocument } from '../utils/exportUtils';
import {
  formatCurrency,
  formatDateDDMMYYYY,
  formatNumber,
  formatWeight,
} from '../utils/format';

export const ProductionPage: React.FC = () => {
  const {
    formulas,
    formulaVersions,
    materialsMap,
    productions,
    scalingDraft,
    setScalingDraft,
    settings,
    unit,
    createProductionBatch,
    completeProductionBatch,
    cancelProductionBatch,
    deleteProductionBatch,
    setActiveRoute,
    pushToast,
  } = useLab();

  // New production order wizard state
  const [createOpen, setCreateOpen] = useState(false);
  const [formulaId, setFormulaId] = useState(formulas[0]?.id || '');
  const [selectedVersionNum, setSelectedVersionNum] = useState<number>(
    formulas[0]?.currentVersion || 1
  );
  const [targetAGrams, setTargetAGrams] = useState<number>(15000);
  const [targetBGrams, setTargetBGrams] = useState<number>(15000);
  const [laborCost, setLaborCost] = useState<number>(250);
  const [packagingCost, setPackagingCost] = useState<number>(120);
  const [otherCost, setOtherCost] = useState<number>(80);
  const [producerName, setProducerName] = useState<string>('');
  const [productionDate, setProductionDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [notes, setNotes] = useState<string>('');
  const [creating, setCreating] = useState(false);

  // Active batch weighing & completion modal
  const [weighBatch, setWeighBatch] = useState<ProductionBatch | null>(null);
  const [actualItemsA, setActualItemsA] = useState<ProductionItemSnapshot[]>([]);
  const [actualItemsB, setActualItemsB] = useState<ProductionItemSnapshot[]>([]);
  const [actualLabor, setActualLabor] = useState(0);
  const [actualPackaging, setActualPackaging] = useState(0);
  const [actualOther, setActualOther] = useState(0);
  const [actualProducer, setActualProducer] = useState('');
  const [actualNotes, setActualNotes] = useState('');
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState('');

  // Detail / Printable summary modal
  const [inspectBatch, setInspectBatch] = useState<ProductionBatch | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProductionBatch | null>(null);

  // If navigated from Formula Scaling, pre-open the New Production modal with exact target weights
  useEffect(() => {
    if (scalingDraft) {
      const f = formulas.find((x) => x.id === scalingDraft.formulaId);
      if (f) {
        setFormulaId(f.id);
        setSelectedVersionNum(f.currentVersion);
        setTargetAGrams(scalingDraft.targetWeightAGrams);
        setTargetBGrams(scalingDraft.targetWeightBGrams);
        setLaborCost(f.defaultLaborCost);
        setPackagingCost(f.defaultPackagingCost);
        setOtherCost(f.defaultOtherCost);
        setCreateOpen(true);
      }
      setScalingDraft(null);
    }
  }, [scalingDraft, formulas, setScalingDraft]);

  const activeFormula = useMemo(
    () => formulas.find((f) => f.id === formulaId) || formulas[0] || null,
    [formulas, formulaId]
  );

  const availableVersions = useMemo(() => {
    if (!activeFormula) return [];
    const snaps = formulaVersions
      .filter((v) => v.formulaId === activeFormula.id)
      .sort((a, b) => b.versionNumber - a.versionNumber);
    const nums = new Set<number>([activeFormula.currentVersion, ...snaps.map((s) => s.versionNumber)]);
    return Array.from(nums).sort((a, b) => b - a);
  }, [activeFormula, formulaVersions]);

  // Resolve items from either current formula or selected historical version
  const sourceItems = useMemo(() => {
    if (!activeFormula) return { itemsA: [], itemsB: [] };
    if (selectedVersionNum === activeFormula.currentVersion) {
      return { itemsA: activeFormula.itemsA, itemsB: activeFormula.itemsB };
    }
    const snap = formulaVersions.find(
      (v) => v.formulaId === activeFormula.id && v.versionNumber === selectedVersionNum
    );
    if (!snap) return { itemsA: activeFormula.itemsA, itemsB: activeFormula.itemsB };
    return {
      itemsA: snap.itemsA.map((i, idx) => ({ id: `va_${idx}`, materialId: i.materialId, weightGrams: i.weightGrams })),
      itemsB: snap.itemsB.map((i, idx) => ({ id: `vb_${idx}`, materialId: i.materialId, weightGrams: i.weightGrams })),
    };
  }, [activeFormula, selectedVersionNum, formulaVersions]);

  const previewScaling = useMemo(() => {
    if (!activeFormula) return null;
    return scaleFormula(
      sourceItems.itemsA,
      sourceItems.itemsB,
      targetAGrams,
      targetBGrams,
      materialsMap
    );
  }, [activeFormula, sourceItems, targetAGrams, targetBGrams, materialsMap]);

  // Aggregate stock check across both A & B
  const aggregatedStockCheck = useMemo(() => {
    if (!previewScaling) return [];
    const reqMap = new Map<string, { name: string; requiredGrams: Decimal; stockGrams: number }>();
    for (const item of [...previewScaling.itemsA, ...previewScaling.itemsB]) {
      const existing = reqMap.get(item.materialId);
      if (existing) {
        existing.requiredGrams = existing.requiredGrams.plus(item.scaledGrams);
      } else {
        reqMap.set(item.materialId, {
          name: `${item.nameTh} (${item.grade || item.nameEn})`,
          requiredGrams: item.scaledGrams,
          stockGrams: item.stockGrams,
        });
      }
    }
    return Array.from(reqMap.entries()).map(([id, data]) => ({
      materialId: id,
      ...data,
      sufficient: new Decimal(data.stockGrams).gte(data.requiredGrams),
    }));
  }, [previewScaling]);

  const hasStockShortage = aggregatedStockCheck.some((x) => !x.sufficient);

  const openCreateModal = () => {
    if (activeFormula) {
      const origA = activeFormula.itemsA.reduce((s, i) => s + i.weightGrams, 0) || 15000;
      const origB = activeFormula.itemsB.reduce((s, i) => s + i.weightGrams, 0) || 15000;
      setSelectedVersionNum(activeFormula.currentVersion);
      setTargetAGrams(origA);
      setTargetBGrams(origB);
      setLaborCost(activeFormula.defaultLaborCost);
      setPackagingCost(activeFormula.defaultPackagingCost);
      setOtherCost(activeFormula.defaultOtherCost);
    }
    setCreateOpen(true);
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFormula || !previewScaling) return;
    setCreating(true);
    try {
      const toSnapshots = (list: typeof previewScaling.itemsA): ProductionItemSnapshot[] =>
        list.map((i) => {
          const mat = materialsMap.get(i.materialId);
          const price = mat?.pricePerKg ?? 0;
          const grams = Number(i.scaledGrams.toFixed(4));
          return {
            materialId: i.materialId,
            nameTh: i.nameTh,
            nameEn: i.nameEn,
            grade: i.grade,
            chemicalFormula: i.chemicalFormula,
            plannedGrams: grams,
            actualGrams: grams,
            unitPricePerKgSnapshot: price,
            costSnapshot: Number(((grams / 1000) * price).toFixed(2)),
          };
        });

      const created = await createProductionBatch({
        formula: activeFormula,
        formulaVersion: selectedVersionNum,
        plannedWeightAGrams: targetAGrams,
        plannedWeightBGrams: targetBGrams,
        scaleFactorA: Number(previewScaling.scaleFactorA.toFixed(6)),
        scaleFactorB: Number(previewScaling.scaleFactorB.toFixed(6)),
        itemsA: toSnapshots(previewScaling.itemsA),
        itemsB: toSnapshots(previewScaling.itemsB),
        laborCost,
        packagingCost,
        otherCost,
        producerName: producerName.trim() || 'ผู้ปฏิบัติการแล็บ',
        productionDate: new Date(productionDate).toISOString(),
        notes: notes.trim(),
      });
      setCreateOpen(false);
      openWeighingModal(created);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'สร้างใบสั่งผลิตไม่สำเร็จ',
        detail: err instanceof Error ? err.message : '',
      });
    } finally {
      setCreating(false);
    }
  };

  const openWeighingModal = (batch: ProductionBatch) => {
    setWeighBatch(batch);
    setActualItemsA(batch.itemsA.map((i) => ({ ...i })));
    setActualItemsB(batch.itemsB.map((i) => ({ ...i })));
    setActualLabor(batch.laborCost);
    setActualPackaging(batch.packagingCost);
    setActualOther(batch.otherCost);
    setActualProducer(batch.producerName);
    setActualNotes(batch.notes);
    setCompleteError('');
  };

  const handleCompleteWeighing = async () => {
    if (!weighBatch || completing) return;
    setCompleting(true);
    setCompleteError('');
    try {
      await completeProductionBatch(
        weighBatch.id,
        actualItemsA,
        actualItemsB,
        {
          laborCost: actualLabor,
          packagingCost: actualPackaging,
          otherCost: actualOther,
        },
        actualProducer,
        actualNotes
      );
      setWeighBatch(null);
    } catch (err) {
      setCompleteError(err instanceof Error ? err.message : 'ไม่สามารถยืนยันการผลิตได้');
    } finally {
      setCompleting(false);
    }
  };

  const sortedProductions = useMemo(
    () =>
      [...productions].sort(
        (a, b) => new Date(b.productionDate).getTime() - new Date(a.productionDate).getTime()
      ),
    [productions]
  );

  const displayTargetA = unit === 'kg' ? Number((targetAGrams / 1000).toFixed(4)) : targetAGrams;
  const displayTargetB = unit === 'kg' ? Number((targetBGrams / 1000).toFixed(4)) : targetBGrams;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#102423] dark:text-[#EEF4F3]">
            บันทึกการผลิตปุ๋ย (Production Batch)
          </h1>
          <p className="text-sm text-[#536968] dark:text-[#97AEAC] mt-1">
            สร้างใบสั่งผลิต ตรวจสอบสต็อก ยืนยันน้ำหนักชั่งจริง ตัดสต็อกอัตโนมัติแบบป้องกันการตัดซ้ำ และเก็บ Snapshot ถาวร
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          disabled={formulas.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] disabled:opacity-50 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>สร้างใบสั่งผลิตใหม่</span>
        </button>
      </div>

      {/* Batch List */}
      {sortedProductions.length === 0 ? (
        <EmptyState
          title="ยังไม่มีรายการผลิตปุ๋ย"
          description="เริ่มสร้างใบสั่งผลิตแรกเพื่อคำนวณใบชั่งสาร ตัดสต็อกวัตถุดิบ และบันทึกต้นทุนจริง"
          actionLabel={formulas.length > 0 ? 'สร้างใบสั่งผลิตใหม่' : 'ไปสร้างสูตรก่อน'}
          onAction={() => (formulas.length > 0 ? openCreateModal() : setActiveRoute('formula-lab'))}
        />
      ) : (
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] overflow-hidden no-print divide-y divide-[#D8E3E2] dark:divide-white/10">
          {sortedProductions.map((batch) => (
            <div key={batch.id} className="p-4 sm:px-5 hover:bg-white/70 dark:hover:bg-white/5 transition-colors space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-sm text-[#102423] dark:text-[#EEF4F3]">
                      {batch.batchNumber}
                    </span>
                    {batch.status === 'completed' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-100/80 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400">
                        <Lock className="w-3 h-3" />
                        <span>ผลิตเสร็จ · ตัดสต็อกแล้ว</span>
                      </span>
                    ) : batch.status === 'cancelled' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#E5ECEB] dark:bg-white/10 text-[#6B7B71]">
                        <XCircle className="w-3 h-3" />
                        <span>ยกเลิกแล้ว</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-100/80 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400">
                        <Factory className="w-3 h-3" />
                        <span>รอชั่งจริงและยืนยัน</span>
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-mono text-[#536968] dark:text-[#97AEAC] mt-0.5">
                    {formatDateDDMMYYYY(batch.productionDate)} · {batch.producerName || '—'}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <div className="font-mono font-bold text-sm text-[#144340] dark:text-[#9FD1CC] tabular-nums">
                    {formatCurrency(batch.totalCost, settings.currency)}
                  </div>
                  <div className="text-[11px] font-mono text-[#536968] dark:text-[#97AEAC] tabular-nums">
                    {formatCurrency(batch.costPerKg, settings.currency)}/kg
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-[#F4F8F7] dark:bg-white/5 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-medium text-[#102423] dark:text-[#EEF4F3]">
                    {batch.formulaCode} — {batch.formulaName}
                  </span>
                  <span className="text-[11px] text-[#536968] dark:text-[#97AEAC] font-mono ml-2">
                    v{batch.formulaVersion} · Scale A {batch.scaleFactorA.toFixed(2)}× / B {batch.scaleFactorB.toFixed(2)}×
                  </span>
                </div>
                <div className="font-mono tabular-nums text-[11px] text-[#144340] dark:text-[#9FD1CC]">
                  A: {formatWeight(batch.actualWeightAGrams, unit, settings.decimalPlaces)} · B:{' '}
                  {formatWeight(batch.actualWeightBGrams, unit, settings.decimalPlaces)}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-1.5">
                {(batch.status === 'weighing' || batch.status === 'planned') && (
                  <button
                    type="button"
                    onClick={() => openWeighingModal(batch)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B]"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    <span>ชั่งจริง/ตัดสต็อก</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setInspectBatch(batch)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>ใบสรุป</span>
                </button>
                {batch.status !== 'completed' && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(batch)}
                    title="ลบใบสั่งผลิต"
                    className="p-1.5 rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal 1: Create New Production Order */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="สร้างใบสั่งผลิตใหม่ (Production Order)"
        subtitle="เลือกสูตร เวอร์ชัน และขนาดผลิต ระบบจะคำนวณน้ำหนักสารและตรวจสต็อกพร้อมสร้าง Snapshot ราคาวัตถุดิบ ณ วันผลิต"
        size="xl"
      >
        <form onSubmit={handleCreateOrder} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">สูตรปุ๋ย A/B *</label>
              <select
                value={formulaId}
                onChange={(e) => {
                  const f = formulas.find((x) => x.id === e.target.value);
                  setFormulaId(e.target.value);
                  if (f) {
                    setSelectedVersionNum(f.currentVersion);
                    setTargetAGrams(f.itemsA.reduce((s, i) => s + i.weightGrams, 0) || 15000);
                    setTargetBGrams(f.itemsB.reduce((s, i) => s + i.weightGrams, 0) || 15000);
                    setLaborCost(f.defaultLaborCost);
                    setPackagingCost(f.defaultPackagingCost);
                    setOtherCost(f.defaultOtherCost);
                  }
                }}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              >
                {formulas.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.code} — {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">เวอร์ชันสูตร</label>
              <select
                value={selectedVersionNum}
                onChange={(e) => setSelectedVersionNum(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              >
                {availableVersions.map((v) => (
                  <option key={v} value={v}>
                    v{v} {v === activeFormula?.currentVersion ? '(ล่าสุด)' : '(Snapshot เดิม)'}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">วันที่ผลิต</label>
              <input
                type="date"
                value={productionDate}
                onChange={(e) => setProductionDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">ขนาดผลิต Formula A ({unit})</label>
              <input
                type="number"
                step={unit === 'kg' ? '0.1' : '10'}
                min="0"
                required
                value={displayTargetA}
                onChange={(e) => {
                  const v = Number(e.target.value) || 0;
                  setTargetAGrams(unit === 'kg' ? v * 1000 : v);
                }}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">ขนาดผลิต Formula B ({unit})</label>
              <input
                type="number"
                step={unit === 'kg' ? '0.1' : '10'}
                min="0"
                required
                value={displayTargetB}
                onChange={(e) => {
                  const v = Number(e.target.value) || 0;
                  setTargetBGrams(unit === 'kg' ? v * 1000 : v);
                }}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">ผู้ผลิต / ผู้รับผิดชอบ</label>
              <input
                type="text"
                value={producerName}
                onChange={(e) => setProducerName(e.target.value)}
                placeholder="ชื่อผู้ปฏิบัติการผลิต"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              />
            </div>
          </div>

          {/* Extra Production Costs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#D8E3E2] dark:border-white/10">
            <div>
              <label className="block text-xs font-medium mb-1">ค่าแรง ({settings.currency})</label>
              <input
                type="number"
                min="0"
                step="1"
                value={laborCost}
                onChange={(e) => setLaborCost(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">ค่าบรรจุภัณฑ์ ({settings.currency})</label>
              <input
                type="number"
                min="0"
                step="1"
                value={packagingCost}
                onChange={(e) => setPackagingCost(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">ค่าใช้จ่ายอื่น ({settings.currency})</label>
              <input
                type="number"
                min="0"
                step="1"
                value={otherCost}
                onChange={(e) => setOtherCost(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
              />
            </div>
          </div>

          {/* Aggregated Stock Sufficiency Check */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-[#102423] dark:text-[#EEF4F3]">
              ผลการตรวจสอบสต็อกวัตถุดิบรวม (รวมสารที่ใช้ทั้ง A และ B)
            </h4>
            {hasStockShortage && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  มีวัตถุดิบบางรายการสต็อกไม่เพียงพอ คุณสามารถสร้างใบสั่งผลิตแบบร่างไว้ก่อนได้ แต่ระบบจะไม่อนุญาตให้ยืนยันตัดสต็อกจนกว่าจะรับสินค้าเข้าคลังเพียงพอ
                </span>
              </div>
            )}
            <div className="max-h-48 overflow-y-auto border border-[#D8E3E2] dark:border-white/10 rounded-2xl divide-y divide-[#D8E3E2] dark:divide-white/10 text-xs">
              {aggregatedStockCheck.map((row) => (
                <div key={row.materialId} className="px-3 py-2 flex items-center justify-between gap-2">
                  <span className="truncate">{row.name}</span>
                  <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                    <span>ต้องใช้ {formatWeight(row.requiredGrams, unit, settings.decimalPlaces)}</span>
                    <span className="text-[#6B7B71]">/</span>
                    <span
                      className={
                        row.sufficient
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400 font-semibold'
                      }
                    >
                      คงเหลือ {formatWeight(row.stockGrams, unit, settings.decimalPlaces)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">หมายเหตุการผลิต</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="บันทึกเพิ่มเติมสำหรับ Batch นี้"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#D8E3E2] dark:border-white/10">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-sm rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-5 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] disabled:opacity-50"
            >
              {creating ? 'กำลังสร้างใบสั่งผลิต...' : 'สร้างใบสั่งผลิตและไปหน้าชั่งจริง'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal 2: Confirm Actual Weighed Grams & Complete Batch (Deduct Stock Once) */}
      <Modal
        open={Boolean(weighBatch)}
        onClose={() => setWeighBatch(null)}
        title={`ยืนยันน้ำหนักชั่งจริงและตัดสต็อก — ${weighBatch?.batchNumber}`}
        subtitle="กรอกน้ำหนักที่ชั่งได้จริง (กรัม g) เมื่อกดยืนยัน ระบบจะตัดสต็อกทันทีและล็อก Snapshot ของ Batch นี้ถาวร"
        size="xl"
      >
        {weighBatch && (
          <div className="space-y-5">
            {completeError && (
              <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200 whitespace-pre-line">
                {completeError}
              </div>
            )}

            {(['A', 'B'] as const).map((side) => {
              const items = side === 'A' ? actualItemsA : actualItemsB;
              const setItems = side === 'A' ? setActualItemsA : setActualItemsB;
              return (
                <div key={side} className="space-y-2">
                  <h4 className="text-sm font-semibold text-[#144340] dark:text-[#9FD1CC]">
                    Formula {side} — บันทึกน้ำหนักที่ชั่งได้จริง (g)
                  </h4>
                  <div className="border border-[#D8E3E2] dark:border-white/10 rounded-2xl overflow-hidden divide-y divide-[#D8E3E2] dark:divide-white/10">
                    {items.map((item, idx) => (
                      <div key={`${side}_${item.materialId}_${idx}`} className="p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-[#102423] dark:text-[#EEF4F3]">
                            {item.nameTh}{' '}
                            <span className="text-[#6B7B71] font-normal">({item.grade})</span>
                          </p>
                          <p className="text-[11px] font-mono text-[#536968] dark:text-[#97AEAC] mt-0.5 tabular-nums">
                            แผน: {formatNumber(item.plannedGrams, 2)} g ·{' '}
                            {formatCurrency(item.unitPricePerKgSnapshot, settings.currency)}/kg
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] text-[#536968] dark:text-[#97AEAC]">ชั่งจริง:</span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.actualGrams}
                            onChange={(e) => {
                              const v = Math.max(0, Number(e.target.value) || 0);
                              setItems((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, actualGrams: v } : row))
                              );
                            }}
                            className="w-24 px-2 py-1 text-right font-mono tabular-nums rounded-md border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                          />
                          <span className="text-[11px] font-mono text-[#6B7B71]">g</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">ค่าแรงจริง ({settings.currency})</label>
                <input
                  type="number"
                  min="0"
                  value={actualLabor}
                  onChange={(e) => setActualLabor(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-1.5 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">ค่าบรรจุภัณฑ์จริง ({settings.currency})</label>
                <input
                  type="number"
                  min="0"
                  value={actualPackaging}
                  onChange={(e) => setActualPackaging(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-1.5 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">ค่าใช้จ่ายอื่นจริง ({settings.currency})</label>
                <input
                  type="number"
                  min="0"
                  value={actualOther}
                  onChange={(e) => setActualOther(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-1.5 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">ผู้ผลิต</label>
                <input
                  type="text"
                  value={actualProducer}
                  onChange={(e) => setActualProducer(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">หมายเหตุสรุปการผลิต</label>
                <input
                  type="text"
                  value={actualNotes}
                  onChange={(e) => setActualNotes(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#D8E3E2] dark:border-white/10">
              <button
                type="button"
                onClick={async () => {
                  await cancelProductionBatch(weighBatch.id, 'ยกเลิกก่อนตัดสต็อก');
                  setWeighBatch(null);
                }}
                className="px-4 py-2 text-xs font-medium rounded-full border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                ยกเลิกใบสั่งผลิตนี้
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setWeighBatch(null)}
                  className="px-4 py-2 text-sm rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20"
                >
                  ปิดไว้ก่อน
                </button>
                <button
                  type="button"
                  disabled={completing}
                  onClick={() => void handleCompleteWeighing()}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{completing ? 'กำลังตัดสต็อกและบันทึก...' : 'ยืนยันการผลิตและตัดสต็อก'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal 3: Batch Production Summary Sheet (Screen + Printable A4 PDF) */}
      <Modal
        open={Boolean(inspectBatch)}
        onClose={() => setInspectBatch(null)}
        title={`ใบสรุปการผลิต — ${inspectBatch?.batchNumber}`}
        subtitle="ข้อมูล Snapshot ถาวร ณ วันที่ผลิต (ไม่เปลี่ยนแปลงเมื่อมีการแก้ไขสูตรหรือราคาในภายหลัง)"
        size="xl"
      >
        {inspectBatch && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-[#E5ECEB]/80 dark:bg-white/6 p-4 rounded-2xl border border-[#D8E3E2] dark:border-white/10">
              <div>
                <p className="text-[#536968] dark:text-[#97AEAC]">วันที่ผลิต</p>
                <p className="font-mono font-semibold mt-0.5">{formatDateDDMMYYYY(inspectBatch.productionDate)}</p>
              </div>
              <div>
                <p className="text-[#536968] dark:text-[#97AEAC]">สูตร / เวอร์ชัน</p>
                <p className="font-mono font-semibold mt-0.5">
                  {inspectBatch.formulaCode} v{inspectBatch.formulaVersion}
                </p>
              </div>
              <div>
                <p className="text-[#536968] dark:text-[#97AEAC]">ต้นทุนรวมทั้งหมด</p>
                <p className="font-mono font-semibold text-[#144340] dark:text-[#9FD1CC] mt-0.5">
                  {formatCurrency(inspectBatch.totalCost, settings.currency)}
                </p>
              </div>
              <div>
                <p className="text-[#536968] dark:text-[#97AEAC]">ต้นทุนต่อกิโลกรัม</p>
                <p className="font-mono font-semibold mt-0.5">
                  {formatCurrency(inspectBatch.costPerKg, settings.currency)}/kg
                </p>
              </div>
            </div>

            {(['A', 'B'] as const).map((side) => {
              const list = side === 'A' ? inspectBatch.itemsA : inspectBatch.itemsB;
              return (
                <div key={side}>
                  <h4 className="text-xs font-semibold mb-1.5">รายการชั่งจริง Formula {side}</h4>
                  <div className="border border-[#D8E3E2] dark:border-white/10 rounded-2xl overflow-hidden text-[11px] sm:text-xs">
                    <div className="grid grid-cols-[1.5fr_0.9fr_0.9fr_1fr] gap-2 px-3 py-2 bg-[#E5ECEB]/80 dark:bg-white/6 border-b border-[#D8E3E2] dark:border-white/10 font-medium text-[#536968] dark:text-[#97AEAC]">
                      <div>วัตถุดิบ</div>
                      <div className="text-right">วางแผน</div>
                      <div className="text-right">ชั่งจริง</div>
                      <div className="text-right">ต้นทุน</div>
                    </div>
                    <div className="divide-y divide-[#D8E3E2] dark:divide-white/10 font-mono tabular-nums">
                      {list.map((i, idx) => (
                        <div key={`${side}_${i.materialId}_${idx}`} className="grid grid-cols-[1.5fr_0.9fr_0.9fr_1fr] gap-2 px-3 py-2 items-center">
                          <div className="font-sans min-w-0">
                            <span className="font-medium break-words">{i.nameTh}</span>{' '}
                            <span className="text-[10px] text-[#6B7B71]">({i.grade})</span>
                          </div>
                          <div className="text-right text-[10px] sm:text-xs">
                            {formatWeight(i.plannedGrams, unit, settings.decimalPlaces)}
                          </div>
                          <div className="text-right font-semibold text-[10px] sm:text-xs">
                            {formatWeight(i.actualGrams, unit, settings.decimalPlaces)}
                          </div>
                          <div className="text-right text-[10px] sm:text-xs">
                            {formatCurrency(i.costSnapshot, settings.currency)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={triggerPrintDocument}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B]"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>พิมพ์ใบสรุปการผลิต / PDF</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Printable Summary Sheet when printing from inspected batch */}
      {inspectBatch && (
        <div className="hidden print-only space-y-4">
          <h1 className="text-xl font-bold border-b border-gray-300 pb-2">
            ใบสรุปการผลิตปุ๋ย A/B — {inspectBatch.batchNumber}
          </h1>
          <p className="text-sm">
            วันที่ผลิต: {formatDateDDMMYYYY(inspectBatch.productionDate)} · สูตร: {inspectBatch.formulaCode}{' '}
            {inspectBatch.formulaName} (v{inspectBatch.formulaVersion}) · ผู้ผลิต: {inspectBatch.producerName}
          </p>
          <p className="text-sm font-mono">
            น้ำหนักจริง A: {formatWeight(inspectBatch.actualWeightAGrams, unit, settings.decimalPlaces)} · B:{' '}
            {formatWeight(inspectBatch.actualWeightBGrams, unit, settings.decimalPlaces)} · ต้นทุนรวม:{' '}
            {formatCurrency(inspectBatch.totalCost, settings.currency)} (
            {formatCurrency(inspectBatch.costPerKg, settings.currency)}/kg)
          </p>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ยืนยันการลบใบสั่งผลิต"
        description={`ต้องการลบใบสั่งผลิต ${deleteTarget?.batchNumber} ออกจากระบบใช่หรือไม่?`}
        confirmLabel="ยืนยันลบ"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) await deleteProductionBatch(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
