import type {AvatarItem, DeviceMultiUserRow, FlowPost, ReportNewRow} from './types';
import {LEGACY_FLOW_SEED} from './legacyFlowSeed';

export function buildDefaultFlowPosts(): FlowPost[] {
  return LEGACY_FLOW_SEED.map((p) => ({
    ...p,
    queueStatus: 'pending',
    qaInspected: false,
  }));
}

const LANG_PAIRS = [
  'Malay : English',
  'Chinese Simplified : English',
  'English',
  'Zh : En',
  'Japanese : English',
];

export function buildDefaultAvatarItems(): AvatarItem[] {
  const n = 45;
  const items: AvatarItem[] = [];
  for (let i = 0; i < n; i++) {
    const gender = i % 3 === 0 ? 'female' : 'male';
    const os = i % 2 === 0 ? 'iOS' : '安卓';
    const baseJid = 155_800_000 + i;
    const note =
      i % 7 === 2
        ? 'HIDE: 24/04/08 系统:en转译命中敏感'
        : i % 11 === 5
          ? '系统: 头像含二维码风险'
          : undefined;
    items.push({
      id: `avatar_${i + 1}`,
      jid: String(baseJid),
      gender,
      age: 14 + (i % 40),
      os,
      userId: `b_user_${(i * 17 + 11).toString(36)}`,
      timeLabel: `24年04月${String((i % 28) + 1).padStart(2, '0')}日 ${String(8 + (i % 10)).padStart(2, '0')}:${String((i * 3) % 60).padStart(2, '0')}`,
      languages: LANG_PAIRS[i % LANG_PAIRS.length],
      avatarUrl: `https://picsum.photos/seed/avatar${i}/120/120`,
      systemNote: note,
      queueStatus: 'pending',
      qaInspected: false,
    });
  }
  return items;
}

export function buildDefaultDeviceMultiUserRows(): DeviceMultiUserRow[] {
  const n = 45;
  const rows: DeviceMultiUserRow[] = [];
  const countries = ['Iraq', 'Morocco', 'Japan', 'China', 'Egypt', 'Brazil'];
  for (let i = 0; i < n; i++) {
    const g = i % 2 === 0 ? '女' : '男';
    const id = i + 1;
    const c1 = countries[i % countries.length];
    const c2 = countries[(i + 2) % countries.length];
    const mismatch = i % 5 === 0 ? `${c1} / ${c2} 定位不一致` : undefined;
    rows.push({
      id: `dm_${id}`,
      deviceId: `DEV${(1_659_000 + i).toString(16).toUpperCase()}`,
      userJid: String(165_911_000 + i),
      avatarUrl: `https://picsum.photos/seed/dm${i}/48/48`,
      info1: `${g} ${18 + (i % 20)} · ${i % 3 === 0 ? '主播' : i % 3 === 1 ? '房主' : '普通'} · 语聊开`,
      userSummary: `ID: u_${(i * 13).toString(36)} · 昵称: User_${i} · 手机尾号 ${(i * 7) % 10000}`,
      locationLine: `国籍地区: ${c1} · IP: 192.168.${i % 255}.${(i * 3) % 255} (${c2})`,
      langLine: `母语: Arabic [${i % 3}] · 学习: English [${(i + 1) % 5}]`,
      osHeader: i % 2 === 0 ? `安卓 R: ${1 + (i % 3)} L: ${7 + (i % 8)}` : `iOS R: ${1 + (i % 2)} L: ${10 + (i % 12)}`,
      osDetail: `${i % 2 === 0 ? 'RMX3020' : 'iPhone12,1'} · 风险分 ${20 + (i % 60)} · 信用分 ${700 + (i % 150)}`,
      timeLabel: `24/04/${String((i % 28) + 1).padStart(2, '0')} ${9 + (i % 8)}:${String((i * 5) % 60).padStart(2, '0')}`,
      mismatchHint: mismatch,
      queueStatus: 'pending',
      qaInspected: false,
    });
  }
  return rows;
}

export function buildDefaultReportNewRows(): ReportNewRow[] {
  const n = 45;
  const rows: ReportNewRow[] = [];
  const reasons = [
    '1: 报告辱骂[聊天]',
    '2: 广告导流[资料]',
    '3: 色情低俗[动态]',
    '4: 骚扰他人[私信]',
  ];
  for (let i = 0; i < n; i++) {
    const id = i + 1;
    rows.push({
      id: `rn_${id}`,
      avatarUrl: `https://picsum.photos/seed/rn${i}/48/48`,
      info1: `JID ${165_900_000 + i} · ${i % 2 === 0 ? '女' : '男'} ${16 + (i % 25)} · 主播`,
      userBlock: `ID: rep_u_${i.toString(36)} · Google: u${i}@mail.com · AT: ${i % 20}% IN: ${70 + (i % 25)}%`,
      reason: reasons[i % reasons.length],
      reporterLine: `R=${1 + (i % 3)} B=${5 + (i % 8)} S=${i % 2}`,
      location: `IP国家: Korea · 城市: Seoul · ${100 + i}.${200 + i}.${i % 255}.${i % 200}`,
      motherTongue: i % 4 === 0 ? 'Hindi' : i % 4 === 1 ? 'Korean' : 'Arabic',
      learningLang: `English [${i % 4}] · Chinese [${(i + 1) % 3}]`,
      reportTime: `2026-04-${String((i % 28) + 1).padStart(2, '0')} 14:${String((i * 2) % 60).padStart(2, '0')}`,
      registerTime: `2025-11-${String((i % 27) + 1).padStart(2, '0')} 09:10`,
      handlerLine: '',
      osLine: `${i % 2 === 0 ? 'Android' : 'iOS'} ${i % 2 === 0 ? 'SM-A065F' : 'iPhone14,3'} · v${3 + (i % 2)}.${(i % 9) + 1}.${i % 20}`,
      queueStatus: 'pending',
      qaInspected: false,
    });
  }
  return rows;
}
