import React, {useState} from 'react';
import {Eye, Search, Trash2, EyeOff, UserPlus, UserCheck} from 'lucide-react';
import type {InspectorTabId} from '../demo/authTypes';
import type {AvatarItem, DisposalAction, QaInspectorRemarkEntry, QaResult} from '../workbench/types';
import {InspectorRemarkPanel} from './InspectorRemarkPanel';

function disposalLabel(a: DisposalAction) {
  switch (a) {
    case 'hide':
      return 'Mg Hide';
    case 'fol':
      return 'Mg Fol';
    case 'fol2':
      return 'Mg Fol2';
    case 'trash':
      return 'Mg Deleted';
  }
}

function InlineAct({
  label,
  icon,
  onClick,
}: {
  label?: string;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 hover:bg-blue-500 hover:text-white transition-colors text-[10px] border border-gray-200"
    >
      {icon}
      {label && <span>{label}</span>}
    </button>
  );
}

export function AvatarReviewCard({
  item,
  mode,
  pendingDraft,
  onSelectDisposal,
  onClearDisposal,
  showQaPanel,
  onQa,
  inspectorTab,
  onInspectorRemarksConfirm,
  onInspectorRemarksSave,
}: {
  item: AvatarItem;
  mode: 'pending' | 'readonly';
  /** 仅待审分页使用 */
  pendingDraft?: DisposalAction;
  onSelectDisposal: (a: DisposalAction) => void;
  onClearDisposal: () => void;
  showQaPanel: boolean;
  onQa: (r: QaResult, reason?: string | undefined) => void;
  inspectorTab?: InspectorTabId;
  onInspectorRemarksConfirm?: (remarks: QaInspectorRemarkEntry[]) => void;
  onInspectorRemarksSave?: (remarks: QaInspectorRemarkEntry[]) => void;
}) {
  const [showUnq, setShowUnq] = useState(false);
  const [reason, setReason] = useState('');
  const reviewed = item.queueStatus === 'reviewed';
  const showChip = mode === 'pending' ? Boolean(pendingDraft) : item.reviewClass === 'problem' && item.disposalAtReview;

  const border =
    mode === 'pending' && pendingDraft
      ? 'border-orange-200 ring-1 ring-orange-50'
      : reviewed && item.reviewClass === 'clean'
        ? 'border-green-200 ring-1 ring-green-50'
        : reviewed && item.reviewClass === 'problem'
          ? 'border-amber-200 ring-1 ring-amber-50'
          : 'border-gray-200';

  return (
    <div className={`bg-white rounded border shadow-sm overflow-hidden flex flex-col text-[12px] ${border}`}>
      <div className="p-2 border-b border-gray-100 flex items-center gap-2 bg-white">
        <input type="checkbox" className="rounded border-gray-300" readOnly aria-label="select" />
        <button type="button" className="p-0.5 text-gray-400 hover:text-blue-600" title="放大">
          <Search className="w-3.5 h-3.5" />
        </button>
        <span className="text-[10px] text-gray-400 ml-auto">JID {item.jid}</span>
      </div>
      <div className="p-2 flex gap-2 flex-1 min-h-[120px]">
        <div className="w-[88px] h-[88px] shrink-0 bg-gray-100 rounded overflow-hidden border border-gray-100">
          <img src={item.avatarUrl} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
        </div>
        <div className="flex-1 min-w-0 space-y-0.5">
          {item.systemNote ? (
            <div className="text-[10px] text-red-600 font-medium leading-tight">{item.systemNote}</div>
          ) : null}
          <div className="text-gray-800">
            {item.gender === 'female' ? '女' : '男'} : {item.age} {item.os}
          </div>
          <div className="text-blue-600 truncate">ID: {item.userId}</div>
          <div className="text-gray-500 text-[11px]">{item.timeLabel}</div>
          <div className="text-gray-600 text-[11px] leading-snug">{item.languages}</div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 pt-1 text-blue-600 text-[11px]">
            {inspectorTab && reviewed ? (
              <InspectorRemarkPanel
                layout="controlStrip"
                inspectorTab={inspectorTab}
                qaInspected={item.qaInspected}
                inspectorRemarks={item.qaInspectorRemarks}
                qaResult={item.qaResult}
                qaReason={item.qaReason}
                onConfirmAll={onInspectorRemarksConfirm ?? (() => {})}
                onSaveAll={onInspectorRemarksSave ?? (() => {})}
              />
            ) : null}
            <button type="button" className="hover:underline">
              好友信息
            </button>
            <button type="button" className="hover:underline">
              控制中心
            </button>
          </div>
        </div>
      </div>
      {reviewed ? (
        <div className="px-2 py-1 border-t border-gray-50 flex flex-wrap gap-1 items-center text-[10px]">
          <span
            className={`px-1.5 py-0.5 rounded font-bold ${
              item.reviewClass === 'problem' ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'
            }`}
          >
            {item.reviewClass === 'problem' ? '有问题' : '无问题'}
          </span>
          {item.reviewClass === 'problem' && item.disposalAtReview ? (
            <span className="text-gray-600">处置: {disposalLabel(item.disposalAtReview)}</span>
          ) : null}
        </div>
      ) : null}
      {showQaPanel && reviewed && !item.qaInspected ? (
        <div className="px-2 py-2 border-t border-dashed border-gray-200 bg-gray-50/50 space-y-2">
          <div className="text-[10px] font-bold text-gray-500">模拟质检</div>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => onQa('qualified')}
              className="flex-1 py-1 rounded bg-white border border-gray-200 text-[10px] font-bold text-gray-700 hover:bg-green-50 hover:border-green-200"
            >
              合格
            </button>
            <button
              type="button"
              onClick={() => setShowUnq(true)}
              className="flex-1 py-1 rounded bg-white border border-gray-200 text-[10px] font-bold text-gray-700 hover:bg-red-50 hover:border-red-200"
            >
              不合格
            </button>
          </div>
          {showUnq ? (
            <div className="space-y-1">
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="备注原因..."
                rows={2}
                className="w-full text-[11px] p-1.5 border border-gray-200 rounded"
              />
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => {
                    if (reason.trim()) {
                      onQa('unqualified', reason.trim());
                      setShowUnq(false);
                      setReason('');
                    }
                  }}
                  className="flex-1 py-1 bg-red-500 text-white rounded text-[10px] font-bold"
                >
                  确认
                </button>
                <button
                  type="button"
                  onClick={() => setShowUnq(false)}
                  className="px-2 py-1 bg-gray-100 text-gray-600 rounded text-[10px]"
                >
                  取消
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      {showQaPanel && item.qaInspected ? (
        <div className="px-2 py-1 border-t border-gray-50 text-[10px] text-gray-600 space-y-0.5">
          {item.qaResult ? (
            <div>
              质检：{item.qaResult === 'qualified' ? '合格' : '不合格'}
              {item.qaReason ? `（${item.qaReason}）` : ''}
            </div>
          ) : null}
          {item.qaInspectorRemarks && item.qaInspectorRemarks.length > 0 ? (
            <div>质检备注（{item.qaInspectorRemarks.length}）：{item.qaInspectorRemarks[item.qaInspectorRemarks.length - 1].text}</div>
          ) : null}
        </div>
      ) : null}
      {mode === 'pending' ? (
        <div className="px-2 py-2 border-t border-gray-100 flex flex-wrap items-center gap-1 bg-gray-50/40">
          {showChip && pendingDraft ? (
            <button
              type="button"
              onClick={onClearDisposal}
              className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border bg-orange-500 text-white border-orange-600"
            >
              {disposalLabel(pendingDraft)}
            </button>
          ) : null}
          <div className="flex flex-wrap gap-1">
            <InlineAct icon={<Trash2 className="w-3 h-3" />} onClick={() => onSelectDisposal('trash')} />
            <InlineAct label="hide" icon={<EyeOff className="w-3 h-3" />} onClick={() => onSelectDisposal('hide')} />
            <InlineAct label="fol" icon={<UserPlus className="w-3 h-3" />} onClick={() => onSelectDisposal('fol')} />
            <InlineAct label="fol2" icon={<UserCheck className="w-3 h-3" />} onClick={() => onSelectDisposal('fol2')} />
          </div>
        </div>
      ) : null}
      {mode === 'readonly' ? (
        <div className="px-2 py-1.5 border-t border-gray-100 text-[10px] text-gray-400 flex items-center gap-1">
          <Eye className="w-3 h-3" />
          只读
        </div>
      ) : null}
    </div>
  );
}
