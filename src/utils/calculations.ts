import Decimal from 'decimal.js';
import type {
  FormulaItem,
  Material,
  NutrientKey,
  NutrientProfile,
  WarningMessage,
} from '../types/models';

// Configure high precision decimal arithmetic
Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

/**
 * Standard Agronomic Conversion Factors (exact constants from specification)
 */
export const CONVERSION_FACTORS = {
  P2O5_TO_P: new Decimal('0.4364'),
  K2O_TO_K: new Decimal('0.8301'),
  P_TO_P2O5: new Decimal('2.291'),
  K_TO_K2O: new Decimal('1.2046'),
} as const;

export interface NutrientMeta {
  key: NutrientKey;
  symbol: string;
  labelTh: string;
  labelEn: string;
  group: 'macro' | 'secondary' | 'micro';
  isOxide?: boolean;
}

export const NUTRIENT_CATALOG: NutrientMeta[] = [
  { key: 'totalN', symbol: 'N', labelTh: 'ไนโตรเจนรวม', labelEn: 'Total Nitrogen', group: 'macro' },
  { key: 'nitrateN', symbol: 'NO₃-N', labelTh: 'ไนเตรต-ไนโตรเจน', labelEn: 'Nitrate Nitrogen', group: 'macro' },
  { key: 'ammoniumN', symbol: 'NH₄-N', labelTh: 'แอมโมเนียม-ไนโตรเจน', labelEn: 'Ammonium Nitrogen', group: 'macro' },
  { key: 'P', symbol: 'P', labelTh: 'ฟอสฟอรัส (ธาตุ)', labelEn: 'Phosphorus (Elemental)', group: 'macro' },
  { key: 'P2O5', symbol: 'P₂O₅', labelTh: 'ฟอสเฟต (ออกไซด์)', labelEn: 'Phosphate (Oxide)', group: 'macro', isOxide: true },
  { key: 'K', symbol: 'K', labelTh: 'โพแทสเซียม (ธาตุ)', labelEn: 'Potassium (Elemental)', group: 'macro' },
  { key: 'K2O', symbol: 'K₂O', labelTh: 'โพแทช (ออกไซด์)', labelEn: 'Potash (Oxide)', group: 'macro', isOxide: true },
  { key: 'Ca', symbol: 'Ca', labelTh: 'แคลเซียม', labelEn: 'Calcium', group: 'secondary' },
  { key: 'Mg', symbol: 'Mg', labelTh: 'แมกนีเซียม', labelEn: 'Magnesium', group: 'secondary' },
  { key: 'S', symbol: 'S', labelTh: 'กำมะถัน', labelEn: 'Sulfur', group: 'secondary' },
  { key: 'Fe', symbol: 'Fe', labelTh: 'เหล็ก', labelEn: 'Iron', group: 'micro' },
  { key: 'Mn', symbol: 'Mn', labelTh: 'แมงกานีส', labelEn: 'Manganese', group: 'micro' },
  { key: 'Zn', symbol: 'Zn', labelTh: 'สังกะสี', labelEn: 'Zinc', group: 'micro' },
  { key: 'B', symbol: 'B', labelTh: 'โบรอน', labelEn: 'Boron', group: 'micro' },
  { key: 'Cu', symbol: 'Cu', labelTh: 'ทองแดง', labelEn: 'Copper', group: 'micro' },
  { key: 'Mo', symbol: 'Mo', labelTh: 'โมลิบดีนัม', labelEn: 'Molybdenum', group: 'micro' },
];

export const ALL_NUTRIENT_KEYS: NutrientKey[] = NUTRIENT_CATALOG.map((n) => n.key);

export interface ResolvedMaterialNutrients {
  effectivePercent: Partial<Record<NutrientKey, Decimal>>;
  hasAnyVerifiedData: boolean;
  purityMultiplier: Decimal;
  formulaTrace: string[];
  warnings: WarningMessage[];
}

/**
 * Resolves a single material's nutrient percentages deterministically:
 * - Never fabricates missing percentages.
 * - Never double-counts P vs P2O5 or K vs K2O.
 * - Separates Total N, Nitrate-N, and Ammonium-N accurately.
 * - Never double-multiplies purity when nutrientsAdjustedForPurity is true.
 */
export function resolveMaterialNutrients(material: Pick<
  Material,
  'id' | 'nameTh' | 'nameEn' | 'grade' | 'nutrients' | 'purityPercent' | 'nutrientsAdjustedForPurity' | 'nutrientSource'
>): ResolvedMaterialNutrients {
  const raw = material.nutrients || {};
  const warnings: WarningMessage[] = [];
  const formulaTrace: string[] = [];
  const effectivePercent: Partial<Record<NutrientKey, Decimal>> = {};

  const hasVal = (k: NutrientKey): boolean =>
    raw[k] !== null && raw[k] !== undefined && Number.isFinite(Number(raw[k])) && Number(raw[k]) > 0;

  const getDec = (k: NutrientKey): Decimal => new Decimal(raw[k] as number);

  // Purity adjustment: ONLY apply when explicitly marked as NOT adjusted for purity
  let purityMultiplier = new Decimal(1);
  if (!material.nutrientsAdjustedForPurity) {
    if (material.purityPercent !== null && material.purityPercent !== undefined && material.purityPercent > 0) {
      purityMultiplier = new Decimal(material.purityPercent).div(100);
      formulaTrace.push(
        `ปรับตามความบริสุทธิ์: × (${material.purityPercent}% / 100) เพราะค่าธาตุอาหารเป็นฐานสารบริสุทธิ์`
      );
    } else {
      warnings.push({
        severity: 'warning',
        code: 'MISSING_PURITY',
        title: `ไม่ระบุความบริสุทธิ์: ${material.nameTh}`,
        detail: `วัตถุดิบตั้งค่าว่ายังไม่ได้ปรับตามความบริสุทธิ์ แต่ไม่ได้กรอกค่าความบริสุทธิ์ (%) ระบบจึงใช้ตัวคูณ 1.00`,
      });
    }
  } else {
    formulaTrace.push(`ใช้เปอร์เซ็นต์ธาตุอาหารตาม COA/ฉลากโดยตรง (ไม่คูณความบริสุทธิ์ซ้ำ)`);
  }

  // 1. Nitrogen family (Total N, Nitrate-N, Ammonium-N)
  const hasTotalN = hasVal('totalN');
  const hasNitrateN = hasVal('nitrateN');
  const hasAmmoniumN = hasVal('ammoniumN');

  if (hasNitrateN) {
    effectivePercent.nitrateN = getDec('nitrateN').mul(purityMultiplier);
  }
  if (hasAmmoniumN) {
    effectivePercent.ammoniumN = getDec('ammoniumN').mul(purityMultiplier);
  }
  if (hasTotalN) {
    const totalNDec = getDec('totalN').mul(purityMultiplier);
    effectivePercent.totalN = totalNDec;
    const sumSubN = (effectivePercent.nitrateN || new Decimal(0)).plus(
      effectivePercent.ammoniumN || new Decimal(0)
    );
    if (sumSubN.gt(totalNDec.plus('0.05'))) {
      warnings.push({
        severity: 'warning',
        code: 'NITROGEN_MISMATCH',
        title: `สัดส่วนไนโตรเจนไม่สอดคล้อง: ${material.nameTh}`,
        detail: `ผลรวม NO₃-N + NH₄-N (${sumSubN.toFixed(2)}%) สูงกว่า Total N (${totalNDec.toFixed(2)}%) กรุณาตรวจสอบข้อมูล COA`,
      });
    }
  } else if (hasNitrateN || hasAmmoniumN) {
    effectivePercent.totalN = (effectivePercent.nitrateN || new Decimal(0)).plus(
      effectivePercent.ammoniumN || new Decimal(0)
    );
    formulaTrace.push(`Total N = NO₃-N + NH₄-N = ${effectivePercent.totalN.toFixed(4)}%`);
  }

  // 2. Phosphorus family (P vs P2O5) — NEVER sum both!
  const hasP = hasVal('P');
  const hasP2O5 = hasVal('P2O5');
  if (hasP && hasP2O5) {
    const pDec = getDec('P').mul(purityMultiplier);
    const p2o5Dec = getDec('P2O5').mul(purityMultiplier);
    const expectedP = p2o5Dec.mul(CONVERSION_FACTORS.P2O5_TO_P);
    effectivePercent.P = pDec;
    effectivePercent.P2O5 = p2o5Dec;
    if (pDec.minus(expectedP).abs().gt('0.25')) {
      warnings.push({
        severity: 'warning',
        code: 'P_CONVERSION_DRIFT',
        title: `ค่า P และ P₂O₅ ไม่สอดคล้อง: ${material.nameTh}`,
        detail: `ระบุ P = ${pDec.toFixed(2)}% และ P₂O₅ = ${p2o5Dec.toFixed(2)}% (ค่าแปลงมาตรฐาน P₂O₅ × 0.4364 = ${expectedP.toFixed(2)}%) ระบบใช้ค่าที่ระบุโดยไม่บวกซ้ำ`,
      });
    }
  } else if (hasP) {
    const pDec = getDec('P').mul(purityMultiplier);
    effectivePercent.P = pDec;
    effectivePercent.P2O5 = pDec.mul(CONVERSION_FACTORS.P_TO_P2O5);
    formulaTrace.push(`P₂O₅ = P (${pDec.toFixed(3)}%) × 2.291 = ${effectivePercent.P2O5.toFixed(4)}%`);
  } else if (hasP2O5) {
    const p2o5Dec = getDec('P2O5').mul(purityMultiplier);
    effectivePercent.P2O5 = p2o5Dec;
    effectivePercent.P = p2o5Dec.mul(CONVERSION_FACTORS.P2O5_TO_P);
    formulaTrace.push(`P = P₂O₅ (${p2o5Dec.toFixed(3)}%) × 0.4364 = ${effectivePercent.P.toFixed(4)}%`);
  }

  // 3. Potassium family (K vs K2O) — NEVER sum both!
  const hasK = hasVal('K');
  const hasK2O = hasVal('K2O');
  if (hasK && hasK2O) {
    const kDec = getDec('K').mul(purityMultiplier);
    const k2oDec = getDec('K2O').mul(purityMultiplier);
    const expectedK = k2oDec.mul(CONVERSION_FACTORS.K2O_TO_K);
    effectivePercent.K = kDec;
    effectivePercent.K2O = k2oDec;
    if (kDec.minus(expectedK).abs().gt('0.35')) {
      warnings.push({
        severity: 'warning',
        code: 'K_CONVERSION_DRIFT',
        title: `ค่า K และ K₂O ไม่สอดคล้อง: ${material.nameTh}`,
        detail: `ระบุ K = ${kDec.toFixed(2)}% และ K₂O = ${k2oDec.toFixed(2)}% (ค่าแปลงมาตรฐาน K₂O × 0.8301 = ${expectedK.toFixed(2)}%) ระบบใช้ค่าที่ระบุโดยไม่บวกซ้ำ`,
      });
    }
  } else if (hasK) {
    const kDec = getDec('K').mul(purityMultiplier);
    effectivePercent.K = kDec;
    effectivePercent.K2O = kDec.mul(CONVERSION_FACTORS.K_TO_K2O);
    formulaTrace.push(`K₂O = K (${kDec.toFixed(3)}%) × 1.2046 = ${effectivePercent.K2O.toFixed(4)}%`);
  } else if (hasK2O) {
    const k2oDec = getDec('K2O').mul(purityMultiplier);
    effectivePercent.K2O = k2oDec;
    effectivePercent.K = k2oDec.mul(CONVERSION_FACTORS.K2O_TO_K);
    formulaTrace.push(`K = K₂O (${k2oDec.toFixed(3)}%) × 0.8301 = ${effectivePercent.K.toFixed(4)}%`);
  }

  // 4. Secondary & Micronutrients (direct elemental %)
  const directKeys: NutrientKey[] = ['Ca', 'Mg', 'S', 'Fe', 'Mn', 'Zn', 'B', 'Cu', 'Mo'];
  for (const key of directKeys) {
    if (hasVal(key)) {
      effectivePercent[key] = getDec(key).mul(purityMultiplier);
    }
  }

  const hasAnyVerifiedData = Object.keys(effectivePercent).length > 0;
  if (!hasAnyVerifiedData) {
    warnings.push({
      severity: 'warning',
      code: 'UNKNOWN_NUTRIENTS',
      title: `ยังไม่มีข้อมูลเปอร์เซ็นต์ธาตุอาหาร: ${material.nameTh} (${material.grade || 'ไม่ระบุเกรด'})`,
      detail: `ห้ามสมมติค่าเคมีเอง กรุณากรอกเปอร์เซ็นต์ธาตุอาหารจากฉลากสินค้าหรือ COA ในคลังวัตถุดิบก่อนนำไปวิเคราะห์`,
    });
  }

  return {
    effectivePercent,
    hasAnyVerifiedData,
    purityMultiplier,
    formulaTrace,
    warnings,
  };
}

export interface NutrientSummarySide {
  totalWeightGrams: Decimal;
  grams: Record<NutrientKey, Decimal>;
  percentDryMix: Record<NutrientKey, Decimal>;
  unknownMaterials: { materialId: string; name: string; weightGrams: number }[];
  itemContributions: {
    materialId: string;
    nameTh: string;
    nameEn: string;
    grade: string;
    weightGrams: Decimal;
    hasVerifiedData: boolean;
    nutrientGrams: Partial<Record<NutrientKey, Decimal>>;
    nutrientSource: string;
    formulaTrace: string[];
  }[];
  warnings: WarningMessage[];
}

export interface FullNutrientAnalysis {
  sideA: NutrientSummarySide;
  sideB: NutrientSummarySide;
  combined: {
    totalWeightGrams: Decimal;
    grams: Record<NutrientKey, Decimal>;
    percentDryMix: Record<NutrientKey, Decimal>;
    unknownMaterials: { side: 'A' | 'B'; materialId: string; name: string; weightGrams: number }[];
  };
  warnings: WarningMessage[];
}

function emptyNutrientDecimals(): Record<NutrientKey, Decimal> {
  const out = {} as Record<NutrientKey, Decimal>;
  for (const key of ALL_NUTRIENT_KEYS) {
    out[key] = new Decimal(0);
  }
  return out;
}

export function calculateSideNutrients(
  items: FormulaItem[],
  materialsMap: Map<string, Material>
): NutrientSummarySide {
  const grams = emptyNutrientDecimals();
  const percentDryMix = emptyNutrientDecimals();
  const warnings: WarningMessage[] = [];
  const unknownMaterials: { materialId: string; name: string; weightGrams: number }[] = [];
  const itemContributions: NutrientSummarySide['itemContributions'] = [];
  let totalWeightGrams = new Decimal(0);

  for (const item of items) {
    const weight = new Decimal(item.weightGrams || 0);
    if (weight.lte(0)) {
      warnings.push({
        severity: 'error',
        code: 'NON_POSITIVE_WEIGHT',
        title: 'พบน้ำหนักที่ไม่เป็นค่าบวก',
        detail: `รายการวัตถุดิบ ID ${item.materialId} มีน้ำหนัก ${weight.toString()} g น้ำหนักต้องมากกว่า 0`,
      });
      continue;
    }

    const material = materialsMap.get(item.materialId);
    if (!material) {
      warnings.push({
        severity: 'error',
        code: 'MISSING_MATERIAL',
        title: 'ไม่พบข้อมูลวัตถุดิบในคลัง',
        detail: `รหัสวัตถุดิบ ${item.materialId} ไม่พบในระบบคลังวัตถุดิบ`,
      });
      unknownMaterials.push({
        materialId: item.materialId,
        name: `ไม่พบข้อมูล (${item.materialId})`,
        weightGrams: weight.toNumber(),
      });
      totalWeightGrams = totalWeightGrams.plus(weight);
      continue;
    }

    totalWeightGrams = totalWeightGrams.plus(weight);
    const resolved = resolveMaterialNutrients(material);
    warnings.push(...resolved.warnings);

    const contrib: Partial<Record<NutrientKey, Decimal>> = {};
    if (!resolved.hasAnyVerifiedData) {
      unknownMaterials.push({
        materialId: material.id,
        name: `${material.nameTh} (${material.nameEn}${material.grade ? ` - ${material.grade}` : ''})`,
        weightGrams: weight.toNumber(),
      });
    } else {
      for (const key of ALL_NUTRIENT_KEYS) {
        const pct = resolved.effectivePercent[key];
        if (pct && pct.gt(0)) {
          // Formula: Nutrient (g) = Material Weight (g) × Nutrient % / 100
          const nutrientG = weight.mul(pct).div(100);
          grams[key] = grams[key].plus(nutrientG);
          contrib[key] = nutrientG;
        }
      }
    }

    itemContributions.push({
      materialId: material.id,
      nameTh: material.nameTh,
      nameEn: material.nameEn,
      grade: material.grade,
      weightGrams: weight,
      hasVerifiedData: resolved.hasAnyVerifiedData,
      nutrientGrams: contrib,
      nutrientSource: material.nutrientSource || 'ไม่ระบุแหล่งข้อมูล',
      formulaTrace: resolved.formulaTrace,
    });
  }

  if (totalWeightGrams.gt(0)) {
    for (const key of ALL_NUTRIENT_KEYS) {
      percentDryMix[key] = grams[key].div(totalWeightGrams).mul(100);
    }
  }

  return {
    totalWeightGrams,
    grams,
    percentDryMix,
    unknownMaterials,
    itemContributions,
    warnings,
  };
}

export function calculateFormulaNutrients(
  itemsA: FormulaItem[],
  itemsB: FormulaItem[],
  materialsMap: Map<string, Material>
): FullNutrientAnalysis {
  const sideA = calculateSideNutrients(itemsA, materialsMap);
  const sideB = calculateSideNutrients(itemsB, materialsMap);

  const combinedGrams = emptyNutrientDecimals();
  const combinedPct = emptyNutrientDecimals();
  const totalWeightGrams = sideA.totalWeightGrams.plus(sideB.totalWeightGrams);

  for (const key of ALL_NUTRIENT_KEYS) {
    combinedGrams[key] = sideA.grams[key].plus(sideB.grams[key]);
    if (totalWeightGrams.gt(0)) {
      combinedPct[key] = combinedGrams[key].div(totalWeightGrams).mul(100);
    }
  }

  const compatibilityWarnings = checkABCompatibility(itemsA, itemsB, materialsMap);

  return {
    sideA,
    sideB,
    combined: {
      totalWeightGrams,
      grams: combinedGrams,
      percentDryMix: combinedPct,
      unknownMaterials: [
        ...sideA.unknownMaterials.map((u) => ({ side: 'A' as const, ...u })),
        ...sideB.unknownMaterials.map((u) => ({ side: 'B' as const, ...u })),
      ],
    },
    warnings: [...compatibilityWarnings, ...sideA.warnings, ...sideB.warnings],
  };
}

/**
 * Checks chemical precipitation & compatibility risks inside Tank A, Tank B, and across A/B.
 */
export function checkABCompatibility(
  itemsA: FormulaItem[],
  itemsB: FormulaItem[],
  materialsMap: Map<string, Material>
): WarningMessage[] {
  const warnings: WarningMessage[] = [];

  const analyzeTank = (side: 'A' | 'B', items: FormulaItem[]) => {
    const mats = items
      .map((i) => materialsMap.get(i.materialId))
      .filter((m): m is Material => Boolean(m));

    const hasCalcium = mats.some(
      (m) =>
        m.compatibilityGroup === 'calcium' ||
        (m.nutrients.Ca !== null && m.nutrients.Ca !== undefined && m.nutrients.Ca > 0)
    );
    const hasPhosphate = mats.some(
      (m) =>
        m.compatibilityGroup === 'phosphate' ||
        (m.nutrients.P !== null && m.nutrients.P !== undefined && m.nutrients.P > 0) ||
        (m.nutrients.P2O5 !== null && m.nutrients.P2O5 !== undefined && m.nutrients.P2O5 > 0)
    );
    const hasSulfate = mats.some(
      (m) =>
        m.compatibilityGroup === 'sulfate' ||
        (m.nutrients.S !== null && m.nutrients.S !== undefined && m.nutrients.S > 0)
    );

    if (hasCalcium && hasPhosphate) {
      warnings.push({
        severity: 'error',
        code: `CA_PO4_PRECIPITATION_${side}`,
        title: `เสี่ยงตกตะกอนรุนแรงในถัง ${side}: แคลเซียม (Ca) + ฟอสเฟต (P/P₂O₅)`,
        detail: `ห้ามผสมสารที่มีแคลเซียมร่วมกับฟอสเฟตใน Stock เข้มข้นถังเดียวกัน เพราะจะเกิดตะกอน Calcium Phosphate ที่ไม่ละลายน้ำ ควรแยกแคลเซียมไว้ถัง A และฟอสเฟตไว้ถัง B`,
      });
    }

    if (hasCalcium && hasSulfate) {
      warnings.push({
        severity: 'error',
        code: `CA_SO4_PRECIPITATION_${side}`,
        title: `เสี่ยงตกตะกอนยิปซัมในถัง ${side}: แคลเซียม (Ca) + ซัลเฟต (S)`,
        detail: `ห้ามผสมสารที่มีแคลเซียมร่วมกับซัลเฟตใน Stock เข้มข้นถังเดียวกัน เพราะจะเกิดตะกอน Calcium Sulfate (Gypsum) ควรแยกแคลเซียมไว้ถัง A และซัลเฟตไว้ถัง B`,
      });
    }

    // Check duplicate material within the same tank
    const seen = new Set<string>();
    for (const item of items) {
      if (seen.has(item.materialId)) {
        const m = materialsMap.get(item.materialId);
        warnings.push({
          severity: 'warning',
          code: `DUPLICATE_IN_TANK_${side}`,
          title: `พบวัตถุดิบซ้ำในสูตร ${side}: ${m?.nameTh || item.materialId}`,
          detail: `มีวัตถุดิบชนิดเดียวกันมากกว่า 1 แถวในสูตร ${side} แนะนำให้รวมน้ำหนักให้อยู่ในรายการเดียว`,
        });
      }
      seen.add(item.materialId);
    }
  };

  analyzeTank('A', itemsA);
  analyzeTank('B', itemsB);

  // Check same material present in BOTH A and B
  const idsA = new Set(itemsA.map((i) => i.materialId));
  for (const itemB of itemsB) {
    if (idsA.has(itemB.materialId)) {
      const m = materialsMap.get(itemB.materialId);
      if (!m) continue;
      const isRiskyCrossTank =
        m.compatibilityGroup === 'calcium' ||
        m.compatibilityGroup === 'phosphate' ||
        m.compatibilityGroup === 'sulfate';

      if (isRiskyCrossTank) {
        warnings.push({
          severity: 'error',
          code: `RISKY_DUPLICATE_AB_${m.id}`,
          title: `พบสารเสี่ยงตกตะกอนทั้งในสูตร A และ B: ${m.nameTh}`,
          detail: `สารกลุ่ม ${m.compatibilityGroup} มีความเสี่ยงสูงที่จะทำปฏิกิริยาตกตะกอนกับสารอีกฝั่งใน Stock เข้มข้น กรุณาย้ายให้อยู่ฝั่งเดียวที่เหมาะสม`,
        });
      } else {
        warnings.push({
          severity: 'info',
          code: `SHARED_MATERIAL_AB_${m.id}`,
          title: `มีการแบ่งใช้สารชนิดเดียวกันในทั้ง A และ B: ${m.nameTh}`,
          detail: `ตรวจสอบความจำเป็นในการแบ่ง ${m.nameEn} ไว้ทั้งสองถัง (เช่น KNO₃ สามารถแบ่งใส่ได้เพื่อช่วยการละลาย แต่ควรตรวจสอบยอดรวมสต็อก)`,
        });
      }
    }
  }

  return warnings;
}

/**
 * Formula Scaling Engine (exact Decimal without intermediate rounding)
 */
export interface ScaledItemResult {
  materialId: string;
  nameTh: string;
  nameEn: string;
  grade: string;
  chemicalFormula: string;
  originalGrams: Decimal;
  scaledGrams: Decimal;
  deltaGrams: Decimal;
  stockGrams: number;
  isStockSufficient: boolean;
  estimatedCost: Decimal;
}

export interface FormulaScalingResult {
  originalTotalAGrams: Decimal;
  originalTotalBGrams: Decimal;
  targetTotalAGrams: Decimal;
  targetTotalBGrams: Decimal;
  scaleFactorA: Decimal;
  scaleFactorB: Decimal;
  itemsA: ScaledItemResult[];
  itemsB: ScaledItemResult[];
  totalEstimatedCost: Decimal;
}

export function scaleFormula(
  itemsA: FormulaItem[],
  itemsB: FormulaItem[],
  targetAGrams: number,
  targetBGrams: number,
  materialsMap: Map<string, Material>
): FormulaScalingResult {
  const originalTotalAGrams = itemsA.reduce(
    (acc, item) => acc.plus(new Decimal(item.weightGrams || 0)),
    new Decimal(0)
  );
  const originalTotalBGrams = itemsB.reduce(
    (acc, item) => acc.plus(new Decimal(item.weightGrams || 0)),
    new Decimal(0)
  );

  const targetA = new Decimal(Math.max(0, targetAGrams || 0));
  const targetB = new Decimal(Math.max(0, targetBGrams || 0));

  const scaleFactorA = originalTotalAGrams.gt(0) ? targetA.div(originalTotalAGrams) : new Decimal(0);
  const scaleFactorB = originalTotalBGrams.gt(0) ? targetB.div(originalTotalBGrams) : new Decimal(0);

  const mapItems = (items: FormulaItem[], factor: Decimal): ScaledItemResult[] =>
    items.map((item) => {
      const m = materialsMap.get(item.materialId);
      const orig = new Decimal(item.weightGrams || 0);
      const scaled = orig.mul(factor); // No intermediate rounding!
      const delta = scaled.minus(orig);
      const pricePerKg = new Decimal(m?.pricePerKg || 0);
      const cost = scaled.div(1000).mul(pricePerKg);
      const stockG = m?.stockGrams ?? 0;

      return {
        materialId: item.materialId,
        nameTh: m?.nameTh || 'ไม่พบข้อมูล',
        nameEn: m?.nameEn || '',
        grade: m?.grade || '',
        chemicalFormula: m?.chemicalFormula || '',
        originalGrams: orig,
        scaledGrams: scaled,
        deltaGrams: delta,
        stockGrams: stockG,
        isStockSufficient: new Decimal(stockG).gte(scaled),
        estimatedCost: cost,
      };
    });

  const scaledA = mapItems(itemsA, scaleFactorA);
  const scaledB = mapItems(itemsB, scaleFactorB);

  const totalEstimatedCost = [...scaledA, ...scaledB].reduce(
    (acc, i) => acc.plus(i.estimatedCost),
    new Decimal(0)
  );

  return {
    originalTotalAGrams,
    originalTotalBGrams,
    targetTotalAGrams: targetA,
    targetTotalBGrams: targetB,
    scaleFactorA,
    scaleFactorB,
    itemsA: scaledA,
    itemsB: scaledB,
    totalEstimatedCost,
  };
}

/**
 * Stock Solution & Dilution Calculator (Deterministic Decimal)
 */
export interface StockCalculatorInput {
  side: 'A' | 'B';
  items: FormulaItem[];
  stockVolumeLiters: number;      // ปริมาตร Stock ที่เตรียม (L)
  dilutionRatio: number;          // เช่น 100 หมายถึง 1:100 หรือ 200 หมายถึง 1:200
  finalWorkingVolumeLiters: number; // ปริมาตรน้ำปุ๋ยที่ต้องการใช้งานจริง (L)
}

export interface StockSaltConcentration {
  materialId: string;
  nameTh: string;
  nameEn: string;
  chemicalFormula: string;
  weightGrams: Decimal;
  stockConcentrationGPerL: Decimal;
  maxSolubilityGPerL: number | null;
  solubilityStatus: 'safe' | 'near_limit' | 'exceeded' | 'unknown';
}

export interface StockCalculationResult {
  stockVolumeLiters: Decimal;
  dilutionRatio: Decimal;
  finalWorkingVolumeLiters: Decimal;
  stockNeededLiters: Decimal;
  stockNeededMl: Decimal;
  waterToAddLiters: Decimal;
  totalSaltGPerL: Decimal;
  salts: StockSaltConcentration[];
  stockNutrientMgPerL: Record<NutrientKey, Decimal>;
  dilutedNutrientMgPerL: Record<NutrientKey, Decimal>;
  unknownMaterials: { materialId: string; name: string; weightGrams: number }[];
  warnings: WarningMessage[];
}

export function calculateStockSolution(
  input: StockCalculatorInput,
  materialsMap: Map<string, Material>
): StockCalculationResult {
  const warnings: WarningMessage[] = [
    {
      severity: 'warning',
      code: 'NEVER_MIX_AB_STOCK',
      title: 'ข้อควรระวังความปลอดภัยทางเคมี (ห้ามผสม Stock A และ B โดยตรง)',
      detail: 'ห้ามนำสารละลายเข้มข้น Stock A และ Stock B มาเทผสมเข้าด้วยกันโดยตรง ต้องเจือจาง Stock A ลงในถังน้ำใช้งานและคนให้เข้ากันก่อน แล้วจึงค่อยเติม Stock B เพื่อป้องกันการตกตะกอนของแคลเซียมกับฟอสเฟตและซัลเฟต',
    },
    {
      severity: 'info',
      code: 'EC_NOT_SPECIFIC',
      title: 'ข้อกำหนดทางวิทยาศาสตร์เกี่ยวกับค่า EC',
      detail: 'ค่า EC แสดงเพียงผลรวมการนำไฟฟ้าของไอออนทั้งหมด ไม่สามารถใช้ค่า EC เพียงอย่างเดียวเพื่ออนุมานปริมาณธาตุอาหารแต่ละชนิด (เช่น N, P, K, Ca, Mg) ได้ ต้องอ้างอิงจากการคำนวณน้ำหนักสารและค่าวิเคราะห์ COA',
    },
  ];

  const stockVolL = new Decimal(Math.max(0.0001, input.stockVolumeLiters || 0));
  const dilutionRatio = new Decimal(Math.max(1, input.dilutionRatio || 1));
  const workingVolL = new Decimal(Math.max(0, input.finalWorkingVolumeLiters || 0));

  // Stock needed = Working Volume / Dilution Ratio (e.g. 1000 L at 1:200 = 5 L stock + 995 L water)
  const stockNeededLiters = workingVolL.div(dilutionRatio);
  const stockNeededMl = stockNeededLiters.mul(1000);
  const waterToAddLiters = Decimal.max(0, workingVolL.minus(stockNeededLiters));

  const sideAnalysis = calculateSideNutrients(input.items, materialsMap);
  warnings.push(...sideAnalysis.warnings);

  const salts: StockSaltConcentration[] = [];
  let totalSaltGPerL = new Decimal(0);

  for (const item of input.items) {
    const m = materialsMap.get(item.materialId);
    const w = new Decimal(item.weightGrams || 0);
    if (w.lte(0)) continue;
    const concGPerL = w.div(stockVolL);
    totalSaltGPerL = totalSaltGPerL.plus(concGPerL);

    let solubilityStatus: StockSaltConcentration['solubilityStatus'] = 'unknown';
    if (m?.maxSolubilityGPerL && m.maxSolubilityGPerL > 0) {
      const limit = new Decimal(m.maxSolubilityGPerL);
      if (concGPerL.gt(limit)) {
        solubilityStatus = 'exceeded';
        warnings.push({
          severity: 'error',
          code: `SOLUBILITY_EXCEEDED_${m.id}`,
          title: `เกินขีดจำกัดการละลาย: ${m.nameTh}`,
          detail: `ความเข้มข้นใน Stock คือ ${concGPerL.toFixed(2)} g/L ซึ่งสูงกว่าค่าการละลายอ้างอิง (${limit.toFixed(1)} g/L ที่ ~20°C) ควรเพิ่มปริมาตรน้ำทำ Stock หรือลดน้ำหนักสาร`,
        });
      } else if (concGPerL.gt(limit.mul('0.8'))) {
        solubilityStatus = 'near_limit';
        warnings.push({
          severity: 'warning',
          code: `SOLUBILITY_NEAR_${m.id}`,
          title: `ใกล้ขีดจำกัดการละลาย: ${m.nameTh}`,
          detail: `ความเข้มข้น ${concGPerL.toFixed(2)} g/L สูงกว่า 80% ของค่าการละลายอ้างอิง (${limit.toFixed(1)} g/L) อาจละลายช้าหรือตกผลึกเมื่ออุณหภูมิต่ำ`,
        });
      } else {
        solubilityStatus = 'safe';
      }
    }

    salts.push({
      materialId: item.materialId,
      nameTh: m?.nameTh || 'ไม่พบข้อมูล',
      nameEn: m?.nameEn || '',
      chemicalFormula: m?.chemicalFormula || '',
      weightGrams: w,
      stockConcentrationGPerL: concGPerL,
      maxSolubilityGPerL: m?.maxSolubilityGPerL ?? null,
      solubilityStatus,
    });
  }

  const stockNutrientMgPerL = emptyNutrientDecimals();
  const dilutedNutrientMgPerL = emptyNutrientDecimals();

  for (const key of ALL_NUTRIENT_KEYS) {
    // mg/L in Stock = (grams * 1000) / stockVolumeLiters
    const stockMgL = sideAnalysis.grams[key].mul(1000).div(stockVolL);
    stockNutrientMgPerL[key] = stockMgL;
    // mg/L after dilution = stockMgL / dilutionRatio
    dilutedNutrientMgPerL[key] = stockMgL.div(dilutionRatio);
  }

  return {
    stockVolumeLiters: stockVolL,
    dilutionRatio,
    finalWorkingVolumeLiters: workingVolL,
    stockNeededLiters,
    stockNeededMl,
    waterToAddLiters,
    totalSaltGPerL,
    salts,
    stockNutrientMgPerL,
    dilutedNutrientMgPerL,
    unknownMaterials: sideAnalysis.unknownMaterials,
    warnings,
  };
}

/**
 * Cost Analysis Engine (Deterministic Decimal)
 */
export interface FormulaCostResult {
  materialCostA: Decimal;
  materialCostB: Decimal;
  totalMaterialCost: Decimal;
  laborCost: Decimal;
  packagingCost: Decimal;
  otherCost: Decimal;
  totalCost: Decimal;
  totalWeightKg: Decimal;
  costPerKg: Decimal;
  itemCostsA: { materialId: string; nameTh: string; weightGrams: Decimal; pricePerKg: Decimal; cost: Decimal }[];
  itemCostsB: { materialId: string; nameTh: string; weightGrams: Decimal; pricePerKg: Decimal; cost: Decimal }[];
}

export function calculateFormulaCost(
  itemsA: FormulaItem[],
  itemsB: FormulaItem[],
  materialsMap: Map<string, Material>,
  extraCosts: { laborCost?: number; packagingCost?: number; otherCost?: number } = {}
): FormulaCostResult {
  const calcSide = (items: FormulaItem[]) => {
    let sideCost = new Decimal(0);
    let sideWeightG = new Decimal(0);
    const list = items.map((item) => {
      const m = materialsMap.get(item.materialId);
      const w = new Decimal(Math.max(0, item.weightGrams || 0));
      const price = new Decimal(Math.max(0, m?.pricePerKg || 0));
      const cost = w.div(1000).mul(price);
      sideCost = sideCost.plus(cost);
      sideWeightG = sideWeightG.plus(w);
      return {
        materialId: item.materialId,
        nameTh: m?.nameTh || 'ไม่พบข้อมูล',
        weightGrams: w,
        pricePerKg: price,
        cost,
      };
    });
    return { sideCost, sideWeightG, list };
  };

  const a = calcSide(itemsA);
  const b = calcSide(itemsB);
  const totalMaterialCost = a.sideCost.plus(b.sideCost);
  const laborCost = new Decimal(Math.max(0, extraCosts.laborCost || 0));
  const packagingCost = new Decimal(Math.max(0, extraCosts.packagingCost || 0));
  const otherCost = new Decimal(Math.max(0, extraCosts.otherCost || 0));
  const totalCost = totalMaterialCost.plus(laborCost).plus(packagingCost).plus(otherCost);
  const totalWeightKg = a.sideWeightG.plus(b.sideWeightG).div(1000);
  const costPerKg = totalWeightKg.gt(0) ? totalCost.div(totalWeightKg) : new Decimal(0);

  return {
    materialCostA: a.sideCost,
    materialCostB: b.sideCost,
    totalMaterialCost,
    laborCost,
    packagingCost,
    otherCost,
    totalCost,
    totalWeightKg,
    costPerKg,
    itemCostsA: a.list,
    itemCostsB: b.list,
  };
}
