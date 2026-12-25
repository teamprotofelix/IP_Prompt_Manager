/**
 * Evaluation Service — 특실심사 프롬프트 5-criteria 평가 (LLM)
 */

import { getLLMClient } from './llm-service.js';

const CRITERIA = {
  clarity: { name: '명확성', weight: 1, description: '심사 목표·요청·판단 기준이 명확한가?' },
  specificity: { name: '구체성', weight: 1, description: '청구항·구성·비교 포인트가 구체적으로 명시되었는가?' },
  context: { name: '심사 맥락', weight: 1, description: '특실 심사 기준·법령·실무 맥락이 충분히 포함되었는가?' },
  output_format: { name: '출력 형식', weight: 1, description: '의견제출통지서 등 원하는 서식·구조가 지정되었는가?' },
  error_handling: { name: '예외 처리', weight: 1, description: '경계 사례·예외 상황에 대한 지침이 포함되었는가?' },
};

export class EvaluationService {
  constructor() {
    this.llm = getLLMClient();
  }

  /**
   * Evaluate a prompt against 5 criteria (특실심사 관점)
   */
  async evaluate(promptText, options = {}) {
    const { model = 'deepseek-v4-pro', maxTokens = 8192 } = options;

    const messages = [
      {
        role: 'system',
        content: `당신은 특허·실용신안 심사 업무용 AI 프롬프트 품질 평가 전문가입니다.
주어진 프롬프트가 특허·실용신안 심사(기재불비, 신규성/진보성, 고객지향적 통지서 작성 등)에 얼마나 적합한지 5가지 기준으로 평가하세요.

## 평가 기준 (각 1-5점)
1. **명확성 (Clarity)**: 심사 목표·요청·판단 기준이 명확한가? 모호한 지시가 없는가?
2. **구체성 (Specificity)**: 청구항 구성, 비교대상과의 대비 포인트, 검토 절차가 구체적으로 명시되었는가?
3. **심사 맥락 (Context)**: 특허·실용신안 심사 기준, 관련 법령·고시·실무 맥락이 충분히 포함되었는가?
4. **출력 형식 (Output Format)**: 의견제출통지서, 거절결정서, 등록결정서, 구성대비표 등 원하는 서식·구조가 명확히 지정되었는가?
5. **예외 처리 (Error Handling)**: 경계 사례, 애매한 경우, 추가 검토가 필요한 예외 상황에 대한 지침이 포함되었는가?

## 응답 형식
반드시 아래 JSON 형식으로만 응답하세요:
{
  "scores": {
    "clarity": 4,
    "specificity": 3,
    "context": 5,
    "output_format": 3,
    "error_handling": 2
  },
  "total": 17,
  "feedback": "전반적인 평가 피드백 (한국어, 3-5문장, 특허·실용신안 심사 관점)",
  "strengths": ["강점 1", "강점 2"],
  "weaknesses": ["약점 1", "약점 2"],
  "suggestions": [
    {"criterion": "clarity", "suggestion": "구체적인 개선 제안", "example": "개선된 예시 문구"}
  ]
}

점수는 1(매우 미흡)부터 5(매우 우수)까지 입니다.`,
      },
      {
        role: 'user',
        content: `다음 특허·실용신안 심사 프롬프트를 평가해 주세요:

\`\`\`
${promptText}
\`\`\``,
      },
    ];

    const response = await this.llm.chat({
      messages,
      maxTokens,
      model,
      temperature: 0.3,
    });

    let evaluation;
    try {
      const jsonMatch = response.content.match(/\{[\s\S]*\}/);
      evaluation = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
    } catch (err) {
      console.error('Failed to parse evaluation:', err);
    }

    if (!evaluation || !evaluation.scores) {
      throw new Error('평가 결과를 파싱할 수 없습니다.');
    }

    return {
      ...evaluation,
      criteria: CRITERIA,
      tokenUsage: response.usage,
      evaluatedAt: new Date().toISOString(),
    };
  }

  /**
   * Generate learning mode feedback — compare two evaluations
   */
  async generateLearningFeedback(previousEval, currentEval) {
    const messages = [
      {
        role: 'system',
        content: '당신은 특실 심사 프롬프트 엔지니어링 교육 전문가입니다. 이전 평가와 현재 평가를 비교하여 성장 포인트를 분석하세요. 기재불비·신규성/진보성·고객지향성 관점을 반영해 한국어로 설명하세요.',
      },
      {
        role: 'user',
        content: `## 이전 평가
${JSON.stringify(previousEval.scores, null, 2)}
이전 총점: ${previousEval.total}

## 현재 평가
${JSON.stringify(currentEval.scores, null, 2)}
현재 총점: ${currentEval.total}

점수 변화를 분석하고, 개선된 점과 아직 부족한 점을 한국어로 설명해 주세요.`,
      },
    ];

    const response = await this.llm.chat({
      messages,
      maxTokens: 4096,
      temperature: 0.5,
    });

    return {
      feedback: response.content,
      scoreChange: currentEval.total - previousEval.total,
      improved: currentEval.total > previousEval.total,
    };
  }
}

// Singleton
let service = null;

export function getEvaluationService() {
  if (!service) {
    service = new EvaluationService();
  }
  return service;
}

export { CRITERIA };
