import React, {useState} from 'react';
import {ChevronLeft, ChevronRight, ClipboardList, CheckCircle2} from 'lucide-react';
import type {InspectorTabId} from '../demo/authTypes';
import type {WorkspaceSceneId} from '../workbench/types';
import {SCENE_OPTIONS} from '../workbench/constants';

type SceneCounts = Record<WorkspaceSceneId, number>;

const ITEMS: {id: InspectorTabId; label: string; icon: React.ReactNode}[] = [
  {id: 'pending_qc', label: '待质检', icon: <ClipboardList className="w-4 h-4" />},
  {id: 'done_qc', label: '已质检', icon: <CheckCircle2 className="w-4 h-4" />},
];

/** InspectorTabId 与 workbench 的 WorkspaceSceneId 分属不同概念，此处 SceneCounts 仍按场景 id */
export function InspectorWorkbenchSidebar({
  inspectorTab,
  workspaceScene,
  sceneCounts,
  allowedTabs,
  onTab,
  onScene,
}: {
  inspectorTab: InspectorTabId;
  workspaceScene: WorkspaceSceneId;
  sceneCounts: SceneCounts;
  allowedTabs: Record<InspectorTabId, boolean>;
  onTab: (t: InspectorTabId) => void;
  onScene: (s: WorkspaceSceneId) => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const visiblePrimary = ITEMS.filter((x) => allowedTabs[x.id]);

  return (
    <aside
      className={`shrink-0 bg-white border-r border-gray-200 flex flex-col min-h-[calc(100vh-56px)] transition-[width] duration-200 ease-out ${
        collapsed ? 'w-12' : 'w-56'
      }`}
    >
      <div className={`flex items-center border-b border-gray-100 shrink-0 ${collapsed ? 'justify-center py-2' : 'justify-end px-2 py-2'}`}>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-800"
          title={collapsed ? '展开质检任务与场景' : '收起侧栏'}
          aria-expanded={!collapsed}
          aria-label={collapsed ? '展开侧栏' : '收起侧栏'}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>
      {!collapsed ? (
        <>
          <div className="p-3 border-b border-gray-100">
            <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2">质检任务</div>
            <nav className="space-y-1">
              {visiblePrimary.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onTab(p.id)}
                  className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-bold transition-all text-left ${
                    inspectorTab === p.id ? 'bg-blue-600 text-white shadow-sm' : 'text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  {p.icon}
                  {p.label}
                </button>
              ))}
            </nav>
          </div>
          <div className="p-3 flex-1 overflow-y-auto">
            <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2">场景</div>
            <nav className="space-y-1">
              {SCENE_OPTIONS.map((s) => {
                const n = sceneCounts[s.id] ?? 0;
                const active = workspaceScene === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onScene(s.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-bold transition-all border ${
                      active ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    <span className="truncate text-left">{s.label}</span>
                    <span
                      className={`shrink-0 tabular-nums ${active ? 'text-white/85' : 'text-gray-400'}`}
                      title={`当前「${
                        inspectorTab === 'pending_qc'
                          ? '待质检'
                          : inspectorTab === 'done_qc'
                            ? '已质检'
                            : '已质检'
                      }」本场景 ${n} 条`}
                    >
                      {n}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>
        </>
      ) : null}
    </aside>
  );
}
