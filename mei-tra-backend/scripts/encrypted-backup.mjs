import { createReadStream, createWriteStream, readFileSync, writeFileSync, linkSync, openSync, existsSync, rmSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { createPublicKey, publicEncrypt, privateDecrypt, randomBytes, createCipheriv, createDecipheriv, constants } from 'node:crypto';
import { pathToFileURL } from 'node:url';

// 秘密鍵を保持する端末だけが復元できる、認証付き暗号化バックアップ。
export async function encryptBackup(publicKey, input, prefix) {
  const recipient = createPublicKey(publicKey);
  if (recipient.asymmetricKeyType !== 'rsa' || recipient.asymmetricKeyDetails.modulusLength < 3072) {
    throw new Error('RSA 3072bit以上の公開鍵が必要です');
  }
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  if (existsSync(`${prefix}.json`)) throw new Error('バックアップの出力先が存在します');
  const fd = openSync(`${prefix}.enc`, 'wx', 0o600);
  try {
    await pipeline(createReadStream(input), cipher, createWriteStream(`${prefix}.enc`, { fd }));
    writeFileSync(`${prefix}.json`, JSON.stringify({
      version: 1, algorithm: 'rsa-oaep-sha256/aes-256-gcm',
      key: publicEncrypt({ key: recipient, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key).toString('base64'),
      iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'),
    }), { mode: 0o600, flag: 'wx' });
  } catch (error) {
    rmSync(`${prefix}.enc`, { force: true });
    throw error;
  } finally { key.fill(0); }
}

export async function decryptBackup(privateKey, prefix, output) {
  const envelope = JSON.parse(readFileSync(`${prefix}.json`, 'utf8'));
  if (envelope.version !== 1 || envelope.algorithm !== 'rsa-oaep-sha256/aes-256-gcm') throw new Error('未対応のバックアップ形式です');
  const key = privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(envelope.key, 'base64'));
  const temporary = `${output}.${randomBytes(8).toString('hex')}.partial`;
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
  try {
    await pipeline(createReadStream(`${prefix}.enc`), decipher, createWriteStream(temporary, { mode: 0o600, flags: 'wx' }));
    linkSync(temporary, output);
  } finally { rmSync(temporary, { force: true }); key.fill(0); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, keyFile, input, output] = process.argv.slice(2);
  if (!['encrypt', 'decrypt'].includes(command) || !keyFile || !input || !output) {
    throw new Error('encrypt|decrypt 鍵ファイル 入力 出力を指定してください');
  }
  await (command === 'encrypt' ? encryptBackup : decryptBackup)(readFileSync(keyFile), input, output);
}
