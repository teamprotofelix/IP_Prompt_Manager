import { Router } from 'express';
import { getDb } from '../config/database.js';
import { requireAuth } from '../middleware/auth.js';
import { getLLMClient } from '../services/llm-service.js';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const upload = multer({ dest: path.join(__dirname, '..', 'data', 'uploads') });
const router = Router();

// List experiments
router.get('/', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const experiments = db.prepare(
      `SELECT e.*,
        (SELECT COUNT(*) FROM experiment_variants ev WHERE ev.experiment_id = e.id) as variant_count,
        (SELECT COUNT(*) FROM test_cases tc WHERE tc.experiment_id = e.id) as testcase_count
      FROM experiments e WHERE e.user_id = ? ORDER BY e.created_at DESC`
    ).all(req.user.id);
    res.json({ experiments });
  } catch (err) {
    console.error('List experiments error:', err);
    res.status(500).json({ error: '실험 목록 조회 중 오류가 발생했습니다.' });
  }
});

// Create experiment
router.post('/', requireAuth, (req, res) => {
  try {
    const { title, description, inputType } = req.body;
    if (!title) return res.status(400).json({ error: '실험 제목을 입력해주세요.' });

    const db = getDb();
    const result = db.prepare(
      'INSERT INTO experiments (user_id, title, description, input_type) VALUES (?, ?, ?, ?)'
    ).run(req.user.id, title, description || '', inputType || 'manual');

    const experiment = db.prepare('SELECT * FROM experiments WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ experiment });
  } catch (err) {
    console.error('Create experiment error:', err);
    res.status(500).json({ error: '실험 생성 중 오류가 발생했습니다.' });
  }
});

// Get experiment
router.get('/:id', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const experiment = db.prepare('SELECT * FROM experiments WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!experiment) return res.status(404).json({ error: '실험을 찾을 수 없습니다.' });

    const variants = db.prepare(
      `SELECT ev.*, p.title as prompt_title, p.content as prompt_content
       FROM experiment_variants ev JOIN prompts p ON p.id = ev.prompt_id
       WHERE ev.experiment_id = ?`
    ).all(req.params.id);

    const testCases = db.prepare('SELECT * FROM test_cases WHERE experiment_id = ? ORDER BY row_index').all(req.params.id);

    res.json({ experiment, variants, testCases });
  } catch (err) {
    console.error('Get experiment error:', err);
    res.status(500).json({ error: '실험 조회 중 오류가 발생했습니다.' });
  }
});

// Delete experiment
router.delete('/:id', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const exp = db.prepare('SELECT * FROM experiments WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!exp) return res.status(404).json({ error: '실험을 찾을 수 없습니다.' });

    db.prepare('DELETE FROM experiments WHERE id = ?').run(req.params.id);
    res.json({ message: '실험이 삭제되었습니다.' });
  } catch (err) {
    console.error('Delete experiment error:', err);
    res.status(500).json({ error: '실험 삭제 중 오류가 발생했습니다.' });
  }
});

// Add variant
router.post('/:id/variants', requireAuth, (req, res) => {
  try {
    const { label, promptId, config } = req.body;
    if (!label || !promptId) return res.status(400).json({ error: '라벨과 프롬프트 ID를 입력해주세요.' });

    const db = getDb();
    const exp = db.prepare('SELECT * FROM experiments WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!exp) return res.status(404).json({ error: '실험을 찾을 수 없습니다.' });

    const result = db.prepare(
      'INSERT INTO experiment_variants (experiment_id, label, prompt_id, config_json) VALUES (?, ?, ?, ?)'
    ).run(req.params.id, label, promptId, JSON.stringify(config || {}));

    const variant = db.prepare('SELECT * FROM experiment_variants WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ variant });
  } catch (err) {
    console.error('Add variant error:', err);
    res.status(500).json({ error: '변형 추가 중 오류가 발생했습니다.' });
  }
});

// Add test cases (manual or CSV)
router.post('/:id/testcases', requireAuth, (req, res) => {
  try {
    const { inputs } = req.body;
    const db = getDb();
    const exp = db.prepare('SELECT * FROM experiments WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!exp) return res.status(404).json({ error: '실험을 찾을 수 없습니다.' });

    if (!inputs || !Array.isArray(inputs) || inputs.length === 0) {
      return res.status(400).json({ error: '테스트 입력을 제공해주세요.' });
    }

    const insert = db.prepare(
      'INSERT INTO test_cases (experiment_id, input_text, expected_output, row_index) VALUES (?, ?, ?, ?)'
    );

    db.transaction(() => {
      for (let i = 0; i < inputs.length; i++) {
        insert.run(req.params.id, inputs[i].text, inputs[i].expected || null, i);
      }
    });

    res.json({ message: `${inputs.length}개 테스트 케이스가 추가되었습니다.` });
  } catch (err) {
    console.error('Add test cases error:', err);
    res.status(500).json({ error: '테스트 케이스 추가 중 오류가 발생했습니다.' });
  }
});

// CSV upload
router.post('/:id/testcases/csv', requireAuth, upload.single('file'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'CSV 파일을 선택해주세요.' });

    const db = getDb();
    const exp = db.prepare('SELECT * FROM experiments WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!exp) return res.status(404).json({ error: '실험을 찾을 수 없습니다.' });

    const content = fs.readFileSync(req.file.path, 'utf-8');
    const lines = content.trim().split('\n');
    const headers = lines[0].split(',').map(h => h.trim());

    // Find text column
    const textCol = headers.findIndex(h => h.toLowerCase().includes('text') || h.toLowerCase().includes('input'));
    const expectedCol = headers.findIndex(h => h.toLowerCase().includes('expected') || h.toLowerCase().includes('output'));

    const insert = db.prepare(
      'INSERT INTO test_cases (experiment_id, input_text, expected_output, row_index) VALUES (?, ?, ?, ?)'
    );

    let count = 0;
    const errors = [];

    db.transaction(() => {
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map(c => c.trim().replace(/^"|"$/g, ''));
        const text = textCol >= 0 ? cols[textCol] : cols[0];

        if (!text) {
          errors.push({ row: i, error: '텍스트가 비어있습니다.' });
          continue;
        }

        const expected = expectedCol >= 0 ? cols[expectedCol] : null;
        insert.run(req.params.id, text, expected, i - 1);
        count++;
      }
    });

    fs.unlinkSync(req.file.path);

    res.json({
      message: `${count}개 테스트 케이스가 추가되었습니다.`,
      errors: errors.length > 0 ? errors : undefined,
    });
  } catch (err) {
    console.error('CSV upload error:', err);
    if (req.file) fs.unlinkSync(req.file.path);
    res.status(500).json({ error: 'CSV 업로드 중 오류가 발생했습니다.' });
  }
});

// Run experiment
router.post('/:id/run', requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const exp = db.prepare('SELECT * FROM experiments WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!exp) return res.status(404).json({ error: '실험을 찾을 수 없습니다.' });

    const variants = db.prepare(
      `SELECT ev.*, p.content as prompt_content
       FROM experiment_variants ev JOIN prompts p ON p.id = ev.prompt_id
       WHERE ev.experiment_id = ?`
    ).all(req.params.id);

    if (variants.length === 0) return res.status(400).json({ error: '비교할 변형을 추가해주세요.' });

    const testCases = db.prepare('SELECT * FROM test_cases WHERE experiment_id = ? ORDER BY row_index').all(req.params.id);
    if (testCases.length === 0) return res.status(400).json({ error: '테스트 케이스를 추가해주세요.' });

    if (exp.status === 'running') {
      return res.status(409).json({ error: '이미 실행 중인 실험입니다.' });
    }
    // Update status
    db.prepare('UPDATE experiments SET status = ? WHERE id = ?').run('running', req.params.id);

    // Start async execution
    runExperimentAsync(req.params.id, variants, testCases).catch(err => {
      console.error('Experiment failed:', err.message);
      try {
        db.prepare("UPDATE experiments SET status = 'failed' WHERE id = ?").run(req.params.id);
      } catch (saveError) {
        console.error('Failed to save experiment status:', saveError.message);
      }
    });

    res.json({
      message: '실험 실행이 시작되었습니다.',
      totalRuns: variants.length * testCases.length,
    });
  } catch (err) {
    console.error('Run experiment error:', err);
    res.status(500).json({ error: '실험 실행 중 오류가 발생했습니다.' });
  }
});

async function runExperimentAsync(experimentId, variants, testCases) {
  const db = getDb();
  const llm = getLLMClient();
  const insertResult = db.prepare(
    `INSERT INTO test_results (test_case_id, variant_id, output_text, latency_ms, token_count, status)
     VALUES (?, ?, ?, ?, ?, ?)`
  );

  for (const testCase of testCases) {
    for (const variant of variants) {
      const startTime = Date.now();
      let response;
      try {
        const config = JSON.parse(variant.config_json || '{}');
        const messages = [
          { role: 'system', content: variant.prompt_content },
          { role: 'user', content: testCase.input_text },
        ];

        response = await llm.chat({
          messages,
          maxTokens: config.maxTokens || 30000,
          temperature: config.temperature !== undefined ? config.temperature : 0.7,
          model: config.model,
        });
      } catch (err) {
        console.error(`Test ${testCase.id}/${variant.id} failed:`, err.message);
      }
      // A storage failure belongs to the worker, not the LLM error path.
      insertResult.run(
        testCase.id, variant.id, response?.content ?? null,
        Date.now() - startTime, response?.usage?.totalTokens || 0, response ? 'success' : 'error'
      );
    }
  }

  // Mark experiment as completed
  db.prepare('UPDATE experiments SET status = ? WHERE id = ?').run('completed', experimentId);
  console.log(`Experiment ${experimentId} completed`);
}

// Get results
router.get('/:id/results', requireAuth, (req, res) => {
  try {
    const db = getDb();
    const exp = db.prepare('SELECT * FROM experiments WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!exp) return res.status(404).json({ error: '실험을 찾을 수 없습니다.' });

    // Aggregate results by variant
    const variants = db.prepare(
      `SELECT ev.*, p.title as prompt_title
       FROM experiment_variants ev JOIN prompts p ON p.id = ev.prompt_id
       WHERE ev.experiment_id = ?`
    ).all(req.params.id);

    const results = [];
    for (const variant of variants) {
      const stats = db.prepare(
        `SELECT
           COUNT(*) as total,
           SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) as success,
           AVG(latency_ms) as avg_latency,
           AVG(token_count) as avg_tokens,
           AVG(user_rating) as avg_rating
         FROM test_results WHERE variant_id = ?`
      ).get(variant.id);

      results.push({
        variant,
        ...stats,
        successRate: stats.total > 0 ? (stats.success / stats.total * 100).toFixed(1) : 0,
      });
    }

    const testCases = db.prepare(
      `SELECT tc.*,
        (SELECT GROUP_CONCAT(tr.output_text, '|||') FROM test_results tr WHERE tr.test_case_id = tc.id) as all_outputs
       FROM test_cases tc WHERE tc.experiment_id = ?`
    ).all(req.params.id);

    res.json({ experiment: exp, results, testCases });
  } catch (err) {
    console.error('Get results error:', err);
    res.status(500).json({ error: '결과 조회 중 오류가 발생했습니다.' });
  }
});

// Rate a result
router.post('/:id/rate', requireAuth, (req, res) => {
  try {
    const { resultId, rating } = req.body;
    if (!resultId || rating === undefined) return res.status(400).json({ error: '결과 ID와 평점을 입력해주세요.' });

    const db = getDb();
    db.prepare('UPDATE test_results SET user_rating = ? WHERE id = ?').run(rating, resultId);
    res.json({ message: '평가가 저장되었습니다.' });
  } catch (err) {
    console.error('Rate error:', err);
    res.status(500).json({ error: '평가 저장 중 오류가 발생했습니다.' });
  }
});

export default router;
