import React, { useState } from 'react';
import {
  BarChart3,
  Beaker,
  Boxes,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  Factory,
  FileText,
  FlaskConical,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Scale,
  Settings,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import type { ModuleRoute } from '../types/models';
import { useLab } from '../context/LabContext';
import { isFirebaseConfigured } from '../services/firebase';

export const NAV_ITEMS: {
  id: ModuleRoute;
  labelTh: string;
  shortTh: string;
  labelEn: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', labelTh: 'แดชบอร์ด', shortTh: 'หน้าหลัก', labelEn: 'Dashboard', icon: LayoutDashboard },
  { id: 'formula-lab', labelTh: 'ห้องปรุงสูตร A/B', shortTh: 'ปรุงสูตร', labelEn: 'Formula Lab', icon: FlaskConical },
  { id: 'nutrient-analysis', labelTh: 'วิเคราะห์ธาตุอาหาร', shortTh: 'ธาตุอาหาร', labelEn: 'Nutrient Analysis', icon: Beaker },
  { id: 'formula-scaling', labelTh: 'ขยาย-ย่อสูตร', shortTh: 'ขยายสูตร', labelEn: 'Formula Scaling', icon: Scale },
  { id: 'stock-calculator', labelTh: 'คำนวณ Stock', shortTh: 'Stock', labelEn: 'Stock Calculator', icon: Calculator },
  { id: 'inventory', labelTh: 'คลังวัตถุดิบ', shortTh: 'คลังสาร', labelEn: 'Inventory', icon: Boxes },
  { id: 'production', labelTh: 'บันทึกการผลิต', shortTh: 'ผลิตจริง', labelEn: 'Production', icon: Factory },
  { id: 'finance', labelTh: 'รายรับ-รายจ่าย', shortTh: 'การเงิน', labelEn: 'Finance & Sales', icon: Wallet },
  { id: 'cost-analysis', labelTh: 'วิเคราะห์ต้นทุน', shortTh: 'ต้นทุน', labelEn: 'Cost Analysis', icon: BarChart3 },
  { id: 'history-reports', labelTh: 'ประวัติและรายงาน', shortTh: 'รายงาน', labelEn: 'History & Reports', icon: FileText },
  { id: 'settings', labelTh: 'ตั้งค่าระบบ', shortTh: 'ตั้งค่า', labelEn: 'Settings', icon: Settings },
];

const MOBILE_DOCK_ROUTES: ModuleRoute[] = ['dashboard', 'formula-lab', 'inventory', 'finance'];

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    activeRoute,
    setActiveRoute,
    settings,
    unit,
    setUnit,
    toggleDarkMode,
    mode,
    authError,
    user,
    signIn,
    signOut,
    materials,
  } = useLab();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const currentNav = NAV_ITEMS.find((n) => n.id === activeRoute) || NAV_ITEMS[0];
  const lowStockCount = materials.filter((m) => m.stockGrams <= m.minStockGrams).length;

  const renderSidebarContent = (isMobile: boolean) => (
    <div
      className={`flex flex-col h-full glass-surface ${
        isMobile ? 'rounded-r-[28px] border-l-0' : 'rounded-[30px]'
      }`}
    >
      {/* Brand Area */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-[#D8E3E2]/80 dark:border-white/10 shrink-0">
        <button
          type="button"
          onClick={() => {
            setActiveRoute('dashboard');
            setMobileOpen(false);
          }}
          className="flex items-center gap-2.5 min-w-0 text-left group"
        >
          <img
            src="/src/assets/images/ab_lab_logo_1796201096702.jpg"
            alt={settings.systemName || 'AB Fertilizer Lab'}
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-xl object-cover shrink-0 transition-transform group-hover:scale-105 shadow-sm ring-1 ring-[#142B1E]/15 dark:ring-[#CBE4AE]/30"
          />
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <span className="font-display font-bold text-[15px] tracking-tight text-[#102423] dark:text-[#EEF4F3] block truncate leading-tight">
                {settings.systemName || 'AB Fertilizer Lab'}
              </span>
              <span className="text-[10px] font-medium tracking-wider uppercase text-[#4B6353] dark:text-[#9CB7A3] block truncate mt-0.5">
                Precision Hydro Lab
              </span>
            </div>
          )}
        </button>

        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="ปิดเมนู"
            className="w-8 h-8 rounded-full flex items-center justify-center bg-white/80 dark:bg-white/10 border border-[#D4DFDE] dark:border-white/15 text-[#465E5C] dark:text-[#B8CECC] hover:bg-white dark:hover:bg-white/20"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'ขยายแถบเมนู' : 'ย่อแถบเมนู'}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-white/70 dark:bg-white/10 border border-[#D4DFDE] dark:border-white/15 text-[#465E5C] dark:text-[#B8CECC] hover:bg-white dark:hover:bg-white/20 transition-colors"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Capsule Pill Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1.5" aria-label="เมนูหลัก">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveRoute(item.id);
                setMobileOpen(false);
              }}
              title={collapsed && !isMobile ? `${item.labelTh} (${item.labelEn})` : undefined}
              className={`w-full flex items-center gap-2.5 p-1.5 pr-3 rounded-full text-sm transition-all whitespace-nowrap ${
                active
                  ? 'bg-[#142B1E] text-white dark:bg-[#C3DDA4] dark:text-[#0F2116] font-semibold shadow-[0_6px_18px_-6px_rgba(16,38,24,0.45)]'
                  : 'text-[#314A3B] dark:text-[#B4CBB9] hover:bg-white/75 dark:hover:bg-white/10 hover:text-[#102419] dark:hover:text-white'
              } ${collapsed && !isMobile ? 'justify-center px-1.5' : ''}`}
            >
              <span
                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  active
                    ? 'bg-white/18 text-white dark:bg-[#0F2116]/14 dark:text-[#0F2116]'
                    : 'bg-white/80 dark:bg-white/8 border border-[#D2DFD3] dark:border-white/10 text-[#466351] dark:text-[#9CB7A3]'
                }`}
              >
                <Icon className="w-4 h-4" />
              </span>
              {(!collapsed || isMobile) && (
                <span className="flex-1 text-left truncate">{item.labelTh}</span>
              )}
              {(!collapsed || isMobile) && item.id === 'inventory' && lowStockCount > 0 && (
                <span
                  className={`text-xs font-mono tabular-nums font-semibold ${
                    active ? 'text-[#C8E4AA] dark:text-[#0F2116]' : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {lowStockCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Data Mode & Account Footer */}
      <div className="p-3 border-t border-[#D8E3E2]/80 dark:border-white/10 space-y-2 shrink-0">
        {!collapsed || isMobile ? (
          <div className="px-3.5 py-3 rounded-2xl bg-[#E5ECEB]/80 dark:bg-[#112120]/80 border border-[#D4DFDE] dark:border-white/10 text-xs space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-medium text-[#1F3A38] dark:text-[#D5E3E1]">
                {mode === 'firebase' ? (
                  <Cloud className="w-3.5 h-3.5 text-[#175753] dark:text-[#9FD1CC] shrink-0" />
                ) : (
                  <CloudOff className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                )}
                <span className="truncate">
                  {mode === 'firebase' ? 'Firebase Cloud' : 'Demo Mode (Local)'}
                </span>
              </span>
            </div>

            {mode === 'firebase' && user ? (
              <div className="space-y-1.5">
                <p className="text-[11px] text-[#536968] dark:text-[#97AEAC] truncate">
                  {user.email}
                </p>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-white/85 dark:bg-white/10 border border-[#C9D6D5] dark:border-white/15 text-[#102423] dark:text-[#EEF4F3] hover:bg-white dark:hover:bg-white/20 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>ออกจากระบบ</span>
                </button>
              </div>
            ) : isFirebaseConfigured ? (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => void signIn()}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] font-semibold transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>เชื่อมต่อ Firebase</span>
                </button>
                {authError && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRoute('settings');
                      setMobileOpen(false);
                    }}
                    className="w-full text-left text-[11px] leading-snug text-amber-700 dark:text-amber-300 hover:underline px-1"
                  >
                    {authError.title} — ดูวิธีแก้ไข
                  </button>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-[#536968] dark:text-[#97AEAC]">
                เก็บข้อมูลในเบราว์เซอร์
              </p>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => (mode === 'firebase' ? void signOut() : void signIn())}
            title={mode === 'firebase' ? 'ออกจากระบบ Firebase' : 'เข้าสู่ระบบเชื่อมต่อ Firebase'}
            className="w-full flex items-center justify-center p-2 rounded-full bg-white/70 dark:bg-white/10 text-[#314A48] dark:text-[#AFC4C2] hover:bg-white dark:hover:bg-white/20"
          >
            {mode === 'firebase' ? (
              <Cloud className="w-4 h-4 text-[#175753] dark:text-[#9FD1CC]" />
            ) : (
              <LogIn className="w-4 h-4" />
            )}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex text-[#102423] dark:text-[#EEF4F3]">
      {/* Desktop Floating Glass Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-200 no-print p-3 pr-0 ${
          collapsed ? 'w-[86px]' : 'w-[272px]'
        }`}
      >
        <div className="sticky top-3 h-[calc(100vh-1.5rem)]">{renderSidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-[#0A1A19]/55 backdrop-blur-xs no-print"
          onClick={() => setMobileOpen(false)}
        >
          <div
            className="w-72 max-w-[85vw] h-full"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarContent(true)}
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar: Floating Frosted Header Controls */}
        <header className="sticky top-0 z-30 h-16 px-4 lg:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="เปิดเมนูนำทาง"
              className="lg:hidden w-9 h-9 rounded-full flex items-center justify-center bg-white/80 dark:bg-[#192D2C]/85 backdrop-blur-md border border-white/85 dark:border-white/15 text-[#102423] dark:text-[#EEF4F3] shadow-xs"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 px-3 py-1.5 rounded-full glass-surface">
              <button
                type="button"
                onClick={() => setActiveRoute('dashboard')}
                className="flex items-center gap-2 text-[#536968] dark:text-[#97AEAC] hover:text-[#102423] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
                aria-label={settings.systemName || 'AB Fertilizer Lab'}
              >
                <img
                  src="/src/assets/images/ab_lab_logo_1796201096702.jpg"
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-md object-cover shrink-0 ring-1 ring-[#142B1E]/15 dark:ring-[#CBE4AE]/25"
                />
                <span className="hidden sm:inline">
                  {settings.systemName || 'AB Fertilizer Lab'}
                </span>
              </button>
              <span className="text-[#A6B9B8] dark:text-white/25">/</span>
              <span className="font-semibold text-[#102423] dark:text-[#EEF4F3] truncate">
                {currentNav.labelTh}
              </span>
              <span className="hidden md:inline text-xs text-[#647D7B] dark:text-[#86A19E] whitespace-nowrap shrink-0">
                · {currentNav.labelEn}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Unit Switcher g / kg */}
            <div
              className="flex items-center p-1 rounded-full glass-surface"
              role="group"
              aria-label="สลับหน่วยน้ำหนัก"
            >
              <button
                type="button"
                onClick={() => setUnit('g')}
                className={`px-3 py-1 text-xs font-mono font-semibold rounded-full transition-colors whitespace-nowrap ${
                  unit === 'g'
                    ? 'bg-[#142B1E] text-white dark:bg-[#C3DDA4] dark:text-[#0F2116] shadow-xs'
                    : 'text-[#4B6353] dark:text-[#A4BBA8] hover:text-[#112418] dark:hover:text-white'
                }`}
              >
                g
              </button>
              <button
                type="button"
                onClick={() => setUnit('kg')}
                className={`px-3 py-1 text-xs font-mono font-semibold rounded-full transition-colors whitespace-nowrap ${
                  unit === 'kg'
                    ? 'bg-[#142B1E] text-white dark:bg-[#C3DDA4] dark:text-[#0F2116] shadow-xs'
                    : 'text-[#4B6353] dark:text-[#A4BBA8] hover:text-[#112418] dark:hover:text-white'
                }`}
              >
                kg
              </button>
            </div>

            {/* Dark Mode Circular Glass Toggle */}
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label="สลับโหมดสีสว่าง/มืด"
              className="w-9 h-9 rounded-full flex items-center justify-center glass-surface text-[#112418] dark:text-[#EDF4EC] hover:bg-white dark:hover:bg-white/15 transition-colors"
            >
              {settings.darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main className="flex-1 p-4 pb-24 lg:p-8 lg:pt-3 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Floating Pill Dock (Signature Navigation Bar from Reference) */}
      <nav
        aria-label="เมนูด่วนมือถือ"
        className="lg:hidden fixed bottom-3 left-1/2 -translate-x-1/2 z-40 h-14 px-1.5 rounded-full bg-white/92 dark:bg-[#132423]/94 backdrop-blur-xl border border-[#C9D6D5] dark:border-white/16 shadow-[0_12px_32px_rgba(12,34,32,0.22)] flex items-center gap-1 no-print max-w-[calc(100vw-1.5rem)]"
      >
        {MOBILE_DOCK_ROUTES.map((routeId) => {
          const item = NAV_ITEMS.find((n) => n.id === routeId)!;
          const Icon = item.icon;
          const active = activeRoute === routeId;
          return (
            <button
              key={routeId}
              type="button"
              onClick={() => setActiveRoute(routeId)}
              aria-label={item.labelTh}
              className={`h-10 rounded-full flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                active
                  ? 'px-3.5 bg-[#142B1E] text-white dark:bg-[#C3DDA4] dark:text-[#0F2116] font-semibold shadow-xs'
                  : 'w-10 border border-[#D2DFD3] dark:border-white/15 bg-white/75 dark:bg-white/8 text-[#365141] dark:text-[#B3C8B8]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {active && <span className="text-xs">{item.shortTh}</span>}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="เมนูทั้งหมด"
          className="w-10 h-10 rounded-full flex items-center justify-center border border-[#D4DFDE] dark:border-white/15 bg-white/75 dark:bg-white/8 text-[#36514E] dark:text-[#B3C8C6] shrink-0"
        >
          <Menu className="w-4 h-4" />
        </button>
      </nav>
    </div>
  );
};
