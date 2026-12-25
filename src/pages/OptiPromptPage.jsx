import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useToast } from '../components/common/Toast';
import { promptApi } from '../lib/api';
import request from '../lib/api';
import AgentPipeline from '../components/common/AgentPipeline';

const OPTI_STEPS = [
  { id: 'select', icon: '🎯', label: '대상 프롬프트 확정', desc: '최적화 대상 프롬프트와 반복 한도를 확정합니다.' },
  { id: 'strategy', icon: '🧭', label: '최적화 전략 수립', desc: '평가→개선→재평가 루프와 중단 조건을 설계합니다.' },
  { id: 'baseline', icon: '📏', label: '기준선 평가', desc: '현재 버전을 5기준으로 평가해 기준 점수를 확보합니다.' },
  { id: 'rewrite', icon: '✍️', label: '개선안 생성', desc: '약점을 보완한 새 프롬프트 초안을 생성합니다.' },
  { id: 'compare', icon: '⚖️', label: 'A/B 재평가', desc: '개선안을 재평가하고 점수 상승 여부를 판단합니다.' },
  { id: 'adopt', icon: '🏆', label: '채택 · 다음 반복', desc: '상승 시 채택 후 반복, 정체 시 조기 종료합니다.' },
];

export default function OptiPromptPage() {
  const toast = useToast();
  const [runs, setRuns] = useState([]);
  const [prompts, setPrompts] = useState([]);
  const [selectedRun, setSelectedRun] = useState(null);
  const [selectedPromptId, setSelectedPromptId] = useState('');
  const [maxIterations, setMaxIterations] = useState(5);
  const [starting, setStarting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [expandedIter, setExpandedIter] = useState(null);

  const selectedPrompt = useMemo(
    () => prompts.find((p) => String(p.id) === String(selectedPromptId)) || null,
    [prompts, selectedPromptId]
  );

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (selectedRun?.run?.status === 'running' || selectedRun?.status === 'running') {
      const id = selectedRun.run?.id || selectedRun.id;
      const interval = setInterval(() => refreshRun(id), 2500);
      return () => clearInterval(interval);
    }
  }, [selectedRun?.run?.id, selectedRun?.run?.status, selectedRun?.id, selectedRun?.status]);

  async function loadData() {
    try {
      const [runsData, promptsData] = await Promise.all([
        request('/optimizations'),
        promptApi.list({}),
      ]);
      setRuns(runsData.runs || []);
      setPrompts(promptsData.prompts || []);
    } catch (err) {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }

  async function startOptimization() {
    if (!selectedPromptId) {
      toast.warning('프롬프트를 선택하세요.');
      return;
    }
    setStarting(true);
    try {
      const data = await request('/optimizations', {
        method: 'POST',
        body: { promptId: Number(selectedPromptId), maxIterations },
      });
      toast.success(data.message || '최적화 시작!');
      await loadData();
      if (data.run?.id) await refreshRun(data.run.id);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setStarting(false);
    }
  }

  async function refreshRun(runId) {
    try {
      const data = await request(`/optimizations/${runId}`);
      setSelectedRun(data);
    } catch (err) {
      /* ignore */
    }
  }

  async function stopRun(runId) {
    try {
      await request(`/optimizations/${runId}/stop`, { method: 'POST' });
      toast.info('최적화가 중단되었습니다.');
      refreshRun(runId);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  }

  const run = selectedRun?.run || selectedRun;
  const iterations = selectedRun?.iterations || [];
  const isRunning = run?.status === 'running';
  const iterCount = run?.iteration || iterations.length || 0;
  const maxIter = run?.max_iterations || maxIterations;

  // Map run progress → agent pipeline
  const agentState = useMemo(() => {
    if (!run) {
      return {
        activeId: selectedPrompt ? 'select' : null,
        doneIds: selectedPrompt ? [] : [],
        logs: selectedPrompt
          ? {
              select: `선택: ${selectedPrompt.title}\n카테고리: ${selectedPrompt.category || '-'}\n최대 반복: ${maxIterations}`,
            }
          : {},
      };
    }

    const logs = {
      select: `대상: ${run.prompt_title || selectedPrompt?.title || `#${run.prompt_id}`}\nRun #${run.id}\n최대 반복: ${run.max_iterations}`,
      strategy:
        '루프: 평가 → 개선 초안 → 재평가 → 점수 상승 시 채택\n중단: 개선 없음 또는 최대 반복 도달\n목표: 5기준 총점 상승',
    };

    if (iterCount === 0 && isRunning) {
      return {
        activeId: 'baseline',
        doneIds: ['select', 'strategy'],
        logs: {
          ...logs,
          baseline: '1차 기준선 평가 진행 중...',
        },
      };
    }

    if (isRunning) {
      const phase = iterCount % 2 === 1 ? 'rewrite' : 'compare';
      return {
        activeId: phase === 'rewrite' ? 'rewrite' : 'compare',
        doneIds: ['select', 'strategy', 'baseline', ...(phase === 'compare' ? ['rewrite'] : [])],
        logs: {
          ...logs,
          baseline: `최근 점수 추적 중 · 현재 반복 ${iterCount}/${maxIter}`,
          rewrite: `반복 ${iterCount}: 약점 보완 초안 생성 중...`,
          compare: `반복 ${iterCount}: 개선안 재평가 · 채택 여부 판단`,
          adopt: `최고 점수: ${run.best_score != null ? Number(run.best_score).toFixed(0) : '-'} / 25`,
        },
      };
    }

    // completed / stopped
    return {
      activeId: null,
      doneIds: OPTI_STEPS.map((s) => s.id),
      logs: {
        ...logs,
        baseline: `최종 반복 수: ${iterCount}`,
        rewrite: `${iterations.length}개 개선 버전 생성`,
        compare: `최고 점수: ${run.best_score != null ? Number(run.best_score).toFixed(0) : '-'}/25`,
        adopt: `상태: ${run.status} · 개선율 ${run.improvement ?? 0}%`,
      },
    };
  }, [run, selectedPrompt, maxIterations, iterCount, maxIter, isRunning, iterations.length]);

  const statusLabel = {
    running: '실행 중',
    completed: '완료',
    stopped: '중단',
  };

  return (
    <div style={{ maxWidth: '1400px', margin: '0 auto', padding: '100px 24px 60px' }}>
      <motion.h1 className="section-title" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
        🔄 Opti-Prompt
      </motion.h1>
      <motion.p className="section-subtitle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
        AI Agent가 평가→개선→재평가 루프로 프롬프트를 자동 최적화합니다
      </motion.p>

      <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: '24px', marginTop: '32px' }}>
        <div>
          <div className="glass-card" style={{ padding: '20px', marginBottom: '16px' }}>
            <h3 style={{ marginBottom: '12px' }}>새 최적화 시작</h3>
            <label className="form-label">프롬프트 선택</label>
            <select
              className="form-input"
              value={selectedPromptId}
              onChange={(e) => setSelectedPromptId(e.target.value)}
            >
              <option value="">선택하세요...</option>
              {prompts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>

            {selectedPrompt && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                style={{
                  marginTop: 12,
                  padding: 12,
                  borderRadius: 10,
                  border: '1px solid rgba(212,165,116,0.3)',
                  background: 'rgba(212,165,116,0.08)',
                }}
              >
                <div style={{ fontSize: '0.75rem', color: 'var(--accent-gold-light)', marginBottom: 4 }}>
                  선택된 프롬프트
                </div>
                <div style={{ fontWeight: 700, fontSize: '0.95rem', marginBottom: 6 }}>{selectedPrompt.title}</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-dim)', marginBottom: 8 }}>
                  {selectedPrompt.category || '카테고리 없음'} · ID #{selectedPrompt.id}
                </div>
                <pre
                  style={{
                    margin: 0,
                    whiteSpace: 'pre-wrap',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.75rem',
                    color: 'var(--text-secondary)',
                    maxHeight: 100,
                    overflow: 'auto',
                    background: 'rgba(0,0,0,0.2)',
                    padding: 8,
                    borderRadius: 6,
                  }}
                >
                  {selectedPrompt.content?.slice(0, 400)}
                  {(selectedPrompt.content?.length || 0) > 400 ? '…' : ''}
                </pre>
              </motion.div>
            )}

            <label className="form-label" style={{ marginTop: '12px' }}>
              최대 반복 횟수
            </label>
            <input
              className="form-input"
              type="number"
              value={maxIterations}
              min={1}
              max={10}
              onChange={(e) => setMaxIterations(Number(e.target.value))}
            />
            <button
              className="btn btn-primary"
              onClick={startOptimization}
              disabled={starting || !selectedPromptId}
              style={{ marginTop: '12px', width: '100%' }}
            >
              {starting ? '시작 중...' : '🚀 최적화 시작'}
            </button>
          </div>

          <div className="glass-card" style={{ padding: '16px', maxHeight: '45vh', overflowY: 'auto' }}>
            <h3 style={{ marginBottom: '12px' }}>실행 기록</h3>
            {loading && <p style={{ color: 'var(--text-dim)' }}>불러오는 중...</p>}
            {runs.map((r) => (
              <div
                key={r.id}
                onClick={() => refreshRun(r.id)}
                style={{
                  padding: '12px',
                  cursor: 'pointer',
                  borderRadius: '8px',
                  marginBottom: '4px',
                  background: run?.id === r.id ? 'rgba(212,165,116,0.1)' : 'transparent',
                  border: run?.id === r.id ? '1px solid rgba(212,165,116,0.3)' : '1px solid transparent',
                }}
              >
                <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{r.prompt_title}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}>
                  {r.iteration}/{r.max_iterations}회 ·
                  <span
                    style={{
                      color:
                        r.status === 'completed'
                          ? 'var(--color-success)'
                          : r.status === 'running'
                            ? 'var(--color-warning)'
                            : 'var(--text-dim)',
                    }}
                  >
                    {' '}
                    {statusLabel[r.status] || r.status}
                  </span>
                  {r.best_score != null && (
                    <span style={{ marginLeft: '8px', color: 'var(--accent-gold-light)' }}>
                      최고: {Number(r.best_score).toFixed(0)}
                    </span>
                  )}
                </div>
              </div>
            ))}
            {runs.length === 0 && !loading && (
              <p style={{ color: 'var(--text-dim)', textAlign: 'center', padding: '20px' }}>실행 기록이 없습니다</p>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <AgentPipeline
            steps={OPTI_STEPS}
            activeId={isRunning || starting ? agentState.activeId : agentState.activeId}
            doneIds={agentState.doneIds}
            logs={agentState.logs}
            title="🤖 최적화 Agent 전략 · 진행"
          />

          {run ? (
            <>
              <div className="glass-card" style={{ padding: '24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>최적화 대상</div>
                    <h3 style={{ margin: '4px 0 0' }}>{run.prompt_title || selectedPrompt?.title}</h3>
                  </div>
                  {isRunning && (
                    <button
                      className="btn btn-ghost"
                      style={{ color: 'var(--color-error)' }}
                      onClick={() => stopRun(run.id)}
                    >
                      ⏹ 중단
                    </button>
                  )}
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                    gap: 16,
                    marginTop: 16,
                  }}
                >
                  <Metric label="상태" value={statusLabel[run.status] || run.status} />
                  <Metric label="반복" value={`${run.iteration ?? 0}/${run.max_iterations}`} />
                  <Metric
                    label="최고 점수"
                    value={`${run.best_score != null ? Number(run.best_score).toFixed(0) : '-'}/25`}
                    accent
                  />
                  <Metric label="개선율" value={`${run.improvement ?? 0}%`} />
                </div>

                {/* progress bar */}
                <div style={{ marginTop: 18 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-dim)', marginBottom: 6 }}>
                    <span>진행률</span>
                    <span>
                      {Math.min(100, Math.round(((run.iteration || 0) / (run.max_iterations || 1)) * 100))}%
                    </span>
                  </div>
                  <div style={{ height: 8, background: 'rgba(255,255,255,0.08)', borderRadius: 99, overflow: 'hidden' }}>
                    <motion.div
                      animate={{
                        width: `${Math.min(100, ((run.iteration || 0) / (run.max_iterations || 1)) * 100)}%`,
                      }}
                      style={{ height: '100%', background: 'linear-gradient(90deg, var(--accent-gold), #e8c48a)' }}
                    />
                  </div>
                </div>
              </div>

              <AnimatePresence>
                {iterations.map((iter, i) => (
                  <motion.div
                    key={iter.id}
                    className="glass-card"
                    style={{ padding: '20px' }}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.05 }}
                  >
                    <div
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
                      onClick={() => setExpandedIter(expandedIter === iter.id ? null : iter.id)}
                    >
                      <h4 style={{ margin: 0 }}>
                        반복 {iter.iteration}
                        {iter.is_best ? (
                          <span
                            style={{
                              marginLeft: '8px',
                              padding: '2px 8px',
                              background: 'rgba(212,165,116,0.2)',
                              borderRadius: '4px',
                              fontSize: '0.8rem',
                              color: 'var(--accent-gold-light)',
                            }}
                          >
                            🏆 최고
                          </span>
                        ) : null}
                      </h4>
                      <span style={{ fontWeight: 700, color: 'var(--accent-gold-light)' }}>
                        점수: {iter.score != null ? Number(iter.score).toFixed(0) : '-'}/25
                      </span>
                    </div>

                    {iter.improvement_note && (
                      <p style={{ marginTop: '10px', color: 'var(--text-secondary)', fontSize: '0.88rem', lineHeight: 1.6 }}>
                        💡 <strong>개선 전략:</strong> {iter.improvement_note}
                      </p>
                    )}

                    {(expandedIter === iter.id || iterations.length <= 2) && (
                      <pre
                        style={{
                          whiteSpace: 'pre-wrap',
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.8rem',
                          background: 'rgba(0,0,0,0.2)',
                          padding: '12px',
                          borderRadius: '8px',
                          maxHeight: '180px',
                          overflowY: 'auto',
                          marginTop: 10,
                        }}
                      >
                        {iter.content}
                      </pre>
                    )}
                    {expandedIter !== iter.id && iterations.length > 2 && (
                      <button
                        className="btn btn-ghost"
                        style={{ marginTop: 8, padding: '4px 10px', fontSize: '0.8rem' }}
                        onClick={() => setExpandedIter(iter.id)}
                      >
                        본문 보기
                      </button>
                    )}
                  </motion.div>
                ))}
              </AnimatePresence>

              {iterations.length === 0 && isRunning && (
                <div className="glass-card" style={{ padding: '40px', textAlign: 'center' }}>
                  <div className="loading-spinner" style={{ margin: '0 auto' }} />
                  <p style={{ color: 'var(--text-dim)', marginTop: '16px' }}>
                    Agent가 전략을 수립하고 첫 평가를 실행 중입니다...
                  </p>
                </div>
              )}
            </>
          ) : (
            <div className="glass-card" style={{ padding: '40px', textAlign: 'center' }}>
              <p style={{ fontSize: '3rem', marginBottom: '16px' }}>🔄</p>
              <p style={{ color: 'var(--text-secondary)' }}>
                왼쪽에서 프롬프트를 선택해 최적화를 시작하거나, 실행 기록을 선택하세요
              </p>
              {selectedPrompt && (
                <p style={{ marginTop: 12, color: 'var(--accent-gold-light)', fontSize: '0.9rem' }}>
                  현재 선택: {selectedPrompt.title}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value, accent }) {
  return (
    <div>
      <span style={{ color: 'var(--text-dim)', fontSize: '0.8rem' }}>{label}</span>
      <br />
      <strong style={{ color: accent ? 'var(--accent-gold-light)' : 'var(--text-primary)', fontSize: '1.05rem' }}>
        {value}
      </strong>
    </div>
  );
}
