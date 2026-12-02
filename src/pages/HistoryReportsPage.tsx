import React, { useMemo, useState } from 'react';
import { Download, Printer, Search } from 'lucide-react';
import { useLab } from '../context/LabContext';
import { EmptyState } from '../components/UiPrimitives';
import {
  exportInventoryXlsx,
  exportProductionsXlsx,
  exportWorksheetToXlsx,
  triggerPrintDocument,
} from '../utils/exportUtils';
import {
  formatCurrency,
  formatDateDDMMYYYY,
  formatDateTimeDDMMYYYY,
  formatWeight,
} from '../utils/format';

export const HistoryReportsPage: React.FC = () => {
  const {
    productions,
    formulaVersions,
    transactions,
    priceHistory,
    materials,
    settings,
    unit,
  } = useLab();

  const [tab, setTab] = useState<'productions' | 'versions' | 'materials' | 'monthly'>('productions');
  const [search, setSearch] = useState('');

  const filteredProductions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...productions]
      .filter(
        (p) =>
          !q ||
          p.batchNumber.toLowerCase().includes(q) ||
          p.formulaCode.toLowerCase().includes(q) ||
          p.formulaName.toLowerCase().includes(q) ||
          p.producerName.toLowerCase().includes(q)
      )
      .sort((a, b) => new Date(b.productionDate).getTime() - new Date(a.productionDate).getTime());
  }, [productions, search]);

  const filteredVersions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...formulaVersions]
      .filter(
        (v) =>
          !q ||
          v.formulaCode.toLowerCase().includes(q) ||
          v.formulaName.toLowerCase().includes(q) ||
          v.changeNote.toLowerCase().includes(q)
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [formulaVersions, search]);

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...transactions]
      .filter(
        (t) =>
          !q ||
          t.materialName.toLowerCase().includes(q) ||
          t.referenceId.toLowerCase().includes(q) ||
          t.notes.toLowerCase().includes(q)
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [transactions, search]);

  const monthlyReport = useMemo(() => {
    const map = new Map<
      string,
      {
        monthKey: string;
        monthLabel: string;
        batchCount: number;
        totalWeightGrams: number;
        totalMaterialCost: number;
        totalOverheadCost: number;
        totalCost: number;
      }
    >();

    for (const p of productions) {
      if (p.status !== 'completed') continue;
      const d = new Date(p.productionDate);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });
      const prev = map.get(key) || {
        monthKey: key,
        monthLabel: label,
        batchCount: 0,
        totalWeightGrams: 0,
        totalMaterialCost: 0,
        totalOverheadCost: 0,
        totalCost: 0,
      };
      prev.batchCount += 1;
      prev.totalWeightGrams += p.actualWeightAGrams + p.actualWeightBGrams;
      prev.totalMaterialCost += p.materialCostA + p.materialCostB;
      prev.totalOverheadCost += p.laborCost + p.packagingCost + p.otherCost;
      prev.totalCost += p.totalCost;
      map.set(key, prev);
    }

    return Array.from(map.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }, [productions]);

  const exportMonthlyExcel = () => {
    exportWorksheetToXlsx('Monthly_Production_Report.xlsx', [
      {
        name: 'รายงานรายเดือน',
        rows: monthlyReport.map((m) => ({
          เดือน: m.monthLabel,
          จำนวนBatch: m.batchCount,
          'น้ำหนักผลิตรวม (kg)': Number((m.totalWeightGrams / 1000).toFixed(3)),
          'ต้นทุนวัตถุดิบ (THB)': Number(m.totalMaterialCost.toFixed(2)),
          'ค่าใช้จ่ายอื่นๆ (THB)': Number(m.totalOverheadCost.toFixed(2)),
          'ต้นทุนรวม (THB)': Number(m.totalCost.toFixed(2)),
          'เฉลี่ยต่อกก. (THB/kg)':
            m.totalWeightGrams > 0 ? Number((m.totalCost / (m.totalWeightGrams / 1000)).toFixed(2)) : 0,
        })),
      },
      {
        name: 'ประวัติราคา',
        rows: priceHistory.map((ph) => ({
          วันที่: formatDateDDMMYYYY(ph.effectiveDate),
          วัตถุดิบ: ph.materialName,
          'ราคาเดิม/kg': ph.oldPricePerKg,
          'ราคาใหม่/kg': ph.newPricePerKg,
          หมายเหตุ: ph.notes,
        })),
      },
    ]);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#102423] dark:text-[#EEF4F3]">
            ประวัติและรายงาน (History & Reports)
          </h1>
          <p className="text-sm text-[#536968] dark:text-[#97AEAC] mt-1">
            ตรวจสอบย้อนหลังประวัติสูตร เวอร์ชัน การผลิต การใช้วัตถุดิบ และส่งออกรายงาน Excel หรือ PDF
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportProductionsXlsx(productions, unit, settings.decimalPlaces)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/18 backdrop-blur-md transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel ประวัติการผลิต</span>
          </button>
          <button
            type="button"
            onClick={() => exportInventoryXlsx(materials, unit, settings.decimalPlaces)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/18 backdrop-blur-md transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel คลังวัตถุดิบ</span>
          </button>
          <button
            type="button"
            onClick={exportMonthlyExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/18 backdrop-blur-md transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel รายงานรายเดือน</span>
          </button>
          <button
            type="button"
            onClick={triggerPrintDocument}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>พิมพ์รายงาน / PDF</span>
          </button>
        </div>
      </div>

      {/* Tabs & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="inline-flex flex-wrap items-center p-1 rounded-full bg-[#DCE6E5]/85 dark:bg-white/10 border border-[#C9D6D5] dark:border-white/14 backdrop-blur-md">
          {[
            { id: 'productions', label: `ประวัติการผลิต (${productions.length})` },
            { id: 'versions', label: `ประวัติเวอร์ชันสูตร (${formulaVersions.length})` },
            { id: 'materials', label: `การใช้วัตถุดิบ (${transactions.length})` },
            { id: 'monthly', label: `สรุปรายเดือน (${monthlyReport.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'bg-[#0F2D2B] text-white dark:bg-[#EFF5F4] dark:text-[#0F2D2B] shadow-xs'
                  : 'text-[#4B6361] dark:text-[#9CB3B1]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-[#647D7B] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหา Batch รหัสสูตร หรือวัตถุดิบ..."
            className="w-full pl-9 pr-3.5 py-2 text-sm rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-[#192D2C]/85 backdrop-blur-md"
          />
        </div>
      </div>

      {/* Tab Content */}
      {tab === 'productions' && (
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] overflow-hidden">
          {filteredProductions.length === 0 ? (
            <div className="p-8">
              <EmptyState title="ไม่พบประวัติการผลิต" description="ยังไม่มีรายการผลิตที่ตรงเงื่อนไข" />
            </div>
          ) : (
            <div className="divide-y divide-[#D8E3E2] dark:divide-white/10">
              {filteredProductions.map((p) => (
                <div key={p.id} className="p-4 sm:px-5 flex items-start justify-between gap-3 hover:bg-white/70 dark:hover:bg-white/5 transition-colors">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-sm text-[#102423] dark:text-[#EEF4F3]">
                        {p.batchNumber}
                      </span>
                      <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#E5ECEB] dark:bg-white/10 text-[#144340] dark:text-[#9FD1CC]">
                        {p.status}
                      </span>
                    </div>
                    <p className="text-xs text-[#102423] dark:text-[#EEF4F3]">
                      {p.formulaCode} — {p.formulaName} (v{p.formulaVersion})
                    </p>
                    <p className="text-[11px] font-mono text-[#536968] dark:text-[#97AEAC]">
                      {formatDateDDMMYYYY(p.productionDate)} · น้ำหนักจริง A+B:{' '}
                      {formatWeight(p.actualWeightAGrams + p.actualWeightBGrams, unit, settings.decimalPlaces)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono font-bold text-sm text-[#144340] dark:text-[#9FD1CC] tabular-nums">
                      {formatCurrency(p.totalCost, settings.currency)}
                    </div>
                    <div className="text-[11px] font-mono text-[#536968] dark:text-[#97AEAC] tabular-nums">
                      {formatCurrency(p.costPerKg, settings.currency)}/kg
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'versions' && (
        <div className="space-y-3">
          {filteredVersions.length === 0 ? (
            <EmptyState title="ยังไม่มีประวัติเวอร์ชันสูตร" description="เมื่อบันทึกเวอร์ชันใหม่ใน Formula Lab ประวัติ Snapshot จะแสดงที่นี่" />
          ) : (
            filteredVersions.map((v) => (
              <div
                key={v.id}
                className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-sm">
                    <span className="font-mono text-[#144340] dark:text-[#9FD1CC]">
                      {v.formulaCode} v{v.versionNumber}
                    </span>{' '}
                    — {v.formulaName}
                  </div>
                  <span className="text-xs font-mono text-[#536968] dark:text-[#97AEAC]">
                    {formatDateTimeDDMMYYYY(v.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-[#4A5A50] dark:text-[#9CB0A4]">{v.changeNote}</p>
                <p className="text-xs font-mono tabular-nums text-[#536968] dark:text-[#97AEAC]">
                  A: {formatWeight(v.totalWeightAGrams, unit, settings.decimalPlaces)} ({v.itemsA.length} สาร) · B:{' '}
                  {formatWeight(v.totalWeightBGrams, unit, settings.decimalPlaces)} ({v.itemsB.length} สาร) ·
                  ประมาณการวัตถุดิบ {formatCurrency(v.estimatedMaterialCost, settings.currency)}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'materials' && (
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] overflow-hidden">
          {filteredTransactions.length === 0 ? (
            <div className="p-8">
              <EmptyState title="ไม่พบประวัติการใช้วัตถุดิบ" description="ยังไม่มีรายการเคลื่อนไหวสต็อก" />
            </div>
          ) : (
            <div className="divide-y divide-[#D8E3E2] dark:divide-white/10">
              {filteredTransactions.map((t) => (
                <div key={t.id} className="p-4 sm:px-5 flex items-start justify-between gap-3 hover:bg-white/70 dark:hover:bg-white/5 transition-colors">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-sm text-[#102423] dark:text-[#EEF4F3] leading-snug">
                        {t.materialName}
                      </span>
                      <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#E5ECEB] dark:bg-white/10 text-[#144340] dark:text-[#9FD1CC]">
                        {t.type}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-[#536968] dark:text-[#97AEAC]">
                      {formatDateTimeDDMMYYYY(t.createdAt)}
                      {t.referenceId ? ` · ${t.referenceId}` : ''}
                    </p>
                    {t.notes && (
                      <p className="text-[11px] text-[#5B6B61] dark:text-[#8FA397] break-words">
                        {t.notes}
                      </p>
                    )}
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <div
                      className={`font-bold text-sm ${
                        t.quantityGrams >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {t.quantityGrams >= 0 ? '+' : ''}
                      {formatWeight(t.quantityGrams, unit, settings.decimalPlaces)}
                    </div>
                    <div className="text-[10px] text-[#536968] dark:text-[#97AEAC] mt-0.5">
                      เหลือ {formatWeight(t.balanceAfterGrams, unit, settings.decimalPlaces)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'monthly' && (
        <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] overflow-hidden">
          {monthlyReport.length === 0 ? (
            <div className="p-8">
              <EmptyState title="ยังไม่มีข้อมูลสรุปรายเดือน" description="เมื่อมีการผลิตเสร็จสมบูรณ์ ระบบจะสรุปรายงานรายเดือนให้โดยอัตโนมัติ" />
            </div>
          ) : (
            <div className="divide-y divide-[#D8E3E2] dark:divide-white/10">
              {monthlyReport.map((m) => {
                const totalKg = m.totalWeightGrams / 1000;
                const avgPerKg = totalKg > 0 ? m.totalCost / totalKg : 0;
                return (
                  <div key={m.monthKey} className="p-4 sm:px-5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-sm text-[#102423] dark:text-[#EEF4F3]">
                          {m.monthLabel}
                        </span>
                        <span className="text-[11px] font-mono text-[#536968] dark:text-[#97AEAC] ml-2">
                          ({m.batchCount} Batch)
                        </span>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className="font-bold text-sm text-[#144340] dark:text-[#9FD1CC]">
                          {formatCurrency(m.totalCost, settings.currency)}
                        </div>
                        <div className="text-[10px] text-[#536968] dark:text-[#97AEAC]">
                          เฉลี่ย {formatCurrency(avgPerKg, settings.currency)}/kg
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F4F8F7] dark:bg-white/5 px-3 py-2 text-[10px] sm:text-xs font-mono tabular-nums">
                      <div>
                        <p className="text-[#536968] dark:text-[#97AEAC] font-sans">ปริมาณผลิตรวม</p>
                        <p className="font-semibold mt-0.5">
                          {formatWeight(m.totalWeightGrams, unit, settings.decimalPlaces)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#536968] dark:text-[#97AEAC] font-sans">ต้นทุนวัตถุดิบ</p>
                        <p className="font-semibold mt-0.5">
                          {formatCurrency(m.totalMaterialCost, settings.currency)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[#536968] dark:text-[#97AEAC] font-sans">แรง+บรรจุ+อื่น</p>
                        <p className="font-semibold mt-0.5">
                          {formatCurrency(m.totalOverheadCost, settings.currency)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
