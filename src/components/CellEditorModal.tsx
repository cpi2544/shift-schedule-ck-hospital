import React from 'react';
import {
  X,
  LockKey,
  CalendarX,
  Compass,
  SuitcaseRolling,
  FirstAidKit,
  Baby,
  Ambulance,
  Circle,
  UserSwitch,
  CheckCircle,
  WarningCircle,
  SunHorizon,
  CloudSun,
  MoonStars,
  ArrowsClockwise,
  Eraser,
  UsersThree,
} from '@phosphor-icons/react';
import { CellData, MonthRoster, ShiftCode, StaffMember } from '../types';
import { getDayOfWeek, THAI_DAYS_FULL, THAI_MONTHS } from '../constants/thaiCalendar';
import { calculateStaffSummary, getCell } from '../utils/otCalculator';
import { findReferReplacements } from '../utils/scheduler';

interface Props {
  roster: MonthRoster;
  staff: StaffMember;
  day: number;
  onClose: () => void;
  onUpdateCell: (staffId: string, day: number, next: CellData) => void;
}

export const CellEditorModal: React.FC<Props> = ({
  roster,
  staff,
  day,
  onClose,
  onUpdateCell,
}) => {
  const cell = getCell(roster, staff.id, day);
  const summary = calculateStaffSummary(roster, staff);
  const dow = getDayOfWeek(day, roster.month, roster.yearBE);

  const update = (patch: Partial<CellData>) => {
    const merged: CellData = { ...cell, ...patch };
    if (merged.lockType === 'req_off' || merged.lockType === 'leave') {
      merged.shift = '';
      merged.isOT = false;
      merged.clinicTag = '';
    }
    if (merged.lockType === 'req_way') {
      merged.isOT = false; // ห้ามวง OT วันเวย์
      if (roster.rules.forceMorningOnWayRequest) {
        merged.shift = 'ช';
      }
    }
    if (merged.lockType === 'req_meeting') {
      merged.isOT = false; // ห้ามวง OT วันประชุม
      merged.shift = 'ช';
    }
    if ((merged.clinicTag === 'C' || merged.clinicTag === 'B') && !merged.shift) {
      merged.shift = 'ช';
    }
    onUpdateCell(staff.id, day, merged);
  };

  const referCandidates = cell.isRefer ? findReferReplacements(roster, staff.id, day) : [];

  const handleAssignReplacement = (candidateId: string) => {
    const neededShift: ShiftCode =
      cell.shift === 'ด/บ' || cell.shift === 'ช/บ' ? 'บ' : cell.shift || 'ช';
    const existingCand = getCell(roster, candidateId, day);
    onUpdateCell(candidateId, day, {
      ...existingCand,
      shift: neededShift,
      lockType: 'admin_lock',
      note: `ขึ้นแทนรีเฟอร์ (${staff.name.split(/\s+/)[0]})`,
    });
  };

  const shiftButtons: {
    code: ShiftCode;
    label: string;
    icon: React.ReactNode;
    activeBg: string;
  }[] = [
    {
      code: 'ช',
      label: 'เช้า (ช)',
      icon: <SunHorizon size={18} weight="duotone" />,
      activeBg: 'bg-sky-600 text-white border-sky-600',
    },
    {
      code: 'บ',
      label: 'บ่าย (บ)',
      icon: <CloudSun size={18} weight="duotone" />,
      activeBg: 'bg-amber-600 text-white border-amber-600',
    },
    {
      code: 'ด',
      label: 'ดึก (ด)',
      icon: <MoonStars size={18} weight="duotone" />,
      activeBg: 'bg-indigo-600 text-white border-indigo-600',
    },
    {
      code: 'ด/บ',
      label: 'ควบ ด/บ',
      icon: <ArrowsClockwise size={18} weight="bold" />,
      activeBg: 'bg-purple-600 text-white border-purple-600',
    },
    {
      code: '',
      label: 'หยุด / ว่าง',
      icon: <Eraser size={18} weight="duotone" />,
      activeBg: 'bg-slate-800 text-white border-slate-800',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between px-5 py-3.5 bg-slate-50 border-b border-slate-200">
          <div>
            <h3 className="text-sm font-bold text-slate-900">{staff.name}</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              วัน{THAI_DAYS_FULL[dow]}ที่ {day} {THAI_MONTHS[roster.month - 1]} • ขอเวรแล้ว{' '}
              <strong
                className={
                  summary.requestCount > roster.rules.maxRequestsPerPerson
                    ? 'text-rose-600'
                    : 'text-slate-700'
                }
              >
                {summary.requestCount}/{roster.rules.maxRequestsPerPerson}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
          >
            <X size={17} weight="bold" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[78vh] overflow-y-auto">
          {/* 1. Big Tactile Shift Buttons */}
          <div className="grid grid-cols-5 gap-1.5">
            {shiftButtons.map((btn) => {
              const forbiddenNight =
                (btn.code === 'ด' || btn.code === 'ด/บ') && !staff.allowedShifts.includes('ด');
              const selected = cell.shift === btn.code && cell.lockType !== 'leave';
              return (
                <button
                  key={btn.code || 'off'}
                  type="button"
                  onClick={() =>
                    update({
                      shift: btn.code,
                      lockType:
                        cell.lockType === 'req_off' || cell.lockType === 'leave'
                          ? 'none'
                          : cell.lockType,
                    })
                  }
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl border text-[11px] font-bold transition cursor-pointer ${
                    selected
                      ? `${btn.activeBg} shadow-xs`
                      : forbiddenNight
                      ? 'bg-rose-50/40 text-rose-300 border-rose-200'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {btn.icon}
                  <span>{btn.label}</span>
                </button>
              );
            })}
          </div>

          {!staff.allowedShifts.includes('ด') && (
            <div className="text-[11px] text-rose-600 flex items-center gap-1.5 bg-rose-50 px-3 py-1.5 rounded-lg">
              <WarningCircle size={14} weight="fill" />
              บุคลากรท่านนี้ตั้งค่า "งดเวรดึก" ไว้
            </div>
          )}

          {/* 2. Quick Status Chips */}
          <div className="space-y-2">
            <span className="block text-[11px] font-semibold text-slate-500">
              ตัวเลือกเพิ่มเติม (คลิกเปิด/ปิดได้)
            </span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() =>
                  update({ lockType: cell.lockType === 'req_off' ? 'none' : 'req_off' })
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  cell.lockType === 'req_off'
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <CalendarX size={15} weight="duotone" />
                ขอหยุด
              </button>

              <button
                type="button"
                onClick={() =>
                  update({ lockType: cell.lockType === 'req_way' ? 'none' : 'req_way' })
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  cell.lockType === 'req_way'
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <Compass size={15} weight="duotone" />
                ขอเวย์ (บังคับเช้า)
              </button>

              <button
                type="button"
                onClick={() =>
                  update({ lockType: cell.lockType === 'req_meeting' ? 'none' : 'req_meeting' })
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  cell.lockType === 'req_meeting'
                    ? 'bg-violet-600 text-white border-violet-600'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <UsersThree size={15} weight="duotone" />
                ขอประชุม
              </button>

              <button
                type="button"
                onClick={() =>
                  update({ lockType: cell.lockType === 'admin_lock' ? 'none' : 'admin_lock' })
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  cell.lockType === 'admin_lock'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <LockKey size={15} weight="duotone" />
                ล็อกช่องนี้ไว้
              </button>

              <button
                type="button"
                onClick={() =>
                  update({
                    lockType: cell.lockType === 'leave' ? 'none' : 'leave',
                    leaveLabel: cell.leaveLabel || 'ลา',
                  })
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  cell.lockType === 'leave'
                    ? 'bg-slate-700 text-white border-slate-700'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <SuitcaseRolling size={15} weight="duotone" />
                ลา / อบรม
              </button>

              <button
                type="button"
                onClick={() => update({ clinicTag: cell.clinicTag === 'C' ? '' : 'C' })}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  cell.clinicTag === 'C'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <FirstAidKit size={15} weight="duotone" />
                คลินิก C
              </button>

              <button
                type="button"
                onClick={() => update({ clinicTag: cell.clinicTag === 'B' ? '' : 'B' })}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  cell.clinicTag === 'B'
                    ? 'bg-pink-600 text-white border-pink-600'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <Baby size={15} weight="duotone" />
                นมแม่ B
              </button>

              <button
                type="button"
                disabled={
                  !cell.shift ||
                  cell.lockType === 'req_way' ||
                  cell.lockType === 'req_meeting'
                }
                title={
                  cell.lockType === 'req_way'
                    ? 'ห้ามวงกลม OT ในวันขอเวย์'
                    : cell.lockType === 'req_meeting'
                    ? 'ห้ามวงกลม OT ในวันขอประชุม'
                    : undefined
                }
                onClick={() => update({ isOT: !cell.isOT })}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  cell.isOT
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <Circle size={15} weight="bold" />
                วงกลม OT
              </button>

              <button
                type="button"
                onClick={() =>
                  update({
                    isRefer: !cell.isRefer,
                    referNeedCover: !cell.isRefer,
                  })
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  cell.isRefer
                    ? 'bg-orange-600 text-white border-orange-600'
                    : 'bg-white hover:bg-orange-50 text-slate-700 border-slate-200'
                }`}
              >
                <Ambulance size={15} weight="duotone" />
                ติดรีเฟอร์
              </button>
            </div>
          </div>

          {/* Conditional Way / Meeting Info */}
          {cell.lockType === 'req_way' && (
            <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200 text-[11px] text-teal-800">
              <strong>ขอเวย์:</strong> นับผลรวมวันทำงานด้านขวาปกติ แต่ไม่นับยอดกำลังคนรายวันด้านล่าง และห้ามวงกลม OT
            </div>
          )}
          {cell.lockType === 'req_meeting' && (
            <div className="p-2.5 rounded-xl bg-violet-50 border border-violet-200 text-[11px] text-violet-800">
              <strong>ขอประชุม:</strong> แสดงเป็นเวรเช้า (ช) นับวันทำงานด้านขวาปกติ ไม่นับยอดกำลังคนด้านล่าง ห้ามวงกลม OT และไม่หักโควตาขอเวร
            </div>
          )}

          {/* Conditional Leave Input */}
          {cell.lockType === 'leave' && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-600">คำแสดง:</span>
                <input
                  type="text"
                  maxLength={6}
                  value={cell.leaveLabel || 'ลา'}
                  onChange={(e) => update({ leaveLabel: e.target.value })}
                  className="w-20 bg-white border border-slate-300 rounded-lg px-2 py-1 font-semibold"
                />
              </div>
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(cell.countsAsWorkDay)}
                  onChange={(e) => update({ countsAsWorkDay: e.target.checked })}
                  className="rounded"
                />
                นับเป็นวันทำงาน (อบรม/ราชการ)
              </label>
            </div>
          )}

          {/* Conditional Refer Replacement Finder */}
          {cell.isRefer && (
            <div className="p-3 rounded-xl bg-orange-50/80 border border-orange-200 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-orange-950">เลือกคนมาขึ้นเวรแทนรีเฟอร์</span>
                <label className="inline-flex items-center gap-1 text-[11px] text-orange-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(cell.referNeedCover)}
                    onChange={(e) => update({ referNeedCover: e.target.checked })}
                    className="rounded"
                  />
                  ต้องมีคนแทน
                </label>
              </div>
              <div className="max-h-32 overflow-y-auto space-y-1">
                {referCandidates.map((cand) => (
                  <div
                    key={cand.staff.id}
                    className="flex items-center justify-between bg-white border border-orange-200/80 rounded-lg px-2.5 py-1.5"
                  >
                    <div>
                      <div className="font-semibold text-slate-800 flex items-center gap-1">
                        {cand.canTakeDirectly ? (
                          <CheckCircle size={13} weight="fill" className="text-emerald-600" />
                        ) : (
                          <WarningCircle size={13} weight="fill" className="text-slate-400" />
                        )}
                        {cand.staff.name}
                        <span className="text-[10px] text-slate-400 font-normal">
                          ({cand.totalShifts} เวร)
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500">{cand.reason}</div>
                    </div>
                    {cand.canTakeDirectly && (
                      <button
                        type="button"
                        onClick={() => handleAssignReplacement(cand.staff.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <UserSwitch size={12} weight="bold" />
                        ให้แทน
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              onUpdateCell(staff.id, day, { shift: '', lockType: 'none' });
              onClose();
            }}
            className="text-xs font-medium text-slate-500 hover:text-rose-600 cursor-pointer"
          >
            ล้างช่องนี้
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            เรียบร้อย
          </button>
        </div>
      </div>
    </div>
  );
};
