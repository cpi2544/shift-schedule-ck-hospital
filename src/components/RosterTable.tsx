import React from 'react';
import {
  LockKey,
  CalendarX,
  Compass,
  Ambulance,
  PushPin,
  UsersThree,
} from '@phosphor-icons/react';
import {
  MonthRoster,
  StaffGroup,
  StaffMember,
  ValidationCellRef,
} from '../types';
import {
  getDayOfWeek,
  getDaysInMonth,
  isWeekendDay,
  THAI_DAYS_SHORT,
  THAI_MONTHS,
} from '../constants/thaiCalendar';
import {
  buildAutoClinicRemark,
  calculateStaffSummary,
  getCell,
  getDayTargetsAndActuals,
} from '../utils/otCalculator';
import { calculateGroupPay, DEFAULT_PAY_RATES, PayRatesConfig } from '../utils/payCalculator';

interface Props {
  roster: MonthRoster;
  group: StaffGroup;
  readOnly?: boolean;
  showRightFormulaBlock?: boolean;
  showPayColumns?: boolean;
  payRates?: PayRatesConfig;
  selectedRegenDays?: number[];
  highlightedRefs: ValidationCellRef[];
  onCellClick?: (staff: StaffMember, day: number) => void;
  onDayHeaderClick?: (day: number) => void;
  onUpdateStaffDebt?: (staffId: string, field: 'wardDebt' | 'debtWard', val: number) => void;
  onUpdateManualOtSplit?: (
    staffId: string,
    split: { m: number; n: number; a: number } | null
  ) => void;
  onUpdateCustomRemark?: (group: StaffGroup, text: string) => void;
}

export const RosterTable: React.FC<Props> = ({
  roster,
  group,
  readOnly = false,
  showRightFormulaBlock = true,
  showPayColumns = false,
  payRates = DEFAULT_PAY_RATES,
  selectedRegenDays = [],
  highlightedRefs,
  onCellClick,
  onDayHeaderClick,
  onUpdateStaffDebt,
  onUpdateManualOtSplit,
  onUpdateCustomRemark,
}) => {
  const totalDays = getDaysInMonth(roster.month, roster.yearBE);
  const staffList = roster.staff.filter((s) => s.group === group);
  const summaries = staffList.map((s) => calculateStaffSummary(roster, s));
  const groupPay = showPayColumns ? calculateGroupPay(roster, group, payRates) : null;
  const trailingBlankCols = (showRightFormulaBlock ? 13 : 3) + (showPayColumns ? 3 : 0);

  const isCellHighlighted = (staffId: string, day: number) =>
    highlightedRefs.some(
      (r) =>
        (r.staffId === staffId && r.day === day) ||
        (r.staffId === staffId && r.day === undefined) ||
        (r.group === group && r.day === day && !r.staffId)
    );

  const groupTotalShifts = summaries.reduce((a, b) => a + b.totalShifts, 0);
  const groupTotalWardDebt = staffList.reduce((a, s) => a + (s.wardDebt || 0), 0);
  const groupTotalDebtWard = staffList.reduce((a, s) => a + (s.debtWard || 0), 0);
  const groupTotalOt = summaries.reduce((a, b) => a + b.otTotal, 0);
  const groupM = summaries.reduce((a, b) => a + b.countM, 0);
  const groupN = summaries.reduce((a, b) => a + b.countN, 0);
  const groupA = summaries.reduce((a, b) => a + b.countA, 0);
  const groupNADouble = summaries.reduce((a, b) => a + b.countNA_Double, 0);
  const groupMADouble = summaries.reduce((a, b) => a + b.countMA_Double, 0);
  const groupBD = summaries.reduce((a, b) => a + b.totalBD, 0);

  const groupOtM = summaries.reduce(
    (acc, s, i) => acc + (staffList[i].calculatesOT ? s.otM : 0),
    0
  );
  const groupOtN = summaries.reduce(
    (acc, s, i) => acc + (staffList[i].calculatesOT ? s.otN : 0),
    0
  );
  const groupOtA = summaries.reduce(
    (acc, s, i) => acc + (staffList[i].calculatesOT ? s.otA : 0),
    0
  );

  const peopleOtM = summaries.filter((s, i) => staffList[i].calculatesOT && s.otM > 0).length;
  const peopleOtA = summaries.filter((s, i) => staffList[i].calculatesOT && s.otA > 0).length;
  const peopleOtN = summaries.filter((s, i) => staffList[i].calculatesOT && s.otN > 0).length;

  const dayStats = Array.from({ length: totalDays }, (_, i) =>
    getDayTargetsAndActuals(roster, group, i + 1)
  );

  const sumClinicM = dayStats.reduce((a, b) => a + b.actualClinicM, 0);
  const sumWardM = dayStats.reduce((a, b) => a + b.actualWardM, 0);
  const sumActualA = dayStats.reduce((a, b) => a + b.actualA, 0);
  const sumActualN = dayStats.reduce((a, b) => a + b.actualN, 0);
  const grandTotalDaily = sumClinicM + sumWardM + sumActualA + sumActualN;
  const netBDShifts = Math.max(0, sumActualA + sumActualN - groupOtN - groupOtA);

  const autoRemark = buildAutoClinicRemark(roster, group);
  const customRemark = group === 'RN' ? roster.customRemarkRN || '' : roster.customRemarkNA || '';

  return (
    <div className="bg-white border border-slate-300 rounded-xl shadow-xs overflow-x-auto">
      {/* Classic Excel Sheet Title */}
      <div className="px-4 py-2 text-center border-b border-slate-300 bg-white">
        <span className="text-sm font-bold text-black">
          ตารางเวรประจำเดือน &nbsp; {THAI_MONTHS[roster.month - 1]} &nbsp;&nbsp; พ.ศ.{' '}
          {roster.yearBE} &nbsp;&nbsp;&nbsp; หอผู้ป่วย &nbsp; {roster.wardName} &nbsp;&nbsp;&nbsp;
          จำนวน &nbsp; {roster.bedCount} &nbsp; เตียง
        </span>
      </div>

      {/* Classic Basic Excel Grid */}
      <table className="w-full border-collapse text-xs text-black select-none">
        <thead>
          <tr className="bg-white">
            <th
              rowSpan={2}
              className="sticky left-0 z-20 bg-white border border-slate-400 px-1.5 py-1 w-7 text-center font-bold"
            >
              ที่
            </th>
            <th
              rowSpan={2}
              className="sticky left-7 z-20 bg-white border border-slate-400 px-2 py-1 min-w-[170px] text-left font-bold"
            >
              ชื่อ - สกุล
            </th>
            <th
              rowSpan={2}
              className="border border-slate-400 px-2 py-1 min-w-[115px] text-left font-bold"
            >
              ตำแหน่ง
            </th>
            <th colSpan={totalDays} className="border border-slate-400 py-1 text-center font-bold">
              วันที่ปฏิบัติงาน
            </th>
            <th rowSpan={2} className="border border-slate-400 px-1 py-1 w-11 text-center font-bold">
              วันทำงาน
            </th>
            <th rowSpan={2} className="border border-slate-400 px-1 py-1 w-10 text-center font-bold">
              wardติด
            </th>
            <th rowSpan={2} className="border border-slate-400 px-1 py-1 w-10 text-center font-bold">
              ติดward
            </th>
            <th rowSpan={2} className="border border-slate-400 px-1 py-1 w-9 text-center font-bold">
              OT
            </th>

            {showRightFormulaBlock && (
              <>
                <th className="border border-slate-400 px-1 py-0.5 text-center font-bold">ช</th>
                <th className="border border-slate-400 px-1 py-0.5 text-center font-bold">ด</th>
                <th className="border border-slate-400 px-1 py-0.5 text-center font-bold">บ</th>
                <th className="border border-slate-400 px-1 py-0.5 text-center font-bold">ด/บ</th>
                <th className="border border-slate-400 px-1 py-0.5 text-center font-bold">ช/บ</th>
                <th rowSpan={2} className="border border-slate-400 px-1 py-1 text-center font-bold">
                  รวม
                </th>
                <th rowSpan={2} className="border border-slate-400 px-1 py-1 text-center font-bold">
                  บ/ด
                </th>
                <th colSpan={3} className="border border-slate-400 px-1 py-0.5 text-center font-bold bg-slate-50">
                  OT แยกกะ
                </th>
              </>
            )}

            {showPayColumns && (
              <>
                <th
                  rowSpan={2}
                  className="border border-slate-400 px-1.5 py-1 min-w-[76px] text-center font-bold bg-sky-100 text-sky-950"
                >
                  ค่าเวรปกติ
                </th>
                <th
                  rowSpan={2}
                  className="border border-slate-400 px-1.5 py-1 min-w-[76px] text-center font-bold bg-amber-100 text-amber-950"
                >
                  ค่า OT
                </th>
                <th
                  rowSpan={2}
                  className="border border-slate-400 px-1.5 py-1 min-w-[82px] text-center font-bold bg-emerald-100 text-emerald-950"
                >
                  รวมค่าเวร
                </th>
              </>
            )}
          </tr>

          <tr>
            {Array.from({ length: totalDays }, (_, idx) => {
              const d = idx + 1;
              const dow = getDayOfWeek(d, roster.month, roster.yearBE);
              const isWknd = isWeekendDay(d, roster.month, roster.yearBE);
              const isPub = Boolean(roster.days[d]?.isPublicHoliday);
              const isHol = isWknd || isPub;
              const extraThu = Boolean(roster.days[d]?.extraClinicThu && dow === 4 && !isHol);
              const isDayHighlighted = highlightedRefs.some(
                (r) => r.day === d && (!r.group || r.group === group) && !r.staffId
              );
              const isSelectedForRegen = selectedRegenDays.includes(d);

              return (
                <th
                  key={d}
                  onClick={() => !readOnly && onDayHeaderClick?.(d)}
                  title={
                    isSelectedForRegen
                      ? `วันที่ ${d}: เลือกไว้สำหรับสุ่มสับเวรใหม่`
                      : isPub
                      ? `วันที่ ${d} (${THAI_DAYS_SHORT[dow]}): ${roster.days[d]?.holidayName || 'วันหยุดนักขัตฤกษ์'}`
                      : `วันที่ ${d} (${THAI_DAYS_SHORT[dow]})${!readOnly ? ' — คลิกตั้งวันหยุดหรือสับเวรเฉพาะวันนี้' : ''}`
                  }
                  className={`border border-slate-400 min-w-[27px] w-7 py-0.5 text-center transition ${
                    !readOnly ? 'cursor-pointer hover:brightness-95' : ''
                  } ${
                    isSelectedForRegen
                      ? 'bg-violet-600 text-white'
                      : isDayHighlighted
                      ? 'bg-rose-200 text-rose-950'
                      : isHol
                      ? 'bg-[#ffff00] text-black'
                      : 'bg-white text-black'
                  }`}
                >
                  <div
                    className={`text-[9px] leading-none font-normal ${
                      isSelectedForRegen ? 'text-violet-100' : 'text-slate-600'
                    }`}
                  >
                    {THAI_DAYS_SHORT[dow]}
                  </div>
                  <div className="text-xs font-bold leading-tight">{d}</div>
                  {extraThu && group === 'RN' && !isSelectedForRegen && (
                    <div className="text-[8px] font-bold text-emerald-800 leading-none">+1C</div>
                  )}
                </th>
              );
            })}

            {showRightFormulaBlock && (
              <>
                <th className="border border-slate-400 bg-[#ffff00] px-1 py-0.5 text-center font-bold w-7">
                  ช
                </th>
                <th className="border border-slate-400 bg-[#ffff00] px-1 py-0.5 text-center font-bold w-7">
                  ด
                </th>
                <th className="border border-slate-400 bg-[#ffff00] px-1 py-0.5 text-center font-bold w-7">
                  บ
                </th>
                <th className="border border-slate-400 bg-[#ffff00] px-1 py-0.5 text-center font-bold w-7">
                  ด/บ
                </th>
                <th className="border border-slate-400 bg-[#ffff00] px-1 py-0.5 text-center font-bold w-7">
                  ช/บ
                </th>
                <th className="border border-slate-400 bg-slate-50 px-1 py-0.5 text-center font-bold w-7">
                  ช
                </th>
                <th className="border border-slate-400 bg-slate-50 px-1 py-0.5 text-center font-bold w-7">
                  ด
                </th>
                <th className="border border-slate-400 bg-slate-50 px-1 py-0.5 text-center font-bold w-7">
                  บ
                </th>
              </>
            )}
          </tr>
        </thead>

        <tbody>
          {staffList.map((s, sIdx) => {
            const sum = summaries[sIdx];
            return (
              <tr key={s.id} className="bg-white hover:bg-slate-50/80">
                <td className="sticky left-0 z-10 bg-white border border-slate-400 px-1.5 py-0.5 text-center">
                  {sIdx + 1}
                </td>
                <td className="sticky left-7 z-10 bg-white border border-slate-400 px-2 py-0.5 whitespace-nowrap font-medium">
                  {s.name}
                </td>
                <td className="border border-slate-400 px-2 py-0.5 whitespace-nowrap text-slate-800">
                  {s.position}
                </td>

                {/* Days 1..31 */}
                {Array.from({ length: totalDays }, (_, dIdx) => {
                  const d = dIdx + 1;
                  const c = getCell(roster, s.id, d);
                  const highlighted = isCellHighlighted(s.id, d);
                  const isSelectedDay = selectedRegenDays.includes(d);

                  const displayText = c.shift
                    ? c.shift
                    : c.lockType === 'leave'
                    ? c.leaveLabel || 'ลา'
                    : '';

                  return (
                    <td
                      key={d}
                      onClick={() => !readOnly && onCellClick?.(s, d)}
                      title={
                        [
                          `วันที่ ${d}: ${c.shift || (c.lockType === 'req_off' ? 'ขอหยุด' : 'หยุด')}`,
                          c.isOT ? 'เวร OT (วงกลม)' : '',
                          c.lockType === 'req_way' ? 'ขอเวย์ (บังคับเช้า • ไม่นับยอดด้านล่าง • ห้ามวง OT)' : '',
                          c.lockType === 'req_meeting' ? 'ขอประชุม (เวรเช้า • ไม่นับยอดด้านล่าง • ห้ามวง OT)' : '',
                          c.clinicTag ? `คลินิก ${c.clinicTag}` : '',
                          c.isRefer ? 'ติดรีเฟอร์' : '',
                        ]
                          .filter(Boolean)
                          .join(' • ')
                      }
                      className={`relative border border-slate-400 h-8 px-0 text-center text-black ${
                        !readOnly ? 'cursor-pointer hover:bg-sky-50/70' : ''
                      } ${
                        highlighted
                          ? 'ring-2 ring-inset ring-rose-600 bg-rose-50!'
                          : isSelectedDay
                          ? 'bg-violet-50/70'
                          : c.lockType === 'req_off'
                          ? 'bg-rose-50/45'
                          : ''
                      }`}
                    >
                      {!readOnly && (
                        <div className="absolute top-0 left-0.5 flex items-center">
                          {c.lockType === 'req_off' && (
                            <CalendarX size={8} weight="bold" className="text-rose-500" />
                          )}
                          {c.lockType === 'req_way' && (
                            <Compass size={8} weight="fill" className="text-teal-600" />
                          )}
                          {c.lockType === 'req_meeting' && (
                            <UsersThree size={8} weight="fill" className="text-violet-600" />
                          )}
                          {c.lockType === 'req_shift' && (
                            <PushPin size={8} weight="fill" className="text-indigo-500" />
                          )}
                          {c.lockType === 'admin_lock' && (
                            <LockKey size={8} weight="fill" className="text-slate-400" />
                          )}
                        </div>
                      )}

                      {c.isRefer && (
                        <div className="absolute top-0 right-0.5">
                          <Ambulance size={9} weight="fill" className="text-orange-600" />
                        </div>
                      )}

                      {/* Shift text — classic black text + black circle for OT */}
                      {c.isOT && c.shift ? (
                        <span className="inline-flex items-center justify-center w-[22px] h-[22px] rounded-full border-[1.5px] border-black font-semibold text-[11px] leading-none">
                          {displayText}
                        </span>
                      ) : (
                        <span className="font-medium text-xs leading-none">{displayText}</span>
                      )}

                      {(c.clinicTag === 'C' || c.clinicTag === 'B') && (
                        <span className="absolute bottom-0 right-0.5 text-[8px] font-bold text-emerald-800 leading-none">
                          {c.clinicTag}
                        </span>
                      )}
                    </td>
                  );
                })}

                {/* Classic Right Summary Block (AI..AW) */}
                <td className="border border-slate-400 px-1 py-0.5 text-center font-semibold">
                  {sum.totalShifts}
                </td>
                <td className="border border-slate-400 px-0.5 py-0.5 text-center">
                  {readOnly ? (
                    s.wardDebt || 0
                  ) : (
                    <input
                      type="number"
                      value={s.wardDebt || 0}
                      onChange={(e) =>
                        onUpdateStaffDebt?.(s.id, 'wardDebt', parseInt(e.target.value, 10) || 0)
                      }
                      className="w-8 text-center text-xs bg-transparent focus:bg-slate-50 focus:outline-none"
                    />
                  )}
                </td>
                <td className="border border-slate-400 px-0.5 py-0.5 text-center">
                  {readOnly ? (
                    s.debtWard || 0
                  ) : (
                    <input
                      type="number"
                      value={s.debtWard || 0}
                      onChange={(e) =>
                        onUpdateStaffDebt?.(s.id, 'debtWard', parseInt(e.target.value, 10) || 0)
                      }
                      className="w-8 text-center text-xs bg-transparent focus:bg-slate-50 focus:outline-none"
                    />
                  )}
                </td>
                <td className="border border-slate-400 px-1 py-0.5 text-center font-bold">
                  {sum.otTotal}
                </td>

                {showRightFormulaBlock && (
                  <>
                    <td className="border border-slate-400 px-1 py-0.5 text-center">{sum.countM}</td>
                    <td className="border border-slate-400 px-1 py-0.5 text-center bg-[#ffccff]">
                      {sum.countN}
                    </td>
                    <td className="border border-slate-400 px-1 py-0.5 text-center bg-[#ccffff]">
                      {sum.countA}
                    </td>
                    <td className="border border-slate-400 px-1 py-0.5 text-center">
                      {sum.countNA_Double}
                    </td>
                    <td className="border border-slate-400 px-1 py-0.5 text-center">
                      {sum.countMA_Double}
                    </td>
                    <td className="border border-slate-400 px-1 py-0.5 text-center font-bold">
                      {sum.totalShifts}
                    </td>
                    <td className="border border-slate-400 px-1 py-0.5 text-center">
                      {sum.totalBD}
                    </td>
                    <td className="border border-slate-400 px-0.5 py-0.5 text-center">
                      {s.calculatesOT ? (
                        readOnly ? (
                          sum.otM
                        ) : (
                          <input
                            type="number"
                            min={0}
                            value={sum.otM}
                            onChange={(e) =>
                              onUpdateManualOtSplit?.(s.id, {
                                m: Math.max(0, parseInt(e.target.value, 10) || 0),
                                n: sum.otN,
                                a: sum.otA,
                              })
                            }
                            className="w-6 text-center text-xs bg-transparent focus:bg-slate-50 focus:outline-none"
                          />
                        )
                      ) : (
                        ''
                      )}
                    </td>
                    <td className="border border-slate-400 px-0.5 py-0.5 text-center">
                      {s.calculatesOT ? (
                        readOnly ? (
                          sum.otN
                        ) : (
                          <input
                            type="number"
                            min={0}
                            value={sum.otN}
                            onChange={(e) =>
                              onUpdateManualOtSplit?.(s.id, {
                                m: sum.otM,
                                n: Math.max(0, parseInt(e.target.value, 10) || 0),
                                a: sum.otA,
                              })
                            }
                            className="w-6 text-center text-xs bg-transparent focus:bg-slate-50 focus:outline-none"
                          />
                        )
                      ) : (
                        ''
                      )}
                    </td>
                    <td className="border border-slate-400 px-0.5 py-0.5 text-center">
                      {s.calculatesOT ? (
                        readOnly ? (
                          sum.otA
                        ) : (
                          <input
                            type="number"
                            min={0}
                            value={sum.otA}
                            onChange={(e) =>
                              onUpdateManualOtSplit?.(s.id, {
                                m: sum.otM,
                                n: sum.otN,
                                a: Math.max(0, parseInt(e.target.value, 10) || 0),
                              })
                            }
                            className="w-6 text-center text-xs bg-transparent focus:bg-slate-50 focus:outline-none"
                          />
                        )
                      ) : (
                        ''
                      )}
                    </td>
                  </>
                )}

                {showPayColumns && groupPay && (
                  <>
                    <td className="border border-slate-400 px-1.5 py-0.5 text-right font-semibold bg-sky-50/70 text-sky-950 tabular-nums">
                      {groupPay.rows[sIdx].normalPayTotal.toLocaleString('th-TH')}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-0.5 text-right font-semibold bg-amber-50/80 text-amber-950 tabular-nums">
                      {groupPay.rows[sIdx].otPayTotal.toLocaleString('th-TH')}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-0.5 text-right font-bold bg-emerald-50/80 text-emerald-950 tabular-nums">
                      {groupPay.rows[sIdx].grandTotal.toLocaleString('th-TH')}
                    </td>
                  </>
                )}
              </tr>
            );
          })}

          {/* Classic Total Row Below Staff */}
          <tr className="bg-slate-50 font-bold">
            <td colSpan={3 + totalDays} className="border border-slate-400 px-2 py-1 text-right">
              รวม
            </td>
            <td className="border border-slate-400 px-1 py-1 text-center">{groupTotalShifts}</td>
            <td className="border border-slate-400 px-1 py-1 text-center">{groupTotalWardDebt}</td>
            <td className="border border-slate-400 px-1 py-1 text-center">{groupTotalDebtWard}</td>
            <td className="border border-slate-400 px-1 py-1 text-center">{groupTotalOt}</td>
            {showRightFormulaBlock && (
              <>
                <td className="border border-slate-400 px-1 py-1 text-center">{groupM}</td>
                <td className="border border-slate-400 px-1 py-1 text-center">{groupN}</td>
                <td className="border border-slate-400 px-1 py-1 text-center">{groupA}</td>
                <td className="border border-slate-400 px-1 py-1 text-center">{groupNADouble}</td>
                <td className="border border-slate-400 px-1 py-1 text-center">{groupMADouble}</td>
                <td className="border border-slate-400 px-1 py-1 text-center">
                  {groupTotalShifts}
                </td>
                <td className="border border-slate-400 px-1 py-1 text-center">{groupBD}</td>
                <td className="border border-slate-400 px-1 py-1 text-center">{groupOtM}</td>
                <td className="border border-slate-400 px-1 py-1 text-center">{groupOtN}</td>
                <td className="border border-slate-400 px-1 py-1 text-center">{groupOtA}</td>
              </>
            )}
            {showPayColumns && groupPay && (
              <>
                <td className="border border-slate-400 px-1.5 py-1 text-right bg-sky-100 text-sky-950 tabular-nums">
                  {groupPay.totalNormalPay.toLocaleString('th-TH')}
                </td>
                <td className="border border-slate-400 px-1.5 py-1 text-right bg-amber-100 text-amber-950 tabular-nums">
                  {groupPay.totalOtPay.toLocaleString('th-TH')}
                </td>
                <td className="border border-slate-400 px-1.5 py-1 text-right bg-emerald-100 text-emerald-950 tabular-nums">
                  {groupPay.grandTotal.toLocaleString('th-TH')}
                </td>
              </>
            )}
          </tr>

          {/* Classic Daily Summary Rows */}
          <tr>
            <td className="sticky left-0 bg-white border border-slate-400" />
            <td colSpan={2} className="border border-slate-400 px-2 py-1 font-bold">
              คลินิกอนามัยครอบครัว เวรเช้า
            </td>
            {dayStats.map((st) => (
              <td
                key={st.day}
                className={`border border-slate-400 px-0.5 py-1 text-center ${
                  st.actualClinicM < st.targetClinicM ? 'bg-rose-100 text-rose-700 font-bold' : ''
                }`}
              >
                {st.actualClinicM > 0 || st.actualClinicM < st.targetClinicM ? st.actualClinicM : ''}
              </td>
            ))}
            <td className="border border-slate-400 px-1 py-1 text-center font-bold">{sumClinicM}</td>
            <td colSpan={trailingBlankCols} className="border border-slate-300 bg-white" />
          </tr>

          <tr>
            <td className="sticky left-0 bg-white border border-slate-400" />
            <td colSpan={2} className="border border-slate-400 px-2 py-1 font-bold">
              รวมยอด เวรเช้า
            </td>
            {dayStats.map((st) => (
              <td
                key={st.day}
                className={`border border-slate-400 px-0.5 py-1 text-center ${
                  st.actualWardM < st.targetWardM ? 'bg-rose-100 text-rose-700 font-bold' : ''
                }`}
              >
                {st.actualWardM}
              </td>
            ))}
            <td className="border border-slate-400 px-1 py-1 text-center font-bold">{sumWardM}</td>
            <td colSpan={trailingBlankCols} className="border border-slate-300 bg-white" />
          </tr>

          <tr>
            <td className="sticky left-0 bg-white border border-slate-400" />
            <td colSpan={2} className="border border-slate-400 px-2 py-1 font-bold">
              เวรบ่าย
            </td>
            {dayStats.map((st) => (
              <td
                key={st.day}
                className={`border border-slate-400 px-0.5 py-1 text-center ${
                  st.actualA < st.targetA ? 'bg-rose-100 text-rose-700 font-bold' : ''
                }`}
              >
                {st.actualA}
              </td>
            ))}
            <td className="border border-slate-400 px-1 py-1 text-center font-bold">{sumActualA}</td>
            <td colSpan={trailingBlankCols} className="border border-slate-300 bg-white" />
          </tr>

          <tr>
            <td className="sticky left-0 bg-white border border-slate-400" />
            <td colSpan={2} className="border border-slate-400 px-2 py-1 font-bold">
              เวรดึก
            </td>
            {dayStats.map((st) => (
              <td
                key={st.day}
                className={`border border-slate-400 px-0.5 py-1 text-center ${
                  st.actualN < st.targetN ? 'bg-rose-100 text-rose-700 font-bold' : ''
                }`}
              >
                {st.actualN}
              </td>
            ))}
            <td className="border border-slate-400 px-1 py-1 text-center font-bold">{sumActualN}</td>
            <td colSpan={trailingBlankCols} className="border border-slate-300 bg-white" />
          </tr>

          <tr>
            <td colSpan={3 + totalDays} className="border border-slate-400 px-2 py-1 text-right font-bold">
              รวม
            </td>
            <td className="border border-slate-400 px-1 py-1 text-center font-bold">
              {grandTotalDaily}
            </td>
            <td colSpan={trailingBlankCols} className="border border-slate-300 bg-white" />
          </tr>
        </tbody>
      </table>

      {/* Classic Official Footer Block */}
      <div className="px-4 py-3 bg-white border-t border-slate-300 text-xs text-black space-y-2">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
          <div className="lg:col-span-7 grid grid-cols-3 gap-2 pt-2 text-center">
            <div>
              <div>ลงชื่อ ....................................... หัวหน้างาน</div>
              <div className="mt-1">( {roster.signatories.headWard} )</div>
            </div>
            <div>
              <div>ลงชื่อ ....................................... ผู้ตรวจสอบ</div>
              <div className="mt-1">( {roster.signatories.reviewer} )</div>
            </div>
            <div>
              <div>ลงชื่อ ....................................... หัวหน้าพยาบาล</div>
              <div className="mt-1">( {roster.signatories.headNurse} )</div>
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-3 gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2 text-center">
            <div>
              <div className="text-[11px] text-slate-600">รวมจำนวน OT</div>
              <div className="font-bold text-sm">{groupTotalOt} เวร</div>
            </div>
            <div className="space-y-0.5 text-[11px]">
              <div>
                เวรเช้า <strong>{groupOtM} / {peopleOtM} คน</strong>
              </div>
              <div>
                เวรบ่าย <strong>{groupOtA} / {peopleOtA} คน</strong>
              </div>
              <div>
                เวรดึก <strong>{groupOtN} / {peopleOtN} คน</strong>
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-600">รวมจำนวนเวรบ่ายดึก</div>
              <div className="font-bold text-sm">{netBDShifts} เวร</div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200">
          <span className="font-bold">{group === 'RN' ? autoRemark : 'หมายเหตุ'}</span>
          {!readOnly && (
            <input
              type="text"
              value={customRemark}
              onChange={(e) => onUpdateCustomRemark?.(group, e.target.value)}
              placeholder="พิมพ์หมายเหตุเพิ่มเติม..."
              className="flex-1 min-w-[200px] border-b border-dashed border-slate-300 focus:border-indigo-500 px-1 py-0.5 text-xs focus:outline-none"
            />
          )}
        </div>
      </div>
    </div>
  );
};
