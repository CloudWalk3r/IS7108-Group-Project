const JsonStore = require('../../shared/jsonStore');

// One data file for the API; each feature creates and seeds its own collections.
module.exports = new JsonStore('quickbite.json', {});
