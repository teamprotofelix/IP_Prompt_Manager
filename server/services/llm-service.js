// Keep legacy credentials paired with their original provider.
const legacy = !process.env.LLM_BASE_URL && !process.env.LLM_API_KEY && !process.env.LLM_MODEL &&
  Boolean(process.env.DEEPSEEK_API_KEY || process.env.DEEPSEEK_BASE_URL);
const configuredTimeout = Number(process.env.LLM_TIMEOUT_MS);
const DEFAULT_CONFIG = {
  baseUrl: legacy ? process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com'
    : process.env.LLM_BASE_URL || 'https://api.exaone.ai/v1',
  apiKey: legacy ? process.env.DEEPSEEK_API_KEY : process.env.LLM_API_KEY,
  defaultModel: legacy ? 'deepseek-v4-pro' : process.env.LLM_MODEL || 'k-exaone_v2.5',
  defaultMaxTokens: 30000,
  defaultTemperature: 0.7,
  requestTimeout: Number.isInteger(configuredTimeout) && configuredTimeout > 0 && configuredTimeout <= 2147483647
    ? configuredTimeout : 60000,
  maxRetries: 3,
};

export function publicModelConfig() {
  const defaultModel = DEFAULT_CONFIG.defaultModel;
  const ids = legacy ? ['deepseek-v4-pro', 'deepseek-v4-flash'] : [defaultModel];
  return { defaultModel, models: ids.map(id => ({ id, name: id, tokens: 120000 })) };
}

export class LLMClient {
  constructor(config = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Send a chat completion request
   */
  async chat({ messages, model, maxTokens, temperature, timeout, maxRetries }) {
    if (!this.config.apiKey?.trim()) throw new Error('LLM API 키를 설정해주세요.');
    const url = new URL(this.config.baseUrl.trim());
    url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/chat\/completions$/, '') + '/chat/completions';
    const body = {
      model: model || this.config.defaultModel,
      messages,
      max_tokens: maxTokens || this.config.defaultMaxTokens,
      temperature: temperature !== undefined ? temperature : this.config.defaultTemperature,
      stream: false,
    };

    const retries = maxRetries !== undefined ? maxRetries : this.config.maxRetries;
    let lastError = null;

    for (let attempt = 0; attempt <= retries; attempt++) {
      const signal = AbortSignal.timeout(timeout || this.config.requestTimeout);
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.config.apiKey}`,
          },
          body: JSON.stringify(body),
          signal,
        });

        if (!response.ok) {
          await response.body?.cancel();
          const error = new Error(`LLM API error (${response.status})`);
          error.status = response.status;
          throw error;
        }

        const data = await response.json();

        if (typeof data.choices?.[0]?.message?.content !== 'string') {
          throw new Error('Invalid response format from LLM API');
        }

        return {
          content: data.choices[0].message.content,
          model: data.model,
          usage: data.usage ? {
            promptTokens: data.usage.prompt_tokens,
            completionTokens: data.usage.completion_tokens,
            totalTokens: data.usage.total_tokens,
          } : null,
        };
      } catch (err) {
        lastError = err;

        // Don't retry on abort or client errors
        if (signal.aborted || err.name === 'AbortError') {
          throw new Error('LLM 요청 시간이 초과되었습니다.');
        }
        if (err.status >= 400 && err.status < 500) {
          throw err;
        }

        // Exponential backoff
        if (attempt < retries) {
          const delay = Math.min(1000 * Math.pow(2, attempt), 8000);
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }

    throw lastError || new Error('LLM API 요청이 실패했습니다.');
  }
}

// Singleton
let client = null;

export function getLLMClient() {
  if (!client) {
    client = new LLMClient();
  }
  return client;
}

export function createLLMClient(config) {
  return new LLMClient(config);
}
