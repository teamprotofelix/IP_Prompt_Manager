import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useToast } from '../components/common/Toast';
import { promptApi } from '../lib/api';
import request from '../lib/api';
import AgentPipeline, { advancePipeline } from '../components/common/AgentPipeline';

const EVAL_STEPS = [
  { id: 'load', icon: '📥', label: '프롬프트 로드', desc: '선택한 프롬프트 본문·메타데이터를 읽습니다.' },
  { id: 'strategy', icon: '🧭', label: '평가 전략 수립', desc: '5기준(명확성·구체성·맥락·형식·예외) 평가 계획을 세웁니다.' },
  { id: 'score', icon: '🧪', label: '기준별 채점', desc: 'LLM이 기준별로 1~5점을 부여합니다.' },
  { id: 'feedback', icon: '💬', label: '피드백 생성', desc: '강점·약점·개선 제안을 정리합니다.' },
  { id: 'save', icon: '💾', label: '기록 저장', desc: '평가 결과를 DB에 저장합니다.' },
];

export default function ManagerPage() {
  const toast = useToast();
  const [prompts, setPrompts] = useState([]);
  const [selectedPrompt, setSelectedPrompt] = useState(null);
  const [evaluations, setEvaluations] = useState([]);
  const [evaluating, setEvaluating] = useState(false);
  const [currentEval, setCurrentEval] = useState(null);
  const [historyMode, setHistoryMode] = useState(false);
  const [learningMode, setLearningMode] = useState(false);
  const [editedPrompt, setEditedPrompt] = useState('');
  const [learningResult, setLearningResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [agentIdx, setAgentIdx] = useState(-1);
  const [agentLogs, setAgentLogs] = useState({});

  const CRITERIA = [
    { key: 'clarity', label: '명확성', desc: '심사 목표·요청이 명확한가?', dbKey: 'clarity' },
    { key: 'specificity', label: '구체성', desc: '청구항·구성 대비가 구체적인가?', dbKey: 'specificity' },
    { key: 'context', label: '심사 맥락', desc: '특허·실용신안 심사 기준·법령 맥락이 충분한가?', dbKey: 'context_score' },
    { key: 'output_format', label: '출력 형식', desc: '통지서 등 서식이 지정되었는가?', dbKey: 'output_format' },
    { key: 'error_handling', label: '예외 처리', desc: '경계 사례 처리가 포함되었는가?', dbKey: 'error_handling' },
  ];

  useEffect(() => {
    loadPrompts();
  }, []);

  async function loadPrompts() {
    try {
      const data = await promptApi.list({});
      setPrompts(data.prompts || []);
    } finally {
      setLoading(false);
    }
  }

  async function selectPromptForEval(prompt) {
    setSelectedPrompt(prompt);
    setEditedPrompt(prompt.content);
    setCurrentEval(null);
    setHistoryMode(false);
    setLearningResult(null);
    setLearningMode(false);
    setAgentIdx(-1);
    try {
      const data = await request(`/evaluations?prompt_id=${prompt.id}`);
      setEvaluations(data.evaluations || []);
    } catch (err) {
      setEvaluations([]);
    }
  }

  function buildViewFromHistory(e) {
    return {
      evaluation: e,
      details: {
        scores: {
          clarity: e.clarity,
          specificity: e.specificity,
          context: e.context_score,
          output_format: e.output_format,
          error_handling: e.error_handling,
        },
        strengths: [],
        weaknesses: [],
        suggestions: [],
      },
      fromHistory: true,
    };
  }

  function openHistory(e) {
    setLearningMode(false);
    setHistoryMode(true);
    setCurrentEval(buildViewFromHistory(e));
    setAgentIdx(-1);
  }

  async function runAgentStages(logsBuilder) {
    const logs = {};
    for (let i = 0; i < EVAL_STEPS.length - 1; i++) {
      setAgentIdx(i);
      logs[EVAL_STEPS[i].id] = logsBuilder(EVAL_STEPS[i].id, i);
      setAgentLogs({ ...logs });
      await new Promise((r) => setTimeout(r, 350 + i * 80));
    }
    return logs;
  }

  async function evaluate() {
    if (!selectedPrompt) return;
    setEvaluating(true);
    setHistoryMode(false);
    setLearningMode(false);
    setCurrentEval(null);
    setAgentLogs({});
    try {
      await runAgentStages((id) => {
        if (id === 'load') return `제목: ${selectedPrompt.title}\n길이: ${selectedPrompt.content.length}자`;
        if (id === 'strategy') return '기준: 명확성 / 구체성 / 심사 맥락 / 출력 형식 / 예외 처리\n관점: 특허·실용신안 심사 실무';
        if (id === 'score') return 'LLM 채점 요청 중...';
        if (id === 'feedback') return '피드백 문장 생성 대기...';
        return '';
      });

      setAgentIdx(2);
      const data = await request('/evaluations', {
        method: 'POST',
        body: {
          promptId: selectedPrompt.id,
          promptText: selectedPrompt.content,
        },
      });

      setAgentLogs((prev) => ({
        ...prev,
        score: `총점 ${data.evaluation?.total_score ?? '-'}/25\n` +
          CRITERIA.map((c) => {
            const s = data.details?.scores?.[c.key] ?? data.evaluation?.[c.dbKey] ?? '-';
            return `${c.label}: ${s}/5`;
          }).join('\n'),
        feedback: (data.evaluation?.feedback || '').slice(0, 280) || '피드백 저장됨',
        save: `평가 ID #${data.evaluation?.id} 저장 완료`,
      }));
      setAgentIdx(EVAL_STEPS.length);

      setCurrentEval(data);
      toast.success('평가가 완료되었습니다!');
      const evals = await request(`/evaluations?prompt_id=${selectedPrompt.id}`);
      setEvaluations(evals.evaluations || []);
    } catch (err) {
      toast.error(err.message || '평가 실패');
      setAgentIdx(-1);
    } finally {
      setEvaluating(false);
    }
  }

  async function learningEvaluate() {
    if (!evaluations[0]) {
      toast.warning('먼저 평가를 한 번 실행해주세요.');
      return;
    }
    setEvaluating(true);
    try {
      const data = await request(`/evaluations/${evaluations[0].id}/learning`, {
        method: 'POST',
        body: { promptText: editedPrompt },
      });
      setLearningResult(data);
      toast.success('학습 평가가 완료되었습니다!');
      const evals = await request(`/evaluations?prompt_id=${selectedPrompt.id}`);
      setEvaluations(evals.evaluations || []);
    } catch (err) {
      toast.error(err.message || '학습 평가 실패');
    } finally {
      setEvaluating(false);
    }
  }

  function ScoreBar({ score, max = 5 }) {
    const pct = (Number(score) / max) * 100;
    return (
      <div style={{ height: '8px', background: 'rgba(255,255,255,0.1)', borderRadius: '4px', overflow: 'hidden', width: '100%' }}>
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.8, ease: 'easeOut' }}
          style={{ height: '100%', background: 'var(--accent-gold)', borderRadius: '4px' }}
        />
      </div>
    );
  }

  function getScore(c) {
    if (!currentEval) return 0;
    return (
      currentEval.details?.scores?.[c.key] ??
      currentEval.evaluation?.[c.dbKey] ??
      currentEval.evaluation?.[c.key] ??
      0
    );
  }

  const totalScore =
    currentEval?.evaluation?.total_score ??
    (currentEval?.details?.scores
      ? Object.values(currentEval.details.scores).reduce((a, b) => a + Number(b || 0), 0)
      : null);

  const pipeline = advancePipeline(EVAL_STEPS, agentIdx < 0 ? -1 : Math.min(agentIdx, EVAL_STEPS.length - 1));
  const doneIds =
    agentIdx >= EVAL_STEPS.length
      ? EVAL_STEPS.map((s) => s.id)
      : pipeline.doneIds;
  const activeId = agentIdx >= EVAL_STEPS.length ? null : pipeline.activeId;

  return (
    <div style={{ maxWidth: '1400px', margin: '0 auto', padding: '100px 24px 60px' }}>
      <motion.h1 className="section-title" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
        📊 Prompt Manager
      </motion.h1>
      <motion.p className="section-subtitle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
        5가지 기준으로 프롬프트를 평가하고 AI 피드백을 받으세요
      </motion.p>

      <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: '24px', marginTop: '32px' }}>
        <div className="glass-card" style={{ padding: '16px', maxHeight: '70vh', overflowY: 'auto' }}>
          <h3 style={{ marginBottom: '12px' }}>📝 프롬프트 목록</h3>
          {loading && <p style={{ color: 'var(--text-dim)' }}>불러오는 중...</p>}
          {prompts.map((p) => (
            <div
              key={p.id}
              onClick={() => selectPromptForEval(p)}
              style={{
                padding: '10px',
                cursor: 'pointer',
                borderRadius: '8px',
                marginBottom: '4px',
                background: selectedPrompt?.id === p.id ? 'rgba(212,165,116,0.1)' : 'transparent',
                border: selectedPrompt?.id === p.id ? '1px solid rgba(212,165,116,0.3)' : '1px solid transparent',
              }}
            >
              <span style={{ fontSize: '0.9rem' }}>{p.title}</span>
            </div>
          ))}
          {prompts.length === 0 && !loading && (
            <p style={{ color: 'var(--text-dim)', textAlign: 'center', padding: '20px' }}>아직 프롬프트가 없습니다</p>
          )}
        </div>

        <div>
          {selectedPrompt ? (
            <>
              <div className="glass-card" style={{ padding: '24px', marginBottom: '16px' }}>
                <h3>{selectedPrompt.title}</h3>
                {selectedPrompt.category && (
                  <span style={{ fontSize: '0.8rem', color: 'var(--accent-gold-light)' }}>{selectedPrompt.category}</span>
                )}
                <pre
                  style={{
                    whiteSpace: 'pre-wrap',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.85rem',
                    color: 'var(--text-secondary)',
                    marginTop: '8px',
                    padding: '12px',
                    background: 'rgba(0,0,0,0.2)',
                    borderRadius: '8px',
                    maxHeight: '150px',
                    overflowY: 'auto',
                  }}
                >
                  {selectedPrompt.content}
                </pre>
                <div style={{ display: 'flex', gap: '12px', marginTop: '16px', flexWrap: 'wrap' }}>
                  <button className="btn btn-primary" onClick={evaluate} disabled={evaluating}>
                    {evaluating ? '평가 중...' : '🧪 AI 평가하기'}
                  </button>
                  <button
                    className="btn btn-secondary"
                    onClick={() => {
                      setLearningMode(!learningMode);
                      setHistoryMode(false);
                    }}
                  >
                    {learningMode ? '평가 모드로' : '📖 학습 모드'}
                  </button>
                </div>
              </div>

              {(evaluating || agentIdx >= 0) && (
                <div style={{ marginBottom: '16px' }}>
                  <AgentPipeline
                    steps={EVAL_STEPS}
                    activeId={evaluating ? activeId : null}
                    doneIds={doneIds}
                    logs={agentLogs}
                    title="🧪 평가 Agent 파이프라인"
                  />
                </div>
              )}

              <AnimatePresence>
                {currentEval && !learningMode && (
                  <motion.div
                    className="glass-card"
                    style={{ padding: '24px' }}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', gap: 12, flexWrap: 'wrap' }}>
                      <h3 style={{ margin: 0 }}>
                        📊 {historyMode ? '과거 평가 기록' : '평가 결과'} — 총점 {totalScore ?? '-'}/25
                      </h3>
                      {historyMode && (
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}>
                          {currentEval.evaluation?.created_at
                            ? new Date(currentEval.evaluation.created_at).toLocaleString()
                            : ''}
                          {currentEval.evaluation?.is_learning ? ' · 학습 평가' : ' · 일반 평가'}
                        </span>
                      )}
                    </div>

                    {CRITERIA.map((c) => {
                      const score = getScore(c);
                      return (
                        <div key={c.key} style={{ marginBottom: '16px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                            <span style={{ fontSize: '0.9rem' }}>{c.label}</span>
                            <span style={{ fontWeight: 700, color: 'var(--accent-gold-light)' }}>{score}/5</span>
                          </div>
                          <ScoreBar score={score} />
                          <p style={{ fontSize: '0.8rem', color: 'var(--text-dim)', marginTop: '2px' }}>{c.desc}</p>
                        </div>
                      );
                    })}

                    {currentEval.evaluation?.feedback && (
                      <div style={{ marginTop: '20px', padding: '16px', background: 'rgba(212,165,116,0.05)', borderRadius: '8px' }}>
                        <h4>💬 피드백</h4>
                        <p style={{ color: 'var(--text-secondary)', marginTop: '8px', lineHeight: 1.8 }}>
                          {currentEval.evaluation.feedback}
                        </p>
                      </div>
                    )}

                    {currentEval.details?.strengths?.length > 0 && (
                      <div style={{ marginTop: '12px' }}>
                        <h4 style={{ color: 'var(--color-success)' }}>✅ 강점</h4>
                        <ul style={{ marginTop: '8px', paddingLeft: '20px' }}>
                          {currentEval.details.strengths.map((s, i) => (
                            <li key={i} style={{ color: 'var(--text-secondary)', marginBottom: '4px' }}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {currentEval.details?.weaknesses?.length > 0 && (
                      <div style={{ marginTop: '12px' }}>
                        <h4 style={{ color: 'var(--color-warning)' }}>⚠️ 약점</h4>
                        <ul style={{ marginTop: '8px', paddingLeft: '20px' }}>
                          {currentEval.details.weaknesses.map((w, i) => (
                            <li key={i} style={{ color: 'var(--text-secondary)', marginBottom: '4px' }}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {historyMode && !currentEval.evaluation?.feedback && (
                      <p style={{ marginTop: '12px', color: 'var(--text-dim)', fontSize: '0.85rem' }}>
                        이 기록에는 저장된 피드백 텍스트가 없습니다. 점수 기준만 표시됩니다.
                      </p>
                    )}
                  </motion.div>
                )}

                {learningMode && (
                  <motion.div
                    className="glass-card"
                    style={{ padding: '24px' }}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                  >
                    <h3 style={{ marginBottom: '16px' }}>📖 학습 모드 — 프롬프트를 개선하고 재평가하세요</h3>
                    <textarea
                      className="form-input"
                      value={editedPrompt}
                      onChange={(e) => setEditedPrompt(e.target.value)}
                      style={{ minHeight: '200px', fontFamily: 'var(--font-mono)', fontSize: '0.9rem', resize: 'vertical' }}
                    />
                    <button className="btn btn-primary" onClick={learningEvaluate} disabled={evaluating} style={{ marginTop: '12px' }}>
                      {evaluating ? '재평가 중...' : '📊 개선된 버전 평가하기'}
                    </button>

                    {learningResult && (
                      <div style={{ marginTop: '20px', padding: '16px', background: 'rgba(124,92,191,0.1)', borderRadius: '8px' }}>
                        <h4>📈 학습 분석</h4>
                        <p style={{ marginTop: '8px' }}>
                          이전 점수: <strong>{learningResult.previous?.total}</strong> → 현재 점수:{' '}
                          <strong style={{ color: learningResult.learning?.improved ? 'var(--color-success)' : 'var(--color-warning)' }}>
                            {learningResult.evaluation?.total_score}
                          </strong>
                          <span style={{ marginLeft: '12px', color: 'var(--accent-gold-light)' }}>
                            {learningResult.learning?.scoreChange > 0
                              ? `+${learningResult.learning.scoreChange}`
                              : learningResult.learning?.scoreChange}
                            점
                          </span>
                        </p>
                        <p style={{ marginTop: '12px', color: 'var(--text-secondary)', lineHeight: 1.8 }}>
                          {learningResult.learning?.feedback}
                        </p>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {evaluations.length > 0 && (
                <div className="glass-card" style={{ padding: '20px', marginTop: '16px' }}>
                  <h4 style={{ marginBottom: '8px' }}>📋 평가 기록</h4>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-dim)', marginBottom: '12px' }}>
                    항목을 클릭하면 당시 점수·피드백을 볼 수 있습니다.
                  </p>
                  {evaluations.map((e) => (
                    <div
                      key={e.id}
                      onClick={() => openHistory(e)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(ev) => ev.key === 'Enter' && openHistory(e)}
                      style={{
                        padding: '12px 10px',
                        borderBottom: '1px solid var(--glass-border)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        cursor: 'pointer',
                        borderRadius: '8px',
                        background:
                          historyMode && currentEval?.evaluation?.id === e.id
                            ? 'rgba(212,165,116,0.1)'
                            : 'transparent',
                      }}
                    >
                      <span style={{ fontSize: '0.85rem' }}>
                        {e.is_learning ? '📖 학습' : '🧪 평가'} — 총점: <strong>{e.total_score}/25</strong>
                        <span style={{ marginLeft: 8, color: 'var(--text-dim)', fontSize: '0.78rem' }}>
                          명{e.clarity}·구{e.specificity}·맥{e.context_score}·형{e.output_format}·예{e.error_handling}
                        </span>
                      </span>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-dim)', whiteSpace: 'nowrap' }}>
                        {new Date(e.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="glass-card" style={{ padding: '40px', textAlign: 'center' }}>
              <p style={{ fontSize: '3rem', marginBottom: '16px' }}>📊</p>
              <p style={{ color: 'var(--text-secondary)' }}>왼쪽에서 평가할 프롬프트를 선택하세요</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
