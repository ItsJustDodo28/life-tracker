import { readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';
import { createApi } from './api.js';

const passwordPath = process.env.DB_PASSWORD_FILE || '/run/secrets/mysql-app-password';
const password = readFileSync(passwordPath, 'utf8').trimEnd();
if (!password) throw new Error('The MySQL password file is empty');

const publicKeyPath = process.env.DB_SERVER_PUBLIC_KEY_FILE || '/run/trust/mysql-public.pem';
const serverPublicKey = readFileSync(publicKeyPath, 'utf8');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'life-tracker-db',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'life_tracker_app',
  database: process.env.DB_NAME || 'life_tracker',
  password,
  serverPublicKey,
  dateStrings: true,
  connectTimeout: 5000,
  connectionLimit: 5,
  queueLimit: 20,
});

const server = createApi(pool);
server.listen(3000, '0.0.0.0', () => console.log('Life Tracker API listening on port 3000'));

process.once('SIGTERM', () => {
  server.close(() => {
    pool.end().catch(() => {
      process.exitCode = 1;
    });
  });
});
