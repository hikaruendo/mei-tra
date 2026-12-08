import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { encryptBackup, decryptBackup } from './encrypted-backup.mjs';
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 3072, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
test('暗号化したバックアップを同じ鍵で復元する', async () => {
  const root = mkdtempSync(join(tmpdir(), 'meitra-backup-test-'));
  try {
    writeFileSync(join(root, 'source'), 'test-only backup');
    await encryptBackup(publicKey, join(root, 'source'), join(root, 'backup'));
    assert.equal(readFileSync(join(root, 'backup.enc')).includes(Buffer.from('test-only backup')), false);
    await decryptBackup(privateKey, join(root, 'backup'), join(root, 'restored'));
    assert.equal(readFileSync(join(root, 'restored'), 'utf8'), 'test-only backup');
    const damaged = readFileSync(join(root, 'backup.enc')); damaged[0] ^= 1; writeFileSync(join(root, 'backup.enc'), damaged);
    await assert.rejects(decryptBackup(privateKey, join(root, 'backup'), join(root, 'invalid')));
    assert.equal(existsSync(join(root, 'invalid')), false);
    const original = readFileSync(join(root, 'backup.enc'));
    await assert.rejects(encryptBackup(publicKey, join(root, 'source'), join(root, 'backup')));
    assert.deepEqual(readFileSync(join(root, 'backup.enc')), original);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
