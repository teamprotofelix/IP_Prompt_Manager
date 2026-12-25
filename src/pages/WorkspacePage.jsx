import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useToast } from '../components/common/Toast';
import { promptApi } from '../lib/api';
import { CATEGORIES, getCategory } from '../constants/categories';

export default function WorkspacePage() {
  const toast = useToast();
  const [prompts, setPrompts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedPrompt, setSelectedPrompt] = useState(null);
  const [editorContent, setEditorContent] = useState('');
  const [editorTitle, setEditorTitle] = useState('');
  const [editorCategory, setEditorCategory] = useState('기재불비');
  const [editorDescription, setEditorDescription] = useState('');
  const [versionMessage, setVersionMessage] = useState('');
  const [versions, setVersions] = useState([]);
  const [showVersions, setShowVersions] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filterCategory, setFilterCategory] = useState('');

  useEffect(() => {
    loadPrompts();
  }, [filterCategory]);

  async function loadPrompts() {
    setLoading(true);
    try {
      const params = filterCategory ? { category: filterCategory } : {};
      const data = await promptApi.list(params);
      setPrompts(data.prompts || []);
    } catch (err) {
      toast.error('프롬프트 목록을 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }

  async function loadVersions(promptId) {
    try {
      const data = await promptApi.listVersions(promptId);
      setVersions(data.versions || []);
      setShowVersions(true);
    } catch (err) {
      toast.error('버전 목록을 불러오지 못했습니다.');
    }
  }

  async function selectPrompt(prompt) {
    const data = await promptApi.get(prompt.id);
    setSelectedPrompt(data.prompt);
    setEditorTitle(data.prompt.title);
    setEditorContent(data.prompt.content);
    setEditorCategory(data.prompt.category || '기재불비');
    setEditorDescription(data.prompt.description || '');
    setShowVersions(false);
  }

  function resetEditor() {
    setSelectedPrompt(null);
    setEditorTitle('');
    setEditorContent('');
    setEditorCategory(filterCategory || '기재불비');
    setEditorDescription('');
    setVersionMessage('');
    setShowVersions(false);
  }

  async function savePrompt() {
    if (!editorTitle.trim()) {
      toast.warning('제목을 입력해주세요.');
      return;
    }
    if (!editorContent.trim()) {
      toast.warning('내용을 입력해주세요.');
      return;
    }
    setSaving(true);
    try {
      if (selectedPrompt) {
        const promptId = selectedPrompt.id;
        const contentChanged = editorContent !== selectedPrompt.content;
        const metaChanged =
          editorTitle !== selectedPrompt.title ||
          editorCategory !== (selectedPrompt.category || '') ||
          editorDescription !== (selectedPrompt.description || '');

        // 메타 정보 먼저 저장 (제목·카테고리·설명·본문)
        if (contentChanged || metaChanged) {
          await promptApi.update(promptId, {
            title: editorTitle,
            content: editorContent,
            category: editorCategory,
            description: editorDescription,
          });
        }

        // 본문이 바뀐 경우 버전 커밋 (관리자·본인 모두 허용되도록 서버 수정됨)
        if (contentChanged) {
          await promptApi.commitVersion(promptId, {
            content: editorContent,
            message: versionMessage || 'Updated prompt',
          });
        }

        toast.success(contentChanged ? '커밋 & 저장되었습니다.' : '프롬프트가 저장되었습니다.');
        // 선택 상태 유지 + 최신 데이터 반영
        const data = await promptApi.get(promptId);
        setSelectedPrompt(data.prompt);
        setEditorTitle(data.prompt.title);
        setEditorContent(data.prompt.content);
        setEditorCategory(data.prompt.category || '기재불비');
        setEditorDescription(data.prompt.description || '');
        setVersionMessage('');
        loadPrompts();
      } else {
        const created = await promptApi.create({
          title: editorTitle,
          content: editorContent,
          category: editorCategory,
          description: editorDescription,
        });
        toast.success('새 프롬프트가 생성되었습니다.');
        if (created?.prompt) {
          setSelectedPrompt(created.prompt);
          setEditorTitle(created.prompt.title);
          setEditorContent(created.prompt.content);
          setEditorCategory(created.prompt.category || '기재불비');
          setEditorDescription(created.prompt.description || '');
        } else {
          resetEditor();
        }
        loadPrompts();
      }
    } catch (err) {
      toast.error(err.message || '저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  }

  async function rollbackTo(versionId) {
    if (!selectedPrompt) return;
    try {
      await promptApi.rollback(selectedPrompt.id, versionId);
      toast.success('롤백되었습니다.');
      const data = await promptApi.get(selectedPrompt.id);
      setEditorContent(data.prompt.content);
      loadVersions(selectedPrompt.id);
    } catch (err) {
      toast.error('롤백에 실패했습니다.');
    }
  }

  const categoryMeta = getCategory(editorCategory);

  return (
    <div className="workspace-page">
      <div className="workspace-layout">
        <aside className="workspace-sidebar glass-card">
          <div className="sidebar-header">
            <h2 className="sidebar-title gradient-text">📝 특실 프롬프트</h2>
            <button
              className="btn btn-primary"
              style={{ padding: '8px 16px', fontSize: '0.8rem' }}
              onClick={resetEditor}
            >
              + 새로 만들기
            </button>
          </div>

          <div className="category-filters">
            <button
              className={`cat-filter ${filterCategory === '' ? 'active' : ''}`}
              onClick={() => setFilterCategory('')}
            >
              전체
            </button>
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                className={`cat-filter ${filterCategory === c.id ? 'active' : ''}`}
                onClick={() => setFilterCategory(c.id)}
                style={filterCategory === c.id ? { borderColor: c.color, color: c.color } : undefined}
              >
                {c.icon} {c.label}
              </button>
            ))}
          </div>

          <div className="prompt-list">
            {loading ? (
              <div className="loading-skeleton" />
            ) : prompts.length === 0 ? (
              <p className="empty-text">아직 프롬프트가 없습니다.<br />첫 특실 심사 프롬프트를 만들어보세요!</p>
            ) : (
              prompts.map((p) => {
                const cat = getCategory(p.category);
                return (
                  <div
                    key={p.id}
                    className={`prompt-list-item ${selectedPrompt?.id === p.id ? 'active' : ''}`}
                    onClick={() => selectPrompt(p)}
                  >
                    <div className="prompt-list-main">
                      <span className="prompt-list-title">{p.title}</span>
                      {cat && (
                        <span className="prompt-cat-badge" style={{ background: `${cat.color}22`, color: cat.color, borderColor: `${cat.color}55` }}>
                          {cat.icon} {cat.label}
                        </span>
                      )}
                    </div>
                    <span className="prompt-list-date">{new Date(p.updated_at).toLocaleDateString()}</span>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        <div className="workspace-editor">
          <div className="editor-panel glass-card">
            <input
              className="form-input editor-title-input"
              type="text"
              value={editorTitle}
              onChange={(e) => setEditorTitle(e.target.value)}
              placeholder="프롬프트 제목 (예: 기재불비 — 명세서 기재요건 검토)"
              style={{ fontSize: '1.3rem', fontWeight: 700, marginBottom: '16px' }}
            />

            <div className="editor-meta-row">
              <div className="form-group" style={{ flex: 1 }}>
                <label className="form-label">카테고리</label>
                <select
                  className="form-input"
                  value={editorCategory}
                  onChange={(e) => setEditorCategory(e.target.value)}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>{c.icon} {c.label}</option>
                  ))}
                </select>
                {categoryMeta && (
                  <p className="cat-hint">{categoryMeta.description}</p>
                )}
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: '16px' }}>
              <label className="form-label">설명 (선택)</label>
              <input
                className="form-input"
                type="text"
                value={editorDescription}
                onChange={(e) => setEditorDescription(e.target.value)}
                placeholder="이 프롬프트의 용도·적용 시점을 간단히 적으세요"
              />
            </div>

            <textarea
              className="form-input editor-content"
              value={editorContent}
              onChange={(e) => setEditorContent(e.target.value)}
              placeholder={`특허·실용신안 심사 프롬프트 내용을 입력하세요...\n\n변수를 사용하려면 {{변수명}} 형식을 사용하세요.\n\n예: "당신은 특허 심사관입니다. 다음 출원발명 {{청구항}}과 비교대상발명 {{선행기술}}을 구성대비하여 신규성·진보성을 판단하세요."`}
              style={{
                minHeight: '300px',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.9rem',
                lineHeight: 1.8,
                resize: 'vertical',
                marginBottom: '16px',
              }}
            />

            {selectedPrompt && (
              <input
                className="form-input"
                type="text"
                value={versionMessage}
                onChange={(e) => setVersionMessage(e.target.value)}
                placeholder="커밋 메시지 (변경 사항을 설명하세요)"
                style={{ marginBottom: '16px' }}
              />
            )}

            <div className="editor-actions">
              <button className="btn btn-primary" onClick={savePrompt} disabled={saving}>
                {saving ? '저장 중...' : selectedPrompt ? '커밋 & 저장' : '생성하기'}
              </button>
              {selectedPrompt && (
                <>
                  <button className="btn btn-secondary" onClick={() => loadVersions(selectedPrompt.id)}>
                    버전 히스토리
                  </button>
                  <button
                    className="btn btn-ghost"
                    onClick={async () => {
                      try {
                        await promptApi.delete(selectedPrompt.id);
                        resetEditor();
                        loadPrompts();
                        toast.info('삭제되었습니다.');
                      } catch (err) {
                        toast.error(err.message || '삭제 실패');
                      }
                    }}
                  >
                    삭제
                  </button>
                </>
              )}
            </div>

            {editorContent.includes('{{') && (
              <div className="variable-hints" style={{ marginTop: '12px', padding: '12px', background: 'rgba(124,92,191,0.1)', borderRadius: '8px', fontSize: '0.85rem', color: 'var(--accent-purple-light)' }}>
                💡 발견된 변수: {[...editorContent.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).join(', ')}
              </div>
            )}
          </div>

          <AnimatePresence>
            {showVersions && (
              <motion.div
                className="version-panel glass-card"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                style={{ marginTop: '16px', overflow: 'hidden', padding: '24px' }}
              >
                <h3 style={{ marginBottom: '16px' }}>📋 버전 히스토리</h3>
                {versions.map((v) => (
                  <div key={v.id} className="version-item" style={{
                    padding: '12px', borderBottom: '1px solid var(--glass-border)',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  }}>
                    <div>
                      <strong>v{v.version_num}</strong>
                      {v.tag && <span style={{ marginLeft: '8px', padding: '2px 8px', background: 'rgba(212,165,116,0.2)', borderRadius: '4px', fontSize: '0.8rem' }}>{v.tag}</span>}
                      <span style={{ marginLeft: '12px', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>{v.message}</span>
                      <span style={{ marginLeft: '12px', color: 'var(--text-dim)', fontSize: '0.8rem' }}>{new Date(v.created_at).toLocaleString()}</span>
                    </div>
                    <button className="btn btn-ghost" style={{ padding: '4px 12px', fontSize: '0.8rem' }} onClick={() => rollbackTo(v.id)}>롤백</button>
                  </div>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <style>{`
        .workspace-page {
          min-height: 100vh;
          padding-top: 80px;
        }
        .workspace-layout {
          display: flex;
          gap: 24px;
          max-width: 1400px;
          margin: 0 auto;
          padding: 24px;
          min-height: calc(100vh - 80px);
        }
        .workspace-sidebar {
          width: 320px;
          flex-shrink: 0;
          padding: 24px;
          overflow-y: auto;
          max-height: calc(100vh - 120px);
          position: sticky;
          top: 100px;
          align-self: flex-start;
        }
        .sidebar-header {
          display: flex;
          flex-direction: column;
          gap: 12px;
          margin-bottom: 16px;
          padding-bottom: 16px;
          border-bottom: 1px solid var(--glass-border);
        }
        .sidebar-title { font-size: 1.2rem; }
        .category-filters {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-bottom: 16px;
        }
        .cat-filter {
          font-size: 0.75rem;
          padding: 6px 10px;
          border-radius: 999px;
          border: 1px solid var(--glass-border);
          background: var(--glass-bg);
          color: var(--text-secondary);
          cursor: pointer;
          transition: all var(--transition);
        }
        .cat-filter:hover { background: var(--glass-hover); color: var(--text-primary); }
        .cat-filter.active {
          border-color: var(--accent-gold);
          color: var(--accent-gold-light);
          background: rgba(212, 165, 116, 0.12);
        }
        .prompt-list { display: flex; flex-direction: column; gap: 4px; }
        .prompt-list-item {
          padding: 12px;
          border-radius: var(--radius-sm);
          cursor: pointer;
          transition: all var(--transition);
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 8px;
        }
        .prompt-list-item:hover { background: var(--glass-hover); }
        .prompt-list-item.active {
          background: rgba(212,165,116,0.1);
          border: 1px solid rgba(212,165,116,0.3);
        }
        .prompt-list-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
        .prompt-list-title { font-weight: 500; font-size: 0.9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .prompt-cat-badge {
          display: inline-block;
          font-size: 0.7rem;
          padding: 2px 8px;
          border-radius: 4px;
          border: 1px solid;
          width: fit-content;
        }
        .prompt-list-date { font-size: 0.75rem; color: var(--text-dim); white-space: nowrap; }
        .workspace-editor { flex: 1; overflow-y: auto; min-width: 0; }
        .editor-panel { padding: 32px; }
        .editor-title-input { background: transparent; border: none; border-bottom: 2px solid var(--glass-border); border-radius: 0; padding: 8px 0; }
        .editor-title-input:focus { border-bottom-color: var(--accent-gold); box-shadow: none; }
        .editor-content { background: var(--editor-bg); min-height: 300px; }
        .editor-meta-row { display: flex; gap: 16px; margin-bottom: 12px; }
        .form-group { display: flex; flex-direction: column; }
        .cat-hint { font-size: 0.8rem; color: var(--text-dim); margin-top: 6px; line-height: 1.4; }
        .editor-actions { display: flex; gap: 12px; flex-wrap: wrap; }
        .empty-text { text-align: center; color: var(--text-dim); padding: 40px 20px; }
        @media (max-width: 768px) {
          .workspace-layout { flex-direction: column; }
          .workspace-sidebar { width: 100%; position: static; max-height: none; }
        }
      `}</style>
    </div>
  );
}
