import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MagicWand,
  ArrowsClockwise,
  Circle,
  Broom,
  GearSix,
  FileXls,
  Printer,
  ArrowUUpLeft,
  ArrowUUpRight,
  DownloadSimple,
  UploadSimple,
  CheckCircle,
  CaretDown,
  CursorClick,
  PaintBrush,
  Columns,
  CopySimple,
  Hospital,
  ClipboardText,
  Table,
  Sparkle,
  Shuffle,
  X,
  CurrencyCircleDollar,
  CloudCheck,
  CloudArrowUp,
  CloudSlash,
  SignOut,
  Key,
  ArrowsDownUp,
  SpinnerGap,
} from '@phosphor-icons/react';
import {
  CellData,
  MonthRoster,
  ScheduleRules,
  ShiftCode,
  Signatories,
  StaffGroup,
  StaffMember,
  ValidationCellRef,
} from './types';
import {
  createInitialRoster,
  generateDefaultThaiHolidays,
  getDaysInMonth,
  THAI_MONTHS,
} from './constants/thaiCalendar';
import {
  autoMarkOtCells,
  cellKey,
  getCell,
  isOfficialHoliday,
} from './utils/otCalculator';
import {
  generatePatternRoster,
  generateSmartRoster,
  regenerateSelectedDays,
} from './utils/scheduler';
import { validateRoster } from './utils/validator';
import {
  exportPaySheetToExcel,
  exportRosterJson,
  exportRosterToExcel,
  importRosterFromExcel,
} from './utils/excelExport';
import { DEFAULT_PAY_RATES, PayRatesConfig } from './utils/payCalculator';
import { CompactPassPill, StatusBanner } from './components/StatusBanner';
import { RosterTable } from './components/RosterTable';
import { RequestSheetTable } from './components/RequestSheetTable';
import { ShiftPayTable } from './components/ShiftPayTable';
import { CellEditorModal } from './components/CellEditorModal';
import { DayHeaderPopover } from './components/DayHeaderPopover';
import { SettingsDrawer } from './components/SettingsDrawer';
import { OfficialPrintView } from './components/OfficialPrintView';
import { LoginGate } from './components/LoginGate';
import { ChangePasscodeModal } from './components/ChangePasscodeModal';
import {
  clearStoredPasscode,
  cloudGetMonth,
  cloudGetPayRates,
  cloudSaveMonth,
  cloudSavePayRates,
  getStoredPasscode,
  isCloudConfigured,
  verifyPasscode,
} from './utils/cloudSync';

const STORAGE_PREFIX = 'obgyn_roster_m_';
const LAST_MONTH_KEY = 'obgyn_roster_last_ym';
const PAY_RATES_KEY = 'obgyn_roster_pay_rates_v1';

function monthStorageKey(yearBE: number, month: number): string {
  return `${STORAGE_PREFIX}${yearBE}_${String(month).padStart(2, '0')}`;
}

function loadSavedMonth(yearBE: number, month: number): MonthRoster | null {
  try {
    const raw = localStorage.getItem(monthStorageKey(yearBE, month));
    if (raw) return JSON.parse(raw) as MonthRoster;
  } catch {
    // ignore
  }
  return null;
}

type ActiveSheetTab = 'requests' | 'roster' | 'default' | 'pay';
type RosterClickMode = 'edit' | 'paint' | 'toggle_ot';

function syncFixedStaffWithHolidays(roster: MonthRoster): MonthRoster {
  const totalDays = getDaysInMonth(roster.month, roster.yearBE);
  const nextCells = { ...roster.cells };

  for (const s of roster.staff) {
    if (s.roleType === 'fixed_ward' || s.roleType === 'fixed_clinic') {
      for (let d = 1; d <= totalDays; d++) {
        const k = cellKey(s.id, d);
        const cur = nextCells[k];
        if (
          cur &&
          (cur.lockType === 'admin_lock' ||
            cur.lockType === 'leave' ||
            cur.lockType === 'req_off' ||
            cur.lockType === 'req_way' ||
            cur.lockType === 'req_meeting')
        ) {
          continue;
        }
        const isHol = isOfficialHoliday(roster, d);
        nextCells[k] = {
          ...(cur || { lockType: 'none' }),
          shift: isHol ? '' : 'ช',
          isOT: false,
        };
      }
    }
  }
  return { ...roster, cells: nextCells };
}

type CloudSyncStatus = 'local' | 'loading' | 'saving' | 'synced' | 'error';

interface AuthenticatedWorkspaceProps {
  passcode: string;
  onPasscodeUpdated: (next: string) => void;
  onLogout: () => void;
}

function AuthenticatedWorkspace({
  passcode,
  onPasscodeUpdated,
  onLogout,
}: AuthenticatedWorkspaceProps) {
  const [roster, setRoster] = useState<MonthRoster>(() => {
    try {
      const last = localStorage.getItem(LAST_MONTH_KEY);
      if (last) {
        const [y, m] = last.split('_').map(Number);
        const found = loadSavedMonth(y, m);
        if (found) return found;
      }
    } catch {
      // ignore
    }
    return generateSmartRoster(createInitialRoster(1, 2570));
  });

  const [activeTab, setActiveTab] = useState<ActiveSheetTab>('roster');
  const [viewGroup, setViewGroup] = useState<'ALL' | StaffGroup>('ALL');
  const [payRates, setPayRates] = useState<PayRatesConfig>(() => {
    try {
      const saved = localStorage.getItem(PAY_RATES_KEY);
      if (saved) return JSON.parse(saved) as PayRatesConfig;
    } catch {
      // ignore
    }
    return DEFAULT_PAY_RATES;
  });
  const [history, setHistory] = useState<MonthRoster[]>([]);
  const [future, setFuture] = useState<MonthRoster[]>([]);

  const [clickMode, setClickMode] = useState<RosterClickMode>('edit');
  const [paintShift, setPaintShift] = useState<ShiftCode>('ช');
  const [showRightFormulaBlock, setShowRightFormulaBlock] = useState(true);
  const [selectDaysMode, setSelectDaysMode] = useState(false);
  const [selectedRegenDays, setSelectedRegenDays] = useState<number[]>([]);

  const [editingCell, setEditingCell] = useState<{ staffId: string; day: number } | null>(null);
  const [editingDayHeader, setEditingDayHeader] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState<{
    open: boolean;
    tab: 'holidays' | 'staff' | 'rules' | 'ot';
  }>({ open: false, tab: 'holidays' });

  const [openMenu, setOpenMenu] = useState<'gen' | 'export' | 'cloud' | null>(null);
  const [highlightState, setHighlightState] = useState<{
    id: string | null;
    refs: ValidationCellRef[];
  }>({ id: null, refs: [] });
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const cloudEnabled = isCloudConfigured();
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>(cloudEnabled ? 'loading' : 'local');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [changePassOpen, setChangePassOpen] = useState(false);
  const cloudHydratedRef = useRef(!cloudEnabled);
  const skipNextRosterCloudSaveRef = useRef(true);
  const skipNextPayCloudSaveRef = useRef(true);
  const activeMonthReqRef = useRef(0);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Initial hydration from Supabase Cloud when authenticated
  useEffect(() => {
    if (!cloudEnabled) return;
    let cancelled = false;

    const hydrate = async () => {
      setSyncStatus('loading');
      const [monthRes, payRes] = await Promise.all([
        cloudGetMonth(passcode, roster.yearBE, roster.month),
        cloudGetPayRates(passcode),
      ]);
      if (cancelled) return;

      if (monthRes.invalidPasscode) {
        onLogout();
        return;
      }

      if (monthRes.ok && monthRes.found && monthRes.data) {
        skipNextRosterCloudSaveRef.current = true;
        setRoster(monthRes.data);
        setLastSyncedAt(monthRes.updatedAt || new Date().toISOString());
        setSyncStatus('synced');
      } else if (monthRes.ok && !monthRes.found) {
        // First time using Cloud for this month -> upload initial state
        const saveRes = await cloudSaveMonth(passcode, roster);
        if (!cancelled) {
          setSyncStatus(saveRes.ok ? 'synced' : 'error');
          if (saveRes.ok) setLastSyncedAt(saveRes.updatedAt || new Date().toISOString());
        }
      } else {
        setSyncStatus('error');
      }

      if (payRes.ok && payRes.found && payRes.data) {
        skipNextPayCloudSaveRef.current = true;
        setPayRates(payRes.data);
      }

      cloudHydratedRef.current = true;
    };

    hydrate();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudEnabled, passcode]);

  // Auto-save PER MONTH to localStorage + debounced sync to Supabase Cloud
  useEffect(() => {
    try {
      localStorage.setItem(monthStorageKey(roster.yearBE, roster.month), JSON.stringify(roster));
      localStorage.setItem(LAST_MONTH_KEY, `${roster.yearBE}_${roster.month}`);
    } catch {
      // ignore
    }

    if (!cloudEnabled || !cloudHydratedRef.current) return;
    if (skipNextRosterCloudSaveRef.current) {
      skipNextRosterCloudSaveRef.current = false;
      return;
    }

    setSyncStatus('saving');
    const timer = window.setTimeout(async () => {
      const res = await cloudSaveMonth(passcode, roster);
      if (res.invalidPasscode) {
        onLogout();
        return;
      }
      if (res.ok) {
        setSyncStatus('synced');
        setLastSyncedAt(res.updatedAt || new Date().toISOString());
      } else {
        setSyncStatus('error');
      }
    }, 850);

    return () => window.clearTimeout(timer);
  }, [roster, cloudEnabled, passcode, onLogout]);

  useEffect(() => {
    try {
      localStorage.setItem(PAY_RATES_KEY, JSON.stringify(payRates));
    } catch {
      // ignore
    }

    if (!cloudEnabled || !cloudHydratedRef.current) return;
    if (skipNextPayCloudSaveRef.current) {
      skipNextPayCloudSaveRef.current = false;
      return;
    }

    const timer = window.setTimeout(async () => {
      const res = await cloudSavePayRates(passcode, payRates);
      if (res.ok) {
        setLastSyncedAt(new Date().toISOString());
      }
    }, 850);

    return () => window.clearTimeout(timer);
  }, [payRates, cloudEnabled, passcode]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2800);
  };

  const commitRoster = (next: MonthRoster, resetHighlight = false) => {
    setHistory((prev) => [...prev.slice(-24), roster]);
    setFuture([]);
    setRoster(next);
    if (resetHighlight) clearHighlight();
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [roster, ...f]);
    setRoster(prev);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const nxt = future[0];
    setFuture((f) => f.slice(1));
    setHistory((h) => [...h, roster]);
    setRoster(nxt);
  };

  const validationItems = useMemo(() => validateRoster(roster), [roster]);

  // ล้างกรอบชี้จุดอัตโนมัติเมื่อข้อที่ชี้จุดถูกแก้ไขจนผ่านแล้ว หรือข้อมูลเปลี่ยน
  useEffect(() => {
    if (!highlightState.id) return;
    const item = validationItems.find((i) => i.id === highlightState.id);
    if (!item || item.status === 'pass') {
      setHighlightState({ id: null, refs: [] });
    } else {
      setHighlightState({ id: item.id, refs: item.refs });
    }
  }, [validationItems]);

  const clearHighlight = () => setHighlightState({ id: null, refs: [] });

  const defaultDreamRoster = useMemo(() => {
    const cleanBase: MonthRoster = { ...roster, cells: {} };
    return generatePatternRoster(cleanBase, true);
  }, [roster.month, roster.yearBE, roster.days, roster.staff, roster.rules]);

  const handleMonthYearChange = (nextMonth: number, nextYearBE: number) => {
    clearHighlight();
    const reqId = ++activeMonthReqRef.current;

    const applyLocalOrNew = () => {
      const saved = loadSavedMonth(nextYearBE, nextMonth);
      if (saved) {
        commitRoster(saved, true);
        showToast(`เปิดตาราง ${THAI_MONTHS[nextMonth - 1]} ${nextYearBE} ที่บันทึกไว้แล้ว`);
        return;
      }

      const newDays = generateDefaultThaiHolidays(nextMonth, nextYearBE);
      const updated = syncFixedStaffWithHolidays({
        ...roster,
        month: nextMonth,
        yearBE: nextYearBE,
        days: newDays,
        cells: {},
      });
      commitRoster(generateSmartRoster(updated), true);
      showToast(`สร้างเดือนใหม่ ${THAI_MONTHS[nextMonth - 1]} ${nextYearBE} แล้ว`);
    };

    if (!cloudEnabled) {
      applyLocalOrNew();
      return;
    }

    // Check Cloud first so switching months pulls the latest shared roster across devices
    setSyncStatus('loading');
    cloudGetMonth(passcode, nextYearBE, nextMonth).then((res) => {
      if (reqId !== activeMonthReqRef.current) return;
      if (res.invalidPasscode) {
        onLogout();
        return;
      }
      if (res.ok && res.found && res.data) {
        skipNextRosterCloudSaveRef.current = true;
        commitRoster(res.data, true);
        setLastSyncedAt(res.updatedAt || new Date().toISOString());
        setSyncStatus('synced');
        showToast(`ดึงตาราง ${THAI_MONTHS[nextMonth - 1]} ${nextYearBE} จาก Cloud แล้ว`);
      } else {
        applyLocalOrNew();
        setSyncStatus(res.ok ? 'synced' : 'error');
      }
    });
  };

  const handlePullFromCloud = async () => {
    if (!cloudEnabled) return;
    setOpenMenu(null);
    setSyncStatus('loading');
    const [monthRes, payRes] = await Promise.all([
      cloudGetMonth(passcode, roster.yearBE, roster.month),
      cloudGetPayRates(passcode),
    ]);
    if (monthRes.invalidPasscode) {
      onLogout();
      return;
    }
    if (monthRes.ok && monthRes.found && monthRes.data) {
      skipNextRosterCloudSaveRef.current = true;
      commitRoster(monthRes.data, true);
      setLastSyncedAt(monthRes.updatedAt || new Date().toISOString());
      setSyncStatus('synced');
      if (payRes.ok && payRes.found && payRes.data) {
        skipNextPayCloudSaveRef.current = true;
        setPayRates(payRes.data);
      }
      showToast('ดึงข้อมูลล่าสุดจาก Cloud เรียบร้อยแล้ว');
    } else if (monthRes.ok && !monthRes.found) {
      setSyncStatus('synced');
      showToast('ยังไม่มีข้อมูลเดือนนี้บน Cloud');
    } else {
      setSyncStatus('error');
      showToast('ดึงข้อมูลจาก Cloud ไม่สำเร็จ');
    }
  };

  const handlePushToCloudNow = async () => {
    if (!cloudEnabled) return;
    setOpenMenu(null);
    setSyncStatus('saving');
    const [rRes, pRes] = await Promise.all([
      cloudSaveMonth(passcode, roster),
      cloudSavePayRates(passcode, payRates),
    ]);
    if (rRes.invalidPasscode) {
      onLogout();
      return;
    }
    if (rRes.ok && pRes.ok) {
      setSyncStatus('synced');
      setLastSyncedAt(rRes.updatedAt || new Date().toISOString());
      showToast('บันทึกข้อมูลขึ้น Cloud เรียบร้อยแล้ว');
    } else {
      setSyncStatus('error');
      showToast('บันทึกขึ้น Cloud ไม่สำเร็จ');
    }
  };

  const handleTogglePublicHoliday = (day: number, isHoliday: boolean, name?: string) => {
    const nextDays = {
      ...roster.days,
      [day]: {
        ...(roster.days[day] || { day }),
        day,
        isPublicHoliday: isHoliday,
        holidayName: isHoliday ? name || 'วันหยุดนักขัตฤกษ์' : undefined,
        extraClinicThu: isHoliday ? false : roster.days[day]?.extraClinicThu,
      },
    };
    const synced = syncFixedStaffWithHolidays({ ...roster, days: nextDays });
    commitRoster(autoMarkOtCells(synced));
  };

  const handleResetDefaultHolidays = () => {
    const defaultDays = generateDefaultThaiHolidays(roster.month, roster.yearBE);
    const synced = syncFixedStaffWithHolidays({ ...roster, days: defaultDays });
    commitRoster(autoMarkOtCells(synced));
    showToast('รีเซ็ตวันหยุดราชการไทยแล้ว');
  };

  const handleToggleExtraClinicThu = (day: number) => {
    const cur = Boolean(roster.days[day]?.extraClinicThu);
    commitRoster({
      ...roster,
      days: {
        ...roster.days,
        [day]: {
          ...(roster.days[day] || { day, isPublicHoliday: false }),
          extraClinicThu: !cur,
        },
      },
    });
  };

  const handleCellClick = (staff: StaffMember, day: number) => {
    setOpenMenu(null);
    if (clickMode === 'edit') {
      setEditingCell({ staffId: staff.id, day });
      return;
    }

    const cur = getCell(roster, staff.id, day);
    const next: CellData = { ...cur };

    if (clickMode === 'toggle_ot') {
      if (!cur.shift) return;
      if (cur.lockType === 'req_way') {
        showToast('ห้ามวงกลม OT ในวันขอเวย์');
        return;
      }
      if (cur.lockType === 'req_meeting') {
        showToast('ห้ามวงกลม OT ในวันขอประชุม');
        return;
      }
      next.isOT = !cur.isOT;
    } else if (clickMode === 'paint') {
      if (paintShift === 'ด' && !staff.allowedShifts.includes('ด')) {
        showToast(`${staff.name} งดลงเวรดึก`);
        return;
      }
      if (
        paintShift === 'ด/บ' &&
        (!staff.allowedShifts.includes('ด') || !staff.allowedShifts.includes('บ'))
      ) {
        showToast(`${staff.name} ลงควบ ด/บ ไม่ได้`);
        return;
      }
      next.shift = paintShift;
      if (paintShift === '') {
        next.isOT = false;
        next.clinicTag = '';
      }
      if (next.lockType === 'req_off' || next.lockType === 'leave') {
        next.lockType = 'none';
      }
    }

    commitRoster({
      ...roster,
      cells: {
        ...roster.cells,
        [cellKey(staff.id, day)]: next,
      },
    });
  };

  const handleUpdateCellDirect = (staffId: string, day: number, nextCell: CellData) => {
    commitRoster({
      ...roster,
      cells: {
        ...roster.cells,
        [cellKey(staffId, day)]: nextCell,
      },
    });
  };

  const handleClearAllRequests = () => {
    const nextCells: Record<string, CellData> = {};
    for (const [k, v] of Object.entries(roster.cells)) {
      if (v.lockType === 'none' && !v.clinicTag) {
        nextCells[k] = v;
      }
    }
    commitRoster(syncFixedStaffWithHolidays({ ...roster, cells: nextCells }));
    showToast('ล้างคำขอทั้งหมดแล้ว');
  };

  const handleClearUnlocked = () => {
    const nextCells: Record<string, CellData> = {};
    for (const [k, v] of Object.entries(roster.cells)) {
      if (v.lockType !== 'none' || v.clinicTag === 'C' || v.clinicTag === 'B' || v.isRefer) {
        nextCells[k] = { ...v, isOT: false };
      }
    }
    commitRoster(syncFixedStaffWithHolidays({ ...roster, cells: nextCells }));
    showToast('ล้างเฉพาะช่องที่ไม่ล็อกแล้ว');
  };

  // นำเข้าได้ทั้ง .xlsx (ดึงกลับมาใช้ต่อโดยไม่ต้อง Gen ใหม่!) และ .json
  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    try {
      if (file.name.toLowerCase().endsWith('.xlsx')) {
        const buf = await file.arrayBuffer();
        const imported = await importRosterFromExcel(buf, roster);
        commitRoster(imported, true);
        setActiveTab('roster');
        showToast(
          `นำเข้า "${file.name}" เรียบร้อย (เดือน${THAI_MONTHS[imported.month - 1]} ${imported.yearBE}) พร้อมแก้ไขต่อได้ทันที`
        );
      } else {
        const text = await file.text();
        const parsed = JSON.parse(text) as MonthRoster;
        if (parsed && parsed.staff && parsed.cells) {
          commitRoster(parsed, true);
          setActiveTab('roster');
          showToast(`นำเข้า "${file.name}" เรียบร้อยแล้ว`);
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์นี้ได้');
    }
  };

  const handleExportExcel = async () => {
    setOpenMenu(null);
    await exportRosterToExcel(roster);
    showToast('ส่งออกไฟล์ Excel (.xlsx) พร้อมวงกลม OT เรียบร้อย (นำกลับมาเปิดแก้ต่อได้ทันที)');
  };

  const editingStaff = editingCell
    ? roster.staff.find((s) => s.id === editingCell.staffId) || null
    : null;

  return (
    <div
      className="min-h-screen bg-gradient-to-br from-[#eef6ff] via-[#f8fafc] to-[#ecfdf5] text-slate-900"
      onClick={() => openMenu && setOpenMenu(null)}
    >
      <div className="no-print">
        {/* Friendly Compact Top Header with Soft Medical Accent Bar */}
        <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80 shadow-2xs">
          <div className="h-[3px] w-full bg-gradient-to-r from-teal-500 via-sky-500 to-indigo-500" />
          <div className="max-w-[1680px] mx-auto px-3.5 h-13 flex items-center justify-between gap-2">
            {/* Left: Brand Icon + Month/Year + 3 Friendly Tabs */}
            <div className="flex items-center gap-2.5 overflow-x-auto">
              <div className="flex items-center gap-2 shrink-0">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-teal-500 to-indigo-600 text-white flex items-center justify-center shadow-xs">
                  <Hospital size={17} weight="duotone" />
                </div>
                <div className="flex items-center gap-1 bg-slate-100/90 p-0.5 rounded-xl border border-slate-200/70">
                  <select
                    value={roster.month}
                    onChange={(e) => handleMonthYearChange(parseInt(e.target.value, 10), roster.yearBE)}
                    className="bg-white rounded-lg px-2 py-1 text-xs font-bold text-slate-800 shadow-2xs cursor-pointer focus:outline-none"
                  >
                    {THAI_MONTHS.map((mName, idx) => (
                      <option key={mName} value={idx + 1}>
                        {mName}
                      </option>
                    ))}
                  </select>
                  <select
                    value={roster.yearBE}
                    onChange={(e) => handleMonthYearChange(roster.month, parseInt(e.target.value, 10))}
                    className="bg-white rounded-lg px-2 py-1 text-xs font-bold text-slate-800 shadow-2xs cursor-pointer focus:outline-none"
                  >
                    {[2568, 2569, 2570, 2571, 2572].map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="h-5 w-px bg-slate-200 shrink-0" />

              {/* 3 Friendly Tabs */}
              <div className="flex items-center gap-1 bg-slate-100/90 p-0.5 rounded-xl border border-slate-200/70 text-xs shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('requests')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-bold transition cursor-pointer ${
                    activeTab === 'requests'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ClipboardText size={14} weight="duotone" />
                  1. คำขอเวร
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('roster')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-bold transition cursor-pointer ${
                    activeTab === 'roster'
                      ? 'bg-white text-teal-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Table size={14} weight="duotone" />
                  2. ตารางเวร
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('default')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-bold transition cursor-pointer ${
                    activeTab === 'default'
                      ? 'bg-white text-amber-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Sparkle size={14} weight="duotone" />
                  3. Default
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('pay')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-bold transition cursor-pointer ${
                    activeTab === 'pay'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <CurrencyCircleDollar size={14} weight="duotone" />
                  4. คำนวณค่าเวร
                </button>
              </div>
            </div>

            {/* Right: Essential Warm Tactile Actions */}
            <div className="flex items-center gap-1.5 shrink-0">
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={handleUndo}
                  title="ย้อนกลับ"
                  className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  <ArrowUUpLeft size={15} weight="bold" />
                </button>
              )}
              {future.length > 0 && (
                <button
                  type="button"
                  onClick={handleRedo}
                  title="ทำซ้ำ"
                  className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  <ArrowUUpRight size={15} weight="bold" />
                </button>
              )}

              {/* Gen Split Button */}
              <div className="relative flex items-center shadow-xs rounded-xl" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => {
                    commitRoster(generateSmartRoster(roster), true);
                    setActiveTab('roster');
                    setOpenMenu(null);
                    showToast('จัดตารางเวรและใส่วงกลม OT เรียบร้อยแล้ว');
                  }}
                  className="inline-flex items-center gap-1.5 pl-3 pr-2.5 py-1.5 rounded-l-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-xs font-bold transition cursor-pointer"
                >
                  <MagicWand size={15} weight="duotone" />
                  <span>Gen เวร</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === 'gen' ? null : 'gen')}
                  className="px-1.5 py-1.5 rounded-r-xl bg-violet-700 hover:bg-violet-800 text-white border-l border-white/20 cursor-pointer"
                >
                  <CaretDown size={13} weight="bold" />
                </button>

                {openMenu === 'gen' && (
                  <div className="absolute right-0 top-full mt-1.5 w-52 bg-white rounded-xl shadow-xl border border-slate-200 p-1.5 z-40 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        commitRoster(generateSmartRoster(roster), true);
                        setActiveTab('roster');
                        setOpenMenu(null);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-indigo-50 text-left font-semibold text-slate-800 cursor-pointer"
                    >
                      <MagicWand size={14} weight="duotone" className="text-indigo-600" />
                      Gen จากคำขอ (แนะนำ)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('roster');
                        setSelectDaysMode(true);
                        setOpenMenu(null);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-violet-50 text-left font-semibold text-violet-800 cursor-pointer"
                    >
                      <Shuffle size={14} weight="bold" className="text-violet-600" />
                      สับเวรเฉพาะวันที่เลือก (ล็อกวันอื่น)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        commitRoster(generatePatternRoster(roster, true), true);
                        setActiveTab('roster');
                        setOpenMenu(null);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left text-slate-700 cursor-pointer"
                    >
                      <ArrowsClockwise size={14} weight="duotone" className="text-sky-600" />
                      Gen แบบแพทเทิร์น
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        commitRoster(autoMarkOtCells(roster), true);
                        setOpenMenu(null);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left text-slate-700 cursor-pointer"
                    >
                      <Circle size={14} weight="bold" />
                      วงกลม OT อัตโนมัติ
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        clearHighlight();
                        handleClearUnlocked();
                        setOpenMenu(null);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-rose-50 text-left text-rose-600 cursor-pointer"
                    >
                      <Broom size={14} weight="duotone" />
                      ล้างช่องที่ไม่ล็อก
                    </button>
                  </div>
                )}
              </div>

              {/* Import Excel */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="นำเข้าไฟล์ Excel (.xlsx) ที่เคยส่งออกไว้กลับมาแก้ต่อโดยไม่ต้อง Gen ใหม่"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-bold transition cursor-pointer"
              >
                <UploadSimple size={14} weight="bold" />
                <span className="hidden sm:inline">นำเข้า</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.json"
                onChange={handleImportFile}
                className="hidden"
              />

              {/* Export Excel + Print */}
              <div className="relative flex items-center shadow-xs rounded-xl" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="inline-flex items-center gap-1.5 pl-3 pr-2.5 py-1.5 rounded-l-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-bold transition cursor-pointer"
                >
                  <FileXls size={15} weight="duotone" />
                  <span>ส่งออก</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === 'export' ? null : 'export')}
                  className="px-1.5 py-1.5 rounded-r-xl bg-teal-700 hover:bg-teal-800 text-white border-l border-white/20 cursor-pointer"
                >
                  <CaretDown size={13} weight="bold" />
                </button>

                {openMenu === 'export' && (
                  <div className="absolute right-0 top-full mt-1.5 w-48 bg-white rounded-xl shadow-xl border border-slate-200 p-1.5 z-40 text-xs">
                    <button
                      type="button"
                      onClick={handleExportExcel}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-emerald-50 text-emerald-800 font-semibold cursor-pointer"
                    >
                      <FileXls size={14} weight="duotone" className="text-emerald-600" />
                      ส่งออก Excel (.xlsx)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        window.print();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-100 text-slate-800 font-semibold cursor-pointer"
                    >
                      <Printer size={14} weight="duotone" className="text-slate-600" />
                      พิมพ์ A4 แนวนอน
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        exportRosterJson(roster);
                        setOpenMenu(null);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-50 text-slate-600 cursor-pointer"
                    >
                      <DownloadSimple size={14} weight="bold" />
                      สำรองไฟล์ .json
                    </button>
                  </div>
                )}
              </div>

              {/* Cloud Sync & Security Menu */}
              <div className="relative" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === 'cloud' ? null : 'cloud')}
                  title={
                    cloudEnabled
                      ? lastSyncedAt
                        ? `ซิงก์ Cloud ล่าสุด ${new Date(lastSyncedAt).toLocaleTimeString('th-TH')}`
                        : 'ซิงก์ข้อมูลบน Cloud (Supabase)'
                      : 'โหมดเครื่องนี้ / ล็อกหน้าจอ'
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    syncStatus === 'synced'
                      ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                      : syncStatus === 'saving' || syncStatus === 'loading'
                        ? 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-200'
                        : syncStatus === 'error'
                          ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {syncStatus === 'saving' || syncStatus === 'loading' ? (
                    <SpinnerGap size={14} className="animate-spin" />
                  ) : syncStatus === 'synced' ? (
                    <CloudCheck size={15} weight="duotone" />
                  ) : syncStatus === 'error' ? (
                    <CloudSlash size={15} weight="duotone" />
                  ) : (
                    <CloudArrowUp size={15} weight="duotone" />
                  )}
                  <span className="hidden lg:inline">
                    {syncStatus === 'loading'
                      ? 'โหลด...'
                      : syncStatus === 'saving'
                        ? 'บันทึก...'
                        : syncStatus === 'synced'
                          ? 'Cloud'
                          : syncStatus === 'error'
                            ? 'ออฟไลน์'
                            : 'เครื่องนี้'}
                  </span>
                </button>

                {openMenu === 'cloud' && (
                  <div className="absolute right-0 top-full mt-1.5 w-60 bg-white rounded-xl shadow-xl border border-slate-200 p-1.5 z-40 text-xs">
                    <div className="px-2.5 py-1.5 border-b border-slate-100 mb-1">
                      <div className="font-bold text-slate-800">
                        {cloudEnabled ? 'Supabase Cloud Sync' : 'โหมดเครื่องนี้ (Local)'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {cloudEnabled
                          ? lastSyncedAt
                            ? `อัปเดตล่าสุด ${new Date(lastSyncedAt).toLocaleTimeString('th-TH')}`
                            : 'เชื่อมต่อ Cloud พร้อมซิงก์ข้ามเครื่อง'
                          : 'ยังไม่ได้ตั้งค่า VITE_SUPABASE_URL'}
                      </div>
                    </div>

                    {cloudEnabled && (
                      <>
                        <button
                          type="button"
                          onClick={handlePullFromCloud}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-sky-50 text-sky-800 font-semibold cursor-pointer"
                        >
                          <ArrowsDownUp size={14} weight="bold" className="text-sky-600" />
                          ดึงข้อมูลล่าสุดจาก Cloud
                        </button>
                        <button
                          type="button"
                          onClick={handlePushToCloudNow}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-emerald-50 text-emerald-800 font-semibold cursor-pointer"
                        >
                          <CloudArrowUp size={14} weight="duotone" className="text-emerald-600" />
                          บันทึกขึ้น Cloud ทันที
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            setChangePassOpen(true);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-indigo-50 text-slate-700 font-semibold cursor-pointer"
                        >
                          <Key size={14} weight="duotone" className="text-indigo-600" />
                          เปลี่ยนรหัสผ่านหอผู้ป่วย
                        </button>
                        <div className="my-1 border-t border-slate-100" />
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onLogout();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-rose-50 text-rose-600 font-semibold cursor-pointer"
                    >
                      <SignOut size={14} weight="bold" />
                      ล็อกหน้าจอ / ออกจากระบบ
                    </button>
                  </div>
                )}
              </div>

              {/* Settings Icon */}
              <button
                type="button"
                onClick={() => setSettingsOpen({ open: true, tab: 'holidays' })}
                title="ตั้งค่าวันหยุด / รายชื่อคน / กติกา / โควตา OT"
                className="p-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-600 hover:text-indigo-700 border border-slate-200 shadow-2xs transition cursor-pointer"
              >
                <GearSix size={16} weight="duotone" />
              </button>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="max-w-[1680px] mx-auto px-3.5 py-3 space-y-3">
          {/* Friendly Compact Sub-bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white/90 backdrop-blur border border-slate-200/80 rounded-xl px-3 py-1.5 text-xs shadow-2xs">
            <div className="flex flex-wrap items-center gap-2">
              {/* Group Switcher */}
              <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-md">
                {(
                  [
                    { id: 'ALL', label: 'ทั้งคู่' },
                    { id: 'RN', label: 'พยาบาล' },
                    { id: 'NA', label: 'ผู้ช่วยฯ' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setViewGroup(opt.id)}
                    className={`px-2 py-0.5 rounded font-bold transition cursor-pointer ${
                      viewGroup === opt.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Roster Tab Click Modes */}
              {activeTab === 'roster' && (
                <>
                  <div className="h-4 w-px bg-slate-200" />
                  <button
                    type="button"
                    onClick={() => setClickMode('edit')}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold border cursor-pointer ${
                      clickMode === 'edit'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <CursorClick size={13} weight="duotone" />
                    แก้ช่อง
                  </button>

                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setClickMode('paint')}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold border cursor-pointer ${
                        clickMode === 'paint'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <PaintBrush size={13} weight="duotone" />
                      พิมพ์เร็ว
                    </button>
                    {clickMode === 'paint' && (
                      <div className="inline-flex items-center gap-0.5 bg-indigo-50 border border-indigo-200 p-0.5 rounded-md">
                        {(
                          [
                            { c: 'ช', t: 'ช' },
                            { c: 'บ', t: 'บ' },
                            { c: 'ด', t: 'ด' },
                            { c: 'ด/บ', t: 'ด/บ' },
                            { c: '', t: 'ว่าง' },
                          ] as { c: ShiftCode; t: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.t}
                            type="button"
                            onClick={() => setPaintShift(opt.c)}
                            className={`px-1.5 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                              paintShift === opt.c
                                ? 'bg-indigo-600 text-white'
                                : 'text-indigo-800 hover:bg-indigo-100'
                            }`}
                          >
                            {opt.t}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setClickMode('toggle_ot')}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold border cursor-pointer ${
                      clickMode === 'toggle_ot'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Circle size={13} weight="bold" />
                    วงกลม OT
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectDaysMode((prev) => {
                        if (prev) setSelectedRegenDays([]);
                        return !prev;
                      });
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold border cursor-pointer ${
                      selectDaysMode
                        ? 'bg-violet-600 text-white border-violet-600'
                        : 'bg-violet-50 text-violet-700 border-violet-200 hover:bg-violet-100'
                    }`}
                    title="เลือกเฉพาะบางวันที่ต้องการสุ่มสับเวรใหม่ โดยล็อกวันอื่นทั้งหมดไว้"
                  >
                    <Shuffle size={13} weight="bold" />
                    สับเฉพาะวัน
                  </button>
                </>
              )}

              {/* Default Tab Action */}
              {activeTab === 'default' && (
                <>
                  <div className="h-4 w-px bg-slate-200" />
                  <button
                    type="button"
                    onClick={() => {
                      commitRoster(defaultDreamRoster);
                      setActiveTab('roster');
                      showToast('นำตาราง Default ไปใช้งานจริงแล้ว');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
                  >
                    <CopySimple size={13} weight="bold" />
                    คัดลอก Default ไปใช้งานจริง
                  </button>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              {activeTab === 'roster' && <CompactPassPill items={validationItems} />}
              {(activeTab === 'roster' || activeTab === 'pay') && (
                <button
                  type="button"
                  onClick={() => setShowRightFormulaBlock((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                >
                  <Columns size={13} weight="duotone" />
                  {showRightFormulaBlock ? 'ซ่อนสูตรขวา' : 'แสดงสูตรขวา'}
                </button>
              )}
            </div>
          </div>

          {/* TAB 1: Blank Request Sheet */}
          {activeTab === 'requests' && (
            <RequestSheetTable
              roster={roster}
              viewGroup={viewGroup}
              onUpdateCell={handleUpdateCellDirect}
              onDayHeaderClick={(d) => setEditingDayHeader(d)}
              onClearAllRequests={handleClearAllRequests}
              onGenerateFromRequests={() => {
                commitRoster(generateSmartRoster(roster), true);
                setActiveTab('roster');
                showToast('จัดตารางเวรจากคำขอเรียบร้อยแล้ว');
              }}
            />
          )}

          {/* TAB 2: Actual Excel-Style Roster */}
          {activeTab === 'roster' && (
            <>
              {/* ฟีเจอร์เสริม: แถบเลือกเฉพาะวันที่ต้องการสุ่มสับเวร (ล็อกวันอื่นไว้ทั้งหมด) */}
              {selectDaysMode && (
                <div className="bg-violet-50/90 border border-violet-200 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 font-bold text-violet-900">
                      <Shuffle size={14} weight="bold" />
                      คลิกตัวเลขวันที่บนหัวตารางเพื่อเลือกวันที่จะสับเวรใหม่:
                    </span>
                    {selectedRegenDays.length > 0 ? (
                      <span className="px-2 py-0.5 rounded-full bg-violet-600 text-white font-bold text-[11px]">
                        เลือกแล้ว {selectedRegenDays.length} วัน (วันที่{' '}
                        {[...selectedRegenDays].sort((a, b) => a - b).join(', ')})
                      </span>
                    ) : (
                      <span className="text-violet-700">
                        ยังไม่ได้เลือกวัน (วันอื่นที่ไม่ได้เลือกจะถูกล็อกไม่เปลี่ยน)
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={selectedRegenDays.length === 0}
                      onClick={() => {
                        commitRoster(regenerateSelectedDays(roster, selectedRegenDays), true);
                        showToast(
                          `สุ่มสับเวรใหม่เฉพาะวันที่ ${[...selectedRegenDays]
                            .sort((a, b) => a - b)
                            .join(', ')} เรียบร้อยแล้ว (วันอื่นเหมือนเดิม)`
                        );
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-40 text-white font-bold cursor-pointer"
                    >
                      <Shuffle size={13} weight="bold" />
                      สุ่มสับเวรเฉพาะวันที่เลือก
                    </button>
                    {selectedRegenDays.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedRegenDays([])}
                        className="px-2 py-1 rounded-lg bg-white border border-violet-200 text-violet-700 hover:bg-violet-100 font-semibold cursor-pointer"
                      >
                        ล้างที่เลือก
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectDaysMode(false);
                        setSelectedRegenDays([]);
                      }}
                      className="p-1 rounded-lg text-violet-600 hover:bg-violet-200/70 cursor-pointer"
                      title="ปิดโหมดเลือกวัน"
                    >
                      <X size={14} weight="bold" />
                    </button>
                  </div>
                </div>
              )}

              <StatusBanner
                items={validationItems}
                activeHighlightId={highlightState.id}
                onHighlightItem={(id, refs) => setHighlightState({ id, refs })}
                onAutoMarkOt={() => {
                  commitRoster(autoMarkOtCells(roster));
                  showToast('ใส่วงกลม OT ครบตามโควตาแล้ว');
                }}
              />

              {(viewGroup === 'ALL' || viewGroup === 'RN') && (
                <RosterTable
                  roster={roster}
                  group="RN"
                  showRightFormulaBlock={showRightFormulaBlock}
                  selectedRegenDays={selectDaysMode ? selectedRegenDays : []}
                  highlightedRefs={highlightState.refs}
                  onCellClick={handleCellClick}
                  onDayHeaderClick={(d) => {
                    if (selectDaysMode) {
                      setSelectedRegenDays((prev) =>
                        prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]
                      );
                    } else {
                      setEditingDayHeader(d);
                    }
                  }}
                  onUpdateStaffDebt={(sid, field, val) =>
                    commitRoster({
                      ...roster,
                      staff: roster.staff.map((s) => (s.id === sid ? { ...s, [field]: val } : s)),
                    })
                  }
                  onUpdateManualOtSplit={(sid, split) =>
                    commitRoster({
                      ...roster,
                      staff: roster.staff.map((s) =>
                        s.id === sid ? { ...s, manualOtSplit: split } : s
                      ),
                    })
                  }
                  onUpdateCustomRemark={(grp: StaffGroup, text: string) =>
                    commitRoster({
                      ...roster,
                      ...(grp === 'RN' ? { customRemarkRN: text } : { customRemarkNA: text }),
                    })
                  }
                />
              )}

              {(viewGroup === 'ALL' || viewGroup === 'NA') && (
                <RosterTable
                  roster={roster}
                  group="NA"
                  showRightFormulaBlock={showRightFormulaBlock}
                  selectedRegenDays={selectDaysMode ? selectedRegenDays : []}
                  highlightedRefs={highlightState.refs}
                  onCellClick={handleCellClick}
                  onDayHeaderClick={(d) => {
                    if (selectDaysMode) {
                      setSelectedRegenDays((prev) =>
                        prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]
                      );
                    } else {
                      setEditingDayHeader(d);
                    }
                  }}
                  onUpdateStaffDebt={(sid, field, val) =>
                    commitRoster({
                      ...roster,
                      staff: roster.staff.map((s) => (s.id === sid ? { ...s, [field]: val } : s)),
                    })
                  }
                  onUpdateManualOtSplit={(sid, split) =>
                    commitRoster({
                      ...roster,
                      staff: roster.staff.map((s) =>
                        s.id === sid ? { ...s, manualOtSplit: split } : s
                      ),
                    })
                  }
                  onUpdateCustomRemark={(grp: StaffGroup, text: string) =>
                    commitRoster({
                      ...roster,
                      ...(grp === 'RN' ? { customRemarkRN: text } : { customRemarkNA: text }),
                    })
                  }
                />
              )}
            </>
          )}

          {/* TAB 3: Default Pattern Sheet */}
          {activeTab === 'default' && (
            <>
              {(viewGroup === 'ALL' || viewGroup === 'RN') && (
                <RosterTable
                  roster={defaultDreamRoster}
                  group="RN"
                  readOnly
                  showRightFormulaBlock={true}
                  highlightedRefs={[]}
                />
              )}
              {(viewGroup === 'ALL' || viewGroup === 'NA') && (
                <RosterTable
                  roster={defaultDreamRoster}
                  group="NA"
                  readOnly
                  showRightFormulaBlock={true}
                  highlightedRefs={[]}
                />
              )}
            </>
          )}

          {/* TAB 4: Shift Pay Calculation Sheet */}
          {activeTab === 'pay' && (
            <ShiftPayTable
              roster={roster}
              viewGroup={viewGroup}
              rates={payRates}
              showRightFormulaBlock={showRightFormulaBlock}
              onUpdateRates={setPayRates}
              onAutoMarkOt={() => {
                commitRoster(autoMarkOtCells(roster));
                showToast('อัปเดตวงกลม OT ให้ตรงสิทธิ์เรียบร้อยแล้ว');
              }}
              onExportPayExcel={async () => {
                await exportPaySheetToExcel(roster, payRates);
                showToast('ส่งออกไฟล์ Excel ตารางคำนวณค่าเวรเรียบร้อยแล้ว');
              }}
              onCellClick={(staff, day) => setEditingCell({ staffId: staff.id, day })}
              onDayHeaderClick={(d) => setEditingDayHeader(d)}
              onUpdateStaffDebt={(sid, field, val) =>
                commitRoster({
                  ...roster,
                  staff: roster.staff.map((s) => (s.id === sid ? { ...s, [field]: val } : s)),
                })
              }
              onUpdateManualOtSplit={(sid, split) =>
                commitRoster({
                  ...roster,
                  staff: roster.staff.map((s) =>
                    s.id === sid ? { ...s, manualOtSplit: split } : s
                  ),
                })
              }
              onUpdateCustomRemark={(grp: StaffGroup, text: string) =>
                commitRoster({
                  ...roster,
                  ...(grp === 'RN' ? { customRemarkRN: text } : { customRemarkNA: text }),
                })
              }
            />
          )}
        </main>

        {/* Modals & Drawers */}
        {editingStaff && editingCell && (
          <CellEditorModal
            roster={roster}
            staff={editingStaff}
            day={editingCell.day}
            onClose={() => setEditingCell(null)}
            onUpdateCell={handleUpdateCellDirect}
          />
        )}

        {editingDayHeader !== null && (
          <DayHeaderPopover
            roster={roster}
            day={editingDayHeader}
            onClose={() => setEditingDayHeader(null)}
            onSaveHoliday={handleTogglePublicHoliday}
            onToggleExtraClinicThu={handleToggleExtraClinicThu}
            onRegenSingleDay={(d) => {
              commitRoster(regenerateSelectedDays(roster, [d]), true);
              showToast(`สุ่มสับเวรใหม่เฉพาะวันที่ ${d} เรียบร้อยแล้ว (วันอื่นเหมือนเดิม)`);
            }}
          />
        )}

        {settingsOpen.open && (
          <SettingsDrawer
            roster={roster}
            initialTab={settingsOpen.tab}
            onClose={() => setSettingsOpen((prev) => ({ ...prev, open: false }))}
            onSaveStaffAndWard={(
              nextStaff: StaffMember[],
              nextSig: Signatories,
              nextWardName: string,
              nextBedCount: number
            ) => {
              const updated = syncFixedStaffWithHolidays({
                ...roster,
                staff: nextStaff,
                signatories: nextSig,
                wardName: nextWardName,
                bedCount: nextBedCount,
              });
              commitRoster(autoMarkOtCells(updated));
            }}
            onTogglePublicHoliday={handleTogglePublicHoliday}
            onResetDefaultHolidays={handleResetDefaultHolidays}
            onChangeStdWorkDaysOverride={(val) =>
              commitRoster(autoMarkOtCells({ ...roster, standardWorkDaysOverride: val }))
            }
            onUpdateRules={(nextRules: ScheduleRules) =>
              commitRoster(autoMarkOtCells({ ...roster, rules: nextRules }))
            }
          />
        )}

        {changePassOpen && (
          <ChangePasscodeModal
            currentPasscode={passcode}
            onClose={() => setChangePassOpen(false)}
            onPasscodeChanged={(newPass) => {
              onPasscodeUpdated(newPass);
              showToast('เปลี่ยนรหัสผ่านหอผู้ป่วยเรียบร้อยแล้ว');
            }}
          />
        )}

        {/* Toast */}
        {toastMsg && (
          <div className="fixed bottom-4 right-4 z-50 bg-slate-900 text-white px-3.5 py-2 rounded-lg shadow-lg text-xs font-semibold flex items-center gap-2">
            <CheckCircle size={15} weight="fill" className="text-emerald-400" />
            <span>{toastMsg}</span>
          </div>
        )}
      </div>

      {/* Print-Only Official Form */}
      <OfficialPrintView roster={roster} />
    </div>
  );
}

export function App() {
  const [passcode, setPasscode] = useState<string | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const saved = getStoredPasscode();
    if (!saved) {
      setCheckingSession(false);
      return;
    }

    verifyPasscode(saved).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setPasscode(saved);
      } else {
        clearStoredPasscode();
      }
      setCheckingSession(false);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = () => {
    clearStoredPasscode();
    setPasscode(null);
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-2 text-slate-600 text-sm">
        <SpinnerGap size={28} className="animate-spin text-indigo-600" />
        <span className="font-medium">กำลังตรวจสอบสิทธิ์การเข้าใช้งาน...</span>
      </div>
    );
  }

  if (!passcode) {
    return <LoginGate onAuthenticated={(p) => setPasscode(p)} />;
  }

  return (
    <AuthenticatedWorkspace
      passcode={passcode}
      onPasscodeUpdated={(next) => setPasscode(next)}
      onLogout={handleLogout}
    />
  );
}

export default App;
