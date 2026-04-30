import type {PrimaryTab} from '../workbench/types';

export type DemoRole = 'admin' | 'auditor' | 'inspector';

/** 质检员侧栏：待质检、已质检（已通过/已反馈通过右上角筛选区分） */
export type InspectorTabId = 'pending_qc' | 'done_qc';

export interface DemoUser {
  id: string;
  name: string;
  role: DemoRole;
}

export interface DemoAuthState {
  users: DemoUser[];
  activeUserId: string;
  /** 审核员工作台各 Tab 是否可见（与 PrimaryTab 一致） */
  auditorTabs: Record<PrimaryTab, boolean>;
  /** 质检员界面各 Tab 是否可见 */
  inspectorTabs: Record<InspectorTabId, boolean>;
}

export const AUTH_STORAGE_KEY = 'audit-demo-auth-v1';
