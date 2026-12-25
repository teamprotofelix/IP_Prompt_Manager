import { Router } from 'express';
import { getDb } from '../config/database.js';
import { requireAuth } from '../middleware/auth.js';
import { getRAGService } from '../services/rag-service.js';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const upload = multer({ dest: path.join(__dirname, '..', 'data', 'uploads') });
const router = Router();

// List documents
router.get('/documents', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const docs = db.prepare('SELECT * FROM rag_documents WHERE user_id = ? ORDER BY created_at DESC').all(req.user.id);
    res.json({ documents: docs });
  } catch (err) {
    console.error('List documents error:', err);
    res.status(500).json({ error: '문서 목록 조회 중 오류가 발생했습니다.' });
  }
});

// Upload document (text)
router.post('/documents', requireAuth, async (req, res) => {
  try {
    const { title, content, source } = req.body;
    if (!title || !content) {
      return res.status(400).json({ error: '제목과 내용을 입력해주세요.' });
    }

    const db = getDb();

    // Save to DB
    const result = db.prepare(
      'INSERT INTO rag_documents (user_id, title, content, source) VALUES (?, ?, ?, ?)'
    ).run(req.user.id, title, content, source || 'manual');

    const docId = result.lastInsertRowid;

    // Embed and store in vector DB
    try {
      const ragService = getRAGService();
      const { chunkCount } = await ragService.embedAndStore(docId, title, content, req.user.id);

      db.prepare('UPDATE rag_documents SET chunk_count = ? WHERE id = ?').run(chunkCount, docId);

      const doc = db.prepare('SELECT * FROM rag_documents WHERE id = ?').get(docId);
      res.status(201).json({ document: doc, message: `${chunkCount}개 청크로 임베딩되었습니다.` });
    } catch (embedErr) {
      console.error('Embedding error:', embedErr);
      res.status(201).json({
        document: db.prepare('SELECT * FROM rag_documents WHERE id = ?').get(docId),
        warning: '문서는 저장되었으나 임베딩에 실패했습니다. API 키를 확인하세요.',
      });
    }
  } catch (err) {
    console.error('Upload document error:', err);
    res.status(500).json({ error: '문서 업로드 중 오류가 발생했습니다.' });
  }
});

// Upload document via file
router.post('/documents/upload', requireAuth, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: '파일을 선택해주세요.' });
    }

    const content = fs.readFileSync(req.file.path, 'utf-8');
    const title = req.body.title || req.file.originalname;

    const db = getDb();
    const result = db.prepare(
      'INSERT INTO rag_documents (user_id, title, content, source) VALUES (?, ?, ?, ?)'
    ).run(req.user.id, title, content, 'upload');

    const docId = result.lastInsertRowid;

    try {
      const ragService = getRAGService();
      const { chunkCount } = await ragService.embedAndStore(docId, title, content, req.user.id);
      db.prepare('UPDATE rag_documents SET chunk_count = ? WHERE id = ?').run(chunkCount, docId);
    } catch (embedErr) {
      console.error('Embedding error:', embedErr);
    }

    // Clean up temp file
    fs.unlinkSync(req.file.path);

    const doc = db.prepare('SELECT * FROM rag_documents WHERE id = ?').get(docId);
    res.status(201).json({ document: doc });
  } catch (err) {
    console.error('File upload error:', err);
    res.status(500).json({ error: '파일 업로드 중 오류가 발생했습니다.' });
  }
});

// Delete document
router.delete('/documents/:id', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const doc = db.prepare('SELECT * FROM rag_documents WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!doc) return res.status(404).json({ error: '문서를 찾을 수 없습니다.' });

    db.prepare('DELETE FROM rag_documents WHERE id = ?').run(req.params.id);

    // Remove from vector store
    const store = getRAGService().store;
    const vectors = store.vectors.filter(v => v.metadata.documentId === doc.id);
    for (const v of vectors) {
      store.delete(v.id);
    }

    res.json({ message: '문서가 삭제되었습니다.' });
  } catch (err) {
    console.error('Delete document error:', err);
    res.status(500).json({ error: '문서 삭제 중 오류가 발생했습니다.' });
  }
});

// Enhance prompt
router.post('/enhance', requireAuth, async (req, res) => {
  try {
    const { promptText, topK = 5, minSimilarity = 0.48, model, maxTokens } = req.body;

    if (!promptText) {
      return res.status(400).json({ error: '프롬프트 텍스트를 입력해주세요.' });
    }

    const ragService = getRAGService();
    const result = await ragService.enhance(promptText, { topK, minSimilarity, model, maxTokens });

    // Log enhancement
    const db = getDb();
    db.prepare(
      `INSERT INTO rag_enhancements (user_id, original_text, enhanced_text, top_k, similarity_threshold, change_summary)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(req.user.id, promptText, result.enhanced_prompt, topK, minSimilarity, result.change_summary);

    res.json({
      original: promptText,
      enhanced: result.enhanced_prompt,
      changeSummary: result.change_summary,
      improvements: result.improvements,
      similarDocs: result.similarDocs,
      tokenUsage: result.tokenUsage,
    });
  } catch (err) {
    console.error('Enhance error:', err);
    res.status(500).json({ error: '프롬프트 강화 중 오류가 발생했습니다: ' + err.message });
  }
});

// Quick search (without enhancement)
router.post('/search', requireAuth, async (req, res) => {
  try {
    const { query, topK = 5, minSimilarity = 0.48 } = req.body;
    if (!query) return res.status(400).json({ error: '검색어를 입력해주세요.' });

    const ragService = getRAGService();
    const [queryEmbedding] = await ragService.llm.embed([query]);
    const results = ragService.store.search(queryEmbedding, topK, minSimilarity);

    res.json({
      results: results.map(r => ({
        id: r.id,
        title: r.metadata.title,
        score: r.score,
        snippet: r.metadata.content?.substring(0, 300),
        chunkIndex: r.metadata.chunkIndex,
      })),
    });
  } catch (err) {
    console.error('Search error:', err);
    res.status(500).json({ error: '검색 중 오류가 발생했습니다.' });
  }
});

export default router;
