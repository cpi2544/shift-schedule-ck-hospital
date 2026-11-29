import React from 'react';
import {
  ArrowCounterClockwise,
  Circle,
  CurrencyCircleDollar,
  FileXls,
  WarningCircle,
} from '@phosphor-icons/react';
import { MonthRoster, StaffGroup, StaffMember } from '../types';
import { THAI_MONTHS } from '../constants/thaiCalendar';
import {
  calculateGroupPay,
  DEFAULT_PAY_RATES,
  GroupPayRates,
  PayRatesConfig,
} from '../utils/payCalculator';
import { RosterTable } from './RosterTable';

interface Props {
  roster: MonthRoster;
  viewGroup: 'ALL' | StaffGroup;
  rates: PayRatesConfig;
  showRightFormulaBlock: boolean;
  onUpdateRates: (next: PayRatesConfig) => void;
  onAutoMarkOt: () => void;
  onExportPayExcel: () => void;
  onCellClick?: (staff: StaffMember, day: number) => void;
  onDayHeaderClick?: (day: number) => void;
  onUpdateStaffDebt?: (staffId: string, field: 'wardDebt' | 'debtWard', val: number) => void;
  onUpdateManualOtSplit?: (
    staffId: string,
    split: { m: number; n: number; a: number } | null
  ) => void;
  onUpdateCustomRemark?: (group: StaffGroup, text: string) => void;
}

function fmtMoney(n: number): string {
  return n.toLocaleString('th-TH');
}

export const ShiftPayTable: React.FC<Props> = ({
  roster,
  viewGroup,
  rates,
  showRightFormulaBlock,
  onUpdateRates,
  onAutoMarkOt,
  onExportPayExcel,
  onCellClick,
  onDayHeaderClick,
  onUpdateStaffDebt,
  onUpdateManualOtSplit,
  onUpdateCustomRemark,
}) => {
  const rnPay = calculateGroupPay(roster, 'RN', rates);
  const naPay = calculateGroupPay(roster, 'NA', rates);

  const totalMismatch =
    (viewGroup === 'ALL' || viewGroup === 'RN' ? rnPay.mismatchCount : 0) +
    (viewGroup === 'ALL' || viewGroup === 'NA' ? naPay.mismatchCount : 0);

  const combinedNormal =
    (viewGroup === 'ALL' || viewGroup === 'RN' ? rnPay.totalNormalPay : 0) +
    (viewGroup === 'ALL' || viewGroup === 'NA' ? naPay.totalNormalPay : 0);
  const combinedOt =
    (viewGroup === 'ALL' || viewGroup === 'RN' ? rnPay.totalOtPay : 0) +
    (viewGroup === 'ALL' || viewGroup === 'NA' ? naPay.totalOtPay : 0);
  const combinedGrand = combinedNormal + combinedOt;

  const isRatesModified =
    rates.RN.morningNormal !== DEFAULT_PAY_RATES.RN.morningNormal ||
    rates.RN.bdNormal !== DEFAULT_PAY_RATES.RN.bdNormal ||
    rates.RN.otRate !== DEFAULT_PAY_RATES.RN.otRate ||
    rates.NA.morningNormal !== DEFAULT_PAY_RATES.NA.morningNormal ||
    rates.NA.bdNormal !== DEFAULT_PAY_RATES.NA.bdNormal ||
    rates.NA.otRate !== DEFAULT_PAY_RATES.NA.otRate;

  const updateGroupRate = (
    group: StaffGroup,
    field: keyof GroupPayRates,
    val: number
  ) => {
    onUpdateRates({
      ...rates,
      [group]: {
        ...rates[group],
        [field]: Math.max(0, val),
      },
    });
  };

  return (
    <div className="space-y-3">
      {/* Compact Rate & Summary Bar */}
      <div className="bg-white/95 backdrop-blur border border-slate-200/90 rounded-2xl p-3 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-2xs">
              <CurrencyCircleDollar size={18} weight="duotone" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                ตารางคำนวณค่าเวรประจำเดือน {THAI_MONTHS[roster.month - 1]} พ.ศ. {roster.yearBE}
              </h2>
              <p className="text-[11px] text-slate-500">
                รูปแบบเหมือนตารางเวรหน้า 2 พร้อมเพิ่ม 3 ช่องท้ายตาราง:{' '}
                <strong>ค่าเวรปกติ</strong> • <strong>ค่า OT</strong> •{' '}
                <strong>รวมค่าเวร</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {isRatesModified && (
              <button
                type="button"
                onClick={() => onUpdateRates(DEFAULT_PAY_RATES)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                title="คืนค่าเรทเริ่มต้น (พยบ 0/360/660, ผู้ช่วย 0/120/330)"
              >
                <ArrowCounterClockwise size={14} weight="bold" />
                คืนเรทเริ่มต้น
              </button>
            )}

            <button
              type="button"
              onClick={onExportPayExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold shadow-xs cursor-pointer"
            >
              <FileXls size={15} weight="duotone" />
              ส่งออก Excel ค่าเวร
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 text-xs">
          {/* RN Rates */}
          <div className="lg:col-span-4 bg-sky-50/70 border border-sky-200/80 rounded-xl p-2 space-y-1">
            <div className="font-bold text-sky-950 flex items-center justify-between">
              <span>เรท พยบ (พยาบาล)</span>
              <span className="text-[10px] font-semibold text-sky-700">บาท / เวร</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <label className="bg-white border border-sky-200 rounded-lg px-2 py-1 flex flex-col">
                <span className="text-[10px] text-slate-500">ช ปกติ</span>
                <input
                  type="number"
                  min={0}
                  value={rates.RN.morningNormal}
                  onChange={(e) =>
                    updateGroupRate('RN', 'morningNormal', parseInt(e.target.value, 10) || 0)
                  }
                  className="font-bold text-slate-800 text-xs focus:outline-none w-full"
                />
              </label>
              <label className="bg-white border border-sky-200 rounded-lg px-2 py-1 flex flex-col">
                <span className="text-[10px] text-sky-700">บ/ด ปกติ</span>
                <input
                  type="number"
                  min={0}
                  value={rates.RN.bdNormal}
                  onChange={(e) =>
                    updateGroupRate('RN', 'bdNormal', parseInt(e.target.value, 10) || 0)
                  }
                  className="font-bold text-sky-900 text-xs focus:outline-none w-full"
                />
              </label>
              <label className="bg-white border border-amber-300 rounded-lg px-2 py-1 flex flex-col">
                <span className="text-[10px] text-amber-700">เวร OT</span>
                <input
                  type="number"
                  min={0}
                  value={rates.RN.otRate}
                  onChange={(e) =>
                    updateGroupRate('RN', 'otRate', parseInt(e.target.value, 10) || 0)
                  }
                  className="font-bold text-amber-900 text-xs focus:outline-none w-full"
                />
              </label>
            </div>
          </div>

          {/* NA Rates */}
          <div className="lg:col-span-4 bg-teal-50/70 border border-teal-200/80 rounded-xl p-2 space-y-1">
            <div className="font-bold text-teal-950 flex items-center justify-between">
              <span>เรท ผู้ช่วย (ผู้ช่วยเหลือคนไข้)</span>
              <span className="text-[10px] font-semibold text-teal-700">บาท / เวร</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <label className="bg-white border border-teal-200 rounded-lg px-2 py-1 flex flex-col">
                <span className="text-[10px] text-slate-500">ช ปกติ</span>
                <input
                  type="number"
                  min={0}
                  value={rates.NA.morningNormal}
                  onChange={(e) =>
                    updateGroupRate('NA', 'morningNormal', parseInt(e.target.value, 10) || 0)
                  }
                  className="font-bold text-slate-800 text-xs focus:outline-none w-full"
                />
              </label>
              <label className="bg-white border border-teal-200 rounded-lg px-2 py-1 flex flex-col">
                <span className="text-[10px] text-teal-700">บ/ด ปกติ</span>
                <input
                  type="number"
                  min={0}
                  value={rates.NA.bdNormal}
                  onChange={(e) =>
                    updateGroupRate('NA', 'bdNormal', parseInt(e.target.value, 10) || 0)
                  }
                  className="font-bold text-teal-900 text-xs focus:outline-none w-full"
                />
              </label>
              <label className="bg-white border border-amber-300 rounded-lg px-2 py-1 flex flex-col">
                <span className="text-[10px] text-amber-700">เวร OT</span>
                <input
                  type="number"
                  min={0}
                  value={rates.NA.otRate}
                  onChange={(e) =>
                    updateGroupRate('NA', 'otRate', parseInt(e.target.value, 10) || 0)
                  }
                  className="font-bold text-amber-900 text-xs focus:outline-none w-full"
                />
              </label>
            </div>
          </div>

          {/* Combined Totals */}
          <div className="lg:col-span-4 grid grid-cols-3 gap-2">
            <div className="bg-sky-50 border border-sky-200 rounded-xl p-2 flex flex-col justify-center">
              <span className="text-[10px] font-semibold text-sky-700">รวมค่าเวรปกติ</span>
              <span className="text-base font-extrabold text-sky-950 tabular-nums mt-0.5">
                {fmtMoney(combinedNormal)}
              </span>
              <span className="text-[10px] text-sky-600">บาท</span>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-2 flex flex-col justify-center">
              <span className="text-[10px] font-semibold text-amber-700">รวมค่า OT</span>
              <span className="text-base font-extrabold text-amber-950 tabular-nums mt-0.5">
                {fmtMoney(combinedOt)}
              </span>
              <span className="text-[10px] text-amber-600">บาท</span>
            </div>
            <div className="bg-emerald-700 text-white rounded-xl p-2 flex flex-col justify-center">
              <span className="text-[10px] font-semibold text-emerald-100">รวมค่าเวรทั้งหมด</span>
              <span className="text-base font-extrabold tabular-nums mt-0.5">
                {fmtMoney(combinedGrand)}
              </span>
              <span className="text-[10px] text-emerald-200">บาท</span>
            </div>
          </div>
        </div>

        {/* Mismatch Warning Banner */}
        {totalMismatch > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-xs text-amber-900">
            <div className="flex items-center gap-1.5">
              <WarningCircle size={15} weight="fill" className="text-amber-600 shrink-0" />
              <span>
                มีบุคลากร <strong>{totalMismatch} คน</strong> ที่จำนวนวงกลม OT ในตารางยังไม่ตรงกับสิทธิ์ OT ปัจจุบัน
              </span>
            </div>
            <button
              type="button"
              onClick={onAutoMarkOt}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer shrink-0"
            >
              <Circle size={13} weight="bold" />
              วงกลม OT อัตโนมัติให้ตรงสิทธิ์
            </button>
          </div>
        )}
      </div>

      {/* Exact Tab 2 RosterTable Layout + 3 Pay Columns at the Very End */}
      {(viewGroup === 'ALL' || viewGroup === 'RN') && (
        <RosterTable
          roster={roster}
          group="RN"
          showRightFormulaBlock={showRightFormulaBlock}
          showPayColumns
          payRates={rates}
          highlightedRefs={[]}
          onCellClick={onCellClick}
          onDayHeaderClick={onDayHeaderClick}
          onUpdateStaffDebt={onUpdateStaffDebt}
          onUpdateManualOtSplit={onUpdateManualOtSplit}
          onUpdateCustomRemark={onUpdateCustomRemark}
        />
      )}

      {(viewGroup === 'ALL' || viewGroup === 'NA') && (
        <RosterTable
          roster={roster}
          group="NA"
          showRightFormulaBlock={showRightFormulaBlock}
          showPayColumns
          payRates={rates}
          highlightedRefs={[]}
          onCellClick={onCellClick}
          onDayHeaderClick={onDayHeaderClick}
          onUpdateStaffDebt={onUpdateStaffDebt}
          onUpdateManualOtSplit={onUpdateManualOtSplit}
          onUpdateCustomRemark={onUpdateCustomRemark}
        />
      )}
    </div>
  );
};
