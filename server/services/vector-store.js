/**
 * Vector Store — 768-dimension vector storage with cosine similarity search
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VECTORS_DIR = path.join(__dirname, '..', 'data', 'vectors');

export class VectorStore {
  constructor(name = 'default') {
    this.name = name;
    this.filePath = path.join(VECTORS_DIR, `v_${name}.json`);
    this.vectors = [];
    this._load();
  }

  _ensureDir() {
    if (!fs.existsSync(VECTORS_DIR)) {
      fs.mkdirSync(VECTORS_DIR, { recursive: true });
    }
  }

  _load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        this.vectors = JSON.parse(raw);
      }
    } catch (err) {
      console.warn(`VectorStore [${this.name}]: Failed to load, starting fresh.`);
      this.vectors = [];
    }
  }

  _save() {
    try {
      this._ensureDir();
      fs.writeFileSync(this.filePath, JSON.stringify(this.vectors), 'utf-8');
    } catch (err) {
      console.error(`VectorStore [${this.name}]: Failed to save.`, err);
    }
  }

  /**
   * Add a single vector with metadata
   * @param {number[]} embedding
   * @param {object} metadata
   */
  add(embedding, metadata = {}) {
    this.vectors.push({
      id: metadata.id || `v_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      embedding,
      metadata,
      timestamp: new Date().toISOString(),
    });
    this._save();
    return this.vectors[this.vectors.length - 1];
  }

  /**
   * Add multiple vectors at once
   */
  addBatch(items) {
    for (const item of items) {
      this.vectors.push({
        id: item.id || `v_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
        embedding: item.embedding,
        metadata: item.metadata || {},
        timestamp: new Date().toISOString(),
      });
    }
    this._save();
  }

  /**
   * Cosine similarity between two vectors
   */
  cosineSimilarity(a, b) {
    if (!a || !b || a.length !== b.length) return 0;
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }
    if (normA === 0 || normB === 0) return 0;
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  }

  /**
   * Search by embedding vector
   * @param {number[]} queryEmbedding
   * @param {number} topK - Number of results to return
   * @param {number} minSimilarity - Minimum similarity threshold
   */
  search(queryEmbedding, topK = 5, minSimilarity = 0.48, vectors = this.vectors) {
    const scored = vectors
      .map(v => ({
        ...v,
        score: this.cosineSimilarity(queryEmbedding, v.embedding),
      }))
      .filter(v => v.score >= minSimilarity)
      .sort((a, b) => b.score - a.score);

    return scored.slice(0, topK);
  }

  /**
   * Delete a vector by id
   */
  delete(id) {
    const before = this.vectors.length;
    this.vectors = this.vectors.filter(v => v.id !== id);
    if (this.vectors.length < before) {
      this._save();
      return true;
    }
    return false;
  }

  /**
   * Clear all vectors
   */
  clear() {
    this.vectors = [];
    this._save();
  }

  /**
   * Get count
   */
  get count() {
    return this.vectors.length;
  }

  /**
   * Get chunk count from metadata
   */
  get chunkCount() {
    return this.vectors.reduce((sum, v) => sum + (v.metadata.chunk_index !== undefined ? 1 : 0), 0);
  }
}

// Named stores
const stores = {};

export function getVectorStore(name = 'default') {
  if (!stores[name]) {
    stores[name] = new VectorStore(name);
  }
  return stores[name];
}
