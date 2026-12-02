import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLab } from '../context/LabContext';
import { calculateFormulaCost } from '../utils/calculations';
import { EmptyState } from '../components/UiPrimitives';
import {
  formatCurrency,
  formatDateDDMMYYYY,
  formatWeight,
} from '../utils/format';

export const CostAnalysisPage: React.FC = () => {
  const {
    formulas,
    materialsMap,
    productions,
    priceHistory,
    selectedFormulaId,
    setSelectedFormulaId,
    setActiveRoute,
    settings,
    unit,
  } = useLab();

  const activeFormula = useMemo(
    () => formulas.find((f) => f.id === selectedFormulaId) || formulas[0] || null,
    [formulas, selectedFormulaId]
  );

  const [simLabor, setSimLabor] = useState<number>(activeFormula?.defaultLaborCost ?? 250);
  const [simPackaging, setSimPackaging] = useState<number>(activeFormula?.defaultPackagingCost ?? 120);
  const [simOther, setSimOther] = useState<number>(activeFormula?.defaultOtherCost ?? 80);

  const activeCost = useMemo(() => {
    if (!activeFormula) return null;
    return calculateFormulaCost(activeFormula.itemsA, activeFormula.itemsB, materialsMap, {
      laborCost: simLabor,
      packagingCost: simPackaging,
      otherCost: simOther,
    });
  }, [activeFormula, materialsMap, simLabor, simPackaging, simOther]);

  const formulaComparison = useMemo(
    () =>
      formulas.map((f) => {
        const c = calculateFormulaCost(f.itemsA, f.itemsB, materialsMap, {
          laborCost: f.defaultLaborCost,
          packagingCost: f.defaultPackagingCost,
          otherCost: f.defaultOtherCost,
        });
        return {
          id: f.id,
          code: f.code,
          name: f.name,
          costA: Number(c.materialCostA.toFixed(2)),
          costB: Number(c.materialCostB.toFixed(2)),
          extra: Number(c.laborCost.plus(c.packagingCost).plus(c.otherCost).toFixed(2)),
          totalCost: Number(c.totalCost.toFixed(2)),
          totalKg: Number(c.totalWeightKg.toFixed(3)),
          costPerKg: Number(c.costPerKg.toFixed(2)),
        };
      }),
    [formulas, materialsMap]
  );

  const historicalBatchChart = useMemo(() => {
    return [...productions]
      .filter((p) => p.status === 'completed')
      .sort((a, b) => new Date(a.productionDate).getTime() - new Date(b.productionDate).getTime())
      .map((p) => ({
        label: `${formatDateDDMMYYYY(p.productionDate)} (${p.formulaCode})`,
        'ต้นทุน/กก.': Number(p.costPerKg.toFixed(2)),
        ต้นทุนรวม: Number(p.totalCost.toFixed(2)),
      }));
  }, [productions]);

  if (!activeFormula || !activeCost) {
    return (
      <EmptyState
        title="ยังไม่มีสูตรสำหรับวิเคราะห์ต้นทุน"
        description="สร้างสูตรใน Formula Lab และระบุราคาวัตถุดิบในคลังเพื่อดูรายงานต้นทุน"
        actionLabel="ไปที่ Formula Lab"
        onAction={() => setActiveRoute('formula-lab')}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#102423] dark:text-[#EEF4F3]">
            วิเคราะห์ต้นทุนการผลิต (Cost Analysis)
          </h1>
          <p className="text-sm text-[#536968] dark:text-[#97AEAC] mt-1">
            คำนวณต้นทุนวัตถุดิบ A/B ค่าแรง บรรจุภัณฑ์ ต้นทุนต่อกิโลกรัม และเปรียบเทียบแนวโน้มต้นทุนย้อนหลัง
          </p>
        </div>
        <select
          value={activeFormula.id}
          onChange={(e) => {
            const f = formulas.find((x) => x.id === e.target.value);
            setSelectedFormulaId(e.target.value);
            if (f) {
              setSimLabor(f.defaultLaborCost);
              setSimPackaging(f.defaultPackagingCost);
              setSimOther(f.defaultOtherCost);
            }
          }}
          className="px-4 py-2 text-sm font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-[#192D2C]/85 backdrop-blur-md min-w-[260px]"
        >
          {formulas.map((f) => (
            <option key={f.id} value={f.id}>
              {f.code} — {f.name}
            </option>
          ))}
        </select>
      </div>

      {/* Overhead Inputs */}
      <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-medium text-[#536968] dark:text-[#97AEAC] mb-1">
            ค่าแรงต่อรอบผลิต ({settings.currency})
          </label>
          <input
            type="number"
            min="0"
            value={simLabor}
            onChange={(e) => setSimLabor(Math.max(0, Number(e.target.value) || 0))}
            className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#536968] dark:text-[#97AEAC] mb-1">
            ค่าบรรจุภัณฑ์ ({settings.currency})
          </label>
          <input
            type="number"
            min="0"
            value={simPackaging}
            onChange={(e) => setSimPackaging(Math.max(0, Number(e.target.value) || 0))}
            className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#536968] dark:text-[#97AEAC] mb-1">
            ค่าใช้จ่ายอื่นๆ ({settings.currency})
          </label>
          <input
            type="number"
            min="0"
            value={simOther}
            onChange={(e) => setSimOther(Math.max(0, Number(e.target.value) || 0))}
            className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
          />
        </div>
      </div>

      {/* KPI Breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-5">
          <p className="text-xs text-[#536968] dark:text-[#97AEAC]">ต้นทุนวัตถุดิบ A</p>
          <p className="text-xl font-mono font-semibold tabular-nums mt-1.5">
            {formatCurrency(activeCost.materialCostA, settings.currency)}
          </p>
        </div>
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-5">
          <p className="text-xs text-[#536968] dark:text-[#97AEAC]">ต้นทุนวัตถุดิบ B</p>
          <p className="text-xl font-mono font-semibold tabular-nums mt-1.5">
            {formatCurrency(activeCost.materialCostB, settings.currency)}
          </p>
        </div>
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-5">
          <p className="text-xs text-[#536968] dark:text-[#97AEAC]">ต้นทุนรวมทั้งหมด (รวมโสหุ้ย)</p>
          <p className="text-xl font-mono font-semibold tabular-nums mt-1.5 text-[#144340] dark:text-[#9FD1CC]">
            {formatCurrency(activeCost.totalCost, settings.currency)}
          </p>
          <p className="text-[11px] font-mono text-[#6B7B71] mt-0.5">
            น้ำหนักรวม {activeCost.totalWeightKg.toFixed(3)} kg
          </p>
        </div>
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-5">
          <p className="text-xs text-[#536968] dark:text-[#97AEAC]">ต้นทุนสุทธิต่อกิโลกรัม</p>
          <p className="text-xl font-mono font-semibold tabular-nums mt-1.5 text-[#144340] dark:text-[#9FD1CC]">
            {formatCurrency(activeCost.costPerKg, settings.currency)}/kg
          </p>
          <p className="text-[11px] font-mono text-[#6B7B71] mt-0.5">
            ต้นทุนรวม ÷ น้ำหนักรวม (kg)
          </p>
        </div>
      </div>

      {/* Charts: Formula Cost Comparison + Historical Cost/kg Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-5">
          <h2 className="text-sm font-semibold mb-1">เปรียบเทียบต้นทุนแยกตามสูตร ({settings.currency})</h2>
          <p className="text-xs text-[#536968] dark:text-[#97AEAC] mb-4">
            แยกสัดส่วนต้นทุนวัตถุดิบ A, วัตถุดิบ B และค่าใช้จ่ายดำเนินงาน
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={formulaComparison}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,145,134,0.2)" vertical={false} />
                <XAxis dataKey="code" tick={{ fontSize: 12, fill: '#6B7B71' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#6B7B71' }} axisLine={false} tickLine={false} />
                <Tooltip formatter={(val) => formatCurrency(Number(val), settings.currency)} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="costA" name="วัตถุดิบ A" stackId="c" fill={settings.darkMode ? '#D9EAE8' : '#0F2D2B'} maxBarSize={42} />
                <Bar dataKey="costB" name="วัตถุดิบ B" stackId="c" fill="#4A7572" maxBarSize={42} />
                <Bar dataKey="extra" name="ค่าแรง+บรรจุภัณฑ์+อื่นๆ" stackId="c" fill="#9EC2BE" radius={[8, 8, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-5">
          <h2 className="text-sm font-semibold mb-1">กราฟต้นทุนต่อกิโลกรัมย้อนหลัง (Batch จริง)</h2>
          <p className="text-xs text-[#536968] dark:text-[#97AEAC] mb-4">
            อ้างอิงจาก Snapshot ต้นทุนจริงในแต่ละรอบการผลิตที่เสร็จสมบูรณ์
          </p>
          {historicalBatchChart.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-[#536968] dark:text-[#97AEAC]">
              ยังไม่มีประวัติ Batch ที่ผลิตเสร็จ
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={historicalBatchChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(125,140,118,0.18)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6F7C6B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#6F7C6B' }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(val) => `${formatCurrency(Number(val), settings.currency)}/kg`} />
                  <Line
                    type="monotone"
                    dataKey="ต้นทุน/กก."
                    stroke={settings.darkMode ? '#9FD1CC' : '#0F2D2B'}
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: settings.darkMode ? '#EFF5F4' : '#0F2D2B', strokeWidth: 2, stroke: '#4A7572' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Itemized Cost List for Active Formula */}
      <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#D8E3E2] dark:border-white/10">
          <h2 className="text-base font-semibold">รายละเอียดต้นทุนรายวัตถุดิบ — {activeFormula.code}</h2>
          <p className="text-xs text-[#536968] dark:text-[#97AEAC]">
            สูตรคำนวณ: ต้นทุนวัตถุดิบ = (น้ำหนักที่ใช้เป็น kg) × ราคาต่อ kg
          </p>
        </div>
        <div className="divide-y divide-[#D8E3E2] dark:divide-white/10">
          {[
            ...activeCost.itemCostsA.map((i) => ({ side: 'A', ...i })),
            ...activeCost.itemCostsB.map((i) => ({ side: 'B', ...i })),
          ].map((row, idx) => {
            const share = activeCost.totalMaterialCost.gt(0)
              ? row.cost.div(activeCost.totalMaterialCost).mul(100)
              : 0;
            return (
              <div
                key={`${row.side}_${row.materialId}_${idx}`}
                className="px-4 sm:px-5 py-3 space-y-1.5 hover:bg-white/60 dark:hover:bg-white/4 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#E5ECEB] dark:bg-white/10 text-[#144340] dark:text-[#9FD1CC] mr-1.5">
                      สูตร {row.side}
                    </span>
                    <span className="text-xs sm:text-sm font-semibold text-[#102423] dark:text-[#EEF4F3]">
                      {row.nameTh}
                    </span>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <span className="text-xs sm:text-sm font-bold text-[#144340] dark:text-[#9FD1CC]">
                      {formatCurrency(row.cost, settings.currency)}
                    </span>
                    <span className="text-[11px] text-[#536968] dark:text-[#97AEAC] ml-1.5">
                      ({share.toFixed(1)}%)
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[#536968] dark:text-[#97AEAC]">
                  <span>น้ำหนัก {formatWeight(row.weightGrams, unit, settings.decimalPlaces)}</span>
                  <span>ราคา {formatCurrency(row.pricePerKg, settings.currency)}/kg</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Price History Snippet */}
      {priceHistory.length > 0 && (
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-5">
          <h2 className="text-sm font-semibold mb-3">ประวัติการปรับราคาวัตถุดิบล่าสุด</h2>
          <div className="divide-y divide-[#D8E3E2] dark:divide-white/10 text-xs">
            {priceHistory.slice(0, 6).map((ph) => (
              <div key={ph.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-sm">{ph.materialName}</span>
                  <span className="text-[#536968] dark:text-[#97AEAC] ml-2">{ph.notes}</span>
                </div>
                <div className="font-mono tabular-nums">
                  {formatDateDDMMYYYY(ph.effectiveDate)} ·{' '}
                  <span className="text-[#6B7B71] line-through">
                    {formatCurrency(ph.oldPricePerKg, settings.currency)}
                  </span>{' '}
                  →{' '}
                  <span className="font-semibold text-[#144340] dark:text-[#9FD1CC]">
                    {formatCurrency(ph.newPricePerKg, settings.currency)}/kg
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
