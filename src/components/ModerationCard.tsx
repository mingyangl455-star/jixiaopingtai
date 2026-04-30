import React from 'react';
import {
  ChevronRight,
  Eye,
  EyeOff,
  Trash2,
  UserPlus,
  UserCheck,
  CheckCircle2,
  Circle,
} from 'lucide-react';
import type {DisposalAction, QaInspectorRemarkEntry} from '../workbench/types';
import type {LegacyPostShape} from '../adapters/flowPostAdapter';
import type {InspectorTabId} from '../demo/authTypes';
import {InspectorRemarkPanel} from './InspectorRemarkPanel';

export function ModerationCard({
  post,
  view,
  onToggleStatus,
  onAction,
  onReset,
  onConfirmAndEdit,
  inspectorTab,
  onInspectorRemarksConfirm,
  onInspectorRemarksSave,
  suppressAuditToggle,
  readOnlyFooter,
}: {
  post: LegacyPostShape;
  view: 'moderator' | 'inspector';
  onToggleStatus: () => void;
  onAction: (action: DisposalAction) => void;
  onReset: () => void;
  onConfirmAndEdit: () => void;
  inspectorTab?: InspectorTabId;
  onInspectorRemarksConfirm?: (remarks: QaInspectorRemarkEntry[]) => void;
  onInspectorRemarksSave?: (remarks: QaInspectorRemarkEntry[]) => void;
  suppressAuditToggle?: boolean;
  /** 审核员已审列表只读展示 */
  readOnlyFooter?: boolean;
}) {

  const getActionLabel = (action?: string) => {
    switch (action) {
      case 'hide':
        return 'Mg Hide';
      case 'fol':
        return 'Mg Fol';
      case 'fol2':
        return 'Mg Fol2';
      case 'trash':
        return 'Mg Deleted';
      default:
        return null;
    }
  };

  const getActionIcon = (action?: string) => {
    switch (action) {
      case 'hide':
        return <EyeOff className="w-2.5 h-2.5" />;
      case 'fol':
        return <UserPlus className="w-2.5 h-2.5" />;
      case 'fol2':
        return <UserCheck className="w-2.5 h-2.5" />;
      case 'trash':
        return <Trash2 className="w-2.5 h-2.5" />;
      default:
        return null;
    }
  };

  return (
    <div
      className={`w-full h-full bg-white border rounded-lg shadow-sm overflow-hidden flex flex-col transition-all ${
        post.isAudited
          ? 'border-green-200 ring-1 ring-green-50'
          : post.appliedAction
            ? 'border-orange-200 ring-1 ring-orange-50'
            : 'border-gray-100'
      }`}
    >
      <div className="p-4 flex items-center justify-between border-b border-gray-50 flex-shrink-0">
        <div className="flex items-center gap-2">
          <img
            src={post.avatar}
            alt={post.user}
            className="w-8 h-8 rounded-full object-cover border border-gray-100"
            referrerPolicy="no-referrer"
          />
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-bold text-gray-900 truncate max-w-[100px]">{post.user}</span>
            <span
              className={`text-[10px] px-1 rounded-sm text-white ${post.gender === 'male' ? 'bg-blue-400' : 'bg-pink-400'}`}
            >
              {post.age}
            </span>
            <span className="text-xs text-blue-400 font-medium">[{post.uid}]</span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex gap-1">
            {post.languages.map((lang) => (
              <span key={lang} className="bg-gray-100 text-gray-600 text-[10px] px-1.5 py-0.5 rounded font-medium">
                {lang}
              </span>
            ))}
          </div>
          <div className="text-[10px] text-gray-400 text-right leading-tight">
            <div>{post.time.split(' ')[0]}</div>
            <div>{post.time.split(' ')[1]}</div>
          </div>
        </div>
      </div>

      <div className="px-4 py-2 flex-shrink-0 space-y-1">
        <div className="bg-red-50 border border-red-100 rounded px-2 py-1 flex items-center gap-1.5">
          <span className="text-xs">🏷️</span>
          <span className="text-xs font-bold text-red-500">{post.sysTag}</span>
        </div>
      </div>

      <div className="px-4 py-3 flex-1 overflow-y-auto">
        <div className="text-[15px] leading-relaxed text-gray-800" dangerouslySetInnerHTML={{__html: post.content}} />
      </div>

      <div className="px-4 pb-3 flex-shrink-0">
        <div className="bg-gray-50 p-2 rounded text-[11px] text-gray-500 font-mono border border-gray-100 break-all">
          {post.analysis}
        </div>
      </div>

      <div className="px-4 py-3 border-t border-gray-50 space-y-2 flex-shrink-0">
        {post.isAudited && view === 'moderator' ? (
        <div className="px-4 py-2 border-b border-gray-50 flex items-center gap-2 flex-shrink-0 text-[11px]">
          <span
            className={`px-2 py-0.5 rounded font-bold ${
              post.appliedAction ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'
            }`}
          >
            {post.appliedAction ? '有问题' : '无问题'}
          </span>
          {post.appliedAction ? (
            <span className="text-gray-600">
              处置: {getActionLabel(post.appliedAction)}
            </span>
          ) : null}
        </div>
      ) : null}

        <div className="flex items-center justify-between text-[11px] text-gray-400">
          <div className="flex items-center gap-1">
            <Eye className="w-3 h-3" />
            对所有人公开
          </div>
          <div className="flex items-center gap-0.5 cursor-pointer hover:text-blue-500 transition-colors">
            修改记录 <ChevronRight className="w-3 h-3" />
          </div>
        </div>

        <div className="flex items-center justify-between min-h-[28px]">
          {readOnlyFooter ? (
            <div className="text-[10px] text-gray-500">本条目已归档，处置信息见上方</div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-gray-400 bg-gray-50 px-1.5 py-0.5 rounded border border-gray-100 flex items-center gap-1">
                  <Trash2 className="w-2.5 h-2.5" /> SelfDeleted
                </span>

                {post.appliedAction ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (!post.isAudited) {
                        onConfirmAndEdit();
                      } else {
                        onReset();
                      }
                    }}
                    title={post.isAudited ? '点击修改状态' : '点击确认审核并编辑'}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold transition-all border ${
                      post.isAudited
                        ? 'bg-green-600 text-white border-green-700 shadow-sm'
                        : 'bg-orange-500 text-white border-orange-600 shadow-sm'
                    } hover:opacity-90 active:scale-95`}
                  >
                    {getActionIcon(post.appliedAction)}
                    {getActionLabel(post.appliedAction)}
                  </button>
                ) : (
                  <div className="flex items-center gap-1">
                    <InlineAction icon={<Trash2 className="w-3 h-3" />} onClick={() => onAction('trash')} />
                    <InlineAction label="hide" icon={<EyeOff className="w-3 h-3" />} onClick={() => onAction('hide')} />
                    <InlineAction label="fol" icon={<UserPlus className="w-3 h-3" />} onClick={() => onAction('fol')} />
                    <InlineAction label="fol2" icon={<UserCheck className="w-3 h-3" />} onClick={() => onAction('fol2')} />
                  </div>
                )}
              </div>

              {!suppressAuditToggle ? (
                <button
                  type="button"
                  onClick={onToggleStatus}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded text-[10px] font-bold transition-all border ${
                    post.isAudited
                      ? 'bg-green-50 text-green-600 border-green-200'
                      : 'bg-gray-50 text-gray-400 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  {post.isAudited ? <CheckCircle2 className="w-3 h-3" /> : <Circle className="w-3 h-3" />}
                  {post.isAudited ? '已审核' : '未审核'}
                </button>
              ) : (
                <span className="text-[10px] text-gray-400">待审批次</span>
              )}
            </>
          )}
        </div>
      </div>

      <div className="px-4 py-2 bg-gray-50/50 flex items-center justify-between gap-2 text-[11px] font-medium border-t border-gray-50 flex-shrink-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {view === 'inspector' && inspectorTab && post.isAudited ? (
            <InspectorRemarkPanel
              layout="controlStrip"
              inspectorTab={inspectorTab}
              qaInspected={post.qaInspected ?? false}
              inspectorRemarks={post.inspectorRemarks}
              qaResult={
                post.qualityStatus === 'qualified'
                  ? 'qualified'
                  : post.qualityStatus === 'unqualified'
                    ? 'unqualified'
                    : undefined
              }
              qaReason={post.unqualifiedReason}
              onConfirmAll={onInspectorRemarksConfirm ?? (() => {})}
              onSaveAll={onInspectorRemarksSave ?? (() => {})}
            />
          ) : null}
          <span className="text-blue-500 whitespace-nowrap">已操作0次</span>
        </div>
        <span className="text-blue-500 cursor-pointer shrink-0 whitespace-nowrap">控制中心</span>
      </div>
    </div>
  );
}

function InlineAction({label, icon, onClick}: {label?: string; icon: React.ReactNode; onClick: () => void}) {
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
