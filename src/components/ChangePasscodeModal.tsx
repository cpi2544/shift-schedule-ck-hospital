import React, { useState } from 'react';
import { X, Key, CheckCircle, WarningCircle, SpinnerGap } from '@phosphor-icons/react';
import { cloudChangePasscode } from '../utils/cloudSync';

interface ChangePasscodeModalProps {
  currentPasscode: string;
  onClose: () => void;
  onPasscodeChanged: (newPasscode: string) => void;
}

export const ChangePasscodeModal: React.FC<ChangePasscodeModalProps> = ({
  currentPasscode,
  onClose,
  onPasscodeChanged,
}) => {
  const [oldPass, setOldPass] = useState(currentPasscode);
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPass.trim().length < 4) {
      setError('รหัสผ่านใหม่ต้องมีอย่างน้อย 4 ตัวอักษร');
      return;
    }
    if (newPass.trim() !== confirmPass.trim()) {
      setError('รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน');
      return;
    }

    setSaving(true);
    const res = await cloudChangePasscode(oldPass.trim(), newPass.trim());
    setSaving(false);

    if (res.ok) {
      onPasscodeChanged(newPass.trim());
      onClose();
    } else {
      setError(res.error || 'เปลี่ยนรหัสผ่านไม่สำเร็จ');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-slate-50">
          <div className="flex items-center gap-2 font-bold text-slate-800 text-sm">
            <Key size={18} weight="duotone" className="text-indigo-600" />
            <span>เปลี่ยนรหัสผ่านหอผู้ป่วย</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">รหัสผ่านเดิม</label>
            <input
              type="password"
              value={oldPass}
              onChange={(e) => setOldPass(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              required
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">รหัสผ่านใหม่ (อย่างน้อย 4 ตัวอักษร)</label>
            <input
              type="password"
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              placeholder="กรอกรหัสผ่านใหม่"
              autoFocus
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              required
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">ยืนยันรหัสผ่านใหม่</label>
            <input
              type="password"
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
              placeholder="กรอกรหัสผ่านใหม่อีกครั้ง"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              required
            />
          </div>

          {error && (
            <div className="flex items-start gap-1.5 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">
              <WarningCircle size={15} weight="fill" className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold cursor-pointer"
            >
              {saving ? <SpinnerGap size={15} className="animate-spin" /> : <CheckCircle size={15} weight="bold" />}
              <span>บันทึกรหัสใหม่</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
