import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { MonthRoster, StaffGroup } from '../types';
import {
  getDaysInMonth,
  isWeekendDay,
  THAI_MONTHS,
  THAI_MONTHS_SHORT,
} from '../constants/thaiCalendar';
import {
  buildAutoClinicRemark,
  calculateStaffSummary,
  getCell,
  getDayTargetsAndActuals,
  getStandardWorkDays,
} from './otCalculator';
import { calculateGroupPay, PayRatesConfig } from './payCalculator';

interface CircleTarget {
  row0: number; // 0-based Excel row index
  col0: number; // 0-based Excel col index
}

const THIN_SIDE: Partial<ExcelJS.Border> = {
  style: 'thin',
  color: { argb: 'FF000000' },
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: THIN_SIDE,
  left: THIN_SIDE,
  bottom: THIN_SIDE,
  right: THIN_SIDE,
};

const FONT_FAMILY = 'Angsana New';

function makeFont(size: number, bold = false): Partial<ExcelJS.Font> {
  return {
    name: FONT_FAMILY,
    size,
    bold,
    color: { argb: 'FF000000' },
  };
}

const FONT_16 = makeFont(16, false);
const FONT_16_BOLD = makeFont(16, true);
const FONT_15 = makeFont(15, false);
const FONT_14 = makeFont(14, false);
const FONT_14_BOLD = makeFont(14, true);
const FONT_13 = makeFont(13, false);
const FONT_12 = makeFont(12, false);

function drawBoxBorder(
  ws: ExcelJS.Worksheet,
  rTop: number,
  rBot: number,
  cLeft: number,
  cRight: number
) {
  for (let r = rTop; r <= rBot; r++) {
    for (let c = cLeft; c <= cRight; c++) {
      const cell = ws.getCell(r, c);
      const cur = cell.border || {};
      const next: Partial<ExcelJS.Borders> = { ...cur };
      if (r === rTop) next.top = THIN_SIDE;
      if (r === rBot) next.bottom = THIN_SIDE;
      if (c === cLeft) next.left = THIN_SIDE;
      if (c === cRight) next.right = THIN_SIDE;
      cell.border = next;
    }
  }
}

function getPositionFont(position: string, group: StaffGroup): Partial<ExcelJS.Font> {
  if (position.length >= 16) return FONT_12; // เช่น พว.ชำนาญการพิเศษ
  if (group === 'NA') return FONT_15;        // เช่น ผู้ช่วยเหลือคนไข้
  return FONT_14;                            // เช่น พว.ชำนาญการ, พว.ปฏิบัติการ
}

function colNumToLetter(col: number): string {
  let letter = '';
  let c = col;
  while (c > 0) {
    const rem = (c - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    c = Math.floor((c - 1) / 26);
  }
  return letter;
}

function writeGroupTable(
  ws: ExcelJS.Worksheet,
  roster: MonthRoster,
  group: StaffGroup,
  startRow: number,
  otCircles: CircleTarget[],
  payRates?: PayRatesConfig
): { endRow: number; nextStartRow: number } {
  const totalDays = getDaysInMonth(roster.month, roster.yearBE);
  const stdDays = getStandardWorkDays(roster);
  const staffList = roster.staff.filter((s) => s.group === group);
  const summaries = staffList.map((s) => calculateStaffSummary(roster, s));
  const groupPay = payRates ? calculateGroupPay(roster, group, payRates) : null;
  const lastDayCol = 3 + totalDays; // 31 days => col 34 (AH)
  const lastDayLetter = colNumToLetter(lastDayCol);

  const rTitle = startRow;
  const rHdr1 = startRow + 1;
  const rHdr2 = startRow + 2;

  // Row 1: Title row (matches exact original layout & Angsana New 16pt Bold)
  ws.getRow(rTitle).height = 23.4;
  ws.getCell(rTitle, 4).value = 'ตารางเวรประจำเดือน'; // Unmerged D1 overflows cleanly across E1:H1 like original
  ws.getCell(rTitle, 4).font = FONT_16_BOLD;
  ws.getCell(rTitle, 4).alignment = { vertical: 'middle', horizontal: 'left' };

  ws.getCell(rTitle, 9).value = THAI_MONTHS[roster.month - 1];
  ws.mergeCells(rTitle, 9, rTitle, 11);
  ws.getCell(rTitle, 9).font = FONT_16_BOLD;
  ws.getCell(rTitle, 9).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rTitle, 12).value = 'พ.ศ.';
  ws.getCell(rTitle, 12).font = FONT_16_BOLD;
  ws.getCell(rTitle, 12).alignment = { vertical: 'middle', horizontal: 'left' };

  ws.getCell(rTitle, 13).value = roster.yearBE;
  ws.mergeCells(rTitle, 13, rTitle, 14);
  ws.getCell(rTitle, 13).font = FONT_16_BOLD;
  ws.getCell(rTitle, 13).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rTitle, 15).value = ' หอผู้ป่วย  ';
  ws.mergeCells(rTitle, 15, rTitle, 16);
  ws.getCell(rTitle, 15).font = FONT_16_BOLD;
  ws.getCell(rTitle, 15).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rTitle, 17).value = roster.wardName;
  ws.mergeCells(rTitle, 17, rTitle, 20);
  ws.getCell(rTitle, 17).font = FONT_16_BOLD;
  ws.getCell(rTitle, 17).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rTitle, 21).value = 'จำนวน';
  ws.mergeCells(rTitle, 21, rTitle, 22);
  ws.getCell(rTitle, 21).font = FONT_16_BOLD;
  ws.getCell(rTitle, 21).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rTitle, 23).value = roster.bedCount;
  ws.getCell(rTitle, 23).font = FONT_16_BOLD;
  ws.getCell(rTitle, 23).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rTitle, 24).value = 'เตียง';
  ws.getCell(rTitle, 24).font = FONT_16_BOLD;
  ws.getCell(rTitle, 24).alignment = { vertical: 'middle', horizontal: 'left' };

  // Right-side shift code headers AM(39)..AR(44)
  if (group === 'RN') {
    const rightHeaders = ['ช', 'ด', 'บ', 'ด/บ', 'ช/บ', 'รวม'];
    rightHeaders.forEach((h, i) => {
      const cell = ws.getCell(rTitle, 39 + i);
      cell.value = h;
      cell.font = i === 0 ? FONT_14_BOLD : FONT_16_BOLD;
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      if (i < 5) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFFFFF00' },
        };
      }
    });
  }

  // Row 2 & 3: Main Table Headers (Angsana New 16pt regular, rotated vertical headers on AI..AK)
  ws.getRow(rHdr1).height = 23.25;
  ws.getRow(rHdr2).height = 23.4;

  ws.getCell(rHdr1, 1).value = 'ที่';
  ws.mergeCells(rHdr1, 1, rHdr2, 1);
  ws.getCell(rHdr1, 2).value = 'ชื่อ - สกุล';
  ws.mergeCells(rHdr1, 2, rHdr2, 2);
  ws.getCell(rHdr1, 3).value = 'ตำแหน่ง';
  ws.mergeCells(rHdr1, 3, rHdr2, 3);
  ws.getCell(rHdr1, 4).value = 'วันที่ปฏิบัติงาน';
  ws.mergeCells(rHdr1, 4, rHdr1, 34); // D..AH

  const fixedSummaryCols: [number, string, boolean][] = [
    [35, 'วันทำงาน', true],
    [36, 'ward ติด', true],
    [37, 'ติด ward', true],
    [38, 'OT', false],
  ];
  for (const [colIdx, label] of fixedSummaryCols) {
    ws.getCell(rHdr1, colIdx).value = label;
    ws.mergeCells(rHdr1, colIdx, rHdr2, colIdx);
  }

  // Style A..AL header cells (regular Angsana New 16pt, exact original)
  for (let c = 1; c <= 38; c++) {
    for (const r of [rHdr1, rHdr2]) {
      const cell = ws.getCell(r, c);
      cell.font = FONT_16;
      cell.border = THIN_BORDER;
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    }
  }
  ws.getCell(rHdr1, 2).alignment = { vertical: 'middle', horizontal: 'center', shrinkToFit: true };
  ws.getCell(rHdr1, 3).alignment = { vertical: 'middle', horizontal: 'center', shrinkToFit: true };

  // Apply 90° upward vertical rotation to วันทำงาน / ward ติด / ติด ward (exact original!)
  for (const [colIdx, , rotated] of fixedSummaryCols) {
    if (rotated) {
      ws.getCell(rHdr1, colIdx).alignment = {
        vertical: 'middle',
        horizontal: 'center',
        textRotation: 90,
        shrinkToFit: true,
      };
    }
  }

  // Day numbers 1..31 on rHdr2 with YELLOW fill on weekends/public holidays
  for (let d = 1; d <= 31; d++) {
    const colIdx = 3 + d;
    const cell = ws.getCell(rHdr2, colIdx);
    if (d <= totalDays) {
      cell.value = d;
      const isHol =
        isWeekendDay(d, roster.month, roster.yearBE) ||
        Boolean(roster.days[d]?.isPublicHoliday);
      if (isHol) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFFFFF00' },
        };
      }
    }
  }

  // Right-side yellow headers AM..AQ (on rHdr2 for RN, rHdr1 for NA — exact original!)
  const rightHdrRow = group === 'RN' ? rHdr2 : rHdr1;
  ['ช', 'ด', 'บ', 'ด/บ', 'ช/บ'].forEach((lbl, i) => {
    const cell = ws.getCell(rightHdrRow, 39 + i);
    cell.value = lbl;
    cell.font = i === 0 ? FONT_14_BOLD : FONT_16_BOLD;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFFFFF00' },
    };
  });
  ws.getCell(rightHdrRow, 44).value = 'รวม';
  ws.getCell(rightHdrRow, 44).font = FONT_16_BOLD;
  ws.getCell(rightHdrRow, 44).alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getCell(rightHdrRow, 45).value = 'บ/ด';
  ws.getCell(rightHdrRow, 45).font = FONT_14_BOLD;
  ws.getCell(rightHdrRow, 45).alignment = { vertical: 'middle', horizontal: 'center' };

  // OT split headers AU(47), AV(48), AW(49)
  const otSplitHdrRow = group === 'RN' ? rHdr1 : rHdr2;
  ['ช', 'ด', 'บ'].forEach((lbl, i) => {
    const cell = ws.getCell(otSplitHdrRow, 47 + i);
    cell.value = lbl;
    cell.font = FONT_14;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  // Optional 3 closing pay columns (AX=50, AY=51, AZ=52) for Tab 4 Excel export
  if (groupPay) {
    const payHeaders: [number, string, string][] = [
      [50, 'ค่าเวรปกติ', 'FFE0F2FE'],
      [51, 'ค่า OT', 'FFFEF3C7'],
      [52, 'รวมค่าเวร', 'FFD1FAE5'],
    ];
    for (const [colIdx, lbl, argb] of payHeaders) {
      ws.getCell(rHdr1, colIdx).value = lbl;
      ws.mergeCells(rHdr1, colIdx, rHdr2, colIdx);
      for (const r of [rHdr1, rHdr2]) {
        const cell = ws.getCell(r, colIdx);
        cell.font = FONT_14_BOLD;
        cell.border = THIN_BORDER;
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } };
      }
    }
  }

  // Staff Rows (height 23.4pt exact original)
  const firstStaffRow = rHdr2 + 1;
  let sumOtM = 0;
  let sumOtN = 0;
  let sumOtA = 0;
  let peopleOtM = 0;
  let peopleOtA = 0;
  let peopleOtN = 0;

  staffList.forEach((s, idx) => {
    const r = firstStaffRow + idx;
    const sum = summaries[idx];
    ws.getRow(r).height = 23.4;

    const cIdx = ws.getCell(r, 1);
    cIdx.value = idx + 1;
    cIdx.font = FONT_16;
    cIdx.border = THIN_BORDER;
    cIdx.alignment = { vertical: 'middle', horizontal: 'center' };

    const cName = ws.getCell(r, 2);
    cName.value = s.name;
    cName.font = FONT_16;
    cName.border = THIN_BORDER;
    cName.alignment = { vertical: 'middle', horizontal: 'left', shrinkToFit: true };

    const cPos = ws.getCell(r, 3);
    cPos.value = s.position;
    cPos.font = getPositionFont(s.position, group);
    cPos.border = THIN_BORDER;
    cPos.alignment = { vertical: 'middle', horizontal: 'center', shrinkToFit: true };

    for (let d = 1; d <= 31; d++) {
      const colIdx = 3 + d;
      const cell = ws.getCell(r, colIdx);
      cell.font = FONT_16;
      cell.border = THIN_BORDER;
      cell.alignment = { vertical: 'middle', horizontal: 'center' };

      if (d <= totalDays) {
        const cd = getCell(roster, s.id, d);
        if (cd.shift) {
          cell.value = cd.shift;
          // Record OT circle coordinates (0-based for DrawingML)
          if (cd.isOT) {
            otCircles.push({ row0: r - 1, col0: colIdx - 1 });
          }
        } else if (cd.lockType === 'leave' && cd.leaveLabel) {
          cell.value = cd.leaveLabel;
          if (cd.leaveLabel.length > 2) {
            cell.alignment = { vertical: 'middle', horizontal: 'center', shrinkToFit: true };
          }
        }
      }
    }

    // Formulas in summary columns matching original sheet
    const cWork = ws.getCell(r, 35); // AI
    cWork.value = { formula: `AR${r}`, result: sum.totalShifts };
    cWork.font = FONT_16;
    cWork.border = THIN_BORDER;
    cWork.alignment = { vertical: 'middle', horizontal: 'center' };

    const cWDebt = ws.getCell(r, 36); // AJ
    cWDebt.value = s.wardDebt || 0;
    cWDebt.font = FONT_16;
    cWDebt.border = THIN_BORDER;
    cWDebt.alignment = { vertical: 'middle', horizontal: 'center' };

    const cDebtW = ws.getCell(r, 37); // AK
    cDebtW.value = s.debtWard || 0;
    cDebtW.font = FONT_16;
    cDebtW.border = THIN_BORDER;
    cDebtW.alignment = { vertical: 'middle', horizontal: 'center' };

    const cOT = ws.getCell(r, 38); // AL
    cOT.value = s.calculatesOT
      ? { formula: `MAX(0,AI${r}-${stdDays}+AJ${r}-AK${r})`, result: sum.otTotal }
      : 0;
    cOT.font = FONT_16;
    cOT.border = THIN_BORDER;
    cOT.alignment = { vertical: 'middle', horizontal: 'center' };

    // AM..AQ shift counts (Angsana New 14pt, exact original fills)
    const cM = ws.getCell(r, 39);
    cM.value = { formula: `COUNTIF(D${r}:${lastDayLetter}${r},"ช")`, result: sum.countM };
    cM.font = FONT_14;
    cM.border = THIN_BORDER;
    cM.alignment = { vertical: 'middle', horizontal: 'center' };

    const cN = ws.getCell(r, 40);
    cN.value = { formula: `COUNTIF(D${r}:${lastDayLetter}${r},"ด")`, result: sum.countN };
    cN.font = FONT_14;
    cN.border = THIN_BORDER;
    cN.alignment = { vertical: 'middle', horizontal: 'center' };
    cN.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFF00FF' } };

    const cA = ws.getCell(r, 41);
    cA.value = { formula: `COUNTIF(D${r}:${lastDayLetter}${r},"บ")`, result: sum.countA };
    cA.font = FONT_14;
    cA.border = THIN_BORDER;
    cA.alignment = { vertical: 'middle', horizontal: 'center' };
    cA.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF00FFFF' } };

    const cDB = ws.getCell(r, 42);
    cDB.value = { formula: `COUNTIF(D${r}:${lastDayLetter}${r},"ด/บ")*2`, result: sum.countNA_Double };
    cDB.font = FONT_14;
    cDB.border = THIN_BORDER;
    cDB.alignment = { vertical: 'middle', horizontal: 'center' };

    const cCB = ws.getCell(r, 43);
    cCB.value = { formula: `COUNTIF(D${r}:${lastDayLetter}${r},"ช/บ")*2`, result: sum.countMA_Double };
    cCB.font = FONT_14;
    cCB.border = THIN_BORDER;
    cCB.alignment = { vertical: 'middle', horizontal: 'center' };

    const cTot = ws.getCell(r, 44);
    cTot.value = { formula: `SUM(AM${r}:AQ${r})`, result: sum.totalShifts };
    cTot.font = FONT_14;
    cTot.alignment = { vertical: 'middle', horizontal: 'center' };

    const cBD = ws.getCell(r, 45);
    cBD.value = { formula: `AN${r}+AO${r}+AP${r}`, result: sum.totalBD };
    cBD.font = FONT_14;
    cBD.alignment = { vertical: 'middle', horizontal: 'center' };

    // OT breakdown AU(47), AV(48), AW(49)
    if (s.calculatesOT) {
      ws.getCell(r, 47).value = sum.otM;
      ws.getCell(r, 48).value = sum.otN;
      ws.getCell(r, 49).value = sum.otA;
      sumOtM += sum.otM;
      sumOtN += sum.otN;
      sumOtA += sum.otA;
      if (sum.otM > 0) peopleOtM++;
      if (sum.otA > 0) peopleOtA++;
      if (sum.otN > 0) peopleOtN++;
    }
    for (let c = 47; c <= 49; c++) {
      const cell = ws.getCell(r, c);
      cell.font = group === 'RN' ? FONT_16 : FONT_14;
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    }

    if (groupPay) {
      const payRow = groupPay.rows[idx];
      const cNorm = ws.getCell(r, 50); // AX
      cNorm.value = payRow.normalPayTotal;
      cNorm.numFmt = '#,##0';
      cNorm.font = FONT_14;
      cNorm.border = THIN_BORDER;
      cNorm.alignment = { vertical: 'middle', horizontal: 'right' };
      cNorm.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F9FF' } };

      const cOtPay = ws.getCell(r, 51); // AY
      cOtPay.value = payRow.otPayTotal;
      cOtPay.numFmt = '#,##0';
      cOtPay.font = FONT_14;
      cOtPay.border = THIN_BORDER;
      cOtPay.alignment = { vertical: 'middle', horizontal: 'right' };
      cOtPay.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFBEB' } };

      const cGrandPay = ws.getCell(r, 52); // AZ
      cGrandPay.value = { formula: `AX${r}+AY${r}`, result: payRow.grandTotal };
      cGrandPay.numFmt = '#,##0';
      cGrandPay.font = FONT_14_BOLD;
      cGrandPay.border = THIN_BORDER;
      cGrandPay.alignment = { vertical: 'middle', horizontal: 'right' };
      cGrandPay.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
    }
  });

  const lastStaffRow = firstStaffRow + staffList.length - 1;
  const rSum = lastStaffRow + 1;
  ws.getRow(rSum).height = 23.4;

  // Give full grid borders across A..AL on rSum (exact original!)
  for (let c = 1; c <= 38; c++) {
    const cell = ws.getCell(rSum, c);
    cell.font = FONT_16;
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  }

  // Total row under staff
  const totalShiftsGroup = summaries.reduce((a, b) => a + b.totalShifts, 0);
  const totalOtGroup = summaries.reduce((a, b) => a + b.otTotal, 0);

  if (group === 'NA') {
    ws.getCell(rSum, 34).value = 'รวม';
    ws.getCell(rSum, 34).font = FONT_16;
    ws.getCell(rSum, 34).alignment = { vertical: 'middle', horizontal: 'center' };
  }

  ws.getCell(rSum, 35).value = {
    formula: `SUM(AI${firstStaffRow}:AI${lastStaffRow})`,
    result: totalShiftsGroup,
  };
  ws.getCell(rSum, 36).value = { formula: `SUM(AJ${firstStaffRow}:AJ${lastStaffRow})`, result: 0 };
  ws.getCell(rSum, 37).value = { formula: `SUM(AK${firstStaffRow}:AK${lastStaffRow})`, result: 0 };
  ws.getCell(rSum, 38).value = {
    formula: `SUM(AL${firstStaffRow}:AL${lastStaffRow})`,
    result: totalOtGroup,
  };
  for (let c = 39; c <= 45; c++) {
    const colL = colNumToLetter(c);
    const cell = ws.getCell(rSum, c);
    cell.value = { formula: `SUM(${colL}${firstStaffRow}:${colL}${lastStaffRow})` };
    cell.font = FONT_14;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    if (c <= 43) cell.border = THIN_BORDER;
  }
  ws.getCell(rSum, 47).value = { formula: `SUM(AU${firstStaffRow}:AU${lastStaffRow})`, result: sumOtM };
  ws.getCell(rSum, 48).value = { formula: `SUM(AV${firstStaffRow}:AV${lastStaffRow})`, result: sumOtN };
  ws.getCell(rSum, 49).value = { formula: `SUM(AW${firstStaffRow}:AW${lastStaffRow})`, result: sumOtA };
  for (let c = 47; c <= 49; c++) {
    const cell = ws.getCell(rSum, c);
    cell.font = FONT_14;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  }

  if (groupPay) {
    const paySums: [number, string, number, string][] = [
      [50, 'AX', groupPay.totalNormalPay, 'FFE0F2FE'],
      [51, 'AY', groupPay.totalOtPay, 'FFFEF3C7'],
      [52, 'AZ', groupPay.grandTotal, 'FFD1FAE5'],
    ];
    for (const [colIdx, colL, resVal, argb] of paySums) {
      const cell = ws.getCell(rSum, colIdx);
      cell.value = { formula: `SUM(${colL}${firstStaffRow}:${colL}${lastStaffRow})`, result: resVal };
      cell.numFmt = '#,##0';
      cell.font = FONT_14_BOLD;
      cell.border = THIN_BORDER;
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } };
    }
  }

  // Blank bordered grid rows between staff total and daily summary (matches original exact row count!)
  // RN default 9 staff -> 2 blank rows (Rows 14-15, rClinic=16)
  // NA default 5 staff -> 5 blank rows (Rows 35-39, rClinic=40)
  const minStaffPlusSpacerRows = group === 'RN' ? 11 : 10;
  const blankGridRows = Math.max(1, minStaffPlusSpacerRows - staffList.length);
  for (let i = 1; i <= blankGridRows; i++) {
    const rBlank = rSum + i;
    ws.getRow(rBlank).height = 23.4;
    for (let c = 1; c <= 38; c++) {
      const cell = ws.getCell(rBlank, c);
      cell.font = FONT_16;
      cell.border = THIN_BORDER;
    }
  }

  // Daily Summary Rows (4 rows: คลินิก, รวมยอด เวรเช้า, เวรบ่าย, เวรดึก)
  const rClinic = rSum + blankGridRows + 1;
  const rWardM = rClinic + 1;
  const rWardA = rClinic + 2;
  const rWardN = rClinic + 3;
  const rGrand = rClinic + 4;

  const dailyLabelFont = group === 'RN' ? FONT_14 : FONT_16;
  const dailyLabels: [number, string, 'left' | 'center'][] = [
    [rClinic, 'คลินิกอนามัยครอบครัว เวรเช้า', 'left'],
    [rWardM, 'รวมยอด      เวรเช้า', 'left'],
    [rWardA, 'เวรบ่าย', 'center'],
    [rWardN, 'เวรดึก', 'center'],
  ];

  for (const [r, lbl, hAlign] of dailyLabels) {
    ws.getRow(r).height = r === rWardA && group === 'NA' ? 24.6 : 23.4;
    ws.getCell(r, 1).font = FONT_16;
    ws.getCell(r, 1).border = THIN_BORDER;

    const cLbl = ws.getCell(r, 2);
    cLbl.value = lbl;
    cLbl.font = r === rClinic ? FONT_14 : dailyLabelFont;
    cLbl.border = THIN_BORDER;
    cLbl.alignment = { vertical: 'middle', horizontal: hAlign, shrinkToFit: r === rClinic };

    ws.getCell(r, 3).font = dailyLabelFont;
    ws.getCell(r, 3).border = THIN_BORDER;
  }

  let totClinic = 0;
  let totWardM = 0;
  let totA = 0;
  let totN = 0;

  for (let d = 1; d <= 31; d++) {
    const colIdx = 3 + d;
    const st = d <= totalDays ? getDayTargetsAndActuals(roster, group, d) : null;

    const c1 = ws.getCell(rClinic, colIdx);
    const c2 = ws.getCell(rWardM, colIdx);
    const c3 = ws.getCell(rWardA, colIdx);
    const c4 = ws.getCell(rWardN, colIdx);

    if (st) {
      if (st.actualClinicM > 0) c1.value = st.actualClinicM;
      c2.value = st.actualWardM;
      c3.value = st.actualA;
      c4.value = st.actualN;
      totClinic += st.actualClinicM;
      totWardM += st.actualWardM;
      totA += st.actualA;
      totN += st.actualN;
    }

    c1.font = FONT_14;
    c2.font = group === 'RN' ? FONT_14 : FONT_16;
    c3.font = group === 'RN' ? FONT_14 : FONT_16;
    c4.font = group === 'RN' ? FONT_14 : FONT_16;

    for (const c of [c1, c2, c3, c4]) {
      c.border = THIN_BORDER;
      c.alignment = { vertical: 'middle', horizontal: 'center' };
    }
  }

  ws.getCell(rClinic, 35).value = { formula: `SUM(D${rClinic}:AH${rClinic})`, result: totClinic };
  ws.getCell(rWardM, 35).value = { formula: `SUM(D${rWardM}:AH${rWardM})`, result: totWardM };
  ws.getCell(rWardA, 35).value = { formula: `SUM(D${rWardA}:AH${rWardA})`, result: totA };
  ws.getCell(rWardN, 35).value = { formula: `SUM(D${rWardN}:AH${rWardN})`, result: totN };
  for (const r of [rClinic, rWardM, rWardA, rWardN]) {
    const c = ws.getCell(r, 35);
    c.font = FONT_14;
    c.border = THIN_BORDER;
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    for (let colIdx = 36; colIdx <= 38; colIdx++) {
      const emptyCell = ws.getCell(r, colIdx);
      emptyCell.font = FONT_16;
      emptyCell.border = THIN_BORDER;
    }
  }

  // Grand Total row (Row 20 / Row 44, height 23.4) with full table grid borders
  ws.getRow(rGrand).height = 23.4;
  for (let c = 1; c <= 38; c++) {
    const cell = ws.getCell(rGrand, c);
    cell.font = FONT_16;
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  }
  ws.getCell(rGrand, 34).value = 'รวม';
  ws.getCell(rGrand, 35).value = {
    formula: `SUM(AI${rClinic}:AI${rWardN})`,
    result: totClinic + totWardM + totA + totN,
  };

  // Bottom OT & Signatures Box (3 rows with 5 clean bordered sections + Remark row)
  const rOtSummary = rGrand + 1;
  const rSig1 = rOtSummary + 1;
  const rSig2 = rOtSummary + 2;
  const rRem = rOtSummary + 3;

  ws.getRow(rOtSummary).height = 23.4;
  ws.getRow(rSig1).height = 24.6;
  ws.getRow(rSig2).height = 24.6;

  // Draw the 5 exact outer/divider boxes spanning A..AL across the 3 rows
  drawBoxBorder(ws, rOtSummary, rSig2, 1, 3);    // Box 1: หัวหน้างาน (A..C)
  drawBoxBorder(ws, rOtSummary, rSig2, 4, 12);   // Box 2: ผู้ตรวจสอบ (D..L)
  drawBoxBorder(ws, rOtSummary, rSig2, 13, 22);  // Box 3: หัวหน้าพยาบาล (M..V)
  drawBoxBorder(ws, rOtSummary, rSig2, 23, 32);  // Box 4: รวมจำนวน OT (W..AF)
  drawBoxBorder(ws, rOtSummary, rSig2, 33, 38);  // Box 5: รวมจำนวนเวรบ่ายดึก (AG..AL)

  const netBD = Math.max(0, totA + totN - sumOtN - sumOtA);

  // Box 4: OT Summary (W..AF)
  ws.getCell(rOtSummary, 23).value = 'รวมจำนวน OT';
  ws.mergeCells(rOtSummary, 23, rOtSummary, 25);
  ws.getCell(rOtSummary, 23).font = FONT_12;
  ws.getCell(rOtSummary, 23).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rOtSummary, 26).value = { formula: `AL${rSum}`, result: totalOtGroup };
  ws.getCell(rOtSummary, 26).font = FONT_16;
  ws.getCell(rOtSummary, 26).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rOtSummary, 27).value = 'เวร';
  ws.getCell(rOtSummary, 27).font = FONT_16;
  ws.getCell(rOtSummary, 27).alignment = { vertical: 'middle', horizontal: 'left' };

  ws.getCell(rOtSummary, 28).value = 'เวรเช้า';
  ws.mergeCells(rOtSummary, 28, rOtSummary, 29);
  ws.getCell(rOtSummary, 28).font = FONT_16;
  ws.getCell(rOtSummary, 28).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rOtSummary, 30).value = `${sumOtM} / ${peopleOtM} คน`;
  ws.mergeCells(rOtSummary, 30, rOtSummary, 32);
  ws.getCell(rOtSummary, 30).font = FONT_16;
  ws.getCell(rOtSummary, 30).alignment = { vertical: 'middle', horizontal: 'center' };

  // Box 5: รวมจำนวนเวรบ่ายดึก (AG..AL)
  ws.getCell(rOtSummary, 33).value = 'รวมจำนวนเวรบ่ายดึก';
  ws.mergeCells(rOtSummary, 33, rOtSummary, 36);
  ws.getCell(rOtSummary, 33).font = FONT_13;
  ws.getCell(rOtSummary, 33).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rOtSummary, 37).value = {
    formula: `AI${rWardA}+AI${rWardN}-AV${rSum}-AW${rSum}`,
    result: netBD,
  };
  ws.getCell(rOtSummary, 37).font = FONT_14;
  ws.getCell(rOtSummary, 37).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rOtSummary, 38).value = 'เวร';
  ws.getCell(rOtSummary, 38).font = FONT_16;
  ws.getCell(rOtSummary, 38).alignment = { vertical: 'middle', horizontal: 'left' };

  // Signature Row 1 (ลงชื่อ ... ตำแหน่ง) + เวรบ่าย
  ws.getCell(rSig1, 1).value = 'ลงชื่อ                                       หัวหน้างาน';
  ws.mergeCells(rSig1, 1, rSig1, 3);
  ws.getCell(rSig1, 1).font = FONT_16;
  ws.getCell(rSig1, 1).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rSig1, 4).value = 'ลงชื่อ                                       ผู้ตรวจสอบ';
  ws.mergeCells(rSig1, 4, rSig1, 12);
  ws.getCell(rSig1, 4).font = FONT_14;
  ws.getCell(rSig1, 4).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rSig1, 13).value = 'ลงชื่อ                           หัวหน้าพยาบาล';
  ws.mergeCells(rSig1, 13, rSig1, 22);
  ws.getCell(rSig1, 13).font = FONT_16;
  ws.getCell(rSig1, 13).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rSig1, 28).value = 'เวรบ่าย';
  ws.mergeCells(rSig1, 28, rSig1, 29);
  ws.getCell(rSig1, 28).font = FONT_16;
  ws.getCell(rSig1, 28).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rSig1, 30).value = `${sumOtA} / ${peopleOtA} คน`;
  ws.mergeCells(rSig1, 30, rSig1, 32);
  ws.getCell(rSig1, 30).font = FONT_16;
  ws.getCell(rSig1, 30).alignment = { vertical: 'middle', horizontal: 'center' };

  // Signature Row 2 (ชื่อในวงเล็บ) + เวรดึก
  ws.getCell(rSig2, 1).value = `( ${roster.signatories.headWard} )`;
  ws.mergeCells(rSig2, 1, rSig2, 3);
  ws.getCell(rSig2, 1).font = FONT_16;
  ws.getCell(rSig2, 1).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rSig2, 4).value = `( ${roster.signatories.reviewer} )`;
  ws.mergeCells(rSig2, 4, rSig2, 12);
  ws.getCell(rSig2, 4).font = FONT_16;
  ws.getCell(rSig2, 4).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rSig2, 13).value = `( ${roster.signatories.headNurse} )`;
  ws.mergeCells(rSig2, 13, rSig2, 22);
  ws.getCell(rSig2, 13).font = FONT_16;
  ws.getCell(rSig2, 13).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rSig2, 28).value = 'เวรดึก';
  ws.mergeCells(rSig2, 28, rSig2, 29);
  ws.getCell(rSig2, 28).font = FONT_16;
  ws.getCell(rSig2, 28).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.getCell(rSig2, 30).value = `${sumOtN} / ${peopleOtN} คน`;
  ws.mergeCells(rSig2, 30, rSig2, 32);
  ws.getCell(rSig2, 30).font = FONT_16;
  ws.getCell(rSig2, 30).alignment = { vertical: 'middle', horizontal: 'center' };

  // Remark row (Row 24 / Row 48, height 23.4)
  const autoRem = buildAutoClinicRemark(roster, group);
  const customRem = group === 'RN' ? roster.customRemarkRN : roster.customRemarkNA;
  ws.getRow(rRem).height = 23.4;
  ws.getCell(rRem, 2).value =
    group === 'RN'
      ? [autoRem, customRem].filter(Boolean).join('   ')
      : `หมายเหตุ  ${[autoRem, customRem].filter(Boolean).join('   ')}`;
  ws.mergeCells(rRem, 2, rRem, 38);
  ws.getCell(rRem, 2).font = group === 'RN' ? FONT_16 : FONT_14;
  ws.getCell(rRem, 2).alignment = { vertical: 'middle', horizontal: 'left' };

  // Blank separator row between RN and NA (Row 25, height 23.4)
  ws.getRow(rRem + 1).height = 23.4;

  return { endRow: rRem, nextStartRow: rRem + 2 };
}

function buildDrawingXml(circles: CircleTarget[]): string {
  const anchors = circles
    .map((pt, idx) => {
      const id = idx + 10;
      // Match exact original Excel OT circle (Flowchart: Connector, 1pt black outline inside cell)
      // Day cols D..AG (col0 = 3..32) have width ~19.2pt (~243840 EMU); col AH (col0 = 33) has width ~21.6pt (~274320 EMU)
      // Row height = 23.4pt (~297180 EMU)
      const isColAH = pt.col0 === 33;
      const colFromOff = isColAH ? 24000 : 11000;
      const colToOff = isColAH ? 248000 : 231000;
      const rowFromOff = 32000;
      const rowToOff = 266000;
      return `<xdr:twoCellAnchor>
  <xdr:from>
    <xdr:col>${pt.col0}</xdr:col>
    <xdr:colOff>${colFromOff}</xdr:colOff>
    <xdr:row>${pt.row0}</xdr:row>
    <xdr:rowOff>${rowFromOff}</xdr:rowOff>
  </xdr:from>
  <xdr:to>
    <xdr:col>${pt.col0}</xdr:col>
    <xdr:colOff>${colToOff}</xdr:colOff>
    <xdr:row>${pt.row0}</xdr:row>
    <xdr:rowOff>${rowToOff}</xdr:rowOff>
  </xdr:to>
  <xdr:sp macro="" textlink="">
    <xdr:nvSpPr>
      <xdr:cNvPr id="${id}" name="OT Circle ${id}"/>
      <xdr:cNvSpPr/>
    </xdr:nvSpPr>
    <xdr:spPr>
      <a:prstGeom prst="flowChartConnector"><a:avLst/></a:prstGeom>
      <a:noFill/>
      <a:ln w="12700"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln>
    </xdr:spPr>
  </xdr:sp>
  <xdr:clientData/>
</xdr:twoCellAnchor>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
${anchors}
</xdr:wsDr>`;
}

async function injectOtCirclesIntoXlsx(
  buffer: ArrayBuffer,
  circles: CircleTarget[]
): Promise<Blob> {
  if (circles.length === 0) {
    return new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
  }

  const zip = await JSZip.loadAsync(buffer);

  // 1. Add xl/drawings/drawing1.xml
  zip.file('xl/drawings/drawing1.xml', buildDrawingXml(circles));

  // 2. Register drawing ContentType in [Content_Types].xml
  const ctPath = '[Content_Types].xml';
  const ctXml = await zip.file(ctPath)?.async('string');
  if (ctXml && !ctXml.includes('/xl/drawings/drawing1.xml')) {
    const override =
      '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>';
    zip.file(ctPath, ctXml.replace('</Types>', `${override}</Types>`));
  }

  // 3. Add relationship in xl/worksheets/_rels/sheet1.xml.rels
  const relPath = 'xl/worksheets/_rels/sheet1.xml.rels';
  const existingRel = await zip.file(relPath)?.async('string');
  const drawingRelTag =
    '<Relationship Id="rId99" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>';

  if (existingRel) {
    if (!existingRel.includes('drawing1.xml')) {
      zip.file(relPath, existingRel.replace('</Relationships>', `${drawingRelTag}</Relationships>`));
    }
  } else {
    zip.file(
      relPath,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${drawingRelTag}</Relationships>`
    );
  }

  // 4. Add <drawing r:id="rId99"/> before </worksheet> in xl/worksheets/sheet1.xml
  const sheetPath = 'xl/worksheets/sheet1.xml';
  const sheetXml = await zip.file(sheetPath)?.async('string');
  if (sheetXml && !sheetXml.includes('rId99')) {
    zip.file(sheetPath, sheetXml.replace('</worksheet>', '<drawing r:id="rId99"/></worksheet>'));
  }

  const outBuffer = await zip.generateAsync({ type: 'arraybuffer' });
  return new Blob([outBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function applyOriginalColumnWidths(ws: ExcelJS.Worksheet, includePayCols = false) {
  // Exact OOXML column widths extracted from original hospital Excel template
  ws.getColumn(1).width = 3.1;   // A: ที่
  ws.getColumn(2).width = 22.4;  // B: ชื่อ - สกุล
  ws.getColumn(3).width = 13.0;  // C: ตำแหน่ง
  for (let c = 4; c <= 33; c++) {
    ws.getColumn(c).width = 3.2; // D..AG: วันที่ 1..30
  }
  ws.getColumn(34).width = 3.6;  // AH: วันที่ 31 / รวม
  ws.getColumn(35).width = 3.9;  // AI: วันทำงาน
  ws.getColumn(36).width = 3.9;  // AJ: ward ติด
  ws.getColumn(37).width = 3.9;  // AK: ติด ward
  ws.getColumn(38).width = 3.7;  // AL: OT
  ws.getColumn(39).width = 4.6;  // AM: ช
  ws.getColumn(40).width = 4.2;  // AN: ด
  ws.getColumn(41).width = 4.4;  // AO: บ
  ws.getColumn(42).width = 4.2;  // AP: ด/บ
  ws.getColumn(43).width = 3.7;  // AQ: ช/บ
  ws.getColumn(44).width = 6.4;  // AR: รวม
  ws.getColumn(45).width = 4.7;  // AS: บ/ด
  ws.getColumn(46).width = 4.7;  // AT: spacer
  ws.getColumn(47).width = 3.7;  // AU: OT ช
  ws.getColumn(48).width = 3.6;  // AV: OT ด
  ws.getColumn(49).width = 3.7;  // AW: OT บ
  if (includePayCols) {
    ws.getColumn(50).width = 11.5; // AX: ค่าเวรปกติ
    ws.getColumn(51).width = 11.5; // AY: ค่า OT
    ws.getColumn(52).width = 12.0; // AZ: รวมค่าเวร
  }
}

export async function buildRosterXlsxBlob(
  roster: MonthRoster,
  payRates?: PayRatesConfig
): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  const shortLabel = `${THAI_MONTHS_SHORT[roster.month - 1]}${String(roster.yearBE).slice(-2)}`;
  const sheetTitle = payRates ? `ค่าเวร_${shortLabel}` : shortLabel;
  const ws = wb.addWorksheet(sheetTitle, {
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0, // 0 = auto height so manual page break separates Page 1 (RN) & Page 2 (NA) cleanly
      horizontalCentered: true,
      margins: {
        left: 0.31,
        right: 0.24,
        top: 0.35,
        bottom: 0.35,
        header: 0.3,
        footer: 0.3,
      },
    },
  });

  applyOriginalColumnWidths(ws, Boolean(payRates));

  const otCircles: CircleTarget[] = [];
  const rnRes = writeGroupTable(ws, roster, 'RN', 1, otCircles, payRates);
  // Explicit page break after blank separator row (Row 25) so Page 1 = RN and Page 2 = NA cleanly
  ws.getRow(rnRes.endRow + 1).addPageBreak();
  const naRes = writeGroupTable(ws, roster, 'NA', rnRes.nextStartRow, otCircles, payRates);

  // Set exact print area matching original hospital Excel (A1:AL48 for roster; A1:AZ48 for pay sheet)
  const lastPrintCol = payRates ? 'AZ' : 'AL';
  ws.pageSetup.printArea = `A1:${lastPrintCol}${naRes.endRow}`;

  const rawBuffer = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
  return injectOtCirclesIntoXlsx(rawBuffer, otCircles);
}

export async function exportRosterToExcel(roster: MonthRoster): Promise<void> {
  const finalBlob = await buildRosterXlsxBlob(roster);

  const url = URL.createObjectURL(finalBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ตารางเวร_${roster.wardName}_${THAI_MONTHS[roster.month - 1]}_${roster.yearBE}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportRosterJson(roster: MonthRoster) {
  const blob = new Blob([JSON.stringify(roster, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `roster_${roster.yearBE}_${String(roster.month).padStart(2, '0')}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

const THAI_MONTH_MAP: Record<string, number> = Object.fromEntries(
  THAI_MONTHS.map((m, i) => [m, i + 1])
);

function normalizeShiftText(raw: string): '' | 'ช' | 'บ' | 'ด' | 'ด/บ' | 'ช/บ' | 'LEAVE' {
  const s = raw.trim();
  if (!s) return '';
  if (s === 'ช' || s === 'บ' || s === 'ด' || s === 'ด/บ' || s === 'ช/บ') return s;
  return 'LEAVE';
}

function getCellText(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if ('result' in v && v.result !== undefined && v.result !== null) return String(v.result);
    if ('richText' in v && Array.isArray(v.richText)) {
      return v.richText.map((r) => r.text).join('');
    }
    if ('text' in v && typeof v.text === 'string') return v.text;
    return '';
  }
  return String(v);
}

function getCellNum(cell: ExcelJS.Cell): number {
  const txt = getCellText(cell).trim();
  const n = Number(txt);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Extract OT circle cell positions (1-based row, 1-based col) from drawing XML inside .xlsx
 */
async function extractOtCirclesFromXlsx(buffer: ArrayBuffer): Promise<Set<string>> {
  const result = new Set<string>();
  try {
    const zip = await JSZip.loadAsync(buffer);
    const drawingFiles = Object.keys(zip.files).filter(
      (name) => name.startsWith('xl/drawings/drawing') && name.endsWith('.xml')
    );

    for (const df of drawingFiles) {
      const xml = await zip.file(df)?.async('string');
      if (!xml) continue;

      // Match both twoCellAnchor (our export) and oneCellAnchor (Google Sheets/Excel export)
      const anchorRegex = /<xdr:(?:twoCellAnchor|oneCellAnchor)[\s\S]*?<\/xdr:(?:twoCellAnchor|oneCellAnchor)>/g;
      const anchors = xml.match(anchorRegex) || [];
      for (const block of anchors) {
        if (!block.includes('ellipse') && !block.includes('flowChartConnector')) continue;
        const fromMatch = block.match(
          /<xdr:from>[\s\S]*?<xdr:col>(\d+)<\/xdr:col>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>/
        );
        if (fromMatch) {
          const col1 = parseInt(fromMatch[1], 10) + 1;
          const row1 = parseInt(fromMatch[2], 10) + 1;
          result.add(`${row1}_${col1}`);
        }
      }
    }
  } catch {
    // ignore drawing parse failure
  }
  return result;
}

/**
 * นำเข้าไฟล์ Excel (.xlsx) ที่เคย Export ออกไป (หรือแก้ต่อใน Excel) กลับมาแก้ไขต่อได้ทันทีโดยไม่ต้อง Gen ใหม่
 */
export async function importRosterFromExcel(
  buffer: ArrayBuffer,
  fallbackRoster: MonthRoster
): Promise<MonthRoster> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const ws = wb.worksheets[0];
  if (!ws) throw new Error('ไม่พบชีตในไฟล์ Excel');

  const otCircleCoords = await extractOtCirclesFromXlsx(buffer);

  // Detect Month, Year, Ward, Beds from Row 1
  let month = fallbackRoster.month;
  let yearBE = fallbackRoster.yearBE;
  let wardName = fallbackRoster.wardName;
  let bedCount = fallbackRoster.bedCount;

  for (let c = 1; c <= 30; c++) {
    const t = getCellText(ws.getCell(1, c)).trim();
    if (THAI_MONTH_MAP[t]) month = THAI_MONTH_MAP[t];
    if (/^25\d{2}$/.test(t)) yearBE = parseInt(t, 10);
    if (t === 'หอผู้ป่วย') {
      const nextText = getCellText(ws.getCell(1, c + 2)).trim() || getCellText(ws.getCell(1, c + 1)).trim();
      if (nextText) wardName = nextText;
    }
    if (t === 'จำนวน') {
      const n = getCellNum(ws.getCell(1, c + 2)) || getCellNum(ws.getCell(1, c + 1));
      if (n > 0) bedCount = n;
    }
  }

  const totalDays = getDaysInMonth(month, yearBE);

  // Find header rows where D..AH contain dates 1, 2, 3...
  const dateHeaderRows: number[] = [];
  for (let r = 1; r <= Math.min(ws.rowCount, 60); r++) {
    if (getCellNum(ws.getCell(r, 4)) === 1 && getCellNum(ws.getCell(r, 5)) === 2) {
      dateHeaderRows.push(r);
    }
  }
  if (dateHeaderRows.length === 0) {
    throw new Error('รูปแบบไฟล์ Excel ไม่ตรงกับตารางเวร');
  }

  // Detect public holidays from yellow-highlighted weekday cells on the first date header row
  const days: MonthRoster['days'] = {};
  const firstHdrRow = dateHeaderRows[0];
  for (let d = 1; d <= totalDays; d++) {
    const cell = ws.getCell(firstHdrRow, 3 + d);
    const fill = cell.fill as ExcelJS.FillPattern | undefined;
    const argb = (fill?.fgColor?.argb || '').toUpperCase();
    const isYellow = argb.endsWith('FFFF00') || argb.endsWith('FFF2CC') || argb.endsWith('FFE599');
    const isWknd = isWeekendDay(d, month, yearBE);
    days[d] = {
      day: d,
      isPublicHoliday: !isWknd && isYellow,
      holidayName: !isWknd && isYellow ? 'วันหยุดนักขัตฤกษ์' : undefined,
    };
  }

  // Parse RN (first block) and NA (second block if present)
  const importedStaff: MonthRoster['staff'] = [];
  const importedCells: MonthRoster['cells'] = {};
  let customRemarkRN = '';
  let customRemarkNA = '';
  const signatories = { ...fallbackRoster.signatories };

  dateHeaderRows.slice(0, 2).forEach((hdrRow, blockIdx) => {
    const group: StaffGroup = blockIdx === 0 ? 'RN' : 'NA';
    const nextBlockRow = dateHeaderRows[blockIdx + 1] ? dateHeaderRows[blockIdx + 1] - 2 : ws.rowCount;
    let seq = 0;

    for (let r = hdrRow + 1; r <= nextBlockRow; r++) {
      const colA = getCellText(ws.getCell(r, 1)).trim();
      const colB = getCellText(ws.getCell(r, 2)).trim();
      const colC = getCellText(ws.getCell(r, 3)).trim();

      // Detect staff rows (numbered 1, 2, 3... with a name in column B)
      if (/^\d+(\.0)?$/.test(colA) && colB) {
        seq++;
        // Match existing staff config by name to preserve roleType & allowedShifts (e.g. จิตราภรณ์ / สุภาพร / ศรีพร)
        const cleanName = colB.replace(/\s+/g, ' ').trim();
        const existingMatch = fallbackRoster.staff.find(
          (s) => s.group === group && s.name.replace(/\s+/g, ' ').trim() === cleanName
        );

        const staffId = existingMatch ? existingMatch.id : `${group.toLowerCase()}_imp_${seq}`;

        // Infer roleType if new staff
        let roleType = existingMatch?.roleType ?? 'rotating';
        let allowedShifts = existingMatch?.allowedShifts ?? (['ช', 'บ', 'ด'] as ('ช' | 'บ' | 'ด')[]);
        let calculatesOT = existingMatch?.calculatesOT ?? true;

        if (!existingMatch) {
          if (cleanName.includes('จิตราภรณ์') || cleanName.includes('พรรษกร')) {
            roleType = 'fixed_clinic';
            allowedShifts = ['ช'];
            calculatesOT = false;
          } else if (cleanName.includes('สุภาพร')) {
            roleType = 'fixed_ward';
            allowedShifts = ['ช'];
            calculatesOT = false;
          } else if (cleanName.includes('ศรีพร')) {
            roleType = 'rotating';
            allowedShifts = ['ช', 'บ'];
            calculatesOT = true;
          }
        }

        const wardDebt = getCellNum(ws.getCell(r, 36));
        const debtWard = getCellNum(ws.getCell(r, 37));

        importedStaff.push({
          id: staffId,
          name: cleanName,
          position: colC || existingMatch?.position || (group === 'RN' ? 'พว.ชำนาญการ' : 'ผู้ช่วยเหลือคนไข้'),
          group,
          roleType,
          allowedShifts,
          calculatesOT,
          wardDebt,
          debtWard,
        });

        // Read all days 1..totalDays
        for (let d = 1; d <= totalDays; d++) {
          const colIdx = 3 + d;
          const rawTxt = getCellText(ws.getCell(r, colIdx)).trim();
          if (!rawTxt) continue;

          const norm = normalizeShiftText(rawTxt);
          const isOT = otCircleCoords.has(`${r}_${colIdx}`);

          if (norm === 'LEAVE') {
            importedCells[`${staffId}_${d}`] = {
              shift: '',
              lockType: 'leave',
              leaveLabel: rawTxt.slice(0, 6),
              isOT: false,
            };
          } else {
            importedCells[`${staffId}_${d}`] = {
              shift: norm,
              lockType: 'none',
              isOT,
            };
          }
        }
      } else if (colB.includes('คลินิกอนามัยครอบครัว') && group === 'RN') {
        // Detect Thursday +1 extra clinic from clinic row values == 2
        for (let d = 1; d <= totalDays; d++) {
          if (getCellNum(ws.getCell(r, 3 + d)) >= 2) {
            days[d] = { ...days[d], extraClinicThu: true };
          }
        }
      } else if (colB.startsWith('B =') || colB.startsWith('B=') || colB.startsWith('หมายเหตุ')) {
        if (group === 'RN') customRemarkRN = colB.replace(/^B\s*=\s*Breast feeding,\s*C\s*=\s*อนามัยครอบครัว\s*/i, '').trim();
        else customRemarkNA = colB.replace(/^หมายเหตุ\s*/, '').trim();
      } else if (colA.startsWith('(') && colA.endsWith(')')) {
        const hw = colA.replace(/[()]/g, '').trim();
        const rev = getCellText(ws.getCell(r, 4)).replace(/[()]/g, '').trim();
        const hn = getCellText(ws.getCell(r, 13)).replace(/[()]/g, '').trim();
        if (hw) signatories.headWard = hw;
        if (rev) signatories.reviewer = rev;
        if (hn) signatories.headNurse = hn;
      }
    }
  });

  if (importedStaff.length === 0) {
    throw new Error('ไม่พบรายชื่อบุคลากรในไฟล์ Excel');
  }

  return {
    ...fallbackRoster,
    month,
    yearBE,
    wardName,
    bedCount,
    days,
    staff: importedStaff,
    cells: importedCells,
    signatories,
    customRemarkRN,
    customRemarkNA,
  };
}

/**
 * ส่งออกหน้าคำนวณค่าเวร (Tab 4) เป็นไฟล์ Excel (.xlsx) รูปแบบเหมือนหน้า 2 เป๊ะ
 * พร้อมวงกลม OT และเพิ่ม 3 ช่องท้ายตาราง: ค่าเวรปกติ, ค่า OT, รวมค่าเวร
 */
export async function exportPaySheetToExcel(
  roster: MonthRoster,
  rates: PayRatesConfig
): Promise<void> {
  const finalBlob = await buildRosterXlsxBlob(roster, rates);

  const url = URL.createObjectURL(finalBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `คำนวณค่าเวร_${roster.wardName}_${THAI_MONTHS[roster.month - 1]}_${roster.yearBE}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
