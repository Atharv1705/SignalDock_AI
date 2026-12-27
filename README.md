# AI DevOps Incident Intelligence System

A production-ready RAG-powered incident analysis system using local LLMs via Ollama.

## Prerequisites

- Node.js 18+
- Ollama installed and running (http://localhost:11434)
- Models: `llama3:8b` and `nomic-embed-text`

## Quick Start

### 1. Install Backend Dependencies

```bash
cd backend
npm install
```

### 2. Install Frontend Dependencies

```bash
cd frontend
npm install
```

### 3. Start Ollama

Ensure Ollama is running with required models:

```bash
ollama pull llama3:8b
ollama pull nomic-embed-text
```

### 4. Start Backend

```bash
cd backend
npm start
```

Backend runs on http://localhost:3001

### 5. Start Frontend

```bash
cd frontend
npm run dev
```

Frontend runs on http://localhost:3000

## Features

- **Dashboard**: Overview stats, incident trends, error distribution
- **Log Analyzer**: Paste/logs, get AI-powered root cause analysis
- **Incident Explorer**: Search/filter past incidents with detail modal
- **Simulation Panel**: Test with simulated CPU spike, memory leak, DB failure

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | /api/logs | Store logs |
| POST | /api/analyze | Full RAG analysis pipeline |
| GET | /api/incidents | List incidents |
| GET | /api/incidents/stats | Dashboard statistics |
| GET | /api/health | System health check |

## Environment Variables

Backend (.env):
```
PORT=3001
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_EMBEDDING_MODEL=nomic-embed-text
OLLAMA_LLM_MODEL=llama3:8b
```

Frontend uses `NEXT_PUBLIC_API_URL` for backend URL (default: http://localhost:3001)