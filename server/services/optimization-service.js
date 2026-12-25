/**
 * Optimization Service — Auto prompt optimization loop
 * Opti-Prompt: Evaluate → Propose → Regenerate → A/B Compare → Repeat
 */

import { getLLMClient } from './llm-service.js';
import { getEvaluationService } from './evaluation-service.js';
import { getDb } from '../config/database.js';

export class OptimizationService {
  constructor() {
    this.llm = getLLMClient();
    this.evaluator = getEvaluationService();
  }

  /**
   * Run one iteration of the optimization loop
   * @returns {object} { improved, newPrompt, score, iterationResult }
   */
  async runIteration(runId, options = {}) {
    const db = getDb();
    const run = db.prepare('SELECT * FROM optimization_runs WHERE id = ?').get(runId);
    if (!run) throw new Error('Optimization run not found');
    if (run.status === 'stopped') throw new Error('Optimization run is stopped');

    const { model, maxTokens = 30000 } = options;

    // Get current best prompt version
    const currentBest = this._getBestIteration(db, runId) ||
      db.prepare('SELECT pv.* FROM prompt_versions pv WHERE pv.prompt_id = ? ORDER BY pv.version_num DESC LIMIT 1').get(run.prompt_id);

    if (!currentBest) throw new Error('No prompt version found');

    const currentPrompt = currentBest.content;
    const iteration = run.iteration + 1;

    console.log(`Opti-Prompt [Run ${runId}] Iteration ${iteration}/${run.max_iterations}`);

    // Step 1: Evaluate current prompt
    console.log(`  Step 1: Evaluating...`);
    let evaluation;
    try {
      evaluation = await this.evaluator.evaluate(currentPrompt, { model, maxTokens });
    } catch (err) {
      console.error('  Evaluation failed:', err.message);
      throw err;
    }

    const currentScore = evaluation.total || 0;
    console.log(`  Current score: ${currentScore}/25`);

    // Step 2: Generate improvement suggestions and new prompt
    console.log(`  Step 2: Generating improvements...`);
    const improved = await this._generateImprovement(currentPrompt, evaluation, { model, maxTokens });
    console.log(`  New suggestion ready`);

    // Step 3: Evaluate the new prompt
    console.log(`  Step 3: Evaluating improved version...`);
    let newEval;
    try {
      newEval = await this.evaluator.evaluate(improved.content, { model, maxTokens });
    } catch (err) {
      console.error('  New evaluation failed:', err.message);
      // Still continue — we can use the old score comparison
      newEval = { total: currentScore, scores: {} };
    }

    const newScore = newEval.total || 0;
    console.log(`  New score: ${newScore}/25`);

    // A stop request may have arrived while the LLM was responding.
    if (db.prepare('SELECT status FROM optimization_runs WHERE id = ?').get(runId)?.status !== 'running') {
      return { status: 'stopped', iteration };
    }

    // Step 4: Create version
    const latest = db.prepare('SELECT MAX(version_num) as v FROM prompt_versions WHERE prompt_id = ?').get(run.prompt_id);
    const nextVersion = (latest?.v || 0) + 1;

    const versionResult = db.prepare(
      'INSERT INTO prompt_versions (prompt_id, version_num, content, message, tag) VALUES (?, ?, ?, ?, ?)'
    ).run(run.prompt_id, nextVersion, improved.content, `Opti-Prompt iteration ${iteration}`, `optimized-v${iteration}`);

    // Step 5: Determine if improved
    const isBetter = newScore > currentScore;
    const improvement = currentScore > 0 ? ((newScore - currentScore) / currentScore * 100).toFixed(1) : 0;

    // Step 6: Save iteration record
    const iterResult = db.prepare(
      `INSERT INTO optimization_iterations (run_id, iteration, version_id, content, score, improvement_note, is_best)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(runId, iteration, versionResult.lastInsertRowid, improved.content, newScore, improved.rationale, isBetter ? 1 : 0);

    // Step 7: Update run status
    const shouldStop = !isBetter || iteration >= run.max_iterations;

    db.prepare(
      `UPDATE optimization_runs
       SET iteration = ?, best_score = MAX(COALESCE(best_score, 0), ?), improvement = ?, status = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(iteration, newScore, improvement, shouldStop ? 'completed' : 'running', runId);

    // Step 8: Update prompt content to best version
    if (isBetter) {
      db.prepare('UPDATE prompts SET content = ?, updated_at = datetime("now") WHERE id = ?').run(improved.content, run.prompt_id);
    }

    return {
      iteration,
      currentScore,
      newScore,
      improved: isBetter,
      improvement,
      status: shouldStop ? 'completed' : 'running',
      evaluation: {
        current: evaluation,
        new: newEval,
      },
      suggestion: improved,
    };
  }

  /**
   * Generate improvement suggestion using LLM
   */
  async _generateImprovement(promptText, evaluation, options) {
    const messages = [
      {
        role: 'system',
        content: `당신은 프롬프트 최적화 전문가입니다. 평가 결과를 바탕으로 프롬프트를 개선하세요.

## 개선 지침
1. 평가에서 지적된 약점을 구체적으로 보완하세요
2. 기존 프롬프트의 구조와 의도를 최대한 유지하세요
3. 필요 이상으로 길게 만들지 마세요 (핵심만 추가)
4. 더 나은 출력 형식 지정을 포함하세요

## 응답 형식 (JSON)
{
  "content": "개선된 프롬프트 전체 텍스트",
  "rationale": "변경 이유와 개선 포인트 설명 (한국어, 3-5문장)",
  "changes": ["변경 사항 1", "변경 사항 2", ...]
}`,
      },
      {
        role: 'user',
        content: `## 현재 프롬프트
${promptText}

## 평가 결과
- 총점: ${evaluation.total}/25
- 점수: ${JSON.stringify(evaluation.scores)}
- 약점: ${JSON.stringify(evaluation.weaknesses)}
- 개선 제안: ${JSON.stringify(evaluation.suggestions)}

위 평가를 바탕으로 프롬프트를 개선해 주세요.`,
      },
    ];

    const response = await this.llm.chat({
      messages,
      maxTokens: options.maxTokens || 30000,
      model: options.model,
      temperature: 0.5,
    });

    let result;
    try {
      const jsonMatch = response.content.match(/\{[\s\S]*\}/);
      result = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
    } catch (err) {
      console.error('Failed to parse improvement:', err);
    }

    if (!result || !result.content) {
      return {
        content: response.content,
        rationale: '파싱 실패 - 원본 응답',
        changes: [],
      };
    }

    return result;
  }

  _getBestIteration(db, runId) {
    return db.prepare(
      `SELECT pv.* FROM optimization_iterations oi
       JOIN prompt_versions pv ON pv.id = oi.version_id
       WHERE oi.run_id = ? AND oi.is_best = 1
       ORDER BY oi.score DESC LIMIT 1`
    ).get(runId);
  }
}

let service = null;

export function getOptimizationService() {
  if (!service) {
    service = new OptimizationService();
  }
  return service;
}
