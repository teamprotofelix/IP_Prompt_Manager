import { Router } from 'express';
import { getDb } from '../config/database.js';
import { requireAuth } from '../middleware/auth.js';
import { getOptimizationService } from '../services/optimization-service.js';

const router = Router();

// List optimization runs
router.get('/', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const runs = db.prepare(
      `SELECT o.*, p.title as prompt_title
       FROM optimization_runs o JOIN prompts p ON p.id = o.prompt_id
       WHERE o.user_id = ? ORDER BY o.created_at DESC`
    ).all(req.user.id);
    res.json({ runs });
  } catch (err) {
    console.error('List runs error:', err);
    res.status(500).json({ error: '최적화 실행 목록 조회 중 오류가 발생했습니다.' });
  }
});

// Start optimization run
router.post('/', requireAuth, async (req, res) => {
  try {
    const { promptId, maxIterations = 5, model, maxTokens } = req.body;
    if (!promptId) return res.status(400).json({ error: '프롬프트 ID를 입력해주세요.' });

    const db = getDb();
    const prompt = db.prepare('SELECT * FROM prompts WHERE id = ? AND user_id = ?').get(promptId, req.user.id);
    if (!prompt) return res.status(404).json({ error: '프롬프트를 찾을 수 없습니다.' });

    // Check for active runs on same prompt
    const active = db.prepare(
      'SELECT id FROM optimization_runs WHERE prompt_id = ? AND status = ?'
    ).get(promptId, 'running');
    if (active) {
      return res.status(409).json({ error: '이미 실행 중인 최적화가 있습니다.' });
    }

    const result = db.prepare(
      'INSERT INTO optimization_runs (user_id, prompt_id, max_iterations) VALUES (?, ?, ?)'
    ).run(req.user.id, promptId, maxIterations);

    const run = db.prepare('SELECT * FROM optimization_runs WHERE id = ?').get(result.lastInsertRowid);

    // Start the first iteration asynchronously
    runOptimizationAsync(result.lastInsertRowid, { model, maxTokens }).catch(err => {
      console.error('Optimization worker failed:', err.message);
    });

    res.status(201).json({ run, message: '최적화가 시작되었습니다.' });
  } catch (err) {
    console.error('Start optimization error:', err);
    res.status(500).json({ error: '최적화 시작 중 오류가 발생했습니다.' });
  }
});

async function runOptimizationAsync(runId, options) {
  const db = getDb();
  const service = getOptimizationService();

  try {
    let shouldContinue = true;
    while (shouldContinue) {
      const run = db.prepare('SELECT * FROM optimization_runs WHERE id = ?').get(runId);
      if (!run || run.status === 'stopped') {
        break;
      }

      if (run.iteration >= run.max_iterations) {
        db.prepare('UPDATE optimization_runs SET status = ?, updated_at = datetime("now") WHERE id = ?').run('completed', runId);
        break;
      }

      const result = await service.runIteration(runId, options);
      if (result.status === 'stopped') break;
      console.log(`  Iteration ${result.iteration}: ${result.currentScore} → ${result.newScore} (${result.improved ? 'IMPROVED' : 'no change'})`);

      if (result.status === 'completed') {
        shouldContinue = false;
      }

      // Small delay between iterations
      await new Promise(r => setTimeout(r, 1000));
    }
  } catch (err) {
    console.error(`Optimization run ${runId} error:`, err.message);
    db.prepare('UPDATE optimization_runs SET status = ?, updated_at = datetime("now") WHERE id = ?').run('stopped', runId);
  }
}

// Get run status
router.get('/:id', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const run = db.prepare(
      `SELECT o.*, p.title as prompt_title
       FROM optimization_runs o JOIN prompts p ON p.id = o.prompt_id
       WHERE o.id = ? AND o.user_id = ?`
    ).get(req.params.id, req.user.id);

    if (!run) return res.status(404).json({ error: '실행을 찾을 수 없습니다.' });

    const iterations = db.prepare(
      `SELECT oi.*, pv.version_num, pv.tag
       FROM optimization_iterations oi JOIN prompt_versions pv ON pv.id = oi.version_id
       WHERE oi.run_id = ? ORDER BY oi.iteration`
    ).all(req.params.id);

    res.json({ run, iterations });
  } catch (err) {
    console.error('Get run error:', err);
    res.status(500).json({ error: '실행 조회 중 오류가 발생했습니다.' });
  }
});

// Stop optimization
router.post('/:id/stop', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const run = db.prepare('SELECT * FROM optimization_runs WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!run) return res.status(404).json({ error: '실행을 찾을 수 없습니다.' });

    db.prepare('UPDATE optimization_runs SET status = ?, updated_at = datetime("now") WHERE id = ?').run('stopped', req.params.id);
    res.json({ message: '최적화가 중단되었습니다.' });
  } catch (err) {
    console.error('Stop error:', err);
    res.status(500).json({ error: '중단 처리 중 오류가 발생했습니다.' });
  }
});

export default router;
