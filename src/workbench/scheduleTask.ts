import type {WorkspaceSceneId} from './types';

/** 任务池：尚未保存一整段工作时间；已排班：已在「未排时间任务」或「工作时间调整」中保存唯一一段 planned 时间 */
export type WorkPlanStatus = 'pool' | 'scheduled';

export type ScheduleTask = {
  id: string;
  scene: WorkspaceSceneId;
  /** 任务日期（分配窗口，非工作时间） */
  dayYmd: string;
  startSec: number;
  endSec: number;
  auditorUserId: string;
  inspectorUserId?: string;
  totalCount: number;
  reviewedCount: number;
  parentId?: string;
  /** 审核员在该任务上的工作时间：每条任务至多一段，以 workPlanStatus === 'scheduled' 为准生效 */
  plannedWorkStartSec?: number;
  plannedWorkEndSec?: number;
  workPlanStatus: WorkPlanStatus;
};

export function hasCommittedWorkPlan(t: Pick<ScheduleTask, 'workPlanStatus' | 'plannedWorkStartSec' | 'plannedWorkEndSec'>): boolean {
  if (t.workPlanStatus !== 'scheduled') return false;
  const ps = t.plannedWorkStartSec;
  const pe = t.plannedWorkEndSec;
  return ps != null && pe != null && pe > ps;
}

/** 与其它「已保存」工作时间段做重叠检测时用 */
export function committedWorkInterval(
  t: Pick<ScheduleTask, 'workPlanStatus' | 'plannedWorkStartSec' | 'plannedWorkEndSec'>,
): {start: number; end: number} | null {
  if (!hasCommittedWorkPlan(t)) return null;
  return {start: t.plannedWorkStartSec!, end: t.plannedWorkEndSec!};
}

export function normalizeScheduleTasks(raw: unknown): ScheduleTask[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const t = item as Partial<ScheduleTask> & Record<string, unknown>;
    let workPlanStatus: WorkPlanStatus =
      t.workPlanStatus === 'scheduled' || t.workPlanStatus === 'pool' ? t.workPlanStatus : 'pool';
    if (t.workPlanStatus !== 'scheduled' && t.workPlanStatus !== 'pool') {
      const ps = t.plannedWorkStartSec;
      const pe = t.plannedWorkEndSec;
      if (typeof ps === 'number' && typeof pe === 'number' && pe > ps) workPlanStatus = 'scheduled';
    }
    return {...t, workPlanStatus} as ScheduleTask;
  });
}
