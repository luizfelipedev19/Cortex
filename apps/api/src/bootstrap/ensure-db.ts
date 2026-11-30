import sql from 'mssql';
import { loadConfig } from '../config.js';

const config = loadConfig();

const pool = await sql.connect({
  server: config.DB_HOST,
  port: config.DB_PORT,
  database: 'master',
  user: config.DB_USER,
  password: config.DB_PASSWORD,
  options: { encrypt: true, trustServerCertificate: config.DB_TRUST_SERVER_CERT },
});

try {
  // Nome vem como parâmetro no IF; o identificador no CREATE precisa ser interpolado, então é escapado com QUOTENAME.
  await pool
    .request()
    .input('name', sql.NVarChar(128), config.DB_NAME)
    .query(
      `IF DB_ID(@name) IS NULL BEGIN
         DECLARE @stmt NVARCHAR(400) = N'CREATE DATABASE ' + QUOTENAME(@name);
         EXEC sp_executesql @stmt;
       END`,
    );
  console.log(`banco "${config.DB_NAME}" pronto`);
} finally {
  await pool.close();
}
