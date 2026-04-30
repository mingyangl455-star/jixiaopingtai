import React, {useEffect, useState} from 'react';
import type {ScheduleTask} from '../workbench/scheduleTask';
import {committedWorkInterval, hasCommittedWorkPlan} from '../workbench/scheduleTask';

const SECONDS_PER_DAY = 24 * 60 * 60;

function secToHms(sec: number): string {
  const s = Math.max(0, Math.min(SECONDS_PER_DAY, Math.floor(sec)));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function toSec(hhmmss: string): number {
  const m = hhmmss.trim().match(/^(\d{2}):(\d{2}):(\d{2})$/);
  if (!m) return 0;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  const ss = Number(m[3]);
  return Math.max(0, Math.min(SECONDS_PER_DAY, h * 3600 + mm * 60 + ss));
}

function overlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

type Variant = 'pool' | 'adjust';

export function WorkTimeScheduleDialog({
  task,
  scheduleTasks,
  onScheduleTasks,
  /** 与任务日一致，用于同审核员已保存段重叠校验 */
  planDayYmd,
  canEditTask,
  variant,
  onClose,
}: {
  task: ScheduleTask | null;
  scheduleTasks: ScheduleTask[];
  onScheduleTasks: (next: ScheduleTask[]) => void;
  planDayYmd: string;
  canEditTask: (t: ScheduleTask) => boolean;
  variant: Variant;
  onClose: () => void;
}) {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
  }, [task?.id]);

  if (!task) return null;

  const savePlan = (taskId: string, start: number, end: number) => {
    if (end <= start) return setError('结束时间必须晚于开始时间。');
    const aid = task.auditorUserId;
    const same = scheduleTasks.filter((t) => t.dayYmd === planDayYmd && t.auditorUserId === aid && t.id !== taskId);
    const conflict = same.some((t) => {
      const iv = committedWorkInterval(t);
      if (!iv) return false;
      return overlap(start, end, iv.start, iv.end);
    });
    if (conflict) return setError('该审核员已保存的工作时间与其它任务重叠，不允许保存。');

    onScheduleTasks(
      scheduleTasks.map((t) =>
        t.id === taskId ? {...t, plannedWorkStartSec: start, plannedWorkEndSec: end, workPlanStatus: 'scheduled'} : t,
      ),
    );
    setError(null);
    onClose();
  };

  const clearPlanToPool = (taskId: string) => {
    onScheduleTasks(
      scheduleTasks.map((t) =>
        t.id === taskId
          ? {...t, workPlanStatus: 'pool' as const, plannedWorkStartSec: undefined, plannedWorkEndSec: undefined}
          : t,
      ),
    );
    setError(null);
    onClose();
  };

  const title = variant === 'pool' ? '为任务安排第一段工作时间' : '调整已排班的工作时间';
  const subtitle =
    variant === 'pool'
      ? '保存后任务进入「已排班」，可在「工作时间调整」看板修改。每条任务仅允许一整段工作时间。'
      : '每条任务仅允许一整段工作时间；可撤回至未排时间列表。';

  return (
    <div className="fixed inset-0 z-[230] flex items-center justify-center p-4 bg-black/45" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-lg rounded-xl border border-gray-200 bg-white shadow-xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-base font-bold text-gray-900">{title}</div>
            <div className="mt-1 text-xs text-gray-500">
              任务日期：{task.dayYmd} · 任务区间：{secToHms(task.startSec)}-{secToHms(task.endSec)}
              {variant === 'adjust' ? (
                <span className="ml-1">
                  · 状态：<span className="text-emerald-700 font-bold">已排班</span>
                </span>
              ) : null}
            </div>
            <p className="text-[11px] text-gray-500 mt-1">{subtitle}</p>
          </div>
          <button type="button" className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-bold shrink-0" onClick={onClose}>
            关闭
          </button>
        </div>
        {!canEditTask(task) ? (
          <div className="text-xs text-amber-800">您无权编辑该任务的工作时间。</div>
        ) : null}
        {error ? <div className="text-xs text-red-600">{error}</div> : null}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
            工作开始
            <input
              type="time"
              step={1}
              value={secToHms(task.plannedWorkStartSec ?? task.startSec)}
              disabled={!canEditTask(task)}
              onChange={(e) =>
                onScheduleTasks(
                  scheduleTasks.map((t) => (t.id === task.id ? {...t, plannedWorkStartSec: toSec(e.target.value)} : t)),
                )
              }
              className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white disabled:opacity-50"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
            工作结束
            <input
              type="time"
              step={1}
              value={secToHms(task.plannedWorkEndSec ?? task.endSec)}
              disabled={!canEditTask(task)}
              onChange={(e) =>
                onScheduleTasks(
                  scheduleTasks.map((t) => (t.id === task.id ? {...t, plannedWorkEndSec: toSec(e.target.value)} : t)),
                )
              }
              className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white disabled:opacity-50"
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {variant === 'adjust' ? (
            <button
              type="button"
              className="px-4 py-2 rounded-lg border border-amber-300 text-amber-900 text-sm font-bold bg-amber-50 hover:bg-amber-100 disabled:opacity-40"
              disabled={!canEditTask(task) || !hasCommittedWorkPlan(task)}
              onClick={() => clearPlanToPool(task.id)}
            >
              撤回至未排时间
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" className="px-4 py-2 rounded-lg border border-gray-200 text-sm font-bold" onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-bold disabled:opacity-40"
              disabled={!canEditTask(task)}
              onClick={() => {
                const st = task.plannedWorkStartSec ?? task.startSec;
                const ed = task.plannedWorkEndSec ?? task.endSec;
                savePlan(task.id, st, ed);
              }}
            >
              保存
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
