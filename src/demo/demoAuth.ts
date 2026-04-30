import type {PrimaryTab} from '../workbench/types';
import type {DemoAuthState, DemoUser, InspectorTabId} from './authTypes';
import {AUTH_STORAGE_KEY} from './authTypes';

const DEFAULT_USERS: DemoUser[] = [
  {id: 'u_admin', name: '系统管理员', role: 'admin'},
  {id: 'u_auditor', name: '审核员-张三', role: 'auditor'},
  {id: 'u_auditor2', name: '审核员-王五', role: 'auditor'},
  {id: 'u_auditor3', name: '审核员-赵六', role: 'auditor'},
  {id: 'u_auditor4', name: '审核员-钱七', role: 'auditor'},
  {id: 'u_auditor5', name: '审核员-孙八', role: 'auditor'},
  {id: 'u_auditor6', name: '审核员-周九', role: 'auditor'},
  {id: 'u_auditor7', name: '审核员-吴十', role: 'auditor'},
  {id: 'u_inspector', name: '质检员-李四', role: 'inspector'},
];

/** 与默认工作台种子分配一致：所有默认审核员 id */
export function defaultSeededAuditorUserIds(): string[] {
  return DEFAULT_USERS.filter((u) => u.role === 'auditor').map((u) => u.id);
}

const defaultAuditorTabs: Record<PrimaryTab, boolean> = {
  pending: true,
  reviewed: true,
  inspected: true,
};

const defaultInspectorTabs: Record<InspectorTabId, boolean> = {
  pending_qc: true,
  done_qc: true,
};

function atLeastOneAuditor(tabs: Record<PrimaryTab, boolean>): Record<PrimaryTab, boolean> {
  const any = (['pending', 'reviewed', 'inspected'] as const).some((k) => tabs[k]);
  return any ? tabs : {...tabs, pending: true};
}

function atLeastOneInspector(tabs: Record<InspectorTabId, boolean>): Record<InspectorTabId, boolean> {
  const any = (['pending_qc', 'done_qc'] as const).some((k) => tabs[k]);
  return any ? tabs : {...tabs, pending_qc: true};
}

export function defaultAuthState(): DemoAuthState {
  return {
    users: DEFAULT_USERS,
    activeUserId: 'u_admin',
    auditorTabs: {...defaultAuditorTabs},
    inspectorTabs: {...defaultInspectorTabs},
  };
}

export function loadAuthState(): DemoAuthState {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return defaultAuthState();
    const p = JSON.parse(raw) as Partial<DemoAuthState>;
    if (!Array.isArray(p.users) || typeof p.activeUserId !== 'string') {
      return defaultAuthState();
    }
    const incoming = p.users as DemoUser[];
    const ids = new Set(incoming.map((u) => u.id));
    const mergedUsers = [...incoming, ...DEFAULT_USERS.filter((d) => !ids.has(d.id))];
    const activeOk =
      typeof p.activeUserId === 'string' && mergedUsers.some((u) => u.id === p.activeUserId);
    /** 损坏或过期配置里 activeUserId 可能指向已删除账号，避免整页空白 */
    const activeUserId = activeOk ? p.activeUserId : 'u_admin';
    const next: DemoAuthState = {
      users: mergedUsers,
      activeUserId,
      auditorTabs: atLeastOneAuditor({...defaultAuditorTabs, ...(p.auditorTabs ?? {})}),
      inspectorTabs: atLeastOneInspector({...defaultInspectorTabs, ...(p.inspectorTabs ?? {})}),
    };
    if (!activeOk) {
      try {
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    }
    return next;
  } catch {
    return defaultAuthState();
  }
}

export function saveAuthState(s: DemoAuthState) {
  try {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export function activeUser(state: DemoAuthState): DemoUser | undefined {
  return state.users.find((u) => u.id === state.activeUserId);
}
