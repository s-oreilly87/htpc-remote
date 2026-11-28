// This package is CommonJS. Use require() so Next.js does not try to
// resolve a nonexistent ESM default export when bundling the server runtime.
const { Client } = require("@steveglenner/tplink-smarthome-api");

const client = new Client({
  username: process.env.KASA_USERNAME,
  password: process.env.KASA_PASSWORD,
});

export default client;
