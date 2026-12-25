import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useToast } from '../components/common/Toast';
import request from '../lib/api';
import AgentPipeline, { advancePipeline } from '../components/common/AgentPipeline';

const RAG_STEPS = [
  { id: 'intake', icon: '📥', label: '입력 분석', desc: '원본 프롬프트의 목적·빈칸·약점을 파악합니다.' },
  { id: 'kb', icon: '📚', label: '지식베이스 점검', desc: '업로드된 심사 지식 문서 존재 여부를 확인합니다.' },
  { id: 'retrieve', icon: '🔍', label: '유사 문서 검색 (RAG)', desc: '키워드·유사도 기반으로 관련 청크를 검색합니다.' },
  { id: 'strategy', icon: '🧭', label: '강화 전략 수립', desc: '어떤 문맥을 어디에 녹일지 전략을 세웁니다.' },
  { id: 'rewrite', icon: '✨', label: '프롬프트 재작성', desc: '검색 문맥을 반영해 LLM이 프롬프트를 강화합니다.' },
  { id: 'summary', icon: '📋', label: '변경 요약', desc: '무엇이 바뀌었는지 요약하고 결과를 반환합니다.' },
];

export default function RAGEnhancerPage() {
  const toast = useToast();
  const [promptText, setPromptText] = useState('');
  const [enhancedText, setEnhancedText] = useState('');
  const [changeSummary, setChangeSummary] = useState('');
  const [similarDocs, setSimilarDocs] = useState([]);
  const [enhancing, setEnhancing] = useState(false);
  const [config, setConfig] = useState({
    topK: 5,
    minSimilarity: 0.48,
    model: '',
    maxTokens: 30000,
  });
  const [models, setModels] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocContent, setNewDocContent] = useState('');
  const [uploading, setUploading] = useState(false);
  const [agentIdx, setAgentIdx] = useState(-1);
  const [agentLogs, setAgentLogs] = useState({});
  const [showHow, setShowHow] = useState(true);

  useEffect(() => {
    request('/config').then(({ models, defaultModel }) => {
      setModels(models);
      setConfig(current => ({ ...current, model: defaultModel }));
    }).catch(() => toast.warning('모델 목록을 불러오지 못해 서버 기본값을 사용합니다.'));
    loadDocuments();
  }, []);

  async function loadDocuments() {
    try {
      const data = await request('/ragenhancer/documents');
      setDocuments(data.documents || []);
    } catch (err) {
      /* ignore */
    }
  }

  async function uploadDocument() {
    if (!newDocTitle.trim() || !newDocContent.trim()) {
      toast.warning('제목과 내용을 입력해주세요.');
      return;
    }
    setUploading(true);
    try {
      const data = await request('/ragenhancer/documents', {
        method: 'POST',
        body: { title: newDocTitle, content: newDocContent },
      });
      toast.success(data.message || '문서가 업로드되었습니다.');
      setNewDocTitle('');
      setNewDocContent('');
      loadDocuments();
    } catch (err) {
      toast.error(err.message || '업로드 실패');
    } finally {
      setUploading(false);
    }
  }

  async function enhance() {
    if (!promptText.trim()) {
      toast.warning('강화할 프롬프트를 입력해주세요.');
      return;
    }
    setEnhancing(true);
    setEnhancedText('');
    setChangeSummary('');
    setSimilarDocs([]);
    setAgentLogs({});
    setAgentIdx(0);

    const logs = {
      intake: `입력 길이: ${promptText.length}자\n미리보기: ${promptText.slice(0, 120).replace(/\n/g, ' ')}…`,
      kb:
        documents.length > 0
          ? `지식 문서 ${documents.length}건\n- ${documents
              .slice(0, 5)
              .map((d) => d.title)
              .join('\n- ')}`
          : '업로드된 지식 문서 없음 → 일반 LLM 강화 모드로 진행 가능',
    };
    setAgentLogs({ ...logs });

    try {
      // animate early stages
      for (let i = 0; i <= 2; i++) {
        setAgentIdx(i);
        if (i === 2) {
          logs.retrieve = `Top-K=${config.topK}, 유사도 기준=${config.minSimilarity}\n검색 실행 중...`;
          setAgentLogs({ ...logs });
        }
        await new Promise((r) => setTimeout(r, 320));
      }

      setAgentIdx(3);
      logs.strategy = `모델: ${config.model}\n전략: 검색 문맥 주입 → 역할·절차·출력형식 보강 → 심사 용어 정합`;
      setAgentLogs({ ...logs });
      await new Promise((r) => setTimeout(r, 280));

      setAgentIdx(4);
      logs.rewrite = 'LLM 재작성 요청 중...';
      setAgentLogs({ ...logs });

      const data = await request('/ragenhancer/enhance', {
        method: 'POST',
        body: {
          promptText,
          topK: config.topK,
          minSimilarity: config.minSimilarity,
          model: config.model,
          maxTokens: config.maxTokens,
        },
      });

      setEnhancedText(data.enhanced);
      setChangeSummary(data.changeSummary);
      setSimilarDocs(data.similarDocs || []);

      logs.retrieve =
        (data.similarDocs?.length
          ? `검색 결과 ${data.similarDocs.length}건\n` +
            data.similarDocs
              .slice(0, 4)
              .map((d, i) => `${i + 1}. ${d.title || 'chunk'} (${((d.score || 0) * 100).toFixed(1)}%)`)
              .join('\n')
          : '유사 문서 없음 — 모델 지식만으로 강화');
      logs.rewrite = `강화본 길이: ${(data.enhanced || '').length}자`;
      logs.summary = data.changeSummary || '변경 요약 생성 완료';
      setAgentLogs({ ...logs });
      setAgentIdx(RAG_STEPS.length);

      toast.success('프롬프트가 강화되었습니다!');
    } catch (err) {
      toast.error(err.message || '강화 실패');
      setAgentIdx(-1);
    } finally {
      setEnhancing(false);
    }
  }

  const pipeline = advancePipeline(RAG_STEPS, agentIdx < 0 ? -1 : Math.min(agentIdx, RAG_STEPS.length - 1));
  const doneIds = agentIdx >= RAG_STEPS.length ? RAG_STEPS.map((s) => s.id) : pipeline.doneIds;
  const activeId = agentIdx >= RAG_STEPS.length ? null : pipeline.activeId;

  return (
    <div className="rag-page">
      <div style={{ maxWidth: '1400px', margin: '0 auto', padding: '100px 24px 60px' }}>
        <motion.h1 className="section-title" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
          🚀 RAG Enhancer
        </motion.h1>
        <motion.p className="section-subtitle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
          심사 지식 검색(RAG) + LLM으로 프롬프트를 Agent 방식으로 강화합니다
        </motion.p>

        {/* How it works */}
        <div className="glass-card" style={{ padding: '20px 22px', marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <h3 style={{ margin: 0 }}>💡 RAG 강화는 어떻게 작동하나요?</h3>
            <button className="btn btn-ghost" style={{ padding: '4px 12px', fontSize: '0.8rem' }} onClick={() => setShowHow(!showHow)}>
              {showHow ? '접기' : '펼치기'}
            </button>
          </div>
          <AnimatePresence>
            {showHow && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} style={{ overflow: 'hidden' }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: 12,
                    marginTop: 16,
                  }}
                >
                  {[
                    { t: '1. 지식 문서', d: '심사 기준·사례·가이드 등을 업로드하면 청크로 나눠 저장합니다.' },
                    { t: '2. 검색 (Retrieve)', d: '입력 프롬프트와 관련 높은 문서 조각을 Top-K로 찾습니다.' },
                    { t: '3. 강화 (Augment)', d: '검색 문맥을 붙여 LLM이 역할·절차·출력 형식을 보강합니다.' },
                    { t: '4. 생성 (Generate)', d: '강화된 프롬프트 + 변경 요약을 돌려줍니다.' },
                  ].map((card) => (
                    <div
                      key={card.t}
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        background: 'rgba(124,92,191,0.08)',
                        border: '1px solid rgba(124,92,191,0.2)',
                      }}
                    >
                      <div style={{ fontWeight: 700, marginBottom: 6, color: 'var(--accent-gold-light)' }}>{card.t}</div>
                      <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{card.d}</div>
                    </div>
                  ))}
                </div>
                <p style={{ marginTop: 14, fontSize: '0.82rem', color: 'var(--text-dim)', lineHeight: 1.55 }}>
                  문서가 없어도 강화는 가능하지만, <strong style={{ color: 'var(--text-secondary)' }}>특허·실용신안 심사 관련 문서를 넣을수록</strong> 실무에 맞는
                  표현·체크리스트가 잘 반영됩니다.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="rag-grid">
          <div className="rag-input-area">
            <div className="glass-card" style={{ padding: '24px', marginBottom: '16px' }}>
              <h3 style={{ marginBottom: '12px' }}>📝 원본 프롬프트</h3>
              <textarea
                className="form-input"
                value={promptText}
                onChange={(e) => setPromptText(e.target.value)}
                placeholder="강화할 프롬프트를 입력하세요..."
                style={{ minHeight: '200px', fontFamily: 'var(--font-mono)', fontSize: '0.9rem', resize: 'vertical' }}
              />
              <div style={{ display: 'flex', gap: '12px', marginTop: '12px' }}>
                <button className="btn btn-primary" onClick={enhance} disabled={enhancing}>
                  {enhancing ? 'Agent 강화 중...' : '✨ 강화하기'}
                </button>
              </div>
            </div>

            <div className="glass-card" style={{ padding: '20px' }}>
              <h3 style={{ marginBottom: '12px' }}>⚙️ 설정</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="form-label">Top K</label>
                  <input
                    className="form-input"
                    type="number"
                    value={config.topK}
                    min={2}
                    max={20}
                    onChange={(e) => setConfig({ ...config, topK: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="form-label">유사도 기준</label>
                  <input
                    className="form-input"
                    type="number"
                    value={config.minSimilarity}
                    min={0}
                    max={1}
                    step={0.01}
                    onChange={(e) => setConfig({ ...config, minSimilarity: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="form-label">모델</label>
                  <select className="form-input" value={config.model} onChange={(e) => setConfig({ ...config, model: e.target.value })}>
                    {!models.length && <option value="">서버 기본 모델</option>}
                    {models.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="form-label">Max Tokens</label>
                  <input
                    className="form-input"
                    type="number"
                    value={config.maxTokens}
                    min={1024}
                    max={120000}
                    step={1024}
                    onChange={(e) => setConfig({ ...config, maxTokens: Number(e.target.value) })}
                  />
                </div>
              </div>
            </div>

            <div className="glass-card" style={{ padding: '20px', marginTop: '16px' }}>
              <h3 style={{ marginBottom: '12px' }}>📚 지식 문서 업로드</h3>
              <input
                className="form-input"
                type="text"
                value={newDocTitle}
                onChange={(e) => setNewDocTitle(e.target.value)}
                placeholder="문서 제목 (예: 기재불비 심사기준 요약)"
                style={{ marginBottom: '8px' }}
              />
              <textarea
                className="form-input"
                value={newDocContent}
                onChange={(e) => setNewDocContent(e.target.value)}
                placeholder="문서 내용..."
                style={{ minHeight: '100px', resize: 'vertical' }}
              />
              <button className="btn btn-secondary" onClick={uploadDocument} disabled={uploading} style={{ marginTop: '8px' }}>
                {uploading ? '업로드 중...' : '문서 추가'}
              </button>
              {documents.length > 0 && (
                <div style={{ marginTop: '12px' }}>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-dim)' }}>
                    저장된 문서 ({documents.length}): {documents.map((d) => d.title).join(', ')}
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="rag-result-area" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {(enhancing || agentIdx >= 0) && (
              <AgentPipeline
                steps={RAG_STEPS}
                activeId={enhancing ? activeId : null}
                doneIds={doneIds}
                logs={agentLogs}
                title="🤖 RAG 강화 Agent 파이프라인"
              />
            )}

            <AnimatePresence>
              {enhancedText && (
                <motion.div
                  className="glass-card"
                  style={{ padding: '24px' }}
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.5 }}
                >
                  <h3 style={{ marginBottom: '12px' }}>✨ 강화된 프롬프트</h3>
                  <pre
                    style={{
                      whiteSpace: 'pre-wrap',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.9rem',
                      lineHeight: 1.8,
                      background: 'rgba(0,0,0,0.2)',
                      padding: '16px',
                      borderRadius: '8px',
                    }}
                  >
                    {enhancedText}
                  </pre>
                </motion.div>
              )}

              {changeSummary && (
                <motion.div
                  className="glass-card"
                  style={{ padding: '20px' }}
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.15 }}
                >
                  <h4>📋 변경 요약</h4>
                  <p style={{ color: 'var(--text-secondary)', marginTop: '8px', lineHeight: 1.7 }}>{changeSummary}</p>
                </motion.div>
              )}

              {similarDocs.length > 0 && (
                <motion.div
                  className="glass-card"
                  style={{ padding: '20px' }}
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.25 }}
                >
                  <h4>🔍 참고된 유사 문서</h4>
                  {similarDocs.map((doc, i) => (
                    <div key={i} style={{ padding: '10px 0', borderBottom: '1px solid var(--glass-border)' }}>
                      <strong>{doc.title || `문서 조각 ${i + 1}`}</strong>
                      <span style={{ marginLeft: '8px', color: 'var(--accent-gold-light)', fontSize: '0.85rem' }}>
                        {((doc.score || 0) * 100).toFixed(1)}%
                      </span>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-dim)', marginTop: '4px' }}>
                        {(doc.content || '').substring(0, 180)}
                        {(doc.content || '').length > 180 ? '…' : ''}
                      </p>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>

            {!enhancing && !enhancedText && agentIdx < 0 && (
              <div className="glass-card" style={{ padding: '40px', textAlign: 'center' }}>
                <p style={{ fontSize: '2.5rem', marginBottom: 12 }}>🤖</p>
                <p style={{ color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                  프롬프트를 입력하고 <strong>강화하기</strong>를 누르면
                  <br />
                  Agent가 검색·전략·재작성 과정을 단계별로 보여줍니다.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      <style>{`
        .rag-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 8px; }
        @media (max-width: 900px) { .rag-grid { grid-template-columns: 1fr; } }
      `}</style>
    </div>
  );
}
