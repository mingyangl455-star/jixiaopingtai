import type {DisposalAction, FlowPost, QaInspectorRemarkEntry} from '../workbench/types';

/** 供信息流质检卡片（ModerationCard）使用的兼容结构 */
export interface LegacyPostShape {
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
  isAudited: boolean;
  appliedAction?: DisposalAction;
  qualityStatus?: 'qualified' | 'unqualified';
  unqualifiedReason?: string;
  qaInspected?: boolean;
  inspectorRemarks?: QaInspectorRemarkEntry[];
}

export function flowPostToLegacy(
  p: FlowPost,
  pendingDraft?: DisposalAction,
): LegacyPostShape {
  const reviewed = p.queueStatus === 'reviewed';
  return {
    id: p.id,
    user: p.user,
    avatar: p.avatar,
    gender: p.gender,
    age: p.age,
    uid: p.uid,
    time: p.time,
    languages: p.languages,
    sysTag: p.sysTag,
    content: p.content,
    analysis: p.analysis,
    scene: p.scene,
    auditorId: p.auditorId,
    isAudited: reviewed,
    appliedAction: reviewed
      ? p.reviewClass === 'problem'
        ? p.disposalAtReview
        : undefined
      : pendingDraft,
    qualityStatus:
      p.qaResult === 'qualified'
        ? 'qualified'
        : p.qaResult === 'unqualified'
          ? 'unqualified'
          : undefined,
    unqualifiedReason: p.qaReason,
    qaInspected: p.qaInspected,
    inspectorRemarks: p.qaInspectorRemarks,
  };
}
