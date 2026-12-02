import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  Info,
  Printer,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLab } from '../context/LabContext';
import {
  calculateFormulaNutrients,
  NUTRIENT_CATALOG,
} from '../utils/calculations';
import { EmptyState, WarningBannerList } from '../components/UiPrimitives';
import { exportFormulaReportXlsx, triggerPrintDocument } from '../utils/exportUtils';
import { formatNumber, formatWeight } from '../utils/format';

export const NutrientAnalysisPage: React.FC = () => {
  const {
    formulas,
    materialsMap,
    selectedFormulaId,
    setSelectedFormulaId,
    setActiveRoute,
    settings,
    unit,
  } = useLab();

  const [showFormulaAudit, setShowFormulaAudit] = useState(true);

  const activeFormula = useMemo(
    () => formulas.find((f) => f.id === selectedFormulaId) || formulas[0] || null,
    [formulas, selectedFormulaId]
  );

  const analysis = useMemo(() => {
    if (!activeFormula) return null;
    return calculateFormulaNutrients(activeFormula.itemsA, activeFormula.itemsB, materialsMap);
  }, [activeFormula, materialsMap]);

  const macroChartData = useMemo(() => {
    if (!analysis) return [];
    // Plot strictly elemental macro & secondary (never mix P and P2O5 bars as additive!)
    const keys: ('totalN' | 'P' | 'K' | 'Ca' | 'Mg' | 'S')[] = [
      'totalN',
      'P',
      'K',
      'Ca',
      'Mg',
      'S',
    ];
    return keys.map((k) => {
      const meta = NUTRIENT_CATALOG.find((n) => n.key === k)!;
      return {
        name: meta.symbol,
        'สูตร A (g)': Number(analysis.sideA.grams[k].toFixed(2)),
        'สูตร B (g)': Number(analysis.sideB.grams[k].toFixed(2)),
      };
    });
  }, [analysis]);

  const microChartData = useMemo(() => {
    if (!analysis) return [];
    const keys: ('Fe' | 'Mn' | 'Zn' | 'B' | 'Cu' | 'Mo')[] = ['Fe', 'Mn', 'Zn', 'B', 'Cu', 'Mo'];
    return keys.map((k) => {
      const meta = NUTRIENT_CATALOG.find((n) => n.key === k)!;
      return {
        name: meta.symbol,
        'สูตร A (g)': Number(analysis.sideA.grams[k].toFixed(3)),
        'สูตร B (g)': Number(analysis.sideB.grams[k].toFixed(3)),
      };
    });
  }, [analysis]);

  if (!activeFormula || !analysis) {
    return (
      <EmptyState
        title="ยังไม่มีสูตรสำหรับวิเคราะห์ธาตุอาหาร"
        description="กรุณาสร้างสูตร A/B ในหน้า Formula Lab ก่อน"
        actionLabel="ไปที่ Formula Lab"
        onAction={() => setActiveRoute('formula-lab')}
      />
    );
  }

  const renderGroupRows = (group: 'macro' | 'secondary' | 'micro', groupTitle: string) => {
    const groupNutrients = NUTRIENT_CATALOG.filter((n) => n.group === group);
    return (
      <div>
        <div className="bg-[#E5ECEB]/80 dark:bg-white/6 px-3 sm:px-4 py-2 text-[11px] sm:text-xs font-semibold text-[#144340] dark:text-[#9FD1CC]">
          {groupTitle}
        </div>
        <div className="divide-y divide-[#D8E3E2] dark:divide-white/10">
          {groupNutrients.map((n) => {
            const gA = analysis.sideA.grams[n.key];
            const gB = analysis.sideB.grams[n.key];
            const gTotal = analysis.combined.grams[n.key];
            const pctDry = analysis.combined.percentDryMix[n.key];
            const dec = group === 'micro' ? Math.max(settings.decimalPlaces, 3) : settings.decimalPlaces;

            return (
              <div
                key={n.key}
                className="grid grid-cols-[1.45fr_1fr_1fr_1fr_0.9fr] items-center gap-1 px-3 sm:px-4 py-2 text-[10px] sm:text-xs hover:bg-white/75 dark:hover:bg-white/5 transition-colors"
              >
                <div className="min-w-0 pr-1">
                  <span className="font-mono font-semibold text-[#102423] dark:text-[#EEF4F3]">
                    {n.symbol}
                  </span>
                  <span className="text-[10px] sm:text-xs text-[#536968] dark:text-[#97AEAC] ml-1">
                    {n.labelTh}
                  </span>
                  <span className="block text-[9px] sm:text-[10px] text-[#6B7B71] dark:text-[#7E9487]">
                    {n.isOxide ? 'Oxide' : 'Elemental'}
                  </span>
                </div>
                <div className="text-right font-mono tabular-nums">
                  {formatNumber(gA, dec)}
                </div>
                <div className="text-right font-mono tabular-nums">
                  {formatNumber(gB, dec)}
                </div>
                <div className="text-right font-mono font-semibold tabular-nums text-[#144340] dark:text-[#9FD1CC]">
                  {formatNumber(gTotal, dec)}
                </div>
                <div className="text-right font-mono tabular-nums">
                  {formatNumber(pctDry, Math.max(dec, 2))}%
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#102423] dark:text-[#EEF4F3]">
            วิเคราะห์ธาตุอาหาร (Nutrient Analysis)
          </h1>
          <p className="text-sm text-[#536968] dark:text-[#97AEAC] mt-1">
            คำนวณปริมาณธาตุอาหารแบบ Deterministic ด้วย Decimal Arithmetic แยกฐาน Elemental และ Oxide ชัดเจน
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeFormula.id}
            onChange={(e) => setSelectedFormulaId(e.target.value)}
            className="px-4 py-2 text-sm font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-[#192D2C]/85 backdrop-blur-md min-w-[240px]"
          >
            {formulas.map((f) => (
              <option key={f.id} value={f.id}>
                {f.code} — {f.name} (v{f.currentVersion})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => exportFormulaReportXlsx(activeFormula, materialsMap, unit, settings.decimalPlaces)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/18 backdrop-blur-md transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={triggerPrintDocument}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>พิมพ์รายงาน / PDF</span>
          </button>
        </div>
      </div>

      {/* Print Header */}
      <div className="hidden print-only border-b border-gray-300 pb-3 mb-4">
        <h1 className="text-xl font-bold">รายงานวิเคราะห์ธาตุอาหาร — {settings.systemName}</h1>
        <p className="text-sm">
          สูตร: {activeFormula.code} — {activeFormula.name} (v{activeFormula.currentVersion})
        </p>
      </div>

      {/* Scientific Reference Formula Box */}
      <div className="bg-white/65 dark:bg-[#192D2C]/75 backdrop-blur-md border border-white/80 dark:border-white/12 rounded-2xl px-4 py-3 text-xs text-[#184B47] dark:text-[#CBE3E0] flex flex-wrap items-center gap-x-6 gap-y-1.5">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <Info className="w-4 h-4 shrink-0" />
          สูตรคำนวณมาตรฐานที่ใช้จริง:
        </span>
        <span className="font-mono">ธาตุอาหาร (g) = น้ำหนักสาร (g) × %ธาตุอาหาร ÷ 100</span>
        <span className="font-mono">P = P₂O₅ × 0.4364</span>
        <span className="font-mono">K = K₂O × 0.8301</span>
        <span className="font-mono">P₂O₅ = P × 2.291</span>
        <span className="font-mono">K₂O = K × 1.2046</span>
      </div>

      {/* Warnings & Unknown Materials Isolation */}
      <WarningBannerList warnings={analysis.warnings} />

      {analysis.combined.unknownMaterials.length > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                วัตถุดิบที่ยังไม่มีค่าวิเคราะห์ COA ({analysis.combined.unknownMaterials.length} รายการ — ระบบไม่สมมติค่าแทน)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveRoute('inventory')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-900 dark:text-amber-200 underline no-print"
            >
              <span>ไปกรอกค่า COA ในคลัง</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>
          <ul className="text-xs text-amber-900/90 dark:text-amber-200/90 space-y-1 list-disc pl-5">
            {analysis.combined.unknownMaterials.map((u, idx) => (
              <li key={`${u.materialId}_${idx}`}>
                สูตร {u.side}: <strong>{u.name}</strong> — น้ำหนัก{' '}
                <span className="font-mono">{formatWeight(u.weightGrams, unit, settings.decimalPlaces)}</span>{' '}
                (ถูกนับรวมในน้ำหนักรวมแห้ง แต่ไม่รวมในผลรวมธาตุอาหารจนกว่าจะระบุค่าจริง)
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-4">
          <p className="text-xs text-[#536968] dark:text-[#97AEAC]">น้ำหนักแห้งสูตร A</p>
          <p className="text-xl font-mono font-semibold tabular-nums mt-1">
            {formatWeight(analysis.sideA.totalWeightGrams, unit, settings.decimalPlaces)}
          </p>
        </div>
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-4">
          <p className="text-xs text-[#536968] dark:text-[#97AEAC]">น้ำหนักแห้งสูตร B</p>
          <p className="text-xl font-mono font-semibold tabular-nums mt-1">
            {formatWeight(analysis.sideB.totalWeightGrams, unit, settings.decimalPlaces)}
          </p>
        </div>
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-4">
          <p className="text-xs text-[#536968] dark:text-[#97AEAC]">สัดส่วน N-P₂O₅-K₂O (สูตรแห้งรวม)</p>
          <p className="text-xl font-mono font-semibold tabular-nums mt-1 text-[#144340] dark:text-[#9FD1CC]">
            {formatNumber(analysis.combined.percentDryMix.totalN, 1)}-
            {formatNumber(analysis.combined.percentDryMix.P2O5, 1)}-
            {formatNumber(analysis.combined.percentDryMix.K2O, 1)}
          </p>
        </div>
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-4">
          <p className="text-xs text-[#536968] dark:text-[#97AEAC]">สัดส่วน NO₃-N : NH₄-N</p>
          <p className="text-xl font-mono font-semibold tabular-nums mt-1">
            {analysis.combined.grams.totalN.gt(0)
              ? `${formatNumber(
                  analysis.combined.grams.nitrateN.div(analysis.combined.grams.totalN).mul(100),
                  1
                )}% : ${formatNumber(
                  analysis.combined.grams.ammoniumN.div(analysis.combined.grams.totalN).mul(100),
                  1
                )}%`
              : '—'}
          </p>
        </div>
      </div>

      {/* Nutrient Proportion Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 print-break-inside-avoid">
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-5">
          <h2 className="text-sm font-semibold text-[#102423] dark:text-[#EEF4F3] mb-1">
            สัดส่วนธาตุหลักและธาตุรองแบบ Elemental (กรัม)
          </h2>
          <p className="text-xs text-[#536968] dark:text-[#97AEAC] mb-4">
            แยกแสดงปริมาณจากสูตร A และสูตร B (N, P, K, Ca, Mg, S)
          </p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={macroChartData} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,145,134,0.2)" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#6B7B71' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#6B7B71' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="สูตร A (g)" stackId="ab" fill={settings.darkMode ? '#D9EAE8' : '#0F2D2B'} radius={[0, 0, 0, 0]} maxBarSize={38} />
                <Bar dataKey="สูตร B (g)" stackId="ab" fill="#4A7572" radius={[8, 8, 0, 0]} maxBarSize={38} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-5">
          <h2 className="text-sm font-semibold text-[#102423] dark:text-[#EEF4F3] mb-1">
            สัดส่วนจุลธาตุ (Micronutrients — กรัม)
          </h2>
          <p className="text-xs text-[#536968] dark:text-[#97AEAC] mb-4">
            ปริมาณธาตุเสริม Fe, Mn, Zn, B, Cu, Mo จากข้อมูลที่ยืนยันแล้ว
          </p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={microChartData} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(125,140,118,0.18)" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#6F7C6B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#6F7C6B' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="สูตร A (g)" stackId="micro" fill={settings.darkMode ? '#D9EAE8' : '#0F2D2B'} maxBarSize={38} />
                <Bar dataKey="สูตร B (g)" stackId="micro" fill="#9EC2BE" radius={[8, 8, 0, 0]} maxBarSize={38} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Detailed Nutrient Summary (Zero Horizontal Scroll) */}
      <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#D8E3E2] dark:border-white/10">
          <h2 className="text-base font-semibold text-[#102423] dark:text-[#EEF4F3]">
            ตารางสรุปปริมาณธาตุอาหารทั้งหมด (แยก A, B และรวม A+B)
          </h2>
        </div>
        <div>
          <div className="grid grid-cols-[1.45fr_1fr_1fr_1fr_0.9fr] gap-1 border-b border-[#D8E3E2] dark:border-white/10 bg-[#E5ECEB]/80 dark:bg-white/6 px-3 sm:px-4 py-2.5 text-[10px] sm:text-xs font-medium text-[#536968] dark:text-[#97AEAC]">
            <div>ธาตุอาหาร</div>
            <div className="text-right">A (g)</div>
            <div className="text-right">B (g)</div>
            <div className="text-right">รวม (g)</div>
            <div className="text-right">% แห้ง</div>
          </div>
          <div className="divide-y divide-[#D8E3E2] dark:divide-white/10">
            {renderGroupRows('macro', 'ธาตุอาหารหลัก (Macronutrients — แยก Elemental และ Oxide ไม่ปะปน)')}
            {renderGroupRows('secondary', 'ธาตุอาหารรอง (Secondary Nutrients)')}
            {renderGroupRows('micro', 'จุลธาตุ / ธาตุอาหารเสริม (Micronutrients)')}
          </div>
        </div>
      </div>

      {/* Audit Trace per Material */}
      <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#D8E3E2] dark:border-white/10 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#102423] dark:text-[#EEF4F3]">
              ตรวจสอบที่มาการคำนวณรายวัตถุดิบ (Calculation Audit & COA Sources)
            </h2>
            <p className="text-xs text-[#536968] dark:text-[#97AEAC]">
              ตรวจสอบย้อนกลับน้ำหนัก แหล่งข้อมูล COA และการแปลงหน่วยของสารแต่ละตัว
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowFormulaAudit((s) => !s)}
            className="text-xs font-medium text-[#144340] dark:text-[#9FD1CC] hover:underline no-print"
          >
            {showFormulaAudit ? 'ซ่อนรายละเอียด' : 'แสดงรายละเอียด'}
          </button>
        </div>

        {showFormulaAudit && (
          <div className="divide-y divide-[#D8E3E2] dark:divide-white/10">
            {[
              ...analysis.sideA.itemContributions.map((c) => ({ side: 'A' as const, ...c })),
              ...analysis.sideB.itemContributions.map((c) => ({ side: 'B' as const, ...c })),
            ].map((item, idx) => (
              <div key={`${item.side}_${item.materialId}_${idx}`} className="p-4 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-sm text-[#102423] dark:text-[#EEF4F3]">
                    สูตร {item.side} · {item.nameTh} ({item.grade || item.nameEn})
                  </div>
                  <div className="font-mono tabular-nums text-[#35453B] dark:text-[#C5D6CC]">
                    น้ำหนัก {formatWeight(item.weightGrams, unit, settings.decimalPlaces)}
                  </div>
                </div>
                <p className="text-[#536968] dark:text-[#97AEAC]">
                  แหล่งข้อมูล COA: {item.nutrientSource}
                </p>
                {item.hasVerifiedData ? (
                  <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[#144340] dark:text-[#9FD1CC]">
                    {Object.entries(item.nutrientGrams).map(([k, v]) => {
                      const meta = NUTRIENT_CATALOG.find((n) => n.key === k);
                      return (
                        <span key={k}>
                          {meta?.symbol || k}: {formatNumber(v, 3)} g
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-amber-700 dark:text-amber-400 font-medium">
                    ยังไม่ทราบค่าเปอร์เซ็นต์ธาตุอาหาร — ข้ามการบวกเข้าผลรวมธาตุอาหาร
                  </p>
                )}
                {item.formulaTrace.length > 0 && (
                  <p className="text-[11px] font-mono text-[#6B7B71] dark:text-[#7E9487]">
                    {item.formulaTrace.join(' | ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
