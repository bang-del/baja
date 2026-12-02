import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cloud,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  LogIn,
  LogOut,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { useLab } from '../context/LabContext';
import type { WeightUnit } from '../types/models';
import { firebaseConfigInfo, isFirebaseConfigured } from '../services/firebase';
import type { LabDataset } from '../services/demoData';
import { ConfirmDialog } from '../components/UiPrimitives';
import { downloadJsonBackup } from '../utils/exportUtils';

export const SettingsPage: React.FC = () => {
  const {
    settings,
    updateSettings,
    materials,
    formulas,
    formulaVersions,
    productions,
    transactions,
    suppliers,
    priceHistory,
    financialRecords,
    mode,
    firebaseConnected,
    authError,
    clearAuthError,
    user,
    signIn,
    signOut,
    migrateDemoToFirebase,
    importFullDataset,
    clearAllData,
    pushToast,
  } = useLab();

  const [systemName, setSystemName] = useState(settings.systemName);
  const [currency, setCurrency] = useState(settings.currency);
  const [defaultUnit, setDefaultUnit] = useState<WeightUnit>(settings.defaultUnit);
  const [decimalPlaces, setDecimalPlaces] = useState(settings.decimalPlaces);
  const [lowStockThresholdGrams, setLowStockThresholdGrams] = useState(
    settings.lowStockThresholdGrams
  );
  const [saving, setSaving] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);

  const currentDomain = typeof window !== 'undefined' ? window.location.hostname : '';
  const handleCopyDomain = async () => {
    if (!currentDomain || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(currentDomain);
      setCopiedDomain(true);
      pushToast({ type: 'success', title: `คัดลอกโดเมน ${currentDomain} แล้ว` });
      window.setTimeout(() => setCopiedDomain(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateSettings({
        systemName: systemName.trim() || 'AB Fertilizer Lab',
        currency: currency.trim() || 'THB',
        defaultUnit,
        decimalPlaces: Math.min(4, Math.max(0, Number(decimalPlaces) || 2)),
        lowStockThresholdGrams: Math.max(0, Number(lowStockThresholdGrams) || 0),
      });
      pushToast({ type: 'success', title: 'บันทึกการตั้งค่าระบบเรียบร้อยแล้ว' });
    } finally {
      setSaving(false);
    }
  };

  const handleMigrate = async () => {
    setMigrating(true);
    try {
      await migrateDemoToFirebase();
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'ย้ายข้อมูลไม่สำเร็จ',
        detail: err instanceof Error ? err.message : '',
      });
    } finally {
      setMigrating(false);
    }
  };

  const handleExportBackup = () => {
    const payload: LabDataset = {
      materials,
      formulas,
      formulaVersions,
      productions,
      transactions,
      suppliers,
      priceHistory,
      financialRecords,
      settings,
    };
    downloadJsonBackup(
      `AB_Fertilizer_Lab_Backup_${new Date().toISOString().slice(0, 10)}.json`,
      payload
    );
    pushToast({ type: 'success', title: 'ส่งออกไฟล์สำรองข้อมูล JSON สำเร็จ' });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<LabDataset>;
      if (!Array.isArray(parsed.materials) || !Array.isArray(parsed.formulas)) {
        throw new Error('โครงสร้างไฟล์ JSON ไม่ถูกต้อง (ไม่พบ materials หรือ formulas)');
      }
      await importFullDataset({
        materials: parsed.materials,
        formulas: parsed.formulas,
        formulaVersions: Array.isArray(parsed.formulaVersions) ? parsed.formulaVersions : [],
        productions: Array.isArray(parsed.productions) ? parsed.productions : [],
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
        priceHistory: Array.isArray(parsed.priceHistory) ? parsed.priceHistory : [],
        financialRecords: Array.isArray(parsed.financialRecords) ? parsed.financialRecords : [],
        settings: parsed.settings ? { ...settings, ...parsed.settings } : settings,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'นำเข้าข้อมูลไม่สำเร็จ',
        detail: err instanceof Error ? err.message : 'ไฟล์ไม่ถูกต้อง',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#102423] dark:text-[#EEF4F3]">
          ตั้งค่าระบบและฐานข้อมูล (Settings)
        </h1>
        <p className="text-sm text-[#536968] dark:text-[#97AEAC] mt-1">
          ตั้งค่าหน่วยวัด ความแม่นยำทศนิยม การเชื่อมต่อ Firebase Firestore และการสำรอง/ย้ายข้อมูล
        </p>
      </div>

      {/* General Settings Form */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-6 space-y-5"
      >
        <h2 className="text-base font-semibold">ตั้งค่าทั่วไปของห้องปฏิบัติการ</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">ชื่อระบบ</label>
            <input
              type="text"
              value={systemName}
              onChange={(e) => setSystemName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">สกุลเงิน</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            >
              <option value="THB">THB (บาท ฿)</option>
              <option value="USD">USD ($)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">หน่วยน้ำหนักเริ่มต้น</label>
            <select
              value={defaultUnit}
              onChange={(e) => setDefaultUnit(e.target.value as WeightUnit)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            >
              <option value="g">กรัม (g)</option>
              <option value="kg">กิโลกรัม (kg)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">จำนวนตำแหน่งทศนิยม (0–4)</label>
            <input
              type="number"
              min="0"
              max="4"
              value={decimalPlaces}
              onChange={(e) => setDecimalPlaces(Number(e.target.value) || 0)}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">ค่าแจ้งเตือนสต็อกเริ่มต้น (กรัม g)</label>
            <input
              type="number"
              min="0"
              step="100"
              value={lowStockThresholdGrams}
              onChange={(e) => setLowStockThresholdGrams(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#C9D6D5] dark:border-white/15 bg-white/85 dark:bg-[#132423]/85"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}</span>
          </button>
        </div>
      </form>

      {/* Firebase Configuration & Demo-to-Firebase Migration */}
      <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Cloud className="w-4 h-4 text-[#144340] dark:text-[#9FD1CC]" />
              <span>การเชื่อมต่อ Firebase Firestore และการย้ายข้อมูล</span>
            </h2>
            <p className="text-xs text-[#536968] dark:text-[#97AEAC] mt-1">
              ระบบตั้งค่าฐานข้อมูล Firestore พร้อมกฎความปลอดภัยระดับเจ้าของบัญชี (Single-User Authenticated Rules) ไว้เรียบร้อยแล้ว
            </p>
          </div>
          <span className="text-xs font-mono text-[#144340] dark:text-[#9FD1CC] whitespace-nowrap">
            {mode === 'firebase' ? 'โหมด: Firebase Live' : 'โหมด: Demo (Local)'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-[#E5ECEB]/80 dark:bg-[#132423]/80 p-4 rounded-2xl border border-[#D4DFDE] dark:border-white/10 font-mono">
          <div>
            <p className="font-sans text-[#536968] dark:text-[#97AEAC]">Project ID</p>
            <p className="mt-0.5 truncate">{firebaseConfigInfo.projectId || 'ยังไม่ตั้งค่า'}</p>
          </div>
          <div>
            <p className="font-sans text-[#536968] dark:text-[#97AEAC]">Firestore Database</p>
            <p className="mt-0.5 truncate">{firebaseConfigInfo.firestoreDatabaseId}</p>
          </div>
          <div>
            <p className="font-sans text-[#536968] dark:text-[#97AEAC]">สถานะการเชื่อมต่อ</p>
            <p className="mt-0.5">
              {isFirebaseConfigured
                ? firebaseConnected
                  ? 'พร้อมเชื่อมต่อ Firestore'
                  : 'กำลังตรวจสอบการเชื่อมต่อ'
                : 'ไม่ได้ตั้งค่า'}
            </p>
          </div>
        </div>

        {authError && (
          <div className="rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50/90 dark:bg-amber-950/35 p-4 space-y-2.5 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div>
                  <p className="font-semibold">{authError.title}</p>
                  <p className="mt-0.5 text-amber-800 dark:text-amber-300/90">{authError.detail}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={clearAuthError}
                className="text-[11px] text-amber-700 dark:text-amber-300 hover:underline shrink-0"
              >
                ปิด
              </button>
            </div>
            {authError.code === 'auth/unauthorized-domain' && currentDomain && (
              <div className="pt-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#132423] border border-amber-200 dark:border-amber-800 font-mono text-[11px] text-[#102423] dark:text-[#EEF4F3]">
                    {currentDomain}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyDomain()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-900 text-white dark:bg-amber-200 dark:text-amber-950 font-semibold hover:opacity-90"
                  >
                    {copiedDomain ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedDomain ? 'คัดลอกแล้ว' : 'คัดลอกโดเมน'}</span>
                  </button>
                  {firebaseConfigInfo.projectId && (
                    <a
                      href={`https://console.firebase.google.com/project/${firebaseConfigInfo.projectId}/authentication/settings`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-400 dark:border-amber-700 text-amber-900 dark:text-amber-200 font-medium hover:bg-amber-100/70 dark:hover:bg-amber-900/30"
                    >
                      <span>เปิด Firebase Authorized Domains</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-2.5">
            {mode === 'firebase' && user ? (
              <>
                <button
                  type="button"
                  disabled={migrating}
                  onClick={() => void handleMigrate()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] disabled:opacity-50"
                >
                  <CloudUpload className="w-4 h-4" />
                  <span>
                    {migrating
                      ? 'กำลังย้ายข้อมูลไปยัง Firebase...'
                      : 'ย้ายข้อมูลจาก Demo Mode ขึ้น Firebase (ไม่ซ้ำซ้อน)'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>ออกจากระบบ ({user.email})</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={!isFirebaseConfigured}
                onClick={() => void signIn()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] disabled:opacity-50"
              >
                <LogIn className="w-4 h-4" />
                <span>เข้าสู่ระบบด้วย Google เพื่อเริ่มใช้ Firebase Firestore</span>
              </button>
            )}
          </div>

          {currentDomain && mode !== 'firebase' && !authError && (
            <button
              type="button"
              onClick={() => void handleCopyDomain()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-mono rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/70 dark:bg-white/5 text-[#536968] dark:text-[#97AEAC] hover:text-[#102423] dark:hover:text-white"
              title="คัดลอกโดเมนนี้ไปเพิ่มใน Firebase Authorized Domains หากใช้งานบนเว็บจริง"
            >
              {copiedDomain ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
              <span>โดเมน: {currentDomain}</span>
            </button>
          )}
        </div>
      </div>

      {/* Backup, Import & Reset */}
      <div className="bg-white/75 dark:bg-[#192D2C]/82 backdrop-blur-xl border border-white/85 dark:border-white/12 shadow-[0_10px_28px_-12px_rgba(16,38,37,0.09)] rounded-[28px] p-6 space-y-4">
        <h2 className="text-base font-semibold">สำรองข้อมูล นำเข้า และส่งออก (Backup & Restore)</h2>
        <p className="text-xs text-[#536968] dark:text-[#97AEAC]">
          ส่งออกข้อมูลทั้งหมด (วัตถุดิบ สูตร เวอร์ชัน การผลิต สต็อก ผู้จำหน่าย และประวัติราคา) เป็นไฟล์ JSON หรือนำเข้ากลับเข้าสู่ระบบ
        </p>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20"
          >
            <Download className="w-4 h-4" />
            <span>สำรองข้อมูลทั้งหมด (JSON)</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20"
          >
            <Upload className="w-4 h-4" />
            <span>นำเข้าไฟล์สำรอง (JSON)</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />

          <button
            type="button"
            disabled={clearing}
            onClick={() => setConfirmClearAll(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-full border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-red-700 dark:text-red-400 hover:bg-red-100/80 dark:hover:bg-red-950/50 disabled:opacity-50"
          >
            <Trash2 className="w-4 h-4" />
            <span>{clearing ? 'กำลังลบข้อมูลทั้งหมด...' : 'ลบข้อมูลทั้งหมด'}</span>
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmClearAll}
        title="ยืนยันการลบข้อมูลทั้งหมด"
        description={`การลบข้อมูลทั้งหมดจะล้างข้อมูลวัตถุดิบ สูตรปุ๋ย เวอร์ชัน การผลิต ประวัติสต็อก ผู้จำหน่าย ประวัติราคา และรายรับ-รายจ่ายทั้งหมด${
          mode === 'firebase' ? ' (ทั้งในระบบและบนฐานข้อมูล Firebase Firestore)' : ' (ในเครื่อง)'
        } ออกอย่างถาวรโดยคงการตั้งค่าระบบไว้\n\nหากต้องการเก็บข้อมูลเดิมไว้ แนะนำให้กด "สำรองข้อมูลทั้งหมด (JSON)" ก่อน`}
        confirmLabel={clearing ? 'กำลังลบ...' : 'ยืนยันลบข้อมูลทั้งหมด'}
        danger
        onCancel={() => setConfirmClearAll(false)}
        onConfirm={async () => {
          setClearing(true);
          try {
            await clearAllData();
            setConfirmClearAll(false);
          } catch (err) {
            pushToast({
              type: 'error',
              title: 'ลบข้อมูลไม่สำเร็จ',
              detail: err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการลบข้อมูล',
            });
          } finally {
            setClearing(false);
          }
        }}
      />
    </div>
  );
};
