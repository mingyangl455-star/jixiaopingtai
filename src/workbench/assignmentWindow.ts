import type {AvatarItem, DeviceMultiUserRow, FlowPost, ReportNewRow, WorkspaceSceneId} from './types';

export const HALF_HOUR_MS = 30 * 60 * 1000;
export const SLOTS_PER_DAY = 48;

/** 某日第 slot 个半点（0=00:00 … 47=23:30）的起始时刻 */
export function slotStartOnDay(dayYmd: string, slot: number): Date | null {
  const m = dayYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m || slot < 0 || slot >= SLOTS_PER_DAY) return null;
  const y = +m[1];
  const mo = +m[2] - 1;
  const d = +m[3];
  const h = Math.floor(slot / 2);
  const min = (slot % 2) * 30;
  return new Date(y, mo, d, h, min, 0, 0);
}

/** 含首尾 slot：窗口为 [startSlot, endSlot] 的半开区间 [start, endSlot 结束时刻) */
export function buildHalfHourWindow(
  dayYmd: string,
  startSlot: number,
  endSlot: number,
): {start: Date; endExclusive: Date} | null {
  if (endSlot < startSlot || startSlot < 0 || endSlot >= SLOTS_PER_DAY) return null;
  const start = slotStartOnDay(dayYmd, startSlot);
  if (!start) return null;
  const endStart = slotStartOnDay(dayYmd, endSlot);
  if (!endStart) return null;
  return {start, endExclusive: new Date(endStart.getTime() + HALF_HOUR_MS)};
}

export function formatHalfHourLabel(slot: number): string {
  const h = Math.floor(slot / 2);
  const m = (slot % 2) * 30;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** 展示分配窗口文案，如 2026-03-23 08:00–10:30 */
export function windowDisplayLabel(dayYmd: string, startSlot: number, endSlot: number): string {
  return `${dayYmd} ${formatHalfHourLabel(startSlot)}–${formatHalfHourLabel(endSlot)}`;
}

export function parseFlowPostInstant(time: string): Date | null {
  const t = time.trim();
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})[\sT](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], m[6] ? +m[6] : 0, 0);
}

export function parseAvatarInstant(label: string): Date | null {
  const m = label.trim().match(/^(\d{2})年(\d{2})月(\d{2})日\s+(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const y = 2000 + +m[1];
  return new Date(y, +m[2] - 1, +m[3], +m[4], +m[5], 0, 0);
}

export function parseDeviceInstant(label: string): Date | null {
  const m = label.trim().match(/^(\d{2})\/(\d{2})\/(\d{2})\s+(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const y = 2000 + +m[1];
  return new Date(y, +m[2] - 1, +m[3], +m[4], +m[5], 0, 0);
}

export function parseReportInstant(row: ReportNewRow): Date | null {
  const t = row.reportTime?.trim() ?? '';
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})[\sT](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], m[6] ? +m[6] : 0, 0);
}

export type PendingMatch = {id: string; title: string; atLabel: string};

/** 待审分页：审核员仅看到自己名下或未分配的待审；已审等仍用完整列表 */
export function filterRowsForAuditorPendingPaging<T extends {queueStatus: string; assignedAuditorUserId?: string}>(
  rows: T[],
  isAuditor: boolean,
  activeUserId: string,
): T[] {
  if (!isAuditor) return rows;
  return rows.filter(
    (r) => r.queueStatus !== 'pending' || !r.assignedAuditorUserId || r.assignedAuditorUserId === activeUserId,
  );
}

function inWindow(t: Date | null, start: Date, endExclusive: Date): boolean {
  if (!t) return false;
  return t.getTime() >= start.getTime() && t.getTime() < endExclusive.getTime();
}

export function collectPendingInWindow(
  scene: WorkspaceSceneId,
  win: {start: Date; endExclusive: Date},
  data: {
    flowPosts: FlowPost[];
    avatarItems: AvatarItem[];
    deviceMultiItems: DeviceMultiUserRow[];
    reportNewItems: ReportNewRow[];
  },
): PendingMatch[] {
  const out: PendingMatch[] = [];
  if (scene === 'flow_post') {
    for (const p of data.flowPosts) {
      if (p.queueStatus !== 'pending') continue;
      const inst = parseFlowPostInstant(p.time);
      if (!inWindow(inst, win.start, win.endExclusive)) continue;
      out.push({
        id: p.id,
        title: `${p.user} · ${p.scene}`,
        atLabel: p.time,
      });
    }
  } else if (scene === 'avatar') {
    for (const p of data.avatarItems) {
      if (p.queueStatus !== 'pending') continue;
      const inst = parseAvatarInstant(p.timeLabel);
      if (!inWindow(inst, win.start, win.endExclusive)) continue;
      out.push({id: p.id, title: `头像 ${p.jid}`, atLabel: p.timeLabel});
    }
  } else if (scene === 'device_multi_user') {
    for (const p of data.deviceMultiItems) {
      if (p.queueStatus !== 'pending') continue;
      const inst = parseDeviceInstant(p.timeLabel);
      if (!inWindow(inst, win.start, win.endExclusive)) continue;
      out.push({id: p.id, title: `设备 ${p.deviceId}`, atLabel: p.timeLabel});
    }
  } else {
    for (const p of data.reportNewItems) {
      if (p.queueStatus !== 'pending') continue;
      const inst = parseReportInstant(p);
      if (!inWindow(inst, win.start, win.endExclusive)) continue;
      out.push({id: p.id, title: p.reason.slice(0, 40), atLabel: p.reportTime});
    }
  }
  return out;
}
