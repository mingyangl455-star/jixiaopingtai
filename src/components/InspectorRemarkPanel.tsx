import React, {useEffect, useMemo, useState} from 'react';
import type {InspectorTabId} from '../demo/authTypes';
import type {QaInspectorRemarkEntry, QaResult} from '../workbench/types';

export function InspectorRemarkPanel({
  inspectorTab,
  qaInspected,
  inspectorRemarks,
  qaResult,
  qaReason,
  onConfirmAll,
  onSaveAll,
  /** 条目底部「控制中心」横条等窄区域：仅紧凑展示触发按钮 */
  layout = 'default',
}: {
  inspectorTab: InspectorTabId;
  qaInspected: boolean;
  inspectorRemarks?: QaInspectorRemarkEntry[];
  qaResult?: QaResult;
  qaReason?: string;
  onConfirmAll: (remarks: QaInspectorRemarkEntry[]) => void;
  onSaveAll: (remarks: QaInspectorRemarkEntry[]) => void;
  layout?: 'default' | 'controlStrip';
}) {
  const remarks = inspectorRemarks ?? [];
  const count = remarks.length;
  const latest = remarks[remarks.length - 1];

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<QaInspectorRemarkEntry[]>(remarks);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [text, setText] = useState('');

  useEffect(() => {
    setDraft(remarks);
  }, [open, inspectorTab, qaInspected, count]);

  const canEdit = inspectorTab === 'pending_qc' ? !qaInspected : inspectorTab === 'done_qc' ? qaInspected : false;

  const modeLabel = useMemo(() => {
    if (inspectorTab === 'pending_qc') return qaInspected ? '已质检' : '待质检';
    return qaInspected ? '已质检' : '—';
  }, [inspectorTab, qaInspected]);

  const upsert = (entry: QaInspectorRemarkEntry) => {
    setDraft((prev) => {
      const idx = prev.findIndex((x) => x.id === entry.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = entry;
        return next;
      }
      return [...prev, entry];
    });
  };

  const beginAdd = () => {
    const id = `r_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    setEditingId(id);
    setText('');
  };

  const beginEdit = (id: string) => {
    const cur = draft.find((x) => x.id === id);
    if (!cur) return;
    setEditingId(id);
    setText(cur.text);
  };

  const confirmEdit = () => {
    if (!editingId) return;
    const t = text.trim();
    if (!t) return;
    upsert({id: editingId, text: t, at: new Date().toISOString()});
    setEditingId(null);
    setText('');
  };

  const onSaveClick = () => {
    if (!canEdit) return;
    const next = draft.filter((x) => x.text.trim().length > 0);
    if (inspectorTab === 'pending_qc' && !qaInspected) {
      onConfirmAll(next);
    } else {
      onSaveAll(next);
    }
    setOpen(false);
  };

  if (inspectorTab === 'pending_qc' && qaInspected) {
    return <span className="text-[10px] text-gray-400">—</span>;
  }
  if (inspectorTab === 'done_qc' && !qaInspected) {
    return <span className="text-[10px] text-gray-400">—</span>;
  }

  const strip = layout === 'controlStrip';

  return (
    <div className={strip ? 'flex items-center gap-1.5 min-w-0' : 'flex items-center justify-between gap-2'}>
      <button
        type="button"
        className={
          strip
            ? 'text-[10px] font-bold text-blue-600 hover:text-blue-800 underline underline-offset-2 shrink-0'
            : 'text-[11px] font-bold text-blue-600 hover:text-blue-800 underline underline-offset-2'
        }
        onClick={() => setOpen(true)}
      >
        驳回{count > 0 ? `（${count}）` : ''}
      </button>
      {!strip && latest?.text ? (
        <span className="text-[10px] text-gray-500 truncate max-w-[180px]">{latest.text}</span>
      ) : null}
      {strip && latest?.text ? (
        <span className="text-[10px] text-gray-500 truncate min-w-0 max-w-[5.5rem]" title={latest.text}>
          {latest.text}
        </span>
      ) : null}

      {open ? (
        <div
          className="fixed inset-0 z-[220] flex items-center justify-center p-4 bg-black/45"
          role="presentation"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-lg rounded-xl border border-gray-200 bg-white shadow-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-base font-bold text-gray-900">质检备注</div>
                <div className="mt-1 text-xs text-gray-500">
                  当前：{modeLabel}
                  {qaResult === 'unqualified' ? ' · 不合格' : qaResult === 'qualified' ? ' · 合格' : ''}
                </div>
              </div>
              <button
                type="button"
                className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50"
                onClick={() => setOpen(false)}
              >
                关闭
              </button>
            </div>

            {qaResult === 'unqualified' ? (
              <div className="text-[11px] text-amber-800 leading-snug bg-amber-50 border border-amber-100 rounded p-2.5">
                <span className="font-bold">不合格原因：</span>
                {qaReason ? qaReason : '（无文字说明）'}
              </div>
            ) : null}

            <div className="space-y-2">
              {draft.length === 0 ? (
                <div className="text-xs text-gray-400 border border-dashed border-gray-200 rounded-lg p-3">
                  暂无备注。可点击下方「新增备注」添加。
                </div>
              ) : (
                <ul className="space-y-2">
                  {draft.map((r) => (
                    <li key={r.id} className="border border-gray-100 rounded-lg p-3 bg-gray-50/60">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[10px] text-gray-400 font-mono">{r.at}</div>
                          <div className="mt-1 text-sm text-gray-800 whitespace-pre-wrap break-words">{r.text}</div>
                        </div>
                        {canEdit ? (
                          <button
                            type="button"
                            className="shrink-0 px-2 py-1 rounded border border-gray-200 text-[10px] font-bold text-gray-700 hover:bg-white"
                            onClick={() => beginEdit(r.id)}
                          >
                            修改
                          </button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {canEdit ? (
              <div className="border-t border-gray-100 pt-3 space-y-2">
                {editingId ? (
                  <div className="space-y-2">
                    <textarea
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      rows={3}
                      className="w-full text-sm border border-gray-200 rounded-lg p-2 outline-none focus:ring-2 focus:ring-blue-300"
                      placeholder="输入备注内容"
                    />
                    <div className="flex justify-between gap-2">
                      <button
                        type="button"
                        className="px-3 py-2 rounded-lg border border-gray-200 text-sm font-bold text-gray-700 hover:bg-gray-50"
                        onClick={() => {
                          setEditingId(null);
                          setText('');
                        }}
                      >
                        取消编辑
                      </button>
                      <button
                        type="button"
                        className="px-3 py-2 rounded-lg bg-blue-600 text-white text-sm font-bold hover:bg-blue-700"
                        onClick={confirmEdit}
                      >
                        确认该条备注
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="px-3 py-2 rounded-lg border border-gray-200 text-sm font-bold text-gray-700 hover:bg-gray-50 w-fit"
                    onClick={beginAdd}
                  >
                    新增备注
                  </button>
                )}
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                className="px-4 py-2 rounded-lg border border-gray-200 text-sm font-bold text-gray-700 hover:bg-gray-50"
                onClick={() => setOpen(false)}
              >
                返回
              </button>
              {canEdit ? (
                <button
                  type="button"
                  className="px-4 py-2 rounded-lg bg-gray-900 text-white text-sm font-bold hover:bg-gray-800"
                  onClick={onSaveClick}
                >
                  保存备注
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
