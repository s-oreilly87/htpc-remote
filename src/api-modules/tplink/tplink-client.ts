// The package is CommonJS; require() avoids Next.js default-export interop issues.
const { Client } = require("@steveglenner/tplink-smarthome-api");

const client = new Client({
  username: process.env.KASA_USERNAME,
  password: process.env.KASA_PASSWORD,
});

export default client;
