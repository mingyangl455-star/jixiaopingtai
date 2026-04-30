import React, {useEffect, useMemo, useState} from 'react';
import {CalendarRange, X} from 'lucide-react';

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

function toDayString(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseDay(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function monthMatrix(year: number, month0: number): ({day: number; inMonth: boolean; date: Date} | null)[] {
  const first = new Date(year, month0, 1);
  const startPad = first.getDay();
  const dim = new Date(year, month0 + 1, 0).getDate();
  const cells: ({day: number; inMonth: boolean; date: Date} | null)[] = [];
  for (let i = 0; i < startPad; i++) cells.push(null);
  for (let d = 1; d <= dim; d++) {
    cells.push({day: d, inMonth: true, date: new Date(year, month0, d)});
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export type DayRange = {start: string; end: string};

export function DayRangeFilter({
  value,
  onChange,
}: {
  value: DayRange | null;
  onChange: (next: DayRange | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(() => {
    const base = value ? parseDay(value.start) : new Date();
    return {y: base.getFullYear(), m: base.getMonth()};
  });
  const [draft, setDraft] = useState<null | {a: string; b?: string}>(null);

  useEffect(() => {
    if (!open) return;
    const base = value ? parseDay(value.start) : new Date();
    setCursor({y: base.getFullYear(), m: base.getMonth()});
    setDraft(value ? {a: value.start, b: value.end} : null);
  }, [open, value]);

  const matrix = useMemo(() => monthMatrix(cursor.y, cursor.m), [cursor.y, cursor.m]);

  const label = useMemo(() => {
    if (!value) return '按天';
    if (value.start === value.end) return value.start;
    return `${value.start} ~ ${value.end}`;
  }, [value]);

  const rangeSpan = (d1: string, d2: string): {lo: string; hi: string} =>
    d1 <= d2 ? {lo: d1, hi: d2} : {lo: d2, hi: d1};

  const onPickDay = (iso: string) => {
    setDraft((prev) => {
      if (!prev || (prev.a && prev.b)) return {a: iso};
      if (!prev.b) return {...prev, b: iso};
      return {a: iso};
    });
  };

  const previewRange = useMemo(() => {
    if (!draft?.b) return draft?.a ? {lo: draft.a, hi: draft.a} : null;
    return rangeSpan(draft.a, draft.b);
  }, [draft]);

  const apply = () => {
    if (!draft?.a) {
      setOpen(false);
      return;
    }
    const lo = draft.b ? rangeSpan(draft.a, draft.b).lo : draft.a;
    const hi = draft.b ? rangeSpan(draft.a, draft.b).hi : draft.a;
    onChange({start: lo, end: hi});
    setOpen(false);
  };

  const clear = () => {
    onChange(null);
    setDraft(null);
    setOpen(false);
  };

  const monthTitle = `${cursor.y}年${pad2(cursor.m + 1)}月`;

  return (
    <div className="relative">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
            value ? 'bg-blue-50 border-blue-200 text-blue-800' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
          }`}
        >
          <CalendarRange className="w-4 h-4 shrink-0" />
          <span className="max-w-[200px] truncate">{label}</span>
        </button>
        {value ? (
          <button
            type="button"
            onClick={clear}
            className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50"
            title="清除日期筛选"
            aria-label="清除日期筛选"
          >
            <X className="w-4 h-4" />
          </button>
        ) : null}
      </div>

      {open ? (
        <>
          <button type="button" className="fixed inset-0 z-[60] cursor-default" aria-label="关闭" onClick={() => setOpen(false)} />
          <div
            className="absolute right-0 top-full mt-2 z-[70] w-[min(100vw-2rem,320px)] bg-white border border-gray-200 rounded-xl shadow-xl p-3"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="选择日期范围"
          >
            <div className="flex items-center justify-between mb-2">
              <button
                type="button"
                className="px-2 py-1 text-xs font-bold text-gray-600 rounded hover:bg-gray-100"
                onClick={() =>
                  setCursor((c) => {
                    const nm = c.m - 1;
                    return nm < 0 ? {y: c.y - 1, m: 11} : {y: c.y, m: nm};
                  })
                }
              >
                ‹
              </button>
              <span className="text-sm font-bold text-gray-900">{monthTitle}</span>
              <button
                type="button"
                className="px-2 py-1 text-xs font-bold text-gray-600 rounded hover:bg-gray-100"
                onClick={() =>
                  setCursor((c) => {
                    const nm = c.m + 1;
                    return nm > 11 ? {y: c.y + 1, m: 0} : {y: c.y, m: nm};
                  })
                }
              >
                ›
              </button>
            </div>
            <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-bold text-gray-400 mb-1">
              {['日', '一', '二', '三', '四', '五', '六'].map((w) => (
                <div key={w}>{w}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-0.5">
              {matrix.map((cell, i) => {
                if (!cell) return <div key={`e-${i}`} className="h-8" />;
                const iso = toDayString(cell.date);
                const inSel =
                  previewRange && iso >= previewRange.lo && iso <= previewRange.hi && cell.inMonth;
                const isEnd = draft?.a === iso || draft?.b === iso;
                return (
                  <button
                    key={iso}
                    type="button"
                    disabled={!cell.inMonth}
                    onClick={() => onPickDay(iso)}
                    className={`h-8 rounded-md text-xs font-bold transition-colors ${
                      !cell.inMonth
                        ? 'text-transparent'
                        : inSel
                          ? 'bg-blue-600 text-white'
                          : isEnd
                            ? 'bg-blue-100 text-blue-900'
                            : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] text-gray-500 mt-2">
              先点起始日，再点结束日；单日可点同两次或只点一次后点确定。
            </p>
            <div className="flex gap-2 mt-3 justify-end">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-3 py-1.5 text-xs font-bold rounded-lg border border-gray-200 text-gray-600"
              >
                取消
              </button>
              <button
                type="button"
                onClick={apply}
                className="px-3 py-1.5 text-xs font-bold rounded-lg bg-blue-600 text-white"
              >
                确定
              </button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
