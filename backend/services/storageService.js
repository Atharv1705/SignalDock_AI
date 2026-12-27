const fs = require('fs');
const path = require('path');
const { info, warn, error: logError } = require('../utils/logger');

const rootDataDir = path.join(__dirname, '../data');
const processedDataDir = path.join(rootDataDir, 'processed');

const DATA_FILES = {
  incidents: 'incidents.json',
  logs: 'logs.json',
  alerts: 'alerts.json',
  runbooks: 'runbooks.json',
  docs: 'docs.json',
  githubIssues: 'github-issues.json',
  vectorStore: 'vectorStore.json',
};

const LEGACY_FILE_MAP = {
  incidents: path.join(rootDataDir, 'incidents.json'),
  logs: path.join(rootDataDir, 'logs.json'),
  alerts: path.join(rootDataDir, 'alerts.json'),
  runbooks: path.join(rootDataDir, 'runbooks.json'),
  docs: path.join(rootDataDir, 'docs.json'),
  githubIssues: path.join(rootDataDir, 'github-issues.json'),
  vectorStore: path.join(rootDataDir, 'vectorStore.json'),
};

const state = {
  incidents: [],
  logs: [],
  alerts: [],
  runbooks: [],
  docs: [],
  githubIssues: [],
  vectorStore: [],
};

function ensureDataDirectories() {
  if (!fs.existsSync(rootDataDir)) {
    fs.mkdirSync(rootDataDir, { recursive: true });
  }

  if (!fs.existsSync(processedDataDir)) {
    fs.mkdirSync(processedDataDir, { recursive: true });
  }
}

function getProcessedPath(file) {
  return path.join(processedDataDir, file);
}

function readJSONByCollection(collectionName) {
  const fileName = DATA_FILES[collectionName];
  const processedPath = getProcessedPath(fileName);
  const legacyPath = LEGACY_FILE_MAP[collectionName];

  let filePath = null;

  if (fs.existsSync(processedPath)) {
    filePath = processedPath;
  } else if (fs.existsSync(legacyPath)) {
    filePath = legacyPath;
    warn(`Using legacy path for ${collectionName}, consider consolidating to processed/`, { collectionName });
  }

  if (!filePath || !fs.existsSync(filePath)) {
    info(`No data found for ${collectionName}`, { collectionName });
    return [];
  }

  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    info(`Loaded data collection`, { collectionName, count: data.length || 0 });
    return data;
  } catch (error) {
    logError('Failed to parse collection', { collectionName, error: error.message });
    return [];
  }
}

function writeJSON(collectionName, data) {
  ensureDataDirectories();
  fs.writeFileSync(getProcessedPath(DATA_FILES[collectionName]), JSON.stringify(data, null, 2));
}

function loadDataStore() {
  ensureDataDirectories();

  state.incidents = readJSONByCollection('incidents');
  state.logs = readJSONByCollection('logs');
  state.alerts = readJSONByCollection('alerts');
  state.runbooks = readJSONByCollection('runbooks');
  state.docs = readJSONByCollection('docs');
  state.githubIssues = readJSONByCollection('githubIssues');
  state.vectorStore = readJSONByCollection('vectorStore');

  return getStoreSnapshot();
}

function getStoreSnapshot() {
  return {
    incidents: state.incidents,
    logs: state.logs,
    alerts: state.alerts,
    runbooks: state.runbooks,
    docs: state.docs,
    githubIssues: state.githubIssues,
    vectorStore: state.vectorStore,
  };
}

function persistCollection(collectionName) {
  if (!(collectionName in DATA_FILES)) {
    throw new Error(`Unknown collection: ${collectionName}`);
  }

  writeJSON(collectionName, state[collectionName]);
}

function getIncidents() {
  return state.incidents;
}

function replaceIncidents(incidents) {
  state.incidents = incidents;
  persistCollection('incidents');
  return state.incidents;
}

function saveIncident(incident) {
  state.incidents.push(incident);
  persistCollection('incidents');
  return incident;
}

function getLogs() {
  return state.logs;
}

function replaceLogs(logs) {
  state.logs = logs;
  persistCollection('logs');
  return state.logs;
}

function saveLog(log) {
  state.logs.push(log);
  persistCollection('logs');
  return log;
}

function saveLogs(logs) {
  state.logs.push(...logs);
  persistCollection('logs');
  return logs;
}

function saveAlert(alert) {
  state.alerts.push(alert);
  persistCollection('alerts');
  return alert;
}

function getAlerts() {
  return state.alerts;
}

function updateIncident(id, updates) {
  const index = state.incidents.findIndex((incident) => incident.id === id);
  if (index === -1) {
    return null;
  }

  state.incidents[index] = { ...state.incidents[index], ...updates };
  persistCollection('incidents');
  return state.incidents[index];
}

function saveFeedback(incidentId, helpful) {
  const incident = state.incidents.find((item) => item.id === incidentId);
  if (!incident) {
    return false;
  }

  const currentFeedback = incident.feedback || { helpful: 0, notHelpful: 0 };
  const nextFeedback = {
    helpful: currentFeedback.helpful || 0,
    notHelpful: currentFeedback.notHelpful || 0,
  };

  if (helpful) {
    nextFeedback.helpful += 1;
  } else {
    nextFeedback.notHelpful += 1;
  }

  updateIncident(incidentId, { feedback: nextFeedback });
  return true;
}

function getKnowledgeCollections() {
  return [
    { name: 'runbooks', label: 'Runbooks', items: state.runbooks },
    { name: 'docs', label: 'Documentation', items: state.docs },
    { name: 'githubIssues', label: 'GitHub Issues', items: state.githubIssues },
  ];
}

function replaceKnowledgeCollection(collectionName, items) {
  if (!['runbooks', 'docs', 'githubIssues'].includes(collectionName)) {
    throw new Error(`Unknown knowledge collection: ${collectionName}`);
  }

  state[collectionName] = items;
  persistCollection(collectionName);
  return state[collectionName];
}

function replaceVectorStore(entries) {
  state.vectorStore = entries;
  persistCollection('vectorStore');
  return state.vectorStore;
}

function getVectorStore() {
  return state.vectorStore;
}

function getCollectionStats() {
  return {
    incidents: state.incidents.length,
    logs: state.logs.length,
    alerts: state.alerts.length,
    runbooks: state.runbooks.length,
    docs: state.docs.length,
    githubIssues: state.githubIssues.length,
    vectorStore: state.vectorStore.length,
  };
}

module.exports = {
  rootDataDir,
  processedDataDir,
  loadDataStore,
  getStoreSnapshot,
  getIncidents,
  replaceIncidents,
  saveIncident,
  getLogs,
  replaceLogs,
  saveLog,
  saveLogs,
  getAlerts,
  saveAlert,
  updateIncident,
  saveFeedback,
  getKnowledgeCollections,
  replaceKnowledgeCollection,
  replaceVectorStore,
  getVectorStore,
  getCollectionStats,
};
