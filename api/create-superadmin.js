#!/usr/bin/env node
/**
 * api/create-superadmin.js
 *
 * Utilitário de Linha de Comando para Criar ou Redefinir o Super Administrador da Rit em Produção.
 *
 * Uso seguro (recomendado):
 *   RIT_SUPERADMIN_PASSWORD="MinhaSenhaForte2026!" node api/create-superadmin.js "admin@rit.com.br" "Diretoria Rit"
 *   ou via stdin:
 *   printf '%s' "MinhaSenhaForte2026!" | node api/create-superadmin.js "admin@rit.com.br" "Diretoria Rit"
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { getSqliteInstance, loadCoreDbFromSqlite, runInTransaction, upsertUserSqlite } from './sqlite.js';
import { hashPassword, normalizeEmail, passwordProblem } from './password.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(__dirname, '../data');

const args = process.argv.slice(2);
const emailInput = args[0];
let passwordInput = process.env.RIT_SUPERADMIN_PASSWORD || '';
let nameInput = args[1] || 'Administrador Geral';

if (!passwordInput && !process.stdin.isTTY) {
  try {
    passwordInput = fs.readFileSync(0, 'utf8').replace(/\r?\n$/, '');
  } catch { /* ignore */ }
}
if (!passwordInput && args[1]) {
  console.warn('⚠️ Aviso de segurança: passar a senha via argumento de linha de comando expõe o valor em /proc/<pid>/cmdline. Prefira RIT_SUPERADMIN_PASSWORD ou stdin.');
  passwordInput = args[1];
  nameInput = args[2] || 'Administrador Geral';
}

if (!emailInput || !passwordInput) {
  console.log(`
Uso seguro (recomendado):
  RIT_SUPERADMIN_PASSWORD="MinhaSenhaForte2026!" node create-superadmin.js "admin@rit.com.br" "Admin Geral"
  ou via stdin:
  printf '%s' "MinhaSenhaForte2026!" | node create-superadmin.js "admin@rit.com.br" "Admin Geral"
`);
  process.exit(1);
}

const normEmail = normalizeEmail(emailInput);
if (!normEmail || !normEmail.includes('@')) {
  console.error('Erro: E-mail inválido.');
  process.exit(1);
}

const pwProblem = passwordProblem(passwordInput, nameInput);
if (pwProblem) {
  console.error(`Erro: A senha não atende à política de segurança (${pwProblem}). Use pelo menos 10 caracteres e evite senhas comuns ou iguais ao nome.`);
  process.exit(1);
}

async function main() {
  const inst = getSqliteInstance(dataDir);
  const db = loadCoreDbFromSqlite(dataDir);
  db.users = Array.isArray(db.users) ? db.users : [];

  let user = db.users.find(u => (u.email && normalizeEmail(u.email) === normEmail) || u.saasRole === 'superadmin');
  const nowIso = new Date().toISOString();
  const hash = await hashPassword(passwordInput);

  runInTransaction(inst, () => {
    if (user) {
      user.email = normEmail;
      user.name = nameInput || user.name || 'Administrador Geral';
      user.saasRole = 'superadmin';
      user.role = 'admin';
      user.admin = true;
      user.owner = true;
      user.disabled = false;
      user.pw = { h: hash, set: nowIso };
      user.sv = (user.sv || 0) + 1;
      upsertUserSqlite(dataDir, user, null);
      console.log(`✔ Super Administrador existente atualizado com sucesso: ${normEmail}`);
    } else {
      user = {
        id: 'u_' + crypto.randomBytes(6).toString('hex'),
        name: nameInput,
        email: normEmail,
        saasRole: 'superadmin',
        role: 'admin',
        admin: true,
        owner: true,
        created: nowIso,
        pw: { h: hash, set: nowIso },
        sv: 1
      };
      upsertUserSqlite(dataDir, user, null);
      console.log(`✔ Novo Super Administrador criado com sucesso: ${normEmail} (ID: ${user.id})`);
    }
  });

  console.log(`✔ Dados gravados atomicamente no banco SQLite WAL em: ${dataDir}`);
  console.log(`⚠️ Se o serviço "api" estiver em execução, reinicie-o (ex.: docker compose restart api) para recarregar o usuário em memória.`);
  console.log(`Agora você pode fazer login no Portal Administrativo com este e-mail e senha.`);
}

main().catch(err => {
  console.error('Falha ao criar superadmin:', err.message);
  process.exit(1);
});
