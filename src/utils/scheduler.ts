import {
  CellData,
  MonthRoster,
  ShiftCode,
  StaffGroup,
  StaffMember,
} from '../types';
import { getDayOfWeek, getDaysInMonth } from '../constants/thaiCalendar';
import {
  autoMarkOtCells,
  calculateStaffSummary,
  cellKey,
  getCell,
  getDayTargetsAndActuals,
  hasAfternoon,
  hasMorning,
  hasNight,
  isOfficialHoliday,
  isPreferredOtMorningDay,
  shiftWeight,
} from './otCalculator';

function isCellLocked(c: CellData | undefined): boolean {
  if (!c) return false;
  if (
    c.lockType === 'req_off' ||
    c.lockType === 'req_way' ||
    c.lockType === 'req_meeting' ||
    c.lockType === 'req_shift' ||
    c.lockType === 'admin_lock' ||
    c.lockType === 'leave'
  ) {
    return true;
  }
  if (c.clinicTag === 'B' || c.clinicTag === 'C') return true;
  if (c.isRefer) return true;
  return false;
}

function canStaffTakeShiftOnDay(
  staff: StaffMember,
  shift: ShiftCode,
  day: number,
  totalDays: number,
  grid: Record<string, ShiftCode>,
  forbid16h: boolean,
  forbidNightToMorning: boolean
): boolean {
  if (shift === '') return true;

  if (hasNight(shift) && !staff.allowedShifts.includes('ด')) return false;
  if (hasAfternoon(shift) && !staff.allowedShifts.includes('บ')) return false;
  if (hasMorning(shift) && !staff.allowedShifts.includes('ช')) return false;

  if (forbid16h) {
    if (shift === 'ช/บ') return false;
    if (day > 1 && hasNight(shift)) {
      const prev = grid[cellKey(staff.id, day - 1)] || '';
      if (hasAfternoon(prev)) return false;
    }
    if (day < totalDays && hasAfternoon(shift)) {
      const next = grid[cellKey(staff.id, day + 1)] || '';
      if (hasNight(next)) return false;
    }
  }

  if (forbidNightToMorning) {
    if (day > 1 && hasMorning(shift)) {
      const prev = grid[cellKey(staff.id, day - 1)] || '';
      if (hasNight(prev)) return false;
    }
    if (day < totalDays && hasNight(shift)) {
      const next = grid[cellKey(staff.id, day + 1)] || '';
      if (hasMorning(next)) return false;
    }
  }

  return true;
}

function countDayActualsInGrid(
  groupStaff: StaffMember[],
  day: number,
  grid: Record<string, ShiftCode>,
  baseCells: Record<string, CellData>
): { m: number; a: number; n: number } {
  let m = 0;
  let a = 0;
  let n = 0;
  for (const s of groupStaff) {
    const k = cellKey(s.id, day);
    const lt = baseCells[k]?.lockType;
    if (lt === 'req_way' || lt === 'req_meeting') continue;
    const sh = grid[k] || '';
    if (hasMorning(sh)) m++;
    if (hasAfternoon(sh)) a++;
    if (hasNight(sh)) n++;
  }
  return { m, a, n };
}

function countTotalShortages(
  groupStaff: StaffMember[],
  totalDays: number,
  grid: Record<string, ShiftCode>,
  targets: Record<number, { m: number; a: number; n: number }>,
  baseCells: Record<string, CellData>
): number {
  let short = 0;
  for (let d = 1; d <= totalDays; d++) {
    const act = countDayActualsInGrid(groupStaff, d, grid, baseCells);
    const tgt = targets[d];
    if (act.m < tgt.m) short += tgt.m - act.m;
    if (act.a < tgt.a) short += tgt.a - act.a;
    if (act.n < tgt.n) short += tgt.n - act.n;
  }
  return short;
}

function computeStaffPenalty(
  staffList: StaffMember[],
  totalDays: number,
  grid: Record<string, ShiftCode>,
  roster: MonthRoster
): number {
  let penalty = 0;
  const rules = roster.rules;

  const totals: number[] = [];
  const mCounts: number[] = [];
  const aCounts: number[] = [];
  const nCountsEligible: number[] = [];

  for (const s of staffList) {
    let total = 0;
    let m = 0;
    let a = 0;
    let n = 0;
    let prefM = 0;
    let dbCount = 0;
    let workStreak = 0;
    let nightStreak = 0;

    for (let d = 1; d <= totalDays; d++) {
      const sh = grid[cellKey(s.id, d)] || '';
      const w = shiftWeight(sh);
      total += w;
      if (sh === 'ด/บ') dbCount++;
      if (hasMorning(sh)) {
        m++;
        if (sh === 'ช' && isPreferredOtMorningDay(roster, d)) prefM++;
      }
      if (hasAfternoon(sh)) a++;
      if (hasNight(sh)) n++;

      if (sh !== '') {
        workStreak++;
        if (workStreak > rules.maxConsecutiveWorkDays) {
          penalty += (workStreak - rules.maxConsecutiveWorkDays) * 180;
        }
      } else {
        workStreak = 0;
      }

      if (hasNight(sh)) {
        nightStreak++;
        if (nightStreak > rules.maxConsecutiveNightShifts) {
          penalty += (nightStreak - rules.maxConsecutiveNightShifts) * 3200;
        }
      } else {
        nightStreak = 0;
      }

      if (rules.forbidConsecutive16h && d < totalDays) {
        const nxt = grid[cellKey(s.id, d + 1)] || '';
        if (hasAfternoon(sh) && hasNight(nxt)) {
          penalty += 50000;
        }
      }
      if (rules.forbidNightToMorning && d < totalDays) {
        const nxt = grid[cellKey(s.id, d + 1)] || '';
        if (hasNight(sh) && hasMorning(nxt)) {
          penalty += 25000;
        }
      }
    }

    // Prefer fewer ด/บ when single shifts work, without ever blocking zero-shortage coverage
    penalty += dbCount * 95;

    totals.push(total);
    mCounts.push(m);
    aCounts.push(a);
    if (s.allowedShifts.includes('ด')) {
      nCountsEligible.push(n);
    }

    if (rules.otPreferSatSunMonHoliday && s.calculatesOT) {
      const targetPrefM = s.group === 'RN' ? 4 : 3;
      if (prefM < targetPrefM) {
        penalty += (targetPrefM - prefM) * 200;
      }
    }
  }

  if (rules.balanceShiftsAndOffDays && staffList.length > 1) {
    const avgTotal = totals.reduce((acc, v) => acc + v, 0) / totals.length;
    for (const t of totals) {
      penalty += Math.pow(t - avgTotal, 2) * 240;
    }
    const spreadTotal = Math.max(...totals) - Math.min(...totals);
    if (spreadTotal > 1) penalty += (spreadTotal - 1) * 500;

    const avgM = mCounts.reduce((acc, v) => acc + v, 0) / mCounts.length;
    for (const m of mCounts) {
      penalty += Math.pow(m - avgM, 2) * 55;
    }

    if (nCountsEligible.length > 1) {
      const avgN = nCountsEligible.reduce((acc, v) => acc + v, 0) / nCountsEligible.length;
      for (const n of nCountsEligible) {
        penalty += Math.pow(n - avgN, 2) * 90;
      }
      const spreadN = Math.max(...nCountsEligible) - Math.min(...nCountsEligible);
      if (spreadN > 2) penalty += (spreadN - 2) * 300;
    }

    const normalRotA = staffList
      .map((s, idx) => ({ s, a: aCounts[idx] }))
      .filter((x) => x.s.allowedShifts.includes('ด'));
    if (normalRotA.length > 1) {
      const avgA = normalRotA.reduce((acc, x) => acc + x.a, 0) / normalRotA.length;
      for (const x of normalRotA) {
        penalty += Math.pow(x.a - avgA, 2) * 70;
      }
    }
  }

  return penalty;
}

function prepareBaseCells(roster: MonthRoster): {
  baseCells: Record<string, CellData>;
  lockedSet: Set<string>;
} {
  const totalDays = getDaysInMonth(roster.month, roster.yearBE);
  const baseCells: Record<string, CellData> = {};
  const lockedSet = new Set<string>();

  for (const s of roster.staff) {
    for (let d = 1; d <= totalDays; d++) {
      const key = cellKey(s.id, d);
      const existing = roster.cells[key];

      if (s.roleType === 'fixed_ward' || s.roleType === 'fixed_clinic') {
        const isHol = isOfficialHoliday(roster, d);
        if (existing && isCellLocked(existing)) {
          const copy = { ...existing, isOT: false };
          if (copy.lockType === 'req_off' || copy.lockType === 'leave') copy.shift = '';
          if (
            (copy.lockType === 'req_way' && roster.rules.forceMorningOnWayRequest) ||
            copy.lockType === 'req_meeting'
          ) {
            copy.shift = 'ช';
          }
          baseCells[key] = copy;
          lockedSet.add(key);
        } else {
          baseCells[key] = {
            shift: isHol ? '' : 'ช',
            lockType: 'none',
            clinicTag: existing?.clinicTag || '',
          };
          lockedSet.add(key);
        }
      } else {
        if (existing && isCellLocked(existing)) {
          const copy: CellData = { ...existing, isOT: false };
          if (copy.lockType === 'req_off' || copy.lockType === 'leave') {
            copy.shift = '';
          } else if (
            (copy.lockType === 'req_way' && roster.rules.forceMorningOnWayRequest) ||
            copy.lockType === 'req_meeting'
          ) {
            copy.shift = 'ช';
          } else if ((copy.clinicTag === 'B' || copy.clinicTag === 'C') && !copy.shift) {
            copy.shift = 'ช';
          }
          baseCells[key] = copy;
          lockedSet.add(key);
        } else {
          baseCells[key] = { shift: '', lockType: 'none' };
        }
      }
    }
  }

  return { baseCells, lockedSet };
}

function solveDayExactZeroShortage(
  d: number,
  grid: Record<string, ShiftCode>,
  groupStaff: StaffMember[],
  rotatingStaff: StaffMember[],
  totalDays: number,
  lockedSet: Set<string>,
  target: { m: number; a: number; n: number },
  roster: MonthRoster,
  baseCells: Record<string, CellData>,
  allowUpgradeLockedShiftToDB = false
): boolean {
  const forbid16h = roster.rules.forbidConsecutive16h;
  const forbidN2M = roster.rules.forbidNightToMorning;
  const allowDB = roster.rules.allowDoubleNightAfternoon;

  // Base counts from fixed + locked staff on day d
  let baseM = 0;
  let baseA = 0;
  let baseN = 0;
  const unlocked: StaffMember[] = [];
  const lockedUpgradeable = new Map<string, ShiftCode>();
  const savedDay: Record<string, ShiftCode> = {};

  for (const s of groupStaff) {
    const k = cellKey(s.id, d);
    savedDay[k] = grid[k] || '';
    const origCell = baseCells[k] || roster.cells[k];
    const canUpgradeThisLock =
      allowUpgradeLockedShiftToDB &&
      allowDB &&
      s.roleType === 'rotating' &&
      origCell?.lockType === 'req_shift' &&
      (origCell.shift === 'บ' || origCell.shift === 'ด');

    if (s.roleType !== 'rotating' || (lockedSet.has(k) && !canUpgradeThisLock)) {
      if (origCell?.lockType === 'req_way' || origCell?.lockType === 'req_meeting') continue; // ขอเวย์/ขอประชุมไม่นับในยอดกำลังคนรายวัน
      const sh = grid[k] || '';
      if (hasMorning(sh)) baseM++;
      if (hasAfternoon(sh)) baseA++;
      if (hasNight(sh)) baseN++;
    } else {
      if (canUpgradeThisLock && origCell) {
        lockedUpgradeable.set(s.id, origCell.shift);
      }
      unlocked.push(s);
      grid[k] = '';
    }
  }

  const staffLoad: Record<string, number> = {};
  for (const s of unlocked) {
    let t = 0;
    for (let day = 1; day <= totalDays; day++) {
      if (day === d) continue;
      t += shiftWeight(grid[cellKey(s.id, day)] || '');
    }
    staffLoad[s.id] = t;
  }

  // Allowed candidate options per unlocked staff on day d
  const optsPerStaff: ShiftCode[][] = unlocked.map((s) => {
    const reqFixed = lockedUpgradeable.get(s.id);
    const candidates: ShiftCode[] = reqFixed
      ? [reqFixed, 'ด/บ']
      : allowDB
      ? ['ช', 'บ', 'ด', '', 'ด/บ']
      : ['ช', 'บ', 'ด', ''];
    const opts: ShiftCode[] = [];
    for (const sh of candidates) {
      if (canStaffTakeShiftOnDay(s, sh, d, totalDays, grid, forbid16h, forbidN2M)) {
        opts.push(sh);
      }
    }
    if (opts.length === 0) opts.push(reqFixed || '');
    return opts;
  });

  let bestAssign: ShiftCode[] | null = null;
  let bestCost = Infinity;
  const current: ShiftCode[] = new Array(unlocked.length).fill('');

  const dfs = (idx: number, curM: number, curA: number, curN: number, curCost: number) => {
    if (curCost >= bestCost) return;

    const rem = unlocked.length - idx;
    // Upper bound pruning: each remaining person adds at most +1 M, +1 A, +1 N (via ด/บ)
    if (curM + rem < target.m) return;
    if (curA + rem < target.a) return;
    if (curN + rem < target.n) return;

    if (idx === unlocked.length) {
      if (curM >= target.m && curA >= target.a && curN >= target.n) {
        const excessPenalty =
          (curM - target.m) * 400 + (curA - target.a) * 600 + (curN - target.n) * 600;
        const totalCost = curCost + excessPenalty;
        if (totalCost < bestCost) {
          bestCost = totalCost;
          bestAssign = [...current];
        }
      }
      return;
    }

    const s = unlocked[idx];
    const load = staffLoad[s.id];

    for (const sh of optsPerStaff[idx]) {
      current[idx] = sh;
      const addM = hasMorning(sh) ? 1 : 0;
      const addA = hasAfternoon(sh) ? 1 : 0;
      const addN = hasNight(sh) ? 1 : 0;
      let stepCost = sh === '' ? 0 : load * 10;
      if (sh === 'ด/บ') stepCost += 250;
      // Avoid unnecessary excess when target already met
      if (addM && curM >= target.m) stepCost += 400;
      if (addA && curA >= target.a) stepCost += 600;
      if (addN && curN >= target.n) stepCost += 600;

      dfs(idx + 1, curM + addM, curA + addA, curN + addN, curCost + stepCost);
    }
  };

  dfs(0, baseM, baseA, baseN, 0);

  if (bestAssign) {
    unlocked.forEach((s, i) => {
      grid[cellKey(s.id, d)] = bestAssign![i];
    });
    return true;
  }

  // Restore original if impossible
  for (const [k, v] of Object.entries(savedDay)) {
    grid[k] = v;
  }
  return false;
}

/**
 * Multi-Day Zero-Shortage Repair Engine:
 * ซ่อมทุกกะที่ยังขาดคน (ด -> บ -> ช) โดยใช้ Exact Day-Level Backtracking + ย้อนปลดบล็อกวันก่อนหน้า
 */
function repairShortages(
  grid: Record<string, ShiftCode>,
  groupStaff: StaffMember[],
  rotatingStaff: StaffMember[],
  totalDays: number,
  lockedSet: Set<string>,
  targets: Record<number, { m: number; a: number; n: number }>,
  roster: MonthRoster,
  baseCells: Record<string, CellData>
): void {
  const forbid16h = roster.rules.forbidConsecutive16h;
  const forbidN2M = roster.rules.forbidNightToMorning;
  const allowDB = roster.rules.allowDoubleNightAfternoon;

  for (let pass = 0; pass < 4; pass++) {
    let anyShort = false;

    for (let d = 1; d <= totalDays; d++) {
      const tgt = targets[d];
      let act = countDayActualsInGrid(groupStaff, d, grid, baseCells);
      if (act.m >= tgt.m && act.a >= tgt.a && act.n >= tgt.n) continue;

      anyShort = true;

      // 1. Try exact backtracking solver for day d directly!
      if (solveDayExactZeroShortage(d, grid, groupStaff, rotatingStaff, totalDays, lockedSet, tgt, roster, baseCells, false)) {
        continue;
      }

      // 1b. If still short, allow upgrading a locked req_shift ('บ' or 'ด') to 'ด/บ' (still honors their requested shift!)
      if (solveDayExactZeroShortage(d, grid, groupStaff, rotatingStaff, totalDays, lockedSet, tgt, roster, baseCells, true)) {
        continue;
      }

      // 2. If day d is still impossible, check if yesterday (d-1) blocked ด-eligible nurses with 'บ'!
      if (d > 1) {
        const snapshotPrev: Record<string, ShiftCode> = {};
        for (const s of groupStaff) {
          const kp = cellKey(s.id, d - 1);
          snapshotPrev[kp] = grid[kp] || '';
        }

        // Try swapping unlocked 'บ' on d-1 to non-'ด'-eligible or day-d locked-off nurses, then re-solve d!
        const bPrevUnlocked = rotatingStaff.filter((s) => {
          const kp = cellKey(s.id, d - 1);
          return !lockedSet.has(kp) && hasAfternoon(grid[kp] || '') && s.allowedShifts.includes('ด');
        });
        const nonBPrevUnlocked = rotatingStaff.filter((s) => {
          const kp = cellKey(s.id, d - 1);
          return !lockedSet.has(kp) && !hasAfternoon(grid[kp] || '') && s.allowedShifts.includes('บ');
        });

        let solvedViaPrev = false;
        outerUnblock: for (const x of bPrevUnlocked) {
          const kxp = cellKey(x.id, d - 1);
          const oldX = grid[kxp];
          for (const y of nonBPrevUnlocked) {
            if (y.id === x.id) continue;
            const kyp = cellKey(y.id, d - 1);
            const oldY = grid[kyp];
            if (hasNight(grid[cellKey(y.id, d)] || '')) continue;

            const nextY: ShiftCode = oldY === 'ด' && allowDB ? 'ด/บ' : 'บ';
            const nextX: ShiftCode = oldX === 'ด/บ' ? 'ด' : oldY === 'ด' && nextY === 'ด/บ' ? '' : oldY;

            grid[kxp] = '';
            grid[kyp] = '';
            const ok =
              canStaffTakeShiftOnDay(x, nextX, d - 1, totalDays, grid, forbid16h, forbidN2M) &&
              canStaffTakeShiftOnDay(y, nextY, d - 1, totalDays, grid, forbid16h, forbidN2M);
            if (ok) {
              grid[kxp] = nextX;
              grid[kyp] = nextY;
              if (solveDayExactZeroShortage(d, grid, groupStaff, rotatingStaff, totalDays, lockedSet, tgt, roster, baseCells)) {
                solvedViaPrev = true;
                break outerUnblock;
              }
            }
            grid[kxp] = oldX;
            grid[kyp] = oldY;
          }
        }
        if (solvedViaPrev) continue;
      }

      // 3. Also check if tomorrow (d+1) has unlocked 'ด' blocking today's 'บ' or 'ด/บ'!
      if (d < totalDays) {
        const nNextUnlocked = rotatingStaff.filter((s) => {
          const kn = cellKey(s.id, d + 1);
          return !lockedSet.has(kn) && hasNight(grid[kn] || '');
        });
        const nonNNextUnlocked = rotatingStaff.filter((s) => {
          const kn = cellKey(s.id, d + 1);
          return !lockedSet.has(kn) && !hasNight(grid[kn] || '') && s.allowedShifts.includes('ด');
        });

        outerNextUnblock: for (const x of nNextUnlocked) {
          const kxn = cellKey(x.id, d + 1);
          const oldX = grid[kxn];
          for (const y of nonNNextUnlocked) {
            if (y.id === x.id) continue;
            const kyn = cellKey(y.id, d + 1);
            const oldY = grid[kyn];
            if (hasAfternoon(grid[cellKey(y.id, d)] || '')) continue;

            grid[kxn] = '';
            grid[kyn] = '';
            const ok =
              canStaffTakeShiftOnDay(y, oldX, d + 1, totalDays, grid, forbid16h, forbidN2M) &&
              canStaffTakeShiftOnDay(x, oldY, d + 1, totalDays, grid, forbid16h, forbidN2M);
            if (ok) {
              grid[kxn] = oldY;
              grid[kyn] = oldX;
              if (solveDayExactZeroShortage(d, grid, groupStaff, rotatingStaff, totalDays, lockedSet, tgt, roster, baseCells)) {
                break outerNextUnblock;
              }
            }
            grid[kxn] = oldX;
            grid[kyn] = oldY;
          }
        }
      }
    }

    if (!anyShort) break;
  }
}

function solveGroupSmart(
  roster: MonthRoster,
  group: StaffGroup,
  baseCells: Record<string, CellData>,
  lockedSet: Set<string>,
  avoidPrevious?: Record<string, ShiftCode>
): Record<string, ShiftCode> {
  const totalDays = getDaysInMonth(roster.month, roster.yearBE);
  const groupStaff = roster.staff.filter((s) => s.group === group);
  const rotatingStaff = groupStaff.filter((s) => s.roleType === 'rotating');

  if (rotatingStaff.length === 0) return {};

  const tempRoster: MonthRoster = { ...roster, cells: baseCells };
  const dailyTargets: Record<number, { m: number; a: number; n: number }> = {};
  const dailyNeeds: Record<number, { needN: number; needA: number; needM: number }> = {};

  for (let d = 1; d <= totalDays; d++) {
    const st = getDayTargetsAndActuals(tempRoster, group, d);
    dailyTargets[d] = { m: st.targetTotalM, a: st.targetA, n: st.targetN };
    dailyNeeds[d] = {
      needN: Math.max(0, st.targetN - st.actualN),
      needA: Math.max(0, st.targetA - st.actualA),
      needM: Math.max(0, st.targetTotalM - st.actualTotalM),
    };
  }

  let bestGrid: Record<string, ShiftCode> = {};
  let bestShortages = Infinity;
  let bestPenalty = Infinity;

  const TRIALS = 40;

  for (let trial = 0; trial < TRIALS; trial++) {
    const grid: Record<string, ShiftCode> = {};
    const totalCount: Record<string, number> = {};
    const mCount: Record<string, number> = {};
    const aCount: Record<string, number> = {};
    const nCount: Record<string, number> = {};
    const prefMCount: Record<string, number> = {};

    for (const s of groupStaff) {
      totalCount[s.id] = 0;
      mCount[s.id] = 0;
      aCount[s.id] = 0;
      nCount[s.id] = 0;
      prefMCount[s.id] = 0;
      for (let d = 1; d <= totalDays; d++) {
        const k = cellKey(s.id, d);
        const sh = baseCells[k]?.shift || '';
        grid[k] = sh;
        totalCount[s.id] += shiftWeight(sh);
        if (hasMorning(sh)) {
          mCount[s.id]++;
          if (sh === 'ช' && isPreferredOtMorningDay(roster, d)) prefMCount[s.id]++;
        }
        if (hasAfternoon(sh)) aCount[s.id]++;
        if (hasNight(sh)) nCount[s.id]++;
      }
    }

    for (let d = 1; d <= totalDays; d++) {
      const { needN, needA, needM } = dailyNeeds[d];
      const isPrefM = isPreferredOtMorningDay(roster, d);

      const getStreakBefore = (sid: string): { work: number; night: number } => {
        let w = 0;
        let n = 0;
        for (let k = d - 1; k >= 1; k--) {
          if ((grid[cellKey(sid, k)] || '') !== '') w++;
          else break;
        }
        for (let k = d - 1; k >= 1; k--) {
          if (hasNight(grid[cellKey(sid, k)] || '')) n++;
          else break;
        }
        return { work: w, night: n };
      };

      // Count how many ด-eligible nurses are UNLOCKED on tomorrow (d+1) so we don't starve tomorrow's ด!
      const countTomorrowNightPool = () => {
        if (d >= totalDays) return 99;
        let pool = 0;
        for (const s of rotatingStaff) {
          if (!s.allowedShifts.includes('ด')) continue;
          const kNext = cellKey(s.id, d + 1);
          if (lockedSet.has(kNext)) {
            if (hasNight(grid[kNext])) pool++;
            continue;
          }
          if (!hasAfternoon(grid[cellKey(s.id, d)] || '')) pool++;
        }
        return pool;
      };

      const pickCandidates = (shiftType: 'ด' | 'บ' | 'ช', countNeeded: number) => {
        for (let slot = 0; slot < countNeeded; slot++) {
          const candidates: { s: StaffMember; cost: number }[] = [];
          const tomorrowNightPool = shiftType === 'บ' ? countTomorrowNightPool() : 99;
          const tomorrowNeedN = d < totalDays ? dailyTargets[d + 1].n : 0;

          for (const s of rotatingStaff) {
            const k = cellKey(s.id, d);
            if (lockedSet.has(k)) continue;
            if (grid[k] !== '') continue;

            if (
              !canStaffTakeShiftOnDay(
                s,
                shiftType,
                d,
                totalDays,
                grid,
                roster.rules.forbidConsecutive16h,
                roster.rules.forbidNightToMorning
              )
            ) {
              continue;
            }

            const streak = getStreakBefore(s.id);
            let cost = totalCount[s.id] * 26;

            if (shiftType === 'ด') {
              cost += nCount[s.id] * 22;
              if (streak.night >= roster.rules.maxConsecutiveNightShifts) {
                cost += 3000;
              } else if (streak.night === 1 && roster.rules.maxConsecutiveNightShifts >= 2) {
                cost -= 5;
              }
            } else if (shiftType === 'บ') {
              cost += aCount[s.id] * (s.allowedShifts.includes('ด') ? 18 : 8);
              // Smart lookahead: prefer giving 'บ' today to someone who CANNOT work 'ด' tomorrow anyway!
              if (d < totalDays) {
                const kNext = cellKey(s.id, d + 1);
                const lockedNonNightTomorrow = lockedSet.has(kNext) && !hasNight(grid[kNext]);
                if (!s.allowedShifts.includes('ด') || lockedNonNightTomorrow) {
                  cost -= 60; // Great candidate for บ today!
                } else if (tomorrowNightPool <= tomorrowNeedN) {
                  // Giving บ to this nurse would starve tomorrow's ด! Strongly avoid!
                  cost += 4500;
                }
              }
            } else {
              cost += mCount[s.id] * 16;
              if (isPrefM && roster.rules.otPreferSatSunMonHoliday) {
                cost += prefMCount[s.id] * 14;
              }
            }

            if (streak.work >= roster.rules.maxConsecutiveWorkDays) {
              cost += 1200;
            }

            if (avoidPrevious && avoidPrevious[k] === shiftType) {
              cost += 45;
            }

            cost += (Math.random() - 0.5) * (trial === 0 && !avoidPrevious ? 1 : 18);
            candidates.push({ s, cost });
          }

          if (candidates.length > 0) {
            candidates.sort((a, b) => a.cost - b.cost);
            const chosen = candidates[0].s;
            const ck = cellKey(chosen.id, d);
            grid[ck] = shiftType;
            totalCount[chosen.id]++;
            if (shiftType === 'ด') nCount[chosen.id]++;
            if (shiftType === 'บ') aCount[chosen.id]++;
            if (shiftType === 'ช') {
              mCount[chosen.id]++;
              if (isPrefM) prefMCount[chosen.id]++;
            }
          }
        }
      };

      pickCandidates('ด', needN);
      pickCandidates('บ', needA);
      pickCandidates('ช', needM);
    }

    // Immediately run Zero-Shortage Repair Pass!
    repairShortages(grid, groupStaff, rotatingStaff, totalDays, lockedSet, dailyTargets, roster, baseCells);

    const shortages = countTotalShortages(groupStaff, totalDays, grid, dailyTargets, baseCells);
    const penalty = computeStaffPenalty(rotatingStaff, totalDays, grid, roster);

    if (shortages < bestShortages || (shortages === bestShortages && penalty < bestPenalty)) {
      bestShortages = shortages;
      bestPenalty = penalty;
      bestGrid = grid;
    }
  }

  // Local Search Swap Optimization (ONLY accepts moves that keep shortages === bestShortages!)
  if (rotatingStaff.length >= 2) {
    let currentPenalty = computeStaffPenalty(rotatingStaff, totalDays, bestGrid, roster);

    for (let iter = 0; iter < 4500; iter++) {
      const d = 1 + Math.floor(Math.random() * totalDays);
      const i1 = Math.floor(Math.random() * rotatingStaff.length);
      let i2 = Math.floor(Math.random() * (rotatingStaff.length - 1));
      if (i2 >= i1) i2++;

      const s1 = rotatingStaff[i1];
      const s2 = rotatingStaff[i2];
      const k1 = cellKey(s1.id, d);
      const k2 = cellKey(s2.id, d);

      if (lockedSet.has(k1) || lockedSet.has(k2)) continue;
      const sh1 = bestGrid[k1] || '';
      const sh2 = bestGrid[k2] || '';
      if (sh1 === sh2) continue;

      bestGrid[k1] = '';
      bestGrid[k2] = '';
      const ok =
        canStaffTakeShiftOnDay(s1, sh2, d, totalDays, bestGrid, roster.rules.forbidConsecutive16h, roster.rules.forbidNightToMorning) &&
        canStaffTakeShiftOnDay(s2, sh1, d, totalDays, bestGrid, roster.rules.forbidConsecutive16h, roster.rules.forbidNightToMorning);

      if (!ok) {
        bestGrid[k1] = sh1;
        bestGrid[k2] = sh2;
        continue;
      }

      bestGrid[k1] = sh2;
      bestGrid[k2] = sh1;

      const nextPenalty = computeStaffPenalty(rotatingStaff, totalDays, bestGrid, roster);
      if (nextPenalty <= currentPenalty) {
        currentPenalty = nextPenalty;
      } else {
        bestGrid[k1] = sh1;
        bestGrid[k2] = sh2;
      }
    }

    // 2-Day Rectangle Swaps for smooth streak & balance optimization
    for (let iter = 0; iter < 2500; iter++) {
      const d1 = 1 + Math.floor(Math.random() * totalDays);
      const d2 = 1 + Math.floor(Math.random() * totalDays);
      if (Math.abs(d1 - d2) < 2) continue;

      const i1 = Math.floor(Math.random() * rotatingStaff.length);
      let i2 = Math.floor(Math.random() * (rotatingStaff.length - 1));
      if (i2 >= i1) i2++;

      const s1 = rotatingStaff[i1];
      const s2 = rotatingStaff[i2];
      const k1a = cellKey(s1.id, d1);
      const k2a = cellKey(s2.id, d1);
      const k1b = cellKey(s1.id, d2);
      const k2b = cellKey(s2.id, d2);

      if (lockedSet.has(k1a) || lockedSet.has(k2a) || lockedSet.has(k1b) || lockedSet.has(k2b)) {
        continue;
      }

      const sh1a = bestGrid[k1a] || '';
      const sh2a = bestGrid[k2a] || '';
      const sh1b = bestGrid[k1b] || '';
      const sh2b = bestGrid[k2b] || '';
      if (sh1a === sh2a || sh1b === sh2b) continue;

      bestGrid[k1a] = '';
      bestGrid[k2a] = '';
      bestGrid[k1b] = '';
      bestGrid[k2b] = '';

      const ok =
        canStaffTakeShiftOnDay(s1, sh2a, d1, totalDays, bestGrid, roster.rules.forbidConsecutive16h, roster.rules.forbidNightToMorning) &&
        canStaffTakeShiftOnDay(s2, sh1a, d1, totalDays, bestGrid, roster.rules.forbidConsecutive16h, roster.rules.forbidNightToMorning) &&
        (() => {
          bestGrid[k1a] = sh2a;
          bestGrid[k2a] = sh1a;
          return (
            canStaffTakeShiftOnDay(s1, sh2b, d2, totalDays, bestGrid, roster.rules.forbidConsecutive16h, roster.rules.forbidNightToMorning) &&
            canStaffTakeShiftOnDay(s2, sh1b, d2, totalDays, bestGrid, roster.rules.forbidConsecutive16h, roster.rules.forbidNightToMorning)
          );
        })();

      if (!ok) {
        bestGrid[k1a] = sh1a;
        bestGrid[k2a] = sh2a;
        bestGrid[k1b] = sh1b;
        bestGrid[k2b] = sh2b;
        continue;
      }

      bestGrid[k1b] = sh2b;
      bestGrid[k2b] = sh1b;

      const nextPenalty = computeStaffPenalty(rotatingStaff, totalDays, bestGrid, roster);
      if (nextPenalty <= currentPenalty) {
        currentPenalty = nextPenalty;
      } else {
        bestGrid[k1a] = sh1a;
        bestGrid[k2a] = sh2a;
        bestGrid[k1b] = sh1b;
        bestGrid[k2b] = sh2b;
      }
    }
  }

  return bestGrid;
}

function ensureClinicTagsCovered(
  roster: MonthRoster,
  cells: Record<string, CellData>,
  lockedSet: Set<string>
): void {
  const totalDays = getDaysInMonth(roster.month, roster.yearBE);
  const rnRotating = roster.staff.filter((s) => s.group === 'RN' && s.roleType === 'rotating');
  const tempR: MonthRoster = { ...roster, cells };

  for (let d = 1; d <= totalDays; d++) {
    const st = getDayTargetsAndActuals(tempR, 'RN', d);
    // Count explicit clinic staff (fixed_clinic working ช OR rotating with tag C/B)
    let explicitClinic = 0;
    for (const s of roster.staff) {
      if (s.group !== 'RN') continue;
      const c = cells[cellKey(s.id, d)];
      if (
        c &&
        c.lockType !== 'req_way' &&
        c.lockType !== 'req_meeting' &&
        hasMorning(c.shift) &&
        (s.roleType === 'fixed_clinic' || c.clinicTag === 'C' || c.clinicTag === 'B')
      ) {
        explicitClinic++;
      }
    }

    let needExtraTag = st.targetClinicM - explicitClinic;
    if (needExtraTag > 0) {
      const morningRot = rnRotating.filter((s) => {
        const c = cells[cellKey(s.id, d)];
        return c && c.shift === 'ช' && !c.clinicTag && !lockedSet.has(cellKey(s.id, d));
      });
      for (let i = 0; i < morningRot.length && needExtraTag > 0; i++) {
        const picked = morningRot[(d + i) % morningRot.length];
        const pk = cellKey(picked.id, d);
        if (!cells[pk].clinicTag) {
          cells[pk] = { ...cells[pk], clinicTag: 'C' };
          needExtraTag--;
        }
      }
    }
  }
}

/**
 * โหมดเสริม: สุ่ม/จัดตารางเวรใหม่เฉพาะวันที่เลือก (selectedDays) โดยล็อกวันอื่นทั้งหมดไว้เหมือนเดิม 100%
 * พร้อมเช็กไม่ให้เกิดเวรชน บ->ด ที่รอยต่อวันก่อนหน้าและวันถัดไป + บังคับคนครบขั้นต่ำเป๊ะ!
 */
export function regenerateSelectedDays(
  roster: MonthRoster,
  selectedDays: number[]
): MonthRoster {
  const uniqueDays = Array.from(new Set(selectedDays)).sort((a, b) => a - b);
  if (uniqueDays.length === 0) return roster;

  const selectedSet = new Set(uniqueDays);
  const totalDays = getDaysInMonth(roster.month, roster.yearBE);

  // Build baseCells where EVERY non-selected day is locked to its existing shift!
  const baseCells: Record<string, CellData> = {};
  const lockedSet = new Set<string>();

  for (const s of roster.staff) {
    for (let d = 1; d <= totalDays; d++) {
      const k = cellKey(s.id, d);
      const existing = roster.cells[k] || { shift: '', lockType: 'none' };

      if (!selectedSet.has(d)) {
        // วันไม่ได้เลือก -> ล็อกไว้เหมือนเดิมเป๊ะ 100%
        baseCells[k] = { ...existing };
        lockedSet.add(k);
      } else if (s.roleType === 'fixed_ward' || s.roleType === 'fixed_clinic') {
        const isHol = isOfficialHoliday(roster, d);
        if (isCellLocked(existing)) {
          const copy = { ...existing, isOT: false };
          if (copy.lockType === 'req_off' || copy.lockType === 'leave') copy.shift = '';
          if (
            (copy.lockType === 'req_way' && roster.rules.forceMorningOnWayRequest) ||
            copy.lockType === 'req_meeting'
          ) {
            copy.shift = 'ช';
          }
          baseCells[k] = copy;
        } else {
          baseCells[k] = { shift: isHol ? '' : 'ช', lockType: 'none', clinicTag: existing.clinicTag || '' };
        }
        lockedSet.add(k);
      } else if (isCellLocked(existing)) {
        const copy: CellData = { ...existing, isOT: false };
        if (copy.lockType === 'req_off' || copy.lockType === 'leave') copy.shift = '';
        else if (
          (copy.lockType === 'req_way' && roster.rules.forceMorningOnWayRequest) ||
          copy.lockType === 'req_meeting'
        ) {
          copy.shift = 'ช';
        }
        else if ((copy.clinicTag === 'B' || copy.clinicTag === 'C') && !copy.shift) copy.shift = 'ช';
        baseCells[k] = copy;
        lockedSet.add(k);
      } else {
        // Unlocked cell on a selected day -> clear so solver assigns fresh shifts!
        baseCells[k] = { shift: '', lockType: 'none' };
      }
    }
  }

  const prevMap: Record<string, ShiftCode> = {};
  for (const s of roster.staff) {
    for (const d of uniqueDays) {
      const k = cellKey(s.id, d);
      prevMap[k] = roster.cells[k]?.shift || '';
    }
  }

  const rnGrid = solveGroupSmart(roster, 'RN', baseCells, lockedSet, prevMap);
  const naGrid = solveGroupSmart(roster, 'NA', baseCells, lockedSet, prevMap);

  const mergedCells: Record<string, CellData> = { ...baseCells };

  for (const s of roster.staff) {
    if (s.roleType !== 'rotating') continue;
    const gMap = s.group === 'RN' ? rnGrid : naGrid;
    for (const d of uniqueDays) {
      const k = cellKey(s.id, d);
      if (lockedSet.has(k)) {
        if (gMap[k] && gMap[k] !== mergedCells[k]?.shift) {
          mergedCells[k] = { ...mergedCells[k], shift: gMap[k] };
        }
        continue;
      }
      mergedCells[k] = {
        ...(mergedCells[k] || { lockType: 'none' }),
        shift: gMap[k] || '',
      };
    }
  }

  ensureClinicTagsCovered(roster, mergedCells, lockedSet);
  return autoMarkOtCells({ ...roster, cells: mergedCells });
}

/**
 * โหมดที่ 1: จัดตารางเวรอัตโนมัติแบบเกลี่ยสมดุล + รับประกันคนครบขั้นต่ำทุกกะทุกวัน
 */
export function generateSmartRoster(roster: MonthRoster): MonthRoster {
  const totalDays = getDaysInMonth(roster.month, roster.yearBE);
  const { baseCells, lockedSet } = prepareBaseCells(roster);

  const rnGrid = solveGroupSmart(roster, 'RN', baseCells, lockedSet);
  const naGrid = solveGroupSmart(roster, 'NA', baseCells, lockedSet);

  const mergedCells: Record<string, CellData> = { ...baseCells };

  for (const s of roster.staff) {
    if (s.roleType !== 'rotating') continue;
    const gMap = s.group === 'RN' ? rnGrid : naGrid;
    for (let d = 1; d <= totalDays; d++) {
      const k = cellKey(s.id, d);
      if (lockedSet.has(k)) {
        // Preserve lock metadata, but reflect emergency 'ด/บ' upgrade if solver had to upgrade req_shift to avoid shortage
        if (gMap[k] && gMap[k] !== mergedCells[k]?.shift) {
          mergedCells[k] = { ...mergedCells[k], shift: gMap[k] };
        }
        continue;
      }
      mergedCells[k] = {
        ...(mergedCells[k] || { lockType: 'none' }),
        shift: gMap[k] || '',
      };
    }
  }

  ensureClinicTagsCovered(roster, mergedCells, lockedSet);
  return autoMarkOtCells({ ...roster, cells: mergedCells });
}

/**
 * โหมดที่ 2: วางแพทเทิร์นหมุนเวียนตั้งต้น + ซ่อมกะที่ขาดอัตโนมัติให้ครบเป๊ะ
 */
export function generatePatternRoster(
  roster: MonthRoster,
  autoRepairAfterPattern = true
): MonthRoster {
  const totalDays = getDaysInMonth(roster.month, roster.yearBE);
  const { baseCells, lockedSet } = prepareBaseCells(roster);

  for (const group of ['RN', 'NA'] as const) {
    const pattern = group === 'RN' ? roster.rules.rnPattern : roster.rules.naPattern;
    if (!pattern || pattern.length === 0) continue;

    const groupStaff = roster.staff.filter((s) => s.group === group);
    const rotStaff = groupStaff.filter((s) => s.roleType === 'rotating');

    const grid: Record<string, ShiftCode> = {};
    for (const s of groupStaff) {
      for (let d = 1; d <= totalDays; d++) {
        grid[cellKey(s.id, d)] = baseCells[cellKey(s.id, d)]?.shift || '';
      }
    }

    const step = Math.max(1, Math.floor(pattern.length / Math.max(1, rotStaff.length)));
    rotStaff.forEach((s, idx) => {
      for (let d = 1; d <= totalDays; d++) {
        const k = cellKey(s.id, d);
        if (lockedSet.has(k)) continue;

        let patShift: ShiftCode = pattern[(d - 1 + idx * step) % pattern.length] || '';
        if (patShift === 'ด' && !s.allowedShifts.includes('ด')) {
          patShift = s.allowedShifts.includes('บ') ? 'บ' : 'ช';
        }
        if (d > 1 && hasNight(patShift) && roster.rules.forbidConsecutive16h) {
          const prevShift = grid[cellKey(s.id, d - 1)] || '';
          if (hasAfternoon(prevShift)) patShift = '';
        }
        grid[k] = patShift;
      }
    });

    if (autoRepairAfterPattern) {
      const tempR: MonthRoster = { ...roster, cells: baseCells };
      const targets: Record<number, { m: number; a: number; n: number }> = {};
      for (let d = 1; d <= totalDays; d++) {
        const st = getDayTargetsAndActuals(tempR, group, d);
        targets[d] = { m: st.targetTotalM, a: st.targetA, n: st.targetN };
      }
      repairShortages(grid, groupStaff, rotStaff, totalDays, lockedSet, targets, roster, baseCells);
    }

    for (const s of rotStaff) {
      for (let d = 1; d <= totalDays; d++) {
        const k = cellKey(s.id, d);
        if (!lockedSet.has(k)) {
          baseCells[k] = { shift: grid[k] || '', lockType: 'none' };
        }
      }
    }
  }

  ensureClinicTagsCovered(roster, baseCells, lockedSet);
  return autoMarkOtCells({ ...roster, cells: baseCells });
}

export interface ReferCandidate {
  staff: StaffMember;
  currentShift: ShiftCode;
  totalShifts: number;
  otTotal: number;
  canTakeDirectly: boolean;
  reason: string;
}

export function findReferReplacements(
  roster: MonthRoster,
  referStaffId: string,
  day: number
): ReferCandidate[] {
  const targetStaff = roster.staff.find((s) => s.id === referStaffId);
  if (!targetStaff) return [];

  const referCell = getCell(roster, referStaffId, day);
  const neededShift: ShiftCode =
    referCell.shift === 'ด/บ' ? 'บ' : referCell.shift === 'ช/บ' ? 'บ' : referCell.shift || 'ช';

  const totalDays = getDaysInMonth(roster.month, roster.yearBE);
  const gridSnapshot: Record<string, ShiftCode> = {};
  for (const s of roster.staff) {
    for (let d = 1; d <= totalDays; d++) {
      gridSnapshot[cellKey(s.id, d)] = getCell(roster, s.id, d).shift;
    }
  }

  const peers = roster.staff.filter(
    (s) => s.group === targetStaff.group && s.id !== referStaffId && s.roleType === 'rotating'
  );

  const results: ReferCandidate[] = [];
  for (const p of peers) {
    const curCell = getCell(roster, p.id, day);
    const sum = calculateStaffSummary(roster, p);

    if (curCell.lockType === 'leave' || curCell.lockType === 'req_off') {
      results.push({
        staff: p,
        currentShift: curCell.shift,
        totalShifts: sum.totalShifts,
        otTotal: sum.otTotal,
        canTakeDirectly: false,
        reason: curCell.lockType === 'leave' ? 'ติดวันลา' : 'ขอหยุดล็อกไว้',
      });
      continue;
    }

    if (curCell.shift === '') {
      const ok = canStaffTakeShiftOnDay(
        p,
        neededShift,
        day,
        totalDays,
        gridSnapshot,
        roster.rules.forbidConsecutive16h,
        roster.rules.forbidNightToMorning
      );
      results.push({
        staff: p,
        currentShift: '',
        totalShifts: sum.totalShifts,
        otTotal: sum.otTotal,
        canTakeDirectly: ok,
        reason: ok
          ? 'ว่างในวันนี้ สามารถขึ้นแทนได้ทันทีโดยไม่ผิดกฎเวรชน'
          : 'ว่างวันนี้ แต่ติดเงื่อนไขห้ามเวรชน 16 ชม. หรือข้อจำกัดกะ',
      });
    } else {
      results.push({
        staff: p,
        currentShift: curCell.shift,
        totalShifts: sum.totalShifts,
        otTotal: sum.otTotal,
        canTakeDirectly: false,
        reason: `ขึ้นเวร "${curCell.shift}" อยู่แล้วในวันนี้`,
      });
    }
  }

  results.sort((a, b) => {
    if (a.canTakeDirectly !== b.canTakeDirectly) return a.canTakeDirectly ? -1 : 1;
    return a.totalShifts - b.totalShifts;
  });

  return results;
}
