const { main } = require('./build-incidents-dataset');

if (require.main === module) {
  main().catch((error) => {
    console.error('[error] HDFS conversion failed');
    console.error(error.message);
    process.exitCode = 1;
  });
}
