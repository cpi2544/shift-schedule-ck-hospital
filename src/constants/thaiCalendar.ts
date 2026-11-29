import { DayConfig, MonthRoster, OtQuotaRule, ScheduleRules, StaffMember } from '../types';

export const THAI_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

export const THAI_MONTHS_SHORT = [
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
];

// 0 = Sunday .. 6 = Saturday
export const THAI_DAYS_SHORT = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
export const THAI_DAYS_FULL = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

export function getDaysInMonth(month: number, yearBE: number): number {
  const yearCE = yearBE - 543;
  return new Date(yearCE, month, 0).getDate();
}

export function getDayOfWeek(day: number, month: number, yearBE: number): number {
  const yearCE = yearBE - 543;
  return new Date(yearCE, month - 1, day).getDay();
}

export function isWeekendDay(day: number, month: number, yearBE: number): boolean {
  const dow = getDayOfWeek(day, month, yearBE);
  return dow === 0 || dow === 6;
}

// วันหยุดราชการประจำปีมาตรฐาน + วันสำคัญทางศาสนา (2568 - 2571) พร้อมคำนวณชดเชยเสาร์-อาทิตย์อัตโนมัติ
const FIXED_THAI_HOLIDAYS: Record<string, string> = {
  '1-1': 'วันขึ้นปีใหม่',
  '4-6': 'วันจักรี',
  '4-13': 'วันสงกรานต์',
  '4-14': 'วันสงกรานต์',
  '4-15': 'วันสงกรานต์',
  '5-4': 'วันฉัตรมงคล',
  '6-3': 'วันเฉลิมฯ พระบรมราชินี',
  '7-28': 'วันเฉลิมฯ ร.10',
  '8-12': 'วันแม่แห่งชาติ',
  '10-13': 'วันนวมินทรมหาราช',
  '10-23': 'วันปิยมหาราช',
  '12-5': 'วันพ่อแห่งชาติ',
  '12-10': 'วันรัฐธรรมนูญ',
  '12-31': 'วันสิ้นปี',
};

const BUDDHIST_AND_SPECIAL_HOLIDAYS_CE: Record<number, Record<string, string>> = {
  2025: {
    '2-12': 'วันมาฆบูชา',
    '5-11': 'วันวิสาขบูชา',
    '5-9': 'วันพืชมงคล',
    '7-10': 'วันอาสาฬหบูชา',
    '7-11': 'วันเข้าพรรษา',
  },
  2026: {
    '3-3': 'วันมาฆบูชา',
    '5-13': 'วันพืชมงคล',
    '5-31': 'วันวิสาขบูชา',
    '7-29': 'วันอาสาฬหบูชา',
    '7-30': 'วันเข้าพรรษา',
  },
  2027: {
    '2-21': 'วันมาฆบูชา',
    '5-20': 'วันวิสาขบูชา',
    '7-18': 'วันอาสาฬหบูชา',
    '7-19': 'วันเข้าพรรษา',
  },
  2028: {
    '2-10': 'วันมาฆบูชา',
    '5-8': 'วันวิสาขบูชา',
    '7-6': 'วันอาสาฬหบูชา',
    '7-7': 'วันเข้าพรรษา',
  },
};

export function generateDefaultThaiHolidays(month: number, yearBE: number): Record<number, DayConfig> {
  const yearCE = yearBE - 543;
  const totalDays = getDaysInMonth(month, yearBE);
  const result: Record<number, DayConfig> = {};

  for (let d = 1; d <= totalDays; d++) {
    result[d] = { day: d, isPublicHoliday: false };
  }

  const rawHolidays: { day: number; name: string }[] = [];
  for (let d = 1; d <= totalDays; d++) {
    const key = `${month}-${d}`;
    const specialMap = BUDDHIST_AND_SPECIAL_HOLIDAYS_CE[yearCE] || {};
    const name = specialMap[key] || FIXED_THAI_HOLIDAYS[key];
    if (name) {
      rawHolidays.push({ day: d, name });
    }
  }

  // Mark raw holidays on weekdays & compute substitute holidays if falling on Sat/Sun
  const pendingSubs: string[] = [];
  for (let d = 1; d <= totalDays; d++) {
    const found = rawHolidays.find((h) => h.day === d);
    const dow = getDayOfWeek(d, month, yearBE);
    if (found) {
      result[d].isPublicHoliday = true;
      result[d].holidayName = found.name;
      if (dow === 0 || dow === 6) {
        pendingSubs.push(`ชดเชย${found.name}`);
      }
    } else if (dow !== 0 && dow !== 6 && pendingSubs.length > 0) {
      const subName = pendingSubs.shift()!;
      result[d].isPublicHoliday = true;
      result[d].holidayName = subName;
    }
  }

  return result;
}

export const DEFAULT_OT_QUOTA_TABLE: OtQuotaRule[] = [
  { minOt: 1, maxOt: 4, bdQuota: 0 },   // 1..4 -> ช ล้วน
  { minOt: 5, maxOt: 7, bdQuota: 1 },   // 5->4*1, 6->5*1, 7->6*1
  { minOt: 8, maxOt: 11, bdQuota: 2 },  // 8->6*2, 9->7*2, 10->8*2, 11->9*2
  { minOt: 12, maxOt: 15, bdQuota: 3 }, // 12->9*3, 13->10*3, 14->11*3, 15->12*3
  { minOt: 16, maxOt: 19, bdQuota: 4 }, // 16->12*4, 17->13*4, 18->14*4
  { minOt: 20, maxOt: 31, bdQuota: 5 },
];

export const DEFAULT_RULES: ScheduleRules = {
  maxRequestsPerPerson: 5,
  countWayInQuota: true,
  balanceShiftsAndOffDays: true,
  autoCoverRefer: true,
  forbidConsecutive16h: true,
  forbidNightToMorning: false,
  allowDoubleNightAfternoon: true,
  maxConsecutiveWorkDays: 7,
  maxConsecutiveNightShifts: 2,
  clinicExtraOnlyThursday: true,
  forceMorningOnWayRequest: true,
  otPreferSatSunMonHoliday: true,
  otMorningFirst: true,
  otQuotaTable: DEFAULT_OT_QUOTA_TABLE,

  rnWeekdayWardM: 3,
  rnHolidayWardM: 2,
  rnWeekdayClinicM: 1,
  rnAfternoon: 2,
  rnNight: 2,

  naWeekdayWardM: 1,
  naHolidayWardM: 1,
  naWeekdayClinicM: 1,
  naAfternoon: 1,
  naNight: 1,

  rnPattern: ['ด', 'ด', '', 'บ', 'บ', 'ช', 'ช'],
  naPattern: ['บ', 'บ', 'ช', 'ช', 'ด', 'ด', '', ''],
};

export const DEFAULT_STAFF: StaffMember[] = [
  // พยาบาลวิชาชีพ (RN)
  {
    id: 'rn_1',
    name: 'นางสุภาพร จุฑาอารยะกุล',
    position: 'พว.ชำนาญการพิเศษ',
    group: 'RN',
    roleType: 'fixed_ward', // เข้าประจำวอร์ดตลอดในวันราชการ
    allowedShifts: ['ช'],
    calculatesOT: false,
    wardDebt: 0,
    debtWard: 0,
  },
  {
    id: 'rn_2',
    name: 'นางจิตราภรณ์ อินประชา',
    position: 'พว.ชำนาญการพิเศษ',
    group: 'RN',
    roleType: 'fixed_clinic', // เข้าแต่อนามัยครอบครัวในวันราชการ
    allowedShifts: ['ช'],
    calculatesOT: false,
    wardDebt: 0,
    debtWard: 0,
  },
  {
    id: 'rn_3',
    name: 'นางสายหยุด ภาชะนนท์',
    position: 'พว.ชำนาญการ',
    group: 'RN',
    roleType: 'rotating',
    allowedShifts: ['ช', 'บ', 'ด'],
    calculatesOT: true,
    wardDebt: 0,
    debtWard: 0,
  },
  {
    id: 'rn_4',
    name: 'นางศรีพร หอมนาน',
    position: 'พว.ชำนาญการ',
    group: 'RN',
    roleType: 'rotating',
    allowedShifts: ['ช', 'บ'], // กฎข้อ 7: ศรีพร ลงดึกไม่ได้!
    calculatesOT: true,
    wardDebt: 0,
    debtWard: 0,
  },
  {
    id: 'rn_5',
    name: 'นางนันทนา รวมสุข',
    position: 'พว.ชำนาญการ',
    group: 'RN',
    roleType: 'rotating',
    allowedShifts: ['ช', 'บ', 'ด'],
    calculatesOT: true,
    wardDebt: 0,
    debtWard: 0,
  },
  {
    id: 'rn_6',
    name: 'นางศศิธร สุวรรณกนิษฐ์',
    position: 'พว.ชำนาญการ',
    group: 'RN',
    roleType: 'rotating',
    allowedShifts: ['ช', 'บ', 'ด'],
    calculatesOT: true,
    wardDebt: 0,
    debtWard: 0,
  },
  {
    id: 'rn_7',
    name: 'นางเรนุกา ดวงแก้ว',
    position: 'พว.ชำนาญการ',
    group: 'RN',
    roleType: 'rotating',
    allowedShifts: ['ช', 'บ', 'ด'],
    calculatesOT: true,
    wardDebt: 0,
    debtWard: 0,
  },
  {
    id: 'rn_8',
    name: 'น.ส.ละมัย จันทร์หล้า',
    position: 'พว.ชำนาญการ',
    group: 'RN',
    roleType: 'rotating',
    allowedShifts: ['ช', 'บ', 'ด'],
    calculatesOT: true,
    wardDebt: 0,
    debtWard: 0,
  },
  {
    id: 'rn_9',
    name: 'น.ส.กชพร เกษตรการุณย์',
    position: 'พว.ปฏิบัติการ',
    group: 'RN',
    roleType: 'rotating',
    allowedShifts: ['ช', 'บ', 'ด'],
    calculatesOT: true,
    wardDebt: 0,
    debtWard: 0,
  },

  // ผู้ช่วยเหลือคนไข้ (NA)
  {
    id: 'na_1',
    name: 'นางเจญจิรา เกนฑ์ทา',
    position: 'ผู้ช่วยเหลือคนไข้',
    group: 'NA',
    roleType: 'rotating',
    allowedShifts: ['ช', 'บ', 'ด'],
    calculatesOT: true,
    wardDebt: 0,
    debtWard: 0,
  },
  {
    id: 'na_2',
    name: 'นางธัญนิตย์ จิตมะโนวรรณ์',
    position: 'ผู้ช่วยเหลือคนไข้',
    group: 'NA',
    roleType: 'rotating',
    allowedShifts: ['ช', 'บ', 'ด'],
    calculatesOT: true,
    wardDebt: 0,
    debtWard: 0,
  },
  {
    id: 'na_3',
    name: 'น.ส.รัชนี สมสมัย',
    position: 'ผู้ช่วยเหลือคนไข้',
    group: 'NA',
    roleType: 'rotating',
    allowedShifts: ['ช', 'บ', 'ด'],
    calculatesOT: true,
    wardDebt: 0,
    debtWard: 0,
  },
  {
    id: 'na_4',
    name: 'นางธนพร พุทธิมา',
    position: 'ผู้ช่วยเหลือคนไข้',
    group: 'NA',
    roleType: 'rotating',
    allowedShifts: ['ช', 'บ', 'ด'],
    calculatesOT: true,
    wardDebt: 0,
    debtWard: 0,
  },
  {
    id: 'na_5',
    name: 'น.ส.พรรษกร พรหมปา',
    position: 'ผู้ช่วยเหลือคนไข้',
    group: 'NA',
    roleType: 'fixed_clinic',
    allowedShifts: ['ช'],
    calculatesOT: false,
    wardDebt: 0,
    debtWard: 0,
  },
];

export function createInitialRoster(month = 1, yearBE = 2570): MonthRoster {
  const days = generateDefaultThaiHolidays(month, yearBE);
  const cells: MonthRoster['cells'] = {};
  const totalDays = getDaysInMonth(month, yearBE);

  // Pre-fill fixed_ward and fixed_clinic staff on working days
  for (const s of DEFAULT_STAFF) {
    if (s.roleType === 'fixed_ward' || s.roleType === 'fixed_clinic') {
      for (let d = 1; d <= totalDays; d++) {
        const isHol = isWeekendDay(d, month, yearBE) || days[d]?.isPublicHoliday;
        if (!isHol) {
          cells[`${s.id}_${d}`] = {
            shift: 'ช',
            lockType: 'none',
            clinicTag: s.roleType === 'fixed_clinic' && s.group === 'RN' ? '' : '',
          };
        }
      }
    }
  }

  return {
    month,
    yearBE,
    wardName: 'สูตินรีเวชกรรม',
    bedCount: 24,
    standardWorkDaysOverride: null,
    days,
    staff: JSON.parse(JSON.stringify(DEFAULT_STAFF)),
    cells,
    rules: JSON.parse(JSON.stringify(DEFAULT_RULES)),
    signatories: {
      headWard: 'นางสุภาพร จุฑาอารยะกุล',
      reviewer: 'นางปาริชาติ พรหมณะ',
      headNurse: 'นางญาณนี รัตนไพศาลกิจ',
    },
  };
}
