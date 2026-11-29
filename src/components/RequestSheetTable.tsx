import React, { useState } from 'react';
import {
  CalendarX,
  Compass,
  SunHorizon,
  CloudSun,
  MoonStars,
  Eraser,
  MagicWand,
  FirstAidKit,
  Baby,
  SuitcaseRolling,
  Trash,
  UsersThree,
} from '@phosphor-icons/react';
import { CellData, MonthRoster, StaffGroup, StaffMember } from '../types';
import {
  getDayOfWeek,
  getDaysInMonth,
  isWeekendDay,
  THAI_DAYS_SHORT,
  THAI_MONTHS,
} from '../constants/thaiCalendar';
import { calculateStaffSummary, getCell } from '../utils/otCalculator';

export type RequestBrush =
  | 'req_off'
  | 'req_way'
  | 'req_meeting'
  | 'req_m'
  | 'req_a'
  | 'req_n'
  | 'clinic_c'
  | 'clinic_b'
  | 'leave'
  | 'clear';

interface Props {
  roster: MonthRoster;
  viewGroup: 'ALL' | StaffGroup;
  onUpdateCell: (staffId: string, day: number, next: CellData) => void;
  onDayHeaderClick: (day: number) => void;
  onClearAllRequests: () => void;
  onGenerateFromRequests: () => void;
}

export const RequestSheetTable: React.FC<Props> = ({
  roster,
  viewGroup,
  onUpdateCell,
  onDayHeaderClick,
  onClearAllRequests,
  onGenerateFromRequests,
}) => {
  const [brush, setBrush] = useState<RequestBrush>('req_off');
  const totalDays = getDaysInMonth(roster.month, roster.yearBE);

  const handleCellTap = (staff: StaffMember, day: number) => {
    const cur = getCell(roster, staff.id, day);

    if (brush === 'clear') {
      onUpdateCell(staff.id, day, { shift: '', lockType: 'none' });
      return;
    }

    if (brush === 'req_off') {
      if (cur.lockType === 'req_off') {
        onUpdateCell(staff.id, day, { shift: '', lockType: 'none' });
      } else {
        onUpdateCell(staff.id, day, { shift: '', lockType: 'req_off' });
      }
      return;
    }

    if (brush === 'req_way') {
      if (cur.lockType === 'req_way') {
        onUpdateCell(staff.id, day, { shift: '', lockType: 'none' });
      } else {
        onUpdateCell(staff.id, day, { shift: 'ช', lockType: 'req_way' });
      }
      return;
    }

    if (brush === 'req_meeting') {
      if (cur.lockType === 'req_meeting') {
        onUpdateCell(staff.id, day, { shift: '', lockType: 'none' });
      } else {
        onUpdateCell(staff.id, day, { shift: 'ช', lockType: 'req_meeting' });
      }
      return;
    }

    if (brush === 'req_m') {
      if (cur.lockType === 'req_shift' && cur.shift === 'ช') {
        onUpdateCell(staff.id, day, { shift: '', lockType: 'none' });
      } else {
        onUpdateCell(staff.id, day, { shift: 'ช', lockType: 'req_shift' });
      }
      return;
    }

    if (brush === 'req_a') {
      if (!staff.allowedShifts.includes('บ')) return;
      if (cur.lockType === 'req_shift' && cur.shift === 'บ') {
        onUpdateCell(staff.id, day, { shift: '', lockType: 'none' });
      } else {
        onUpdateCell(staff.id, day, { shift: 'บ', lockType: 'req_shift' });
      }
      return;
    }

    if (brush === 'req_n') {
      if (!staff.allowedShifts.includes('ด')) return;
      if (cur.lockType === 'req_shift' && cur.shift === 'ด') {
        onUpdateCell(staff.id, day, { shift: '', lockType: 'none' });
      } else {
        onUpdateCell(staff.id, day, { shift: 'ด', lockType: 'req_shift' });
      }
      return;
    }

    if (brush === 'clinic_c' || brush === 'clinic_b') {
      const tag = brush === 'clinic_c' ? 'C' : 'B';
      if (cur.clinicTag === tag) {
        onUpdateCell(staff.id, day, { shift: '', lockType: 'none', clinicTag: '' });
      } else {
        onUpdateCell(staff.id, day, { shift: 'ช', lockType: 'admin_lock', clinicTag: tag });
      }
      return;
    }

    if (brush === 'leave') {
      if (cur.lockType === 'leave') {
        onUpdateCell(staff.id, day, { shift: '', lockType: 'none' });
      } else {
        onUpdateCell(staff.id, day, { shift: '', lockType: 'leave', leaveLabel: 'ลา' });
      }
    }
  };

  const renderGroupBlock = (group: StaffGroup) => {
    const staffList = roster.staff.filter((s) => s.group === group);
    return (
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden">
        <div
          className={`px-4 py-2.5 border-b border-slate-200 flex items-center justify-between ${
            group === 'RN'
              ? 'bg-gradient-to-r from-sky-50/90 via-indigo-50/60 to-violet-50/60'
              : 'bg-gradient-to-r from-teal-50/90 via-emerald-50/60 to-cyan-50/60'
          }`}
        >
          <span className="text-xs sm:text-sm font-bold text-slate-800">
            {group === 'RN'
              ? `ใบขอเวร พยาบาลวิชาชีพ (RN) — ${THAI_MONTHS[roster.month - 1]} ${roster.yearBE}`
              : `ใบขอเวร ผู้ช่วยเหลือคนไข้ (NA) — ${THAI_MONTHS[roster.month - 1]} ${roster.yearBE}`}
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-white/90 border border-slate-200 text-[11px] font-semibold text-slate-600">
            โควตาคำขอสูงสุด {roster.rules.maxRequestsPerPerson} เวร / คน
          </span>
        </div>

        <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs select-none">
          <thead>
            <tr className="bg-white text-black">
              <th rowSpan={2} className="border border-slate-400 px-1.5 py-1 w-8 text-center font-bold">
                ที่
              </th>
              <th rowSpan={2} className="border border-slate-400 px-2.5 py-1 min-w-[180px] text-left font-bold">
                ชื่อ - สกุล
              </th>
              <th rowSpan={2} className="border border-slate-400 px-2 py-1 min-w-[110px] text-left font-bold">
                ตำแหน่ง
              </th>
              <th colSpan={totalDays} className="border border-slate-400 py-1 text-center font-bold">
                วันที่ปฏิบัติงาน ({THAI_MONTHS[roster.month - 1]} {roster.yearBE}) — คลิกเลขวันที่เพื่อตั้งวันหยุดนักขัตฯ
              </th>
              <th rowSpan={2} className="border border-slate-400 px-2 py-1 w-16 text-center font-bold bg-slate-50">
                คำขอ
              </th>
            </tr>
            <tr>
              {Array.from({ length: totalDays }, (_, idx) => {
                const d = idx + 1;
                const dow = getDayOfWeek(d, roster.month, roster.yearBE);
                const isHol =
                  isWeekendDay(d, roster.month, roster.yearBE) ||
                  Boolean(roster.days[d]?.isPublicHoliday);
                const extraThu = Boolean(roster.days[d]?.extraClinicThu && dow === 4 && !isHol);

                return (
                  <th
                    key={d}
                    onClick={() => onDayHeaderClick(d)}
                    title={roster.days[d]?.holidayName || `วันที่ ${d} (${THAI_DAYS_SHORT[dow]})`}
                    className={`border border-slate-300 w-7 min-w-[28px] py-0.5 text-center cursor-pointer hover:brightness-95 ${
                      isHol ? 'bg-amber-200/80 text-amber-950' : 'bg-white text-slate-700'
                    }`}
                  >
                    <div className="text-[9px] leading-none font-normal opacity-75">
                      {THAI_DAYS_SHORT[dow]}
                    </div>
                    <div className="text-xs font-bold leading-tight">{d}</div>
                    {extraThu && group === 'RN' && (
                      <div className="text-[8px] leading-none font-bold text-emerald-800">+1C</div>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {staffList.map((s, idx) => {
              const sum = calculateStaffSummary(roster, s);
              const over = sum.requestCount > roster.rules.maxRequestsPerPerson;
              const isFixed = s.roleType !== 'rotating';

              return (
                <tr key={s.id} className="hover:bg-slate-50/70">
                  <td className="border border-slate-400 px-1.5 py-1 text-center">{idx + 1}</td>
                  <td className="border border-slate-400 px-2.5 py-1 whitespace-nowrap font-medium text-black">
                    {s.name}
                    {s.roleType === 'fixed_clinic' && (
                      <span className="ml-1.5 text-[10px] text-emerald-700 font-semibold">
                        (อนามัยฯ)
                      </span>
                    )}
                    {s.roleType === 'fixed_ward' && (
                      <span className="ml-1.5 text-[10px] text-sky-700 font-semibold">
                        (เข้าวอร์ด)
                      </span>
                    )}
                    {!s.allowedShifts.includes('ด') && s.roleType === 'rotating' && (
                      <span className="ml-1.5 text-[10px] text-rose-600 font-semibold">(งดดึก)</span>
                    )}
                  </td>
                  <td className="border border-slate-400 px-2 py-1 whitespace-nowrap text-slate-700">
                    {s.position}
                  </td>

                  {Array.from({ length: totalDays }, (_, dIdx) => {
                    const d = dIdx + 1;
                    const c = getCell(roster, s.id, d);

                    // หน้าโล่ง: แสดงเฉพาะคำขอ/ล็อก/ลา/คลินิก C-B (ไม่แสดงเวรที่ Gen ไว้)
                    const isRequestOrLock =
                      c.lockType !== 'none' || c.clinicTag === 'C' || c.clinicTag === 'B';

                    let display = '';
                    let cellClass = 'bg-white text-black hover:bg-indigo-50/60';

                    if (isRequestOrLock) {
                      if (c.lockType === 'req_off') {
                        display = 'หยุด';
                        cellClass = 'bg-rose-50 text-rose-700 font-bold text-[10px]';
                      } else if (c.lockType === 'req_way') {
                        display = 'เวย์(ช)';
                        cellClass = 'bg-teal-50 text-teal-800 font-bold text-[9px]';
                      } else if (c.lockType === 'req_meeting') {
                        display = 'ประชุม';
                        cellClass = 'bg-violet-50 text-violet-800 font-bold text-[9px]';
                      } else if (c.lockType === 'leave') {
                        display = c.leaveLabel || 'ลา';
                        cellClass = 'bg-slate-200 text-slate-800 font-bold text-[10px]';
                      } else if (c.clinicTag === 'C' || c.clinicTag === 'B') {
                        display = `${c.shift || 'ช'}(${c.clinicTag})`;
                        cellClass = 'bg-emerald-50 text-emerald-800 font-bold text-[9.5px]';
                      } else if (c.lockType === 'req_shift' || c.lockType === 'admin_lock') {
                        display = c.shift || 'ล็อก';
                        cellClass = 'bg-indigo-50 text-indigo-800 font-bold';
                      }
                    } else if (isFixed) {
                      const isHol =
                        isWeekendDay(d, roster.month, roster.yearBE) ||
                        Boolean(roster.days[d]?.isPublicHoliday);
                      if (!isHol) {
                        display = 'ช';
                        cellClass = 'bg-slate-50/60 text-slate-400';
                      }
                    }

                    return (
                      <td
                        key={d}
                        onClick={() => handleCellTap(s, d)}
                        className={`border border-slate-400 h-8 px-0.5 text-center cursor-pointer transition ${cellClass}`}
                      >
                        {display}
                      </td>
                    );
                  })}

                  <td
                    className={`border border-slate-400 px-1.5 py-1 text-center font-bold ${
                      over
                        ? 'bg-rose-100 text-rose-700'
                        : sum.requestCount > 0
                        ? 'bg-indigo-50 text-indigo-800'
                        : 'text-slate-400'
                    }`}
                  >
                    {isFixed ? '—' : `${sum.requestCount}/${roster.rules.maxRequestsPerPerson}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>
    );
  };

  const brushButtons: {
    id: RequestBrush;
    label: string;
    icon: React.ReactNode;
    activeClass: string;
  }[] = [
    {
      id: 'req_off',
      label: 'ขอหยุด',
      icon: <CalendarX size={15} weight="duotone" />,
      activeClass: 'bg-rose-600 text-white border-rose-600',
    },
    {
      id: 'req_way',
      label: 'ขอเวย์ (บังคับ ช)',
      icon: <Compass size={15} weight="duotone" />,
      activeClass: 'bg-teal-600 text-white border-teal-600',
    },
    {
      id: 'req_meeting',
      label: 'ขอประชุม',
      icon: <UsersThree size={15} weight="duotone" />,
      activeClass: 'bg-violet-600 text-white border-violet-600',
    },
    {
      id: 'req_m',
      label: 'ขอเช้า (ช)',
      icon: <SunHorizon size={15} weight="duotone" />,
      activeClass: 'bg-sky-600 text-white border-sky-600',
    },
    {
      id: 'req_a',
      label: 'ขอบ่าย (บ)',
      icon: <CloudSun size={15} weight="duotone" />,
      activeClass: 'bg-amber-600 text-white border-amber-600',
    },
    {
      id: 'req_n',
      label: 'ขอดึก (ด)',
      icon: <MoonStars size={15} weight="duotone" />,
      activeClass: 'bg-indigo-600 text-white border-indigo-600',
    },
    {
      id: 'clinic_c',
      label: 'คลินิก C',
      icon: <FirstAidKit size={15} weight="duotone" />,
      activeClass: 'bg-emerald-600 text-white border-emerald-600',
    },
    {
      id: 'clinic_b',
      label: 'นมแม่ B',
      icon: <Baby size={15} weight="duotone" />,
      activeClass: 'bg-pink-600 text-white border-pink-600',
    },
    {
      id: 'leave',
      label: 'ลาพักผ่อน',
      icon: <SuitcaseRolling size={15} weight="duotone" />,
      activeClass: 'bg-slate-700 text-white border-slate-700',
    },
    {
      id: 'clear',
      label: 'ลบคำขอ',
      icon: <Eraser size={15} weight="duotone" />,
      activeClass: 'bg-slate-900 text-white border-slate-900',
    },
  ];

  return (
    <div className="space-y-3">
      {/* Request Input Action Bar */}
      <div className="bg-white/95 backdrop-blur border border-slate-200/90 rounded-2xl p-2.5 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-bold text-slate-600 px-1">คำขอ:</span>
          {brushButtons.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setBrush(b.id)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl font-semibold border transition cursor-pointer ${
                brush === b.id
                  ? `${b.activeClass} shadow-xs`
                  : 'bg-slate-50/90 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              {b.icon}
              {b.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClearAllRequests}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 text-xs font-semibold cursor-pointer"
          >
            <Trash size={14} weight="duotone" />
            ล้างคำขอ
          </button>
          <button
            type="button"
            onClick={onGenerateFromRequests}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-xs font-bold shadow-xs cursor-pointer"
          >
            <MagicWand size={15} weight="duotone" />
            Gen ตารางเวรจากคำขอนี้
          </button>
        </div>
      </div>

      {(viewGroup === 'ALL' || viewGroup === 'RN') && renderGroupBlock('RN')}
      {(viewGroup === 'ALL' || viewGroup === 'NA') && renderGroupBlock('NA')}
    </div>
  );
};
