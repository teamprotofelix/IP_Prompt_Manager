import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { promptApi } from '../lib/api';
import request from '../lib/api';
import { CATEGORIES, getCategory } from '../constants/categories';

export default function DashboardPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState({
    prompts: 0,
    templates: 0,
    byCategory: {},
    evaluations: 0,
    avgScore: null,
    optimizations: 0,
    runningOpt: 0,
    documents: 0,
  });
  const [recent, setRecent] = useState([]);
  const [recentEvals, setRecentEvals] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadStats() {
      try {
        const [promptsRes, evalsRes, optsRes, docsRes] = await Promise.all([
          promptApi.list({}),
          request('/evaluations?limit=8').catch(() => ({ evaluations: [] })),
          request('/optimizations').catch(() => ({ runs: [] })),
          request('/ragenhancer/documents').catch(() => ({ documents: [] })),
        ]);

        const prompts = promptsRes.prompts || [];
        const evaluations = evalsRes.evaluations || [];
        const runs = optsRes.runs || [];
        const documents = docsRes.documents || [];

        const byCategory = {};
        for (const c of CATEGORIES) byCategory[c.id] = 0;
        let templates = 0;
        for (const p of prompts) {
          if (p.category && byCategory[p.category] !== undefined) byCategory[p.category] += 1;
          if (p.is_template) templates += 1;
        }

        const scores = evaluations.map((e) => Number(e.total_score)).filter((n) => !Number.isNaN(n));
        const avgScore = scores.length ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) : null;

        setStats({
          prompts: prompts.length,
          templates,
          byCategory,
          evaluations: evaluations.length,
          avgScore,
          optimizations: runs.length,
          runningOpt: runs.filter((r) => r.status === 'running').length,
          documents: documents.length,
        });
        setRecent(prompts.slice(0, 6));
        setRecentEvals(evaluations.slice(0, 5));
      } catch (err) {
        console.error('Failed to load stats:', err);
      } finally {
        setLoading(false);
      }
    }
    loadStats();
  }, []);

  const maxCat = Math.max(1, ...Object.values(stats.byCategory || {}));

  return (
    <div className="dashboard-page">
      <div className="section-inner dashboard-inner">
        <motion.div
          className="dashboard-hero"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7 }}
        >
          <h1 className="section-title" style={{ marginBottom: 8 }}>
            환영합니다, {user?.username}님
          </h1>
          <p className="dashboard-lead">
            특허·실용신안 심사 프롬프트를 한곳에서 관리·평가·강화·최적화하세요.
          </p>
        </motion.div>

        <motion.div
          className="stats-row"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
        >
          <StatCard icon="📝" value={loading ? '…' : stats.prompts} label="전체 프롬프트" />
          <StatCard icon="⭐" value={loading ? '…' : stats.templates} label="시드 템플릿" />
          <StatCard icon="📊" value={loading ? '…' : stats.evaluations} label="최근 평가 조회" />
          <StatCard
            icon="🎯"
            value={loading ? '…' : stats.avgScore != null ? `${stats.avgScore}` : '-'}
            label="평균 평가 점수"
            hint="/25"
          />
          <StatCard icon="🔄" value={loading ? '…' : stats.optimizations} label="최적화 실행" />
          <StatCard icon="📚" value={loading ? '…' : stats.documents} label="RAG 지식 문서" />
        </motion.div>

        {stats.runningOpt > 0 && (
          <div className="glass-card dash-banner">
            ⚡ 최적화 작업 <strong>{stats.runningOpt}</strong>건이 실행 중입니다.{' '}
            <Link to="/optimizer">바로가기 →</Link>
          </div>
        )}

        <div className="dash-two-col">
          <motion.section
            className="glass-card dash-panel"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25 }}
          >
            <h2 className="dash-h2">📂 카테고리 분포</h2>
            <div className="cat-bars">
              {CATEGORIES.map((c) => {
                const n = stats.byCategory[c.id] || 0;
                const pct = Math.round((n / maxCat) * 100);
                return (
                  <div key={c.id} className="cat-bar-row">
                    <div className="cat-bar-label">
                      <span>
                        {c.icon} {c.label}
                      </span>
                      <strong>{loading ? '…' : n}</strong>
                    </div>
                    <div className="cat-bar-track">
                      <motion.div
                        className="cat-bar-fill"
                        initial={{ width: 0 }}
                        animate={{ width: loading ? 0 : `${pct}%` }}
                        transition={{ duration: 0.7 }}
                        style={{ background: c.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <Link to="/workspace" className="dash-link">
              워크스페이스에서 관리 →
            </Link>
          </motion.section>

          <motion.section
            className="glass-card dash-panel"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
          >
            <h2 className="dash-h2">⚡ 빠른 작업</h2>
            <div className="actions-grid">
              <Link to="/workspace" className="action-card glass-card">
                <span className="action-icon">✏️</span>
                <span className="action-title">프롬프트 작성</span>
                <span className="action-desc">기재불비 · 신규성/진보성 · 고객지향성</span>
              </Link>
              <Link to="/ragenhancer" className="action-card glass-card">
                <span className="action-icon">🚀</span>
                <span className="action-title">RAG 강화</span>
                <span className="action-desc">지식 검색 기반 프롬프트 강화</span>
              </Link>
              <Link to="/manager" className="action-card glass-card">
                <span className="action-icon">📊</span>
                <span className="action-title">프롬프트 평가</span>
                <span className="action-desc">5기준 AI 평가 · 기록 열람</span>
              </Link>
              <Link to="/optimizer" className="action-card glass-card">
                <span className="action-icon">🔄</span>
                <span className="action-title">자동 최적화</span>
                <span className="action-desc">Agent 루프 개선</span>
              </Link>
              <Link to="/experiment" className="action-card glass-card">
                <span className="action-icon">🧪</span>
                <span className="action-title">A/B 실험</span>
                <span className="action-desc">버전 비교 테스트</span>
              </Link>
              {user?.role === 'admin' && (
                <Link to="/admin" className="action-card glass-card">
                  <span className="action-icon">🛡️</span>
                  <span className="action-title">관리자</span>
                  <span className="action-desc">사용자 승인 · 역할</span>
                </Link>
              )}
            </div>
          </motion.section>
        </div>

        <div className="dash-two-col" style={{ marginTop: 20 }}>
          <motion.section
            className="glass-card dash-panel"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.35 }}
          >
            <h2 className="dash-h2">🕒 최근 프롬프트</h2>
            {recent.length === 0 && !loading && <p className="dash-empty">아직 프롬프트가 없습니다.</p>}
            <div className="recent-list">
              {recent.map((p) => {
                const cat = getCategory(p.category);
                return (
                  <Link key={p.id} to="/workspace" className="recent-item">
                    <div>
                      <div className="recent-title">{p.title}</div>
                      {cat && (
                        <span className="recent-cat" style={{ color: cat.color }}>
                          {cat.icon} {cat.label}
                        </span>
                      )}
                    </div>
                    <span className="recent-date">{new Date(p.updated_at).toLocaleDateString()}</span>
                  </Link>
                );
              })}
            </div>
          </motion.section>

          <motion.section
            className="glass-card dash-panel"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4 }}
          >
            <h2 className="dash-h2">📋 최근 평가</h2>
            {recentEvals.length === 0 && !loading && <p className="dash-empty">평가 기록이 없습니다. Manager에서 평가해보세요.</p>}
            <div className="recent-list">
              {recentEvals.map((e) => (
                <Link key={e.id} to="/manager" className="recent-item">
                  <div>
                    <div className="recent-title">{e.prompt_title || `평가 #${e.id}`}</div>
                    <span className="recent-cat" style={{ color: 'var(--accent-gold-light)' }}>
                      {e.is_learning ? '학습' : '평가'} · {e.total_score}/25
                    </span>
                  </div>
                  <span className="recent-date">{new Date(e.created_at).toLocaleDateString()}</span>
                </Link>
              ))}
            </div>
            <Link to="/manager" className="dash-link">
              평가 페이지로 →
            </Link>
          </motion.section>
        </div>

        <motion.section
          className="glass-card dash-panel tips-panel"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.45 }}
        >
          <h2 className="dash-h2">🧭 추천 워크플로</h2>
          <ol className="tips-list">
            <li>
              <strong>워크스페이스</strong>에서 시드 프롬프트를 고르거나 새 프롬프트를 작성합니다.
            </li>
            <li>
              <strong>RAG 강화</strong>로 심사 지식 문서를 반영해 본문을 보강합니다.
            </li>
            <li>
              <strong>Manager 평가</strong>로 5기준 점수를 확인하고 기록을 남깁니다.
            </li>
            <li>
              <strong>Opti-Prompt</strong>로 Agent 자동 개선 루프를 돌립니다.
            </li>
          </ol>
        </motion.section>
      </div>

      <style>{`
        .dashboard-page {
          min-height: 100vh;
          display: flex;
          justify-content: center;
        }
        .dashboard-inner {
          width: 100%;
          max-width: 1100px;
          margin: 0 auto;
          padding: 100px 24px 60px;
          box-sizing: border-box;
        }
        .dashboard-hero { text-align: center; margin-bottom: 8px; }
        .dashboard-lead {
          color: var(--text-secondary);
          margin: 0 auto 8px;
          max-width: 560px;
          line-height: 1.55;
        }
        .stats-row {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
          gap: 14px;
          margin: 28px 0 20px;
        }
        .stat-card {
          padding: 18px 14px;
          text-align: center;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .stat-icon { font-size: 1.5rem; }
        .stat-number {
          font-size: 1.7rem;
          font-weight: 700;
          color: var(--accent-gold-light);
          font-family: var(--font-title);
        }
        .stat-hint { font-size: 0.75rem; color: var(--text-dim); margin-left: 2px; }
        .stat-label { color: var(--text-secondary); font-size: 0.82rem; }
        .dash-banner {
          padding: 12px 16px;
          margin-bottom: 16px;
          text-align: center;
          font-size: 0.92rem;
          border: 1px solid rgba(212,165,116,0.3);
          background: rgba(212,165,116,0.08);
        }
        .dash-banner a { color: var(--accent-gold-light); margin-left: 6px; }
        .dash-two-col {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 20px;
        }
        @media (max-width: 860px) {
          .dash-two-col { grid-template-columns: 1fr; }
        }
        .dash-panel { padding: 22px; }
        .dash-h2 {
          font-size: 1.15rem;
          margin: 0 0 16px;
          background: linear-gradient(135deg, #c4b5fd, #a78bfa);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
        }
        .cat-bars { display: flex; flex-direction: column; gap: 12px; }
        .cat-bar-label {
          display: flex; justify-content: space-between;
          font-size: 0.88rem; margin-bottom: 4px;
        }
        .cat-bar-track {
          height: 8px; border-radius: 99px;
          background: rgba(255,255,255,0.08); overflow: hidden;
        }
        .cat-bar-fill { height: 100%; border-radius: 99px; min-width: 0; }
        .dash-link {
          display: inline-block; margin-top: 14px;
          font-size: 0.85rem; color: var(--accent-gold-light); text-decoration: none;
        }
        .actions-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
          gap: 10px;
        }
        .action-card {
          padding: 14px;
          text-decoration: none;
          color: inherit;
          display: flex;
          flex-direction: column;
          gap: 4px;
          transition: all var(--transition);
        }
        .action-card:hover { transform: translateY(-3px); }
        .action-icon { font-size: 1.4rem; }
        .action-title { font-weight: 600; font-size: 0.92rem; color: var(--text-primary); }
        .action-desc { font-size: 0.75rem; color: var(--text-secondary); line-height: 1.35; }
        .recent-list { display: flex; flex-direction: column; gap: 8px; }
        .recent-item {
          padding: 12px 14px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          text-decoration: none;
          color: inherit;
          border-radius: 10px;
          border: 1px solid var(--glass-border);
          background: rgba(255,255,255,0.02);
        }
        .recent-item:hover { background: var(--glass-hover); }
        .recent-title { font-weight: 500; margin-bottom: 2px; font-size: 0.9rem; }
        .recent-cat { font-size: 0.78rem; }
        .recent-date { font-size: 0.78rem; color: var(--text-dim); white-space: nowrap; margin-left: 10px; }
        .dash-empty { color: var(--text-dim); font-size: 0.9rem; padding: 12px 0; }
        .tips-panel { margin-top: 20px; }
        .tips-list {
          margin: 0; padding-left: 1.2rem;
          color: var(--text-secondary); line-height: 1.75; font-size: 0.92rem;
        }
        .tips-list strong { color: var(--text-primary); }
      `}</style>
    </div>
  );
}

function StatCard({ icon, value, label, hint }) {
  return (
    <div className="stat-card glass-card">
      <span className="stat-icon">{icon}</span>
      <span className="stat-number">
        {value}
        {hint ? <span className="stat-hint">{hint}</span> : null}
      </span>
      <span className="stat-label">{label}</span>
    </div>
  );
}
