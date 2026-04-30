import type {AvatarItem, DeviceMultiUserRow, FlowPost, ReportNewRow, WorkspaceSceneId} from './types';
import {windowDisplayLabel} from './assignmentWindow';

export type WorkbenchSnapshot = {
  flowPosts: FlowPost[];
  avatarItems: AvatarItem[];
  deviceMultiItems: DeviceMultiUserRow[];
  reportNewItems: ReportNewRow[];
};

type RowAssign = {
  queueStatus: string;
  assignedAuditorUserId?: string;
  assignedWindowDay?: string;
  assignedWindowStartSlot?: number;
  assignedWindowEndSlot?: number;
};

export type BucketKey = string;

export function bucketKeyFromAssignedRow(r: RowAssign): BucketKey | null {
  if (!r.assignedAuditorUserId) return null;
  if (
    r.assignedWindowDay != null &&
    r.assignedWindowStartSlot != null &&
    r.assignedWindowEndSlot != null
  ) {
    return `${r.assignedAuditorUserId}|${r.assignedWindowDay}|${r.assignedWindowStartSlot}|${r.assignedWindowEndSlot}`;
  }
  return `${r.assignedAuditorUserId}|legacy`;
}

export function parseBucketKey(key: BucketKey): {
  auditorId: string;
  day?: string;
  startSlot?: number;
  endSlot?: number;
  legacy: boolean;
} {
  const parts = key.split('|');
  if (parts.length === 2 && parts[1] === 'legacy') {
    return {auditorId: parts[0], legacy: true};
  }
  return {
    auditorId: parts[0],
    day: parts[1],
    startSlot: Number(parts[2]),
    endSlot: Number(parts[3]),
    legacy: false,
  };
}

export function bucketHeaderLabel(key: BucketKey, nameById: Map<string, string>): string {
  const p = parseBucketKey(key);
  const name = nameById.get(p.auditorId) ?? p.auditorId;
  if (p.legacy) return `${name}\n历史（无时段记录）`;
  if (p.day != null && p.startSlot != null && p.endSlot != null) {
    return `${name}\n${windowDisplayLabel(p.day, p.startSlot, p.endSlot)}`;
  }
  return name;
}

/** 列（审核员×时段）排序 */
export function compareBucketKeys(a: BucketKey, b: BucketKey): number {
  const pa = parseBucketKey(a);
  const pb = parseBucketKey(b);
  if (pa.legacy !== pb.legacy) return pa.legacy ? 1 : -1;
  if (pa.auditorId !== pb.auditorId) return pa.auditorId.localeCompare(pb.auditorId);
  if (pa.day && pb.day && pa.day !== pb.day) return pa.day.localeCompare(pb.day);
  if (pa.startSlot != null && pb.startSlot != null && pa.startSlot !== pb.startSlot) return pa.startSlot - pb.startSlot;
  return (pa.endSlot ?? 0) - (pb.endSlot ?? 0);
}

export type OverviewCell = {
  count: number;
  itemIds: string[];
};

export type OverviewRow = {
  scene: WorkspaceSceneId;
  label: string;
  unassigned: number;
  buckets: Record<BucketKey, OverviewCell>;
};

export function buildAssignmentOverview(
  workbench: WorkbenchSnapshot,
  sceneLabels: Record<WorkspaceSceneId, string>,
): {columns: BucketKey[]; rows: OverviewRow[]} {
  const scan = (scene: WorkspaceSceneId, rows: ReadonlyArray<{id: string} & RowAssign>): OverviewRow => {
    let unassigned = 0;
    const buckets: Record<BucketKey, OverviewCell> = {};
    for (const r of rows) {
      if (r.queueStatus !== 'pending') continue;
      if (!r.assignedAuditorUserId) {
        unassigned++;
        continue;
      }
      const bk = bucketKeyFromAssignedRow(r);
      if (!bk) continue;
      if (!buckets[bk]) buckets[bk] = {count: 0, itemIds: []};
      buckets[bk].itemIds.push(r.id);
      buckets[bk].count = buckets[bk].itemIds.length;
    }
    return {scene, label: sceneLabels[scene], unassigned, buckets};
  };

  const rows: OverviewRow[] = [
    scan('flow_post', workbench.flowPosts),
    scan('avatar', workbench.avatarItems),
    scan('device_multi_user', workbench.deviceMultiItems),
    scan('report_new', workbench.reportNewItems),
  ];

  const colSet = new Set<BucketKey>();
  for (const row of rows) {
    for (const k of Object.keys(row.buckets)) {
      colSet.add(k);
    }
  }
  const columns = [...colSet].sort(compareBucketKeys);
  return {columns, rows};
}

/** 某审核员在某场景下、某分配时段内的一条总览块 */
export type SceneSlot = {
  bucketKey: BucketKey;
  windowLabel: string;
  count: number;
  itemIds: string[];
};

function windowLabelFromBucketKey(bk: BucketKey): string {
  const p = parseBucketKey(bk);
  if (p.legacy) return '历史（无时段记录）';
  if (
    p.day != null &&
    p.startSlot != null &&
    !Number.isNaN(p.startSlot) &&
    p.endSlot != null &&
    !Number.isNaN(p.endSlot)
  ) {
    return windowDisplayLabel(p.day, p.startSlot, p.endSlot);
  }
  return '未知时段';
}

/**
 * 将「按场景聚合的 buckets」转为总览表所需结构：`auditorRows[].byScene[sceneId]` 为各审核员在各场景下的时段块列表；
 * 管理总览表中行/列由 UI 决定（当前为行 = 场景、列 = 审核员）。
 */
export function buildAuditorSceneMatrix(
  overview: {columns: BucketKey[]; rows: OverviewRow[]},
  sceneOrder: readonly WorkspaceSceneId[],
  auditorRoleUserIds: string[],
  nameById: Map<string, string>,
): {
  sceneOrder: WorkspaceSceneId[];
  auditorRows: Array<{
    auditorId: string;
    displayName: string;
    byScene: Record<WorkspaceSceneId, SceneSlot[]>;
  }>;
} {
  const acc: Record<string, Partial<Record<WorkspaceSceneId, SceneSlot[]>>> = {};

  for (const r of overview.rows) {
    const scene = r.scene;
    for (const bk of Object.keys(r.buckets) as BucketKey[]) {
      const cell = r.buckets[bk];
      if (!cell || cell.count <= 0) continue;
      const aid = parseBucketKey(bk).auditorId;
      if (!acc[aid]) acc[aid] = {};
      if (!acc[aid][scene]) acc[aid][scene] = [];
      acc[aid][scene]!.push({
        bucketKey: bk,
        windowLabel: windowLabelFromBucketKey(bk),
        count: cell.count,
        itemIds: [...cell.itemIds],
      });
    }
  }

  for (const aid of Object.keys(acc)) {
    const m = acc[aid];
    if (!m) continue;
    for (const sc of sceneOrder) {
      const arr = m[sc];
      if (arr) arr.sort((a, b) => compareBucketKeys(a.bucketKey, b.bucketKey));
    }
  }

  const dataAuditorIds = new Set<string>();
  for (const col of overview.columns) {
    dataAuditorIds.add(parseBucketKey(col).auditorId);
  }
  const mergedIds = [...new Set([...auditorRoleUserIds, ...dataAuditorIds])];
  mergedIds.sort((a, b) =>
    (nameById.get(a) ?? a).localeCompare(nameById.get(b) ?? b, 'zh-CN', {numeric: true}),
  );

  const auditorRows = mergedIds.map((auditorId) => {
    const byScene = {} as Record<WorkspaceSceneId, SceneSlot[]>;
    for (const sc of sceneOrder) {
      byScene[sc] = acc[auditorId]?.[sc] ? [...acc[auditorId]![sc]!] : [];
    }
    return {
      auditorId,
      displayName: nameById.get(auditorId) ?? auditorId,
      byScene,
    };
  });

  return {sceneOrder: [...sceneOrder], auditorRows};
}
