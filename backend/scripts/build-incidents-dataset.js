const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { randomUUID } = require('crypto');

const DEFAULT_INPUT_PATH = process.argv[2] || path.join(__dirname, '..', 'data', 'raw', 'HDFS_2k.log_structured.csv');
const DEFAULT_OUTPUT_PATH = path.join(__dirname, '..', 'data', 'processed', 'incidents.json');
const DEFAULT_LIMIT = normalizeLimit(process.argv[3]) || 750;

async function parseCSV(filePath) {
  const rows = [];
  const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
  const rl = readline.createInterface({
    input: stream,
    crlfDelay: Infinity,
  });

  let headers = null;
  let lineNumber = 0;

  for await (const line of rl) {
    lineNumber += 1;

    if (!line.trim()) {
      continue;
    }

    const values = parseCSVLine(line);

    if (!headers) {
      headers = values;
      continue;
    }

    if (values.length !== headers.length) {
      console.warn(`[warn] Skipping malformed CSV row at line ${lineNumber}`);
      continue;
    }

    const row = headers.reduce((acc, header, index) => {
      acc[header] = values[index];
      return acc;
    }, {});

    rows.push(row);

    if (rows.length % 250 === 0) {
      console.log(`[parse] Parsed ${rows.length} rows`);
    }
  }

  return rows;
}

function parseCSVLine(line) {
  const values = [];
  let current = '';
  let insideQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    const next = line[i + 1];

    if (char === '"') {
      if (insideQuotes && next === '"') {
        current += '"';
        i += 1;
      } else {
        insideQuotes = !insideQuotes;
      }
      continue;
    }

    if (char === ',' && !insideQuotes) {
      values.push(current);
      current = '';
      continue;
    }

    current += char;
  }

  values.push(current);
  return values.map((value) => value.trim());
}

function generateCause(content) {
  const lowerContent = (content || '').toLowerCase();

  if (lowerContent.includes('timeout')) {
    return randomChoice([
      'High load or slow response',
      'Request saturation causing delayed response times',
      'Performance bottleneck under elevated traffic',
    ]);
  }

  if (lowerContent.includes('connection')) {
    return randomChoice([
      'Network or service connectivity issue',
      'Inter-service communication failure',
      'Transient connectivity problem between cluster nodes',
    ]);
  }

  if (lowerContent.includes('disk')) {
    return randomChoice([
      'Disk failure or storage issue',
      'Storage subsystem degradation',
      'Disk pressure impacting HDFS node operations',
    ]);
  }

  return randomChoice([
    'Unknown system issue',
    'Unexpected HDFS runtime condition',
    'Unclassified infrastructure anomaly',
  ]);
}

function generateSolution(cause) {
  const lowerCause = (cause || '').toLowerCase();

  if (lowerCause.includes('load') || lowerCause.includes('response') || lowerCause.includes('performance')) {
    return randomChoice([
      'Scale system or optimize performance',
      'Tune resource allocation and reduce request latency',
      'Review hot paths and increase available capacity',
    ]);
  }

  if (lowerCause.includes('connectivity') || lowerCause.includes('communication') || lowerCause.includes('network')) {
    return randomChoice([
      'Check network and restart service',
      'Verify cluster networking and restart impacted nodes',
      'Inspect service discovery, then restore connectivity',
    ]);
  }

  if (lowerCause.includes('disk') || lowerCause.includes('storage')) {
    return randomChoice([
      'Check disk health and replace if needed',
      'Inspect storage volumes and rebalance affected blocks',
      'Repair or replace degraded disks after validating HDFS health',
    ]);
  }

  return randomChoice([
    'Check logs and restart service',
    'Inspect the node state and recover the affected process',
    'Review recent changes and restart the impacted HDFS component',
  ]);
}

function generateSeverity(content) {
  const upperContent = (content || '').toUpperCase();

  if (upperContent.includes('ERROR')) {
    return 'high';
  }

  if (upperContent.includes('WARN')) {
    return 'medium';
  }

  return 'low';
}

function generateTags(content, eventTemplate) {
  const source = `${content || ''} ${eventTemplate || ''}`.toLowerCase();
  const tags = new Set();

  const tagMatchers = [
    { tag: 'network', keywords: ['network', 'connection', 'socket', 'dns', 'host'] },
    { tag: 'database', keywords: ['database', 'db', 'sql', 'query'] },
    { tag: 'disk', keywords: ['disk', 'storage', 'volume', 'io', 'block'] },
    { tag: 'performance', keywords: ['timeout', 'latency', 'slow', 'performance', 'cpu', 'memory'] },
    { tag: 'hdfs', keywords: ['hdfs', 'datanode', 'namenode', 'dfs'] },
    { tag: 'replication', keywords: ['replica', 'replication', 'block'] },
    { tag: 'resource', keywords: ['memory', 'cpu', 'heap', 'resource'] },
  ];

  tagMatchers.forEach(({ tag, keywords }) => {
    if (keywords.some((keyword) => source.includes(keyword))) {
      tags.add(tag);
    }
  });

  if (tags.size === 0) {
    tags.add('system');
  }

  return Array.from(tags);
}

function transformRow(row) {
  const error = row.EventTemplate || '';
  const context = row.Content || '';
  const cause = generateCause(context);
  const solution = generateSolution(cause);
  const severity = generateSeverity(context);
  const tags = generateTags(context, error);
  const level = severity === 'high' ? 'error' : severity === 'medium' ? 'warning' : 'info';
  const confidence = severity === 'high' ? '82%' : severity === 'medium' ? '68%' : '54%';

  return {
    id: randomUUID(),
    source_line_id: row.LineId || null,
    source_event_id: row.EventId || null,
    error,
    text: `${error} ${context}`.trim(),
    service: 'HDFS',
    context,
    cause,
    root_cause: cause,
    solution,
    prevention: 'Monitor HDFS node health, replication status, and block transfer patterns.',
    severity,
    level,
    confidence,
    source: 'hdfs',
    related_ids: [],
    metadata: {
      event_id: row.EventId || null,
      line_id: row.LineId || null,
    },
    feedback: {
      helpful: 0,
      notHelpful: 0,
    },
    tags,
    created_at: new Date().toISOString(),
    timestamp: new Date().toISOString(),
  };
}

function dedupeByEventTemplate(entries) {
  const unique = new Map();

  entries.forEach((entry) => {
    if (!entry.error) {
      return;
    }

    if (!unique.has(entry.error)) {
      unique.set(entry.error, entry);
    }
  });

  return Array.from(unique.values());
}

function shuffle(entries) {
  const shuffled = [...entries];

  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  return shuffled;
}

async function ensureDirectory(filePath) {
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
}

async function writeJSON(filePath, data) {
  await ensureDirectory(filePath);
  await fs.promises.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function normalizeLimit(input) {
  const parsed = parseInt(input, 10);
  if (Number.isNaN(parsed)) {
    return null;
  }

  return Math.min(Math.max(parsed, 500), 1000);
}

function randomChoice(options) {
  return options[Math.floor(Math.random() * options.length)];
}

async function main() {
  const inputPath = DEFAULT_INPUT_PATH;
  const outputPath = DEFAULT_OUTPUT_PATH;
  const limit = DEFAULT_LIMIT;

  console.log(`[start] Building incidents dataset from: ${inputPath}`);
  console.log(`[config] Output: ${outputPath}`);
  console.log(`[config] Limit: ${limit}`);

  if (!fs.existsSync(inputPath)) {
    throw new Error(`Input CSV not found: ${inputPath}`);
  }

  const rows = await parseCSV(inputPath);
  console.log(`[parse] Completed parsing ${rows.length} rows`);

  const transformed = rows.map(transformRow);
  console.log(`[transform] Created ${transformed.length} incident candidates`);

  const uniqueEntries = dedupeByEventTemplate(transformed);
  console.log(`[dedupe] Reduced to ${uniqueEntries.length} unique entries by EventTemplate`);

  const shuffledEntries = shuffle(uniqueEntries);
  const limitedEntries = shuffledEntries.slice(0, Math.min(limit, shuffledEntries.length));

  await writeJSON(outputPath, limitedEntries);
  console.log(`[done] Saved ${limitedEntries.length} incidents to ${outputPath}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error('[error] Failed to build incidents dataset');
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  parseCSV,
  generateCause,
  generateSolution,
  generateTags,
  generateSeverity,
  transformRow,
  dedupeByEventTemplate,
  shuffle,
  main,
};
