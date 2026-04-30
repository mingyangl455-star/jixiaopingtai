export type WorkspaceSceneId = 'flow_post' | 'avatar' | 'device_multi_user' | 'report_new';

export type PrimaryTab = 'pending' | 'reviewed' | 'inspected';

export type DisposalAction = 'hide' | 'fol' | 'fol2' | 'trash';

export type ReviewClass = 'problem' | 'clean';

export type QaResult = 'qualified' | 'unqualified';

export type QaInspectorRemarkEntry = {
  id: string;
  text: string;
  /** ISO 时间字符串 */
  at: string;
};

export interface FlowPost {
  id: string;
  user: string;
  avatar: string;
  gender: 'male' | 'female';
  age: number;
  uid: string;
  time: string;
  languages: string[];
  sysTag: string;
  content: string;
  analysis: string;
  scene: string;
  auditorId: string;
  /** Demo：管理面板分配后，仅该审核员账号在待审列表中可见（未分配则所有审核员可见） */
  assignedAuditorUserId?: string;
  /** Demo：管理面板分配时可同时指定质检员（当前仅做记录，不影响可见性） */
  assignedInspectorUserId?: string;
  /** 分配时记录的日期与半点区间（与 assignedAuditorUserId 同时写入） */
  assignedWindowDay?: string;
  assignedWindowStartSlot?: number;
  assignedWindowEndSlot?: number;
  /** 分配批次 id：用于展示“最初分配数量” */
  assignedBatchId?: string;
  /** 最初分配到该批次的总数量（即第一次分配时的 itemIds.length） */
  assignedBatchSize?: number;
  queueStatus: 'pending' | 'reviewed';
  reviewClass?: ReviewClass;
  disposalAtReview?: DisposalAction;
  qaInspected: boolean;
  qaResult?: QaResult;
  qaReason?: string;
  /** 质检员界面填写的备注（与合格/不合格独立）。旧字段，已被 qaInspectorRemarks 替代 */
  qaInspectorRemark?: string;
  /** 质检备注记录（支持多条，可编辑/追加） */
  qaInspectorRemarks?: QaInspectorRemarkEntry[];
}

export interface AvatarItem {
  id: string;
  jid: string;
  gender: 'male' | 'female';
  age: number;
  os: 'iOS' | '安卓';
  userId: string;
  timeLabel: string;
  languages: string;
  avatarUrl: string;
  systemNote?: string;
  assignedAuditorUserId?: string;
  assignedInspectorUserId?: string;
  assignedWindowDay?: string;
  assignedWindowStartSlot?: number;
  assignedWindowEndSlot?: number;
  assignedBatchId?: string;
  assignedBatchSize?: number;
  queueStatus: 'pending' | 'reviewed';
  reviewClass?: ReviewClass;
  disposalAtReview?: DisposalAction;
  qaInspected: boolean;
  qaResult?: QaResult;
  qaReason?: string;
  qaInspectorRemark?: string;
  qaInspectorRemarks?: QaInspectorRemarkEntry[];
}

/** 一设备多用户（信息不一致） */
export interface DeviceMultiUserRow {
  id: string;
  deviceId: string;
  userJid: string;
  avatarUrl: string;
  info1: string;
  userSummary: string;
  locationLine: string;
  langLine: string;
  osHeader: string;
  osDetail: string;
  timeLabel: string;
  mismatchHint?: string;
  assignedAuditorUserId?: string;
  assignedInspectorUserId?: string;
  assignedWindowDay?: string;
  assignedWindowStartSlot?: number;
  assignedWindowEndSlot?: number;
  assignedBatchId?: string;
  assignedBatchSize?: number;
  queueStatus: 'pending' | 'reviewed';
  reviewClass?: ReviewClass;
  disposalAtReview?: DisposalAction;
  qaInspected: boolean;
  qaResult?: QaResult;
  qaReason?: string;
  qaInspectorRemark?: string;
  qaInspectorRemarks?: QaInspectorRemarkEntry[];
}

/** 举报 NEW */
export interface ReportNewRow {
  id: string;
  avatarUrl: string;
  info1: string;
  userBlock: string;
  reason: string;
  reporterLine: string;
  location: string;
  motherTongue: string;
  learningLang: string;
  reportTime: string;
  registerTime: string;
  handlerLine: string;
  osLine: string;
  assignedAuditorUserId?: string;
  assignedInspectorUserId?: string;
  assignedWindowDay?: string;
  assignedWindowStartSlot?: number;
  assignedWindowEndSlot?: number;
  assignedBatchId?: string;
  assignedBatchSize?: number;
  queueStatus: 'pending' | 'reviewed';
  reviewClass?: ReviewClass;
  disposalAtReview?: DisposalAction;
  qaInspected: boolean;
  qaResult?: QaResult;
  qaReason?: string;
  qaInspectorRemark?: string;
  qaInspectorRemarks?: QaInspectorRemarkEntry[];
}

export interface PersistedWorkbench {
  v: 2;
  flowPosts: FlowPost[];
  avatarItems: AvatarItem[];
  deviceMultiItems: DeviceMultiUserRow[];
  reportNewItems: ReportNewRow[];
  pendingPage: Record<WorkspaceSceneId, number>;
}
