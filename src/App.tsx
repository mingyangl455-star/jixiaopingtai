/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {useEffect, useMemo, useState} from 'react';
import {
  ShieldAlert,
  User,
  Search,
  LayoutDashboard,
  ClipboardCheck,
  BarChart3,
  Settings,
  Inbox,
} from 'lucide-react';
import {flowPostToLegacy} from './adapters/flowPostAdapter';
import {ModerationCard} from './components/ModerationCard';
import {InspectorDashboard, StatItem} from './components/InspectorDashboard';
import {WorkbenchSidebar} from './components/WorkbenchSidebar';
import {InspectorWorkbenchSidebar} from './components/InspectorWorkbenchSidebar';
import {AdminPanel} from './components/AdminPanel';
import {WorkTimeHub} from './components/WorkTimeHub';
import {activeUser, loadAuthState, saveAuthState} from './demo/demoAuth';
import type {InspectorTabId} from './demo/authTypes';
import {AvatarReviewCard} from './components/AvatarReviewCard';
import {DeviceMultiUserTable} from './components/DeviceMultiUserTable';
import {ReportNewTable} from './components/ReportNewTable';
import {DayRangeFilter, type DayRange} from './components/DayRangeFilter';
import {PAGE_SIZE, SCENE_OPTIONS} from './workbench/constants';
import {dayInRange, rowDayForFilter} from './workbench/dateFilter';
import {filterRowsForAuditorPendingPaging} from './workbench/assignmentWindow';
import {clampPendingPage, loadPersisted, maxPageFromPendingCount, savePersisted} from './workbench/persist';
import type {
  AvatarItem,
  DeviceMultiUserRow,
  DisposalAction,
  FlowPost,
  PrimaryTab,
  QaInspectorRemarkEntry,
  QaResult,
  ReportNewRow,
  WorkspaceSceneId,
} from './workbench/types';
import type {ScheduleTask} from './workbench/scheduleTask';
import {normalizeScheduleTasks} from './workbench/scheduleTask';

const AUDITORS = ['Auditor_001', 'Auditor_002', 'Auditor_003', 'Auditor_007'];

function matchesInspectorTab<T extends {queueStatus: string; qaInspected?: boolean; qaResult?: string}>(
  row: T,
  tab: InspectorTabId,
): boolean {
  if (row.queueStatus !== 'reviewed') return false;
  if (tab === 'pending_qc') return !row.qaInspected;
  if (tab === 'done_qc') return !!row.qaInspected;
  return false;
}

function matchesInspectorDoneSubFilter<T extends {qaResult?: string}>(
  row: T,
  sub: 'all' | 'passed' | 'feedback',
): boolean {
  if (sub === 'all') return true;
  if (sub === 'passed') return row.qaResult === 'qualified';
  return row.qaResult === 'unqualified';
}

function pendingSlice<T extends {queueStatus: string; id: string}>(list: T[], page: number): T[] {
  const pend = list.filter((x) => x.queueStatus === 'pending');
  const start = page * PAGE_SIZE;
  return pend.slice(start, start + PAGE_SIZE);
}

function dayRangeBounds(dr: DayRange): {lo: string; hi: string} {
  return dr.start <= dr.end ? {lo: dr.start, hi: dr.end} : {lo: dr.end, hi: dr.start};
}

export default function App() {
  const [flowPosts, setFlowPosts] = useState<FlowPost[]>(() => loadPersisted().flowPosts);
  const [avatarItems, setAvatarItems] = useState<AvatarItem[]>(() => loadPersisted().avatarItems);
  const [deviceMultiItems, setDeviceMultiItems] = useState<DeviceMultiUserRow[]>(() => loadPersisted().deviceMultiItems);
  const [reportNewItems, setReportNewItems] = useState<ReportNewRow[]>(() => loadPersisted().reportNewItems);
  const [pendingPage, setPendingPage] = useState(() => loadPersisted().pendingPage);

  const [auth, setAuth] = useState(loadAuthState);
  const [view, setView] = useState<'moderator' | 'inspector' | 'dashboard' | 'admin' | 'worktime'>('moderator');
  const [primaryTab, setPrimaryTab] = useState<PrimaryTab>('pending');
  const [inspectorTab, setInspectorTab] = useState<InspectorTabId>('pending_qc');
  const [workspaceScene, setWorkspaceScene] = useState<WorkspaceSceneId>('flow_post');
  /** 质检员「待质检」分页（与审核员待审 PAGE_SIZE 一致） */
  const [inspectorQcPage, setInspectorQcPage] = useState<Record<WorkspaceSceneId, number>>({
    flow_post: 0,
    avatar: 0,
    device_multi_user: 0,
    report_new: 0,
  });
  const [reviewSub, setReviewSub] = useState<'all' | 'problem' | 'clean'>('all');
  /** 质检员「已质检」：右上角区分已通过 / 已反馈（不合格） */
  const [inspectorDoneSub, setInspectorDoneSub] = useState<'all' | 'passed' | 'feedback'>('all');

  const [draftFlow, setDraftFlow] = useState<Record<string, DisposalAction>>({});
  const [draftAvatar, setDraftAvatar] = useState<Record<string, DisposalAction>>({});
  const [draftDevice, setDraftDevice] = useState<Record<string, DisposalAction>>({});
  const [draftReport, setDraftReport] = useState<Record<string, DisposalAction>>({});

  const [filterAuditor, setFilterAuditor] = useState<string>(AUDITORS[3]);
  const [dayRange, setDayRange] = useState<DayRange | null>(null);
  /** 审核员：按「分配窗口」在当前日期区间内拆分 task1/task2…（每场景独立） */
  const [auditorTaskIndex, setAuditorTaskIndex] = useState<Record<WorkspaceSceneId, number>>({
    flow_post: 0,
    avatar: 0,
    device_multi_user: 0,
    report_new: 0,
  });

  /** 待审「已全部审核」二次确认：无处置=本页全部无问题；有处置=确认本页审核完成 */
  const [dialog, setDialog] = useState<null | 'batch-clean' | 'batch-with-disposals'>(null);

  const currentUser = activeUser(auth);

  const SCHEDULE_TASKS_KEY = 'demo_schedule_tasks_v1';
  const loadScheduleTasks = (): ScheduleTask[] => {
    try {
      const raw = localStorage.getItem(SCHEDULE_TASKS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return normalizeScheduleTasks(parsed);
    } catch {
      return [];
    }
  };
  const [scheduleTasks, setScheduleTasks] = useState<ScheduleTask[]>(() => {
    const loaded = loadScheduleTasks();
    if (loaded.length > 0) return loaded;
    // 初始演示任务
    return [
      {
        id: 't_seed_1',
        scene: 'flow_post',
        dayYmd: '2026-03-23',
        startSec: 0,
        endSec: 3600,
        auditorUserId: 'u_auditor',
        inspectorUserId: 'u_inspector',
        totalCount: 100,
        reviewedCount: 40,
        plannedWorkStartSec: 9 * 3600,
        plannedWorkEndSec: 10 * 3600,
        workPlanStatus: 'scheduled',
      },
    ];
  });

  useEffect(() => {
    try {
      localStorage.setItem(SCHEDULE_TASKS_KEY, JSON.stringify(scheduleTasks));
    } catch {
      /* ignore */
    }
  }, [scheduleTasks]);

  useEffect(() => {
    saveAuthState(auth);
  }, [auth]);

  useEffect(() => {
    const u = activeUser(auth);
    if (!u) return;
    if (u.role === 'auditor') {
      setView((v) => (v === 'inspector' || v === 'dashboard' || v === 'admin' ? 'moderator' : v));
    } else if (u.role === 'inspector') {
      setView((v) =>
        v === 'moderator' || v === 'dashboard' || v === 'admin' || v === 'worktime' ? 'inspector' : v,
      );
    }
  }, [auth.activeUserId, auth.users]);

  useEffect(() => {
    if (!auth.auditorTabs[primaryTab]) {
      const first = (['pending', 'reviewed', 'inspected'] as const).find((t) => auth.auditorTabs[t]);
      if (first) setPrimaryTab(first);
    }
  }, [auth.auditorTabs, primaryTab]);

  useEffect(() => {
    if (!auth.inspectorTabs[inspectorTab]) {
      const first = (['pending_qc', 'done_qc'] as const).find((t) => auth.inspectorTabs[t]);
      if (first) setInspectorTab(first);
    }
  }, [auth.inspectorTabs, inspectorTab]);

  useEffect(() => {
    if (inspectorTab !== 'done_qc') setInspectorDoneSub('all');
  }, [inspectorTab]);

  useEffect(() => {
    setInspectorQcPage((p) => ({...p, [workspaceScene]: 0}));
  }, [workspaceScene]);

  useEffect(() => {
    setInspectorQcPage((p) => ({...p, flow_post: 0}));
  }, [filterAuditor]);

  useEffect(() => {
    savePersisted({
      v: 2,
      flowPosts,
      avatarItems,
      deviceMultiItems,
      reportNewItems,
      pendingPage,
    });
  }, [flowPosts, avatarItems, deviceMultiItems, reportNewItems, pendingPage]);

  const visibleFlowPosts = useMemo(
    () => flowPosts.filter((p) => dayInRange(rowDayForFilter('flow_post', p), dayRange)),
    [flowPosts, dayRange],
  );
  const visibleAvatarItems = useMemo(
    () => avatarItems.filter((p) => dayInRange(rowDayForFilter('avatar', p), dayRange)),
    [avatarItems, dayRange],
  );
  const visibleDeviceMultiItems = useMemo(
    () => deviceMultiItems.filter((p) => dayInRange(rowDayForFilter('device_multi_user', p), dayRange)),
    [deviceMultiItems, dayRange],
  );
  const visibleReportNewItems = useMemo(
    () => reportNewItems.filter((p) => dayInRange(rowDayForFilter('report_new', p), dayRange)),
    [reportNewItems, dayRange],
  );

  const isAuditorUser = currentUser?.role === 'auditor';

  type AssignedWin = {key: string; day: string; start: number; end: number; label: string};
  const tasksByScene = useMemo(() => {
    const empty: Record<WorkspaceSceneId, AssignedWin[]> = {
      flow_post: [],
      avatar: [],
      device_multi_user: [],
      report_new: [],
    };
    if (!isAuditorUser || !dayRange) return empty;
    const {lo, hi} = dayRangeBounds(dayRange);
    const push = <T extends {queueStatus: string; assignedAuditorUserId?: string; assignedWindowDay?: string; assignedWindowStartSlot?: number; assignedWindowEndSlot?: number}>(
      scene: WorkspaceSceneId,
      rows: T[],
    ) => {
      const map = new Map<string, AssignedWin>();
      for (const r of rows) {
        if (r.queueStatus !== 'pending') continue;
        if (!r.assignedAuditorUserId || r.assignedAuditorUserId !== auth.activeUserId) continue;
        const day = r.assignedWindowDay;
        const start = r.assignedWindowStartSlot;
        const end = r.assignedWindowEndSlot;
        if (!day || start == null || end == null) continue;
        if (day < lo || day > hi) continue;
        const key = `${day}|${start}|${end}`;
        if (!map.has(key)) {
          map.set(key, {key, day, start, end, label: `${day} ${start}-${end}`});
        }
      }
      empty[scene] = Array.from(map.values()).sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start || a.end - b.end);
    };
    push('flow_post', flowPosts);
    push('avatar', avatarItems);
    push('device_multi_user', deviceMultiItems);
    push('report_new', reportNewItems);
    return empty;
  }, [isAuditorUser, dayRange, flowPosts, avatarItems, deviceMultiItems, reportNewItems, auth.activeUserId]);

  useEffect(() => {
    // 日期区间/场景变化时，确保 task 下标不越界
    setAuditorTaskIndex((prev) => {
      const next = {...prev};
      (Object.keys(next) as WorkspaceSceneId[]).forEach((sc) => {
        const max = Math.max(0, (tasksByScene[sc]?.length ?? 0) - 1);
        next[sc] = Math.min(next[sc] ?? 0, max);
      });
      return next;
    });
  }, [tasksByScene]);

  const activeSceneTasks = tasksByScene[workspaceScene] ?? [];
  const activeTask = isAuditorUser && dayRange ? activeSceneTasks[auditorTaskIndex[workspaceScene] ?? 0] : undefined;

  const applyActiveTaskFilter = <T extends {assignedWindowDay?: string; assignedWindowStartSlot?: number; assignedWindowEndSlot?: number}>(rows: T[]): T[] => {
    if (!isAuditorUser || !dayRange || !activeTask) return rows;
    return rows.filter(
      (r) =>
        r.assignedWindowDay === activeTask.day &&
        r.assignedWindowStartSlot === activeTask.start &&
        r.assignedWindowEndSlot === activeTask.end,
    );
  };

  const flowPostsForPendingPaging = useMemo(
    () =>
      applyActiveTaskFilter(
        filterRowsForAuditorPendingPaging<FlowPost>(visibleFlowPosts, Boolean(isAuditorUser), auth.activeUserId),
      ),
    [visibleFlowPosts, isAuditorUser, auth.activeUserId, activeTask?.key, dayRange],
  );
  const avatarItemsForPendingPaging = useMemo(
    () =>
      applyActiveTaskFilter(
        filterRowsForAuditorPendingPaging<AvatarItem>(visibleAvatarItems, Boolean(isAuditorUser), auth.activeUserId),
      ),
    [visibleAvatarItems, isAuditorUser, auth.activeUserId, activeTask?.key, dayRange],
  );
  const deviceItemsForPendingPaging = useMemo(
    () =>
      applyActiveTaskFilter(
        filterRowsForAuditorPendingPaging<DeviceMultiUserRow>(visibleDeviceMultiItems, Boolean(isAuditorUser), auth.activeUserId),
      ),
    [visibleDeviceMultiItems, isAuditorUser, auth.activeUserId, activeTask?.key, dayRange],
  );
  const reportItemsForPendingPaging = useMemo(
    () =>
      applyActiveTaskFilter(
        filterRowsForAuditorPendingPaging<ReportNewRow>(visibleReportNewItems, Boolean(isAuditorUser), auth.activeUserId),
      ),
    [visibleReportNewItems, isAuditorUser, auth.activeUserId, activeTask?.key, dayRange],
  );

  const pendingFlow = useMemo(
    () => flowPostsForPendingPaging.filter((p) => p.queueStatus === 'pending'),
    [flowPostsForPendingPaging],
  );
  const pendingAvatar = useMemo(
    () => avatarItemsForPendingPaging.filter((p) => p.queueStatus === 'pending'),
    [avatarItemsForPendingPaging],
  );
  const pendingDevice = useMemo(
    () => deviceItemsForPendingPaging.filter((p) => p.queueStatus === 'pending'),
    [deviceItemsForPendingPaging],
  );
  const pendingReport = useMemo(
    () => reportItemsForPendingPaging.filter((p) => p.queueStatus === 'pending'),
    [reportItemsForPendingPaging],
  );

  const flowPageSafe = clampPendingPage(pendingPage.flow_post, pendingFlow.length);
  const avatarPageSafe = clampPendingPage(pendingPage.avatar, pendingAvatar.length);
  const devicePageSafe = clampPendingPage(pendingPage.device_multi_user, pendingDevice.length);
  const reportPageSafe = clampPendingPage(pendingPage.report_new, pendingReport.length);

  useEffect(() => {
    if (flowPageSafe !== pendingPage.flow_post) {
      setPendingPage((p) => ({...p, flow_post: flowPageSafe}));
    }
  }, [flowPageSafe, pendingPage.flow_post]);

  useEffect(() => {
    if (avatarPageSafe !== pendingPage.avatar) {
      setPendingPage((p) => ({...p, avatar: avatarPageSafe}));
    }
  }, [avatarPageSafe, pendingPage.avatar]);

  useEffect(() => {
    if (devicePageSafe !== pendingPage.device_multi_user) {
      setPendingPage((p) => ({...p, device_multi_user: devicePageSafe}));
    }
  }, [devicePageSafe, pendingPage.device_multi_user]);

  useEffect(() => {
    if (reportPageSafe !== pendingPage.report_new) {
      setPendingPage((p) => ({...p, report_new: reportPageSafe}));
    }
  }, [reportPageSafe, pendingPage.report_new]);

  useEffect(() => {
    setDraftFlow({});
    setDraftAvatar({});
    setDraftDevice({});
    setDraftReport({});
  }, [primaryTab, workspaceScene]);

  const dashboardPosts = useMemo(() => visibleFlowPosts.map((p) => flowPostToLegacy(p)), [visibleFlowPosts]);

  const totalAuditedCount = useMemo(() => {
    const n = (rows: {queueStatus: string}[]) => rows.filter((x) => x.queueStatus === 'reviewed').length;
    return n(visibleFlowPosts) + n(visibleAvatarItems) + n(visibleDeviceMultiItems) + n(visibleReportNewItems);
  }, [visibleFlowPosts, visibleAvatarItems, visibleDeviceMultiItems, visibleReportNewItems]);

  const totalPendingCount = useMemo(
    () => pendingFlow.length + pendingAvatar.length + pendingDevice.length + pendingReport.length,
    [pendingFlow, pendingAvatar, pendingDevice, pendingReport],
  );

  /** 侧栏场景标签：随当前「任务状态」展示各场景条数 */
  const sceneCountsForPrimaryTab = useMemo(() => {
    const count = <T extends {queueStatus: string; qaInspected?: boolean; qaResult?: string; assignedAuditorUserId?: string}>(
      rows: T[],
    ) => {
      if (primaryTab === 'pending') {
        const pend = rows.filter((r) => r.queueStatus === 'pending');
        if (!isAuditorUser) return pend.length;
        return pend.filter((r) => !r.assignedAuditorUserId || r.assignedAuditorUserId === auth.activeUserId).length;
      }
      if (primaryTab === 'reviewed') return rows.filter((r) => r.queueStatus === 'reviewed').length;
      return rows.filter((r) => r.qaResult === 'unqualified').length;
    };
    return {
      flow_post: count(visibleFlowPosts),
      avatar: count(visibleAvatarItems),
      device_multi_user: count(visibleDeviceMultiItems),
      report_new: count(visibleReportNewItems),
    };
  }, [primaryTab, visibleFlowPosts, visibleAvatarItems, visibleDeviceMultiItems, visibleReportNewItems, isAuditorUser, auth.activeUserId]);

  const runFlowBatchCommit = () => {
    const page = pendingPage.flow_post;
    const slice = pendingSlice<FlowPost>(flowPostsForPendingPaging, page);
    const ids = new Set(slice.map((p) => p.id));
    if (ids.size === 0) {
      setDialog(null);
      return;
    }

    const next = flowPosts.map((p) => {
      if (!ids.has(p.id)) return p;
      const d = draftFlow[p.id];
      return {
        ...p,
        queueStatus: 'reviewed' as const,
        reviewClass: d ? ('problem' as const) : ('clean' as const),
        disposalAtReview: d,
        assignedAuditorUserId: undefined,
        assignedWindowDay: undefined,
        assignedWindowStartSlot: undefined,
        assignedWindowEndSlot: undefined,
      };
    });
    const pendVisible = filterRowsForAuditorPendingPaging(
      next.filter((p) => dayInRange(rowDayForFilter('flow_post', p), dayRange)),
      Boolean(isAuditorUser),
      auth.activeUserId,
    ).filter((p) => p.queueStatus === 'pending').length;
    setFlowPosts(next);
    setPendingPage((pp) => ({...pp, flow_post: clampPendingPage(pp.flow_post + 1, pendVisible)}));
    setDraftFlow({});
    setDialog(null);
  };

  const runAvatarBatchCommit = () => {
    const page = pendingPage.avatar;
    const slice = pendingSlice<AvatarItem>(avatarItemsForPendingPaging, page);
    const ids = new Set(slice.map((p) => p.id));
    if (ids.size === 0) {
      setDialog(null);
      return;
    }

    const next = avatarItems.map((p) => {
      if (!ids.has(p.id)) return p;
      const d = draftAvatar[p.id];
      return {
        ...p,
        queueStatus: 'reviewed' as const,
        reviewClass: d ? ('problem' as const) : ('clean' as const),
        disposalAtReview: d,
        assignedAuditorUserId: undefined,
        assignedWindowDay: undefined,
        assignedWindowStartSlot: undefined,
        assignedWindowEndSlot: undefined,
      };
    });
    const pendVisible = filterRowsForAuditorPendingPaging(
      next.filter((p) => dayInRange(rowDayForFilter('avatar', p), dayRange)),
      Boolean(isAuditorUser),
      auth.activeUserId,
    ).filter((p) => p.queueStatus === 'pending').length;
    setAvatarItems(next);
    setPendingPage((pp) => ({...pp, avatar: clampPendingPage(pp.avatar + 1, pendVisible)}));
    setDraftAvatar({});
    setDialog(null);
  };

  const runDeviceMultiBatchCommit = () => {
    const page = pendingPage.device_multi_user;
    const slice = pendingSlice<DeviceMultiUserRow>(deviceItemsForPendingPaging, page);
    const ids = new Set(slice.map((p) => p.id));
    if (ids.size === 0) {
      setDialog(null);
      return;
    }
    const next = deviceMultiItems.map((p) => {
      if (!ids.has(p.id)) return p;
      const d = draftDevice[p.id];
      return {
        ...p,
        queueStatus: 'reviewed' as const,
        reviewClass: d ? ('problem' as const) : ('clean' as const),
        disposalAtReview: d,
        assignedAuditorUserId: undefined,
        assignedWindowDay: undefined,
        assignedWindowStartSlot: undefined,
        assignedWindowEndSlot: undefined,
      };
    });
    const pendVisible = filterRowsForAuditorPendingPaging(
      next.filter((p) => dayInRange(rowDayForFilter('device_multi_user', p), dayRange)),
      Boolean(isAuditorUser),
      auth.activeUserId,
    ).filter((p) => p.queueStatus === 'pending').length;
    setDeviceMultiItems(next);
    setPendingPage((pp) => ({...pp, device_multi_user: clampPendingPage(pp.device_multi_user + 1, pendVisible)}));
    setDraftDevice({});
    setDialog(null);
  };

  const runReportNewBatchCommit = () => {
    const page = pendingPage.report_new;
    const slice = pendingSlice<ReportNewRow>(reportItemsForPendingPaging, page);
    const ids = new Set(slice.map((p) => p.id));
    if (ids.size === 0) {
      setDialog(null);
      return;
    }
    const next = reportNewItems.map((p) => {
      if (!ids.has(p.id)) return p;
      const d = draftReport[p.id];
      return {
        ...p,
        queueStatus: 'reviewed' as const,
        reviewClass: d ? ('problem' as const) : ('clean' as const),
        disposalAtReview: d,
        assignedAuditorUserId: undefined,
        assignedWindowDay: undefined,
        assignedWindowStartSlot: undefined,
        assignedWindowEndSlot: undefined,
      };
    });
    const pendVisible = filterRowsForAuditorPendingPaging(
      next.filter((p) => dayInRange(rowDayForFilter('report_new', p), dayRange)),
      Boolean(isAuditorUser),
      auth.activeUserId,
    ).filter((p) => p.queueStatus === 'pending').length;
    setReportNewItems(next);
    setPendingPage((pp) => ({...pp, report_new: clampPendingPage(pp.report_new + 1, pendVisible)}));
    setDraftReport({});
    setDialog(null);
  };

  const onClickFinishBatch = () => {
    switch (workspaceScene) {
      case 'flow_post': {
        const slice = pendingSlice<FlowPost>(flowPostsForPendingPaging, pendingPage.flow_post);
        const hasDisposal = slice.some((p) => draftFlow[p.id]);
        setDialog(hasDisposal ? 'batch-with-disposals' : 'batch-clean');
        break;
      }
      case 'avatar': {
        const slice = pendingSlice<AvatarItem>(avatarItemsForPendingPaging, pendingPage.avatar);
        const hasDisposal = slice.some((p) => draftAvatar[p.id]);
        setDialog(hasDisposal ? 'batch-with-disposals' : 'batch-clean');
        break;
      }
      case 'device_multi_user': {
        const slice = pendingSlice<DeviceMultiUserRow>(deviceItemsForPendingPaging, pendingPage.device_multi_user);
        const hasDisposal = slice.some((p) => draftDevice[p.id]);
        setDialog(hasDisposal ? 'batch-with-disposals' : 'batch-clean');
        break;
      }
      case 'report_new': {
        const slice = pendingSlice<ReportNewRow>(reportItemsForPendingPaging, pendingPage.report_new);
        const hasDisposal = slice.some((p) => draftReport[p.id]);
        setDialog(hasDisposal ? 'batch-with-disposals' : 'batch-clean');
        break;
      }
      default:
        break;
    }
  };

  const confirmDialogSubmit = () => {
    switch (workspaceScene) {
      case 'flow_post':
        runFlowBatchCommit();
        break;
      case 'avatar':
        runAvatarBatchCommit();
        break;
      case 'device_multi_user':
        runDeviceMultiBatchCommit();
        break;
      case 'report_new':
        runReportNewBatchCommit();
        break;
      default:
        break;
    }
  };

  const reviewedFlow = useMemo(() => {
    return visibleFlowPosts.filter((p) => {
      if (p.queueStatus !== 'reviewed') return false;
      if (reviewSub === 'problem') return p.reviewClass === 'problem';
      if (reviewSub === 'clean') return p.reviewClass === 'clean';
      return true;
    });
  }, [visibleFlowPosts, reviewSub]);

  const reviewedAvatar = useMemo(() => {
    return visibleAvatarItems.filter((p) => {
      if (p.queueStatus !== 'reviewed') return false;
      if (reviewSub === 'problem') return p.reviewClass === 'problem';
      if (reviewSub === 'clean') return p.reviewClass === 'clean';
      return true;
    });
  }, [visibleAvatarItems, reviewSub]);

  const reviewedDevice = useMemo(() => {
    return visibleDeviceMultiItems.filter((p) => {
      if (p.queueStatus !== 'reviewed') return false;
      if (reviewSub === 'problem') return p.reviewClass === 'problem';
      if (reviewSub === 'clean') return p.reviewClass === 'clean';
      return true;
    });
  }, [visibleDeviceMultiItems, reviewSub]);

  const reviewedReport = useMemo(() => {
    return visibleReportNewItems.filter((p) => {
      if (p.queueStatus !== 'reviewed') return false;
      if (reviewSub === 'problem') return p.reviewClass === 'problem';
      if (reviewSub === 'clean') return p.reviewClass === 'clean';
      return true;
    });
  }, [visibleReportNewItems, reviewSub]);

  /** 质检反馈：仅展示质检判定为「不合格」的条目 */
  const inspectedFlow = useMemo(() => visibleFlowPosts.filter((p) => p.qaResult === 'unqualified'), [visibleFlowPosts]);
  const inspectedAvatar = useMemo(() => visibleAvatarItems.filter((p) => p.qaResult === 'unqualified'), [visibleAvatarItems]);
  const inspectedDevice = useMemo(() => visibleDeviceMultiItems.filter((p) => p.qaResult === 'unqualified'), [visibleDeviceMultiItems]);
  const inspectedReport = useMemo(() => visibleReportNewItems.filter((p) => p.qaResult === 'unqualified'), [visibleReportNewItems]);

  const inspectorSceneCounts = useMemo(() => {
    return {
      flow_post: visibleFlowPosts.filter((p) => matchesInspectorTab(p, inspectorTab)).length,
      avatar: visibleAvatarItems.filter((p) => matchesInspectorTab(p, inspectorTab)).length,
      device_multi_user: visibleDeviceMultiItems.filter((p) => matchesInspectorTab(p, inspectorTab)).length,
      report_new: visibleReportNewItems.filter((p) => matchesInspectorTab(p, inspectorTab)).length,
    };
  }, [inspectorTab, visibleFlowPosts, visibleAvatarItems, visibleDeviceMultiItems, visibleReportNewItems]);

  const inspectorFlowPosts = useMemo(() => {
    let rows = visibleFlowPosts
      .filter((p) => matchesInspectorTab(p, inspectorTab))
      .filter((p) => p.auditorId === filterAuditor);
    if (inspectorTab === 'done_qc') {
      rows = rows.filter((p) => matchesInspectorDoneSubFilter(p, inspectorDoneSub));
    }
    if (inspectorTab === 'pending_qc') {
      const page = inspectorQcPage.flow_post;
      const start = page * PAGE_SIZE;
      rows = rows.slice(start, start + PAGE_SIZE);
    }
    return rows.map((p) => flowPostToLegacy(p));
  }, [visibleFlowPosts, inspectorTab, filterAuditor, inspectorQcPage.flow_post, inspectorDoneSub]);

  const inspectorAvatarItems = useMemo(() => {
    let rows = visibleAvatarItems.filter((p) => matchesInspectorTab(p, inspectorTab));
    if (inspectorTab === 'done_qc') {
      rows = rows.filter((p) => matchesInspectorDoneSubFilter(p, inspectorDoneSub));
    }
    if (inspectorTab === 'pending_qc') {
      const page = inspectorQcPage.avatar;
      const start = page * PAGE_SIZE;
      rows = rows.slice(start, start + PAGE_SIZE);
    }
    return rows;
  }, [visibleAvatarItems, inspectorTab, inspectorQcPage.avatar, inspectorDoneSub]);

  const inspectorDeviceItems = useMemo(() => {
    let rows = visibleDeviceMultiItems.filter((p) => matchesInspectorTab(p, inspectorTab));
    if (inspectorTab === 'done_qc') {
      rows = rows.filter((p) => matchesInspectorDoneSubFilter(p, inspectorDoneSub));
    }
    if (inspectorTab === 'pending_qc') {
      const page = inspectorQcPage.device_multi_user;
      const start = page * PAGE_SIZE;
      rows = rows.slice(start, start + PAGE_SIZE);
    }
    return rows;
  }, [visibleDeviceMultiItems, inspectorTab, inspectorQcPage.device_multi_user, inspectorDoneSub]);

  const inspectorReportItems = useMemo(() => {
    let rows = visibleReportNewItems.filter((p) => matchesInspectorTab(p, inspectorTab));
    if (inspectorTab === 'done_qc') {
      rows = rows.filter((p) => matchesInspectorDoneSubFilter(p, inspectorDoneSub));
    }
    if (inspectorTab === 'pending_qc') {
      const page = inspectorQcPage.report_new;
      const start = page * PAGE_SIZE;
      rows = rows.slice(start, start + PAGE_SIZE);
    }
    return rows;
  }, [visibleReportNewItems, inspectorTab, inspectorQcPage.report_new, inspectorDoneSub]);

  const inspectorPendingQcFlowFullCount = useMemo(() => {
    if (inspectorTab !== 'pending_qc') return 0;
    return visibleFlowPosts
      .filter((p) => matchesInspectorTab(p, 'pending_qc'))
      .filter((p) => p.auditorId === filterAuditor).length;
  }, [visibleFlowPosts, inspectorTab, filterAuditor]);

  const inspectorPendingQcAvatarFullCount = useMemo(() => {
    if (inspectorTab !== 'pending_qc') return 0;
    return visibleAvatarItems.filter((p) => matchesInspectorTab(p, 'pending_qc')).length;
  }, [visibleAvatarItems, inspectorTab]);

  const inspectorPendingQcDeviceFullCount = useMemo(() => {
    if (inspectorTab !== 'pending_qc') return 0;
    return visibleDeviceMultiItems.filter((p) => matchesInspectorTab(p, 'pending_qc')).length;
  }, [visibleDeviceMultiItems, inspectorTab]);

  const inspectorPendingQcReportFullCount = useMemo(() => {
    if (inspectorTab !== 'pending_qc') return 0;
    return visibleReportNewItems.filter((p) => matchesInspectorTab(p, 'pending_qc')).length;
  }, [visibleReportNewItems, inspectorTab]);

  const inspectorPendingQcFullCount =
    workspaceScene === 'flow_post'
      ? inspectorPendingQcFlowFullCount
      : workspaceScene === 'avatar'
        ? inspectorPendingQcAvatarFullCount
        : workspaceScene === 'device_multi_user'
          ? inspectorPendingQcDeviceFullCount
          : inspectorPendingQcReportFullCount;

  useEffect(() => {
    if (inspectorTab !== 'pending_qc') return;
    setInspectorQcPage((p) => ({
      ...p,
      flow_post: clampPendingPage(p.flow_post, inspectorPendingQcFlowFullCount),
      avatar: clampPendingPage(p.avatar, inspectorPendingQcAvatarFullCount),
      device_multi_user: clampPendingPage(p.device_multi_user, inspectorPendingQcDeviceFullCount),
      report_new: clampPendingPage(p.report_new, inspectorPendingQcReportFullCount),
    }));
  }, [
    inspectorTab,
    inspectorPendingQcFlowFullCount,
    inspectorPendingQcAvatarFullCount,
    inspectorPendingQcDeviceFullCount,
    inspectorPendingQcReportFullCount,
  ]);

  const markInspectorPageQcDone = () => {
    if (inspectorTab !== 'pending_qc') return;
    const scene = workspaceScene;
    const page = inspectorQcPage[scene];

    const sliceIdsForMark = (rows: {id: string; qaInspected?: boolean}[]) => {
      const start = page * PAGE_SIZE;
      const slice = rows.slice(start, start + PAGE_SIZE);
      /** 本页未质检条目：不强制依赖质检备注；已保存的 qaInspectorRemark 会保留 */
      return new Set(slice.filter((r) => !r.qaInspected).map((r) => r.id));
    };

    switch (scene) {
      case 'flow_post': {
        const list = visibleFlowPosts
          .filter((p) => matchesInspectorTab(p, 'pending_qc'))
          .filter((p) => p.auditorId === filterAuditor);
        const idSet = sliceIdsForMark(list);
        if (idSet.size === 0) return;
        setFlowPosts((prev) =>
          prev.map((p) => (idSet.has(p.id) ? {...p, qaInspected: true} : p)),
        );
        const pendVisible = list.length - idSet.size;
        setInspectorQcPage((pp) => ({
          ...pp,
          flow_post: clampPendingPage(pp.flow_post + 1, pendVisible),
        }));
        break;
      }
      case 'avatar': {
        const list = visibleAvatarItems.filter((p) => matchesInspectorTab(p, 'pending_qc'));
        const idSet = sliceIdsForMark(list);
        if (idSet.size === 0) return;
        setAvatarItems((prev) =>
          prev.map((p) => (idSet.has(p.id) ? {...p, qaInspected: true} : p)),
        );
        const pendVisible = list.length - idSet.size;
        setInspectorQcPage((pp) => ({
          ...pp,
          avatar: clampPendingPage(pp.avatar + 1, pendVisible),
        }));
        break;
      }
      case 'device_multi_user': {
        const list = visibleDeviceMultiItems.filter((p) => matchesInspectorTab(p, 'pending_qc'));
        const idSet = sliceIdsForMark(list);
        if (idSet.size === 0) return;
        setDeviceMultiItems((prev) =>
          prev.map((p) => (idSet.has(p.id) ? {...p, qaInspected: true} : p)),
        );
        const pendVisible = list.length - idSet.size;
        setInspectorQcPage((pp) => ({
          ...pp,
          device_multi_user: clampPendingPage(pp.device_multi_user + 1, pendVisible),
        }));
        break;
      }
      case 'report_new': {
        const list = visibleReportNewItems.filter((p) => matchesInspectorTab(p, 'pending_qc'));
        const idSet = sliceIdsForMark(list);
        if (idSet.size === 0) return;
        setReportNewItems((prev) =>
          prev.map((p) => (idSet.has(p.id) ? {...p, qaInspected: true} : p)),
        );
        const pendVisible = list.length - idSet.size;
        setInspectorQcPage((pp) => ({
          ...pp,
          report_new: clampPendingPage(pp.report_new + 1, pendVisible),
        }));
        break;
      }
      default:
        break;
    }
  };

  const applyPendingAssignment = (
    scene: WorkspaceSceneId,
    itemIds: string[],
    auditorUserId: string,
    inspectorUserId: string | null,
    window: {dayYmd: string; startSlot: number; endSlot: number},
    opts?: {preserveBatchMeta?: boolean},
  ) => {
    const idSet = new Set(itemIds);
    const batchId = `b_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    const batchSize = itemIds.length;
    const preserve = Boolean(opts?.preserveBatchMeta);
    const assignPatchBase = {
      assignedAuditorUserId: auditorUserId,
      assignedInspectorUserId: inspectorUserId ?? undefined,
      assignedWindowDay: window.dayYmd,
      assignedWindowStartSlot: window.startSlot,
      assignedWindowEndSlot: window.endSlot,
    };
    const patch = <T extends {assignedBatchId?: string; assignedBatchSize?: number}>(p: T) => {
      if (preserve && p.assignedBatchId && p.assignedBatchSize) {
        return {...assignPatchBase, assignedBatchId: p.assignedBatchId, assignedBatchSize: p.assignedBatchSize};
      }
      return {...assignPatchBase, assignedBatchId: batchId, assignedBatchSize: batchSize};
    };
    switch (scene) {
      case 'flow_post':
        setFlowPosts((prev) =>
          prev.map((p) =>
            p.queueStatus === 'pending' && idSet.has(p.id) ? {...p, ...patch(p)} : p,
          ),
        );
        break;
      case 'avatar':
        setAvatarItems((prev) =>
          prev.map((p) =>
            p.queueStatus === 'pending' && idSet.has(p.id) ? {...p, ...patch(p)} : p,
          ),
        );
        break;
      case 'device_multi_user':
        setDeviceMultiItems((prev) =>
          prev.map((p) =>
            p.queueStatus === 'pending' && idSet.has(p.id) ? {...p, ...patch(p)} : p,
          ),
        );
        break;
      case 'report_new':
        setReportNewItems((prev) =>
          prev.map((p) =>
            p.queueStatus === 'pending' && idSet.has(p.id) ? {...p, ...patch(p)} : p,
          ),
        );
        break;
      default:
        break;
    }
  };

  const unassignPendingItems = (scene: WorkspaceSceneId, itemIds: string[]) => {
    const idSet = new Set(itemIds);
    const cleared = <T extends FlowPost | AvatarItem | DeviceMultiUserRow | ReportNewRow>(p: T): T =>
      ({
        ...p,
        assignedAuditorUserId: undefined,
        assignedWindowDay: undefined,
        assignedWindowStartSlot: undefined,
        assignedWindowEndSlot: undefined,
        assignedInspectorUserId: undefined,
        assignedBatchId: undefined,
        assignedBatchSize: undefined,
      }) as T;
    switch (scene) {
      case 'flow_post':
        setFlowPosts((prev) =>
          prev.map((p) =>
            p.queueStatus === 'pending' && idSet.has(p.id) && p.assignedAuditorUserId ? cleared(p) : p,
          ),
        );
        break;
      case 'avatar':
        setAvatarItems((prev) =>
          prev.map((p) =>
            p.queueStatus === 'pending' && idSet.has(p.id) && p.assignedAuditorUserId ? cleared(p) : p,
          ),
        );
        break;
      case 'device_multi_user':
        setDeviceMultiItems((prev) =>
          prev.map((p) =>
            p.queueStatus === 'pending' && idSet.has(p.id) && p.assignedAuditorUserId ? cleared(p) : p,
          ),
        );
        break;
      case 'report_new':
        setReportNewItems((prev) =>
          prev.map((p) =>
            p.queueStatus === 'pending' && idSet.has(p.id) && p.assignedAuditorUserId ? cleared(p) : p,
          ),
        );
        break;
      default:
        break;
    }
  };

  const submitInspectorFlowRemarks = (id: string, remarks: QaInspectorRemarkEntry[]) => {
    setFlowPosts((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              qaInspected: true,
              qaInspectorRemarks: remarks,
              qaInspectorRemark: remarks[remarks.length - 1]?.text,
            }
          : p,
      ),
    );
  };

  const saveInspectorFlowRemarks = (id: string, remarks: QaInspectorRemarkEntry[]) => {
    setFlowPosts((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              qaInspectorRemarks: remarks,
              qaInspectorRemark: remarks[remarks.length - 1]?.text,
            }
          : p,
      ),
    );
  };

  const submitInspectorAvatarRemarks = (id: string, remarks: QaInspectorRemarkEntry[]) => {
    setAvatarItems((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              qaInspected: true,
              qaInspectorRemarks: remarks,
              qaInspectorRemark: remarks[remarks.length - 1]?.text,
            }
          : p,
      ),
    );
  };

  const saveInspectorAvatarRemarks = (id: string, remarks: QaInspectorRemarkEntry[]) => {
    setAvatarItems((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              qaInspectorRemarks: remarks,
              qaInspectorRemark: remarks[remarks.length - 1]?.text,
            }
          : p,
      ),
    );
  };

  const submitInspectorDeviceRemarks = (id: string, remarks: QaInspectorRemarkEntry[]) => {
    setDeviceMultiItems((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              qaInspected: true,
              qaInspectorRemarks: remarks,
              qaInspectorRemark: remarks[remarks.length - 1]?.text,
            }
          : p,
      ),
    );
  };

  const saveInspectorDeviceRemarks = (id: string, remarks: QaInspectorRemarkEntry[]) => {
    setDeviceMultiItems((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              qaInspectorRemarks: remarks,
              qaInspectorRemark: remarks[remarks.length - 1]?.text,
            }
          : p,
      ),
    );
  };

  const submitInspectorReportRemarks = (id: string, remarks: QaInspectorRemarkEntry[]) => {
    setReportNewItems((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              qaInspected: true,
              qaInspectorRemarks: remarks,
              qaInspectorRemark: remarks[remarks.length - 1]?.text,
            }
          : p,
      ),
    );
  };

  const saveInspectorReportRemarks = (id: string, remarks: QaInspectorRemarkEntry[]) => {
    setReportNewItems((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              qaInspectorRemarks: remarks,
              qaInspectorRemark: remarks[remarks.length - 1]?.text,
            }
          : p,
      ),
    );
  };

  const setAvatarQa = (id: string, r: QaResult, reason?: string) => {
    setAvatarItems((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              qaInspected: true,
              qaResult: r,
              qaReason: r === 'unqualified' ? reason : undefined,
            }
          : p,
      ),
    );
  };

  const setDeviceQa = (id: string, r: QaResult, reason?: string) => {
    setDeviceMultiItems((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              qaInspected: true,
              qaResult: r,
              qaReason: r === 'unqualified' ? reason : undefined,
            }
          : p,
      ),
    );
  };

  const setReportQa = (id: string, r: QaResult, reason?: string) => {
    setReportNewItems((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              qaInspected: true,
              qaResult: r,
              qaReason: r === 'unqualified' ? reason : undefined,
            }
          : p,
      ),
    );
  };

  const setFlowQaModerator = (id: string, r: QaResult, reason?: string) => {
    setFlowPosts((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              qaInspected: true,
              qaResult: r,
              qaReason: r === 'unqualified' ? reason : undefined,
            }
          : p,
      ),
    );
  };

  const pendingToolbar = primaryTab === 'pending' && view === 'moderator';

  const inspectorEmptyLabel = useMemo(() => {
    if (inspectorTab === 'pending_qc') return '暂无待质检记录';
    if (inspectorTab === 'done_qc') return '暂无已质检记录';
  }, [inspectorTab]);

  const currentPendingPageIndex = pendingPage[workspaceScene];

  return (
    <div className="min-h-screen bg-[#f4f7f9] text-gray-800 font-sans selection:bg-blue-100">
      <header className="bg-white border-b border-gray-200 sticky top-0 z-50 shadow-sm">
        <div className="max-w-[1600px] mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2 text-blue-600 font-bold text-lg">
              <ShieldAlert className="w-6 h-6" />
              内容审核中心
            </div>
            <nav className="flex flex-wrap items-center bg-gray-100 p-1 rounded-lg border border-gray-200 gap-1">
              {(currentUser?.role === 'admin' || currentUser?.role === 'auditor') && (
                <button
                  type="button"
                  onClick={() => setView('moderator')}
                  className={`flex items-center gap-2 px-4 py-1.5 rounded-md text-sm font-bold transition-all ${
                    view === 'moderator' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  <LayoutDashboard className="w-4 h-4" />
                  审核员工作台
                </button>
              )}
              {(currentUser?.role === 'admin' || currentUser?.role === 'auditor' || currentUser?.id === 'u_admin') && (
                <button
                  type="button"
                  onClick={() => setView('worktime')}
                  className={`flex items-center gap-2 px-4 py-1.5 rounded-md text-sm font-bold transition-all ${
                    view === 'worktime' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  <Inbox className="w-4 h-4" />
                  工作时间
                </button>
              )}
              {(currentUser?.role === 'admin' || currentUser?.role === 'inspector') && (
                <button
                  type="button"
                  onClick={() => setView('inspector')}
                  className={`flex items-center gap-2 px-4 py-1.5 rounded-md text-sm font-bold transition-all ${
                    view === 'inspector' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  <ClipboardCheck className="w-4 h-4" />
                  质检员界面
                </button>
              )}
              {(currentUser?.role === 'admin' || currentUser?.id === 'u_admin') && (
                <>
                  <button
                    type="button"
                    onClick={() => setView('dashboard')}
                    className={`flex items-center gap-2 px-4 py-1.5 rounded-md text-sm font-bold transition-all ${
                      view === 'dashboard' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    <BarChart3 className="w-4 h-4" />
                    全量看板
                  </button>
                  <button
                    type="button"
                    onClick={() => setView('admin')}
                    className={`flex items-center gap-2 px-4 py-1.5 rounded-md text-sm font-bold transition-all ${
                      view === 'admin' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    <Settings className="w-4 h-4" />
                    管理面板
                  </button>
                </>
              )}
            </nav>
            <div className="h-4 w-px bg-gray-200" />
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center border border-gray-200">
                <User className="w-4 h-4 text-gray-500" />
              </div>
              <select
                value={auth.activeUserId}
                onChange={(e) => setAuth((a) => ({...a, activeUserId: e.target.value}))}
                className="text-sm font-medium text-gray-700 border border-gray-200 rounded-lg px-2 py-1.5 bg-white max-w-[160px]"
                aria-label="切换演示账号"
              >
                {auth.users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {view !== 'admin' && view !== 'inspector' && view !== 'worktime' ? (
            <div className="flex flex-wrap items-center gap-4 sm:gap-6 justify-end">
              <DayRangeFilter value={dayRange} onChange={setDayRange} />
              <div className="flex flex-wrap items-center gap-6 sm:gap-8">
                <StatItem label="已审总数" value={totalAuditedCount} color="text-green-600" />
                <StatItem label="待审总数" value={totalPendingCount} color="text-red-600" />
              </div>
            </div>
          ) : null}
        </div>
      </header>

      {view === 'dashboard' && (
        <InspectorDashboard
          posts={dashboardPosts}
          onNavigate={(auditor, status) => {
            setFilterAuditor(auditor);
            setWorkspaceScene('flow_post');
            setView('inspector');
            if (status === 'unqualified') {
              setInspectorTab('done_qc');
              setInspectorDoneSub('feedback');
            } else if (status === 'qualified') {
              setInspectorTab('done_qc');
              setInspectorDoneSub('passed');
            } else {
              setInspectorTab('pending_qc');
            }
          }}
        />
      )}

      {view === 'admin' && (
        <div className="max-w-[1600px] mx-auto px-4 py-8">
          <AdminPanel
            auth={auth}
            onAuth={setAuth}
            workbench={{flowPosts, avatarItems, deviceMultiItems, reportNewItems}}
            onAssignPending={applyPendingAssignment}
            onUnassignPending={unassignPendingItems}
            scheduleTasks={scheduleTasks}
            onScheduleTasks={setScheduleTasks}
          />
        </div>
      )}

      {view === 'worktime' && (
        <div className="max-w-[1600px] mx-auto px-4 py-8">
          <WorkTimeHub auth={auth} scheduleTasks={scheduleTasks} onScheduleTasks={setScheduleTasks} />
        </div>
      )}

      {view !== 'dashboard' && view !== 'admin' && view !== 'worktime' && (
        <div className="flex max-w-[1600px] mx-auto">
          {view === 'moderator' ? (
            <WorkbenchSidebar
              primaryTab={primaryTab}
              workspaceScene={workspaceScene}
              sceneCounts={sceneCountsForPrimaryTab}
              allowedTabs={auth.auditorTabs}
              onPrimary={setPrimaryTab}
              onScene={setWorkspaceScene}
            />
          ) : view === 'inspector' ? (
            <InspectorWorkbenchSidebar
              inspectorTab={inspectorTab}
              workspaceScene={workspaceScene}
              sceneCounts={inspectorSceneCounts}
              allowedTabs={auth.inspectorTabs}
              onTab={setInspectorTab}
              onScene={setWorkspaceScene}
            />
          ) : null}
          <div className="flex-1 min-w-0">
            {view === 'moderator' ? (
              <div className="px-4 py-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm text-gray-600">
                    <span className="font-bold text-gray-900">
                      {SCENE_OPTIONS.find((s) => s.id === workspaceScene)?.label}
                    </span>
                    {isAuditorUser && dayRange ? (
                      <>
                        <span className="mx-2 text-gray-400"> / </span>
                        <span className="font-bold text-gray-900">
                          task{(auditorTaskIndex[workspaceScene] ?? 0) + 1}
                        </span>
                      </>
                    ) : null}
                    <span className="mx-2 text-gray-400"> / </span>
                    <span>
                      {primaryTab === 'pending' ? '待审' : primaryTab === 'reviewed' ? '已审' : '质检反馈'}
                    </span>
                  </div>
                  {primaryTab === 'reviewed' ? (
                    <div className="flex rounded-lg border border-gray-200 bg-white p-0.5">
                      {(
                        [
                          ['all', '全部'],
                          ['problem', '有问题'],
                          ['clean', '无问题'],
                        ] as const
                      ).map(([k, lab]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setReviewSub(k)}
                          className={`px-3 py-1.5 text-xs font-bold rounded-md ${
                            reviewSub === k ? 'bg-gray-900 text-white' : 'text-gray-500'
                          }`}
                        >
                          {lab}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                {pendingToolbar ? (
                  <div className="mb-4 flex flex-wrap items-center gap-3 bg-white border border-gray-200 rounded-lg px-4 py-3">
                    {isAuditorUser && dayRange ? (
                      <label className="flex items-center gap-2 text-xs font-bold text-gray-600">
                        任务
                        <select
                          value={auditorTaskIndex[workspaceScene] ?? 0}
                          onChange={(e) =>
                            setAuditorTaskIndex((p) => ({
                              ...p,
                              [workspaceScene]: Number(e.target.value) || 0,
                            }))
                          }
                          disabled={activeSceneTasks.length === 0}
                          className="bg-gray-50 border border-gray-200 rounded px-2 py-1 text-xs font-bold text-gray-700"
                        >
                          {activeSceneTasks.length === 0 ? (
                            <option value={0}>task1（暂无任务）</option>
                          ) : (
                            activeSceneTasks.map((t, idx) => (
                              <option key={t.key} value={idx}>
                                task{idx + 1}（{t.day} {t.start}-{t.end}）
                              </option>
                            ))
                          )}
                        </select>
                      </label>
                    ) : null}
                    <button
                      type="button"
                      onClick={onClickFinishBatch}
                      className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-bold hover:bg-blue-700"
                    >
                      已全部审核
                    </button>
                    <span className="text-xs text-gray-500">
                      每页 {PAGE_SIZE} 条 · 当前第 {currentPendingPageIndex + 1} 页
                    </span>
                  </div>
                ) : null}

                {primaryTab === 'pending' && workspaceScene === 'flow_post' ? (
                  (() => {
                    const slice = pendingSlice<FlowPost>(flowPostsForPendingPaging, flowPageSafe);
                    if (pendingFlow.length === 0) {
                      return (
                        <div className="py-24 text-center text-gray-500 bg-white border border-gray-100 rounded-lg">
                          暂无待审
                        </div>
                      );
                    }
                    if (slice.length === 0) {
                      return (
                        <div className="py-24 text-center text-gray-500 bg-white border border-gray-100 rounded-lg">
                          暂无待审
                        </div>
                      );
                    }
                    return (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {slice.map((post) => (
                          <div key={post.id} className="min-h-[520px]">
                            <ModerationCard
                              post={flowPostToLegacy(post, draftFlow[post.id])}
                              view="moderator"
                              suppressAuditToggle
                              onToggleStatus={() => {}}
                              onAction={(a) => setDraftFlow((d) => ({...d, [post.id]: a}))}
                              onReset={() =>
                                setDraftFlow((d) => {
                                  const n = {...d};
                                  delete n[post.id];
                                  return n;
                                })
                              }
                              onConfirmAndEdit={() => {}}
                            />
                          </div>
                        ))}
                      </div>
                    );
                  })()
                ) : null}

                {primaryTab === 'pending' && workspaceScene === 'avatar' ? (
                  (() => {
                    const slice = pendingSlice<AvatarItem>(avatarItemsForPendingPaging, avatarPageSafe);
                    if (pendingAvatar.length === 0 || slice.length === 0) {
                      return (
                        <div className="py-24 text-center text-gray-500 bg-white border border-gray-100 rounded-lg">
                          暂无待审
                        </div>
                      );
                    }
                    return (
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                        {slice.map((item) => (
                          <div key={item.id}>
                            <AvatarReviewCard
                              item={item}
                              mode="pending"
                              pendingDraft={draftAvatar[item.id]}
                              onSelectDisposal={(a) => setDraftAvatar((d) => ({...d, [item.id]: a}))}
                              onClearDisposal={() =>
                                setDraftAvatar((d) => {
                                  const n = {...d};
                                  delete n[item.id];
                                  return n;
                                })
                              }
                              showQaPanel={false}
                              onQa={() => {}}
                            />
                          </div>
                        ))}
                      </div>
                    );
                  })()
                ) : null}

                {primaryTab === 'reviewed' && workspaceScene === 'flow_post' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {reviewedFlow.map((post) => (
                      <div key={post.id} className="space-y-2">
                        <ModerationCard
                          post={flowPostToLegacy(post)}
                          view="moderator"
                          readOnlyFooter
                          suppressAuditToggle
                          onToggleStatus={() => {}}
                          onAction={() => {}}
                          onReset={() => {}}
                          onConfirmAndEdit={() => {}}
                        />
                        {!post.qaInspected ? (
                          <div className="bg-white border border-dashed border-gray-200 rounded-lg p-3 space-y-2">
                            <div className="text-[10px] font-bold text-gray-500">模拟质检</div>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => setFlowQaModerator(post.id, 'qualified')}
                                className="flex-1 py-1.5 text-xs font-bold rounded border border-gray-200 hover:bg-green-50"
                              >
                                合格
                              </button>
                              <QaUnqualifiedMini onConfirm={(reason) => setFlowQaModerator(post.id, 'unqualified', reason)} />
                            </div>
                          </div>
                        ) : (
                          <div className="text-[11px] text-gray-600 px-1 space-y-1">
                            {post.qaResult ? (
                              <div>
                                质检：{post.qaResult === 'qualified' ? '合格' : '不合格'}
                                {post.qaReason ? `（${post.qaReason}）` : ''}
                              </div>
                            ) : null}
                            {post.qaInspectorRemarks && post.qaInspectorRemarks.length > 0 ? (
                              <div>
                                质检备注（{post.qaInspectorRemarks.length}）：{post.qaInspectorRemarks[post.qaInspectorRemarks.length - 1].text}
                              </div>
                            ) : null}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : null}

                {primaryTab === 'reviewed' && workspaceScene === 'avatar' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                    {reviewedAvatar.map((item) => (
                      <div key={item.id}>
                        <AvatarReviewCard
                          item={item}
                          mode="readonly"
                          onSelectDisposal={() => {}}
                          onClearDisposal={() => {}}
                          showQaPanel
                          onQa={(r, reason) => setAvatarQa(item.id, r, reason)}
                        />
                      </div>
                    ))}
                  </div>
                ) : null}

                {primaryTab === 'inspected' && workspaceScene === 'flow_post' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {inspectedFlow.map((post) => (
                      <div key={post.id}>
                        <ModerationCard
                          post={flowPostToLegacy(post)}
                          view="moderator"
                          readOnlyFooter
                          suppressAuditToggle
                          onToggleStatus={() => {}}
                          onAction={() => {}}
                          onReset={() => {}}
                          onConfirmAndEdit={() => {}}
                        />
                      </div>
                    ))}
                  </div>
                ) : null}

                {primaryTab === 'inspected' && workspaceScene === 'avatar' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                    {inspectedAvatar.map((item) => (
                      <div key={item.id}>
                        <AvatarReviewCard
                          item={item}
                          mode="readonly"
                          onSelectDisposal={() => {}}
                          onClearDisposal={() => {}}
                          showQaPanel={false}
                          onQa={() => {}}
                        />
                      </div>
                    ))}
                  </div>
                ) : null}

                {primaryTab === 'pending' && workspaceScene === 'device_multi_user' ? (
                  (() => {
                    const slice = pendingSlice<DeviceMultiUserRow>(deviceItemsForPendingPaging, devicePageSafe);
                    if (pendingDevice.length === 0 || slice.length === 0) {
                      return (
                        <div className="py-24 text-center text-gray-500 bg-white border border-gray-100 rounded-lg">
                          暂无待审
                        </div>
                      );
                    }
                    return (
                      <DeviceMultiUserTable
                        rows={slice}
                        pendingMode
                        draft={draftDevice}
                        onSelectDisposal={(id, a) => setDraftDevice((d) => ({...d, [id]: a}))}
                        onClearDisposal={(id) =>
                          setDraftDevice((d) => {
                            const n = {...d};
                            delete n[id];
                            return n;
                          })
                        }
                        qaColumn="none"
                        onQa={() => {}}
                      />
                    );
                  })()
                ) : null}

                {primaryTab === 'pending' && workspaceScene === 'report_new' ? (
                  (() => {
                    const slice = pendingSlice<ReportNewRow>(reportItemsForPendingPaging, reportPageSafe);
                    if (pendingReport.length === 0 || slice.length === 0) {
                      return (
                        <div className="py-24 text-center text-gray-500 bg-white border border-gray-100 rounded-lg">
                          暂无待审
                        </div>
                      );
                    }
                    return (
                      <ReportNewTable
                        rows={slice}
                        pendingMode
                        draft={draftReport}
                        onSelectDisposal={(id, a) => setDraftReport((d) => ({...d, [id]: a}))}
                        onClearDisposal={(id) =>
                          setDraftReport((d) => {
                            const n = {...d};
                            delete n[id];
                            return n;
                          })
                        }
                        qaColumn="none"
                        onQa={() => {}}
                      />
                    );
                  })()
                ) : null}

                {primaryTab === 'reviewed' && workspaceScene === 'device_multi_user' ? (
                  <DeviceMultiUserTable
                    rows={reviewedDevice}
                    pendingMode={false}
                    draft={{}}
                    onSelectDisposal={() => {}}
                    onClearDisposal={() => {}}
                    qaColumn="moderator"
                    onQa={(id, r, reason) => setDeviceQa(id, r, reason)}
                  />
                ) : null}

                {primaryTab === 'reviewed' && workspaceScene === 'report_new' ? (
                  <ReportNewTable
                    rows={reviewedReport}
                    pendingMode={false}
                    draft={{}}
                    onSelectDisposal={() => {}}
                    onClearDisposal={() => {}}
                    qaColumn="moderator"
                    onQa={(id, r, reason) => setReportQa(id, r, reason)}
                  />
                ) : null}

                {primaryTab === 'inspected' && workspaceScene === 'device_multi_user' ? (
                  <DeviceMultiUserTable
                    rows={inspectedDevice}
                    pendingMode={false}
                    draft={{}}
                    onSelectDisposal={() => {}}
                    onClearDisposal={() => {}}
                    qaColumn="none"
                    onQa={() => {}}
                  />
                ) : null}

                {primaryTab === 'inspected' && workspaceScene === 'report_new' ? (
                  <ReportNewTable
                    rows={inspectedReport}
                    pendingMode={false}
                    draft={{}}
                    onSelectDisposal={() => {}}
                    onClearDisposal={() => {}}
                    qaColumn="none"
                    onQa={() => {}}
                  />
                ) : null}

                {primaryTab === 'reviewed' && workspaceScene === 'flow_post' && reviewedFlow.length === 0 ? (
                  <div className="py-16 text-center text-gray-400 bg-white rounded-lg border">暂无记录</div>
                ) : null}
                {primaryTab === 'reviewed' && workspaceScene === 'avatar' && reviewedAvatar.length === 0 ? (
                  <div className="py-16 text-center text-gray-400 bg-white rounded-lg border">暂无记录</div>
                ) : null}
                {primaryTab === 'inspected' &&
                workspaceScene === 'flow_post' &&
                inspectedFlow.length === 0 ? (
                  <div className="py-16 text-center text-gray-400 bg-white rounded-lg border">暂无质检不合格记录</div>
                ) : null}
                {primaryTab === 'inspected' &&
                workspaceScene === 'avatar' &&
                inspectedAvatar.length === 0 ? (
                  <div className="py-16 text-center text-gray-400 bg-white rounded-lg border">暂无质检不合格记录</div>
                ) : null}
                {primaryTab === 'reviewed' && workspaceScene === 'device_multi_user' && reviewedDevice.length === 0 ? (
                  <div className="py-16 text-center text-gray-400 bg-white rounded-lg border">暂无记录</div>
                ) : null}
                {primaryTab === 'reviewed' && workspaceScene === 'report_new' && reviewedReport.length === 0 ? (
                  <div className="py-16 text-center text-gray-400 bg-white rounded-lg border">暂无记录</div>
                ) : null}
                {primaryTab === 'inspected' &&
                workspaceScene === 'device_multi_user' &&
                inspectedDevice.length === 0 ? (
                  <div className="py-16 text-center text-gray-400 bg-white rounded-lg border">暂无质检不合格记录</div>
                ) : null}
                {primaryTab === 'inspected' &&
                workspaceScene === 'report_new' &&
                inspectedReport.length === 0 ? (
                  <div className="py-16 text-center text-gray-400 bg-white rounded-lg border">暂无质检不合格记录</div>
                ) : null}
              </div>
            ) : view === 'inspector' ? (
              <div className="px-4 py-6">
                <div className="mb-4 flex flex-col gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="text-sm text-gray-600 min-w-0">
                      <span className="font-bold text-gray-900">
                        {SCENE_OPTIONS.find((s) => s.id === workspaceScene)?.label}
                      </span>
                      <span className="mx-2">/</span>
                      <span>
                        {inspectorTab === 'pending_qc'
                          ? '待质检'
                          : inspectorTab === 'done_qc'
                            ? '已质检'
                            : '已质检'}
                      </span>
                    </div>
                    {inspectorTab === 'done_qc' ? (
                      <div className="flex rounded-lg border border-gray-200 bg-white p-0.5 shrink-0">
                        {(
                          [
                            ['all', '全部'],
                            ['passed', '已通过'],
                            ['feedback', '已反馈'],
                          ] as const
                        ).map(([k, lab]) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setInspectorDoneSub(k)}
                            className={`px-3 py-1.5 text-xs font-bold rounded-md ${
                              inspectorDoneSub === k ? 'bg-gray-900 text-white' : 'text-gray-500'
                            }`}
                          >
                            {lab}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  {workspaceScene === 'flow_post' ? (
                    <div className="flex flex-wrap items-center gap-4 bg-white border border-gray-200 rounded-lg px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-gray-500">审核人员</span>
                        <select
                          value={filterAuditor}
                          onChange={(e) => setFilterAuditor(e.target.value)}
                          className="bg-gray-50 border border-gray-200 rounded px-3 py-1 text-xs font-bold text-gray-600"
                        >
                          {AUDITORS.map((a) => (
                            <option key={a} value={a}>
                              {a}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="ml-auto">
                        <DayRangeFilter value={dayRange} onChange={setDayRange} />
                      </div>
                    </div>
                  ) : null}
                  {inspectorTab === 'pending_qc' && inspectorPendingQcFullCount > 0 ? (
                    <div className="flex flex-wrap items-center gap-3 bg-white border border-gray-200 rounded-lg px-4 py-3">
                      <button
                        type="button"
                        onClick={markInspectorPageQcDone}
                        disabled={
                          (workspaceScene === 'flow_post' && inspectorFlowPosts.length === 0) ||
                          (workspaceScene === 'avatar' && inspectorAvatarItems.length === 0) ||
                          (workspaceScene === 'device_multi_user' && inspectorDeviceItems.length === 0) ||
                          (workspaceScene === 'report_new' && inspectorReportItems.length === 0)
                        }
                        className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        本页已质检
                      </button>
                      <span className="text-xs text-gray-500">
                        每页 {PAGE_SIZE} 条 · 当前第 {inspectorQcPage[workspaceScene] + 1} 页 / 共{' '}
                        {maxPageFromPendingCount(inspectorPendingQcFullCount) + 1} 页 · 待质检{' '}
                        {inspectorPendingQcFullCount} 条（可不逐条填备注）
                      </span>
                    </div>
                  ) : null}
                </div>

                {workspaceScene === 'flow_post' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {inspectorFlowPosts.map((post) => (
                      <div key={post.id} className="min-h-[520px]">
                        <ModerationCard
                          post={post}
                          view="inspector"
                          inspectorTab={inspectorTab}
                          onInspectorRemarksConfirm={(remarks) => submitInspectorFlowRemarks(post.id, remarks)}
                          onInspectorRemarksSave={(remarks) => saveInspectorFlowRemarks(post.id, remarks)}
                          onToggleStatus={() => {}}
                          onAction={() => {}}
                          onReset={() => {}}
                          onConfirmAndEdit={() => {}}
                        />
                      </div>
                    ))}
                  </div>
                ) : workspaceScene === 'avatar' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {inspectorAvatarItems.map((item) => (
                      <div key={item.id}>
                        <AvatarReviewCard
                          item={item}
                          mode="readonly"
                          onSelectDisposal={() => {}}
                          onClearDisposal={() => {}}
                          showQaPanel={false}
                          onQa={() => {}}
                          inspectorTab={inspectorTab}
                          onInspectorRemarksConfirm={(remarks) => submitInspectorAvatarRemarks(item.id, remarks)}
                          onInspectorRemarksSave={(remarks) => saveInspectorAvatarRemarks(item.id, remarks)}
                        />
                      </div>
                    ))}
                  </div>
                ) : workspaceScene === 'device_multi_user' ? (
                  <DeviceMultiUserTable
                    rows={inspectorDeviceItems}
                    pendingMode={false}
                    draft={{}}
                    onSelectDisposal={() => {}}
                    onClearDisposal={() => {}}
                    qaColumn="inspector"
                    onQa={() => {}}
                    inspectorTab={inspectorTab}
                    onInspectorRemarksConfirm={submitInspectorDeviceRemarks}
                    onInspectorRemarksSave={saveInspectorDeviceRemarks}
                  />
                ) : (
                  <ReportNewTable
                    rows={inspectorReportItems}
                    pendingMode={false}
                    draft={{}}
                    onSelectDisposal={() => {}}
                    onClearDisposal={() => {}}
                    qaColumn="inspector"
                    onQa={() => {}}
                    inspectorTab={inspectorTab}
                    onInspectorRemarksConfirm={submitInspectorReportRemarks}
                    onInspectorRemarksSave={saveInspectorReportRemarks}
                  />
                )}
                {workspaceScene === 'flow_post' &&
                (inspectorTab === 'pending_qc'
                  ? inspectorPendingQcFlowFullCount === 0
                  : inspectorFlowPosts.length === 0) ? (
                  <div className="py-20 text-center text-gray-400 bg-white rounded-lg border">
                    <Search className="w-10 h-10 mx-auto mb-2 opacity-30" />
                    {inspectorEmptyLabel}
                    {inspectorTab === 'pending_qc' && workspaceScene === 'flow_post' ? (
                      <p className="text-xs mt-2 text-gray-400">可切换审核人员筛选</p>
                    ) : null}
                  </div>
                ) : null}
                {workspaceScene === 'avatar' &&
                (inspectorTab === 'pending_qc'
                  ? inspectorPendingQcAvatarFullCount === 0
                  : inspectorAvatarItems.length === 0) ? (
                  <div className="py-20 text-center text-gray-400 bg-white rounded-lg border">
                    <Search className="w-10 h-10 mx-auto mb-2 opacity-30" />
                    {inspectorEmptyLabel}
                  </div>
                ) : null}
                {workspaceScene === 'device_multi_user' &&
                (inspectorTab === 'pending_qc'
                  ? inspectorPendingQcDeviceFullCount === 0
                  : inspectorDeviceItems.length === 0) ? (
                  <div className="py-20 text-center text-gray-400 bg-white rounded-lg border">
                    <Search className="w-10 h-10 mx-auto mb-2 opacity-30" />
                    {inspectorEmptyLabel}
                  </div>
                ) : null}
                {workspaceScene === 'report_new' &&
                (inspectorTab === 'pending_qc'
                  ? inspectorPendingQcReportFullCount === 0
                  : inspectorReportItems.length === 0) ? (
                  <div className="py-20 text-center text-gray-400 bg-white rounded-lg border">
                    <Search className="w-10 h-10 mx-auto mb-2 opacity-30" />
                    {inspectorEmptyLabel}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {dialog === 'batch-clean' || dialog === 'batch-with-disposals' ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-sm w-full p-5 space-y-4">
            <h3 className="font-bold text-gray-900">
              {dialog === 'batch-with-disposals' ? '确认是否此页面已完成审核' : '确认本页全部「无问题」？'}
            </h3>
            <p className="text-sm text-gray-600">
              {dialog === 'batch-with-disposals'
                ? '本页已对部分内容做出处置，确认后本页将全部进入已审；未处置的条目将记为无问题，并加载下一页待审。'
                : '本页尚未记录任何处置操作，确认后本页全部记为无问题并进入已审，并加载下一页待审。'}
            </p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setDialog(null)}
                className="px-3 py-2 rounded-lg border border-gray-200 text-sm font-bold text-gray-600"
              >
                取消
              </button>
              <button
                type="button"
                onClick={confirmDialogSubmit}
                className="px-3 py-2 rounded-lg bg-blue-600 text-white text-sm font-bold"
              >
                确认
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function QaUnqualifiedMini({onConfirm}: {onConfirm: (reason: string) => void}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex-1 py-1.5 text-xs font-bold rounded border border-gray-200 hover:bg-red-50 text-red-600"
      >
        不合格
      </button>
    );
  }
  return (
    <div className="flex-1 space-y-1">
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="备注"
        rows={2}
        className="w-full text-[11px] border rounded p-1"
      />
      <div className="flex gap-1">
        <button
          type="button"
          onClick={() => {
            if (reason.trim()) {
              onConfirm(reason.trim());
              setOpen(false);
              setReason('');
            }
          }}
          className="flex-1 py-1 bg-red-500 text-white rounded text-[10px] font-bold"
        >
          确认
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="px-2 py-1 bg-gray-100 rounded text-[10px]"
        >
          取消
        </button>
      </div>
    </div>
  );
}
