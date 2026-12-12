// Adds the COM search worker as a second bundle next to dist/main.js, so
// ComSearchService can start it with new Worker('<dist>/com-search.worker.js').
module.exports = (options) => ({
  ...options,
  entry: {
    main: options.entry,
    'com-search.worker': './src/services/com-search/com-search.worker.ts',
  },
  output: { ...options.output, filename: '[name].js' },
});
