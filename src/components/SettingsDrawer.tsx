import React, { useState } from 'react';
import {
  X,
  Users,
  CalendarStar,
  Sliders,
  Table,
  UserPlus,
  Trash,
  ArrowUp,
  ArrowDown,
  ArrowCounterClockwise,
} from '@phosphor-icons/react';
import {
  MonthRoster,
  ScheduleRules,
  ShiftCode,
  Signatories,
  StaffGroup,
  StaffMember,
  StaffRoleType,
} from '../types';
import {
  getDayOfWeek,
  getDaysInMonth,
  isWeekendDay,
  THAI_DAYS_SHORT,
  THAI_MONTHS,
} from '../constants/thaiCalendar';
import { getStandardWorkDays } from '../utils/otCalculator';

interface Props {
  roster: MonthRoster;
  initialTab?: 'staff' | 'holidays' | 'rules' | 'ot';
  onClose: () => void;
  onSaveStaffAndWard: (
    nextStaff: StaffMember[],
    nextSig: Signatories,
    wardName: string,
    bedCount: number
  ) => void;
  onTogglePublicHoliday: (day: number, isHoliday: boolean, name?: string) => void;
  onResetDefaultHolidays: () => void;
  onChangeStdWorkDaysOverride: (val: number | null) => void;
  onUpdateRules: (next: ScheduleRules) => void;
}

export const SettingsDrawer: React.FC<Props> = ({
  roster,
  initialTab = 'holidays',
  onClose,
  onSaveStaffAndWard,
  onTogglePublicHoliday,
  onResetDefaultHolidays,
  onChangeStdWorkDaysOverride,
  onUpdateRules,
}) => {
  const [tab, setTab] = useState<'staff' | 'holidays' | 'rules' | 'ot'>(initialTab);
  const [staffList, setStaffList] = useState<StaffMember[]>(() =>
    JSON.parse(JSON.stringify(roster.staff))
  );
  const [sig, setSig] = useState<Signatories>({ ...roster.signatories });
  const [wardName, setWardName] = useState(roster.wardName);
  const [bedCount, setBedCount] = useState(roster.bedCount);
  const [staffGroupTab, setStaffGroupTab] = useState<StaffGroup>('RN');

  const totalDays = getDaysInMonth(roster.month, roster.yearBE);
  const stdWorkDays = getStandardWorkDays(roster);
  const rules = roster.rules;

  const setRule = <K extends keyof ScheduleRules>(key: K, val: ScheduleRules[K]) => {
    onUpdateRules({ ...rules, [key]: val });
  };

  const updateMember = (id: string, patch: Partial<StaffMember>) => {
    const updated = staffList.map((m) => (m.id === id ? { ...m, ...patch } : m));
    setStaffList(updated);
    onSaveStaffAndWard(updated, sig, wardName, bedCount);
  };

  const toggleAllowedShift = (id: string, sh: 'ช' | 'บ' | 'ด') => {
    const updated: StaffMember[] = staffList.map((m) => {
      if (m.id !== id) return m;
      const has = m.allowedShifts.includes(sh);
      const nextAllowed: ('ช' | 'บ' | 'ด')[] = has
        ? m.allowedShifts.filter((x) => x !== sh)
        : [...m.allowedShifts, sh];
      return { ...m, allowedShifts: nextAllowed.length > 0 ? nextAllowed : ['ช'] };
    });
    setStaffList(updated);
    onSaveStaffAndWard(updated, sig, wardName, bedCount);
  };

  const addMember = (group: StaffGroup) => {
    const next: StaffMember = {
      id: `${group.toLowerCase()}_${Date.now()}`,
      name: group === 'RN' ? 'พยาบาลใหม่' : 'ผู้ช่วยเหลือคนไข้ใหม่',
      position: group === 'RN' ? 'พว.ปฏิบัติการ' : 'ผู้ช่วยเหลือคนไข้',
      group,
      roleType: 'rotating',
      allowedShifts: ['ช', 'บ', 'ด'],
      calculatesOT: true,
      wardDebt: 0,
      debtWard: 0,
    };
    const updated = [...staffList, next];
    setStaffList(updated);
    onSaveStaffAndWard(updated, sig, wardName, bedCount);
  };

  const removeMember = (id: string) => {
    const updated = staffList.filter((m) => m.id !== id);
    setStaffList(updated);
    onSaveStaffAndWard(updated, sig, wardName, bedCount);
  };

  const moveMember = (id: string, dir: -1 | 1) => {
    const groupItems = staffList.filter((x) => x.group === staffGroupTab);
    const otherItems = staffList.filter((x) => x.group !== staffGroupTab);
    const idx = groupItems.findIndex((x) => x.id === id);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= groupItems.length) return;
    const swapped = [...groupItems];
    [swapped[idx], swapped[targetIdx]] = [swapped[targetIdx], swapped[idx]];
    const updated =
      staffGroupTab === 'RN' ? [...swapped, ...otherItems] : [...otherItems, ...swapped];
    setStaffList(updated);
    onSaveStaffAndWard(updated, sig, wardName, bedCount);
  };

  const parsePattern = (str: string): ShiftCode[] =>
    str
      .split(',')
      .map((s) => s.trim())
      .map((s) =>
        s === 'ช' || s === 'บ' || s === 'ด' || s === 'ด/บ' || s === 'ช/บ' ? s : ''
      );

  const filteredStaff = staffList.filter((s) => s.group === staffGroupTab);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex justify-end"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-2xl h-full shadow-2xl border-l border-slate-200 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
          <div>
            <h2 className="text-base font-bold text-slate-900">ตั้งค่าระบบจัดตารางเวร</h2>
            <p className="text-xs text-slate-500">
              ปรับวันหยุดนักขัตฤกษ์ รายชื่อคน เงื่อนไข และตารางโควตา OT ได้อิสระ (บันทึกอัตโนมัติ)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
          >
            <X size={18} weight="bold" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 px-5 py-2.5 border-b border-slate-200 bg-white overflow-x-auto">
          {(
            [
              { id: 'holidays', label: 'วันหยุดนักขัตฤกษ์', icon: <CalendarStar size={16} weight="duotone" /> },
              { id: 'staff', label: 'รายชื่อคน & ผู้ลงนาม', icon: <Users size={16} weight="duotone" /> },
              { id: 'rules', label: 'กติกา & กำลังคน', icon: <Sliders size={16} weight="duotone" /> },
              { id: 'ot', label: 'โควตา OT & แพทเทิร์น', icon: <Table size={16} weight="duotone" /> },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                tab === t.id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* TAB 1: HOLIDAYS */}
          {tab === 'holidays' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <div className="font-bold text-slate-800">
                    ปฏิทินวันหยุด {THAI_MONTHS[roster.month - 1]} พ.ศ. {roster.yearBE}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    คลิกวันที่เพื่อเปิด/ปิดวันหยุดนักขัตฤกษ์ (หรือคลิกที่เลขวันที่บนหัวตารางโดยตรงก็ได้)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onResetDefaultHolidays}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                >
                  <ArrowCounterClockwise size={14} weight="bold" />
                  ดึงวันหยุดราชการไทย
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: totalDays }, (_, idx) => {
                  const d = idx + 1;
                  const dow = getDayOfWeek(d, roster.month, roster.yearBE);
                  const isWknd = isWeekendDay(d, roster.month, roster.yearBE);
                  const isPub = Boolean(roster.days[d]?.isPublicHoliday);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() =>
                        onTogglePublicHoliday(
                          d,
                          !isPub,
                          !isPub ? roster.days[d]?.holidayName || 'วันหยุดนักขัตฤกษ์' : ''
                        )
                      }
                      className={`p-2 rounded-xl border text-center transition cursor-pointer ${
                        isPub
                          ? 'bg-rose-50 border-rose-300 text-rose-800 ring-1 ring-rose-300'
                          : isWknd
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-[10px] opacity-75">{THAI_DAYS_SHORT[dow]}</div>
                      <div className="text-sm font-bold">{d}</div>
                      <div className="text-[9px] truncate mt-0.5 font-medium">
                        {isPub ? roster.days[d]?.holidayName || 'นักขัตฯ' : isWknd ? 'หยุด' : 'ทำการ'}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between bg-indigo-50/70 border border-indigo-200 rounded-xl p-3.5">
                <div>
                  <div className="font-bold text-indigo-950">ฐานวันทำงานปกติสำหรับคิด OT</div>
                  <div className="text-[11px] text-indigo-700">
                    ค่าอัตโนมัติเดือนนี้ = {stdWorkDays} วัน (ปล่อยว่างเพื่อใช้ค่าอัตโนมัติ)
                  </div>
                </div>
                <input
                  type="number"
                  min={0}
                  max={31}
                  value={roster.standardWorkDaysOverride ?? ''}
                  placeholder={`${stdWorkDays}`}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    onChangeStdWorkDaysOverride(v === '' ? null : Math.max(0, parseInt(v, 10) || 0));
                  }}
                  className="w-20 bg-white border border-indigo-300 rounded-lg px-2.5 py-1.5 text-center font-bold text-indigo-900"
                />
              </div>
            </div>
          )}

          {/* TAB 2: STAFF & SIGNATORIES */}
          {tab === 'staff' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStaffGroupTab('RN')}
                    className={`px-3 py-1.5 rounded-xl font-semibold cursor-pointer ${
                      staffGroupTab === 'RN'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    พยาบาล ({staffList.filter((x) => x.group === 'RN').length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStaffGroupTab('NA')}
                    className={`px-3 py-1.5 rounded-xl font-semibold cursor-pointer ${
                      staffGroupTab === 'NA'
                        ? 'bg-teal-600 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    ผู้ช่วยเหลือคนไข้ ({staffList.filter((x) => x.group === 'NA').length})
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => addMember(staffGroupTab)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer"
                >
                  <UserPlus size={14} weight="bold" />
                  เพิ่มรายชื่อ
                </button>
              </div>

              <div className="space-y-2">
                {filteredStaff.map((m, idx) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-5 text-center font-bold text-slate-400">{idx + 1}</span>
                      <input
                        type="text"
                        value={m.name}
                        onChange={(e) => updateMember(m.id, { name: e.target.value })}
                        className="flex-1 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-semibold text-slate-800"
                      />
                      <input
                        type="text"
                        value={m.position}
                        onChange={(e) => updateMember(m.id, { position: e.target.value })}
                        className="w-36 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-700"
                      />
                      <button
                        type="button"
                        onClick={() => moveMember(m.id, -1)}
                        className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer"
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveMember(m.id, 1)}
                        className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer"
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeMember(m.id)}
                        className="p-1.5 rounded-lg hover:bg-rose-100 text-rose-600 cursor-pointer"
                      >
                        <Trash size={14} />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pl-7">
                      <select
                        value={m.roleType}
                        onChange={(e) => {
                          const role = e.target.value as StaffRoleType;
                          updateMember(m.id, {
                            roleType: role,
                            calculatesOT: role === 'rotating',
                            allowedShifts: role === 'rotating' ? m.allowedShifts : ['ช'],
                          });
                        }}
                        className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-medium"
                      >
                        <option value="rotating">ขึ้นเวรหมุนเวียน (ช / บ / ด)</option>
                        <option value="fixed_ward">ประจำวอร์ด เช้า จ.-ศ. (เว้นนักขัตฯ)</option>
                        <option value="fixed_clinic">เข้าเฉพาะคลินิกอนามัยครอบครัว (จ.-ศ.)</option>
                      </select>

                      <div className="flex items-center gap-3">
                        {m.roleType === 'rotating' && (
                          <div className="flex items-center gap-1">
                            <span className="text-[11px] text-slate-500">กะที่ลงได้:</span>
                            {(['ช', 'บ', 'ด'] as const).map((sh) => {
                              const ok = m.allowedShifts.includes(sh);
                              return (
                                <button
                                  key={sh}
                                  type="button"
                                  onClick={() => toggleAllowedShift(m.id, sh)}
                                  className={`w-6 h-6 rounded-md font-bold text-xs border cursor-pointer ${
                                    ok
                                      ? 'bg-indigo-600 text-white border-indigo-600'
                                      : 'bg-rose-50 text-rose-500 border-rose-200 line-through'
                                  }`}
                                >
                                  {sh}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={m.calculatesOT}
                            onChange={(e) => updateMember(m.id, { calculatesOT: e.target.checked })}
                            className="rounded"
                          />
                          คิด OT
                        </label>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Ward Info & Signatories */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
                <div className="font-bold text-slate-800">ชื่อหอผู้ป่วยและผู้ลงนามท้ายใบตารางเวร</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-0.5">ชื่อหอผู้ป่วย</label>
                    <input
                      type="text"
                      value={wardName}
                      onChange={(e) => {
                        setWardName(e.target.value);
                        onSaveStaffAndWard(staffList, sig, e.target.value, bedCount);
                      }}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-0.5">จำนวนเตียง</label>
                    <input
                      type="number"
                      value={bedCount}
                      onChange={(e) => {
                        const v = parseInt(e.target.value, 10) || 24;
                        setBedCount(v);
                        onSaveStaffAndWard(staffList, sig, wardName, v);
                      }}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-0.5">หัวหน้างาน</label>
                    <input
                      type="text"
                      value={sig.headWard}
                      onChange={(e) => {
                        const next = { ...sig, headWard: e.target.value };
                        setSig(next);
                        onSaveStaffAndWard(staffList, next, wardName, bedCount);
                      }}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-0.5">ผู้ตรวจสอบ</label>
                    <input
                      type="text"
                      value={sig.reviewer}
                      onChange={(e) => {
                        const next = { ...sig, reviewer: e.target.value };
                        setSig(next);
                        onSaveStaffAndWard(staffList, next, wardName, bedCount);
                      }}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[11px] text-slate-500 mb-0.5">หัวหน้าพยาบาล</label>
                    <input
                      type="text"
                      value={sig.headNurse}
                      onChange={(e) => {
                        const next = { ...sig, headNurse: e.target.value };
                        setSig(next);
                        onSaveStaffAndWard(staffList, next, wardName, bedCount);
                      }}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: RULES & HEADCOUNT */}
          {tab === 'rules' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                <div className="font-bold text-slate-800">เงื่อนไขการจัดตารางเวร</div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rules.forbidConsecutive16h}
                    onChange={(e) => setRule('forbidConsecutive16h', e.target.checked)}
                    className="rounded accent-indigo-600"
                  />
                  <span>ห้ามเวรติดกัน 2 กะ 16 ชม. รวด (ห้าม บ่าย→ดึก ข้ามคืน และห้ามควบ ช/บ)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rules.allowDoubleNightAfternoon}
                    onChange={(e) => setRule('allowDoubleNightAfternoon', e.target.checked)}
                    className="rounded accent-indigo-600"
                  />
                  <span>อนุญาตให้จัดเวรควบ ด/บ (พักคั่น 8 ชม.) เมื่อมีคนขอหยุดหลายคนจนกะไม่พอ</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rules.clinicExtraOnlyThursday}
                    onChange={(e) => setRule('clinicExtraOnlyThursday', e.target.checked)}
                    className="rounded accent-indigo-600"
                  />
                  <span>คลินิกอนามัยครอบครัวเพิ่มได้เฉพาะวันพฤหัสบดี (+1 คน)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rules.forceMorningOnWayRequest}
                    onChange={(e) => setRule('forceMorningOnWayRequest', e.target.checked)}
                    className="rounded accent-indigo-600"
                  />
                  <span>ขอเวย์บังคับลงเป็นเวรเช้า (ช) อัตโนมัติ</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rules.autoCoverRefer}
                    onChange={(e) => setRule('autoCoverRefer', e.target.checked)}
                    className="rounded accent-indigo-600"
                  />
                  <span>เมื่อมีเคสรีเฟอร์ พยายามจัดคนมาขึ้นแทนในกะนั้น</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rules.otPreferSatSunMonHoliday}
                    onChange={(e) => setRule('otPreferSatSunMonHoliday', e.target.checked)}
                    className="rounded accent-indigo-600"
                  />
                  <span>OT เช้าเน้นวัน เสาร์ / อาทิตย์ / จันทร์ / วันหยุดนักขัตฤกษ์ก่อน</span>
                </label>

                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-slate-200">
                    <span>ขอเวรสูงสุด/คน:</span>
                    <input
                      type="number"
                      min={1}
                      max={15}
                      value={rules.maxRequestsPerPerson}
                      onChange={(e) =>
                        setRule('maxRequestsPerPerson', Math.max(1, parseInt(e.target.value, 10) || 5))
                      }
                      className="w-14 text-center font-bold border border-slate-200 rounded py-0.5"
                    />
                  </div>
                  <div className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-slate-200">
                    <span>ดึกติดกันสูงสุด (คืน):</span>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={rules.maxConsecutiveNightShifts}
                      onChange={(e) =>
                        setRule(
                          'maxConsecutiveNightShifts',
                          Math.max(1, parseInt(e.target.value, 10) || 2)
                        )
                      }
                      className="w-14 text-center font-bold border border-slate-200 rounded py-0.5"
                    />
                  </div>
                </div>
              </div>

              {/* Headcounts */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                <div className="font-bold text-slate-800">จำนวนคนขั้นต่ำต่อกะ</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-slate-200">
                    <span>RN เช้าวอร์ด (จ-ศ)</span>
                    <input
                      type="number"
                      min={0}
                      value={rules.rnWeekdayWardM}
                      onChange={(e) => setRule('rnWeekdayWardM', parseInt(e.target.value, 10) || 0)}
                      className="w-12 text-center font-bold"
                    />
                  </label>
                  <label className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-slate-200">
                    <span>RN เช้าวอร์ด (วันหยุด)</span>
                    <input
                      type="number"
                      min={0}
                      value={rules.rnHolidayWardM}
                      onChange={(e) => setRule('rnHolidayWardM', parseInt(e.target.value, 10) || 0)}
                      className="w-12 text-center font-bold"
                    />
                  </label>
                  <label className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-slate-200">
                    <span>RN บ่าย / ดึก</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        value={rules.rnAfternoon}
                        onChange={(e) => setRule('rnAfternoon', parseInt(e.target.value, 10) || 0)}
                        className="w-9 text-center font-bold border-b border-slate-300"
                      />
                      <span>/</span>
                      <input
                        type="number"
                        min={0}
                        value={rules.rnNight}
                        onChange={(e) => setRule('rnNight', parseInt(e.target.value, 10) || 0)}
                        className="w-9 text-center font-bold border-b border-slate-300"
                      />
                    </div>
                  </label>
                  <label className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-slate-200">
                    <span>NA เช้า / บ่าย / ดึก</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        value={rules.naWeekdayWardM}
                        onChange={(e) => setRule('naWeekdayWardM', parseInt(e.target.value, 10) || 0)}
                        className="w-8 text-center font-bold border-b border-slate-300"
                      />
                      <span>/</span>
                      <input
                        type="number"
                        min={0}
                        value={rules.naAfternoon}
                        onChange={(e) => setRule('naAfternoon', parseInt(e.target.value, 10) || 0)}
                        className="w-8 text-center font-bold border-b border-slate-300"
                      />
                      <span>/</span>
                      <input
                        type="number"
                        min={0}
                        value={rules.naNight}
                        onChange={(e) => setRule('naNight', parseInt(e.target.value, 10) || 0)}
                        className="w-8 text-center font-bold border-b border-slate-300"
                      />
                    </div>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: OT TABLE & PATTERN */}
          {tab === 'ot' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                <div className="font-bold text-slate-800">ตารางโควตา OT (ช * บด)</div>
                <p className="text-[11px] text-slate-500">
                  ใส่เวรเช้ามาก่อน แล้วแบ่งส่วนที่เหลือเข้า ดึก/บ่าย ตามช่วงจำนวน OT รวม
                </p>
                <div className="space-y-1.5">
                  {rules.otQuotaTable.map((row, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between bg-white border border-slate-200 rounded-lg px-3 py-1.5"
                    >
                      <span>
                        OT <strong>{row.minOt} – {row.maxOt}</strong> เวร
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500">บ่าย/ดึก =</span>
                        <input
                          type="number"
                          min={0}
                          max={15}
                          value={row.bdQuota}
                          onChange={(e) => {
                            const next = [...rules.otQuotaTable];
                            next[idx] = {
                              ...row,
                              bdQuota: Math.max(0, parseInt(e.target.value, 10) || 0),
                            };
                            setRule('otQuotaTable', next);
                          }}
                          className="w-14 text-center font-bold text-red-700 border border-slate-300 rounded py-0.5"
                        />
                        <span className="text-[11px] text-slate-400">
                          (เช่น {row.minOt} → {Math.max(0, row.minOt - row.bdQuota)}*{row.bdQuota})
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                <div className="font-bold text-slate-800">แพทเทิร์นหมุนเวียน (โหมดตารางในฝัน/แพทเทิร์น)</div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">
                    แพทเทิร์น RN (ใช้ - แทนวันหยุด)
                  </label>
                  <input
                    type="text"
                    defaultValue={rules.rnPattern.map((x) => x || '-').join(', ')}
                    onBlur={(e) => setRule('rnPattern', parsePattern(e.target.value))}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">
                    แพทเทิร์น NA (ใช้ - แทนวันหยุด)
                  </label>
                  <input
                    type="text"
                    defaultValue={rules.naPattern.map((x) => x || '-').join(', ')}
                    onBlur={(e) => setRule('naPattern', parsePattern(e.target.value))}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
