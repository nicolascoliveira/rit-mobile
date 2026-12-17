/**
 * api/test/email-smtp.test.js
 *
 * Testes de regressão do cliente SMTP nativo (`sendSmtpTlsMail` em `api/email.js`):
 *  1. Fluxo STARTTLS completo (porta 587): EHLO -> STARTTLS -> EHLO -> AUTH PLAIN -> MAIL FROM -> RCPT TO -> DATA -> MIME + CRLF.CRLF -> QUIT;
 *  2. Preserva quebras de linha CRLF e dot-stuffing no corpo MIME após 354;
 *  3. Proteção contra header/command injection via `subject` e `from`.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { sendSmtpTlsMail } from '../email.js';

function startMockSmtpServer({ authMechanisms = 'PLAIN LOGIN' } = {}) {
  const receivedCommands = [];
  const receivedDataPayloads = [];
  let activeConn = null;

  let resolveQuit;
  const quitPromise = new Promise(r => { resolveQuit = r; });

  const server = net.createServer((socket) => {
    activeConn = socket;
    let buf = '';
    let inData = false;
    let dataBuf = '';

    socket.write('220 smtp.mock.local ESMTP MockSMTP\r\n');

    socket.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      if (inData) {
        dataBuf += text;
        const endIdx = dataBuf.indexOf('\r\n.\r\n');
        if (endIdx !== -1) {
          const payload = dataBuf.slice(0, endIdx);
          const rest = dataBuf.slice(endIdx + 5);
          receivedDataPayloads.push(payload);
          inData = false;
          dataBuf = '';
          socket.write('250 2.0.0 Ok: queued\r\n');
          if (rest) {
            buf += rest;
          }
        }
        return;
      }

      buf += text;
      let nlIdx;
      while ((nlIdx = buf.indexOf('\r\n')) !== -1) {
        const line = buf.slice(0, nlIdx);
        buf = buf.slice(nlIdx + 2);
        receivedCommands.push(line);

        const upper = line.toUpperCase();
        if (upper.startsWith('EHLO ')) {
          socket.write(`250-smtp.mock.local\r\n250-STARTTLS\r\n250 AUTH ${authMechanisms}\r\n`);
        } else if (upper === 'STARTTLS') {
          socket.write('220 Ready to start TLS\r\n');
        } else if (upper.startsWith('AUTH PLAIN ')) {
          socket.write('235 Authentication successful.\r\n');
        } else if (upper === 'AUTH LOGIN') {
          socket.write('334 VXNlcm5hbWU6\r\n');
        } else if (upper.startsWith('MAIL FROM:')) {
          socket.write('250 Ok\r\n');
        } else if (upper.startsWith('RCPT TO:')) {
          socket.write('250 Ok\r\n');
        } else if (upper === 'DATA') {
          inData = true;
          dataBuf = buf;
          buf = '';
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
          const endIdx = dataBuf.indexOf('\r\n.\r\n');
          if (endIdx !== -1) {
            receivedDataPayloads.push(dataBuf.slice(0, endIdx));
            inData = false;
            dataBuf = '';
            socket.write('250 2.0.0 Ok: queued\r\n');
          }
          break;
        } else if (upper === 'QUIT') {
          socket.write('221 Bye\r\n');
          socket.end();
          resolveQuit?.();
        } else {
          socket.write('250 Ok\r\n');
        }
      }
    });
  });

  return {
    receivedCommands,
    receivedDataPayloads,
    waitForQuit: () => Promise.race([quitPromise, new Promise(r => setTimeout(r, 500))]),
    listen: () => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port))),
    close: () => new Promise((resolve) => {
      try { activeConn?.destroy(); } catch { /* ignore */ }
      server.close(() => resolve());
    })
  };
}

function createLoopbackStartTlsInjector() {
  return ({ socket }) => {
    process.nextTick(() => socket.emit('secureConnect'));
    return socket;
  };
}

test('SMTP STARTTLS (587): preserva CRLF, terminador <CRLF>.<CRLF> e dot-stuffing no DATA', async (t) => {
  const smtp = startMockSmtpServer({ authMechanisms: 'PLAIN OCI-RSA-SHA256' });
  const port = await smtp.listen();
  t.after(async () => { await smtp.close(); });

  const res = await sendSmtpTlsMail({
    host: '127.0.0.1',
    port,
    user: 'ocid1.user.test@tenancy',
    pass: 'app-password-test',
    from: 'Rit <noreply@treinerit.com.br>',
    to: 'aluno@example.com',
    subject: 'Seu código Rit: 123456',
    textBody: 'Olá!\n.sozinho na linha\nFim do texto.',
    html: '<html><body><p>Código <b>123456</b></p>\n.linha-ponto</body></html>',
    timeoutMs: 3000,
    useStartTls: true,
    _connectTls: createLoopbackStartTlsInjector()
  });

  assert.equal(res.ok, true);
  assert.equal(res.provider, 'smtp');
  assert.equal(smtp.receivedDataPayloads.length, 1);

  const rawMsg = smtp.receivedDataPayloads[0];
  assert.ok(rawMsg.includes('\r\n'), 'Mensagem MIME deve preservar quebras de linha CRLF');
  assert.match(rawMsg, /^From: Rit <noreply@treinerit\.com\.br>\r\n/m);
  assert.match(rawMsg, /^To: <aluno@example\.com>\r\n/m);
  assert.match(rawMsg, /^Subject: =\?UTF-8\?B\?.*\?=\r\n/m);
  assert.match(rawMsg, /^MIME-Version: 1\.0\r\n/m);
  assert.match(rawMsg, /^Content-Type: multipart\/alternative; boundary="rit_mime_[0-9a-f]+"\r\n/m);
  assert.ok(rawMsg.includes('\r\n..sozinho na linha\r\n'), 'Deve aplicar dot-stuffing no text/plain');
  assert.ok(rawMsg.includes('\r\n..linha-ponto</body>'), 'Deve aplicar dot-stuffing no text/html');

  assert.ok(smtp.receivedCommands.includes('STARTTLS'));
  assert.ok(smtp.receivedCommands.some(c => c.startsWith('AUTH PLAIN ')));
  assert.ok(smtp.receivedCommands.includes('MAIL FROM:<noreply@treinerit.com.br>'));
  assert.ok(smtp.receivedCommands.includes('RCPT TO:<aluno@example.com>'));
  assert.ok(smtp.receivedCommands.includes('DATA'));
  await smtp.waitForQuit();
  assert.ok(smtp.receivedCommands.includes('QUIT'));
});

test('SMTP: sanitiza quebras de linha em subject/from contra command/header injection', async (t) => {
  const smtp = startMockSmtpServer();
  const port = await smtp.listen();
  t.after(async () => { await smtp.close(); });

  const res = await sendSmtpTlsMail({
    host: '127.0.0.1',
    port,
    user: 'noreply@treinerit.com.br',
    pass: 'secret',
    from: 'Rit\r\nBcc: evil@attacker.com <noreply@treinerit.com.br>',
    to: 'aluno@example.com',
    subject: 'Teste\r\nRCPT TO:<evil@attacker.com>',
    textBody: 'Corpo seguro',
    html: '<p>Corpo seguro</p>',
    timeoutMs: 3000,
    useStartTls: true,
    _connectTls: createLoopbackStartTlsInjector()
  });

  assert.equal(res.ok, true);
  assert.equal(
    smtp.receivedCommands.some(c => c.includes('evil@attacker.com')),
    false,
    'Não deve injetar comandos SMTP extras'
  );
  const rawMsg = smtp.receivedDataPayloads[0] || '';
  assert.equal(
    rawMsg.includes('\r\nBcc:'),
    false,
    'Não deve injetar cabeçalho Bcc no payload MIME'
  );
});
