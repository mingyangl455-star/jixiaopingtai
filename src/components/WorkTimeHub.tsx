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

type InnerTab = 'pool' | 'scheduled' | 'board';

export function WorkTimeHub({
  auth,
  scheduleTasks,
  onScheduleTasks,
}: {
  auth: DemoAuthState;
  scheduleTasks: ScheduleTask[];
  onScheduleTasks: (next: ScheduleTask[]) => void;
}) {
  const currentUser = auth.users.find((u) => u.id === auth.activeUserId);
  const isAdmin = currentUser?.role === 'admin' || currentUser?.id === 'u_admin';
  const isAuditor = currentUser?.role === 'auditor';
  const canSeeAll = isAdmin;

  const auditors = useMemo(() => auth.users.filter((u) => u.role === 'auditor'), [auth.users]);
  const nameById = useMemo(() => new Map(auth.users.map((u) => [u.id, u.name] as const)), [auth.users]);

  const [day, setDay] = useState('2026-03-23');
  const [tab, setTab] = useState<InnerTab>('board');
  const [editing, setEditing] = useState<null | {taskId: string; variant: 'pool' | 'adjust'}>(null);
  const [filterAuditorId, setFilterAuditorId] = useState<string>('');

  const visibleAuditorIds = useMemo(() => {
    if (canSeeAll) return auditors.map((a) => a.id);
    if (isAuditor && currentUser) return [currentUser.id];
    return [];
  }, [canSeeAll, auditors, currentUser, isAuditor]);

  const filteredVisibleAuditorIds = useMemo(() => {
    if (!isAdmin) return visibleAuditorIds;
    if (!filterAuditorId) return visibleAuditorIds;
    return visibleAuditorIds.includes(filterAuditorId) ? [filterAuditorId] : [];
  }, [filterAuditorId, isAdmin, visibleAuditorIds]);

  const canEditTask = (t: ScheduleTask) => {
    if (isAdmin) return true;
    return isAuditor && currentUser?.id === t.auditorUserId;
  };

  const poolTasks = useMemo(() => {
    const list: ScheduleTask[] = [];
    for (const t of scheduleTasks) {
      if (t.dayYmd !== day) continue;
      if (!filteredVisibleAuditorIds.includes(t.auditorUserId)) continue;
      if (hasCommittedWorkPlan(t)) continue;
      list.push(t);
    }
    list.sort((a, b) => a.auditorUserId.localeCompare(b.auditorUserId) || a.startSec - b.startSec || a.id.localeCompare(b.id));
    return list;
  }, [scheduleTasks, day, filteredVisibleAuditorIds]);

  const scheduledTasks = useMemo(() => {
    const list: ScheduleTask[] = [];
    for (const t of scheduleTasks) {
      if (t.dayYmd !== day) continue;
      if (!filteredVisibleAuditorIds.includes(t.auditorUserId)) continue;
      if (!hasCommittedWorkPlan(t)) continue;
      list.push(t);
    }
    list.sort((a, b) => {
      if (a.auditorUserId !== b.auditorUserId) return a.auditorUserId.localeCompare(b.auditorUserId);
      const ia = committedWorkInterval(a)!;
      const ib = committedWorkInterval(b)!;
      return ia.start - ib.start || ia.end - ib.end || a.id.localeCompare(b.id);
    });
    return list;
  }, [scheduleTasks, day, filteredVisibleAuditorIds]);

  const tasksByAuditor = useMemo(() => {
    const map = new Map<string, ScheduleTask[]>();
    for (const aid of visibleAuditorIds) map.set(aid, []);
    for (const t of scheduledTasks) {
      map.get(t.auditorUserId)?.push(t);
    }
    for (const [aid, list] of map.entries()) {
      list.sort((a, b) => committedWorkInterval(a)!.start - committedWorkInterval(b)!.start || a.id.localeCompare(b.id));
      map.set(aid, list);
    }
    return map;
  }, [scheduledTasks, visibleAuditorIds]);

  const currentTask = useMemo(() => {
    if (!editing) return null;
    return scheduleTasks.find((t) => t.id === editing.taskId) ?? null;
  }, [editing, scheduleTasks]);

  const slotWidth = 52;
  const slots = 48;
  const timelineWidth = slotWidth * (slots + 1);

  const TabButton = ({id, label}: {id: InnerTab; label: string}) => (
    <button
      type="button"
      onClick={() => setTab(id)}
      className={`px-3 py-1.5 text-xs font-black rounded-lg border transition-colors ${
        tab === id ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
      }`}
    >
      {label}
    </button>
  );

  return (
    <section className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h2 className="text-sm font-bold text-gray-900 mb-1">工作时间</h2>
          <p className="text-xs text-gray-500">
            将任务分为「未排时间」与「已安排时间」两类；首次安排请在未排时间中保存一整段，之后在工作时间看板内修改。每条任务仅允许<strong>一整段</strong>工作时间，同一审核员已保存段禁止重叠。
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex rounded-xl border border-gray-200 bg-gray-50 p-1 gap-1">
            <TabButton id="board" label="工作时间看板" />
            <TabButton id="pool" label={`未排时间（${poolTasks.length}）`} />
            <TabButton id="scheduled" label={`已安排时间（${scheduledTasks.length}）`} />
          </div>
          {isAdmin && (tab === 'pool' || tab === 'scheduled') ? (
            <label className="flex flex-col gap-1 text-xs font-bold text-gray-600 min-w-[220px]">
              审核员
              <select
                value={filterAuditorId}
                onChange={(e) => setFilterAuditorId(e.target.value)}
                className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
              >
                <option value="">全部审核员</option>
                {auditors.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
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
      </div>

      {tab === 'pool' ? (
        poolTasks.length === 0 ? (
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
                          onClick={() => setEditing({taskId: t.id, variant: 'pool'})}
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
        )
      ) : null}

      {tab === 'scheduled' ? (
        scheduledTasks.length === 0 ? (
          <div className="rounded-lg border border-dashed border-gray-200 bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">
            该日没有已安排时间的任务（或当前账号无可见任务）。
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-gray-200">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-bold text-gray-600">
                  <th className="px-3 py-2">审核员</th>
                  <th className="px-3 py-2">场景</th>
                  <th className="px-3 py-2">工作时间</th>
                  <th className="px-3 py-2">进度</th>
                  <th className="px-3 py-2 w-32">操作</th>
                </tr>
              </thead>
              <tbody>
                {scheduledTasks.map((t) => {
                  const pending = Math.max(0, t.totalCount - t.reviewedCount);
                  const iv = committedWorkInterval(t)!;
                  return (
                    <tr key={t.id} className="border-b border-gray-100 last:border-0">
                      <td className="px-3 py-2 font-medium text-gray-900">{nameById.get(t.auditorUserId) ?? t.auditorUserId}</td>
                      <td className="px-3 py-2 text-gray-800">{t.scene}</td>
                      <td className="px-3 py-2 tabular-nums text-gray-700">
                        {secToHms(iv.start)} – {secToHms(iv.end)}
                      </td>
                      <td className="px-3 py-2 text-gray-600">
                        已审 {t.reviewedCount} / 待审 {pending}
                      </td>
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          disabled={!canEditTask(t)}
                          onClick={() => setEditing({taskId: t.id, variant: 'adjust'})}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          调整时间
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      {tab === 'board' ? (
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
                              onClick={() => setEditing({taskId: t.id, variant: 'adjust'})}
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
      ) : null}

      <WorkTimeScheduleDialog
        task={
          currentTask
            ? editing?.variant === 'pool'
              ? !hasCommittedWorkPlan(currentTask)
                ? currentTask
                : null
              : hasCommittedWorkPlan(currentTask)
                ? currentTask
                : null
            : null
        }
        scheduleTasks={scheduleTasks}
        onScheduleTasks={onScheduleTasks}
        planDayYmd={day}
        canEditTask={canEditTask}
        variant={editing?.variant ?? 'pool'}
        onClose={() => setEditing(null)}
      />
    </section>
  );
}

