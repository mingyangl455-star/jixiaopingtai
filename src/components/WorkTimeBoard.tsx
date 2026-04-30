import React, {useMemo, useState} from 'react';
import type {DemoAuthState} from '../demo/authTypes';
import type {ScheduleTask} from '../workbench/scheduleTask';
import {committedWorkInterval, hasCommittedWorkPlan} from '../workbench/scheduleTask';
import {WorkTimeScheduleDialog} from './WorkTimeScheduleDialog';

const SECONDS_PER_DAY = 24 * 60 * 60;

function secToHms(sec: number): string {
  const s = Math.max(0, Math.min(SECONDS_PER_DAY, Math.floor(sec)));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function WorkTimeBoard({
  auth,
  scheduleTasks,
  onScheduleTasks,
  onGoToUnscheduled,
}: {
  auth: DemoAuthState;
  scheduleTasks: ScheduleTask[];
  onScheduleTasks: (next: ScheduleTask[]) => void;
  /** 跳转到「未排时间任务」入口 */
  onGoToUnscheduled?: () => void;
}) {
  const currentUser = auth.users.find((u) => u.id === auth.activeUserId);
  const isAdmin = currentUser?.role === 'admin' || currentUser?.id === 'u_admin';
  const isAuditor = currentUser?.role === 'auditor';
  const canSeeAll = isAdmin;

  const auditors = useMemo(() => auth.users.filter((u) => u.role === 'auditor'), [auth.users]);
  const nameById = useMemo(() => new Map(auth.users.map((u) => [u.id, u.name] as const)), [auth.users]);

  const [day, setDay] = useState('2026-03-23');
  const [editing, setEditing] = useState<null | {taskId: string}>(null);

  const visibleAuditorIds = useMemo(() => {
    if (canSeeAll) return auditors.map((a) => a.id);
    if (isAuditor && currentUser) return [currentUser.id];
    return [];
  }, [canSeeAll, auditors, currentUser, isAuditor]);

  const tasksByAuditor = useMemo(() => {
    const map = new Map<string, ScheduleTask[]>();
    for (const aid of visibleAuditorIds) map.set(aid, []);
    for (const t of scheduleTasks) {
      if (t.dayYmd !== day) continue;
      if (!map.has(t.auditorUserId)) continue;
      if (!hasCommittedWorkPlan(t)) continue;
      map.get(t.auditorUserId)!.push(t);
    }
    for (const [aid, list] of map.entries()) {
      list.sort((a, b) => {
        const ac = committedWorkInterval(a)!;
        const bc = committedWorkInterval(b)!;
        if (ac.start !== bc.start) return ac.start - bc.start;
        return a.id.localeCompare(b.id);
      });
      map.set(aid, list);
    }
    return map;
  }, [scheduleTasks, day, visibleAuditorIds]);

  const currentTask = useMemo(() => {
    if (!editing) return null;
    return scheduleTasks.find((t) => t.id === editing.taskId) ?? null;
  }, [editing, scheduleTasks]);

  const canEditTask = (t: ScheduleTask) => {
    if (isAdmin) return true;
    return isAuditor && currentUser?.id === t.auditorUserId;
  };

  const slotWidth = 52;
  const slots = 48;
  const timelineWidth = slotWidth * (slots + 1);

  return (
    <section className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h2 className="text-sm font-bold text-gray-900 mb-1">工作时间调整（仅已排班）</h2>
          <p className="text-xs text-gray-500">
            本页按审核员展示<strong>已保存</strong>的工作时间段，用于拖拽式查看与修改。每条任务仍仅允许<strong>一整段</strong>时间；与其它已保存段禁止重叠。
            {onGoToUnscheduled ? (
              <>
                {' '}
                <button
                  type="button"
                  onClick={onGoToUnscheduled}
                  className="text-blue-600 font-bold hover:underline"
                >
                  未排时间的任务
                </button>
                请在单独入口中首次安排。
              </>
            ) : null}
          </p>
        </div>
        <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
          日期
          <input
            type="date"
            value={day}
            onChange={(e) => setDay(e.target.value)}
            className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
          />
        </label>
      </div>

      <div className="overflow-x-auto -mx-1 px-1">
        <table className="min-w-max w-full text-[11px] border-collapse">
          <thead>
            <tr className="border-b border-gray-200">
              <th className="text-left font-bold text-gray-700 py-2 pr-4 sticky left-0 bg-white z-10 shadow-[2px_0_0_0_#f3f4f6] min-w-[9rem]">
                审核员
              </th>
              {Array.from({length: slots}, (_, slot) => (
                <th key={slot} className="text-center font-bold text-gray-500 py-2 px-1 border-l border-gray-100 whitespace-nowrap min-w-[52px]">
                  {slot % 2 === 0 ? `${String(slot / 2).padStart(2, '0')}:00` : ''}
                </th>
              ))}
              <th className="text-center font-bold text-gray-500 py-2 px-1 border-l border-gray-100 whitespace-nowrap min-w-[52px]">
                24:00
              </th>
            </tr>
          </thead>
          <tbody>
            {visibleAuditorIds.map((aid) => {
              const list = tasksByAuditor.get(aid) ?? [];
              return (
                <tr key={aid} className="border-b border-gray-100">
                  <td className="py-2 pr-4 font-medium text-gray-900 sticky left-0 bg-white z-[1] shadow-[2px_0_0_0_#f3f4f6]">
                    {nameById.get(aid) ?? aid}
                  </td>
                  <td colSpan={slots + 1} className="py-2 px-2 border-l border-gray-100">
                    <div
                      className="relative rounded-lg border border-gray-200 bg-white overflow-hidden"
                      style={{
                        width: timelineWidth,
                        height: 72,
                        backgroundImage:
                          'repeating-linear-gradient(to right, rgba(229,231,235,0.9) 0, rgba(229,231,235,0.9) 1px, transparent 1px, transparent 52px)',
                      }}
                    >
                      {list.length === 0 ? (
                        <div className="absolute inset-0 flex items-center justify-center text-[10px] text-gray-400 px-2 text-center">
                          该日暂无已排班任务
                        </div>
                      ) : null}
                      {list.map((t, idx) => {
                        const iv = committedWorkInterval(t)!;
                        const {start: ps, end: pe} = iv;
                        const left = (ps / SECONDS_PER_DAY) * timelineWidth;
                        const width = Math.max(10, ((pe - ps) / SECONDS_PER_DAY) * timelineWidth);
                        const label = `${nameById.get(t.auditorUserId) ?? t.auditorUserId} · ${t.scene}`;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            disabled={!canEditTask(t)}
                            onClick={() => setEditing({taskId: t.id})}
                            className={`absolute rounded-md text-[10px] font-bold px-2 py-1 text-left overflow-hidden border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 ${
                              canEditTask(t) ? '' : 'opacity-50 cursor-not-allowed'
                            }`}
                            style={{left, top: 8, width, height: 54, zIndex: 2 + idx}}
                            title={`${label} · 工作时间 ${secToHms(ps)}-${secToHms(pe)}`}
                          >
                            <div className="truncate">{t.scene}</div>
                            <div className="truncate">{`${secToHms(ps)}-${secToHms(pe)}`}</div>
                            <div className="truncate text-[10px]">
                              已审 {t.reviewedCount} / 待审 {Math.max(0, t.totalCount - t.reviewedCount)}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <WorkTimeScheduleDialog
        task={currentTask && hasCommittedWorkPlan(currentTask) ? currentTask : null}
        scheduleTasks={scheduleTasks}
        onScheduleTasks={onScheduleTasks}
        planDayYmd={day}
        canEditTask={canEditTask}
        variant="adjust"
        onClose={() => setEditing(null)}
      />
    </section>
  );
}
