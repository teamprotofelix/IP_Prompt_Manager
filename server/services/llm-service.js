/**
 * LLM Service — DeepSeek API client
 * Adapted from AI댕댕이 api.js pattern
 */

const DEFAULT_CONFIG = {
  baseUrl: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
  apiKey: process.env.DEEPSEEK_API_KEY || '',
  defaultModel: 'deepseek-v4-pro',
  defaultMaxTokens: 30000,
  defaultTemperature: 0.7,
  requestTimeout: 60000,
  maxRetries: 3,
};

export class LLMClient {
  constructor(config = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Send a chat completion request
   */
  async chat({ messages, model, maxTokens, temperature, timeout, maxRetries }) {
    const url = `${this.config.baseUrl}/chat/completions`;
    const body = {
      model: model || this.config.defaultModel,
      messages,
      max_tokens: maxTokens || this.config.defaultMaxTokens,
      temperature: temperature !== undefined ? temperature : this.config.defaultTemperature,
      stream: false,
    };

    const controller = new AbortController();
    const timeoutMs = timeout || this.config.requestTimeout;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    const retries = maxRetries !== undefined ? maxRetries : this.config.maxRetries;
    let lastError = null;

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.config.apiKey}`,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
          const errBody = await response.text().catch(() => '');
          const error = new Error(`LLM API error (${response.status}): ${errBody}`);
          error.status = response.status;

          // Don't retry 4xx errors (client errors)
          if (response.status >= 400 && response.status < 500) {
            throw error;
          }
          throw error;
        }

        const data = await response.json();

        if (!data.choices || !data.choices[0] || !data.choices[0].message) {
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
        clearTimeout(timeoutId);
        lastError = err;

        // Don't retry on abort or client errors
        if (err.name === 'AbortError') {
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

  /**
   * Get embeddings for text
   */
  async embed(texts) {
    if (!Array.isArray(texts)) texts = [texts];

    const url = `${this.config.baseUrl}/embeddings`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model: 'deepseek-embed',
        input: texts,
      }),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new Error(`Embedding API error (${response.status}): ${errBody}`);
    }

    const data = await response.json();
    return data.data.map(d => d.embedding);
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
