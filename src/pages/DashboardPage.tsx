import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Beaker,
  CheckCircle2,
  FlaskConical,
  Leaf,
  PackagePlus,
  Scale,
  Search,
  ShoppingBag,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLab } from '../context/LabContext';
import { LoadingSkeleton } from '../components/UiPrimitives';
import {
  formatCurrency,
  formatDateDDMMYYYY,
  formatDateTimeDDMMYYYY,
  formatWeight,
} from '../utils/format';

type BarChartMode = 'cashflow' | 'production';

export const DashboardPage: React.FC = () => {
  const {
    formulas,
    materials,
    productions,
    transactions,
    formulaVersions,
    financialRecords,
    settings,
    unit,
    loadingData,
    setActiveRoute,
    setSelectedFormulaId,
    setPendingFinanceIntent,
  } = useLab();

  const [barMode, setBarMode] = useState<BarChartMode>('cashflow');
  const [searchQuery, setSearchQuery] = useState('');

  const metrics = useMemo(() => {
    const stockValue = materials.reduce(
      (sum, m) => sum + (m.stockGrams / 1000) * m.pricePerKg,
      0
    );
    const completedBatches = productions.filter((p) => p.status === 'completed');
    const pendingBatchesCount = productions.filter(
      (p) => p.status === 'weighing' || p.status === 'planned'
    ).length;
    const sortedCompleted = [...completedBatches].sort(
      (a, b) => new Date(b.productionDate).getTime() - new Date(a.productionDate).getTime()
    );
    const latestBatch = sortedCompleted[0] || null;
    const lowStock = materials
      .filter((m) => m.stockGrams <= m.minStockGrams)
      .sort((a, b) => a.stockGrams - b.stockGrams);

    const healthyCount = Math.max(0, materials.length - lowStock.length);
    const healthyRatio = materials.length > 0 ? healthyCount / materials.length : 1;
    const activeFormulasCount = formulas.filter((f) => f.status === 'active').length;

    const q = searchQuery.trim().toLowerCase();
    const recentFormulas = [...formulas]
      .filter((f) => {
        if (!q) return true;
        return (
          f.name.toLowerCase().includes(q) ||
          f.code.toLowerCase().includes(q) ||
          f.description.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 4);

    const filteredLowStock = q
      ? lowStock.filter(
          (m) =>
            m.nameTh.toLowerCase().includes(q) ||
            m.nameEn.toLowerCase().includes(q) ||
            m.chemicalFormula.toLowerCase().includes(q)
        )
      : lowStock;

    const featuredFormula =
      formulas.find((f) => f.status === 'active') || formulas[0] || null;

    let totalIncome = 0;
    let incomeTransferTotal = 0;
    let incomeCashTotal = 0;
    let incomeOtherTotal = 0;
    let totalExpense = 0;
    let fertilizerSalesTotal = 0;
    let stockPurchaseTotal = 0;
    for (const r of financialRecords) {
      if (r.type === 'income') {
        totalIncome += r.amount;
        if (r.paymentMethod === 'transfer') {
          incomeTransferTotal += r.amount;
        } else if (r.paymentMethod === 'cash') {
          incomeCashTotal += r.amount;
        } else {
          incomeOtherTotal += r.amount;
        }
        if (r.category === 'fertilizer_sale') fertilizerSalesTotal += r.amount;
      } else {
        totalExpense += r.amount;
        if (r.category === 'stock_purchase') stockPurchaseTotal += r.amount;
      }
    }
    const netCashflow = totalIncome - totalExpense;

    const sortedFinAsc = [...financialRecords]
      .sort((a, b) => new Date(a.transactionDate).getTime() - new Date(b.transactionDate).getTime())
      .slice(-8);
    let runningBalance = 0;
    const cashSparkline = sortedFinAsc.map((r) => {
      runningBalance += r.type === 'income' ? r.amount : -r.amount;
      return {
        label: formatDateDDMMYYYY(r.transactionDate).slice(0, 5),
        value: Number(Math.max(0, runningBalance + Math.abs(totalExpense) * 0.25).toFixed(0)),
      };
    });

    const cashMonthBuckets = new Map<
      string,
      { month: string; sortKey: string; income: number }
    >();
    for (const r of financialRecords) {
      if (r.type !== 'income') continue;
      const d = new Date(r.transactionDate);
      if (Number.isNaN(d.getTime())) continue;
      const sortKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('th-TH', { month: 'short', year: '2-digit' });
      const prev = cashMonthBuckets.get(sortKey) || { month: label, sortKey, income: 0 };
      prev.income += r.amount;
      cashMonthBuckets.set(sortKey, prev);
    }
    const monthlyCashflow = Array.from(cashMonthBuckets.values())
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
      .slice(-6)
      .map((item) => ({
        month: item.month,
        value: Number(item.income.toFixed(2)),
      }));

    const prodMonthBuckets = new Map<
      string,
      { month: string; sortKey: string; value: number }
    >();
    for (const p of completedBatches) {
      const d = new Date(p.productionDate);
      if (Number.isNaN(d.getTime())) continue;
      const sortKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('th-TH', { month: 'short', year: '2-digit' });
      const prev = prodMonthBuckets.get(sortKey) || { month: label, sortKey, value: 0 };
      prev.value += p.totalCost;
      prodMonthBuckets.set(sortKey, prev);
    }
    const monthlyCosts = Array.from(prodMonthBuckets.values())
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
      .slice(-6)
      .map((item) => ({
        month: item.month,
        value: Number(item.value.toFixed(2)),
      }));

    const activities: {
      id: string;
      time: string;
      type: string;
      title: string;
      detail: string;
      tone: 'income' | 'expense' | 'lab';
    }[] = [
      ...financialRecords.slice(0, 5).map((r) => ({
        id: `fin_${r.id}`,
        time: r.transactionDate || r.createdAt,
        type: r.type === 'income' ? 'รายรับขายปุ๋ย' : 'รายจ่ายซื้อสาร',
        title: r.title,
        detail: `${r.type === 'income' ? '+' : '-'}${formatCurrency(r.amount, settings.currency)} · ${
          r.counterparty || 'ทั่วไป'
        }`,
        tone: (r.type === 'income' ? 'income' : 'expense') as 'income' | 'expense',
      })),
      ...productions.slice(0, 4).map((p) => ({
        id: `p_${p.id}`,
        time: p.updatedAt || p.createdAt,
        type: 'การผลิต',
        title: `${p.batchNumber} — ${p.formulaCode} v${p.formulaVersion}`,
        detail: `${
          p.status === 'completed' ? 'ผลิตเสร็จและตัดสต็อกแล้ว' : p.status
        } · ต้นทุน ${formatCurrency(p.totalCost, settings.currency)}`,
        tone: 'lab' as const,
      })),
      ...transactions.slice(0, 3).map((t) => ({
        id: `t_${t.id}`,
        time: t.createdAt,
        type: 'คลังวัตถุดิบ',
        title: `${t.materialName} (${
          t.type === 'in'
            ? 'รับเข้า'
            : t.type === 'production'
            ? 'ตัดสต็อกผลิต'
            : t.type === 'out'
            ? 'เบิกออก'
            : 'ปรับยอด'
        })`,
        detail: `${t.quantityGrams >= 0 ? '+' : ''}${formatWeight(
          t.quantityGrams,
          unit,
          settings.decimalPlaces
        )} · ${t.referenceId || '—'}`,
        tone: 'lab' as const,
      })),
      ...formulaVersions.slice(0, 2).map((v) => ({
        id: `v_${v.id}`,
        time: v.createdAt,
        type: 'เวอร์ชันสูตร',
        title: `${v.formulaCode} v${v.versionNumber} — ${v.formulaName}`,
        detail: v.changeNote || 'บันทึกเวอร์ชันสูตร',
        tone: 'lab' as const,
      })),
    ]
      .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
      .slice(0, 6);

    return {
      stockValue,
      completedCount: completedBatches.length,
      pendingBatchesCount,
      latestBatch,
      lowStock: filteredLowStock,
      allLowStockCount: lowStock.length,
      healthyCount,
      healthyRatio,
      activeFormulasCount,
      featuredFormula,
      recentFormulas,
      totalIncome,
      incomeTransferTotal,
      incomeCashTotal,
      incomeOtherTotal,
      totalExpense,
      fertilizerSalesTotal,
      stockPurchaseTotal,
      netCashflow,
      cashSparkline,
      monthlyCashflow,
      monthlyCosts,
      activities,
    };
  }, [
    formulas,
    materials,
    productions,
    transactions,
    formulaVersions,
    financialRecords,
    settings,
    unit,
    searchQuery,
  ]);

  if (loadingData) {
    return <LoadingSkeleton rows={6} />;
  }

  const featuredWeightA = metrics.featuredFormula
    ? metrics.featuredFormula.itemsA.reduce((s, i) => s + i.weightGrams, 0)
    : 0;
  const featuredWeightB = metrics.featuredFormula
    ? metrics.featuredFormula.itemsB.reduce((s, i) => s + i.weightGrams, 0)
    : 0;

  const ringRadius = 29;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - metrics.healthyRatio);

  const activeBarData: { month: string; value: number }[] =
    barMode === 'cashflow' ? metrics.monthlyCashflow : metrics.monthlyCosts;
  const peakValue = activeBarData.reduce((max, item) => Math.max(max, item.value), 0);

  return (
    <div className="space-y-4">
      {/* Serene Top Bar: Editorial Greeting + Search Capsule + 1-Tap Quick Actions */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div>
          <p className="text-[11px] text-[#546E5B] dark:text-[#90AC96] font-mono tabular-nums">
            {formulas.length} สูตร · {materials.length} วัตถุดิบ · {metrics.completedCount} Batch ·{' '}
            {financialRecords.length} รายการบัญชี
          </p>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#112418] dark:text-[#EFF5EC] mt-0.5">
            ภาพรวมห้องแล็บปุ๋ย A/B
          </h1>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative sm:w-64">
            <Search className="w-4 h-4 text-[#5A7562] dark:text-[#8CA892] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาสูตร หรือวัตถุดิบ..."
              className="w-full pl-10 pr-4 py-2 text-xs sm:text-sm rounded-full glass-surface text-[#112418] dark:text-[#EDF4EC] placeholder:text-[#66806D] dark:placeholder:text-[#8CA892] focus:outline-none focus:ring-2 focus:ring-[#A8CB84]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPendingFinanceIntent({ action: 'stock_purchase' });
                setActiveRoute('finance');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-full glass-surface text-[#13291B] dark:text-[#E5EFE3] hover:bg-white dark:hover:bg-white/14 transition-colors whitespace-nowrap shrink-0"
            >
              <PackagePlus className="w-4 h-4" />
              <span>ซื้อปุ๋ยเข้าสต๊อก</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingFinanceIntent({ action: 'fertilizer_sale' });
                setActiveRoute('finance');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-full bg-[#152E1F] hover:bg-[#1E402C] text-white dark:bg-[#C4DEA4] dark:hover:bg-[#D1E8B5] dark:text-[#0E2014] shadow-[0_8px_22px_-8px_rgba(180,218,140,0.45)] transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>+ ขายปุ๋ย A/B</span>
            </button>
          </div>
        </div>
      </div>

      {/* Editorial Botanical Dark Emerald Hero Stage (Compact Leafora Glass Architecture) */}
      <section className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-br from-[#0A1911] via-[#132C1E] to-[#1D3E2B] text-white border border-[#D4E6C7]/16 shadow-[0_18px_42px_-16px_rgba(6,16,10,0.62)]">
        {/* Atmospheric Soft Foliage Light & Subtle Organic Leaf Silhouettes */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-24 left-1/3 w-[320px] h-[320px] rounded-full bg-[#8BB76A]/14 blur-[80px]" />
          <div className="absolute -bottom-28 -left-16 w-[280px] h-[280px] rounded-full bg-[#040B07]/70 blur-[70px]" />
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />
          <svg
            viewBox="0 0 600 400"
            className="absolute right-0 top-0 h-full w-auto opacity-[0.12] text-[#B8D796]"
            fill="none"
          >
            <path
              d="M460 390 C360 300 350 165 445 45 C540 120 555 265 460 390 Z"
              fill="currentColor"
              fillOpacity="0.22"
            />
            <path
              d="M445 62 C432 168 438 272 458 375"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeOpacity="0.55"
            />
            <path
              d="M370 395 C270 330 220 225 258 115 C345 160 392 275 370 395 Z"
              fill="currentColor"
              fillOpacity="0.14"
            />
            <path
              d="M520 395 C495 305 520 215 588 155 C598 250 572 335 520 395 Z"
              fill="currentColor"
              fillOpacity="0.16"
            />
          </svg>
        </div>

        {/* 2-Column Compact Split Inside Hero */}
        <div className="relative z-10 p-4 sm:p-5 lg:p-6 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-center">
          {/* Left 7 Cols */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#C6DBC7]">
              <Leaf className="w-3 h-3 text-[#C4DEA4]" />
              <span>สูตรหลักพร้อมใช้งาน</span>
              {metrics.featuredFormula && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-[#E5F2DA]">
                    {metrics.featuredFormula.code} v{metrics.featuredFormula.currentVersion}
                  </span>
                </>
              )}
            </div>

            <div className="space-y-1">
              <p
                className="text-sm sm:text-base text-[#CBE0B5] tracking-wide italic"
                style={{ fontFamily: "'Cormorant Garamond', serif" }}
              >
                Precision Hydroponic Nutrition
              </p>
              <h2 className="text-lg sm:text-2xl font-bold tracking-tight text-white leading-snug">
                {metrics.featuredFormula
                  ? metrics.featuredFormula.name
                  : 'ออกแบบและควบคุมสูตรปุ๋ย A/B'}
              </h2>
              <p className="text-xs text-[#CBE0CD] leading-relaxed max-w-xl">
                {metrics.featuredFormula
                  ? `สูตร A ${formatWeight(
                      featuredWeightA,
                      unit,
                      settings.decimalPlaces
                    )} · สูตร B ${formatWeight(
                      featuredWeightB,
                      unit,
                      settings.decimalPlaces
                    )}${
                      metrics.latestBatch
                        ? ` · ต้นทุนผลิตล่าสุด ${formatCurrency(
                            metrics.latestBatch.costPerKg,
                            settings.currency
                          )}/kg`
                        : ''
                    }`
                  : 'วิเคราะห์ธาตุอาหาร ขยายสเกลชั่งสาร ตัดสต็อก และติดตามผลประกอบการแบบเรียลไทม์'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  if (metrics.featuredFormula) setSelectedFormulaId(metrics.featuredFormula.id);
                  setActiveRoute('formula-lab');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-full bg-gradient-to-r from-[#CBE4AE] to-[#B0CF8E] hover:from-[#D7EEBE] hover:to-[#BFDC9E] text-[#0E2014] shadow-[0_10px_22px_-8px_rgba(186,222,146,0.55)] transition-all whitespace-nowrap"
              >
                <FlaskConical className="w-3.5 h-3.5" />
                <span>เข้าห้องปรุงสูตร A/B</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setActiveRoute('finance')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white border border-white/18 backdrop-blur-md transition-colors whitespace-nowrap"
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>สมุดรายรับ-รายจ่าย</span>
              </button>
            </div>
          </div>

          {/* Right 5 Cols: Compact 2x2 Telemetry Grid */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl bg-white/[0.06] backdrop-blur-2xl border border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] grid grid-cols-2 divide-x divide-y divide-white/10">
              <div className="px-3.5 py-2.5">
                <span className="block text-[10px] sm:text-[11px] text-[#C2D7C4]">มูลค่าสต็อกคลัง</span>
                <span className="block text-sm sm:text-base font-mono font-bold tabular-nums text-white mt-0.5 truncate">
                  {formatCurrency(metrics.stockValue, settings.currency)}
                </span>
              </div>
              <div className="px-3.5 py-2.5">
                <span className="block text-[10px] sm:text-[11px] text-[#C2D7C4]">ยอดขายปุ๋ย A/B</span>
                <span className="block text-sm sm:text-base font-mono font-bold tabular-nums text-[#CBE4AE] mt-0.5 truncate">
                  {formatCurrency(metrics.fertilizerSalesTotal, settings.currency)}
                </span>
              </div>
              <div className="px-3.5 py-2.5">
                <span className="block text-[10px] sm:text-[11px] text-[#C2D7C4]">กระแสเงินสดสุทธิ</span>
                <span className="block text-sm sm:text-base font-mono font-bold tabular-nums text-white mt-0.5 truncate">
                  {metrics.netCashflow >= 0 ? '+' : ''}
                  {formatCurrency(metrics.netCashflow, settings.currency)}
                </span>
              </div>
              <div className="px-3.5 py-2.5">
                <span className="block text-[10px] sm:text-[11px] text-[#C2D7C4]">Batch ผลิตเสร็จ</span>
                <span className="block text-sm sm:text-base font-mono font-bold tabular-nums text-white mt-0.5 truncate">
                  {metrics.completedCount}
                  {metrics.pendingBatchesCount > 0 && (
                    <span className="text-[10px] font-normal text-[#C2D7C4] ml-1">
                      (+{metrics.pendingBatchesCount})
                    </span>
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5-Tile Squircle Quick Navigation Strip (Compact) */}
      <section aria-label="เมนูลัดห้องปฏิบัติการ">
        <div className="grid grid-cols-5 gap-2 sm:gap-3">
          {[
            {
              id: 'formula',
              label: 'ปรุงสูตร A/B',
              icon: FlaskConical,
              featured: true,
              onClick: () => setActiveRoute('formula-lab'),
            },
            {
              id: 'nutrient',
              label: 'วิเคราะห์ธาตุ',
              icon: Beaker,
              featured: false,
              onClick: () => setActiveRoute('nutrient-analysis'),
            },
            {
              id: 'scale',
              label: 'ขยายสูตร',
              icon: Scale,
              featured: false,
              onClick: () => setActiveRoute('formula-scaling'),
            },
            {
              id: 'buy',
              label: 'ซื้อเข้าสต๊อก',
              icon: PackagePlus,
              featured: false,
              onClick: () => {
                setPendingFinanceIntent({ action: 'stock_purchase' });
                setActiveRoute('finance');
              },
            },
            {
              id: 'sell',
              label: 'ขายปุ๋ย A/B',
              icon: ShoppingBag,
              featured: false,
              onClick: () => {
                setPendingFinanceIntent({ action: 'fertilizer_sale' });
                setActiveRoute('finance');
              },
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className="group flex flex-col items-center gap-1.5 text-center focus:outline-none"
              >
                <div
                  className={`w-10 h-10 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center transition-all duration-200 group-hover:-translate-y-0.5 ${
                    item.featured
                      ? 'bg-[#152E1F] text-[#CBE4AE] dark:bg-[#C4DEA4] dark:text-[#0E2014] shadow-[0_8px_18px_-8px_rgba(186,222,146,0.5)]'
                      : 'glass-surface text-[#254531] dark:text-[#CFE4D1] group-hover:border-[#A8CB84]/60'
                  }`}
                >
                  <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <span className="text-[10px] sm:text-xs font-medium text-[#2A4232] dark:text-[#D1E3D4] truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Split: Compact Frosted Glass Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left 7 Cols */}
        <div className="lg:col-span-7 space-y-4">
          {/* Curated Formulas Panel */}
          <section className="glass-surface rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#D6E3D7] dark:border-white/10">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[#112418] dark:text-[#EDF4EC]">
                  สูตรปุ๋ย A/B ในห้องแล็บ
                </h2>
                <p className="text-[11px] text-[#546E5B] dark:text-[#90AC96] mt-0.5">
                  แตะเพื่อเปิดห้องปรุงสูตร วิเคราะห์ธาตุอาหาร หรือขยายสเกลชั่งสาร
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveRoute('formula-lab')}
                className="text-xs font-semibold text-[#1B4B2E] dark:text-[#C4DEA4] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <span>ดูทั้งหมด</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {metrics.recentFormulas.length === 0 ? (
              <p className="text-xs sm:text-sm text-[#546E5B] dark:text-[#90AC96] py-6 text-center">
                ไม่พบสูตรที่ตรงกับคำค้นหา
              </p>
            ) : (
              <div className="divide-y divide-[#D6E3D7]/80 dark:divide-white/8">
                {metrics.recentFormulas.map((f) => {
                  const weightA = f.itemsA.reduce((s, i) => s + i.weightGrams, 0);
                  const weightB = f.itemsB.reduce((s, i) => s + i.weightGrams, 0);
                  return (
                    <div
                      key={f.id}
                      className="py-2.5 first:pt-3 last:pb-0.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#152E1F] dark:bg-white/[0.08] text-[#CBE4AE] flex flex-col items-center justify-center shrink-0 font-mono text-[10px] font-bold border border-white/10">
                          <span>{f.code.slice(0, 2)}</span>
                          <span className="text-[8px] text-white/70">v{f.currentVersion}</span>
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[11px] text-[#546E5B] dark:text-[#90AC96]">
                            <span className="font-mono font-semibold text-[#1B4B2E] dark:text-[#C4DEA4]">
                              {f.code}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {f.status === 'active'
                                ? 'ใช้งานจริง'
                                : f.status === 'draft'
                                ? 'แบบร่าง'
                                : 'เก็บถาวร'}
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm font-semibold text-[#112418] dark:text-[#EDF4EC] truncate">
                            {f.name}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-[#546E5B] dark:text-[#90AC96]">
                            A: {formatWeight(weightA, unit, settings.decimalPlaces)} · B:{' '}
                            {formatWeight(weightB, unit, settings.decimalPlaces)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedFormulaId(f.id);
                            setActiveRoute('nutrient-analysis');
                          }}
                          title="วิเคราะห์ธาตุอาหาร"
                          className="w-8 h-8 rounded-full flex items-center justify-center border border-[#C9D8CA] dark:border-white/14 bg-white/75 dark:bg-white/[0.06] text-[#294935] dark:text-[#CFE4D1] hover:bg-white dark:hover:bg-white/15"
                        >
                          <Beaker className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedFormulaId(f.id);
                            setActiveRoute('formula-scaling');
                          }}
                          title="ขยายสูตร"
                          className="w-8 h-8 rounded-full flex items-center justify-center border border-[#C9D8CA] dark:border-white/14 bg-white/75 dark:bg-white/[0.06] text-[#294935] dark:text-[#CFE4D1] hover:bg-white dark:hover:bg-white/15"
                        >
                          <Scale className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedFormulaId(f.id);
                            setActiveRoute('formula-lab');
                          }}
                          className="px-3 py-1.5 text-[11px] font-semibold rounded-full bg-[#152E1F] hover:bg-[#1E402C] text-white dark:bg-[#C4DEA4] dark:hover:bg-[#D1E8B5] dark:text-[#0E2014] transition-colors whitespace-nowrap"
                        >
                          เปิดสูตร
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Monthly Capsule Bar Chart */}
          <section className="glass-surface rounded-2xl p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[#112418] dark:text-[#EDF4EC]">
                  {barMode === 'cashflow' ? 'ยอดขายปุ๋ยรายเดือน' : 'ต้นทุนผลิตรายเดือน'}
                </h2>
                <p className="text-[11px] text-[#546E5B] dark:text-[#90AC96] mt-0.5">
                  {barMode === 'cashflow'
                    ? 'เปรียบเทียบรายได้จากการจำหน่ายปุ๋ย A/B'
                    : 'ต้นทุนจริงจาก Batch ที่ผลิตเสร็จสมบูรณ์'}
                </p>
              </div>

              <div className="flex items-center p-1 rounded-full glass-subtle">
                <button
                  type="button"
                  onClick={() => setBarMode('cashflow')}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    barMode === 'cashflow'
                      ? 'bg-[#152E1F] text-white dark:bg-[#C4DEA4] dark:text-[#0E2014]'
                      : 'text-[#4D6855] dark:text-[#A4BBA8]'
                  }`}
                >
                  ยอดขาย
                </button>
                <button
                  type="button"
                  onClick={() => setBarMode('production')}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    barMode === 'production'
                      ? 'bg-[#152E1F] text-white dark:bg-[#C4DEA4] dark:text-[#0E2014]'
                      : 'text-[#4D6855] dark:text-[#A4BBA8]'
                  }`}
                >
                  ต้นทุนผลิต
                </button>
              </div>
            </div>

            {activeBarData.length === 0 ? (
              <div className="h-40 flex items-center justify-center text-xs sm:text-sm text-[#546E5B] dark:text-[#90AC96]">
                ยังไม่มีข้อมูลเพียงพอสำหรับสร้างกราฟรายเดือน
              </div>
            ) : (
              <div className="h-40 sm:h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={activeBarData} margin={{ top: 8, right: 6, left: -10, bottom: 0 }}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(120,160,128,0.14)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="month"
                      tick={{ fontSize: 11, fill: '#79957F' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#79957F' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `฿${v}`}
                    />
                    <Tooltip
                      formatter={(val) => [
                        formatCurrency(Number(val), settings.currency),
                        barMode === 'cashflow' ? 'ยอดขายปุ๋ย' : 'ต้นทุนรวม',
                      ]}
                      contentStyle={{
                        borderRadius: '16px',
                        border: '1px solid rgba(196,222,164,0.35)',
                        backgroundColor: settings.darkMode ? '#14261B' : 'rgba(255,255,255,0.96)',
                        color: settings.darkMode ? '#EDF4EC' : '#112418',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="value" radius={[14, 14, 14, 14]} maxBarSize={36}>
                      {activeBarData.map((entry, idx) => {
                        const isPeak = entry.value === peakValue && peakValue > 0;
                        const fill = isPeak
                          ? settings.darkMode
                            ? '#C4DEA4'
                            : '#152E1F'
                          : settings.darkMode
                          ? 'rgba(196, 222, 164, 0.22)'
                          : 'rgba(21, 46, 31, 0.16)';
                        return <Cell key={`cell-${idx}`} fill={fill} />;
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        </div>

        {/* Right 5 Cols */}
        <div className="lg:col-span-5 space-y-4">
          {/* Cashflow & Sparkline Pulse Card */}
          <section className="glass-surface rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-bold text-[#112418] dark:text-[#EDF4EC]">
                สรุปบัญชีรายรับ-รายจ่าย
              </h2>
              <button
                type="button"
                onClick={() => setActiveRoute('finance')}
                className="text-xs font-semibold text-[#1B4B2E] dark:text-[#C4DEA4] hover:underline whitespace-nowrap"
              >
                จัดการทั้งหมด
              </button>
            </div>

            <div className="grid grid-cols-2 divide-x divide-[#D6E3D7] dark:divide-white/10">
              <div className="pr-3">
                <div className="flex items-center gap-1 text-[11px] text-[#546E5B] dark:text-[#90AC96]">
                  <ArrowDownLeft className="w-3.5 h-3.5 text-[#18592C] dark:text-[#C4DEA4]" />
                  <span>รายรับทั้งหมด</span>
                </div>
                <p className="text-base sm:text-lg font-mono font-bold tabular-nums text-[#112418] dark:text-[#EDF4EC] mt-0.5 whitespace-nowrap">
                  {formatCurrency(metrics.totalIncome, settings.currency)}
                </p>
                <div className="mt-1.5 pt-1.5 border-t border-[#D6E3D7]/70 dark:border-white/8 space-y-0.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2 text-[#546E5B] dark:text-[#90AC96]">
                    <span>โอนเงิน</span>
                    <span className="font-mono font-semibold tabular-nums text-[#18592C] dark:text-[#C4DEA4] whitespace-nowrap">
                      {formatCurrency(metrics.incomeTransferTotal, settings.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[#546E5B] dark:text-[#90AC96]">
                    <span>เงินสด</span>
                    <span className="font-mono font-semibold tabular-nums text-[#112418] dark:text-[#EDF4EC] whitespace-nowrap">
                      {formatCurrency(metrics.incomeCashTotal, settings.currency)}
                    </span>
                  </div>
                  {metrics.incomeOtherTotal > 0 && (
                    <div className="flex items-center justify-between gap-2 text-[#546E5B] dark:text-[#90AC96]">
                      <span>อื่นๆ / เครดิต</span>
                      <span className="font-mono font-semibold tabular-nums text-[#112418] dark:text-[#EDF4EC] whitespace-nowrap">
                        {formatCurrency(metrics.incomeOtherTotal, settings.currency)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="pl-3">
                <div className="flex items-center gap-1 text-[11px] text-[#546E5B] dark:text-[#90AC96]">
                  <ArrowUpRight className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300" />
                  <span>รายจ่ายซื้อสาร</span>
                </div>
                <p className="text-base sm:text-lg font-mono font-bold tabular-nums text-[#112418] dark:text-[#EDF4EC] mt-0.5 whitespace-nowrap">
                  {formatCurrency(metrics.totalExpense, settings.currency)}
                </p>
              </div>
            </div>

            <div className="h-20 w-full pt-0.5">
              {metrics.cashSparkline.length < 2 ? (
                <div className="h-full rounded-xl border border-dashed border-[#CBDACA] dark:border-white/12 flex items-center justify-center text-[11px] text-[#546E5B] dark:text-[#90AC96]">
                  บันทึกรายการเพิ่มเติมเพื่อแสดงกราฟแนวโน้ม
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={metrics.cashSparkline}
                    margin={{ top: 10, right: 8, left: 8, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="leaforaWave" x1="0" y1="0" x2="0" y2="1">
                        <stop
                          offset="5%"
                          stopColor={settings.darkMode ? '#C4DEA4' : '#1E4A2E'}
                          stopOpacity={0.44}
                        />
                        <stop
                          offset="95%"
                          stopColor={settings.darkMode ? '#C4DEA4' : '#1E4A2E'}
                          stopOpacity={0.02}
                        />
                      </linearGradient>
                    </defs>
                    <Tooltip
                      formatter={(val) => [
                        formatCurrency(Number(val), settings.currency),
                        'กระแสเงินสดสะสม',
                      ]}
                      labelFormatter={(lbl) => `วันที่ ${lbl}`}
                      contentStyle={{
                        borderRadius: '14px',
                        border: '1px solid rgba(196,222,164,0.35)',
                        backgroundColor: settings.darkMode ? '#14261B' : 'rgba(255,255,255,0.96)',
                        color: settings.darkMode ? '#EDF4EC' : '#112418',
                        fontSize: '11px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke={settings.darkMode ? '#C4DEA4' : '#152E1F'}
                      strokeWidth={2.4}
                      fill="url(#leaforaWave)"
                      dot={{
                        r: 3.5,
                        fill: settings.darkMode ? '#0D1A13' : '#FFFFFF',
                        stroke: settings.darkMode ? '#C4DEA4' : '#152E1F',
                        strokeWidth: 2,
                      }}
                      activeDot={{ r: 5 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </section>

          {/* Stock Readiness Ring + Hairline Restock List */}
          <section className="glass-surface rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-bold text-[#112418] dark:text-[#EDF4EC]">
                สถานะคลังวัตถุดิบ
              </h2>
              <button
                type="button"
                onClick={() => setActiveRoute('inventory')}
                className="text-xs font-semibold text-[#1B4B2E] dark:text-[#C4DEA4] hover:underline whitespace-nowrap"
              >
                ดูคลังสาร
              </button>
            </div>

            <div className="flex items-center gap-3.5 pb-2 border-b border-[#D6E3D7] dark:border-white/10">
              <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
                <svg className="w-14 h-14 -rotate-90" viewBox="0 0 72 72">
                  <circle
                    cx="36"
                    cy="36"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="5.5"
                    className="text-[#CBDACA] dark:text-white/12"
                  />
                  <circle
                    cx="36"
                    cy="36"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="5.5"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringDashOffset}
                    className="text-[#152E1F] dark:text-[#C4DEA4] transition-all duration-500"
                  />
                </svg>
                <span className="absolute text-[11px] font-mono font-bold tabular-nums text-[#112418] dark:text-[#EDF4EC]">
                  {Math.round(metrics.healthyRatio * 100)}%
                </span>
              </div>

              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold font-mono tabular-nums text-[#112418] dark:text-[#EDF4EC]">
                  {metrics.healthyCount} / {materials.length} รายการปกติ
                </p>
                <p className="text-[11px] text-[#546E5B] dark:text-[#90AC96] mt-0.5">
                  {metrics.allLowStockCount > 0
                    ? `ใกล้หมด ${metrics.allLowStockCount} รายการ — กดสั่งซื้อเข้าสต็อกได้ทันที`
                    : 'สต็อกทุกรายการพร้อมชั่งผลิต'}
                </p>
              </div>
            </div>

            {metrics.lowStock.length === 0 ? (
              <div className="py-2 flex items-center gap-2 text-xs text-[#1B4B2E] dark:text-[#C4DEA4]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>สต็อกอยู่ในเกณฑ์ปลอดภัยทุกรายการ</span>
              </div>
            ) : (
              <div className="divide-y divide-[#D6E3D7]/80 dark:divide-white/8">
                {metrics.lowStock.slice(0, 3).map((m) => (
                  <div
                    key={m.id}
                    className="py-2 first:pt-0.5 last:pb-0 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#112418] dark:text-[#EDF4EC] truncate">
                          {m.nameTh}
                        </p>
                        <p className="text-[10px] font-mono tabular-nums text-[#546E5B] dark:text-[#90AC96]">
                          เหลือ {formatWeight(m.stockGrams, unit, settings.decimalPlaces)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setPendingFinanceIntent({ action: 'stock_purchase', materialId: m.id });
                        setActiveRoute('finance');
                      }}
                      className="px-2.5 py-1 rounded-full bg-[#152E1F] hover:bg-[#1E402C] text-white dark:bg-[#C4DEA4] dark:hover:bg-[#D1E8B5] dark:text-[#0E2014] text-[10px] font-semibold whitespace-nowrap shrink-0 transition-colors"
                    >
                      สั่งซื้อ
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Minimalist Activity Timeline */}
          <section className="glass-surface rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <h2 className="text-sm sm:text-base font-bold text-[#112418] dark:text-[#EDF4EC]">
                ความเคลื่อนไหวล่าสุด
              </h2>
              <button
                type="button"
                onClick={() => setActiveRoute('history-reports')}
                className="text-xs font-semibold text-[#1B4B2E] dark:text-[#C4DEA4] hover:underline inline-flex items-center gap-1"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>รายงานทั้งหมด</span>
              </button>
            </div>

            {metrics.activities.length === 0 ? (
              <p className="text-xs text-[#546E5B] dark:text-[#90AC96] py-3">ยังไม่มีบันทึกกิจกรรม</p>
            ) : (
              <div className="divide-y divide-[#D6E3D7]/80 dark:divide-white/8">
                {metrics.activities.slice(0, 4).map((a) => (
                  <div key={a.id} className="py-2 first:pt-0.5 last:pb-0 space-y-0.5">
                    <div className="flex items-center justify-between gap-2 text-[10px] text-[#546E5B] dark:text-[#90AC96]">
                      <span
                        className={`font-semibold ${
                          a.tone === 'income'
                            ? 'text-[#18592C] dark:text-[#C4DEA4]'
                            : a.tone === 'expense'
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-[#1F4E30] dark:text-[#A4D094]'
                        }`}
                      >
                        {a.type}
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatDateTimeDDMMYYYY(a.time)}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-[#112418] dark:text-[#EDF4EC] truncate">
                      {a.title}
                    </p>
                    <p className="text-[11px] text-[#546E5B] dark:text-[#90AC96] truncate">
                      {a.detail}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
