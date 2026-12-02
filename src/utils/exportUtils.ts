import * as XLSX from 'xlsx';
import type {
  FinancialRecord,
  Formula,
  Material,
  ProductionBatch,
  WeightUnit,
} from '../types/models';
import {
  calculateFormulaCost,
  calculateFormulaNutrients,
  NUTRIENT_CATALOG,
  type FormulaScalingResult,
} from './calculations';
import { formatCurrency, formatDateDDMMYYYY, formatNumber } from './format';

export function exportWorksheetToXlsx(
  filename: string,
  sheets: { name: string; rows: Record<string, string | number | null>[] }[]
): void {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const ws = XLSX.utils.json_to_sheet(sheet.rows);
    const safeName = sheet.name.slice(0, 31).replace(/[\\/?*[\]]/g, '_');
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  }
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportFormulaReportXlsx(
  formula: Formula,
  materialsMap: Map<string, Material>,
  unit: WeightUnit,
  decimals: number
): void {
  const analysis = calculateFormulaNutrients(formula.itemsA, formula.itemsB, materialsMap);
  const cost = calculateFormulaCost(formula.itemsA, formula.itemsB, materialsMap, {
    laborCost: formula.defaultLaborCost,
    packagingCost: formula.defaultPackagingCost,
    otherCost: formula.defaultOtherCost,
  });

  const factor = unit === 'kg' ? 1000 : 1;

  const mapRows = (side: 'A' | 'B', items: Formula['itemsA']) =>
    items.map((item, idx) => {
      const m = materialsMap.get(item.materialId);
      const w = item.weightGrams / factor;
      const itemCost = (item.weightGrams / 1000) * (m?.pricePerKg || 0);
      return {
        ฝั่งสูตร: `สูตร ${side}`,
        ลำดับ: idx + 1,
        ชื่อวัตถุดิบ: m?.nameTh || item.materialId,
        ชื่อภาษาอังกฤษ: m?.nameEn || '',
        เกรดสินค้า: m?.grade || '',
        สูตรเคมี: m?.chemicalFormula || '',
        [`น้ำหนัก (${unit})`]: Number(w.toFixed(decimals)),
        'ราคา/กก. (THB)': m?.pricePerKg ?? 0,
        'ต้นทุน (THB)': Number(itemCost.toFixed(2)),
        แหล่งข้อมูลธาตุอาหาร: m?.nutrientSource || 'ไม่ระบุ',
      };
    });

  const nutrientRows = NUTRIENT_CATALOG.map((n) => ({
    ธาตุอาหาร: `${n.symbol} (${n.labelTh})`,
    กลุ่ม: n.group === 'macro' ? 'ธาตุหลัก' : n.group === 'secondary' ? 'ธาตุรอง' : 'จุลธาตุ',
    'สูตร A (g)': Number(analysis.sideA.grams[n.key].toFixed(decimals)),
    'สูตร B (g)': Number(analysis.sideB.grams[n.key].toFixed(decimals)),
    'รวม A+B (g)': Number(analysis.combined.grams[n.key].toFixed(decimals)),
    '% ในสูตรผสมแห้ง': Number(analysis.combined.percentDryMix[n.key].toFixed(decimals)),
  }));

  const summaryRows = [
    { รายการ: 'รหัสสูตร', ค่า: formula.code },
    { รายการ: 'ชื่อสูตร', ค่า: formula.name },
    { รายการ: 'เวอร์ชัน', ค่า: `v${formula.currentVersion}` },
    { รายการ: 'วันที่ส่งออก', ค่า: formatDateDDMMYYYY(new Date()) },
    { รายการ: 'น้ำหนักรวม A (g)', ค่า: Number(analysis.sideA.totalWeightGrams.toFixed(decimals)) },
    { รายการ: 'น้ำหนักรวม B (g)', ค่า: Number(analysis.sideB.totalWeightGrams.toFixed(decimals)) },
    { รายการ: 'ต้นทุนวัตถุดิบ A (THB)', ค่า: Number(cost.materialCostA.toFixed(2)) },
    { รายการ: 'ต้นทุนวัตถุดิบ B (THB)', ค่า: Number(cost.materialCostB.toFixed(2)) },
    { รายการ: 'ต้นทุนรวมทั้งหมด (THB)', ค่า: Number(cost.totalCost.toFixed(2)) },
    { รายการ: 'ต้นทุนต่อกิโลกรัม (THB/kg)', ค่า: Number(cost.costPerKg.toFixed(2)) },
  ];

  exportWorksheetToXlsx(`AB_Formula_${formula.code}_v${formula.currentVersion}.xlsx`, [
    { name: 'สรุปสูตร', rows: summaryRows },
    { name: 'รายการสาร A-B', rows: [...mapRows('A', formula.itemsA), ...mapRows('B', formula.itemsB)] },
    { name: 'วิเคราะห์ธาตุอาหาร', rows: nutrientRows },
  ]);
}

export function exportWeighingSheetXlsx(
  formulaName: string,
  formulaCode: string,
  scaling: FormulaScalingResult,
  unit: WeightUnit,
  decimals: number
): void {
  const factor = unit === 'kg' ? 1000 : 1;
  const toRows = (side: 'A' | 'B', list: FormulaScalingResult['itemsA']) =>
    list.map((item, idx) => ({
      ถัง: `สูตร ${side}`,
      ลำดับ: idx + 1,
      ชื่อวัตถุดิบ: item.nameTh,
      ชื่อภาษาอังกฤษ: item.nameEn,
      เกรด: item.grade,
      สูตรเคมี: item.chemicalFormula,
      [`น้ำหนักสูตรเดิม (${unit})`]: Number(item.originalGrams.div(factor).toFixed(decimals)),
      [`น้ำหนักชั่งใหม่ (${unit})`]: Number(item.scaledGrams.div(factor).toFixed(decimals)),
      [`ผลต่าง (${unit})`]: Number(item.deltaGrams.div(factor).toFixed(decimals)),
      สถานะสต็อก: item.isStockSufficient ? 'เพียงพอ' : 'สต็อกไม่พอ',
      'ประมาณการต้นทุน (THB)': Number(item.estimatedCost.toFixed(2)),
      ผู้ชั่งตรวจสอบ: '',
    }));

  exportWorksheetToXlsx(`Weighing_Sheet_${formulaCode}.xlsx`, [
    {
      name: 'ใบชั่งสาร AB',
      rows: [...toRows('A', scaling.itemsA), ...toRows('B', scaling.itemsB)],
    },
    {
      name: 'สรุปการขยายสูตร',
      rows: [
        { รายการ: 'สูตร', ค่า: `${formulaCode} — ${formulaName}` },
        { รายการ: 'Scale Factor A', ค่า: Number(scaling.scaleFactorA.toFixed(6)) },
        { รายการ: 'Scale Factor B', ค่า: Number(scaling.scaleFactorB.toFixed(6)) },
        { รายการ: `น้ำหนักเป้าหมาย A (${unit})`, ค่า: Number(scaling.targetTotalAGrams.div(factor).toFixed(decimals)) },
        { รายการ: `น้ำหนักเป้าหมาย B (${unit})`, ค่า: Number(scaling.targetTotalBGrams.div(factor).toFixed(decimals)) },
        { รายการ: 'ต้นทุนวัตถุดิบรวม (THB)', ค่า: Number(scaling.totalEstimatedCost.toFixed(2)) },
      ],
    },
  ]);
}

export function exportProductionsXlsx(batches: ProductionBatch[], unit: WeightUnit, decimals: number): void {
  const factor = unit === 'kg' ? 1000 : 1;
  const rows = batches.map((b) => ({
    'Batch Number': b.batchNumber,
    วันที่ผลิต: formatDateDDMMYYYY(b.productionDate),
    รหัสสูตร: b.formulaCode,
    ชื่อสูตร: b.formulaName,
    เวอร์ชัน: `v${b.formulaVersion}`,
    [`วางแผน A (${unit})`]: Number((b.plannedWeightAGrams / factor).toFixed(decimals)),
    [`ชั่งจริง A (${unit})`]: Number((b.actualWeightAGrams / factor).toFixed(decimals)),
    [`วางแผน B (${unit})`]: Number((b.plannedWeightBGrams / factor).toFixed(decimals)),
    [`ชั่งจริง B (${unit})`]: Number((b.actualWeightBGrams / factor).toFixed(decimals)),
    'ต้นทุนวัตถุดิบ A (THB)': Number(b.materialCostA.toFixed(2)),
    'ต้นทุนวัตถุดิบ B (THB)': Number(b.materialCostB.toFixed(2)),
    'ค่าแรง+บรรจุภัณฑ์+อื่นๆ (THB)': Number((b.laborCost + b.packagingCost + b.otherCost).toFixed(2)),
    'ต้นทุนรวม (THB)': Number(b.totalCost.toFixed(2)),
    'ต้นทุน/กก. (THB)': Number(b.costPerKg.toFixed(2)),
    ผู้ผลิต: b.producerName,
    สถานะ: b.status,
  }));

  exportWorksheetToXlsx(`Production_History_${formatDateDDMMYYYY(new Date()).replace(/\//g, '-')}.xlsx`, [
    { name: 'ประวัติการผลิต', rows },
  ]);
}

export function exportInventoryXlsx(materials: Material[], unit: WeightUnit, decimals: number): void {
  const factor = unit === 'kg' ? 1000 : 1;
  const rows = materials.map((m) => ({
    ชื่อสินค้า: m.nameTh,
    ชื่อภาษาอังกฤษ: m.nameEn,
    สูตรเคมี: m.chemicalFormula,
    เกรด: m.grade,
    ประเภท: m.category,
    'ความบริสุทธิ์ (%)': m.purityPercent ?? '',
    รูปแบบธาตุอาหาร: m.nutrientBasis,
    'ราคา/กก. (THB)': m.pricePerKg,
    [`คงเหลือ (${unit})`]: Number((m.stockGrams / factor).toFixed(decimals)),
    [`จุดแจ้งเตือน (${unit})`]: Number((m.minStockGrams / factor).toFixed(decimals)),
    'มูลค่าสต็อก (THB)': Number(((m.stockGrams / 1000) * m.pricePerKg).toFixed(2)),
    ผู้จำหน่าย: m.supplierName,
    วันหมดอายุ: m.expiryDate ? formatDateDDMMYYYY(m.expiryDate) : '',
    แหล่งข้อมูลธาตุอาหาร: m.nutrientSource,
  }));

  exportWorksheetToXlsx(`Inventory_${formatDateDDMMYYYY(new Date()).replace(/\//g, '-')}.xlsx`, [
    { name: 'คลังวัตถุดิบ', rows },
  ]);
}

export function exportFinancialRecordsXlsx(records: FinancialRecord[]): void {
  const categoryLabels: Record<FinancialRecord['category'], string> = {
    fertilizer_sale: 'ขายปุ๋ย A/B',
    stock_purchase: 'ซื้อวัตถุดิบเข้าสต็อก',
    production_cost: 'ต้นทุนการผลิต',
    other_income: 'รายรับอื่นๆ',
    other_expense: 'รายจ่ายอื่นๆ',
  };
  const paymentLabels: Record<FinancialRecord['paymentMethod'], string> = {
    cash: 'เงินสด',
    transfer: 'โอนเงิน',
    credit: 'เครดิต',
    other: 'อื่นๆ',
  };

  const rows = records.map((r) => ({
    วันที่: formatDateDDMMYYYY(r.transactionDate),
    ประเภท: r.type === 'income' ? 'รายรับ' : 'รายจ่าย',
    หมวดหมู่: categoryLabels[r.category],
    รายการ: r.title,
    คู่ค้า_ลูกค้า: r.counterparty || '—',
    จำนวน: r.quantity,
    หน่วย: r.quantityUnit,
    'ราคาต่อหน่วย (THB)': Number(r.unitPrice.toFixed(2)),
    'ยอดเงินสุทธิ (THB)': r.type === 'income' ? Number(r.amount.toFixed(2)) : -Number(r.amount.toFixed(2)),
    วิธีชำระเงิน: paymentLabels[r.paymentMethod],
    เลขที่อ้างอิง: r.referenceNo || '—',
    ซิงค์คลังวัตถุดิบ: r.stockSynced ? 'เพิ่มสต็อกแล้ว' : '—',
    หมายเหตุ: r.notes || '',
  }));

  exportWorksheetToXlsx(`Finance_Ledger_${formatDateDDMMYYYY(new Date()).replace(/\//g, '-')}.xlsx`, [
    { name: 'รายรับรายจ่ายปุ๋ยAB', rows },
  ]);
}

export function triggerPrintDocument(): void {
  window.print();
}

export function downloadJsonBackup(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildProductionSummaryText(batch: ProductionBatch, currency: string): string {
  return [
    `ใบสรุปการผลิต — ${batch.batchNumber}`,
    `วันที่: ${formatDateDDMMYYYY(batch.productionDate)}`,
    `สูตร: ${batch.formulaCode} ${batch.formulaName} (v${batch.formulaVersion})`,
    `น้ำหนักชั่งจริง A: ${formatNumber(batch.actualWeightAGrams, 2)} g | B: ${formatNumber(batch.actualWeightBGrams, 2)} g`,
    `ต้นทุนรวม: ${formatCurrency(batch.totalCost, currency)} (${formatCurrency(batch.costPerKg, currency)}/kg)`,
  ].join('\n');
}
