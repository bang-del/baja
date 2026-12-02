import { describe, expect, it } from 'vitest';
import type { FormulaItem, Material } from '../types/models';
import {
  calculateFormulaCost,
  calculateFormulaNutrients,
  calculateStockSolution,
  checkABCompatibility,
  CONVERSION_FACTORS,
  resolveMaterialNutrients,
  scaleFormula,
} from './calculations';

function makeMaterial(overrides: Partial<Material>): Material {
  return {
    id: 'mat_1',
    ownerId: 'demo',
    nameTh: 'ทดสอบ',
    nameEn: 'Test Material',
    chemicalFormula: 'TEST',
    category: 'macronutrient',
    grade: 'Hydroponic Grade',
    purityPercent: 99,
    nutrientBasis: 'elemental',
    nutrients: {},
    nutrientsAdjustedForPurity: true,
    nutrientSource: 'COA ทดสอบ',
    pricePerKg: 100,
    purchaseUnit: 'kg',
    stockGrams: 25000,
    minStockGrams: 5000,
    supplierId: '',
    supplierName: '',
    expiryDate: '',
    compatibilityGroup: 'other',
    maxSolubilityGPerL: 250,
    notes: '',
    isDemo: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('AB Fertilizer Lab — Deterministic Calculation Engine', () => {
  it('converts P2O5 to P and K2O to K using exact standard factors without double counting', () => {
    const mkp = makeMaterial({
      id: 'mkp',
      nameTh: 'โมโนโพแทสเซียมฟอสเฟต (MKP)',
      nameEn: 'MKP',
      nutrientBasis: 'oxide',
      nutrients: { P2O5: 52, K2O: 34 },
      nutrientsAdjustedForPurity: true,
    });

    const resolved = resolveMaterialNutrients(mkp);
    expect(resolved.hasAnyVerifiedData).toBe(true);
    expect(resolved.effectivePercent.P2O5?.toNumber()).toBeCloseTo(52, 6);
    expect(resolved.effectivePercent.P?.toNumber()).toBeCloseTo(52 * 0.4364, 6);
    expect(resolved.effectivePercent.K2O?.toNumber()).toBeCloseTo(34, 6);
    expect(resolved.effectivePercent.K?.toNumber()).toBeCloseTo(34 * 0.8301, 6);
    expect(CONVERSION_FACTORS.P_TO_P2O5.toNumber()).toBe(2.291);
    expect(CONVERSION_FACTORS.K_TO_K2O.toNumber()).toBe(1.2046);
  });

  it('does NOT double-multiply purity when nutrientsAdjustedForPurity is true, and DOES adjust when false', () => {
    const adjusted = makeMaterial({
      id: 'adj',
      purityPercent: 90,
      nutrientsAdjustedForPurity: true,
      nutrients: { Ca: 19 },
    });
    const pureBasis = makeMaterial({
      id: 'pure',
      purityPercent: 90,
      nutrientsAdjustedForPurity: false,
      nutrients: { Ca: 19 },
    });

    expect(resolveMaterialNutrients(adjusted).effectivePercent.Ca?.toNumber()).toBeCloseTo(19, 6);
    expect(resolveMaterialNutrients(pureBasis).effectivePercent.Ca?.toNumber()).toBeCloseTo(17.1, 6);
  });

  it('separates Total N, Nitrate-N, and Ammonium-N accurately', () => {
    const calNit = makeMaterial({
      id: 'cn',
      nameTh: 'แคลเซียมไนเตรต',
      nutrients: { nitrateN: 14.4, ammoniumN: 1.1, Ca: 19 },
    });
    const resolved = resolveMaterialNutrients(calNit);
    expect(resolved.effectivePercent.nitrateN?.toNumber()).toBeCloseTo(14.4, 6);
    expect(resolved.effectivePercent.ammoniumN?.toNumber()).toBeCloseTo(1.1, 6);
    expect(resolved.effectivePercent.totalN?.toNumber()).toBeCloseTo(15.5, 6);
  });

  it('flags materials with unknown nutrient data instead of fabricating numbers', () => {
    const unknownMix = makeMaterial({
      id: 'mix_edta',
      nameTh: 'มิกซ์ อีดีทีเอ',
      nameEn: 'Mix EDTA',
      nutrients: {},
      nutrientSource: '',
    });
    const map = new Map([[unknownMix.id, unknownMix]]);
    const analysis = calculateFormulaNutrients(
      [],
      [{ id: 'i1', materialId: 'mix_edta', weightGrams: 100 }],
      map
    );

    expect(analysis.sideB.unknownMaterials).toHaveLength(1);
    expect(analysis.sideB.grams.Fe.toNumber()).toBe(0);
    expect(analysis.warnings.some((w) => w.code === 'UNKNOWN_NUTRIENTS')).toBe(true);
  });

  it('detects Ca + Phosphate and Ca + Sulfate precipitation risks inside the same tank', () => {
    const cn = makeMaterial({ id: 'cn', compatibilityGroup: 'calcium', nutrients: { Ca: 19 } });
    const mkp = makeMaterial({ id: 'mkp', compatibilityGroup: 'phosphate', nutrients: { P2O5: 52 } });
    const mgso4 = makeMaterial({ id: 'mg', compatibilityGroup: 'sulfate', nutrients: { Mg: 9.8, S: 13 } });
    const map = new Map([
      [cn.id, cn],
      [mkp.id, mkp],
      [mgso4.id, mgso4],
    ]);

    const warnings = checkABCompatibility(
      [
        { id: '1', materialId: 'cn', weightGrams: 1000 },
        { id: '2', materialId: 'mkp', weightGrams: 500 },
        { id: '3', materialId: 'mg', weightGrams: 500 },
      ],
      [],
      map
    );

    expect(warnings.some((w) => w.code === 'CA_PO4_PRECIPITATION_A')).toBe(true);
    expect(warnings.some((w) => w.code === 'CA_SO4_PRECIPITATION_A')).toBe(true);
  });

  it('scales formulas using exact Decimal math with no intermediate rounding', () => {
    const cn = makeMaterial({ id: 'cn', pricePerKg: 45, stockGrams: 50000 });
    const kno3 = makeMaterial({ id: 'kno3', pricePerKg: 75, stockGrams: 50000 });
    const mkp = makeMaterial({ id: 'mkp', pricePerKg: 110, stockGrams: 50000 });
    const map = new Map([
      [cn.id, cn],
      [kno3.id, kno3],
      [mkp.id, mkp],
    ]);

    // Original A = 15 kg (10 kg CN + 5 kg KNO3), Target A = 25 kg
    // Original B = 15 kg (15 kg MKP), Target B = 25 kg
    const itemsA: FormulaItem[] = [
      { id: 'a1', materialId: 'cn', weightGrams: 10000 },
      { id: 'a2', materialId: 'kno3', weightGrams: 5000 },
    ];
    const itemsB: FormulaItem[] = [{ id: 'b1', materialId: 'mkp', weightGrams: 15000 }];

    const scaled = scaleFormula(itemsA, itemsB, 25000, 25000, map);
    expect(scaled.scaleFactorA.toNumber()).toBeCloseTo(25 / 15, 10);
    // Sum of scaled items A must equal 25000 g exactly (no premature rounding drift!)
    const sumScaledA = scaled.itemsA.reduce((acc, i) => acc + i.scaledGrams.toNumber(), 0);
    expect(sumScaledA).toBeCloseTo(25000, 8);
    expect(scaled.itemsB[0].scaledGrams.toNumber()).toBeCloseTo(25000, 8);
  });

  it('calculates Stock Solution g/L, mg/L, dilution volumes, and solubility warnings', () => {
    const cn = makeMaterial({
      id: 'cn',
      nameTh: 'แคลเซียมไนเตรต',
      nutrients: { nitrateN: 14.4, ammoniumN: 1.1, Ca: 19 },
      maxSolubilityGPerL: 1200,
    });
    const map = new Map([[cn.id, cn]]);

    // 1000g CN in 10 L stock => 100 g/L stock => Ca in stock = 190g / 10L = 19,000 mg/L
    // Diluted 1:100 for 1000 L working tank => needs 10 L stock + 990 L water, diluted Ca = 190 mg/L
    const res = calculateStockSolution(
      {
        side: 'A',
        items: [{ id: 'a1', materialId: 'cn', weightGrams: 1000 }],
        stockVolumeLiters: 10,
        dilutionRatio: 100,
        finalWorkingVolumeLiters: 1000,
      },
      map
    );

    expect(res.salts[0].stockConcentrationGPerL.toNumber()).toBeCloseTo(100, 6);
    expect(res.stockNutrientMgPerL.Ca.toNumber()).toBeCloseTo(19000, 6);
    expect(res.dilutedNutrientMgPerL.Ca.toNumber()).toBeCloseTo(190, 6);
    expect(res.stockNeededLiters.toNumber()).toBeCloseTo(10, 6);
    expect(res.waterToAddLiters.toNumber()).toBeCloseTo(990, 6);
    expect(res.warnings.some((w) => w.code === 'NEVER_MIX_AB_STOCK')).toBe(true);
    expect(res.warnings.some((w) => w.code === 'EC_NOT_SPECIFIC')).toBe(true);
  });

  it('calculates exact production costs and cost per kg', () => {
    const m1 = makeMaterial({ id: 'm1', pricePerKg: 50 });
    const m2 = makeMaterial({ id: 'm2', pricePerKg: 100 });
    const map = new Map([
      [m1.id, m1],
      [m2.id, m2],
    ]);

    const cost = calculateFormulaCost(
      [{ id: '1', materialId: 'm1', weightGrams: 2000 }], // 2 kg * 50 = 100 THB
      [{ id: '2', materialId: 'm2', weightGrams: 3000 }], // 3 kg * 100 = 300 THB
      map,
      { laborCost: 50, packagingCost: 30, otherCost: 20 } // extra = 100 THB
    );

    expect(cost.materialCostA.toNumber()).toBeCloseTo(100, 6);
    expect(cost.materialCostB.toNumber()).toBeCloseTo(300, 6);
    expect(cost.totalCost.toNumber()).toBeCloseTo(500, 6);
    expect(cost.totalWeightKg.toNumber()).toBeCloseTo(5, 6);
    expect(cost.costPerKg.toNumber()).toBeCloseTo(100, 6);
  });
});
