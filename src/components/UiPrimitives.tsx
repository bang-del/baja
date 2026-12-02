import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import type { WarningMessage } from '../types/models';
import type { ToastItem } from '../context/LabContext';

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'เกิดข้อผิดพลาดที่ไม่คาดคิด' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#E9EFEF] dark:bg-[#111F1E]">
          <div className="max-w-lg w-full bg-white/80 dark:bg-[#192D2C]/85 backdrop-blur-xl border border-white/85 dark:border-white/12 rounded-[28px] p-6 space-y-4 shadow-xl">
            <div className="flex items-center gap-3 text-red-700 dark:text-red-400">
              <AlertCircle className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-semibold">ระบบพบข้อผิดพลาดในการแสดงผล</h2>
            </div>
            <p className="text-sm text-[#536968] dark:text-[#97AEAC] break-words font-mono">
              {this.state.message}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] transition-colors"
            >
              โหลดหน้าใหม่
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export const ToastContainer: React.FC<{
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-5 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] no-print">
      {toasts.map((t) => {
        const tone =
          t.type === 'success'
            ? 'border-[#B6D2CF] dark:border-[#39625E] bg-white/90 dark:bg-[#172B2A]/95 text-[#0F2D2B] dark:text-[#B4DFDA]'
            : t.type === 'warning'
            ? 'border-amber-300 dark:border-amber-800 bg-white/90 dark:bg-[#172B2A]/95 text-amber-800 dark:text-amber-300'
            : t.type === 'error'
            ? 'border-red-300 dark:border-red-800 bg-white/90 dark:bg-[#172B2A]/95 text-red-800 dark:text-red-300'
            : 'border-white/85 dark:border-white/15 bg-white/90 dark:bg-[#172B2A]/95 text-[#102423] dark:text-[#EEF4F3]';

        const Icon =
          t.type === 'success'
            ? CheckCircle2
            : t.type === 'warning'
            ? AlertTriangle
            : t.type === 'error'
            ? AlertCircle
            : Info;

        return (
          <div
            key={t.id}
            role="status"
            className={`flex items-start gap-3 p-4 rounded-2xl border backdrop-blur-xl shadow-lg transition-all ${tone}`}
          >
            <Icon className="w-4 h-4 mt-0.5 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold leading-snug">{t.title}</p>
              {t.detail && (
                <p className="text-xs mt-0.5 text-[#536968] dark:text-[#97AEAC] leading-relaxed">
                  {t.detail}
                </p>
              )}
            </div>
            <button
              onClick={() => onDismiss(t.id)}
              aria-label="ปิดการแจ้งเตือน"
              className="p-1 rounded-full text-[#536968] hover:text-[#102423] dark:hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, size = 'lg', children }) => {
  if (!open) return null;
  const maxWidth =
    size === 'md' ? 'max-w-lg' : size === 'xl' ? 'max-w-4xl' : 'max-w-2xl';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1D1C]/55 backdrop-blur-xs no-print"
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] flex flex-col bg-white/92 dark:bg-[#172B2A]/95 backdrop-blur-xl border border-white/85 dark:border-white/15 rounded-[28px] shadow-2xl overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#D8E3E2] dark:border-white/10">
          <div>
            <h3 className="text-base font-semibold text-[#102423] dark:text-[#EEF4F3]">{title}</h3>
            {subtitle && (
              <p className="text-xs text-[#536968] dark:text-[#97AEAC] mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="w-8 h-8 rounded-full flex items-center justify-center bg-[#EDF3F2] dark:bg-white/10 text-[#536968] dark:text-[#97AEAC] hover:bg-[#DFE9E8] dark:hover:bg-white/20 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  description,
  confirmLabel = 'ยืนยัน',
  cancelLabel = 'ยกเลิก',
  danger = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <Modal open={open} onClose={onCancel} title={title} size="md">
      <div className="space-y-5">
        <p className="text-sm text-[#536968] dark:text-[#A9BFBD] leading-relaxed whitespace-pre-line">
          {description}
        </p>
        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium rounded-full border border-[#C9D6D5] dark:border-white/15 bg-white/80 dark:bg-white/10 text-[#102423] dark:text-[#EEF4F3] hover:bg-white dark:hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-5 py-2 text-sm font-semibold rounded-full transition-colors whitespace-nowrap shrink-0 ${
              danger
                ? 'bg-red-700 hover:bg-red-800 text-white dark:bg-red-600 dark:hover:bg-red-700'
                : 'bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
};

export const WarningBannerList: React.FC<{ warnings: WarningMessage[] }> = ({ warnings }) => {
  if (warnings.length === 0) return null;

  return (
    <div className="space-y-2">
      {warnings.map((w, idx) => {
        const cls =
          w.severity === 'error'
            ? 'bg-red-50/90 dark:bg-red-950/35 border-red-200 dark:border-red-900/60 text-red-900 dark:text-red-200'
            : w.severity === 'warning'
            ? 'bg-amber-50/90 dark:bg-amber-950/35 border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
            : 'bg-white/75 dark:bg-[#192D2C]/80 border-[#C9D6D5] dark:border-white/14 text-[#102423] dark:text-[#CDE3E0]';

        const Icon =
          w.severity === 'error'
            ? AlertCircle
            : w.severity === 'warning'
            ? AlertTriangle
            : Info;

        return (
          <div
            key={`${w.code}_${idx}`}
            className={`flex items-start gap-3 px-4 py-3.5 rounded-2xl border backdrop-blur-md text-sm ${cls}`}
          >
            <Icon className="w-4 h-4 mt-0.5 shrink-0" />
            <div className="min-w-0">
              <p className="font-semibold leading-snug">{w.title}</p>
              <p className="text-xs opacity-90 mt-0.5 leading-relaxed">{w.detail}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="border border-dashed border-[#BDCECC] dark:border-white/15 rounded-[28px] p-10 text-center bg-white/60 dark:bg-[#192D2C]/60 backdrop-blur-xl">
    <p className="text-base font-semibold text-[#102423] dark:text-[#EEF4F3]">{title}</p>
    <p className="text-sm text-[#536968] dark:text-[#97AEAC] mt-1.5 max-w-md mx-auto">
      {description}
    </p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-4 px-5 py-2.5 text-sm font-semibold rounded-full bg-[#0F2D2B] hover:bg-[#19403D] text-white dark:bg-[#EFF5F4] dark:hover:bg-white dark:text-[#0F2D2B] transition-colors whitespace-nowrap"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const LoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="space-y-4 animate-pulse">
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="lg:col-span-2 h-56 rounded-[28px] bg-[#2C4C4B]/20 dark:bg-[#1D3534] border border-white/60 dark:border-white/10" />
      <div className="h-56 rounded-[28px] bg-white/60 dark:bg-[#192D2C]/60 border border-white/75 dark:border-white/10" />
    </div>
    <div className="rounded-[28px] border border-white/75 dark:border-white/10 bg-white/65 dark:bg-[#192D2C]/65 p-5 space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 rounded-full bg-[#DCE6E5] dark:bg-white/10" />
      ))}
    </div>
  </div>
);
