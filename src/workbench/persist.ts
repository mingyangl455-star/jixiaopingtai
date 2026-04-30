import {PAGE_SIZE, STORAGE_KEY} from './constants';
import type {
  AvatarItem,
  DeviceMultiUserRow,
  FlowPost,
  PersistedWorkbench,
  QaInspectorRemarkEntry,
  ReportNewRow,
  WorkspaceSceneId,
} from './types';
import {
  buildDefaultAvatarItems,
  buildDefaultDeviceMultiUserRows,
  buildDefaultFlowPosts,
  buildDefaultReportNewRows,
} from './initialData';
import {applyDefaultWorkbenchAssignments} from './seedDefaultAssignments';

const LEGACY_V1_KEY = 'audit-workbench-state-v1';

function migrateRemarks(
  p: {qaInspectorRemark?: string; qaInspectorRemarks?: QaInspectorRemarkEntry[]},
): QaInspectorRemarkEntry[] | undefined {
  if (Array.isArray(p.qaInspectorRemarks) && p.qaInspectorRemarks.length > 0) return p.qaInspectorRemarks;
  const legacy = (p.qaInspectorRemark ?? '').trim();
  if (!legacy) return undefined;
  return [{id: 'legacy_1', text: legacy, at: new Date().toISOString()}];
}

function normalizeFlow(raw: FlowPost[]): FlowPost[] {
  return raw.map((p) => ({
    ...p,
    queueStatus: (p.queueStatus === 'reviewed' ? 'reviewed' : 'pending') as FlowPost['queueStatus'],
    qaInspected: Boolean(p.qaInspected),
    qaInspectorRemarks: migrateRemarks(p),
  }));
}

function normalizeAvatar(raw: AvatarItem[]): AvatarItem[] {
  return raw.map((p) => ({
    ...p,
    queueStatus: (p.queueStatus === 'reviewed' ? 'reviewed' : 'pending') as AvatarItem['queueStatus'],
    qaInspected: Boolean(p.qaInspected),
    qaInspectorRemarks: migrateRemarks(p),
  }));
}

function normalizeDevice(raw: DeviceMultiUserRow[]): DeviceMultiUserRow[] {
  return raw.map((p) => ({
    ...p,
    queueStatus: (p.queueStatus === 'reviewed' ? 'reviewed' : 'pending') as DeviceMultiUserRow['queueStatus'],
    qaInspected: Boolean(p.qaInspected),
    qaInspectorRemarks: migrateRemarks(p),
  }));
}

function normalizeReport(raw: ReportNewRow[]): ReportNewRow[] {
  return raw.map((p) => ({
    ...p,
    queueStatus: (p.queueStatus === 'reviewed' ? 'reviewed' : 'pending') as ReportNewRow['queueStatus'],
    qaInspected: Boolean(p.qaInspected),
    qaInspectorRemarks: migrateRemarks(p),
  }));
}

function clamp0(n: unknown) {
  return Math.max(0, Number(n) || 0);
}

export function loadPersisted(): PersistedWorkbench {
  const tryParse = (raw: string | null): PersistedWorkbench | null => {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<PersistedWorkbench> & {v?: number; flowPosts?: unknown; avatarItems?: unknown};
      if (!Array.isArray(parsed.flowPosts) || !Array.isArray(parsed.avatarItems)) {
        return null;
      }
      const flowPosts = normalizeFlow(parsed.flowPosts as FlowPost[]);
      const avatarItems = normalizeAvatar(parsed.avatarItems as AvatarItem[]);
      const deviceMultiItems = Array.isArray(parsed.deviceMultiItems)
        ? normalizeDevice(parsed.deviceMultiItems as DeviceMultiUserRow[])
        : buildDefaultDeviceMultiUserRows();
      const reportNewItems = Array.isArray(parsed.reportNewItems)
        ? normalizeReport(parsed.reportNewItems as ReportNewRow[])
        : buildDefaultReportNewRows();
      const pp = (parsed.pendingPage ?? {}) as Partial<Record<WorkspaceSceneId, number>>;
      return {
        v: 2,
        flowPosts,
        avatarItems,
        deviceMultiItems,
        reportNewItems,
        pendingPage: {
          flow_post: clamp0(pp.flow_post),
          avatar: clamp0(pp.avatar),
          device_multi_user: clamp0(pp.device_multi_user),
          report_new: clamp0(pp.report_new),
        },
      };
    } catch {
      return null;
    }
  };

  const cur = tryParse(localStorage.getItem(STORAGE_KEY));
  if (cur) return cur;

  const legacy = tryParse(localStorage.getItem(LEGACY_V1_KEY));
  if (legacy) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(legacy));
    } catch {
      /* ignore */
    }
    return legacy;
  }

  return defaultState();
}

export function savePersisted(state: PersistedWorkbench) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

export function defaultState(): PersistedWorkbench {
  return applyDefaultWorkbenchAssignments({
    v: 2,
    flowPosts: buildDefaultFlowPosts(),
    avatarItems: buildDefaultAvatarItems(),
    deviceMultiItems: buildDefaultDeviceMultiUserRows(),
    reportNewItems: buildDefaultReportNewRows(),
    pendingPage: {
      flow_post: 0,
      avatar: 0,
      device_multi_user: 0,
      report_new: 0,
    },
  });
}

export function maxPageFromPendingCount(pendingCount: number) {
  return Math.max(0, Math.ceil(pendingCount / PAGE_SIZE) - 1);
}

export function clampPendingPage(page: number, pendingCount: number) {
  const mp = maxPageFromPendingCount(pendingCount);
  return Math.min(Math.max(0, page), mp);
}
