import React, {useMemo, useState} from 'react';
import type {DemoAuthState} from '../demo/authTypes';
import type {ScheduleTask} from '../workbench/scheduleTask';
import {hasCommittedWorkPlan} from '../workbench/scheduleTask';
import {WorkTimeScheduleDialog} from './WorkTimeScheduleDialog';

const SECONDS_PER_DAY = 24 * 60 * 60;

function secToHms(sec: number): string {
  const s = Math.max(0, Math.min(SECONDS_PER_DAY, Math.floor(sec)));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function WorkTimePool({
  auth,
  scheduleTasks,
  onScheduleTasks,
  onGoToAdjustBoard,
}: {
  auth: DemoAuthState;
  scheduleTasks: ScheduleTask[];
  onScheduleTasks: (next: ScheduleTask[]) => void;
  onGoToAdjustBoard?: () => void;
}) {
  const currentUser = auth.users.find((u) => u.id === auth.activeUserId);
  const isAdmin = currentUser?.role === 'admin' || currentUser?.id === 'u_admin';
  const isAuditor = currentUser?.role === 'auditor';
  const canSeeAll = isAdmin;

  const auditors = useMemo(() => auth.users.filter((u) => u.role === 'auditor'), [auth.users]);
  const nameById = useMemo(() => new Map(auth.users.map((u) => [u.id, u.name] as const)), [auth.users]);

  const [day, setDay] = useState('2026-03-23');
  const [editingId, setEditingId] = useState<string | null>(null);

  const visibleAuditorIds = useMemo(() => {
    if (canSeeAll) return auditors.map((a) => a.id);
    if (isAuditor && currentUser) return [currentUser.id];
    return [];
  }, [canSeeAll, auditors, currentUser, isAuditor]);

  const poolTasks = useMemo(() => {
    const list: ScheduleTask[] = [];
    for (const t of scheduleTasks) {
      if (t.dayYmd !== day) continue;
      if (!visibleAuditorIds.includes(t.auditorUserId)) continue;
      if (hasCommittedWorkPlan(t)) continue;
      list.push(t);
    }
    list.sort((a, b) => a.auditorUserId.localeCompare(b.auditorUserId) || a.startSec - b.startSec || a.id.localeCompare(b.id));
    return list;
  }, [scheduleTasks, day, visibleAuditorIds]);

  const editingTask = useMemo(
    () => (editingId ? scheduleTasks.find((t) => t.id === editingId) ?? null : null),
    [editingId, scheduleTasks],
  );

  const canEditTask = (t: ScheduleTask) => {
    if (isAdmin) return true;
    return isAuditor && currentUser?.id === t.auditorUserId;
  };

  return (
    <section className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h2 className="text-sm font-bold text-gray-900 mb-1">未排时间任务</h2>
          <p className="text-xs text-gray-500">
            此处仅列出尚未在看板<strong>保存</strong>过工作时间的任务。为任务填写工作起止并保存后，即进入已排班；之后请到
            {onGoToAdjustBoard ? (
              <button type="button" onClick={onGoToAdjustBoard} className="mx-0.5 text-blue-600 font-bold hover:underline">
                工作时间调整
              </button>
            ) : (
              <span className="font-bold text-gray-700">「工作时间调整」</span>
            )}
            看板修改。每条任务仅允许一整段工作时间。
          </p>
        </div>
        <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
          任务日期
          <input
            type="date"
            value={day}
            onChange={(e) => setDay(e.target.value)}
            className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
          />
        </label>
      </div>

      {poolTasks.length === 0 ? (
        <div className="rounded-lg border border-dashed border-gray-200 bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">
          该日没有未排时间的任务（或当前账号无可见任务）。
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-bold text-gray-600">
                <th className="px-3 py-2">审核员</th>
                <th className="px-3 py-2">场景</th>
                <th className="px-3 py-2">任务时段</th>
                <th className="px-3 py-2">进度</th>
                <th className="px-3 py-2 w-32">操作</th>
              </tr>
            </thead>
            <tbody>
              {poolTasks.map((t) => {
                const pending = Math.max(0, t.totalCount - t.reviewedCount);
                return (
                  <tr key={t.id} className="border-b border-gray-100 last:border-0">
                    <td className="px-3 py-2 font-medium text-gray-900">{nameById.get(t.auditorUserId) ?? t.auditorUserId}</td>
                    <td className="px-3 py-2 text-gray-800">{t.scene}</td>
                    <td className="px-3 py-2 tabular-nums text-gray-700">
                      {secToHms(t.startSec)} – {secToHms(t.endSec)}
                    </td>
                    <td className="px-3 py-2 text-gray-600">
                      已审 {t.reviewedCount} / 待审 {pending}
                    </td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        disabled={!canEditTask(t)}
                        onClick={() => setEditingId(t.id)}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        安排时间
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <WorkTimeScheduleDialog
        task={editingTask && !hasCommittedWorkPlan(editingTask) ? editingTask : null}
        scheduleTasks={scheduleTasks}
        onScheduleTasks={onScheduleTasks}
        planDayYmd={day}
        canEditTask={canEditTask}
        variant="pool"
        onClose={() => setEditingId(null)}
      />
    </section>
  );
}
