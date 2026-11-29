export type ShiftCode = '' | 'ช' | 'บ' | 'ด' | 'ด/บ' | 'ช/บ';

export type StaffGroup = 'RN' | 'NA';

/**
 * Role types:
 * - rotating: ขึ้นเวรหมุนเวียนปกติ (ช / บ / ด)
 * - fixed_ward: เข้าเวรเช้าประจำบนหอผู้ป่วย วันราชการ จ.-ศ. ไม่รวมวันหยุดนักขัตฤกษ์ (เช่น นางสุภาพร)
 * - fixed_clinic: เข้าเฉพาะคลินิกอนามัยครอบครัว เวรเช้า วันราชการ จ.-ศ. ไม่รวมวันหยุดนักขัตฤกษ์ (เช่น นางจิตราภรณ์, น.ส.พรรษกร)
 */
export type StaffRoleType = 'rotating' | 'fixed_ward' | 'fixed_clinic';

export type CellLockType =
  | 'none'
  | 'req_off'     // ขอหยุด (นับโควตาขอเวร <= 5)
  | 'req_way'     // ขอเวย์ -> บังคับเวรเช้า ช (นับโควตาขอเวร <= 5, ไม่นับยอดล่าง, ห้ามวง OT)
  | 'req_meeting' // ขอประชุม -> เวรเช้า ช (ไม่นับโควตาขอเวร, นับวันทำงานขวาปกติ, ไม่นับยอดล่าง, ห้ามวง OT)
  | 'req_shift'   // ขอเวรระบุกะ ช/บ/ด (นับโควตาขอเวร <= 5)
  | 'admin_lock'  // หัวหน้าล็อกเวร/ล็อกหยุดเอง (ไม่นับโควตาขอเวร)
  | 'leave';      // ลาพักผ่อน / ลาป่วย / ไปราชการ / อบรม

export type ClinicTag = '' | 'C' | 'B'; // C = อนามัยครอบครัว, B = Breast feeding

export interface StaffMember {
  id: string;
  name: string;
  position: string;
  group: StaffGroup;
  roleType: StaffRoleType;
  allowedShifts: ('ช' | 'บ' | 'ด')[]; // เช่น นางศรีพร = ['ช', 'บ'] (ห้ามลงดึก)
  calculatesOT: boolean;             // พว.ชำนาญการพิเศษ / ประจำเช้า ไม่คิด OT
  wardDebt: number;                  // ward ติด
  debtWard: number;                  // ติด ward
  manualOtSplit?: {                  // กรณีผู้ใช้ปรับตัวเลข OT ช/ด/บ เองรายคน
    m: number;
    n: number;
    a: number;
  } | null;
}

export interface CellData {
  shift: ShiftCode;
  lockType: CellLockType;
  leaveLabel?: string;      // เช่น 'ลา', 'อบรม'
  countsAsWorkDay?: boolean; // กรณีไปราชการ/อบรม นับเป็นวันทำงานหรือไม่
  clinicTag?: ClinicTag;
  isOT?: boolean;           // มาร์คเป็นเวร OT (ตัวอักษรสีแดง)
  isRefer?: boolean;        // ติดรีเฟอร์ / ไปรีเฟอร์
  referNeedCover?: boolean; // ต้องการคนมาแทนในกะนั้นเพิ่มอีก 1 คนหรือไม่
  note?: string;
}

export interface DayConfig {
  day: number;
  isPublicHoliday: boolean;
  holidayName?: string;
  extraClinicThu?: boolean; // วันพฤหัส เพิ่มคนเข้าคลินิกอนามัยครอบครัว +1 คน (กฎข้อ 5)
  customTargets?: {
    rnWardM?: number;
    rnClinicM?: number;
    rnA?: number;
    rnN?: number;
    naWardM?: number;
    naClinicM?: number;
    naA?: number;
    naN?: number;
  };
}

export interface OtQuotaRule {
  minOt: number;
  maxOt: number;
  bdQuota: number; // จำนวนเวร บ+ด ที่ต้องแบ่งไปลง ที่เหลือเป็น ช (ช * บด)
}

export interface ScheduleRules {
  // กฎข้อ 1: ขอเวร/ขอหยุด สูงสุดต่อคน
  maxRequestsPerPerson: number; // default 5
  countWayInQuota: boolean;     // นับ "ขอเวย์" รวมในโควตา 5 เวรหรือไม่

  // กฎข้อ 2: เกลี่ย ช บ ด และวันหยุดเท่าๆ กัน
  balanceShiftsAndOffDays: boolean;

  // กฎข้อ 3: ถ้ารีเฟอร์ พยายามให้มีคนมาแทน
  autoCoverRefer: boolean;

  // กฎข้อ 4: ห้ามเวรต่อกันเกิน 8 ชม. หรือเป็นสองกะติดกัน (บ->ด ข้ามคืน, ช/บ, ด/ช)
  forbidConsecutive16h: boolean;
  forbidNightToMorning: boolean; // ตัวเลือกเสริม: ห้าม ด วันนี้ -> ช พรุ่งนี้
  allowDoubleNightAfternoon: boolean; // อนุญาตควบ ด/บ กรณีฉุกเฉินคนไม่พอ

  // จำกัดวันขึ้นเวรติดกัน & ดึกติดกัน
  maxConsecutiveWorkDays: number; // default 6
  maxConsecutiveNightShifts: number; // default 2 หรือ 3

  // กฎข้อ 5: คลินิกอนามัยครอบครัว มาเพิ่มได้แค่วันพฤหัส แค่ 1 คน
  clinicExtraOnlyThursday: boolean;

  // กฎข้อ 6: ขอเวย์ บังคับเป็นเวรเช้า
  forceMorningOnWayRequest: boolean;

  // กฎข้อ 8 & 9: สัดส่วน OT ช*บด เน้น ส-อา-จ/นักขัตฯ และเกลี่ยเช้ามาก่อน
  otPreferSatSunMonHoliday: boolean;
  otMorningFirst: boolean;
  otQuotaTable: OtQuotaRule[];

  // อัตรากำลังคนขั้นต่ำต่อวัน (ปรับเปลี่ยนได้)
  rnWeekdayWardM: number;    // default 3 (ไม่รวมคลินิก)
  rnHolidayWardM: number;    // default 2
  rnWeekdayClinicM: number;  // default 1 (นางจิตราภรณ์ หรือคนแทน)
  rnAfternoon: number;       // default 2
  rnNight: number;           // default 2

  naWeekdayWardM: number;    // default 1 (ไม่รวมคลินิก)
  naHolidayWardM: number;    // default 1
  naWeekdayClinicM: number;  // default 1 (น.ส.พรรษกร หรือคนแทน)
  naAfternoon: number;       // default 1
  naNight: number;           // default 1

  // แพทเทิร์นหมุนเวียนสำหรับโหมด Pattern
  rnPattern: ShiftCode[];
  naPattern: ShiftCode[];
}

export interface Signatories {
  headWard: string;
  reviewer: string;
  headNurse: string;
}

export interface MonthRoster {
  month: number; // 1 - 12
  yearBE: number; // เช่น 2570
  wardName: string;
  bedCount: number;
  standardWorkDaysOverride: number | null; // null = คำนวณอัตโนมัติจากวันราชการ
  days: Record<number, DayConfig>;
  staff: StaffMember[];
  cells: Record<string, CellData>; // key = `${staffId}_${day}`
  rules: ScheduleRules;
  signatories: Signatories;
  customRemarkRN?: string;
  customRemarkNA?: string;
}

export interface ValidationCellRef {
  staffId?: string;
  day?: number;
  group?: StaffGroup;
}

export interface ValidationItem {
  id: string;
  code: string;
  title: string;
  status: 'pass' | 'error' | 'warning';
  summary: string;
  details: string[];
  refs: ValidationCellRef[];
}

export type QuickTool =
  | 'edit'
  | 'shift_m'
  | 'shift_a'
  | 'shift_n'
  | 'shift_na_double'
  | 'clear'
  | 'req_off'
  | 'req_way'
  | 'admin_lock'
  | 'clinic_c'
  | 'clinic_b'
  | 'refer'
  | 'toggle_ot';
