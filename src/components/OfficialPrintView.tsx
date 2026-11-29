import React from 'react';
import { MonthRoster, StaffGroup } from '../types';
import { getDaysInMonth, isWeekendDay, THAI_MONTHS } from '../constants/thaiCalendar';
import {
  buildAutoClinicRemark,
  calculateStaffSummary,
  getCell,
  getDayTargetsAndActuals,
} from '../utils/otCalculator';

interface Props {
  roster: MonthRoster;
}

const PrintGroupSheet: React.FC<{ roster: MonthRoster; group: StaffGroup }> = ({
  roster,
  group,
}) => {
  const totalDays = getDaysInMonth(roster.month, roster.yearBE);
  const staffList = roster.staff.filter((s) => s.group === group);
  const summaries = staffList.map((s) => calculateStaffSummary(roster, s));

  const dayStats = Array.from({ length: totalDays }, (_, i) =>
    getDayTargetsAndActuals(roster, group, i + 1)
  );

  const sumTotalShifts = summaries.reduce((a, b) => a + b.totalShifts, 0);
  const sumOtTotal = summaries.reduce((a, b) => a + b.otTotal, 0);
  const sumOtM = summaries.reduce(
    (acc, s, i) => acc + (staffList[i].calculatesOT ? s.otM : 0),
    0
  );
  const sumOtN = summaries.reduce(
    (acc, s, i) => acc + (staffList[i].calculatesOT ? s.otN : 0),
    0
  );
  const sumOtA = summaries.reduce(
    (acc, s, i) => acc + (staffList[i].calculatesOT ? s.otA : 0),
    0
  );

  const peopleOtM = summaries.filter((s, i) => staffList[i].calculatesOT && s.otM > 0).length;
  const peopleOtA = summaries.filter((s, i) => staffList[i].calculatesOT && s.otA > 0).length;
  const peopleOtN = summaries.filter((s, i) => staffList[i].calculatesOT && s.otN > 0).length;

  const sumClinic = dayStats.reduce((a, b) => a + b.actualClinicM, 0);
  const sumWardM = dayStats.reduce((a, b) => a + b.actualWardM, 0);
  const sumA = dayStats.reduce((a, b) => a + b.actualA, 0);
  const sumN = dayStats.reduce((a, b) => a + b.actualN, 0);
  const netBD = Math.max(0, sumA + sumN - sumOtN - sumOtA);

  const autoRemark = buildAutoClinicRemark(roster, group);
  const customRemark = group === 'RN' ? roster.customRemarkRN : roster.customRemarkNA;

  return (
    <div className="text-[10.5px] leading-tight text-black">
      <div className="text-center font-bold text-sm mb-1.5">
        ตารางเวรประจำเดือน {THAI_MONTHS[roster.month - 1]} พ.ศ. {roster.yearBE} &nbsp;&nbsp; หอผู้ป่วย{' '}
        {roster.wardName} &nbsp;&nbsp; จำนวน {roster.bedCount} เตียง
      </div>

      <table className="w-full border-collapse border border-black text-[10px]">
        <thead>
          <tr>
            <th rowSpan={2} className="border border-black px-1 py-0.5 w-6 text-center">
              ที่
            </th>
            <th rowSpan={2} className="border border-black px-1.5 py-0.5 text-left min-w-[135px]">
              ชื่อ - สกุล
            </th>
            <th rowSpan={2} className="border border-black px-1 py-0.5 text-left min-w-[92px]">
              ตำแหน่ง
            </th>
            <th colSpan={totalDays} className="border border-black py-0.5 text-center">
              วันที่ปฏิบัติงาน
            </th>
            <th rowSpan={2} className="border border-black px-1 py-0.5 text-center w-9">
              วันทำงาน
            </th>
            <th rowSpan={2} className="border border-black px-1 py-0.5 text-center w-8">
              wardติด
            </th>
            <th rowSpan={2} className="border border-black px-1 py-0.5 text-center w-8">
              ติดward
            </th>
            <th rowSpan={2} className="border border-black px-1 py-0.5 text-center w-8">
              OT
            </th>
          </tr>
          <tr>
            {Array.from({ length: totalDays }, (_, idx) => {
              const d = idx + 1;
              const isHol =
                isWeekendDay(d, roster.month, roster.yearBE) ||
                Boolean(roster.days[d]?.isPublicHoliday);
              return (
                <th
                  key={d}
                  className={`border border-black px-0.5 py-0.5 text-center w-5 ${
                    isHol ? 'bg-[#ffff00]' : ''
                  }`}
                >
                  {d}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {staffList.map((s, idx) => {
            const sum = summaries[idx];
            return (
              <tr key={s.id}>
                <td className="border border-black px-1 py-0.5 text-center">{idx + 1}</td>
                <td className="border border-black px-1.5 py-0.5 whitespace-nowrap">{s.name}</td>
                <td className="border border-black px-1 py-0.5 whitespace-nowrap">{s.position}</td>
                {Array.from({ length: totalDays }, (_, dIdx) => {
                  const d = dIdx + 1;
                  const c = getCell(roster, s.id, d);
                  const text = c.shift || (c.lockType === 'leave' ? c.leaveLabel || 'ลา' : '');
                  return (
                    <td
                      key={d}
                      className="border border-black px-0 py-0.5 text-center text-black font-semibold"
                    >
                      {c.isOT && c.shift ? (
                        <span className="inline-flex items-center justify-center w-[18px] h-[18px] rounded-full border border-black leading-none text-[9.5px]">
                          {text}
                        </span>
                      ) : (
                        text
                      )}
                    </td>
                  );
                })}
                <td className="border border-black px-1 py-0.5 text-center font-semibold">
                  {sum.totalShifts}
                </td>
                <td className="border border-black px-1 py-0.5 text-center">{s.wardDebt || 0}</td>
                <td className="border border-black px-1 py-0.5 text-center">{s.debtWard || 0}</td>
                <td className="border border-black px-1 py-0.5 text-center font-semibold">
                  {sum.otTotal}
                </td>
              </tr>
            );
          })}

          <tr>
            <td colSpan={3 + totalDays} className="border border-black px-2 py-0.5 text-right font-bold">
              รวม
            </td>
            <td className="border border-black px-1 py-0.5 text-center font-bold">
              {sumTotalShifts}
            </td>
            <td className="border border-black px-1 py-0.5 text-center">0</td>
            <td className="border border-black px-1 py-0.5 text-center">0</td>
            <td className="border border-black px-1 py-0.5 text-center font-bold">{sumOtTotal}</td>
          </tr>

          <tr>
            <td colSpan={3} className="border border-black px-1.5 py-0.5 font-medium">
              คลินิกอนามัยครอบครัว เวรเช้า
            </td>
            {dayStats.map((st) => (
              <td key={st.day} className="border border-black px-0.5 py-0.5 text-center">
                {st.actualClinicM > 0 ? st.actualClinicM : ''}
              </td>
            ))}
            <td className="border border-black px-1 py-0.5 text-center font-semibold">
              {sumClinic}
            </td>
            <td colSpan={3} className="border border-black" />
          </tr>

          <tr>
            <td colSpan={3} className="border border-black px-1.5 py-0.5 font-medium">
              รวมยอด เวรเช้า
            </td>
            {dayStats.map((st) => (
              <td key={st.day} className="border border-black px-0.5 py-0.5 text-center">
                {st.actualWardM}
              </td>
            ))}
            <td className="border border-black px-1 py-0.5 text-center font-semibold">
              {sumWardM}
            </td>
            <td colSpan={3} className="border border-black" />
          </tr>

          <tr>
            <td colSpan={3} className="border border-black px-1.5 py-0.5 font-medium">
              เวรบ่าย
            </td>
            {dayStats.map((st) => (
              <td key={st.day} className="border border-black px-0.5 py-0.5 text-center">
                {st.actualA}
              </td>
            ))}
            <td className="border border-black px-1 py-0.5 text-center font-semibold">{sumA}</td>
            <td colSpan={3} className="border border-black" />
          </tr>

          <tr>
            <td colSpan={3} className="border border-black px-1.5 py-0.5 font-medium">
              เวรดึก
            </td>
            {dayStats.map((st) => (
              <td key={st.day} className="border border-black px-0.5 py-0.5 text-center">
                {st.actualN}
              </td>
            ))}
            <td className="border border-black px-1 py-0.5 text-center font-semibold">{sumN}</td>
            <td colSpan={3} className="border border-black" />
          </tr>
        </tbody>
      </table>

      <div className="mt-2 grid grid-cols-12 gap-2 text-[10.5px]">
        <div className="col-span-7 grid grid-cols-3 gap-2 pt-3 text-center">
          <div>
            <div>ลงชื่อ........................................หัวหน้างาน</div>
            <div className="mt-1">( {roster.signatories.headWard} )</div>
          </div>
          <div>
            <div>ลงชื่อ........................................ผู้ตรวจสอบ</div>
            <div className="mt-1">( {roster.signatories.reviewer} )</div>
          </div>
          <div>
            <div>ลงชื่อ........................................หัวหน้าพยาบาล</div>
            <div className="mt-1">( {roster.signatories.headNurse} )</div>
          </div>
        </div>

        <div className="col-span-5 space-y-0.5 pl-4">
          <div className="flex justify-between">
            <span>
              รวมจำนวน OT <strong>{sumOtTotal}</strong> เวร
            </span>
            <span>
              เวรเช้า <strong>{sumOtM} / {peopleOtM} คน</strong>
            </span>
            <span>
              รวมเวรบ่ายดึก <strong>{netBD}</strong> เวร
            </span>
          </div>
          <div className="flex justify-center">
            <span>
              เวรบ่าย <strong>{sumOtA} / {peopleOtA} คน</strong>
            </span>
          </div>
          <div className="flex justify-center">
            <span>
              เวรดึก <strong>{sumOtN} / {peopleOtN} คน</strong>
            </span>
          </div>
        </div>
      </div>

      <div className="mt-1.5 text-[10px]">
        <strong>หมายเหตุ:</strong> {[autoRemark, customRemark].filter(Boolean).join('   ')}
      </div>
    </div>
  );
};

export const OfficialPrintView: React.FC<Props> = ({ roster }) => {
  return (
    <div className="hidden print-only space-y-6">
      <PrintGroupSheet roster={roster} group="RN" />
      <div className="print-page-break" />
      <PrintGroupSheet roster={roster} group="NA" />
    </div>
  );
};
