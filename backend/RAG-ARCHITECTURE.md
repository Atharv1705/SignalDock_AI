# AI DevOps RAG - Root Cause Analysis System

A multi-source Retrieval-Augmented Generation (RAG) pipeline for DevOps incident analysis.

## Architecture

```
User Log 
→ Embedding Generation 
→ Multi-source Retrieval (Top-K + Domain Filtering) 
→ Context Augmentation 
→ LLM RCA Generation 
→ Structured Output
```

## RAG Components

### 1. Retrieval Layer (Semantic Search Engine)
- **Embedding Model**: `nomic-embed-text` (Ollama)
- **Similarity Metric**: Cosine similarity
- **Top-K**: 3-5 results
- **Domain Filtering**: Database, Network, CPU, Memory, Disk

### 2. Augmentation Layer (Context Injection)
Retrieved incidents are:
- Ranked by similarity score
- Combined into structured context
- Injected into LLM prompt

### 3. Generation Layer (LLM RCA)
- **Model**: `llama3` (Ollama)
- **Output**: Structured JSON (root_cause, solution, confidence, prevention)
- **Instructions**: Prioritize log signal, avoid hallucination

### 4. Multi-Source Knowledge Base
Retrieves from multiple sources:
- `incidents.json` - Historical incidents
- `runbooks.json` - Operational procedures  
- `docs.json` - Documentation
- `github-issues.json` - Issue-resolution pairs

### 5. Retrieval Optimization
- Semantic similarity + Domain filtering
- Threshold-based filtering (0.25)
- Low similarity → fallback to LLM-only

### 6. Robustness & Fallback Logic
- Retrieval fails → LLM-only reasoning
- LLM fails → Best incident solution
- Connection issues → Graceful degradation

## API Usage

```bash
curl -X POST http://localhost:3001/api/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "log": {
      "service": "Database",
      "message": "Database connection timeout after 5000ms"
    }
  }'
```

## Response

```json
{
  "success": true,
  "analysis": {
    "root_cause": "Database connection pool exhausted or database overloaded",
    "solution": "Increase connection pool size, optimize slow queries",
    "confidence": "78%",
    "prevention": "Monitor database connection pool metrics"
  }
}
```

## Files

- `routes/analyze.js` - Analysis endpoint
- `services/retrievalService.js` - Semantic search
- `services/rcaService.js` - LLM RCA generation
- `services/embeddingService.js` - Embedding generation
- `services/knowledgeBaseService.js` - Multi-source knowledge
- `data/incidents.json` - Incident knowledge base