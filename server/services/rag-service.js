/**
 * RAG Service — Embedding + Vector Search + LLM Enhancement
 */

import { getLLMClient } from './llm-service.js';
import { getVectorStore } from './vector-store.js';
import { getDb } from '../config/database.js';

export class RAGService {
  constructor() {
    this.llm = getLLMClient();
    this.store = getVectorStore('rag_documents');
  }

  /**
   * Store document chunks for text-based search
   */
  async embedAndStore(documentId, title, content, userId) {
    const chunks = this._chunkText(content, 1000);

    this.store.addBatch(chunks.map((chunk, chunkIndex) => ({
      embedding: this._textToVector(chunk, 768),
      metadata: { documentId, title, chunkIndex, totalChunks: chunks.length, content: chunk },
    })));

    console.log(`  Stored ${chunks.length} chunks for document "${title}"`);
    return { chunkCount: chunks.length };
  }

  /**
   * Convert text to a simple pseudo-vector (character n-gram hash)
   */
  _textToVector(text, dim) {
    const vec = new Array(dim).fill(0);
    for (let i = 0; i < text.length - 2; i++) {
      const trigram = text.substring(i, i + 3);
      let hash = 0;
      for (let j = 0; j < trigram.length; j++) {
        hash = ((hash << 5) - hash) + trigram.charCodeAt(j);
        hash |= 0;
      }
      vec[Math.abs(hash) % dim] += 1;
    }
    // Normalize
    const max = Math.max(...vec, 1);
    for (let i = 0; i < dim; i++) vec[i] /= max;
    return vec;
  }

  /**
   * Keyword-based search (no embedding API needed)
   */
  // Resolve ownership from the DB so existing vector files also work.
  authorizedVectors(userId) {
    const rows = getDb().prepare('SELECT id FROM rag_documents WHERE user_id = ?').all(userId);
    const ids = new Set(rows.map(row => row.id));
    return this.store.vectors.filter(v => ids.has(v.metadata.documentId));
  }

  search(query, userId, topK, minSimilarity) {
    const embedding = this._textToVector(query, 768);
    return this.store.search(embedding, topK, minSimilarity, this.authorizedVectors(userId));
  }

  _keywordSearch(promptText, topK, userId) {
    if (this.store.count === 0) return [];

    // Extract keywords from prompt (Korean/English words)
    const keywords = this._extractKeywords(promptText);
    if (keywords.length === 0) return [];

    // Score each document by keyword overlap
    const scored = this.authorizedVectors(userId).map(v => {
      const content = (v.metadata.content || '').toLowerCase();
      let score = 0;
      for (const kw of keywords) {
        const count = (content.match(new RegExp(kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')) || []).length;
        score += count;
      }
      // Normalize by content length
      return { ...v, score: content.length > 0 ? score / Math.sqrt(content.length) : 0 };
    });

    return scored
      .filter(v => v.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }

  /**
   * Extract meaningful keywords from text
   */
  _extractKeywords(text) {
    // Extract Korean words (2+ chars) and English words (3+ chars)
    const words = [];
    // Korean: sequences of Hangul
    const korean = text.match(/[가-힣]{2,}/g) || [];
    words.push(...korean);
    // English words
    const english = text.match(/[a-zA-Z]{3,}/g) || [];
    words.push(...english);
    // Remove duplicates and common stopwords
    const stopwords = ['있는', '그리고', '하지만', '경우', '통해', '위해', 'the', 'and', 'for', 'that', 'this', 'with'];
    return [...new Set(words.map(w => w.toLowerCase()))].filter(w => !stopwords.includes(w));
  }

  /**
   * Enhance a prompt using RAG (text-based search, no embeddings needed)
   */
  async enhance(promptText, options = {}) {
    const {
      topK = 5,
      minSimilarity = 0.2,
      maxTokens = 30000,
      model,
    } = options;

    // 1. Text-based keyword search (no embedding API needed)
    const similarDocs = this._keywordSearch(promptText, topK, options.userId);
    console.log(`RAG: Found ${similarDocs.length} similar documents via keyword search`);

    // 2. Build context from similar documents
    const context = this._buildContext(similarDocs);

    // 3. Send to LLM for enhancement
    const messages = [
      {
        role: 'system',
        content: `당신은 프롬프트 엔지니어링 전문가입니다. 주어진 원본 프롬프트와 참고 컨텍스트를 바탕으로 더 나은 프롬프트를 생성하세요.

## 개선 원칙
1. 목표를 더 명확하고 구체적으로 만드세요
2. 필요한 맥락과 배경 정보를 포함하세요
3. 원하는 출력 형식을 명확히 지정하세요
4. 예외 상황에 대한 처리 방법을 포함하세요
5. 참고 컨텍스트의 모범 사례를 반영하세요

## 응답 형식
반드시 아래 JSON 형식으로 응답하세요:
{
  "enhanced_prompt": "개선된 프롬프트 전체 텍스트",
  "change_summary": "변경된 주요 내용 요약 (3-5개 항목, 한국어)",
  "improvements": ["개선 사항 1", "개선 사항 2", ...]
}`,
      },
      {
        role: 'user',
        content: `## 원본 프롬프트
${promptText}

## 참고 컨텍스트 (유사한 모범 사례)
${context}

위 원본 프롬프트를 개선해 주세요.`,
      },
    ];

    const response = await this.llm.chat({
      messages,
      maxTokens,
      model,
      temperature: 0.5,
    });

    // Parse JSON response
    let result;
    try {
      // Extract JSON from response (may be wrapped in markdown)
      const jsonMatch = response.content.match(/\{[\s\S]*\}/);
      result = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
    } catch (err) {
      console.error('Failed to parse RAG enhancement response:', err);
    }

    if (!result || !result.enhanced_prompt) {
      // Fallback: use raw content
      result = {
        enhanced_prompt: response.content,
        change_summary: 'LLM 응답 파싱 실패 — 원본 응답을 그대로 사용합니다.',
        improvements: [],
      };
    }

    return {
      ...result,
      similarDocs: similarDocs.map(d => ({
        title: d.metadata.title,
        score: d.score,
        content: d.metadata.content?.substring(0, 200),
      })),
      tokenUsage: response.usage,
    };
  }

  /**
   * Split text into chunks
   */
  _chunkText(text, chunkSize) {
    const paragraphs = text.split(/\n\n+/);
    const chunks = [];
    let currentChunk = '';

    for (const para of paragraphs) {
      if (currentChunk.length + para.length > chunkSize && currentChunk.length > 0) {
        chunks.push(currentChunk.trim());
        currentChunk = para;
      } else {
        currentChunk += (currentChunk ? '\n\n' : '') + para;
      }
    }

    if (currentChunk.trim()) {
      chunks.push(currentChunk.trim());
    }

    return chunks.length > 0 ? chunks : [text];
  }

  /**
   * Build context string from similar documents
   */
  _buildContext(similarDocs) {
    if (similarDocs.length === 0) return '연관된 컨텍스트가 없습니다.';

    return similarDocs
      .map((doc, i) => {
        const title = doc.metadata.title || '문서';
        const score = (doc.score * 100).toFixed(1);
        return `### [${i + 1}] ${title} (유사도: ${score}%)
${doc.metadata.content || ''}`;
      })
      .join('\n\n---\n\n');
  }
}

// Singleton
let service = null;

export function getRAGService() {
  if (!service) {
    service = new RAGService();
  }
  return service;
}
