import React, {useEffect, useMemo, useState} from 'react';
import type {PrimaryTab} from '../workbench/types';
import type {WorkspaceSceneId} from '../workbench/types';
import type {DemoAuthState, DemoRole, InspectorTabId} from '../demo/authTypes';
import {SCENE_OPTIONS} from '../workbench/constants';
import {
  SLOTS_PER_DAY,
  buildHalfHourWindow,
  collectPendingInWindow,
  formatHalfHourLabel,
} from '../workbench/assignmentWindow';
import {DayRangeFilter, type DayRange} from './DayRangeFilter';
import {
  buildAssignmentOverview,
  buildAuditorSceneMatrix,
  parseBucketKey,
  type OverviewRow,
  type WorkbenchSnapshot,
} from '../workbench/adminAssignmentOverview';
import type {ScheduleTask} from '../workbench/scheduleTask';
import {hasCommittedWorkPlan} from '../workbench/scheduleTask';

const AUDITOR_LABELS: Record<PrimaryTab, string> = {
  pending: '待审',
  reviewed: '已审',
  inspected: '质检反馈',
};

const INSPECTOR_LABELS: Record<InspectorTabId, string> = {
  pending_qc: '待质检',
  done_qc: '已质检',
};

const ROLES: {id: DemoRole; label: string}[] = [
  {id: 'admin', label: '管理员'},
  {id: 'auditor', label: '审核员'},
  {id: 'inspector', label: '质检员'},
];

function ensureOneAuditorTab(tabs: Record<PrimaryTab, boolean>): Record<PrimaryTab, boolean> {
  const any = (['pending', 'reviewed', 'inspected'] as const).some((k) => tabs[k]);
  if (any) return tabs;
  return {...tabs, pending: true};
}

function ensureOneInspectorTab(tabs: Record<InspectorTabId, boolean>): Record<InspectorTabId, boolean> {
  const any = (['pending_qc', 'done_qc'] as const).some((k) => tabs[k]);
  if (any) return tabs;
  return {...tabs, pending_qc: true};
}

function dayRangeBounds(dr: DayRange): {lo: string; hi: string} {
  return dr.start <= dr.end ? {lo: dr.start, hi: dr.end} : {lo: dr.end, hi: dr.start};
}

const SECONDS_PER_DAY = 24 * 60 * 60;

function toSec(hhmmss: string): number {
  const m = hhmmss.trim().match(/^(\d{2}):(\d{2}):(\d{2})$/);
  if (!m) return 0;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  const ss = Number(m[3]);
  return Math.max(0, Math.min(SECONDS_PER_DAY, h * 3600 + mm * 60 + ss));
}

function secToHms(sec: number): string {
  const s = Math.max(0, Math.min(SECONDS_PER_DAY, Math.floor(sec)));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function overlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function AdminPanel({
  auth,
  onAuth,
  workbench,
  onAssignPending,
  onUnassignPending,
  scheduleTasks,
  onScheduleTasks,
}: {
  auth: DemoAuthState;
  onAuth: (next: DemoAuthState) => void;
  workbench: WorkbenchSnapshot;
  onAssignPending: (
    scene: WorkspaceSceneId,
    itemIds: string[],
    auditorUserId: string,
    inspectorUserId: string | null,
    window: {dayYmd: string; startSlot: number; endSlot: number},
    opts?: {preserveBatchMeta?: boolean},
  ) => void;
  onUnassignPending: (scene: WorkspaceSceneId, itemIds: string[]) => void;
  scheduleTasks: ScheduleTask[];
  onScheduleTasks: (next: ScheduleTask[]) => void;
}) {
  const [activeAuditorId, setActiveAuditorId] = useState<string>('');
  const [auditorTimeFilter, setAuditorTimeFilter] = useState<DayRange | null>(null);
  const [scheduleDay, setScheduleDay] = useState<string>('2026-03-23');
  /** 与真实排班叠加展示示例条块（不可取消）；本地已有种子数据时也能看到演示效果 */
  const [showScheduleDemo, setShowScheduleDemo] = useState(false);
  const [scheduleCreateDialog, setScheduleCreateDialog] = useState<null | {
    scene: WorkspaceSceneId;
    dayYmd: string;
    startSec: number;
    endSec: number;
    auditorUserId: string;
    inspectorUserId: string;
    totalCount: number;
    reviewedCount: number;
  }>(null);
  const [scheduleTaskDialog, setScheduleTaskDialog] = useState<null | {
    taskId: string;
    mode: 'detail' | 'reassign';
  }>(null);
  const [reassignRows, setReassignRows] = useState<
    Array<{id: string; auditorUserId: string; inspectorUserId: string; startSec: number; endSec: number}>
  >([]);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [scheduleDialog, setScheduleDialog] = useState<null | {
    scene: WorkspaceSceneId;
    dayYmd: string;
    startSlot: number;
    endSlot: number;
    auditorUserId: string;
    auditorName: string;
    windowLabel: string;
    initialAssignedCount: number;
    count: number;
    itemIds: string[];
  }>(null);
  const [scheduleDialogStep, setScheduleDialogStep] = useState<'detail' | 'reassign'>('detail');
  const [scheduleDialogInspectorId, setScheduleDialogInspectorId] = useState<string>('');
  const [scheduleReassignRows, setScheduleReassignRows] = useState<
    Array<{
      id: string;
      auditorUserId: string;
      inspectorUserId: string | null;
      count: number;
    }>
  >([]);
  const [scheduleReassignMessage, setScheduleReassignMessage] = useState<string | null>(null);

  const [unassignDialog, setUnassignDialog] = useState<null | {
    scene: WorkspaceSceneId;
    itemIds: string[];
    windowLabel: string;
    count: number;
    sceneLabel: string;
    auditorDisplayName: string;
  }>(null);

  const slotOptions = useMemo(
    () => Array.from({length: SLOTS_PER_DAY}, (_, i) => ({value: i, label: formatHalfHourLabel(i)})),
    [],
  );

  const auditors = useMemo(() => auth.users.filter((u) => u.role === 'auditor'), [auth.users]);
  const inspectors = useMemo(() => auth.users.filter((u) => u.role === 'inspector'), [auth.users]);

  type AssignRow = {
    id: string;
    mode: 'edit' | 'summary';
    scene: WorkspaceSceneId;
    dayYmd: string;
    startSlot: number;
    endSlot: number;
    auditorUserId: string;
    inspectorUserId: string | null;
    scanHits: {id: string; title: string; atLabel: string}[];
    scanMessage: string | null;
  };

  const newRow = (auditorUserId: string): AssignRow => ({
    id: `ar_${Date.now()}_${Math.random().toString(16).slice(2)}`,
    mode: 'edit',
    scene: 'flow_post',
    // 默认日期：优先跟随顶部日期区间起始日，避免新增行被“日期区间过滤”导致看不见
    dayYmd: auditorTimeFilter ? dayRangeBounds(auditorTimeFilter).lo : '2026-03-23',
    startSlot: 0,
    endSlot: 47,
    auditorUserId,
    inspectorUserId: null,
    scanHits: [],
    scanMessage: null,
  });

  const [assignRows, setAssignRows] = useState<AssignRow[]>(() => []);

  const sceneLabelById = useMemo(
    () =>
      SCENE_OPTIONS.reduce(
        (acc, s) => {
          acc[s.id] = s.label;
          return acc;
        },
        {} as Record<WorkspaceSceneId, string>,
      ),
    [],
  );

  const overview = useMemo(
    () => buildAssignmentOverview(workbench, sceneLabelById),
    [workbench, sceneLabelById],
  );

  const nameById = useMemo(() => new Map(auth.users.map((u) => [u.id, u.name] as const)), [auth.users]);

  const auditorRoleIds = useMemo(() => auditors.map((a) => a.id), [auditors]);

  const assignmentMatrix = useMemo(
    () =>
      buildAuditorSceneMatrix(
        overview,
        SCENE_OPTIONS.map((s) => s.id),
        auditorRoleIds,
        nameById,
      ),
    [overview, auditorRoleIds, nameById],
  );

  function inspectorNameForScheduleItemIds(scene: WorkspaceSceneId, itemIds: string[]): string {
    const first = itemIds[0];
    if (!first) return '';
    const getInspectorId = (): string | undefined => {
      if (scene === 'flow_post') return workbench.flowPosts.find((x) => x.id === first)?.assignedInspectorUserId;
      if (scene === 'avatar') return workbench.avatarItems.find((x) => x.id === first)?.assignedInspectorUserId;
      if (scene === 'device_multi_user') return workbench.deviceMultiItems.find((x) => x.id === first)?.assignedInspectorUserId;
      return workbench.reportNewItems.find((x) => x.id === first)?.assignedInspectorUserId;
    };
    const iid = getInspectorId();
    if (!iid) return '';
    return nameById.get(iid) ?? iid;
  }

  function batchSizeForScheduleItemIds(scene: WorkspaceSceneId, itemIds: string[]): number {
    const first = itemIds[0];
    if (!first) return 0;
    if (scene === 'flow_post') return (workbench.flowPosts.find((x) => x.id === first) as any)?.assignedBatchSize ?? itemIds.length;
    if (scene === 'avatar') return (workbench.avatarItems.find((x) => x.id === first) as any)?.assignedBatchSize ?? itemIds.length;
    if (scene === 'device_multi_user')
      return (workbench.deviceMultiItems.find((x) => x.id === first) as any)?.assignedBatchSize ?? itemIds.length;
    return (workbench.reportNewItems.find((x) => x.id === first) as any)?.assignedBatchSize ?? itemIds.length;
  }

  const scheduleWindowsByScene = useMemo(() => {
    const out = new Map<
      WorkspaceSceneId,
      Array<{
        taskId: string;
        dayYmd: string;
        auditorUserId: string;
        auditorName: string;
        inspectorUserId?: string;
        inspectorName: string;
        startSec: number;
        endSec: number;
        totalCount: number;
        reviewedCount: number;
        pendingCount: number;
      }>
    >();
    for (const s of SCENE_OPTIONS) out.set(s.id, []);
    for (const t of scheduleTasks) {
      if (t.dayYmd !== scheduleDay) continue;
      const arr = out.get(t.scene)!;
      arr.push({
        taskId: t.id,
        dayYmd: t.dayYmd,
        auditorUserId: t.auditorUserId,
        auditorName: nameById.get(t.auditorUserId) ?? t.auditorUserId,
        inspectorUserId: t.inspectorUserId,
        inspectorName: t.inspectorUserId ? nameById.get(t.inspectorUserId) ?? t.inspectorUserId : '',
        startSec: t.startSec,
        endSec: t.endSec,
        totalCount: t.totalCount,
        reviewedCount: t.reviewedCount,
        pendingCount: Math.max(0, t.totalCount - t.reviewedCount),
      });
    }
    for (const s of SCENE_OPTIONS) {
      out.set(
        s.id,
        (out.get(s.id) ?? []).sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec),
      );
    }
    return out;
  }, [scheduleTasks, scheduleDay, nameById]);

  const matrixHasContent = useMemo(
    () =>
      assignmentMatrix.auditorRows.some((ar) =>
        assignmentMatrix.sceneOrder.some((sc) => ar.byScene[sc]?.some((s) => s.count > 0)),
      ),
    [assignmentMatrix],
  );

  useEffect(() => {
    if (!activeAuditorId && auditors[0]) setActiveAuditorId(auditors[0].id);
  }, [auditors, activeAuditorId]);

  useEffect(() => {
    if (!scheduleDialog) return;
    // 默认将“当前任务质检员”带到弹窗里；初始为空（不自动推断现有 inspector）
    setScheduleDialogInspectorId('');
    setScheduleDialogStep('detail');
    setScheduleReassignMessage(null);
    setScheduleReassignRows([]);
  }, [scheduleDialog]);

  useEffect(() => {
    if (!activeAuditorId) return;
    setAssignRows((prev) => {
      const has = prev.some((r) => r.auditorUserId === activeAuditorId);
      return has ? prev : [...prev, newRow(activeAuditorId)];
    });
  }, [activeAuditorId]);

  const visibleRows = useMemo(
    () => assignRows.filter((r) => r.auditorUserId === activeAuditorId),
    [assignRows, activeAuditorId],
  );

  /** 在「顶部日期区间」内，按列表顺序为每个场景独立编号 task1、task2…（不同场景互不共用计数） */
  const sceneTaskIndexByRowId = useMemo(() => {
    const map = new Map<string, {taskN: number; inTopRange: boolean}>();
    if (!auditorTimeFilter) {
      for (const r of visibleRows) {
        map.set(r.id, {taskN: 0, inTopRange: false});
      }
      return map;
    }
    const {lo, hi} = dayRangeBounds(auditorTimeFilter);
    const counters: Record<WorkspaceSceneId, number> = {
      flow_post: 0,
      avatar: 0,
      device_multi_user: 0,
      report_new: 0,
    };
    for (const r of visibleRows) {
      const inTop = r.dayYmd >= lo && r.dayYmd <= hi;
      if (!inTop) {
        map.set(r.id, {taskN: 0, inTopRange: false});
        continue;
      }
      counters[r.scene] += 1;
      map.set(r.id, {taskN: counters[r.scene], inTopRange: true});
    }
    return map;
  }, [visibleRows, auditorTimeFilter]);

  const setUserRole = (userId: string, role: DemoRole) => {
    onAuth({
      ...auth,
      users: auth.users.map((u) => (u.id === userId ? {...u, role} : u)),
    });
  };

  const toggleAuditor = (key: PrimaryTab, next: boolean) => {
    const tabs = ensureOneAuditorTab({...auth.auditorTabs, [key]: next});
    onAuth({...auth, auditorTabs: tabs});
  };

  const toggleInspector = (key: InspectorTabId, next: boolean) => {
    const tabs = ensureOneInspectorTab({...auth.inspectorTabs, [key]: next});
    onAuth({...auth, inspectorTabs: tabs});
  };

  const updateRow = (
    rowId: string,
    patch: Partial<
      Pick<
        AssignRow,
        'scene' | 'dayYmd' | 'startSlot' | 'endSlot' | 'auditorUserId' | 'inspectorUserId' | 'mode'
      >
    >,
  ) => {
    setAssignRows((prev) =>
      prev.map((r) =>
        r.id === rowId
          ? {
              ...r,
              ...patch,
              scanHits: [],
              scanMessage: null,
            }
          : r,
      ),
    );
  };

  const onDetectRow = (rowId: string) => {
    const row = assignRows.find((r) => r.id === rowId);
    if (!row) return;
    const win = buildHalfHourWindow(row.dayYmd, row.startSlot, row.endSlot);
    if (!win) {
      setAssignRows((prev) =>
        prev.map((r) =>
          r.id === rowId
            ? {...r, scanHits: [], scanMessage: '请选择合法日期，且结束时段不早于起始时段。'}
            : r,
        ),
      );
      return;
    }
    const hits = collectPendingInWindow(row.scene, win, workbench);
    setAssignRows((prev) =>
      prev.map((r) =>
        r.id === rowId
          ? {
              ...r,
              scanHits: hits,
              scanMessage:
                hits.length === 0
                  ? '该场景、时段内没有「待审」记录。可尝试调整日期或半小时区间（与数据里的时间字段对齐）。'
                  : null,
            }
          : r,
      ),
    );
  };

  const onAssignRow = (rowId: string) => {
    const row = assignRows.find((r) => r.id === rowId);
    if (!row || !row.auditorUserId || row.scanHits.length === 0) return;
    onAssignPending(row.scene, row.scanHits.map((h) => h.id), row.auditorUserId, row.inspectorUserId, {
      dayYmd: row.dayYmd,
      startSlot: row.startSlot,
      endSlot: row.endSlot,
    });
    setAssignRows((prev) =>
      prev.map((r) =>
        r.id === rowId
          ? {
              ...r,
              mode: 'summary',
              scanHits: [],
              scanMessage: `已将 ${row.scanHits.length} 条待审分配给所选审核员。`,
            }
          : r,
      ),
    );
  };

  const updateScheduleTask = (taskId: string, patch: Partial<ScheduleTask>) => {
    onScheduleTasks(scheduleTasks.map((t) => (t.id === taskId ? {...t, ...patch} : t)));
  };

  const tasksForDayByScene = useMemo(() => {
    const out: Record<WorkspaceSceneId, ScheduleTask[]> = {
      flow_post: [],
      avatar: [],
      device_multi_user: [],
      report_new: [],
    };
    for (const t of scheduleTasks) {
      if (t.dayYmd !== scheduleDay) continue;
      out[t.scene].push(t);
    }
    (Object.keys(out) as WorkspaceSceneId[]).forEach((s) => {
      out[s].sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec);
    });
    return out;
  }, [scheduleTasks, scheduleDay]);

  const openCreateAt = (scene: WorkspaceSceneId, sec: number) => {
    const startSec = Math.max(0, Math.min(SECONDS_PER_DAY - 1, sec));
    const endSec = Math.min(SECONDS_PER_DAY, startSec + 45 * 60);
    setScheduleError(null);
    setScheduleCreateDialog({
      scene,
      dayYmd: scheduleDay,
      startSec,
      endSec,
      auditorUserId: auditors[0]?.id ?? '',
      inspectorUserId: '',
      totalCount: 60,
      reviewedCount: 0,
    });
  };

  const saveCreateTask = () => {
    if (!scheduleCreateDialog) return;
    const d = scheduleCreateDialog;
    if (!d.auditorUserId) return setScheduleError('请选择审核员。');
    if (d.endSec <= d.startSec) return setScheduleError('结束时间必须晚于开始时间。');
    if (d.totalCount < 0 || d.reviewedCount < 0 || d.reviewedCount > d.totalCount) {
      return setScheduleError('请保证总数 = 已审 + 待审（且为非负）。');
    }
    const exists = tasksForDayByScene[d.scene].some((t) => overlap(d.startSec, d.endSec, t.startSec, t.endSec));
    if (exists) return setScheduleError('该场景该时间段与已有任务重叠，禁止保存。');
    onScheduleTasks([
      ...scheduleTasks,
      {
        id: `task_${Date.now()}_${Math.random().toString(16).slice(2)}`,
        scene: d.scene,
        dayYmd: d.dayYmd,
        startSec: d.startSec,
        endSec: d.endSec,
        auditorUserId: d.auditorUserId,
        inspectorUserId: d.inspectorUserId || undefined,
        totalCount: d.totalCount,
        reviewedCount: d.reviewedCount,
        workPlanStatus: 'pool',
      },
    ]);
    setScheduleCreateDialog(null);
  };

  const activeTask = useMemo(
    () => (scheduleTaskDialog ? scheduleTasks.find((t) => t.id === scheduleTaskDialog.taskId) ?? null : null),
    [scheduleTaskDialog, scheduleTasks],
  );

  const activeTaskPendingCount = activeTask ? Math.max(0, activeTask.totalCount - activeTask.reviewedCount) : 0;
  const activeTaskProgressSec =
    activeTask && activeTask.totalCount > 0
      ? activeTask.startSec + Math.floor(((activeTask.endSec - activeTask.startSec) * activeTask.reviewedCount) / activeTask.totalCount)
      : activeTask?.startSec ?? 0;
  const activeTaskRemainingStart = activeTask ? Math.min(activeTask.endSec, Math.max(activeTask.startSec, activeTaskProgressSec)) : 0;
  const activeTaskRemainingDuration = activeTask ? Math.max(0, activeTask.endSec - activeTaskRemainingStart) : 0;

  const saveTaskDetail = () => {
    if (!activeTask) return;
    if (!activeTask.auditorUserId) return setScheduleError('请选择审核员。');
    if (activeTask.endSec <= activeTask.startSec) return setScheduleError('结束时间必须晚于开始时间。');
    if (activeTask.totalCount < 0 || activeTask.reviewedCount < 0 || activeTask.reviewedCount > activeTask.totalCount) {
      return setScheduleError('请保证总数 = 已审 + 待审（且为非负）。');
    }
    const exists = tasksForDayByScene[activeTask.scene].some(
      (t) => t.id !== activeTask.id && overlap(activeTask.startSec, activeTask.endSec, t.startSec, t.endSec),
    );
    if (exists) return setScheduleError('修改后时间段与其它任务重叠。');
    setScheduleError(null);
    setScheduleTaskDialog(null);
  };

  const openReassign = () => {
    if (!activeTask) return;
    const fallbackAuditor = auditors.find((a) => a.id !== activeTask.auditorUserId)?.id ?? auditors[0]?.id ?? '';
    const st = activeTaskRemainingStart;
    const ed = activeTask.endSec;
    setReassignRows([
      {
        id: `rr_${Date.now()}_${Math.random().toString(16).slice(2)}`,
        auditorUserId: fallbackAuditor,
        inspectorUserId: activeTask.inspectorUserId ?? '',
        startSec: st,
        endSec: ed,
      },
    ]);
    setScheduleError(null);
    setScheduleTaskDialog({taskId: activeTask.id, mode: 'reassign'});
  };

  const confirmReassign = () => {
    if (!activeTask) return;
    const pending = Math.max(0, activeTask.totalCount - activeTask.reviewedCount);
    if (pending <= 0) return setScheduleError('当前任务无待审，无需再分配。');
    if (activeTaskRemainingDuration <= 0) return setScheduleError('系统判断该任务剩余可分配时间为 0。');
    for (const r of reassignRows) {
      if (!r.auditorUserId) return setScheduleError('存在未选择审核员的再分配行。');
      if (r.endSec <= r.startSec) return setScheduleError('存在结束时间早于开始时间的再分配行。');
      if (r.startSec < activeTaskRemainingStart || r.endSec > activeTask.endSec) {
        return setScheduleError('再分配时间段必须落在剩余固定区间内。');
      }
    }
    // 必须连续覆盖剩余区间：第一个 start=remainStart，最后一个 end=taskEnd，相邻段首尾相接
    const sorted = [...reassignRows].sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec);
    if (sorted[0].startSec !== activeTaskRemainingStart) {
      return setScheduleError('第一段起始时间必须为剩余区间起点。');
    }
    if (sorted[sorted.length - 1].endSec !== activeTask.endSec) {
      return setScheduleError('最后一段结束时间必须为剩余区间终点。');
    }
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].startSec !== sorted[i - 1].endSec) {
        return setScheduleError('各再分配段必须首尾相接连续覆盖，不可留空或重叠。');
      }
    }
    const totalDur = sorted.reduce((s, r) => s + (r.endSec - r.startSec), 0);
    if (totalDur !== activeTaskRemainingDuration) {
      return setScheduleError('再分配时间段总长度与剩余区间不一致。');
    }
    const existingOthers = tasksForDayByScene[activeTask.scene].filter((t) => t.id !== activeTask.id);
    const created: ScheduleTask[] = [];
    const rawCounts = sorted.map((r) => (pending * (r.endSec - r.startSec)) / activeTaskRemainingDuration);
    const countsFloor = rawCounts.map((x) => Math.floor(x));
    let remain = pending - countsFloor.reduce((a, b) => a + b, 0);
    const fracOrder = rawCounts
      .map((x, i) => ({i, f: x - Math.floor(x)}))
      .sort((a, b) => b.f - a.f);
    for (let i = 0; i < fracOrder.length && remain > 0; i++, remain--) countsFloor[fracOrder[i].i] += 1;

    for (let i = 0; i < sorted.length; i++) {
      const rr = sorted[i];
      const st = rr.startSec;
      const ed = rr.endSec;
      const c = countsFloor[i];
      const nt: ScheduleTask = {
        id: `task_${Date.now()}_${i}_${Math.random().toString(16).slice(2)}`,
        scene: activeTask.scene,
        dayYmd: activeTask.dayYmd,
        startSec: st,
        endSec: ed,
        auditorUserId: rr.auditorUserId,
        inspectorUserId: rr.inspectorUserId || undefined,
        totalCount: c,
        reviewedCount: 0,
        parentId: activeTask.id,
        workPlanStatus: 'pool',
      };
      created.push(nt);
    }
    const overlapOthers = created.some((c) =>
      existingOthers.some((t) => overlap(c.startSec, c.endSec, t.startSec, t.endSec)),
    );
    if (overlapOthers) return setScheduleError('再分配后与该场景其他任务重叠，已拦截。');

    // 原任务被切成多个新任务：保留已完成段（如有）+ 新分配段
    const completedDuration = Math.max(0, activeTaskRemainingStart - activeTask.startSec);
    const hasCompletedSegment = activeTask.reviewedCount > 0 && completedDuration > 0;
    const completedTask: ScheduleTask | null = hasCompletedSegment
      ? {
          ...activeTask,
          id: `task_done_${Date.now()}_${Math.random().toString(16).slice(2)}`,
          endSec: activeTaskRemainingStart,
          totalCount: activeTask.reviewedCount,
          reviewedCount: activeTask.reviewedCount,
          parentId: activeTask.id,
          workPlanStatus: 'pool',
          plannedWorkStartSec: undefined,
          plannedWorkEndSec: undefined,
        }
      : null;

    onScheduleTasks([
      ...scheduleTasks.filter((t) => t.id !== activeTask.id),
      ...(completedTask ? [completedTask] : []),
      ...created,
    ]);
    setScheduleTaskDialog(null);
    setReassignRows([]);
    setScheduleError(null);
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-bold text-gray-900">管理面板</h1>
        <p className="mt-1 text-sm text-gray-600">
          Demo 环境：为账号分配角色，并控制审核员工作台与质检员界面的一级导航是否出现。配置保存在本机{' '}
          <code className="text-xs bg-gray-100 px-1 rounded">localStorage</code>。
        </p>
      </div>

      <section className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
        <h2 className="text-sm font-bold text-gray-900 mb-1">待审分配（按场景 + 日期 + 半小时时段）</h2>
        <p className="text-xs text-gray-500 mb-4">
          请先在上方选择<strong>日期区间</strong>与<strong>审核员</strong>。下方每一行是一条分配任务：在同一行内选择场景、行内日期与半小时时段，检测窗口内仍处于<strong>待审</strong>的条目并分配。各场景在<strong>顶部日期区间内</strong>按任务行出现顺序独立编号为
          <code className="text-[10px] bg-gray-100 px-1 rounded">task1</code>、
          <code className="text-[10px] bg-gray-100 px-1 rounded">task2</code>…（不同场景互不共用计数）。
        </p>
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-1 min-w-[260px]">
              <div className="text-xs font-bold text-gray-600">日期区间（整页范围 · 与 task 编号对应）</div>
              <DayRangeFilter value={auditorTimeFilter} onChange={setAuditorTimeFilter} />
            </div>
            <label className="flex flex-col gap-1 text-xs font-bold text-gray-600 min-w-[280px]">
              审核员
              <select
                value={activeAuditorId}
                onChange={(e) => setActiveAuditorId(e.target.value)}
                className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
              >
                <option value="">请选择审核员账号</option>
                {auditors.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}（{u.id}）
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="space-y-3">
            {visibleRows.map((row, idx) => {
              const auditorName = nameById.get(row.auditorUserId) ?? row.auditorUserId;
              const inspectorName =
                row.inspectorUserId ? nameById.get(row.inspectorUserId) ?? row.inspectorUserId : '（未指定）';
              const summary = `${sceneLabelById[row.scene]} · ${row.dayYmd} ${formatHalfHourLabel(row.startSlot)}–${formatHalfHourLabel(
                row.endSlot,
              )} · 审核员：${auditorName} · 质检员：${inspectorName}`;
              const taskInfo = sceneTaskIndexByRowId.get(row.id);
              const taskLine =
                auditorTimeFilter && taskInfo?.inTopRange && taskInfo.taskN > 0
                  ? `${sceneLabelById[row.scene]} · task${taskInfo.taskN}`
                  : `${sceneLabelById[row.scene]} · 未计入 task（请先选择顶部日期区间）`;
              return (
                <div key={row.id} className="border border-gray-100 rounded-xl p-3 bg-gray-50/40 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-gray-600 min-w-0">
                      <span className="text-gray-900">{taskLine}</span>
                      <span className="text-gray-400 font-medium ml-2">· 行序 #{idx + 1}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {row.mode === 'summary' ? (
                        <button
                          type="button"
                          onClick={() => updateRow(row.id, {mode: 'edit'})}
                          className="text-xs font-bold text-blue-600 hover:text-blue-800"
                        >
                          编辑
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={assignRows.length <= 1}
                        onClick={() => setAssignRows((prev) => prev.filter((r) => r.id !== row.id))}
                        className="text-xs font-bold text-gray-500 hover:text-gray-800 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        删除
                      </button>
                    </div>
                  </div>

                  {row.mode === 'summary' ? (
                    <div className="flex items-center justify-between gap-3 bg-white border border-gray-200 rounded-lg px-3 py-2">
                      <div className="text-sm font-bold text-gray-800 truncate">{summary}</div>
                      <button
                        type="button"
                        className="shrink-0 px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50"
                        onClick={() => updateRow(row.id, {mode: 'edit'})}
                      >
                        编辑
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                          质检员（可不选）
                          <select
                            value={row.inspectorUserId ?? ''}
                            onChange={(e) => updateRow(row.id, {inspectorUserId: e.target.value || null})}
                            className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
                          >
                            <option value="">（暂不选择）</option>
                            {inspectors.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}（{u.id}）
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
                        <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                          场景
                          <select
                            value={row.scene}
                            onChange={(e) => updateRow(row.id, {scene: e.target.value as WorkspaceSceneId})}
                            className="text-sm font-medium border border-gray-200 rounded-lg px-3 py-2 bg-white"
                          >
                            {SCENE_OPTIONS.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                          日期
                          <input
                            type="date"
                            value={row.dayYmd}
                            onChange={(e) => updateRow(row.id, {dayYmd: e.target.value})}
                            className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                          起始时刻（含）
                          <select
                            value={row.startSlot}
                            onChange={(e) => updateRow(row.id, {startSlot: Number(e.target.value)})}
                            className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
                          >
                            {slotOptions.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                          结束时刻（含该半小时）
                          <select
                            value={row.endSlot}
                            onChange={(e) => updateRow(row.id, {endSlot: Number(e.target.value)})}
                            className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
                          >
                            {slotOptions.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </>
                  )}

                  {row.mode === 'edit' ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onDetectRow(row.id)}
                          className="px-4 py-2 rounded-lg bg-gray-900 text-white text-sm font-bold hover:bg-gray-800"
                        >
                          检测未处理内容
                        </button>
                        <button
                          type="button"
                          disabled={!row.auditorUserId || row.scanHits.length === 0}
                          onClick={() => onAssignRow(row.id)}
                          className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          分配任务
                        </button>
                        <span className="text-xs text-gray-500">
                          {row.scanHits.length > 0
                            ? `命中 ${row.scanHits.length} 条`
                            : row.scanMessage
                              ? ''
                              : '可先检测再分配'}
                        </span>
                      </div>

                      {row.scanMessage ? <p className="text-xs text-gray-600">{row.scanMessage}</p> : null}

                      {row.scanHits.length > 0 ? (
                        <div className="border border-gray-100 rounded-lg overflow-hidden bg-white">
                          <div className="bg-gray-50 px-3 py-2 text-xs font-bold text-gray-600">
                            待分配列表（共 {row.scanHits.length} 条）
                          </div>
                          <ul className="max-h-56 overflow-y-auto divide-y divide-gray-100 text-xs">
                            {row.scanHits.map((h) => (
                              <li key={h.id} className="px-3 py-2 flex justify-between gap-2">
                                <span className="text-gray-800 truncate">{h.title}</span>
                                <span className="text-gray-400 shrink-0 font-mono">{h.atLabel}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </div>
              );
            })}

            <button
              type="button"
              disabled={!activeAuditorId}
              onClick={() => activeAuditorId && setAssignRows((prev) => [...prev, newRow(activeAuditorId)])}
              className="px-4 py-2 rounded-lg border border-gray-200 bg-white text-sm font-bold text-gray-700 hover:bg-gray-50"
            >
              + 新增任务行
            </button>
          </div>
        </div>
      </section>

      <section className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <div>
            <h2 className="text-sm font-bold text-gray-900 mb-1">排班总览（按日 × 秒级任务卡）</h2>
            <p className="text-xs text-gray-500">
              点击空白单元格新建任务（开始/结束精确到秒）；卡片长度按秒比例渲染。禁止同场景任务重叠；点击卡片可编辑详情或按剩余时间再分配。新建任务默认在<strong>任务池</strong>，请在顶部导航「<strong>未排时间任务</strong>」中首次保存一整段工作时间，之后在「<strong>工作时间调整</strong>」中修改。
            </p>
          </div>
          <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
            日期
            <input
              type="date"
              value={scheduleDay}
              onChange={(e) => setScheduleDay(e.target.value)}
              className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
            />
          </label>
        </div>

        <div className="overflow-x-auto -mx-1 px-1">
          <table className="min-w-max w-full text-[11px] border-collapse">
            <thead>
              <tr className="border-b border-gray-200">
                <th className="text-left font-bold text-gray-700 py-2 pr-4 sticky left-0 bg-white z-10 shadow-[2px_0_0_0_#f3f4f6] min-w-[9rem]">
                  场景
                </th>
                {Array.from({length: SLOTS_PER_DAY}, (_, slot) => (
                  <th
                    key={slot}
                    className="text-center font-bold text-gray-500 py-2 px-1 border-l border-gray-100 whitespace-nowrap min-w-[52px]"
                  >
                    {slot % 2 === 0 ? formatHalfHourLabel(slot) : ''}
                  </th>
                ))}
                <th className="text-center font-bold text-gray-500 py-2 px-1 border-l border-gray-100 whitespace-nowrap min-w-[52px]">
                  24:00
                </th>
              </tr>
            </thead>
            <tbody>
              {SCENE_OPTIONS.map((s) => {
                const rows = tasksForDayByScene[s.id];
                const slotWidth = 52;
                const timelineWidth = slotWidth * (SLOTS_PER_DAY + 1);
                const height = 76;
                return (
                  <tr key={s.id} className="border-b border-gray-100">
                    <td className="py-2 pr-4 font-medium text-gray-900 sticky left-0 bg-white z-[1] shadow-[2px_0_0_0_#f3f4f6]">
                      {s.label}
                    </td>
                    <td colSpan={SLOTS_PER_DAY + 1} className="py-2 px-2 border-l border-gray-100">
                      <div
                        className="relative rounded-lg border border-gray-200 bg-white overflow-hidden cursor-crosshair"
                        style={{
                          width: timelineWidth,
                          height,
                          backgroundImage:
                            'repeating-linear-gradient(to right, rgba(229,231,235,0.9) 0, rgba(229,231,235,0.9) 1px, transparent 1px, transparent 52px)',
                        }}
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
                          const sec = Math.floor((x / rect.width) * SECONDS_PER_DAY);
                          openCreateAt(s.id, sec);
                        }}
                      >
                        {rows.map((t) => {
                          const left = (t.startSec / SECONDS_PER_DAY) * timelineWidth;
                          const width = Math.max(8, ((t.endSec - t.startSec) / SECONDS_PER_DAY) * timelineWidth);
                          const auditorName = nameById.get(t.auditorUserId) ?? t.auditorUserId;
                          const inspectorName = t.inspectorUserId ? nameById.get(t.inspectorUserId) ?? t.inspectorUserId : '';
                          const pending = Math.max(0, t.totalCount - t.reviewedCount);
                          const committed = hasCommittedWorkPlan(t);
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setScheduleError(null);
                                setScheduleTaskDialog({taskId: t.id, mode: 'detail'});
                              }}
                              className={`absolute rounded-md border text-[10px] font-bold px-2 py-1 text-left overflow-hidden ${
                                committed
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                                  : 'border-amber-200 bg-amber-50 text-amber-950 hover:bg-amber-100'
                              }`}
                              style={{left, top: 10, width, height: 56}}
                              title={`${auditorName}${inspectorName ? ` · 质检：${inspectorName}` : ''} · ${committed ? '已排班' : '任务池'} · 已审${t.reviewedCount} 待审${pending}`}
                            >
                              <div className="truncate flex items-center gap-1">
                                <span className="truncate">{auditorName}</span>
                                <span className="shrink-0 rounded px-1 py-0.5 text-[9px] font-black bg-white/70 border border-black/5">
                                  {committed ? '已排班' : '任务池'}
                                </span>
                              </div>
                              <div className="truncate text-[10px] opacity-90">{inspectorName ? `质检：${inspectorName}` : '质检：未指定'}</div>
                              <div className="text-[10px]">
                                已审 {t.reviewedCount} / 待审 {pending}
                              </div>
                            </button>
                          );
                        })}
                        {rows.length === 0 ? (
                          <div className="absolute inset-0 flex items-center justify-center text-[10px] text-gray-400">
                            点击空白处新建任务
                          </div>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {scheduleCreateDialog ? (
          <div className="fixed inset-0 z-[220] flex items-center justify-center p-4 bg-black/45" onClick={() => setScheduleCreateDialog(null)}>
            <div
              role="dialog"
              aria-modal="true"
              className="w-full max-w-lg rounded-xl border border-gray-200 bg-white shadow-xl p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-base font-bold text-gray-900">新建任务</h3>
              {scheduleError ? <div className="text-xs text-red-600">{scheduleError}</div> : null}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                  开始时间
                  <input
                    type="time"
                    step={1}
                    value={secToHms(scheduleCreateDialog.startSec)}
                    onChange={(e) => setScheduleCreateDialog((p) => (p ? {...p, startSec: toSec(e.target.value)} : p))}
                    className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                  结束时间
                  <input
                    type="time"
                    step={1}
                    value={secToHms(scheduleCreateDialog.endSec)}
                    onChange={(e) => setScheduleCreateDialog((p) => (p ? {...p, endSec: toSec(e.target.value)} : p))}
                    className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                  审核员
                  <select
                    value={scheduleCreateDialog.auditorUserId}
                    onChange={(e) => setScheduleCreateDialog((p) => (p ? {...p, auditorUserId: e.target.value} : p))}
                    className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
                  >
                    <option value="">请选择审核员</option>
                    {auditors.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                  质检员（可不选）
                  <select
                    value={scheduleCreateDialog.inspectorUserId}
                    onChange={(e) => setScheduleCreateDialog((p) => (p ? {...p, inspectorUserId: e.target.value} : p))}
                    className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
                  >
                    <option value="">（未指定）</option>
                    {inspectors.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                  总数
                  <input
                    type="number"
                    min={0}
                    value={scheduleCreateDialog.totalCount}
                    onChange={(e) =>
                      setScheduleCreateDialog((p) =>
                        p ? {...p, totalCount: Math.max(0, Math.floor(Number(e.target.value) || 0))} : p,
                      )
                    }
                    className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                  已审
                  <input
                    type="number"
                    min={0}
                    value={scheduleCreateDialog.reviewedCount}
                    onChange={(e) =>
                      setScheduleCreateDialog((p) =>
                        p ? {...p, reviewedCount: Math.max(0, Math.floor(Number(e.target.value) || 0))} : p,
                      )
                    }
                    className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" className="px-4 py-2 rounded-lg border border-gray-200 text-sm font-bold" onClick={() => setScheduleCreateDialog(null)}>
                  取消
                </button>
                <button type="button" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-bold" onClick={saveCreateTask}>
                  保存
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {activeTask && scheduleTaskDialog ? (
          <div className="fixed inset-0 z-[220] flex items-center justify-center p-4 bg-black/45" onClick={() => setScheduleTaskDialog(null)}>
            <div
              role="dialog"
              aria-modal="true"
              className="w-full max-w-2xl rounded-xl border border-gray-200 bg-white shadow-xl p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              {scheduleTaskDialog.mode === 'detail' ? (
                <>
                  <h3 className="text-base font-bold text-gray-900">任务详情</h3>
                  {scheduleError ? <div className="text-xs text-red-600">{scheduleError}</div> : null}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                      开始时间
                      <input
                        type="time"
                        step={1}
                        value={secToHms(activeTask.startSec)}
                        onChange={(e) => updateScheduleTask(activeTask.id, {startSec: toSec(e.target.value)})}
                        className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                      结束时间
                      <input
                        type="time"
                        step={1}
                        value={secToHms(activeTask.endSec)}
                        onChange={(e) => updateScheduleTask(activeTask.id, {endSec: toSec(e.target.value)})}
                        className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                      审核员
                      <select
                        value={activeTask.auditorUserId}
                        onChange={(e) =>
                          updateScheduleTask(activeTask.id, {
                            auditorUserId: e.target.value,
                            workPlanStatus: 'pool',
                            plannedWorkStartSec: undefined,
                            plannedWorkEndSec: undefined,
                          })
                        }
                        className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
                      >
                        <option value="">请选择审核员</option>
                        {auditors.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                      质检员（可不选）
                      <select
                        value={activeTask.inspectorUserId ?? ''}
                        onChange={(e) => updateScheduleTask(activeTask.id, {inspectorUserId: e.target.value || undefined})}
                        className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
                      >
                        <option value="">（未指定）</option>
                        {inspectors.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="border border-gray-100 rounded-lg p-3 bg-gray-50">
                      <div className="text-[10px] font-bold text-gray-500">已审</div>
                      <div className="mt-1 text-2xl font-black text-gray-900 tabular-nums">{activeTask.reviewedCount}</div>
                    </div>
                    <div className="border border-gray-100 rounded-lg p-3 bg-gray-50">
                      <div className="text-[10px] font-bold text-gray-500">待审</div>
                      <div className="mt-1 text-2xl font-black text-gray-900 tabular-nums">{activeTaskPendingCount}</div>
                    </div>
                  </div>
                  <div className="text-xs text-gray-500">
                    系统自动进度点：{secToHms(activeTaskRemainingStart)}（待审 {activeTaskPendingCount} 条，剩余时段 {secToHms(activeTaskRemainingDuration)}）
                  </div>
                  <div className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-700">
                    <span className="font-bold text-gray-800">工作时间状态：</span>
                    {hasCommittedWorkPlan(activeTask) ? (
                      <span className="text-emerald-800">已排班（在「未排时间任务」或「工作时间调整」中保存的一整段）</span>
                    ) : (
                      <span className="text-amber-900">任务池（尚未保存工作时间）</span>
                    )}
                  </div>
                  <div className="flex justify-between gap-2">
                    <button
                      type="button"
                      className="px-4 py-2 rounded-lg border border-gray-200 text-sm font-bold"
                      onClick={() => setScheduleTaskDialog(null)}
                    >
                      关闭
                    </button>
                    <div className="flex gap-2">
                      <button type="button" className="px-4 py-2 rounded-lg border border-gray-200 text-sm font-bold" onClick={openReassign}>
                        再分配
                      </button>
                      <button type="button" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-bold" onClick={saveTaskDetail}>
                        保存修改
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <h3 className="text-base font-bold text-gray-900">再分配（按剩余时段切分）</h3>
                  {scheduleError ? <div className="text-xs text-red-600">{scheduleError}</div> : null}
                  <div className="text-xs text-gray-500">
                    固定剩余区间：{secToHms(activeTaskRemainingStart)} - {secToHms(activeTask.endSec)}（{secToHms(activeTaskRemainingDuration)}）
                  </div>
                  <div className="space-y-3">
                    {reassignRows.map((r) => (
                      <div key={r.id} className="border border-gray-100 rounded-xl p-3 bg-gray-50/40 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                          审核员
                          <select
                            value={r.auditorUserId}
                            onChange={(e) =>
                              setReassignRows((prev) => prev.map((x) => (x.id === r.id ? {...x, auditorUserId: e.target.value} : x)))
                            }
                            className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
                          >
                            <option value="">请选择审核员</option>
                            {auditors.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                          质检员
                          <select
                            value={r.inspectorUserId}
                            onChange={(e) =>
                              setReassignRows((prev) => prev.map((x) => (x.id === r.id ? {...x, inspectorUserId: e.target.value} : x)))
                            }
                            className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
                          >
                            <option value="">（未指定）</option>
                            {inspectors.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                          开始
                          <input
                            type="time"
                            step={1}
                            value={secToHms(r.startSec)}
                            disabled
                            onChange={(e) =>
                              setReassignRows((prev) =>
                                prev.map((x) =>
                                  x.id === r.id ? {...x, startSec: toSec(e.target.value)} : x,
                                ),
                              )
                            }
                            className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-xs font-bold text-gray-600">
                          结束
                          <input
                            type="time"
                            step={1}
                            value={secToHms(r.endSec)}
                            disabled={
                              // 最后一段终点固定；其余段可调
                              reassignRows.length > 0 && r.id === reassignRows[reassignRows.length - 1].id
                            }
                            onChange={(e) => {
                              const nextEnd = toSec(e.target.value);
                              setReassignRows((prev) => {
                                const idx = prev.findIndex((x) => x.id === r.id);
                                if (idx < 0) return prev;
                                const base = [...prev];
                                const cur = base[idx];
                                const bounded = Math.max(activeTaskRemainingStart, Math.min(activeTask.endSec, nextEnd));
                                base[idx] = {...cur, endSec: bounded};
                                // 让后续段自动承接
                                for (let j = idx + 1; j < base.length; j++) {
                                  const prevEnd = base[j - 1].endSec;
                                  base[j] = {...base[j], startSec: prevEnd, endSec: Math.max(prevEnd, base[j].endSec)};
                                }
                                // 最后一段终点固定
                                if (base.length > 0) {
                                  const last = base[base.length - 1];
                                  base[base.length - 1] = {...last, endSec: activeTask.endSec};
                                }
                                return base;
                              });
                            }}
                            className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white disabled:bg-gray-50"
                          />
                        </label>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="px-4 py-2 rounded-lg border border-gray-200 bg-white text-sm font-bold text-gray-700 hover:bg-gray-50"
                      onClick={() =>
                        setReassignRows((prev) => {
                          const nextId = `rr_${Date.now()}_${Math.random().toString(16).slice(2)}`;
                          if (prev.length === 0) {
                            return [
                              {
                                id: nextId,
                                auditorUserId: auditors[0]?.id ?? '',
                                inspectorUserId: '',
                                startSec: activeTaskRemainingStart,
                                endSec: activeTask.endSec,
                              },
                            ];
                          }
                          // 追加一行：把最后一段一分为二（默认按中点切）
                          const copy = [...prev];
                          const last = copy[copy.length - 1];
                          const mid = Math.max(last.startSec + 1, Math.floor((last.startSec + last.endSec) / 2));
                          copy[copy.length - 1] = {...last, endSec: mid};
                          copy.push({
                            id: nextId,
                            auditorUserId: auditors[0]?.id ?? '',
                            inspectorUserId: '',
                            startSec: mid,
                            endSec: activeTask.endSec,
                          });
                          return copy;
                        })
                      }
                    >
                      + 新增切分行
                    </button>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      className="px-4 py-2 rounded-lg border border-gray-200 text-sm font-bold"
                      onClick={() => setScheduleTaskDialog((p) => (p ? {...p, mode: 'detail'} : p))}
                    >
                      返回详情
                    </button>
                    <button type="button" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-bold" onClick={confirmReassign}>
                      确认再分配
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        ) : null}
      </section>

      <section className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
        <h2 className="text-sm font-bold text-gray-900 mb-4">账号与角色</h2>
        <div className="divide-y divide-gray-100 rounded-lg border border-gray-100 overflow-hidden">
          {auth.users.map((u) => (
            <div key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-3 bg-gray-50/50">
              <div className="flex-1 min-w-[120px]">
                <div className="font-bold text-gray-900">{u.name}</div>
                <div className="text-[11px] text-gray-400 font-mono">{u.id}</div>
              </div>
              <select
                value={u.role}
                onChange={(e) => setUserRole(u.id, e.target.value as DemoRole)}
                className="text-sm font-bold border border-gray-200 rounded-lg px-3 py-2 bg-white text-gray-800"
              >
                {ROLES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
        <h2 className="text-sm font-bold text-gray-900 mb-1">审核员工作台 · 一级导航</h2>
        <p className="text-xs text-gray-500 mb-4">控制「待审 / 已审 / 质检反馈」是否在侧栏显示；至少保留一项。</p>
        <div className="flex flex-wrap gap-4">
          {(Object.keys(AUDITOR_LABELS) as PrimaryTab[]).map((key) => (
            <label key={key} className="flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={auth.auditorTabs[key]}
                onChange={(e) => toggleAuditor(key, e.target.checked)}
                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              {AUDITOR_LABELS[key]}
            </label>
          ))}
        </div>
      </section>

      <section className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
        <h2 className="text-sm font-bold text-gray-900 mb-1">质检员界面 · 一级导航</h2>
        <p className="text-xs text-gray-500 mb-4">控制「待质检 / 已质检 / 已反馈」是否在侧栏显示；至少保留一项。</p>
        <div className="flex flex-wrap gap-4">
          {(Object.keys(INSPECTOR_LABELS) as InspectorTabId[]).map((key) => (
            <label key={key} className="flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={auth.inspectorTabs[key]}
                onChange={(e) => toggleInspector(key, e.target.checked)}
                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              {INSPECTOR_LABELS[key]}
            </label>
          ))}
        </div>
      </section>

      <section className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
        <h2 className="text-sm font-bold text-gray-900 mb-1">已分配任务总览</h2>
        <p className="text-xs text-gray-500 mb-4">
          <strong>行</strong>为工作台场景，<strong>列</strong>为审核员姓名。每个时段块显示该窗口下已分配<strong>待审</strong>条数；点击<strong>整块时段区域</strong>后会弹出<strong>二次确认</strong>对话框，确认后取消该时段下全部条目的分配，条目回到未分配状态（所有审核员在待审中可见）。
        </p>
        {!matrixHasContent ? (
          <p className="text-xs text-gray-500">当前暂无已分配的待审条目。</p>
        ) : (
          <div className="overflow-x-auto -mx-1 px-1">
            <table className="min-w-max w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="text-left font-bold text-gray-700 py-2 pr-4 sticky left-0 bg-white z-10 shadow-[2px_0_0_0_#f3f4f6] min-w-[7rem]">
                    工作台场景
                  </th>
                  {assignmentMatrix.auditorRows.map((ar) => (
                    <th
                      key={ar.auditorId}
                      className="text-left font-bold text-gray-700 py-2 px-2 border-l border-gray-100 align-bottom min-w-[10rem]"
                    >
                      {ar.displayName}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {assignmentMatrix.sceneOrder.map((sc) => (
                  <tr key={sc} className="border-b border-gray-100">
                    <td className="py-2 pr-4 font-medium text-gray-900 sticky left-0 bg-white z-[1] shadow-[2px_0_0_0_#f3f4f6]">
                      {sceneLabelById[sc]}
                    </td>
                    {assignmentMatrix.auditorRows.map((ar) => {
                      const slots = ar.byScene[sc] ?? [];
                      return (
                        <td key={ar.auditorId} className="py-2 px-2 border-l border-gray-100 align-top">
                          {slots.length === 0 ? (
                            <span className="text-gray-300">—</span>
                          ) : (
                            <div className="flex flex-col gap-2 min-w-[10.5rem]">
                              {slots.map((slot) => (
                                <button
                                  key={slot.bucketKey}
                                  type="button"
                                  className="w-full text-left rounded-lg border border-gray-200 bg-gray-50/90 px-2 py-1.5 space-y-1 hover:border-blue-300 hover:bg-blue-50/40 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-300 focus:ring-offset-1"
                                  onClick={() =>
                                    setUnassignDialog({
                                      scene: sc,
                                      itemIds: slot.itemIds,
                                      windowLabel: slot.windowLabel,
                                      count: slot.count,
                                      sceneLabel: sceneLabelById[sc],
                                      auditorDisplayName: ar.displayName,
                                    })
                                  }
                                >
                                  <div className="text-[11px] text-gray-600 leading-snug">{slot.windowLabel}</div>
                                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                    <span className="text-[10px] text-gray-500 shrink-0">待审</span>
                                    <span className="text-sm font-bold text-blue-600 tabular-nums">{slot.count}</span>
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {unassignDialog ? (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/45"
          role="presentation"
          onClick={() => setUnassignDialog(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="unassign-dialog-title"
            className="w-full max-w-md rounded-xl border border-gray-200 bg-white shadow-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 id="unassign-dialog-title" className="text-base font-bold text-gray-900">
                二次确认
              </h3>
              <p className="mt-2 text-sm text-gray-700">是否要取消该项分配？</p>
              <dl className="mt-3 space-y-1.5 text-xs text-gray-600 border border-gray-100 rounded-lg p-3 bg-gray-50">
                <div className="flex gap-2">
                  <dt className="shrink-0 font-bold text-gray-500">场景</dt>
                  <dd>{unassignDialog.sceneLabel}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="shrink-0 font-bold text-gray-500">审核员</dt>
                  <dd>{unassignDialog.auditorDisplayName}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="shrink-0 font-bold text-gray-500">时段</dt>
                  <dd className="break-words">{unassignDialog.windowLabel}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="shrink-0 font-bold text-gray-500">条数</dt>
                  <dd className="tabular-nums font-bold text-gray-900">{unassignDialog.count}</dd>
                </div>
              </dl>
              <p className="text-[11px] text-gray-500">确认后，上述待审将取消分配，所有审核员在待审列表中可见。</p>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                className="px-4 py-2 rounded-lg border border-gray-200 text-sm font-bold text-gray-700 hover:bg-gray-50"
                onClick={() => setUnassignDialog(null)}
              >
                返回
              </button>
              <button
                type="button"
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-bold hover:bg-red-700"
                onClick={() => {
                  onUnassignPending(unassignDialog.scene, unassignDialog.itemIds);
                  setUnassignDialog(null);
                }}
              >
                确认取消分配
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
