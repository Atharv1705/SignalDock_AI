const { getKnowledgeCollections } = require('./storageService');

function buildKnowledgeText(item) {
  return [
    item.title || item.error || '',
    item.summary || '',
    item.content || item.context || '',
    item.steps ? item.steps.join(' ') : '',
    item.tags ? item.tags.join(' ') : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function normalizeKnowledgeSource(item, collection) {
  return {
    id: item.id,
    text: buildKnowledgeText(item),
    collection: collection.name,
    collection_label: collection.label,
    source: collection.name === 'githubIssues' ? 'github' : collection.name.slice(0, -1),
    title: item.title || item.error || 'Untitled knowledge entry',
    content: item.content || item.context || item.summary || '',
    tags: item.tags || [],
    embedding: item.embedding || null,
    metadata: {
      url: item.url || null,
      service: item.service || null,
      severity: item.severity || null,
      source_label: collection.label,
    },
  };
}

function getKnowledgeEntries() {
  return getKnowledgeCollections().flatMap((collection) =>
    collection.items.map((item) => normalizeKnowledgeSource(item, collection))
  );
}

module.exports = {
  buildKnowledgeText,
  getKnowledgeEntries,
};
