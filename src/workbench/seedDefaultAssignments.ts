import type {AvatarItem, DeviceMultiUserRow, FlowPost, PersistedWorkbench, ReportNewRow} from './types';
import {defaultSeededAuditorUserIds} from '../demo/demoAuth';

const DAY = '2026-03-23';

type WindowPatch = {
  assignedAuditorUserId: string;
  assignedWindowDay: string;
  assignedWindowStartSlot: number;
  assignedWindowEndSlot: number;
};

type LegacyAssignPatch = {assignedAuditorUserId: string};

function win(auditor: string, start: number, end: number): WindowPatch {
  const s = Math.max(0, Math.min(47, start));
  const e = Math.max(s, Math.min(47, end));
  return {
    assignedAuditorUserId: auditor,
    assignedWindowDay: DAY,
    assignedWindowStartSlot: s,
    assignedWindowEndSlot: e,
  };
}

function legacy(auditor: string): LegacyAssignPatch {
  return {assignedAuditorUserId: auditor};
}

function patchById<T extends {id: string}>(
  items: T[],
  rules: Record<string, WindowPatch | LegacyAssignPatch>,
): T[] {
  return items.map((it) => {
    const r = rules[it.id];
    return r ? ({...it, ...r} as T) : it;
  });
}

/**
 * 默认工作台种子：每位默认审核员在四个场景下都至少有一条已分配待审，并追加一批同场景分配便于总览展示。
 * 审核员列表与 `defaultSeededAuditorUserIds()` 一致（见 `demoAuth.ts`）。
 */
export function applyDefaultWorkbenchAssignments(state: PersistedWorkbench): PersistedWorkbench {
  const auditorIds = defaultSeededAuditorUserIds();
  const na = auditorIds.length;
  if (na === 0) return state;

  const flowRules: Record<string, WindowPatch | LegacyAssignPatch> = {};
  const avatarRules: Record<string, WindowPatch | LegacyAssignPatch> = {};
  const deviceRules: Record<string, WindowPatch | LegacyAssignPatch> = {};
  const reportRules: Record<string, WindowPatch | LegacyAssignPatch> = {};

  // —— 每位审核员在每个场景至少 1 条（按 id 前 na 条一一对应）——
  for (let a = 0; a < na; a++) {
    const aid = auditorIds[a];
    const f0 = 8 + ((a * 5) % 16);
    flowRules[`post_${a + 1}`] = win(aid, f0, Math.min(f0 + 5, 47));

    const av0 = 16 + ((a * 3) % 12);
    avatarRules[`avatar_${a + 1}`] = win(aid, av0, Math.min(av0 + 5, 47));

    const d0 = 18 + ((a * 4) % 14);
    deviceRules[`dm_${a + 1}`] = win(aid, d0, Math.min(d0 + 4, 47));

    const r0 = 20 + ((a * 2) % 10);
    reportRules[`rn_${a + 1}`] = win(aid, r0, Math.min(r0 + 5, 47));
  }

  // —— 信息流：补充分配 + 少量无时段 legacy ——
  for (let i = na; i <= 21; i++) {
    const aid = auditorIds[i % na];
    const s = 24 + ((i - na) % 5) * 3;
    flowRules[`post_${i + 1}`] = win(aid, s, Math.min(s + 4, 47));
  }
  flowRules.post_23 = legacy(auditorIds[3 % na]);
  flowRules.post_24 = legacy(auditorIds[5 % na]);

  // —— 头像 ——
  for (let i = na; i < 36; i++) {
    const aid = auditorIds[i % na];
    const s = 10 + ((i - na) % 8) * 2;
    avatarRules[`avatar_${i + 1}`] = win(aid, s, Math.min(s + 5, 47));
  }
  avatarRules.avatar_37 = legacy(auditorIds[1 % na]);
  avatarRules.avatar_38 = legacy(auditorIds[4 % na]);

  // —— 一设备多用户 ——
  for (let i = na; i < 30; i++) {
    const aid = auditorIds[i % na];
    const s = 12 + ((i - na) % 7) * 2;
    deviceRules[`dm_${i + 1}`] = win(aid, s, Math.min(s + 4, 47));
  }
  deviceRules.dm_31 = legacy(auditorIds[2 % na]);

  // —— 举报 ——
  for (let i = na; i < 26; i++) {
    const aid = auditorIds[i % na];
    const s = 14 + ((i - na) % 6) * 3;
    reportRules[`rn_${i + 1}`] = win(aid, s, Math.min(s + 5, 47));
  }
  reportRules.rn_27 = legacy(auditorIds[0 % na]);
  reportRules.rn_28 = legacy(auditorIds[6 % na]);

  return {
    ...state,
    flowPosts: patchById<FlowPost>(state.flowPosts, flowRules),
    avatarItems: patchById<AvatarItem>(state.avatarItems, avatarRules),
    deviceMultiItems: patchById<DeviceMultiUserRow>(state.deviceMultiItems, deviceRules),
    reportNewItems: patchById<ReportNewRow>(state.reportNewItems, reportRules),
  };
}
