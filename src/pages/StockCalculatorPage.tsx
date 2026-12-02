import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Printer } from 'lucide-react';
import Decimal from 'decimal.js';
import { useLab } from '../context/LabContext';
import {
  calculateStockSolution,
  NUTRIENT_CATALOG,
} from '../utils/calculations';
import { EmptyState, WarningBannerList } from '../components/UiPrimitives';
import { triggerPrintDocument } from '../utils/exportUtils';
import { formatNumber } from '../utils/format';

export const StockCalculatorPage: React.FC = () => {
  const {
    formulas,
    materialsMap,
    selectedFormulaId,
    setSelectedFormulaId,
    setActiveRoute,
    settings,
  } = useLab();

  const [selectedSide, setSelectedSide] = useState<'A' | 'B'>('A');
  const [stockVolumeLiters, setStockVolumeLiters] = useState<number>(100);
  const [dilutionRatio, setDilutionRatio] = useState<number>(200);
  const [workingVolumeLiters, setWorkingVolumeLiters] = useState<number>(1000);
  const [customWeightOverrides, setCustomWeightOverrides] = useState<Record<string, number>>({});

  const activeFormula = useMemo(
    () => formulas.find((f) => f.id === selectedFormulaId) || formulas[0] || null,
    [formulas, selectedFormulaId]
  );

  const effectiveItemsA = useMemo(() => {
    if (!activeFormula) return [];
    return activeFormula.itemsA.map((item) => ({
      ...item,
      weightGrams:
        customWeightOverrides[`A_${item.id}`] !== undefined
          ? customWeightOverrides[`A_${item.id}`]
          : item.weightGrams,
    }));
  }, [activeFormula, customWeightOverrides]);

  const effectiveItemsB = useMemo(() => {
    if (!activeFormula) return [];
    return activeFormula.itemsB.map((item) => ({
      ...item,
      weightGrams:
        customWeightOverrides[`B_${item.id}`] !== undefined
          ? customWeightOverrides[`B_${item.id}`]
          : item.weightGrams,
    }));
  }, [activeFormula, customWeightOverrides]);

  const stockA = useMemo(
    () =>
      calculateStockSolution(
        {
          side: 'A',
          items: effectiveItemsA,
          stockVolumeLiters,
          dilutionRatio,
          finalWorkingVolumeLiters: workingVolumeLiters,
        },
        materialsMap
      ),
    [effectiveItemsA, stockVolumeLiters, dilutionRatio, workingVolumeLiters, materialsMap]
  );

  const stockB = useMemo(
    () =>
      calculateStockSolution(
        {
          side: 'B',
          items: effectiveItemsB,
          stockVolumeLiters,
          dilutionRatio,
          finalWorkingVolumeLiters: workingVolumeLiters,
        },
        materialsMap
      ),
    [effectiveItemsB, stockVolumeLiters, dilutionRatio, workingVolumeLiters, materialsMap]
  );

  const activeResult = selectedSide === 'A' ? stockA : stockB;
  const activeItems = selectedSide === 'A' ? effectiveItemsA : effectiveItemsB;

  // Water to add when mixing BOTH Stock A and Stock B sequentially into the final working tank
  const combinedWaterToAddL = useMemo(() => {
    const usedA = stockA.stockNeededLiters;
    const usedB = stockB.stockNeededLiters;
    return Decimal.max(0, new Decimal(workingVolumeLiters || 0).minus(usedA).minus(usedB));
  }, [stockA.stockNeededLiters, stockB.stockNeededLiters, workingVolumeLiters]);

  if (!activeFormula) {
    return (
      <EmptyState
        title="ยังไม่มีสูตรสำหรับคำนวณ Stock Solution"
        description="กรุณาสร้างสูตรใน Formula Lab ก่อนใช้งานเครื่องคำนวณ Stock"
        actionLabel="ไปที่ Formula Lab"
        onAction={() => setActiveRoute('formula-lab')}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#102423] dark:text-[#EEF4F3]">
            คำนวณสารละลายเข้มข้น A/B (Stock Calculator)
          </h1>
          <p className="text-sm text-[#536968] dark:text-[#97AEAC] mt-1">
            คำนวณความเข้มข้นสาร (g/L) ขีดจำกัดการละลาย และความเข้มข้นธาตุอาหารก่อน-หลังเจือจาง (mg/L หรือ ppm)
          </p>
        </div>
        <button
          type="button"
          onClick={triggerPrintDocument}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] transition-colors self-start lg:self-auto"
        >
          <Printer className="w-4 h-4" />
          <span>พิมพ์แผนเตรียม Stock / PDF</span>
        </button>
      </div>

      {/* Controls Card */}
      <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-[#536968] dark:text-[#97AEAC] mb-1">
              เลือกสูตร A/B
            </label>
            <select
              value={activeFormula.id}
              onChange={(e) => {
                setSelectedFormulaId(e.target.value);
                setCustomWeightOverrides({});
              }}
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
              ปริมาตรถัง Stock (ลิตร L)
            </label>
            <input
              type="number"
              min="0.1"
              step="1"
              value={stockVolumeLiters}
              onChange={(e) => setStockVolumeLiters(Math.max(0.1, Number(e.target.value) || 0.1))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#536968] dark:text-[#97AEAC] mb-1">
              อัตราการเจือจาง (1 : X)
            </label>
            <input
              type="number"
              min="1"
              step="10"
              value={dilutionRatio}
              onChange={(e) => setDilutionRatio(Math.max(1, Number(e.target.value) || 1))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#536968] dark:text-[#97AEAC] mb-1">
              ปริมาตรน้ำปุ๋ยใช้งานจริง (L)
            </label>
            <input
              type="number"
              min="1"
              step="10"
              value={workingVolumeLiters}
              onChange={(e) => setWorkingVolumeLiters(Math.max(1, Number(e.target.value) || 1))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#D8E3E2] dark:border-white/10">
          <div className="inline-flex items-center p-1 rounded-full bg-[#DCE6E5]/85 dark:bg-white/10 border border-[#C9D6D5] dark:border-white/14 backdrop-blur-md">
            <button
              type="button"
              onClick={() => setSelectedSide('A')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-full transition-colors ${
                selectedSide === 'A'
                  ? 'bg-[#0F2D2B] text-white dark:bg-[#EFF5F4] dark:text-[#0F2D2B] shadow-xs'
                  : 'text-[#4B6361] dark:text-[#9CB3B1]'
              }`}
            >
              ตรวจสอบ Stock A
            </button>
            <button
              type="button"
              onClick={() => setSelectedSide('B')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-full transition-colors ${
                selectedSide === 'B'
                  ? 'bg-[#0F2D2B] text-white dark:bg-[#EFF5F4] dark:text-[#0F2D2B] shadow-xs'
                  : 'text-[#4B6361] dark:text-[#9CB3B1]'
              }`}
            >
              ตรวจสอบ Stock B
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[#536968] dark:text-[#97AEAC]">อัตราเจือจางยอดนิยม:</span>
            {[100, 200, 250].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setDilutionRatio(r)}
                className={`px-3 py-1 rounded-full border font-mono transition-colors ${
                  dilutionRatio === r
                    ? 'border-[#0F2D2B] bg-[#0F2D2B] text-white dark:border-[#EFF5F4] dark:bg-[#EFF5F4] dark:text-[#0F2D2B] font-semibold'
                    : 'border-[#C9D6D5] dark:border-white/15 bg-white/75 dark:bg-white/8'
                }`}
              >
                1:{r} ({formatNumber(1000 / r, 1)} mL/L)
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Scientific Safety Warnings (NEVER mix A & B stock directly, EC limitation, solubility) */}
      <WarningBannerList warnings={activeResult.warnings} />

      {/* Dilution Mixing Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-4">
          <p className="text-xs text-[#536968] dark:text-[#97AEAC]">
            ปริมาณ Stock {selectedSide} ที่ต้องตวง
          </p>
          <p className="text-xl font-mono font-semibold tabular-nums mt-1 text-[#144340] dark:text-[#9FD1CC]">
            {formatNumber(activeResult.stockNeededLiters, 2)} L
          </p>
          <p className="text-xs font-mono text-[#6B7B71] mt-0.5">
            ({formatNumber(activeResult.stockNeededMl, 0)} mL ที่อัตรา 1:{dilutionRatio})
          </p>
        </div>

        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-4">
          <p className="text-xs text-[#536968] dark:text-[#97AEAC]">
            น้ำเปล่าตั้งต้นในถังผสม (เมื่อใช้ทั้ง A และ B)
          </p>
          <p className="text-xl font-mono font-semibold tabular-nums mt-1">
            {formatNumber(combinedWaterToAddL, 2)} L
          </p>
          <p className="text-xs text-[#6B7B71] mt-0.5">
            เติม Stock A → คนให้เข้ากัน → เติม Stock B
          </p>
        </div>

        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-4">
          <p className="text-xs text-[#536968] dark:text-[#97AEAC]">
            ความเข้มข้นเกลือรวมใน Stock {selectedSide}
          </p>
          <p className="text-xl font-mono font-semibold tabular-nums mt-1">
            {formatNumber(activeResult.totalSaltGPerL, 2)} g/L
          </p>
          <p className="text-xs text-[#6B7B71] mt-0.5">
            ในถัง Stock {formatNumber(stockVolumeLiters, 1)} L
          </p>
        </div>

        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-4">
          <p className="text-xs text-[#536968] dark:text-[#97AEAC]">
            อัตราการเติมต่อน้ำ 1 ลิตร
          </p>
          <p className="text-xl font-mono font-semibold tabular-nums mt-1">
            {formatNumber(1000 / dilutionRatio, 2)} mL/L
          </p>
          <p className="text-xs text-[#6B7B71] mt-0.5">
            (อย่างละ {formatNumber(1000 / dilutionRatio, 2)} mL สำหรับ A และ B)
          </p>
        </div>
      </div>

      {/* Salt Concentration & Solubility Table */}
      <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#D8E3E2] dark:border-white/10 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">
              ความเข้มข้นสารและการละลายใน Stock {selectedSide} ({formatNumber(stockVolumeLiters, 1)} L)
            </h2>
            <p className="text-xs text-[#536968] dark:text-[#97AEAC]">
              สามารถทดลองปรับน้ำหนักสาร (g) ในตารางเพื่อตรวจสอบผลต่อการละลายและ ppm ได้ทันทีโดยไม่แก้สูตรต้นฉบับ
            </p>
          </div>
          {Object.keys(customWeightOverrides).length > 0 && (
            <button
              type="button"
              onClick={() => setCustomWeightOverrides({})}
              className="text-xs font-medium text-[#144340] dark:text-[#9FD1CC] hover:underline no-print"
            >
              รีเซ็ตน้ำหนักตามสูตรจริง
            </button>
          )}
        </div>

        <div className="divide-y divide-[#D8E3E2] dark:divide-white/10">
          {activeItems.map((item) => {
            const salt = activeResult.salts.find((s) => s.materialId === item.materialId);
            if (!salt) return null;
            return (
              <div key={item.id} className="p-4 sm:px-5 space-y-2.5 hover:bg-white/70 dark:hover:bg-white/5 transition-colors">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-[#102423] dark:text-[#EEF4F3] leading-snug">
                      {salt.nameTh}
                    </p>
                    <p className="text-[11px] text-[#536968] dark:text-[#97AEAC] mt-0.5 break-words">
                      {salt.nameEn} {salt.chemicalFormula ? `· ${salt.chemicalFormula}` : ''}
                    </p>
                  </div>
                  <div className="text-[11px] shrink-0">
                    {salt.solubilityStatus === 'exceeded' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100/80 dark:bg-red-950/40 text-red-700 dark:text-red-400 font-semibold">
                        <AlertTriangle className="w-3 h-3" />
                        <span>เกินขีดจำกัด</span>
                      </span>
                    ) : salt.solubilityStatus === 'near_limit' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100/80 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 font-medium">
                        <AlertTriangle className="w-3 h-3" />
                        <span>ใกล้ขีดจำกัด</span>
                      </span>
                    ) : salt.solubilityStatus === 'safe' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100/80 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>ละลายได้ดี</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E5ECEB] dark:bg-white/10 text-[#6B7B71]">
                        <Info className="w-3 h-3" />
                        <span>ไม่มีค่าละลาย</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
                  <div className="inline-flex items-center gap-1.5">
                    <span className="text-[11px] text-[#536968] dark:text-[#97AEAC]">น้ำหนัก (g):</span>
                    <input
                      type="number"
                      min="0"
                      step="10"
                      value={item.weightGrams}
                      onChange={(e) =>
                        setCustomWeightOverrides((prev) => ({
                          ...prev,
                          [`${selectedSide}_${item.id}`]: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-24 px-2 py-1 text-right text-xs sm:text-sm font-mono tabular-nums rounded-md border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
                    />
                  </div>

                  <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums">
                    <div>
                      <span className="text-[#536968] dark:text-[#97AEAC] font-sans mr-1">Stock:</span>
                      <span className="font-semibold text-[#102423] dark:text-[#EEF4F3]">
                        {formatNumber(salt.stockConcentrationGPerL, settings.decimalPlaces)} g/L
                      </span>
                    </div>
                    <div className="text-[#536968] dark:text-[#97AEAC]">
                      <span className="font-sans mr-1">ขีดจำกัด:</span>
                      <span>
                        {salt.maxSolubilityGPerL ? `${formatNumber(salt.maxSolubilityGPerL, 1)} g/L` : 'ไม่ระบุ'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Nutrient Concentrations in Stock (mg/L) & Final Diluted Solution (mg/L = ppm) */}
      <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#D8E3E2] dark:border-white/10">
          <h2 className="text-base font-semibold">
            ความเข้มข้นธาตุอาหารใน Stock และหลังเจือจางที่อัตรา 1:{dilutionRatio} (mg/L หรือ ppm)
          </h2>
          <p className="text-xs text-[#536968] dark:text-[#97AEAC] mt-0.5">
            แสดงทั้งฝั่ง Stock {selectedSide} และผลรวมสุทธิในถังน้ำใช้งานจริงเมื่อเติม Stock A และ B แยกกันตามลำดับ
          </p>
        </div>

        <div className="grid grid-cols-[1.3fr_repeat(4,minmax(0,1fr))] gap-1.5 px-3 sm:px-5 py-2.5 border-b border-[#D8E3E2] dark:border-white/10 bg-[#E5ECEB]/80 dark:bg-white/6 text-[10px] sm:text-xs font-medium text-[#536968] dark:text-[#97AEAC]">
          <div>ธาตุอาหาร</div>
          <div className="text-right">Stock {selectedSide}</div>
          <div className="text-right">เจือจาง A</div>
          <div className="text-right">เจือจาง B</div>
          <div className="text-right">รวม ppm</div>
        </div>
        <div className="divide-y divide-[#D8E3E2] dark:divide-white/10 font-mono tabular-nums text-[10px] sm:text-xs">
          {NUTRIENT_CATALOG.map((n) => {
            const stockSideVal = activeResult.stockNutrientMgPerL[n.key];
            const dilA = stockA.dilutedNutrientMgPerL[n.key];
            const dilB = stockB.dilutedNutrientMgPerL[n.key];
            const dilTotal = dilA.plus(dilB);
            const dec = n.group === 'micro' ? 3 : settings.decimalPlaces;

            return (
              <div
                key={n.key}
                className="grid grid-cols-[1.3fr_repeat(4,minmax(0,1fr))] gap-1.5 px-3 sm:px-5 py-2.5 items-center hover:bg-white/70 dark:hover:bg-white/5"
              >
                <div className="font-sans min-w-0">
                  <span className="font-mono font-semibold text-xs sm:text-sm text-[#102423] dark:text-[#EEF4F3]">
                    {n.symbol}
                  </span>
                  <span className="block sm:inline text-[9px] sm:text-xs text-[#536968] dark:text-[#97AEAC] sm:ml-1.5 truncate">
                    {n.labelTh}
                  </span>
                </div>
                <div className="text-right truncate">{formatNumber(stockSideVal, dec)}</div>
                <div className="text-right truncate">{formatNumber(dilA, dec)}</div>
                <div className="text-right truncate">{formatNumber(dilB, dec)}</div>
                <div className="text-right font-semibold text-[#144340] dark:text-[#9FD1CC] truncate">
                  {formatNumber(dilTotal, dec)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
