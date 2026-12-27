const fs = require('fs');
const path = require('path');

const rootDataDir = path.join(__dirname, '..', 'data');
const processedDataDir = path.join(rootDataDir, 'processed');

const DATA_FILES = [
  'incidents.json',
  'logs.json',
  'alerts.json',
  'runbooks.json',
  'docs.json',
  'github-issues.json'
];

async function consolidate() {
  console.log('[consolidate] Starting data consolidation...\n');
  
  let consolidatedCount = 0;
  let removedCount = 0;
  
  for (const file of DATA_FILES) {
    const rootPath = path.join(rootDataDir, file);
    const processedPath = path.join(processedDataDir, file);
    
    if (fs.existsSync(rootPath) && fs.existsSync(processedPath)) {
      const rootData = JSON.parse(fs.readFileSync(rootPath, 'utf8'));
      const processedData = JSON.parse(fs.readFileSync(processedPath, 'utf8'));
      
      if (rootData.length > processedData.length) {
        fs.copyFileSync(rootPath, processedPath);
        console.log(`[consolidate] ${file}: ${processedData.length} -> ${rootData.length} (upgraded)`);
        consolidatedCount++;
      } else {
        fs.unlinkSync(rootPath);
        console.log(`[consolidate] ${file}: removed duplicate (using processed/)`);
        removedCount++;
      }
    } else if (fs.existsSync(rootPath) && !fs.existsSync(processedPath)) {
      fs.mkdirSync(processedDataDir, { recursive: true });
      fs.copyFileSync(rootPath, processedPath);
      fs.unlinkSync(rootPath);
      console.log(`[consolidate] ${file}: moved to processed/`);
      consolidatedCount++;
    }
  }
  
  console.log(`\n[consolidate] Complete: ${consolidatedCount} consolidated, ${removedCount} removed`);
}

if (require.main === module) {
  consolidate().catch(console.error);
}

module.exports = { consolidate };