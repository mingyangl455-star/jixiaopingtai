import React, {useState} from 'react';
import type {InspectorTabId} from '../demo/authTypes';
import type {DeviceMultiUserRow, DisposalAction, QaInspectorRemarkEntry, QaResult} from '../workbench/types';
import {DisposalActions, disposalLabel} from './DisposalActions';
import {InspectorRemarkPanel} from './InspectorRemarkPanel';

function QaBlock({
  row,
  onQa,
}: {
  row: DeviceMultiUserRow;
  onQa: (id: string, r: QaResult, reason?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');

  if (row.qaInspected) {
    return (
      <span className="text-[10px] text-gray-600">
        {row.qaResult === 'qualified' ? '合格' : '不合格'}
        {row.qaReason ? `（${row.qaReason}）` : ''}
      </span>
    );
  }

  return (
    <div className="flex flex-col gap-1 min-w-[128px]">
      <div className="flex gap-1">
        <button
          type="button"
          className="flex-1 py-0.5 text-[10px] font-bold border rounded bg-white hover:bg-green-50"
          onClick={() => onQa(row.id, 'qualified')}
        >
          合格
        </button>
        {!open ? (
          <button
            type="button"
            className="flex-1 py-0.5 text-[10px] font-bold border rounded bg-white hover:bg-red-50 text-red-600"
            onClick={() => setOpen(true)}
          >
            不合格
          </button>
        ) : null}
      </div>
      {open ? (
        <div className="space-y-1">
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            className="w-full text-[10px] border rounded p-1"
            placeholder="备注"
          />
          <div className="flex gap-1">
            <button
              type="button"
              className="flex-1 py-0.5 bg-red-500 text-white rounded text-[10px] font-bold"
              onClick={() => {
                if (reason.trim()) {
                  onQa(row.id, 'unqualified', reason.trim());
                  setOpen(false);
                  setReason('');
                }
              }}
            >
              确认
            </button>
            <button type="button" className="px-1 py-0.5 text-[10px] bg-gray-100 rounded" onClick={() => setOpen(false)}>
              取消
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function DeviceMultiUserTable({
  rows,
  pendingMode,
  draft,
  onSelectDisposal,
  onClearDisposal,
  qaColumn,
  onQa,
  inspectorTab,
  onInspectorRemarksConfirm,
  onInspectorRemarksSave,
}: {
  rows: DeviceMultiUserRow[];
  pendingMode: boolean;
  draft: Record<string, DisposalAction>;
  onSelectDisposal: (id: string, a: DisposalAction) => void;
  onClearDisposal: (id: string) => void;
  qaColumn: 'none' | 'moderator' | 'inspector';
  onQa: (id: string, r: QaResult, reason?: string) => void;
  inspectorTab?: InspectorTabId;
  onInspectorRemarksConfirm?: (id: string, remarks: QaInspectorRemarkEntry[]) => void;
  onInspectorRemarksSave?: (id: string, remarks: QaInspectorRemarkEntry[]) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
      <table className="w-full text-left text-[11px] text-gray-800 min-w-[980px]">
        <thead className="bg-gray-50 border-b border-gray-200 text-[10px] font-bold text-gray-500">
          <tr>
            <th className="p-2 w-8">
              <input type="checkbox" className="rounded border-gray-300" readOnly aria-label="选择" />
            </th>
            {qaColumn === 'inspector' && inspectorTab ? (
              <th className="p-2 w-[6.5rem] shrink-0">驳回</th>
            ) : null}
            <th className="p-2 w-11">头像</th>
            <th className="p-2 w-28">设备 / JID</th>
            <th className="p-2 min-w-[120px]">信息1</th>
            <th className="p-2 min-w-[150px]">用户摘要</th>
            <th className="p-2 min-w-[130px]">位置信息</th>
            <th className="p-2 min-w-[110px]">母语 / 学习</th>
            <th className="p-2 w-24">时间</th>
            <th className="p-2 min-w-[170px]">Os</th>
            {pendingMode ? <th className="p-2 w-36">处置</th> : null}
            {!pendingMode ? <th className="p-2 w-28">审核结果</th> : null}
            {qaColumn === 'moderator' ? <th className="p-2 w-40">模拟质检</th> : null}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((row) => (
            <tr key={row.id} className="hover:bg-gray-50/80 align-top">
              <td className="p-2">
                <input type="checkbox" className="rounded border-gray-300" readOnly />
              </td>
              {qaColumn === 'inspector' && inspectorTab ? (
                <td className="p-2 align-middle">
                  <InspectorRemarkPanel
                    layout="controlStrip"
                    inspectorTab={inspectorTab}
                    qaInspected={row.qaInspected}
                    inspectorRemarks={row.qaInspectorRemarks}
                    qaResult={row.qaResult}
                    qaReason={row.qaReason}
                    onConfirmAll={(remarks) => onInspectorRemarksConfirm?.(row.id, remarks)}
                    onSaveAll={(remarks) => onInspectorRemarksSave?.(row.id, remarks)}
                  />
                </td>
              ) : null}
              <td className="p-2">
                <img src={row.avatarUrl} alt="" className="w-9 h-9 rounded object-cover border border-gray-100" referrerPolicy="no-referrer" />
              </td>
              <td className="p-2 font-mono text-[10px] leading-tight">
                <div className="text-blue-600">DID {row.deviceId}</div>
                <div className="text-gray-500">JID {row.userJid}</div>
              </td>
              <td className="p-2">{row.info1}</td>
              <td className="p-2 leading-snug">{row.userSummary}</td>
              <td className="p-2 leading-snug">
                {row.mismatchHint ? <div className="text-red-600 font-medium mb-0.5">{row.mismatchHint}</div> : null}
                <div className="text-gray-700">{row.locationLine}</div>
              </td>
              <td className="p-2 text-gray-700">{row.langLine}</td>
              <td className="p-2 text-gray-500 whitespace-nowrap">{row.timeLabel}</td>
              <td className="p-2">
                <div className="text-red-600 font-bold text-[10px] mb-0.5">{row.osHeader}</div>
                <div className="text-gray-600 leading-snug">{row.osDetail}</div>
              </td>
              {pendingMode ? (
                <td className="p-2">
                  <DisposalActions
                    selected={draft[row.id]}
                    onSelect={(a) => onSelectDisposal(row.id, a)}
                    onClear={() => onClearDisposal(row.id)}
                    compact
                  />
                </td>
              ) : null}
              {!pendingMode ? (
                <td className="p-2">
                  <span
                    className={`inline-block px-1.5 py-0.5 rounded font-bold text-[10px] ${
                      row.reviewClass === 'problem' ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    {row.reviewClass === 'problem' ? '有问题' : '无问题'}
                  </span>
                  {row.disposalAtReview ? (
                    <div className="text-[10px] text-gray-600 mt-0.5">处置 {disposalLabel(row.disposalAtReview)}</div>
                  ) : null}
                </td>
              ) : null}
              {qaColumn === 'moderator' ? (
                <td className="p-2">
                  <QaBlock row={row} onQa={onQa} />
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
