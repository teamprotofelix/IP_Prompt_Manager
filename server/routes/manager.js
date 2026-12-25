import { Router } from 'express';
import { getDb } from '../config/database.js';
import { requireAuth } from '../middleware/auth.js';
import { getEvaluationService } from '../services/evaluation-service.js';

const router = Router();

// List evaluations
router.get('/', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const { prompt_id, limit } = req.query;

    let sql = `SELECT e.*, p.title as prompt_title FROM evaluations e LEFT JOIN prompts p ON p.id = e.prompt_id WHERE e.user_id = ?`;
    const params = [req.user.id];

    if (prompt_id) {
      sql += ' AND e.prompt_id = ?';
      params.push(prompt_id);
    }

    sql += ' ORDER BY e.created_at DESC';
    if (limit) { sql += ' LIMIT ?'; params.push(Number(limit)); }

    const evaluations = db.prepare(sql).all(...params);
    res.json({ evaluations });
  } catch (err) {
    console.error('List evaluations error:', err);
    res.status(500).json({ error: '평가 목록 조회 중 오류가 발생했습니다.' });
  }
});

// Create evaluation (AI-powered)
router.post('/', requireAuth, async (req, res) => {
  try {
    const { promptId, promptText, model, maxTokens } = req.body;

    if (!promptId || !promptText) {
      return res.status(400).json({ error: '프롬프트 ID와 텍스트를 입력해주세요.' });
    }

    const db = getDb();
    const prompt = db.prepare('SELECT * FROM prompts WHERE id = ? AND user_id = ?').get(promptId, req.user.id);
    if (!prompt) return res.status(404).json({ error: '프롬프트를 찾을 수 없습니다.' });

    // Run AI evaluation
    const evaluator = getEvaluationService();
    const evaluation = await evaluator.evaluate(promptText, { model, maxTokens });

    // Compute total score manually (sql.js doesn't support GENERATED ALWAYS AS)
    const totalScore = evaluation.scores.clarity + evaluation.scores.specificity +
      evaluation.scores.context + evaluation.scores.output_format + evaluation.scores.error_handling;

    // Save to DB
    const result = db.prepare(
      `INSERT INTO evaluations (user_id, prompt_id, clarity, specificity, context_score, output_format, error_handling, feedback, total_score)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      req.user.id, promptId,
      evaluation.scores.clarity,
      evaluation.scores.specificity,
      evaluation.scores.context,
      evaluation.scores.output_format,
      evaluation.scores.error_handling,
      evaluation.feedback,
      totalScore
    );

    const saved = db.prepare(
      `SELECT e.*, p.title as prompt_title FROM evaluations e LEFT JOIN prompts p ON p.id = e.prompt_id WHERE e.id = ?`
    ).get(result.lastInsertRowid);

    res.status(201).json({
      evaluation: saved,
      details: {
        strengths: evaluation.strengths,
        weaknesses: evaluation.weaknesses,
        suggestions: evaluation.suggestions,
        tokenUsage: evaluation.tokenUsage,
      },
    });
  } catch (err) {
    console.error('Create evaluation error:', err);
    res.status(500).json({ error: '평가 중 오류가 발생했습니다: ' + err.message });
  }
});

// Get evaluation
router.get('/:id', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const evaluation = db.prepare(
      'SELECT e.*, p.title as prompt_title FROM evaluations e LEFT JOIN prompts p ON p.id = e.prompt_id WHERE e.id = ? AND e.user_id = ?'
    ).get(req.params.id, req.user.id);

    if (!evaluation) return res.status(404).json({ error: '평가를 찾을 수 없습니다.' });

    res.json({ evaluation });
  } catch (err) {
    console.error('Get evaluation error:', err);
    res.status(500).json({ error: '평가 조회 중 오류가 발생했습니다.' });
  }
});

// Delete evaluation
router.delete('/:id', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const evaluation = db.prepare('SELECT * FROM evaluations WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!evaluation) return res.status(404).json({ error: '평가를 찾을 수 없습니다.' });

    db.prepare('DELETE FROM evaluations WHERE id = ?').run(req.params.id);
    res.json({ message: '평가가 삭제되었습니다.' });
  } catch (err) {
    console.error('Delete evaluation error:', err);
    res.status(500).json({ error: '평가 삭제 중 오류가 발생했습니다.' });
  }
});

// Learning mode — re-evaluate
router.post('/:id/learning', requireAuth, async (req, res) => {
  try {
    const { promptText, model, maxTokens } = req.body;
    if (!promptText) return res.status(400).json({ error: '프롬프트 텍스트를 입력해주세요.' });

    const db = getDb();
    const previous = db.prepare('SELECT * FROM evaluations WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!previous) return res.status(404).json({ error: '이전 평가를 찾을 수 없습니다.' });

    // Run new evaluation
    const evaluator = getEvaluationService();
    const evaluation = await evaluator.evaluate(promptText, { model, maxTokens });

    // Compute total score manually
    const newTotalScore = evaluation.scores.clarity + evaluation.scores.specificity +
      evaluation.scores.context + evaluation.scores.output_format + evaluation.scores.error_handling;

    // Save as learning evaluation
    const result = db.prepare(
      `INSERT INTO evaluations (user_id, prompt_id, clarity, specificity, context_score, output_format, error_handling, feedback, is_learning, total_score)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(
      req.user.id, previous.prompt_id,
      evaluation.scores.clarity,
      evaluation.scores.specificity,
      evaluation.scores.context,
      evaluation.scores.output_format,
      evaluation.scores.error_handling,
      evaluation.feedback,
      newTotalScore
    );

    // Generate learning feedback
    const prevScores = {
      clarity: previous.clarity,
      specificity: previous.specificity,
      context: previous.context_score,
      output_format: previous.output_format,
      error_handling: previous.error_handling,
    };

    const learning = await evaluator.generateLearningFeedback(
      { scores: prevScores, total: previous.total_score },
      { scores: evaluation.scores, total: evaluation.total }
    );

    const saved = db.prepare('SELECT * FROM evaluations WHERE id = ?').get(result.lastInsertRowid);

    res.json({
      evaluation: saved,
      previous: {
        scores: prevScores,
        total: previous.total_score,
      },
      learning,
    });
  } catch (err) {
    console.error('Learning evaluation error:', err);
    res.status(500).json({ error: '학습 평가 중 오류가 발생했습니다: ' + err.message });
  }
});

export default router;
