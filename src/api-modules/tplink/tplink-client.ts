import tplink from "@steveglenner/tplink-smarthome-api";

const { Client } = tplink;

const client = new Client({
  username: process.env.KASA_USERNAME,
  password: process.env.KASA_PASSWORD,
});

export default client;
