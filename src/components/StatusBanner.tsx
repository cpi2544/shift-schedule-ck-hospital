import React, { useState } from 'react';
import {
  CheckCircle,
  WarningCircle,
  Warning,
  Crosshair,
  X,
  Circle,
  CaretDown,
  CaretUp,
} from '@phosphor-icons/react';
import { ValidationCellRef, ValidationItem } from '../types';

interface Props {
  items: ValidationItem[];
  activeHighlightId: string | null;
  onHighlightItem: (id: string | null, refs: ValidationCellRef[]) => void;
  onAutoMarkOt: () => void;
}

/**
 * โชว์เฉพาะเมื่อมีปัญหา (Error / Warning) เท่านั้น
 * กรณีผ่านครบ 100% จะแสดงแค่ปุ่มเขียวเล็กๆ ในแถบเครื่องมือ ไม่กินพื้นที่หน้าจอ
 */
export const StatusBanner: React.FC<Props> = ({
  items,
  activeHighlightId,
  onHighlightItem,
  onAutoMarkOt,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const problemItems = items.filter((i) => i.status !== 'pass');
  if (problemItems.length === 0) return null;

  const hasErrors = problemItems.some((i) => i.status === 'error');

  return (
    <div
      className={`rounded-lg border px-3 py-2 text-xs space-y-1.5 ${
        hasErrors ? 'bg-rose-50 border-rose-200' : 'bg-amber-50 border-amber-200'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-bold">
          {hasErrors ? (
            <WarningCircle size={16} weight="fill" className="text-rose-600" />
          ) : (
            <Warning size={16} weight="fill" className="text-amber-500" />
          )}
          <span className={hasErrors ? 'text-rose-800' : 'text-amber-900'}>
            พบจุดที่ต้องตรวจสอบ {problemItems.length} รายการ
          </span>
        </div>
        {activeHighlightId && (
          <button
            type="button"
            onClick={() => onHighlightItem(null, [])}
            className="text-[11px] font-semibold text-rose-700 hover:underline cursor-pointer"
          >
            ล้างกรอบชี้จุด
          </button>
        )}
      </div>

      <div className="space-y-1">
        {problemItems.map((item) => {
          const isHighlighted = activeHighlightId === item.id;
          const isExpanded = expandedId === item.id;
          return (
            <div
              key={item.id}
              className="bg-white rounded-md border border-slate-200 px-2.5 py-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      item.status === 'error'
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {item.code}
                  </span>
                  <span className="font-medium text-slate-800">{item.summary}</span>
                  {item.details.length === 1 && (
                    <span className="text-slate-500 hidden md:inline">— {item.details[0]}</span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {item.id === 'ot_quota_check' && (
                    <button
                      type="button"
                      onClick={onAutoMarkOt}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      <Circle size={12} weight="bold" />
                      วงกลม OT ใหม่
                    </button>
                  )}
                  {item.refs.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onHighlightItem(
                          isHighlighted ? null : item.id,
                          isHighlighted ? [] : item.refs
                        )
                      }
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border cursor-pointer ${
                        isHighlighted
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-slate-50 text-rose-700 border-rose-200 hover:bg-rose-50'
                      }`}
                    >
                      <Crosshair size={12} weight="bold" />
                      ชี้จุด
                    </button>
                  )}
                  {item.details.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] cursor-pointer"
                    >
                      {isExpanded ? <CaretUp size={12} /> : <CaretDown size={12} />}
                    </button>
                  )}
                </div>
              </div>

              {isExpanded && (
                <ul className="mt-1.5 pt-1.5 border-t border-slate-100 text-[11px] text-slate-600 list-disc pl-4 space-y-0.5 max-h-32 overflow-y-auto">
                  {item.details.map((d, idx) => (
                    <li key={idx}>{d}</li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const CompactPassPill: React.FC<{
  items: ValidationItem[];
}> = ({ items }) => {
  const [open, setOpen] = useState(false);
  const problemCount = items.filter((i) => i.status !== 'pass').length;
  if (problemCount > 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold cursor-pointer"
      >
        <CheckCircle size={14} weight="fill" className="text-emerald-600" />
        ผ่านครบทุกเงื่อนไข
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 flex items-center justify-center p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 bg-slate-50 border-b border-slate-200">
              <span className="text-xs font-bold text-slate-800">
                ตรวจสอบผ่านครบทั้งหมด ({items.length} ข้อ)
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X size={15} weight="bold" />
              </button>
            </div>
            <div className="p-3 space-y-1.5 text-xs max-h-[65vh] overflow-y-auto">
              {items.map((it) => (
                <div key={it.id} className="flex items-center gap-2 text-slate-700">
                  <CheckCircle size={15} weight="fill" className="text-emerald-600 shrink-0" />
                  <span>{it.title}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
