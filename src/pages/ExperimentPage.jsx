import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useToast } from '../components/common/Toast';
import { promptApi } from '../lib/api';
import request from '../lib/api';

export default function ExperimentPage() {
  const toast = useToast();
  const [experiments, setExperiments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedExp, setSelectedExp] = useState(null);
  const [results, setResults] = useState(null);
  const [prompts, setPrompts] = useState([]);
  const [newExp, setNewExp] = useState({ title: '', description: '' });
  const [creating, setCreating] = useState(false);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    loadExperiments();
    loadPrompts();
  }, []);

  async function loadExperiments() {
    try {
      const data = await request('/experiments');
      setExperiments(data.experiments || []);
    } catch (err) { /* ignore */ } finally { setLoading(false); }
  }

  async function loadPrompts() {
    try {
      const data = await promptApi.list({});
      setPrompts(data.prompts || []);
    } catch (err) { /* ignore */ }
  }

  async function createExperiment() {
    if (!newExp.title.trim()) { toast.warning('제목을 입력하세요.'); return; }
    setCreating(true);
    try {
      await request('/experiments', { method: 'POST', body: newExp });
      toast.success('실험이 생성되었습니다.');
      setNewExp({ title: '', description: '' });
      loadExperiments();
    } catch (err) { toast.error(err.message); } finally { setCreating(false); }
  }

  async function selectExperiment(exp) {
    setSelectedExp(exp);
    try {
      const data = await request(`/experiments/${exp.id}`);
      setSelectedExp({ ...exp, ...data });
      const res = await request(`/experiments/${exp.id}/results`);
      setResults(res);
    } catch (err) { toast.error('데이터 로드 실패'); }
  }

  async function runExperiment(expId) {
    setRunning(true);
    try {
      const data = await request(`/experiments/${expId}/run`, { method: 'POST' });
      toast.info(data.message);
      setTimeout(() => selectExperiment({ id: expId }), 3000);
    } catch (err) { toast.error(err.message); } finally { setRunning(false); }
  }

  async function addTestCases(expId) {
    const text = prompt('테스트 입력을 줄바꿈으로 구분하여 입력하세요:');
    if (!text) return;
    const inputs = text.split('\n').filter(l => l.trim()).map(t => ({ text: t.trim() }));
    try {
      await request(`/experiments/${expId}/testcases`, { method: 'POST', body: { inputs } });
      toast.success(`${inputs.length}개 테스트 케이스 추가됨`);
    } catch (err) { toast.error(err.message); }
  }

  async function addVariant(expId, promptId, label) {
    try {
      await request(`/experiments/${expId}/variants`, { method: 'POST', body: { label, promptId } });
      toast.success(`변형 ${label} 추가됨`);
      selectExperiment({ id: expId });
    } catch (err) { toast.error(err.message); }
  }

  return (
    <div style={{ maxWidth: '1400px', margin: '0 auto', padding: '100px 24px 60px' }}>
      <motion.h1 className="section-title" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
        🧪 실험실 & A/B 테스트
      </motion.h1>
      <motion.p className="section-subtitle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
        여러 프롬프트 버전을 동시에 테스트하고 최적의 결과를 찾으세요
      </motion.p>

      <div style={{ display: 'grid', gridTemplateColumns: '350px 1fr', gap: '24px', marginTop: '32px' }}>
        {/* Experiment list + creation */}
        <div>
          <div className="glass-card" style={{ padding: '20px', marginBottom: '16px' }}>
            <h3 style={{ marginBottom: '12px' }}>새 실험</h3>
            <input className="form-input" type="text" value={newExp.title} onChange={e => setNewExp({...newExp, title: e.target.value})} placeholder="실험 제목" style={{ marginBottom: '8px' }} />
            <input className="form-input" type="text" value={newExp.description} onChange={e => setNewExp({...newExp, description: e.target.value})} placeholder="설명 (선택)" />
            <button className="btn btn-primary" onClick={createExperiment} disabled={creating} style={{ marginTop: '8px', width: '100%' }}>
              {creating ? '생성 중...' : '+ 실험 만들기'}
            </button>
          </div>

          <div className="glass-card" style={{ padding: '16px', maxHeight: '50vh', overflowY: 'auto' }}>
            {experiments.map(exp => (
              <div key={exp.id} onClick={() => selectExperiment(exp)} style={{
                padding: '12px', cursor: 'pointer', borderRadius: '8px', marginBottom: '4px',
                background: selectedExp?.id === exp.id ? 'rgba(212,165,116,0.1)' : 'transparent',
                border: selectedExp?.id === exp.id ? '1px solid rgba(212,165,116,0.3)' : '1px solid transparent',
              }}>
                <div style={{ fontWeight: 600 }}>{exp.title}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}>
                  {exp.variant_count || 0}개 변형 · {exp.testcase_count || 0}개 테스트 ·
                  <span style={{ color: exp.status === 'completed' ? 'var(--color-success)' : exp.status === 'running' ? 'var(--color-warning)' : 'var(--text-dim)' }}>
                    {exp.status === 'completed' ? ' 완료' : exp.status === 'running' ? ' 실행 중' : exp.status === 'failed' ? ' 중단' : ' 대기'}
                  </span>
                </div>
              </div>
            ))}
            {!loading && experiments.length === 0 && <p style={{ color: 'var(--text-dim)', textAlign: 'center', padding: '20px' }}>아직 실험이 없습니다</p>}
          </div>
        </div>

        {/* Experiment details */}
        <div>
          {selectedExp ? (
            <>
              <div className="glass-card" style={{ padding: '24px', marginBottom: '16px' }}>
                <h3>{selectedExp.title}</h3>
                <p style={{ color: 'var(--text-secondary)' }}>{selectedExp.description}</p>

                <div style={{ display: 'flex', gap: '12px', marginTop: '16px', flexWrap: 'wrap' }}>
                  <button className="btn btn-primary" onClick={() => runExperiment(selectedExp.id)} disabled={running || selectedExp.status === 'running'}>
                    {running ? '실행 중...' : '▶ 실험 실행'}
                  </button>
                  <button className="btn btn-secondary" onClick={() => addTestCases(selectedExp.id)}>+ 테스트 케이스</button>
                  <select className="form-input" style={{ width: 'auto' }} onChange={e => {
                    if (e.target.value) { const label = prompt('변형 라벨 (A, B, C...):', e.target.selectedOptions[0].dataset.label || 'A'); if (label) addVariant(selectedExp.id, e.target.value, label); }
                  }}>
                    <option value="">+ 변형 추가</option>
                    {prompts.map(p => <option key={p.id} value={p.id} data-label={String.fromCharCode(65 + (selectedExp.variants?.length || 0))}>{p.title}</option>)}
                  </select>
                </div>

                {selectedExp.variants?.length > 0 && (
                  <div style={{ marginTop: '16px' }}>
                    <h4>변형 목록</h4>
                    {selectedExp.variants.map(v => (
                      <div key={v.id} style={{ padding: '8px', background: 'rgba(255,255,255,0.03)', borderRadius: '4px', marginTop: '4px' }}>
                        <strong>{v.label}</strong>: {v.prompt_title}
                      </div>
                    ))}
                  </div>
                )}

                {selectedExp.testCases?.length > 0 && (
                  <div style={{ marginTop: '12px' }}>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-dim)' }}>{selectedExp.testCases.length}개 테스트 케이스</p>
                  </div>
                )}
              </div>

              {/* Results */}
              {results && (
                <div className="glass-card" style={{ padding: '24px' }}>
                  <h3>📊 결과</h3>
                  <p style={{ color: 'var(--text-dim)', marginBottom: '16px' }}>
                    상태: <span style={{ color: results.experiment?.status === 'completed' ? 'var(--color-success)' : 'var(--color-warning)' }}>{results.experiment?.status}</span>
                  </p>
                  {results.results?.map(r => (
                    <div key={r.variant?.id} style={{ padding: '16px', marginBottom: '12px', background: 'rgba(255,255,255,0.03)', borderRadius: '8px' }}>
                      <h4 style={{ marginBottom: '8px' }}>변형 {r.variant?.label}: {r.variant?.prompt_title}</h4>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', fontSize: '0.85rem' }}>
                        <div><span style={{ color: 'var(--text-dim)' }}>성공률</span><br /><strong>{r.successRate}%</strong></div>
                        <div><span style={{ color: 'var(--text-dim)' }}>평균 지연</span><br /><strong>{r.avg_latency ? Math.round(r.avg_latency) + 'ms' : '-'}</strong></div>
                        <div><span style={{ color: 'var(--text-dim)' }}>평균 토큰</span><br /><strong>{r.avg_tokens ? Math.round(r.avg_tokens) : '-'}</strong></div>
                        <div><span style={{ color: 'var(--text-dim)' }}>평균 평점</span><br /><strong>{r.avg_rating ? Number(r.avg_rating).toFixed(1) : '-'}</strong></div>
                      </div>
                    </div>
                  ))}
                  {(!results.results || results.results.length === 0) && (
                    <p style={{ color: 'var(--text-dim)', textAlign: 'center', padding: '20px' }}>아직 결과가 없습니다. 실험을 실행해주세요.</p>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="glass-card" style={{ padding: '40px', textAlign: 'center' }}>
              <p style={{ fontSize: '3rem', marginBottom: '16px' }}>🧪</p>
              <p style={{ color: 'var(--text-secondary)' }}>실험을 선택하거나 새로 만드세요</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
