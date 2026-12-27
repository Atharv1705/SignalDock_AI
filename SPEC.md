# AI DevOps Incident Intelligence System - Specification

## Project Overview
- **Project Name**: AI DevOps Incident Intelligence System
- **Type**: Full-stack web application (RAG-based)
- **Core Functionality**: Ingest logs/alerts, retrieve similar past incidents using embeddings, generate root cause analysis, suggested fixes, confidence scores, and prevention recommendations using local LLMs via Ollama
- **Target Users**: DevOps engineers, SREs, platform teams

## Tech Stack

### Backend
- Node.js + Express.js
- Ollama API (LLM + embeddings)
- JSON file storage (modular for future DB)

### Frontend
- Next.js 14 (App Router)
- Tailwind CSS
- ShadCN UI components
- Recharts (visualization)
- Framer Motion (animations)

---

## Backend Architecture

### API Endpoints

#### POST /api/logs
- **Purpose**: Store incoming logs
- **Request Body**: `{ "service": string, "level": string, "message": string, "timestamp": string, "metadata": object }`
- **Response**: `{ "success": true, "id": string }`

#### POST /api/analyze
- **Purpose**: Full RAG pipeline
- **Request Body**: `{ "log": object }`
- **Pipeline**:
  1. Process log
  2. Generate embedding (Ollama /api/embeddings)
  3. Retrieve similar incidents (cosine similarity)
  4. Generate RCA using Ollama LLM
- **Response**: `{ "root_cause": string, "solution": string, "confidence": string, "similar_incidents": array, "prevention": string }`

#### GET /api/incidents
- **Purpose**: Return stored incidents
- **Response**: `{ "incidents": array }`

#### GET /api/health
- **Purpose**: Health check
- **Response**: `{ "status": "ok", "ollama": boolean }`

### Services

1. **logProcessor.js** - Parse and normalize incoming logs
2. **embeddingService.js** - Generate embeddings via Ollama
3. **retrievalService.js** - Cosine similarity search
4. **rcaService.js** - Generate RCA using Ollama LLM

### Ollama Configuration
- Embedding Model: `nomic-embed-text`
- LLM Model: `llama3:8b`
- Base URL: `http://localhost:11434`

### Data Storage
- Location: `backend/data/`
- Files: `incidents.json`, `logs.json`

---

## Frontend Architecture

### Pages

#### 1. Dashboard (/)
- Overview cards (3):
  - Total incidents count
  - Critical alerts count
  - Average confidence score
- Charts:
  - Incident trends (line chart - 7 days)
  - Error distribution (bar chart by service)
- Recent incidents table (last 5)

#### 2. Log Analyzer (/analyze)
- Input form:
  - Textarea for log JSON
  - File upload button
- "Analyze" button with loading state
- Output panel:
  - Root Cause (red highlight)
  - Suggested Fix (green highlight)
  - Confidence (progress bar 0-100%)
  - Prevention Tips
  - Similar Incidents (expandable cards)

#### 3. Incident Explorer (/incidents)
- Search bar
- Filter dropdowns: Service, Severity
- Incident list (cards)
- Detail modal on click

#### 4. Real-time Simulation (/simulate)
- Simulate buttons:
  - CPU Spike
  - Memory Leak
  - DB Failure
- Live event stream display
- Mock streaming animation

### UI/UX Requirements

- Dark mode default (toggle available)
- Card shadows: `shadow-xl`
- Border radius: `rounded-2xl`
- Framer Motion animations:
  - Page transitions (fade + slide)
  - Card hover effects
  - Loading skeletons
- Responsive breakpoints:
  - Mobile: < 640px
  - Tablet: 640px - 1024px
  - Desktop: > 1024px

### Components

1. **StatCard** - Display metrics with icon
2. **IncidentTable** - Sortable table
3. **AnalysisResult** - RCA output display
4. **ConfidenceBar** - Visual confidence indicator
5. **SimilarIncidentCard** - Expandable incident card
6. **LogInput** - Log input form
7. **SimulationPanel** - Real-time simulation controls
8. **FilterBar** - Search and filter controls
9. **Toast** - Notifications

### Advanced Features

1. **Feedback System**: "Was this analysis helpful?" Yes/No buttons
2. **History Tracking**: Recent analyses stored in localStorage
3. **Export**: Download analysis as JSON
4. **Keyword Highlighting**: Error keywords highlighted in logs
5. **Error Boundaries**: React error boundaries for graceful failures

---

## Acceptance Criteria

### Backend
- [ ] All API endpoints return proper JSON responses
- [ ] Ollama integration works for embeddings and generation
- [ ] Cosine similarity retrieval returns relevant incidents
- [ ] Error handling middleware catches and returns errors
- [ ] Environment variables properly configured

### Frontend
- [ ] Dashboard displays all 3 stat cards and charts
- [ ] Log analyzer processes input and displays results
- [ ] Incident explorer filters and displays incidents
- [ ] Simulation panel shows live updates
- [ ] All pages responsive and animated
- [ ] Dark mode toggle works

### Integration
- [ ] Frontend successfully calls backend APIs
- [ ] Loading states display during API calls
- [ ] Error states handle backend failures
- [ ] Real-time updates work in simulation panel