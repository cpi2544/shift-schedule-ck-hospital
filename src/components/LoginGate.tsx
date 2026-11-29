import React, { useState } from 'react';
import {
  Hospital,
  LockKey,
  Eye,
  EyeSlash,
  CloudCheck,
  Desktop,
  ArrowRight,
  WarningCircle,
  SpinnerGap,
} from '@phosphor-icons/react';
import {
  isCloudConfigured,
  saveStoredPasscode,
  verifyPasscode,
} from '../utils/cloudSync';

interface LoginGateProps {
  onAuthenticated: (passcode: string) => void;
}

export const LoginGate: React.FC<LoginGateProps> = ({ onAuthenticated }) => {
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [remember, setRemember] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cloudReady = isCloudConfigured();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    const res = await verifyPasscode(passcode);
    setSubmitting(false);

    if (res.ok) {
      const clean = passcode.trim();
      saveStoredPasscode(clean, remember);
      onAuthenticated(clean);
    } else {
      setError(res.error || 'รหัสผ่านไม่ถูกต้อง');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-indigo-50/50 to-sky-100/60 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white/95 backdrop-blur rounded-2xl shadow-xl border border-slate-200/80 overflow-hidden">
        {/* Top Accent Banner */}
        <div className="bg-gradient-to-r from-indigo-600 via-violet-600 to-sky-600 px-6 py-6 text-white">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center shrink-0 border border-white/25">
              <Hospital size={26} weight="duotone" />
            </div>
            <div>
              <h1 className="text-lg font-bold leading-tight">ระบบจัดตารางเวรพยาบาล</h1>
              <p className="text-xs text-indigo-100 mt-0.5">
                หอผู้ป่วยสูตินรีเวชกรรม • สำหรับเจ้าหน้าที่เท่านั้น
              </p>
            </div>
          </div>

          <div className="mt-4 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white/15 border border-white/20">
            {cloudReady ? (
              <>
                <CloudCheck size={14} weight="fill" className="text-emerald-300" />
                <span>เชื่อมต่อ Cloud Sync (Supabase) พร้อมใช้งาน</span>
              </>
            ) : (
              <>
                <Desktop size={14} weight="duotone" className="text-amber-200" />
                <span>โหมดเครื่องนี้ (ยังไม่ได้ตั้งค่า Supabase Cloud)</span>
              </>
            )}
          </div>
        </div>

        {/* Login Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label
              htmlFor="ward-passcode"
              className="block text-xs font-bold text-slate-700 mb-1.5"
            >
              รหัสผ่านหอผู้ป่วย (PIN / Password)
            </label>
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                <LockKey size={18} weight="duotone" />
              </div>
              <input
                id="ward-passcode"
                type={showPasscode ? 'text' : 'password'}
                value={passcode}
                onChange={(e) => {
                  setPasscode(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="กรอกรหัสผ่านเพื่อเข้าสู่ระบบ"
                autoFocus
                autoComplete="current-password"
                className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition"
              />
              <button
                type="button"
                onClick={() => setShowPasscode((v) => !v)}
                className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600 cursor-pointer"
                tabIndex={-1}
                aria-label={showPasscode ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
              >
                {showPasscode ? <EyeSlash size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 select-none cursor-pointer">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
            />
            <span>จำการเข้าสู่ระบบบนเครื่องนี้ (ไม่แนะนำสำหรับเครื่องใช้ร่วมกัน)</span>
          </label>

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              <WarningCircle size={16} weight="fill" className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !passcode.trim()}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold shadow-sm transition cursor-pointer"
          >
            {submitting ? (
              <>
                <SpinnerGap size={18} className="animate-spin" />
                <span>กำลังตรวจสอบรหัสผ่าน...</span>
              </>
            ) : (
              <>
                <span>เข้าสู่ระบบจัดตารางเวร</span>
                <ArrowRight size={16} weight="bold" />
              </>
            )}
          </button>

          {!cloudReady && (
            <p className="text-[11px] text-slate-500 text-center pt-1">
              รหัสผ่านเริ่มต้นในโหมดทดสอบ: <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">ck2569</code>
            </p>
          )}
        </form>
      </div>
    </div>
  );
};
