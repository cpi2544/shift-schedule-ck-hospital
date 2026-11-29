import {
  CellData,
  MonthRoster,
  OtQuotaRule,
  ShiftCode,
  StaffGroup,
  StaffMember,
} from '../types';
import { getDayOfWeek, getDaysInMonth, isWeekendDay } from '../constants/thaiCalendar';

export function cellKey(staffId: string, day: number): string {
  return `${staffId}_${day}`;
}

export function getCell(roster: MonthRoster, staffId: string, day: number): CellData {
  return roster.cells[cellKey(staffId, day)] || { shift: '', lockType: 'none' };
}

export function isOfficialHoliday(roster: MonthRoster, day: number): boolean {
  return (
    isWeekendDay(day, roster.month, roster.yearBE) ||
    Boolean(roster.days[day]?.isPublicHoliday)
  );
}

export function getStandardWorkDays(roster: MonthRoster): number {
  if (roster.standardWorkDaysOverride !== null && roster.standardWorkDaysOverride >= 0) {
    return roster.standardWorkDaysOverride;
  }
  const totalDays = getDaysInMonth(roster.month, roster.yearBE);
  let count = 0;
  for (let d = 1; d <= totalDays; d++) {
    if (!isOfficialHoliday(roster, d)) count++;
  }
  return count;
}

export function hasMorning(shift: ShiftCode): boolean {
  return shift === 'ช' || shift === 'ช/บ';
}

export function hasAfternoon(shift: ShiftCode): boolean {
  return shift === 'บ' || shift === 'ด/บ' || shift === 'ช/บ';
}

export function hasNight(shift: ShiftCode): boolean {
  return shift === 'ด' || shift === 'ด/บ';
}

export function shiftWeight(shift: ShiftCode): number {
  if (shift === 'ด/บ' || shift === 'ช/บ') return 2;
  if (shift === 'ช' || shift === 'บ' || shift === 'ด') return 1;
  return 0;
}

/**
 * กฎข้อ 8 & 9: คำนวณโควตา OT แยกเป็น ช * บด (และแตก บด เป็น ด, บ)
 */
export function lookupOtQuotaSplit(
  otTotal: number,
  quotaTable: OtQuotaRule[],
  morningFirst: boolean,
  actualM: number,
  actualN: number,
  actualA: number,
  allowedShifts: ('ช' | 'บ' | 'ด')[],
  group: StaffGroup
): { otM: number; otN: number; otA: number; quotaM: number; quotaBD: number } {
  if (otTotal <= 0) {
    return { otM: 0, otN: 0, otA: 0, quotaM: 0, quotaBD: 0 };
  }

  let bdQuota = 0;
  const matched = quotaTable.find((r) => otTotal >= r.minOt && otTotal <= r.maxOt);
  if (matched) {
    bdQuota = matched.bdQuota;
  } else if (otTotal > 4) {
    bdQuota = Math.floor(otTotal / 4);
  }

  bdQuota = Math.min(bdQuota, otTotal);
  const quotaM = otTotal - bdQuota;

  // กฎข้อ 9: เกลี่ยให้โดนเช้ามาก่อน แล้วค่อยใส่ ด หรือ บ
  let otM = morningFirst ? Math.min(quotaM, actualM) : Math.min(quotaM, actualM);
  let rem = otTotal - otM;

  const canN = allowedShifts.includes('ด') && actualN > 0;
  const canA = allowedShifts.includes('บ') && actualA > 0;

  let otN = 0;
  let otA = 0;

  if (rem > 0) {
    if (canN && canA) {
      if (group === 'NA' && rem === 1) {
        otN = 1;
        otA = 0;
      } else {
        // ด มาก่อน แล้วค่อย บ (เช่น บด=1 -> ด1 บ0, บด=2 -> ด1 บ1, บด=3 -> ด2 บ1, บด=4 -> ด2 บ2)
        const wantN = Math.ceil(rem / 2);
        otN = Math.min(wantN, actualN);
        otA = Math.min(rem - otN, actualA);
        if (otN + otA < rem && otN < actualN) {
          otN = Math.min(actualN, rem - otA);
        }
      }
    } else if (canN) {
      otN = Math.min(rem, actualN);
    } else if (canA) {
      // เช่น นางศรีพร ลงดึกไม่ได้ -> ลง บ ทั้งหมดของโควตา บด
      otA = Math.min(rem, actualA);
    }
  }

  // กรณี บ+ด จริงมีไม่พอ ให้ปัดกลับมาใส่ ช ที่ยังเหลือ
  const assigned = otM + otN + otA;
  if (assigned < otTotal && otM < actualM) {
    otM = Math.min(actualM, otM + (otTotal - assigned));
  }

  return { otM, otN, otA, quotaM, quotaBD: bdQuota };
}

export interface StaffSummary {
  staffId: string;
  countM: number;       // ช เดี่ยว
  countN: number;       // ด เดี่ยว
  countA: number;       // บ เดี่ยว
  countNA_Double: number; // ด/บ (นับคูณ 2 เวรเหมือนสูตร AP*2 ใน Excel)
  countMA_Double: number; // ช/บ (นับคูณ 2 เวรเหมือนสูตร AQ*2 ใน Excel)
  effectiveM: number;   // รวมกะเช้าทั้งหมด (ช + ช/บ)
  effectiveN: number;   // รวมกะดึกทั้งหมด (ด + ด/บ)
  effectiveA: number;   // รวมกะบ่ายทั้งหมด (บ + ด/บ + ช/บ)
  totalShifts: number;  // วันทำงานรวม (เวร)
  offDays: number;      // จำนวนวันว่าง/หยุด
  requestCount: number; // จำนวนที่ขอเวร/ขอหยุด
  otTotal: number;      // ยอด OT รวม
  otM: number;          // OT เช้า (AU)
  otN: number;          // OT ดึก (AV)
  otA: number;          // OT บ่าย (AW)
  quotaM: number;       // โควตา ช ตามตาราง ช*บด
  quotaBD: number;      // โควตา บด ตามตาราง ช*บด
  markedRedM: number;   // จำนวนช่องตัวแดงที่เป็นเวรเช้า
  markedRedN: number;   // จำนวนช่องตัวแดงที่เป็นเวรดึก
  markedRedA: number;   // จำนวนช่องตัวแดงที่เป็นเวรบ่าย
  totalBD: number;      // รวมเวร บ+ด ทั้งหมด (AS = AN + AO + AP)
}

export function calculateStaffSummary(
  roster: MonthRoster,
  staff: StaffMember
): StaffSummary {
  const totalDays = getDaysInMonth(roster.month, roster.yearBE);
  const stdDays = getStandardWorkDays(roster);

  let countM = 0;
  let countN = 0;
  let countA = 0;
  let countNA_Double = 0;
  let countMA_Double = 0;
  let leaveWorkDays = 0;
  let offDays = 0;
  let requestCount = 0;

  let markedRedM = 0;
  let markedRedN = 0;
  let markedRedA = 0;
  let wayM = 0;
  let wayN = 0;
  let wayA = 0;

  for (let d = 1; d <= totalDays; d++) {
    const c = getCell(roster, staff.id, d);
    if (
      c.lockType === 'req_off' ||
      c.lockType === 'req_shift' ||
      (c.lockType === 'req_way' && roster.rules.countWayInQuota)
    ) {
      requestCount++;
    }

    if (c.shift === 'ช') countM++;
    else if (c.shift === 'ด') countN++;
    else if (c.shift === 'บ') countA++;
    else if (c.shift === 'ด/บ') countNA_Double += 2;
    else if (c.shift === 'ช/บ') countMA_Double += 2;
    else if (c.lockType === 'leave' && c.countsAsWorkDay) {
      leaveWorkDays++;
    } else {
      offDays++;
    }

    if (c.lockType === 'req_way' || c.lockType === 'req_meeting') {
      if (hasMorning(c.shift)) wayM++;
      if (hasNight(c.shift)) wayN++;
      if (hasAfternoon(c.shift)) wayA++;
    }

    if (c.isOT && c.shift) {
      if (c.shift === 'ช') markedRedM++;
      else if (c.shift === 'ด') markedRedN++;
      else if (c.shift === 'บ') markedRedA++;
      else if (c.shift === 'ด/บ') {
        markedRedN++;
      } else if (c.shift === 'ช/บ') {
        markedRedM++;
      }
    }
  }

  const totalShifts =
    countM + countN + countA + countNA_Double + countMA_Double + leaveWorkDays;

  const effectiveM = countM + countMA_Double / 2;
  const effectiveN = countN + countNA_Double / 2;
  const effectiveA = countA + countNA_Double / 2 + countMA_Double / 2;

  const rawOt = staff.calculatesOT
    ? totalShifts - stdDays + (staff.wardDebt || 0) - (staff.debtWard || 0)
    : 0;
  const otTotal = Math.max(0, rawOt);

  const autoSplit = lookupOtQuotaSplit(
    otTotal,
    roster.rules.otQuotaTable,
    roster.rules.otMorningFirst,
    Math.max(0, effectiveM - wayM),
    Math.max(0, effectiveN - wayN),
    Math.max(0, effectiveA - wayA),
    staff.allowedShifts,
    staff.group
  );

  let otM = autoSplit.otM;
  let otN = autoSplit.otN;
  let otA = autoSplit.otA;

  if (staff.manualOtSplit) {
    otM = staff.manualOtSplit.m;
    otN = staff.manualOtSplit.n;
    otA = staff.manualOtSplit.a;
  } else if (markedRedM + markedRedN + markedRedA > 0) {
    // หากมีการมาร์คช่องตัวแดงครบตรงกับ otTotal ให้แสดงตามช่องตัวแดงจริงได้ทันที
    if (markedRedM + markedRedN + markedRedA === otTotal) {
      otM = markedRedM;
      otN = markedRedN;
      otA = markedRedA;
    }
  }

  // ตามสูตร AS6=(AN6+AO6+AP6) ในชีตต้นฉบับ (ด + บ + ด/บ*2 + ช/บ เฉพาะส่วนบ่าย)
  const totalBD = countN + countA + countNA_Double + countMA_Double / 2;

  return {
    staffId: staff.id,
    countM,
    countN,
    countA,
    countNA_Double,
    countMA_Double,
    effectiveM,
    effectiveN,
    effectiveA,
    totalShifts,
    offDays,
    requestCount,
    otTotal,
    otM,
    otN,
    otA,
    quotaM: autoSplit.quotaM,
    quotaBD: autoSplit.quotaBD,
    markedRedM,
    markedRedN,
    markedRedA,
    totalBD,
  };
}

export interface DayGroupStats {
  day: number;
  targetClinicM: number;
  targetWardM: number;
  targetTotalM: number;
  targetA: number;
  targetN: number;

  actualClinicM: number;
  actualWardM: number;
  actualTotalM: number;
  actualA: number;
  actualN: number;

  referUncoveredM: number;
  referUncoveredA: number;
  referUncoveredN: number;
}

export function getDayTargetsAndActuals(
  roster: MonthRoster,
  group: StaffGroup,
  day: number
): DayGroupStats {
  const isHol = isOfficialHoliday(roster, day);
  const dow = getDayOfWeek(day, roster.month, roster.yearBE);
  const dayCfg = roster.days[day];
  const custom = dayCfg?.customTargets;

  let targetClinicM = 0;
  let targetWardM = 0;
  let targetA = 0;
  let targetN = 0;

  if (group === 'RN') {
    const baseClinic = isHol ? 0 : roster.rules.rnWeekdayClinicM;
    const extraThu =
      !isHol && dayCfg?.extraClinicThu && (!roster.rules.clinicExtraOnlyThursday || dow === 4)
        ? 1
        : 0;
    targetClinicM = custom?.rnClinicM ?? baseClinic + extraThu;
    targetWardM =
      custom?.rnWardM ?? (isHol ? roster.rules.rnHolidayWardM : roster.rules.rnWeekdayWardM);
    targetA = custom?.rnA ?? roster.rules.rnAfternoon;
    targetN = custom?.rnN ?? roster.rules.rnNight;
  } else {
    targetClinicM = custom?.naClinicM ?? (isHol ? 0 : roster.rules.naWeekdayClinicM);
    targetWardM =
      custom?.naWardM ?? (isHol ? roster.rules.naHolidayWardM : roster.rules.naWeekdayWardM);
    targetA = custom?.naA ?? roster.rules.naAfternoon;
    targetN = custom?.naN ?? roster.rules.naNight;
  }

  const groupStaff = roster.staff.filter((s) => s.group === group);
  let actualTotalM = 0;
  let actualClinicM = 0;
  let actualA = 0;
  let actualN = 0;

  let referNeedM = 0;
  let referNeedA = 0;
  let referNeedN = 0;

  for (const s of groupStaff) {
    const c = getCell(roster, s.id, day);
    // ขอเวย์ / ขอประชุม: นับผลรวมการทำงานด้านขวาปกติ แต่ไม่นับรวมในยอดกำลังคนรายวันด้านล่าง
    if (c.lockType === 'req_way' || c.lockType === 'req_meeting') continue;
    if (hasMorning(c.shift)) {
      actualTotalM++;
      if (s.roleType === 'fixed_clinic' || c.clinicTag === 'C' || c.clinicTag === 'B') {
        actualClinicM++;
      }
      if (c.isRefer && c.referNeedCover && roster.rules.autoCoverRefer) {
        referNeedM++;
      }
    }
    if (hasAfternoon(c.shift)) {
      actualA++;
      if (c.isRefer && c.referNeedCover && roster.rules.autoCoverRefer) {
        referNeedA++;
      }
    }
    if (hasNight(c.shift)) {
      actualN++;
      if (c.isRefer && c.referNeedCover && roster.rules.autoCoverRefer) {
        referNeedN++;
      }
    }
  }

  // If fixed_clinic is absent on a working day and nobody was explicitly tagged C/B yet,
  // but targetClinicM > 0 and actualTotalM > targetWardM, allocate up to targetClinicM from morning pool for display clarity
  if (actualClinicM === 0 && targetClinicM > 0 && actualTotalM > targetWardM) {
    actualClinicM = Math.min(targetClinicM, actualTotalM - targetWardM);
  }

  const actualWardM = Math.max(0, actualTotalM - actualClinicM);

  const effectiveTargetWardM = targetWardM + referNeedM;
  const effectiveTargetA = targetA + referNeedA;
  const effectiveTargetN = targetN + referNeedN;

  return {
    day,
    targetClinicM,
    targetWardM: effectiveTargetWardM,
    targetTotalM: targetClinicM + effectiveTargetWardM,
    targetA: effectiveTargetA,
    targetN: effectiveTargetN,
    actualClinicM,
    actualWardM,
    actualTotalM,
    actualA,
    actualN,
    referUncoveredM: Math.max(0, effectiveTargetWardM - actualWardM),
    referUncoveredA: Math.max(0, effectiveTargetA - actualA),
    referUncoveredN: Math.max(0, effectiveTargetN - actualN),
  };
}

export function isPreferredOtMorningDay(roster: MonthRoster, day: number): boolean {
  const dow = getDayOfWeek(day, roster.month, roster.yearBE);
  // เสาร์ (6), อาทิตย์ (0), จันทร์ (1), หรือ วันหยุดนักขัตฤกษ์
  return dow === 0 || dow === 6 || dow === 1 || Boolean(roster.days[day]?.isPublicHoliday);
}

/**
 * มาร์คช่องเวร OT (ตัวอักษรสีแดง) อัตโนมัติตามโควตา ช*บด (กฎข้อ 8 & 9)
 * โดยเวรเช้าเน้นวัน เสาร์-อาทิตย์-จันทร์ และวันหยุดนักขัตฤกษ์ก่อน
 */
export function autoMarkOtCells(roster: MonthRoster): MonthRoster {
  const nextCells: Record<string, CellData> = {};
  for (const [k, v] of Object.entries(roster.cells)) {
    nextCells[k] = { ...v, isOT: false };
  }

  const tempRoster: MonthRoster = { ...roster, cells: nextCells };
  const totalDays = getDaysInMonth(roster.month, roster.yearBE);

  for (const s of roster.staff) {
    if (!s.calculatesOT) continue;
    const summary = calculateStaffSummary(tempRoster, s);
    if (summary.otTotal <= 0) continue;

    // 1. เลือกเวรเช้า (ช เดี่ยว) ให้ครบ summary.otM โดยเรียงลำดับความสำคัญ:
    //    (1) วันหยุดนักขัตฤกษ์ / เสาร์ / อาทิตย์
    //    (2) วันจันทร์
    //    (3) วันอื่นๆ กระจายห่างกัน
    const mDays: { day: number; score: number }[] = [];
    const nDays: { day: number; score: number }[] = [];
    const aDays: { day: number; score: number }[] = [];

    for (let d = 1; d <= totalDays; d++) {
      const c = nextCells[cellKey(s.id, d)];
      if (!c || !c.shift) continue;
      if (c.lockType === 'req_way' || c.lockType === 'req_meeting') continue; // ห้ามวง OT วันเวย์/วันประชุม
      const dow = getDayOfWeek(d, roster.month, roster.yearBE);
      const isPub = Boolean(roster.days[d]?.isPublicHoliday);
      const isSatSun = dow === 0 || dow === 6;
      const isMon = dow === 1;

      if (c.shift === 'ช') {
        let score = 0;
        if (roster.rules.otPreferSatSunMonHoliday) {
          if (isPub) score += 100;
          else if (isSatSun) score += 90;
          else if (isMon) score += 75;
          else score += 20;
        } else {
          score += 50;
        }
        // Небольшой spread bonus เพื่อให้กระจายทั่วเดือน
        score += (d % 3);
        mDays.push({ day: d, score });
      } else if (c.shift === 'ด') {
        let score = (isPub || isSatSun ? 80 : 40) + (d % 4);
        nDays.push({ day: d, score });
      } else if (c.shift === 'บ') {
        let score = (isPub || isSatSun ? 80 : 40) + (d % 4);
        aDays.push({ day: d, score });
      }
    }

    mDays.sort((x, y) => y.score - x.score);
    nDays.sort((x, y) => y.score - x.score);
    aDays.sort((x, y) => y.score - x.score);

    let needM = summary.otM;
    let needN = summary.otN;
    let needA = summary.otA;

    for (const item of mDays) {
      if (needM <= 0) break;
      nextCells[cellKey(s.id, item.day)].isOT = true;
      needM--;
    }
    for (const item of nDays) {
      if (needN <= 0) break;
      nextCells[cellKey(s.id, item.day)].isOT = true;
      needN--;
    }
    for (const item of aDays) {
      if (needA <= 0) break;
      nextCells[cellKey(s.id, item.day)].isOT = true;
      needA--;
    }

    // หากยังมีเศษเหลือ (เช่น มีเวรควบ ด/บ) ให้มาร์คเพิ่มให้ครบยอด (ยกเว้นวันเวย์และวันประชุม)
    let rem = needM + needN + needA;
    if (rem > 0) {
      for (let d = 1; d <= totalDays && rem > 0; d++) {
        const c = nextCells[cellKey(s.id, d)];
        if (
          c &&
          c.shift &&
          !c.isOT &&
          c.lockType !== 'req_way' &&
          c.lockType !== 'req_meeting'
        ) {
          c.isOT = true;
          rem--;
        }
      }
    }
  }

  return { ...roster, cells: nextCells };
}

/**
 * สร้างข้อความหมายเหตุท้ายตารางอัตโนมัติ สำหรับ B = Breast feeding และ C = อนามัยครอบครัว
 */
export function buildAutoClinicRemark(roster: MonthRoster, group: StaffGroup): string {
  const totalDays = getDaysInMonth(roster.month, roster.yearBE);
  const groupStaff = roster.staff.filter((s) => s.group === group);

  // รวบรวมรายชื่อคนที่ติดแท็ก B หรือ C (ไม่รวมคนประจำคลินิกอย่างนางจิตราภรณ์ เว้นแต่ตั้งใจติดแท็ก)
  const byStaff = new Map<string, { name: string; daysB: number[]; daysC: number[] }>();

  for (const s of groupStaff) {
    for (let d = 1; d <= totalDays; d++) {
      const c = getCell(roster, s.id, d);
      if (c.clinicTag === 'B' || c.clinicTag === 'C') {
        if (!byStaff.has(s.id)) {
          byStaff.set(s.id, { name: s.name.split(/\s+/)[0], daysB: [], daysC: [] });
        }
        const entry = byStaff.get(s.id)!;
        if (c.clinicTag === 'B') entry.daysB.push(d);
        if (c.clinicTag === 'C') entry.daysC.push(d);
      }
    }
  }

  const parts: string[] = [];
  for (const entry of byStaff.values()) {
    const allDays = [...entry.daysB, ...entry.daysC].sort((a, b) => a - b);
    if (allDays.length > 0) {
      const tagNote =
        entry.daysB.length > 0 && entry.daysC.length === 0
          ? ' (B)'
          : entry.daysC.length > 0 && entry.daysB.length === 0
          ? ' (C)'
          : '';
      parts.push(`วันที่ ${allDays.join(',')} ${entry.name}${tagNote}`);
    }
  }

  if (group === 'RN') {
    const base = 'B = Breast feeding, C = อนามัยครอบครัว';
    if (parts.length === 0) return base;
    return `${base}  ${parts.join('  ')}`;
  }
  return parts.join('  ');
}
