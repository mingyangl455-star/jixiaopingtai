import React, {useMemo} from 'react';
import {
  User,
  Clock,
  ClipboardCheck,
  CheckCircle2,
  CheckCircle,
  AlertCircle,
  BarChart3,
} from 'lucide-react';
import type {LegacyPostShape} from '../adapters/flowPostAdapter';

const AUDITORS = ['Auditor_001', 'Auditor_002', 'Auditor_003', 'Auditor_007'];

export function StatItem({label, value, color}: {label: string; value: number; color: string}) {
  return (
    <div className="flex flex-col items-center">
      <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">{label}</span>
      <span className={`text-lg font-bold tabular-nums ${color}`}>{value}</span>
    </div>
  );
}

export function InspectorDashboard({
  posts,
  onNavigate,
}: {
  posts: LegacyPostShape[];
  onNavigate: (auditor: string, status: 'all' | 'qualified' | 'unqualified') => void;
}) {
  const stats = useMemo(() => {
    return AUDITORS.map((auditorId) => {
      const assignedPosts = posts.filter((p) => p.auditorId === auditorId);
      const auditedPosts = assignedPosts.filter((p) => p.isAudited);
      const qualified = auditedPosts.filter((p) => p.qualityStatus === 'qualified');
      const unqualified = auditedPosts.filter((p) => p.qualityStatus === 'unqualified');
      const pending = assignedPosts.length - auditedPosts.length;

      const totalAudited = auditedPosts.length;
      const qualityRate =
        totalAudited > 0 ? (((totalAudited - unqualified.length) / totalAudited) * 100).toFixed(1) : '100';

      return {
        auditorId,
        assigned: assignedPosts.length,
        audited: totalAudited,
        qualified: qualified.length,
        unqualified: unqualified.length,
        pending,
        qualityRate,
      };
    });
  }, [posts]);

  return (
    <div className="bg-gray-50 min-h-screen px-6 py-8">
      <div className="max-w-7xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <BarChart3 className="w-7 h-7 text-blue-600" />
              全量质检看板
            </h2>
            <p className="text-sm text-gray-500 mt-1">实时监控审核员工作效率与质量指标</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 bg-white border border-gray-200 rounded-lg px-4 py-2 shadow-sm">
              <Clock className="w-4 h-4 text-gray-400" />
              <span className="text-sm font-bold text-gray-600">统计周期:</span>
              <select className="bg-transparent text-sm font-bold text-blue-600 outline-none cursor-pointer">
                <option>今日 (2026-03-23)</option>
                <option>近7日</option>
                <option>本月</option>
              </select>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {stats.map((stat) => (
            <div
              key={stat.auditorId}
              className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm hover:shadow-md transition-all"
            >
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center border border-blue-100">
                    <User className="w-5 h-5 text-blue-600" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-gray-900">{stat.auditorId}</h3>
                    <span className="text-xs text-gray-400 font-medium tracking-wide uppercase">审核员详情</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-bold text-blue-600">{stat.qualityRate}%</div>
                  <div className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">综合合格率</div>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <DashboardStatCard
                  label="已分配"
                  value={stat.assigned}
                  icon={<ClipboardCheck className="w-4 h-4" />}
                  color="blue"
                  onClick={() => onNavigate(stat.auditorId, 'all')}
                />
                <DashboardStatCard
                  label="已审核"
                  value={stat.audited}
                  icon={<CheckCircle className="w-4 h-4" />}
                  color="green"
                  onClick={() => onNavigate(stat.auditorId, 'all')}
                />
                <DashboardStatCard
                  label="合格数"
                  value={stat.qualified}
                  icon={<CheckCircle2 className="w-4 h-4" />}
                  color="emerald"
                  onClick={() => onNavigate(stat.auditorId, 'qualified')}
                />
                <DashboardStatCard
                  label="不合格"
                  value={stat.unqualified}
                  icon={<AlertCircle className="w-4 h-4" />}
                  color="red"
                  onClick={() => onNavigate(stat.auditorId, 'unqualified')}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function DashboardStatCard({
  label,
  value,
  icon,
  color,
  onClick,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  color: string;
  onClick: () => void;
}) {
  const colorMap: Record<string, string> = {
    blue: 'bg-blue-50 text-blue-600 border-blue-100 hover:bg-blue-100',
    green: 'bg-green-50 text-green-600 border-green-100 hover:bg-green-100',
    emerald: 'bg-emerald-50 text-emerald-600 border-emerald-100 hover:bg-emerald-100',
    red: 'bg-red-50 text-red-600 border-red-100 hover:bg-red-100',
  };

  return (
    <button
      type="button"
      onClick={onClick}
      className={`p-3 rounded-xl border transition-all text-left group ${colorMap[color] || colorMap.blue}`}
    >
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] font-bold uppercase tracking-wider opacity-70">{label}</span>
        <div className="opacity-40 group-hover:opacity-100 transition-opacity">{icon}</div>
      </div>
      <div className="text-xl font-bold tabular-nums">{value}</div>
    </button>
  );
}
