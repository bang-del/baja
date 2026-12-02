export type WeightUnit = 'g' | 'kg';

export type MaterialCategory =
  | 'macronutrient'
  | 'secondary'
  | 'micronutrient'
  | 'chelate_mix'
  | 'acid_base'
  | 'other';

export type NutrientBasis = 'elemental' | 'oxide' | 'mixed';

export type CompatibilityGroup =
  | 'calcium'
  | 'phosphate'
  | 'sulfate'
  | 'nitrate'
  | 'chelate'
  | 'micro'
  | 'other';

export type PurchaseUnit = 'kg' | 'g' | 'bag_25kg' | 'bag_1kg';

export type NutrientKey =
  | 'totalN'
  | 'nitrateN'
  | 'ammoniumN'
  | 'P'
  | 'P2O5'
  | 'K'
  | 'K2O'
  | 'Ca'
  | 'Mg'
  | 'S'
  | 'Fe'
  | 'Mn'
  | 'Zn'
  | 'B'
  | 'Cu'
  | 'Mo';

export type NutrientProfile = Partial<Record<NutrientKey, number | null>>;

export interface Material {
  id: string;
  ownerId: string;
  nameTh: string;
  nameEn: string;
  chemicalFormula: string;
  category: MaterialCategory;
  grade: string;
  purityPercent: number | null;
  nutrientBasis: NutrientBasis;
  nutrients: NutrientProfile;
  nutrientsAdjustedForPurity: boolean;
  nutrientSource: string;
  pricePerKg: number;
  sellingPricePerKg?: number | null;
  purchaseUnit: PurchaseUnit;
  stockGrams: number;
  minStockGrams: number;
  supplierId: string;
  supplierName: string;
  expiryDate: string;
  compatibilityGroup: CompatibilityGroup;
  maxSolubilityGPerL: number | null;
  notes: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FormulaItem {
  id: string;
  materialId: string;
  weightGrams: number;
}

export type FormulaStatus = 'draft' | 'active' | 'archived';

export interface Formula {
  id: string;
  ownerId: string;
  code: string;
  name: string;
  description: string;
  notes: string;
  status: FormulaStatus;
  currentVersion: number;
  itemsA: FormulaItem[];
  itemsB: FormulaItem[];
  defaultLaborCost: number;
  defaultPackagingCost: number;
  defaultOtherCost: number;
  sellingPricePerSet?: number | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FormulaVersionItemSnapshot {
  materialId: string;
  nameTh: string;
  nameEn: string;
  grade: string;
  chemicalFormula: string;
  weightGrams: number;
  pricePerKgSnapshot: number;
  nutrientsSnapshot: NutrientProfile;
  nutrientsAdjustedForPurity: boolean;
  purityPercent: number | null;
  nutrientSource: string;
}

export interface FormulaVersion {
  id: string;
  ownerId: string;
  formulaId: string;
  formulaCode: string;
  formulaName: string;
  versionNumber: number;
  changeNote: string;
  itemsA: FormulaVersionItemSnapshot[];
  itemsB: FormulaVersionItemSnapshot[];
  totalWeightAGrams: number;
  totalWeightBGrams: number;
  estimatedMaterialCost: number;
  createdAt: string;
}

export type ProductionStatus = 'planned' | 'weighing' | 'completed' | 'cancelled';

export interface ProductionItemSnapshot {
  materialId: string;
  nameTh: string;
  nameEn: string;
  grade: string;
  chemicalFormula: string;
  plannedGrams: number;
  actualGrams: number;
  unitPricePerKgSnapshot: number;
  costSnapshot: number;
}

export interface ProductionBatch {
  id: string;
  ownerId: string;
  batchNumber: string;
  productionDate: string;
  formulaId: string;
  formulaCode: string;
  formulaName: string;
  formulaVersion: number;
  plannedWeightAGrams: number;
  plannedWeightBGrams: number;
  actualWeightAGrams: number;
  actualWeightBGrams: number;
  scaleFactorA: number;
  scaleFactorB: number;
  itemsA: ProductionItemSnapshot[];
  itemsB: ProductionItemSnapshot[];
  materialCostA: number;
  materialCostB: number;
  laborCost: number;
  packagingCost: number;
  otherCost: number;
  totalCost: number;
  costPerKg: number;
  producerName: string;
  notes: string;
  status: ProductionStatus;
  stockDeducted: boolean;
  createdAt: string;
  updatedAt: string;
}

export type InventoryTransactionType = 'in' | 'out' | 'adjust' | 'production';

export interface InventoryTransaction {
  id: string;
  ownerId: string;
  materialId: string;
  materialName: string;
  type: InventoryTransactionType;
  quantityGrams: number;
  balanceBeforeGrams: number;
  balanceAfterGrams: number;
  unitCostPerKg: number;
  referenceId: string;
  notes: string;
  createdAt: string;
}

export interface Supplier {
  id: string;
  ownerId: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface PriceHistory {
  id: string;
  ownerId: string;
  materialId: string;
  materialName: string;
  oldPricePerKg: number;
  newPricePerKg: number;
  effectiveDate: string;
  notes: string;
  createdAt: string;
}

export interface AppSettings {
  id: string;
  ownerId: string;
  systemName: string;
  currency: string;
  defaultUnit: WeightUnit;
  decimalPlaces: number;
  lowStockThresholdGrams: number;
  darkMode: boolean;
  updatedAt: string;
}

export type FinancialRecordType = 'income' | 'expense';

export type FinancialCategory =
  | 'fertilizer_sale'
  | 'stock_purchase'
  | 'production_cost'
  | 'other_income'
  | 'other_expense';

export type PaymentMethod = 'cash' | 'transfer' | 'credit' | 'other';

export interface FinancialRecord {
  id: string;
  ownerId: string;
  type: FinancialRecordType;
  category: FinancialCategory;
  title: string;
  transactionDate: string;
  amount: number;
  quantity: number;
  quantityUnit: string;
  unitPrice: number;
  materialId: string;
  materialName: string;
  formulaId: string;
  formulaName: string;
  counterparty: string;
  paymentMethod: PaymentMethod;
  referenceNo: string;
  stockSynced: boolean;
  notes: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ModuleRoute =
  | 'dashboard'
  | 'formula-lab'
  | 'nutrient-analysis'
  | 'formula-scaling'
  | 'stock-calculator'
  | 'inventory'
  | 'production'
  | 'finance'
  | 'cost-analysis'
  | 'history-reports'
  | 'settings';

export interface WarningMessage {
  severity: 'error' | 'warning' | 'info';
  code: string;
  title: string;
  detail: string;
}
