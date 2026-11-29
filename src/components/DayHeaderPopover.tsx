import React, { useState } from 'react';
import { X, CalendarStar, FirstAidKit, CheckCircle, Shuffle } from '@phosphor-icons/react';
import { MonthRoster } from '../types';
import {
  getDayOfWeek,
  isWeekendDay,
  THAI_DAYS_FULL,
  THAI_MONTHS,
} from '../constants/thaiCalendar';

interface Props {
  roster: MonthRoster;
  day: number;
  onClose: () => void;
  onSaveHoliday: (day: number, isPublicHoliday: boolean, holidayName: string) => void;
  onToggleExtraClinicThu: (day: number) => void;
  onRegenSingleDay?: (day: number) => void;
}

export const DayHeaderPopover: React.FC<Props> = ({
  roster,
  day,
  onClose,
  onSaveHoliday,
  onToggleExtraClinicThu,
  onRegenSingleDay,
}) => {
  const cfg = roster.days[day];
  const dow = getDayOfWeek(day, roster.month, roster.yearBE);
  const isWknd = isWeekendDay(day, roster.month, roster.yearBE);
  const isThu = dow === 4;

  const [isPub, setIsPub] = useState(Boolean(cfg?.isPublicHoliday));
  const [holName, setHolName] = useState(cfg?.holidayName || 'วันหยุดนักขัตฤกษ์');

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 bg-slate-50 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <CalendarStar size={18} weight="duotone" className="text-amber-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                วัน{THAI_DAYS_FULL[dow]}ที่ {day} {THAI_MONTHS[roster.month - 1]} {roster.yearBE}
              </h3>
              <p className="text-[11px] text-slate-500">
                {isWknd ? 'วันหยุดสุดสัปดาห์' : 'วันราชการปกติ'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 text-xs">
          {/* Public holiday switch */}
          <div className="space-y-2">
            <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
              <div>
                <div className="font-bold text-slate-800">ตั้งเป็นวันหยุดนักขัตฤกษ์</div>
                <div className="text-[11px] text-slate-500">
                  ปรับเวรเช้าประจำและฐานวันคิด OT อัตโนมัติ
                </div>
              </div>
              <input
                type="checkbox"
                checked={isPub}
                onChange={(e) => setIsPub(e.target.checked)}
                className="w-4 h-4 rounded accent-rose-600"
              />
            </label>

            {isPub && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  ชื่อวันหยุด (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  value={holName}
                  onChange={(e) => setHolName(e.target.value)}
                  placeholder="เช่น วันขึ้นปีใหม่ / วันหยุดชดเชย"
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>
            )}
          </div>

          {/* Thursday extra clinic toggle */}
          {isThu && !isPub && (
            <label className="flex items-center justify-between p-3 rounded-xl border border-emerald-200 bg-emerald-50/60 cursor-pointer">
              <div className="flex items-start gap-2">
                <FirstAidKit size={18} weight="duotone" className="text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-emerald-950">
                    เพิ่มคลินิกอนามัยครอบครัว (+1 คน)
                  </div>
                  <div className="text-[11px] text-emerald-700">
                    เฉพาะวันพฤหัสบดี รวมคลินิกเป็น 2 คน
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(cfg?.extraClinicThu)}
                onChange={() => onToggleExtraClinicThu(day)}
                className="w-4 h-4 rounded accent-emerald-600"
              />
            </label>
          )}

          {/* Single-day quick shuffle */}
          {onRegenSingleDay && (
            <button
              type="button"
              onClick={() => {
                onRegenSingleDay(day);
                onClose();
              }}
              className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-800 border border-violet-200 font-bold transition cursor-pointer"
            >
              <Shuffle size={15} weight="bold" />
              สุ่มสับเวรใหม่เฉพาะวันที่ {day} (ล็อกวันอื่นไว้)
            </button>
          )}
        </div>

        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            ปิด
          </button>
          <button
            type="button"
            onClick={() => {
              onSaveHoliday(day, isPub, isPub ? holName.trim() || 'วันหยุดนักขัตฤกษ์' : '');
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
          >
            <CheckCircle size={15} weight="bold" />
            บันทึกวันที่ {day}
          </button>
        </div>
      </div>
    </div>
  );
};
