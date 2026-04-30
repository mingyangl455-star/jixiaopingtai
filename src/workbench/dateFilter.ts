import type {AvatarItem, DeviceMultiUserRow, FlowPost, ReportNewRow} from './types';

/** 归一化为 YYYY-MM-DD，无法解析时返回 null */
export function parseFlowPostDay(time: string): string | null {
  const m = time.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/** 如 24年04月05日 → 2024-04-05（两位年按 2000+ 解释） */
export function parseCnYearMonthDayLabel(label: string): string | null {
  const m = label.trim().match(/^(\d{2})年(\d{2})月(\d{2})日/);
  if (!m) return null;
  const y = 2000 + Number(m[1]);
  return `${y}-${m[2]}-${m[3]}`;
}

/** 如 24/04/05 → 2024-04-05 */
export function parseSlashDayLabel(label: string): string | null {
  const m = label.trim().match(/^(\d{2})\/(\d{2})\/(\d{2})\b/);
  if (!m) return null;
  const y = 2000 + Number(m[1]);
  return `${y}-${m[2]}-${m[3]}`;
}

export function parseReportPrimaryDay(row: ReportNewRow): string | null {
  return parseFlowPostDay(row.reportTime) ?? parseFlowPostDay(row.registerTime);
}

export function rowDayForFilter(
  kind: 'flow_post' | 'avatar' | 'device_multi_user' | 'report_new',
  row: FlowPost | AvatarItem | DeviceMultiUserRow | ReportNewRow,
): string | null {
  if (kind === 'flow_post') return parseFlowPostDay((row as FlowPost).time);
  if (kind === 'avatar') return parseCnYearMonthDayLabel((row as AvatarItem).timeLabel);
  if (kind === 'device_multi_user') return parseSlashDayLabel((row as DeviceMultiUserRow).timeLabel);
  return parseReportPrimaryDay(row as ReportNewRow);
}

export function dayInRange(day: string | null, range: null | {start: string; end: string}): boolean {
  if (!range) return true;
  if (!day) return false;
  return day >= range.start && day <= range.end;
}
