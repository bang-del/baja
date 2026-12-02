import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Factory,
  Printer,
} from 'lucide-react';
import { useLab } from '../context/LabContext';
import { scaleFormula } from '../utils/calculations';
import { EmptyState } from '../components/UiPrimitives';
import { exportWeighingSheetXlsx, triggerPrintDocument } from '../utils/exportUtils';
import {
  formatCurrency,
  formatDateDDMMYYYY,
  formatNumber,
  formatWeight,
} from '../utils/format';

export const FormulaScalingPage: React.FC = () => {
  const {
    formulas,
    materialsMap,
    selectedFormulaId,
    setSelectedFormulaId,
    setScalingDraft,
    setActiveRoute,
    settings,
    unit,
    setUnit,
  } = useLab();

  const activeFormula = useMemo(
    () => formulas.find((f) => f.id === selectedFormulaId) || formulas[0] || null,
    [formulas, selectedFormulaId]
  );

  const originalAGrams = useMemo(
    () => (activeFormula ? activeFormula.itemsA.reduce((s, i) => s + i.weightGrams, 0) : 0),
    [activeFormula]
  );
  const originalBGrams = useMemo(
    () => (activeFormula ? activeFormula.itemsB.reduce((s, i) => s + i.weightGrams, 0) : 0),
    [activeFormula]
  );

  const [targetAGrams, setTargetAGrams] = useState<number>(25000);
  const [targetBGrams, setTargetBGrams] = useState<number>(25000);

  // Sync default targets whenever formula changes
  useEffect(() => {
    if (originalAGrams > 0) setTargetAGrams(originalAGrams);
    if (originalBGrams > 0) setTargetBGrams(originalBGrams);
  }, [activeFormula?.id, originalAGrams, originalBGrams]);

  const scaling = useMemo(() => {
    if (!activeFormula) return null;
    return scaleFormula(
      activeFormula.itemsA,
      activeFormula.itemsB,
      targetAGrams,
      targetBGrams,
      materialsMap
    );
  }, [activeFormula, targetAGrams, targetBGrams, materialsMap]);

  if (!activeFormula || !scaling) {
    return (
      <EmptyState
        title="ยังไม่มีสูตรสำหรับขยายหรือย่อสูตร"
        description="กรุณาสร้างสูตรใน Formula Lab ก่อนเริ่มคำนวณขยายสูตร"
        actionLabel="ไปที่ Formula Lab"
        onAction={() => setActiveRoute('formula-lab')}
      />
    );
  }

  const displayTargetA = unit === 'kg' ? Number((targetAGrams / 1000).toFixed(4)) : targetAGrams;
  const displayTargetB = unit === 'kg' ? Number((targetBGrams / 1000).toFixed(4)) : targetBGrams;

  const setPresetKg = (kg: number) => {
    setTargetAGrams(kg * 1000);
    setTargetBGrams(kg * 1000);
  };

  const handleCreateProductionFromScaled = () => {
    setScalingDraft({
      formulaId: activeFormula.id,
      targetWeightAGrams: targetAGrams,
      targetWeightBGrams: targetBGrams,
    });
    setActiveRoute('production');
  };

  const renderScaledTable = (
    side: 'A' | 'B',
    items: typeof scaling.itemsA,
    origTotal: typeof scaling.originalTotalAGrams,
    targetTotal: typeof scaling.targetTotalAGrams,
    factor: typeof scaling.scaleFactorA
  ) => (
    <section className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] overflow-hidden print-break-inside-avoid">
      <div className="px-5 py-3.5 border-b border-[#D8E3E2] dark:border-white/10 bg-[#E5ECEB]/80 dark:bg-white/6 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[#102423] dark:text-[#EEF4F3]">
            ใบชั่งสาร Formula {side}
          </h2>
          <p className="text-xs font-mono tabular-nums text-[#536968] dark:text-[#97AEAC]">
            ต้นฉบับ {formatWeight(origTotal, unit, settings.decimalPlaces)} → เป้าหมาย{' '}
            {formatWeight(targetTotal, unit, settings.decimalPlaces)} · Scale Factor ={' '}
            {factor.toFixed(6)}
          </p>
        </div>
      </div>

      <div className="divide-y divide-[#D8E3E2] dark:divide-white/10">
        {items.map((item, idx) => (
          <div key={`${side}_${item.materialId}_${idx}`} className="p-3.5 sm:px-5 space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-semibold text-[#102423] dark:text-[#EEF4F3] leading-snug">
                  {idx + 1}. {item.nameTh}
                </p>
                <p className="text-[11px] text-[#536968] dark:text-[#97AEAC]">
                  {item.grade || item.nameEn}
                  {item.chemicalFormula ? ` · ${item.chemicalFormula}` : ''}
                </p>
              </div>
              <div className="text-[11px] shrink-0">
                {item.isStockSufficient ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>พอ ({formatWeight(item.stockGrams, unit, settings.decimalPlaces)})</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>ไม่พอ ({formatWeight(item.stockGrams, unit, settings.decimalPlaces)})</span>
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] sm:text-xs font-mono tabular-nums">
              <div>
                <span className="block text-[10px] font-sans text-[#536968] dark:text-[#97AEAC]">
                  สูตรเดิม
                </span>
                <span className="text-[#536968] dark:text-[#97AEAC]">
                  {formatWeight(item.originalGrams, unit, settings.decimalPlaces)}
                </span>
              </div>
              <div>
                <span className="block text-[10px] font-sans text-[#536968] dark:text-[#97AEAC]">
                  น้ำหนักชั่งใหม่
                </span>
                <span className="font-bold text-[#144340] dark:text-[#9FD1CC]">
                  {formatWeight(item.scaledGrams, unit, settings.decimalPlaces)}
                </span>
              </div>
              <div className="text-right">
                <span className="block text-[10px] font-sans text-[#536968] dark:text-[#97AEAC]">
                  ผลต่าง / ทุน
                </span>
                <span>
                  {item.deltaGrams.gt(0) ? '+' : ''}
                  {formatWeight(item.deltaGrams, unit, settings.decimalPlaces)}
                </span>
                <span className="block text-[10px] text-[#536968] dark:text-[#97AEAC] no-print">
                  {formatCurrency(item.estimatedCost, settings.currency)}
                </span>
              </div>
            </div>

            <div className="hidden print-only pt-1 text-[11px]">
              ตรวจชั่งจริง: _______________________
            </div>
          </div>
        ))}
      </div>
    </section>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#102423] dark:text-[#EEF4F3]">
            ขยายและย่อสูตรการผลิต (Formula Scaling)
          </h1>
          <p className="text-sm text-[#536968] dark:text-[#97AEAC] mt-1">
            คำนวณ Scale Factor ด้วย Decimal ความแม่นยำสูงโดยไม่ปัดเศษระหว่างคำนวณ พร้อมสร้างใบชั่งสารและส่งต่อไปผลิตจริง
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportWeighingSheetXlsx(
                activeFormula.name,
                activeFormula.code,
                scaling,
                unit,
                settings.decimalPlaces
              )
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/18 backdrop-blur-md transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>ใบชั่งสาร Excel</span>
          </button>
          <button
            type="button"
            onClick={triggerPrintDocument}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/18 backdrop-blur-md transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>พิมพ์ใบชั่งสาร / PDF</span>
          </button>
          <button
            type="button"
            onClick={handleCreateProductionFromScaled}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] transition-colors"
          >
            <Factory className="w-4 h-4" />
            <span>นำไปสร้างใบสั่งผลิต</span>
          </button>
        </div>
      </div>

      {/* Print Header */}
      <div className="hidden print-only border-b border-gray-300 pb-3 mb-4">
        <h1 className="text-xl font-bold">ใบชั่งสารการผลิตปุ๋ย A/B (Weighing Sheet) — {settings.systemName}</h1>
        <p className="text-sm mt-1">
          สูตร: {activeFormula.code} — {activeFormula.name} (v{activeFormula.currentVersion}) · วันที่พิมพ์:{' '}
          {formatDateDDMMYYYY(new Date())}
        </p>
      </div>

      {/* Controls Card */}
      <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-5 space-y-4 no-print">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-[#536968] dark:text-[#97AEAC] mb-1">
              เลือกสูตรต้นฉบับ
            </label>
            <select
              value={activeFormula.id}
              onChange={(e) => setSelectedFormulaId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            >
              {formulas.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.code} — {f.name} (v{f.currentVersion})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#536968] dark:text-[#97AEAC] mb-1">
              น้ำหนักเป้าหมาย Formula A ({unit})
            </label>
            <input
              type="number"
              step={unit === 'kg' ? '0.1' : '10'}
              min="0"
              value={displayTargetA}
              onChange={(e) => {
                const v = Number(e.target.value) || 0;
                setTargetAGrams(unit === 'kg' ? v * 1000 : v);
              }}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#536968] dark:text-[#97AEAC] mb-1">
              น้ำหนักเป้าหมาย Formula B ({unit})
            </label>
            <input
              type="number"
              step={unit === 'kg' ? '0.1' : '10'}
              min="0"
              value={displayTargetB}
              onChange={(e) => {
                const v = Number(e.target.value) || 0;
                setTargetBGrams(unit === 'kg' ? v * 1000 : v);
              }}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#ECEFEC] dark:border-[#1E2A24]">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[#536968] dark:text-[#97AEAC]">ขนาดผลิตด่วน (A และ B อย่างละ):</span>
            {[1, 5, 10, 15, 25, 50].map((kg) => (
              <button
                key={kg}
                type="button"
                onClick={() => setPresetKg(kg)}
                className="px-3 py-1 rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 font-mono hover:bg-white dark:hover:bg-white/20 transition-colors"
              >
                {kg} kg
              </button>
            ))}
            <button
              type="button"
              onClick={() => setUnit(unit === 'kg' ? 'g' : 'kg')}
              className="px-3 py-1 rounded-full bg-[#DCE6E5] dark:bg-white/15 text-[#0F2D2B] dark:text-[#EEF4F3] font-medium hover:bg-[#CDDADA] dark:hover:bg-white/25 transition-colors"
            >
              สลับหน่วยเป็น {unit === 'kg' ? 'กรัม (g)' : 'กิโลกรัม (kg)'}
            </button>
          </div>

          <div className="text-xs font-mono tabular-nums text-[#144340] dark:text-[#9FD1CC] font-semibold">
            ต้นทุนวัตถุดิบประมาณการ: {formatCurrency(scaling.totalEstimatedCost, settings.currency)}
          </div>
        </div>
      </div>

      {/* Formula Equation Trace */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-4 font-mono">
          <p className="font-sans text-[#536968] dark:text-[#97AEAC] mb-1">สูตรคำนวณ Scale Factor A</p>
          <p>
            {formatNumber(scaling.targetTotalAGrams, 2)} g ÷ {formatNumber(scaling.originalTotalAGrams, 2)} g ={' '}
            <strong className="text-[#144340] dark:text-[#9FD1CC]">
              {scaling.scaleFactorA.toFixed(6)}×
            </strong>
          </p>
        </div>
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-4 font-mono">
          <p className="font-sans text-[#536968] dark:text-[#97AEAC] mb-1">สูตรคำนวณ Scale Factor B</p>
          <p>
            {formatNumber(scaling.targetTotalBGrams, 2)} g ÷ {formatNumber(scaling.originalTotalBGrams, 2)} g ={' '}
            <strong className="text-[#144340] dark:text-[#9FD1CC]">
              {scaling.scaleFactorB.toFixed(6)}×
            </strong>
          </p>
        </div>
      </div>

      {/* Weighing Sheet Tables */}
      <div className="space-y-6">
        {renderScaledTable(
          'A',
          scaling.itemsA,
          scaling.originalTotalAGrams,
          scaling.targetTotalAGrams,
          scaling.scaleFactorA
        )}
        {renderScaledTable(
          'B',
          scaling.itemsB,
          scaling.originalTotalBGrams,
          scaling.targetTotalBGrams,
          scaling.scaleFactorB
        )}
      </div>

      {/* Print Signature Footer */}
      <div className="hidden print-only pt-8 grid-cols-2 gap-8 text-xs">
        <div className="flex justify-between pt-6">
          <div>ผู้ชั่งสาร: ___________________________ วันที่: ____/____/______</div>
          <div>ผู้ตรวจสอบ: ___________________________ วันที่: ____/____/______</div>
        </div>
      </div>
    </div>
  );
};
