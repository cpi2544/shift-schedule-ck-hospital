import { MonthRoster, ValidationCellRef, ValidationItem } from '../types';
import { getDayOfWeek, getDaysInMonth, THAI_DAYS_SHORT } from '../constants/thaiCalendar';
import {
  calculateStaffSummary,
  getCell,
  getDayTargetsAndActuals,
  hasAfternoon,
  hasMorning,
  hasNight,
  isOfficialHoliday,
} from './otCalculator';

export function validateRoster(roster: MonthRoster): ValidationItem[] {
  const totalDays = getDaysInMonth(roster.month, roster.yearBE);
  const items: ValidationItem[] = [];

  // 1. ตรวจสอบอัตรากำลังคนรายวัน (RN & NA) — เน้นตรวจ "คนขาด" เป็น Error
  {
    const errorDetails: string[] = [];
    const warnDetails: string[] = [];
    const refs: ValidationCellRef[] = [];

    for (const group of ['RN', 'NA'] as const) {
      const groupLabel = group === 'RN' ? 'พยาบาล' : 'ผู้ช่วยฯ';
      for (let d = 1; d <= totalDays; d++) {
        const st = getDayTargetsAndActuals(roster, group, d);
        const dowName = THAI_DAYS_SHORT[getDayOfWeek(d, roster.month, roster.yearBE)];

        if (st.actualClinicM < st.targetClinicM) {
          errorDetails.push(
            `วันที่ ${d} (${dowName}) [${groupLabel}]: คลินิกอนามัยครอบครัวขาดคน (${st.actualClinicM}/${st.targetClinicM})`
          );
          refs.push({ day: d, group });
        }
        if (st.actualWardM < st.targetWardM) {
          errorDetails.push(
            `วันที่ ${d} (${dowName}) [${groupLabel}]: เวรเช้าบนวอร์ดขาดคน (${st.actualWardM}/${st.targetWardM})`
          );
          refs.push({ day: d, group });
        }
        if (st.actualA < st.targetA) {
          errorDetails.push(
            `วันที่ ${d} (${dowName}) [${groupLabel}]: เวรบ่ายขาดคน (${st.actualA}/${st.targetA})`
          );
          refs.push({ day: d, group });
        } else if (st.actualA > st.targetA + 1) {
          warnDetails.push(
            `วันที่ ${d} (${dowName}) [${groupLabel}]: เวรบ่ายเกินเป้า (${st.actualA}/${st.targetA})`
          );
          refs.push({ day: d, group });
        }
        if (st.actualN < st.targetN) {
          errorDetails.push(
            `วันที่ ${d} (${dowName}) [${groupLabel}]: เวรดึกขาดคน (${st.actualN}/${st.targetN})`
          );
          refs.push({ day: d, group });
        } else if (st.actualN > st.targetN) {
          warnDetails.push(
            `วันที่ ${d} (${dowName}) [${groupLabel}]: เวรดึกเกินเป้า (${st.actualN}/${st.targetN})`
          );
          refs.push({ day: d, group });
        }
      }
    }

    const allDetails = [...errorDetails, ...warnDetails];
    items.push({
      id: 'daily_headcount',
      code: 'กำลังคน',
      title: 'จำนวนคนขึ้นเวรครบทุกกะ',
      status: errorDetails.length > 0 ? 'error' : warnDetails.length > 0 ? 'warning' : 'pass',
      summary:
        errorDetails.length > 0
          ? `มีกะที่คนขาด ${errorDetails.length} จุด`
          : warnDetails.length > 0
          ? `มีกะที่คนเกิน ${warnDetails.length} จุด`
          : 'กำลังคนครบทุกกะทุกวัน',
      details: allDetails,
      refs,
    });
  }

  // 2. กฎข้อ 4: ห้ามมีเวรต่อกันเกิน 8 ชม. หรือเป็นสองกะติดกัน (บ -> ด ข้ามคืน, ช/บ)
  {
    const details: string[] = [];
    const refs: ValidationCellRef[] = [];

    for (const s of roster.staff) {
      for (let d = 1; d <= totalDays; d++) {
        const cur = getCell(roster, s.id, d);

        if (roster.rules.forbidConsecutive16h) {
          if (cur.shift === 'ช/บ') {
            details.push(`${s.name} วันที่ ${d}: ลงเวรควบ ช/บ (16 ชม. ติดกัน)`);
            refs.push({ staffId: s.id, day: d });
          }

          if (d < totalDays && hasAfternoon(cur.shift)) {
            const nxt = getCell(roster, s.id, d + 1);
            if (hasNight(nxt.shift)) {
              details.push(
                `${s.name} วันที่ ${d} (${cur.shift}) → วันที่ ${d + 1} (${nxt.shift}): บ่ายต่อดึกติดกัน 16 ชม.`
              );
              refs.push({ staffId: s.id, day: d }, { staffId: s.id, day: d + 1 });
            }
          }
        }

        if (roster.rules.forbidNightToMorning && d < totalDays && hasNight(cur.shift)) {
          const nxt = getCell(roster, s.id, d + 1);
          if (hasMorning(nxt.shift)) {
            details.push(`${s.name} วันที่ ${d} (${cur.shift}) → วันที่ ${d + 1} (${nxt.shift}): ดึกต่อเช้า`);
            refs.push({ staffId: s.id, day: d }, { staffId: s.id, day: d + 1 });
          }
        }
      }
    }

    items.push({
      id: 'consecutive_16h',
      code: 'เวรชน',
      title: 'ห้ามเวรติดกัน 2 กะ (16 ชม.)',
      status: details.length === 0 ? 'pass' : 'error',
      summary:
        details.length === 0 ? 'ไม่มีเวรชนข้ามกะ' : `พบเวรติดกัน 16 ชม. ${details.length} จุด`,
      details,
      refs,
    });
  }

  // 3. กฎข้อ 7 & เงื่อนไขรายบุคคล (เช่น ศรีพร ห้ามดึก / คนประจำหยุดวันนักขัตฯ)
  {
    const details: string[] = [];
    const refs: ValidationCellRef[] = [];

    for (const s of roster.staff) {
      for (let d = 1; d <= totalDays; d++) {
        const c = getCell(roster, s.id, d);
        if (!c.shift) continue;

        if (hasNight(c.shift) && !s.allowedShifts.includes('ด')) {
          details.push(`${s.name} วันที่ ${d}: ห้ามลงเวรดึก (${c.shift})`);
          refs.push({ staffId: s.id, day: d });
        }
        if (hasAfternoon(c.shift) && !s.allowedShifts.includes('บ')) {
          details.push(`${s.name} วันที่ ${d}: ห้ามลงเวรบ่าย (${c.shift})`);
          refs.push({ staffId: s.id, day: d });
        }
        if (hasMorning(c.shift) && !s.allowedShifts.includes('ช')) {
          details.push(`${s.name} วันที่ ${d}: ห้ามลงเวรเช้า (${c.shift})`);
          refs.push({ staffId: s.id, day: d });
        }

        if (
          (s.roleType === 'fixed_clinic' || s.roleType === 'fixed_ward') &&
          isOfficialHoliday(roster, d) &&
          c.lockType !== 'admin_lock'
        ) {
          details.push(`${s.name} วันที่ ${d}: เป็นวันหยุดแต่ยังมีเวร "${c.shift}"`);
          refs.push({ staffId: s.id, day: d });
        }
      }
    }

    items.push({
      id: 'staff_allowed_shifts',
      code: 'รายบุคคล',
      title: 'เงื่อนไขเฉพาะตัว (เช่น ศรีพรงดดึก)',
      status: details.length === 0 ? 'pass' : 'error',
      summary:
        details.length === 0 ? 'ตรงตามเงื่อนไขทุกคน' : `ลงเวรผิดเงื่อนไขรายคน ${details.length} จุด`,
      details,
      refs,
    });
  }

  // 4. กฎข้อ 1: ขอเวร/ขอหยุด สูงสุดไม่เกิน N เวร/คน
  {
    const details: string[] = [];
    const refs: ValidationCellRef[] = [];

    for (const s of roster.staff) {
      const sum = calculateStaffSummary(roster, s);
      if (sum.requestCount > roster.rules.maxRequestsPerPerson) {
        details.push(
          `${s.name}: ขอเวรรวม ${sum.requestCount} ครั้ง (เกิน ${roster.rules.maxRequestsPerPerson} เวร)`
        );
        for (let d = 1; d <= totalDays; d++) {
          const c = getCell(roster, s.id, d);
          if (c.lockType === 'req_off' || c.lockType === 'req_shift' || c.lockType === 'req_way') {
            refs.push({ staffId: s.id, day: d });
          }
        }
      }
    }

    items.push({
      id: 'max_requests',
      code: 'ขอเวร',
      title: `ขอเวรไม่เกิน ${roster.rules.maxRequestsPerPerson} เวร/คน`,
      status: details.length === 0 ? 'pass' : 'error',
      summary:
        details.length === 0
          ? 'ทุกคนอยู่ในโควตาขอเวร'
          : `มีคนขอเวรเกินโควตา ${details.length} คน`,
      details,
      refs,
    });
  }

  // 5. กฎข้อ 6: ขอเวย์ต้องเป็นเวรเช้า & ห้ามทับขอหยุด
  {
    const details: string[] = [];
    const refs: ValidationCellRef[] = [];

    for (const s of roster.staff) {
      for (let d = 1; d <= totalDays; d++) {
        const c = getCell(roster, s.id, d);
        if (c.lockType === 'req_way' && roster.rules.forceMorningOnWayRequest && c.shift !== 'ช') {
          details.push(`${s.name} วันที่ ${d}: ขอเวย์ต้องเป็นเวรเช้า (ช)`);
          refs.push({ staffId: s.id, day: d });
        }
        if (c.lockType === 'req_way' && c.isOT) {
          details.push(`${s.name} วันที่ ${d}: ห้ามวงกลม OT ในวันขอเวย์`);
          refs.push({ staffId: s.id, day: d });
        }
        if (c.lockType === 'req_meeting' && c.shift !== 'ช') {
          details.push(`${s.name} วันที่ ${d}: ขอประชุมต้องเป็นเวรเช้า (ช)`);
          refs.push({ staffId: s.id, day: d });
        }
        if (c.lockType === 'req_meeting' && c.isOT) {
          details.push(`${s.name} วันที่ ${d}: ห้ามวงกลม OT ในวันขอประชุม`);
          refs.push({ staffId: s.id, day: d });
        }
        if (c.lockType === 'req_off' && c.shift !== '') {
          details.push(`${s.name} วันที่ ${d}: ลงเวรทับวันขอหยุด`);
          refs.push({ staffId: s.id, day: d });
        }
      }
    }

    items.push({
      id: 'way_and_locks',
      code: 'ขอเวย์/ล็อก',
      title: 'ขอเวย์บังคับเช้า & วันขอหยุด',
      status: details.length === 0 ? 'pass' : 'error',
      summary:
        details.length === 0 ? 'ตรงตามที่ล็อกครบทุกช่อง' : `ขัดแย้งกับช่องที่ล็อก ${details.length} จุด`,
      details,
      refs,
    });
  }

  // 6. กฎข้อ 5: คลินิกอนามัยครอบครัว เพิ่มได้เฉพาะวันพฤหัส (+1 คน)
  {
    const details: string[] = [];
    const refs: ValidationCellRef[] = [];

    if (roster.rules.clinicExtraOnlyThursday) {
      for (let d = 1; d <= totalDays; d++) {
        const dow = getDayOfWeek(d, roster.month, roster.yearBE);
        const dowName = THAI_DAYS_SHORT[dow];
        const isHol = isOfficialHoliday(roster, d);

        const rnStaff = roster.staff.filter((s) => s.group === 'RN');
        let clinicCount = 0;
        const taggedStaff: string[] = [];

        for (const s of rnStaff) {
          const c = getCell(roster, s.id, d);
          if (c.lockType === 'req_way' || c.lockType === 'req_meeting') continue;
          if (hasMorning(c.shift) && (s.roleType === 'fixed_clinic' || c.clinicTag === 'C' || c.clinicTag === 'B')) {
            clinicCount++;
            if (c.clinicTag === 'C' || c.clinicTag === 'B') taggedStaff.push(s.id);
          }
        }

        if (isHol && clinicCount > 0) {
          details.push(`วันที่ ${d} (วันหยุด): มีคนลงคลินิกอนามัยครอบครัว ${clinicCount} คน`);
          taggedStaff.forEach((sid) => refs.push({ staffId: sid, day: d }));
        } else if (!isHol && dow !== 4 && clinicCount > roster.rules.rnWeekdayClinicM) {
          details.push(`วันที่ ${d} (${dowName}): คลินิกเกิน 1 คน (เพิ่มได้เฉพาะวันพฤหัส)`);
          taggedStaff.forEach((sid) => refs.push({ staffId: sid, day: d }));
        } else if (!isHol && dow === 4 && clinicCount > roster.rules.rnWeekdayClinicM + 1) {
          details.push(`วันที่ ${d} (พฤหัส): คลินิกมี ${clinicCount} คน (เกินสูงสุด 2 คน)`);
          taggedStaff.forEach((sid) => refs.push({ staffId: sid, day: d }));
        }
      }
    }

    items.push({
      id: 'clinic_thursday_rule',
      code: 'คลินิก',
      title: 'คลินิกอนามัยฯ เพิ่มได้เฉพาะวันพฤหัส',
      status: details.length === 0 ? 'pass' : 'error',
      summary: details.length === 0 ? 'คลินิกถูกต้องตามเกณฑ์' : `คลินิกเกินเกณฑ์ ${details.length} วัน`,
      details,
      refs,
    });
  }

  // 7. กฎข้อ 3: เคสรีเฟอร์ (Refer) มีคนแทนครบหรือไม่
  {
    const details: string[] = [];
    const refs: ValidationCellRef[] = [];

    for (const s of roster.staff) {
      for (let d = 1; d <= totalDays; d++) {
        const c = getCell(roster, s.id, d);
        if (c.isRefer && c.referNeedCover) {
          const st = getDayTargetsAndActuals(roster, s.group, d);
          if (hasMorning(c.shift) && st.referUncoveredM > 0) {
            details.push(`วันที่ ${d} (${s.name} รีเฟอร์เช้า): ยังขาดคนมาแทน ${st.referUncoveredM} คน`);
            refs.push({ staffId: s.id, day: d });
          }
          if (hasAfternoon(c.shift) && st.referUncoveredA > 0) {
            details.push(`วันที่ ${d} (${s.name} รีเฟอร์บ่าย): ยังขาดคนมาแทน ${st.referUncoveredA} คน`);
            refs.push({ staffId: s.id, day: d });
          }
          if (hasNight(c.shift) && st.referUncoveredN > 0) {
            details.push(`วันที่ ${d} (${s.name} รีเฟอร์ดึก): ยังขาดคนมาแทน ${st.referUncoveredN} คน`);
            refs.push({ staffId: s.id, day: d });
          }
        }
      }
    }

    items.push({
      id: 'refer_coverage',
      code: 'รีเฟอร์',
      title: 'คนขึ้นแทนกรณีติดรีเฟอร์',
      status: details.length === 0 ? 'pass' : 'warning',
      summary: details.length === 0 ? 'ไม่มีเคสรีเฟอร์ที่ขาดคนแทน' : `รีเฟอร์ขาดคนแทน ${details.length} จุด`,
      details,
      refs,
    });
  }

  // 8. ดึกติดกันเกินเกณฑ์ (เช่น > 2 คืนสำหรับ RN)
  {
    const details: string[] = [];
    const refs: ValidationCellRef[] = [];

    for (const s of roster.staff) {
      if (s.roleType !== 'rotating') continue;
      let nightStreak = 0;

      for (let d = 1; d <= totalDays; d++) {
        const c = getCell(roster, s.id, d);
        if (hasNight(c.shift)) {
          nightStreak++;
          if (nightStreak > roster.rules.maxConsecutiveNightShifts) {
            details.push(
              `${s.name} วันที่ ${d}: อยู่เวรดึกติดกัน ${nightStreak} คืน (เกิน ${roster.rules.maxConsecutiveNightShifts} คืน)`
            );
            refs.push({ staffId: s.id, day: d });
          }
        } else {
          nightStreak = 0;
        }
      }
    }

    items.push({
      id: 'night_streak',
      code: 'ดึกติดกัน',
      title: `เวรดึกติดกันไม่เกิน ${roster.rules.maxConsecutiveNightShifts} คืน`,
      status: details.length === 0 ? 'pass' : 'warning',
      summary:
        details.length === 0
          ? 'ไม่มีใครอยู่ดึกติดกันเกินกำหนด'
          : `พบอยู่ดึกติดกันเกินกำหนด ${details.length} จุด`,
      details,
      refs,
    });
  }

  // 9. กฎข้อ 2: ความสมดุลเวรรวมในกลุ่มหมุนเวียน
  {
    const details: string[] = [];
    const refs: ValidationCellRef[] = [];

    for (const group of ['RN', 'NA'] as const) {
      const rot = roster.staff.filter((s) => s.group === group && s.roleType === 'rotating');
      if (rot.length <= 1) continue;

      const summaries = rot.map((s) => ({ staff: s, sum: calculateStaffSummary(roster, s) }));
      const totals = summaries.map((x) => x.sum.totalShifts);
      const maxT = Math.max(...totals);
      const minT = Math.min(...totals);

      if (maxT - minT > 3) {
        details.push(
          `กลุ่ม ${group}: จำนวนเวรรวมห่างกัน ${maxT - minT} เวร (สูงสุด ${maxT} / ต่ำสุด ${minT})`
        );
      }
    }

    items.push({
      id: 'balance_fairness',
      code: 'สมดุลเวร',
      title: 'เกลี่ยจำนวนเวรและวันหยุดใกล้เคียงกัน',
      status: details.length === 0 ? 'pass' : 'warning',
      summary:
        details.length === 0
          ? 'จำนวนเวรและวันหยุดเฉลี่ยใกล้เคียงกัน'
          : `จำนวนเวรต่างกันเกินเกณฑ์ ${details.length} กลุ่ม`,
      details,
      refs,
    });
  }

  // 10. กฎข้อ 8 & 9: ยอดมาร์คตัวแดง OT ตรงตามยอดสิทธิ์ OT
  {
    const details: string[] = [];
    const refs: ValidationCellRef[] = [];

    for (const s of roster.staff) {
      if (!s.calculatesOT) continue;
      const sum = calculateStaffSummary(roster, s);
      if (sum.otTotal <= 0) continue;

      const markedTotal = sum.markedRedM + sum.markedRedN + sum.markedRedA;
      if (markedTotal !== sum.otTotal) {
        details.push(
          `${s.name}: มีสิทธิ์ OT ${sum.otTotal} เวร (${sum.quotaM}*${sum.quotaBD}) แต่วงกลม OT ไว้ ${markedTotal} ช่อง`
        );
        refs.push({ staffId: s.id });
      }
    }

    items.push({
      id: 'ot_quota_check',
      code: 'วงกลม OT',
      title: 'จำนวนวงกลม OT ตรงกับสิทธิ์ OT',
      status: details.length === 0 ? 'pass' : 'warning',
      summary:
        details.length === 0
          ? 'วงกลมช่องเวร OT ครบตรงยอดทุกคน'
          : `วงกลม OT ยังไม่ตรงยอด ${details.length} คน`,
      details,
      refs,
    });
  }

  return items;
}
