import Decimal from 'decimal.js';
import type { WeightUnit } from '../types/models';

export function formatNumber(value: number | Decimal | null | undefined, decimals = 2): string {
  if (value === null || value === undefined) return '—';
  const num = value instanceof Decimal ? value.toNumber() : value;
  if (!Number.isFinite(num)) return '—';
  return new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
}

export function formatWeight(
  grams: number | Decimal,
  unit: WeightUnit,
  decimals = 2
): string {
  const d = grams instanceof Decimal ? grams : new Decimal(grams || 0);
  if (unit === 'kg') {
    const kg = d.div(1000);
    return `${formatNumber(kg, Math.max(decimals, 3))} kg`;
  }
  return `${formatNumber(d, decimals)} g`;
}

export function formatCurrency(amount: number | Decimal, currency = 'THB'): string {
  const num = amount instanceof Decimal ? amount.toNumber() : amount;
  if (!Number.isFinite(num)) return '—';
  const formatted = new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
  return currency === 'THB' ? `฿${formatted}` : `${formatted} ${currency}`;
}

export function formatDateDDMMYYYY(isoOrDate: string | Date | null | undefined): string {
  if (!isoOrDate) return '—';
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return '—';
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatDateTimeDDMMYYYY(isoOrDate: string | Date | null | undefined): string {
  if (!isoOrDate) return '—';
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return '—';
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${formatDateDDMMYYYY(date)} ${hh}:${min}`;
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`;
}

export function generateBatchNumber(existingCount: number): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const seq = String(existingCount + 1).padStart(3, '0');
  return `BATCH-${y}${m}${d}-${seq}`;
}
