import { CellData, MonthRoster, StaffGroup, StaffMember } from '../types';
import { getDaysInMonth } from '../constants/thaiCalendar';
import { calculateStaffSummary, getCell, StaffSummary } from './otCalculator';

export interface GroupPayRates {
  morningNormal: number; // ค่าเวร ช ปกติ
  bdNormal: number;      // ค่าเวร บ/ด ปกติ
  otRate: number;        // ค่าเวร OT (หากเวรไหนก็ตามเป็น OT ให้เซ็ตค่าเวรนั้นเป็นเรทนี้)
}

export interface PayRatesConfig {
  RN: GroupPayRates;
  NA: GroupPayRates;
}

export const DEFAULT_PAY_RATES: PayRatesConfig = {
  RN: {
    morningNormal: 0,
    bdNormal: 360,
    otRate: 660,
  },
  NA: {
    morningNormal: 0,
    bdNormal: 120,
    otRate: 330,
  },
};

export interface DayCellPay {
  day: number;
  cell: CellData;
  normalPay: number;
  otPay: number;
  totalPay: number;
  normalMorningCount: number;
  normalBdCount: number;
  otCount: number;
}

export interface StaffPaySummary {
  staff: StaffMember;
  rosterSummary: StaffSummary;
  days: DayCellPay[];
  normalMorningCount: number;
  normalBdCount: number;
  otShiftCount: number;
  normalPayTotal: number;
  otPayTotal: number;
  grandTotal: number;
  otMismatch: boolean; // true เมื่อจำนวนวงกลม OT ในตารางยังไม่ตรงกับยอดสิทธิ์ OT
}

export function calculateCellPay(cell: CellData, rates: GroupPayRates): Omit<DayCellPay, 'day' | 'cell'> {
  const sh = cell.shift;
  if (!sh) {
    return {
      normalPay: 0,
      otPay: 0,
      totalPay: 0,
      normalMorningCount: 0,
      normalBdCount: 0,
      otCount: 0,
    };
  }

  const isOT = Boolean(cell.isOT);

  if (sh === 'ช') {
    if (isOT) {
      return {
        normalPay: 0,
        otPay: rates.otRate,
        totalPay: rates.otRate,
        normalMorningCount: 0,
        normalBdCount: 0,
        otCount: 1,
      };
    }
    return {
      normalPay: rates.morningNormal,
      otPay: 0,
      totalPay: rates.morningNormal,
      normalMorningCount: 1,
      normalBdCount: 0,
      otCount: 0,
    };
  }

  if (sh === 'บ' || sh === 'ด') {
    if (isOT) {
      return {
        normalPay: 0,
        otPay: rates.otRate,
        totalPay: rates.otRate,
        normalMorningCount: 0,
        normalBdCount: 0,
        otCount: 1,
      };
    }
    return {
      normalPay: rates.bdNormal,
      otPay: 0,
      totalPay: rates.bdNormal,
      normalMorningCount: 0,
      normalBdCount: 1,
      otCount: 0,
    };
  }

  if (sh === 'ด/บ') {
    if (isOT) {
      // 1 กะเป็น OT (เรท OT) + อีก 1 กะเป็น บ/ด ปกติ
      return {
        normalPay: rates.bdNormal,
        otPay: rates.otRate,
        totalPay: rates.bdNormal + rates.otRate,
        normalMorningCount: 0,
        normalBdCount: 1,
        otCount: 1,
      };
    }
    return {
      normalPay: rates.bdNormal * 2,
      otPay: 0,
      totalPay: rates.bdNormal * 2,
      normalMorningCount: 0,
      normalBdCount: 2,
      otCount: 0,
    };
  }

  if (sh === 'ช/บ') {
    if (isOT) {
      // เช้าเป็น OT + บ่ายเป็น บ/ด ปกติ
      return {
        normalPay: rates.bdNormal,
        otPay: rates.otRate,
        totalPay: rates.bdNormal + rates.otRate,
        normalMorningCount: 0,
        normalBdCount: 1,
        otCount: 1,
      };
    }
    return {
      normalPay: rates.morningNormal + rates.bdNormal,
      otPay: 0,
      totalPay: rates.morningNormal + rates.bdNormal,
      normalMorningCount: 1,
      normalBdCount: 1,
      otCount: 0,
    };
  }

  return {
    normalPay: 0,
    otPay: 0,
    totalPay: 0,
    normalMorningCount: 0,
    normalBdCount: 0,
    otCount: 0,
  };
}

export function calculateStaffPay(
  roster: MonthRoster,
  staff: StaffMember,
  rates: GroupPayRates
): StaffPaySummary {
  const totalDays = getDaysInMonth(roster.month, roster.yearBE);
  const rosterSummary = calculateStaffSummary(roster, staff);
  const days: DayCellPay[] = [];

  let normalMorningCount = 0;
  let normalBdCount = 0;
  let otShiftCount = 0;
  let normalPayTotal = 0;
  let otPayTotal = 0;

  for (let d = 1; d <= totalDays; d++) {
    const cell = getCell(roster, staff.id, d);
    const pay = calculateCellPay(cell, rates);
    days.push({
      day: d,
      cell,
      ...pay,
    });
    normalMorningCount += pay.normalMorningCount;
    normalBdCount += pay.normalBdCount;
    otShiftCount += pay.otCount;
    normalPayTotal += pay.normalPay;
    otPayTotal += pay.otPay;
  }

  const otMismatch = staff.calculatesOT && otShiftCount !== rosterSummary.otTotal;

  return {
    staff,
    rosterSummary,
    days,
    normalMorningCount,
    normalBdCount,
    otShiftCount,
    normalPayTotal,
    otPayTotal,
    grandTotal: normalPayTotal + otPayTotal,
    otMismatch,
  };
}

export function calculateGroupPay(
  roster: MonthRoster,
  group: StaffGroup,
  rates: PayRatesConfig
): {
  rows: StaffPaySummary[];
  totalWorkDays: number;
  totalNormalBd: number;
  totalOtShifts: number;
  totalNormalPay: number;
  totalOtPay: number;
  grandTotal: number;
  mismatchCount: number;
} {
  const groupStaff = roster.staff.filter((s) => s.group === group);
  const groupRates = rates[group];
  const rows = groupStaff.map((s) => calculateStaffPay(roster, s, groupRates));

  return {
    rows,
    totalWorkDays: rows.reduce((a, r) => a + r.rosterSummary.totalShifts, 0),
    totalNormalBd: rows.reduce((a, r) => a + r.normalBdCount, 0),
    totalOtShifts: rows.reduce((a, r) => a + r.otShiftCount, 0),
    totalNormalPay: rows.reduce((a, r) => a + r.normalPayTotal, 0),
    totalOtPay: rows.reduce((a, r) => a + r.otPayTotal, 0),
    grandTotal: rows.reduce((a, r) => a + r.grandTotal, 0),
    mismatchCount: rows.filter((r) => r.otMismatch).length,
  };
}
