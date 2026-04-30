import type {WorkspaceSceneId} from './types';

export const PAGE_SIZE = 20;

export const SCENE_OPTIONS: {id: WorkspaceSceneId; label: string}[] = [
  {id: 'flow_post', label: '信息流贴文检测'},
  {id: 'avatar', label: '新用户头像'},
  {id: 'device_multi_user', label: '一设备多用户'},
  {id: 'report_new', label: '举报NEW'},
];

export const STORAGE_KEY = 'audit-workbench-state-v2';
