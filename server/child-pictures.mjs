import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export function childPictureVault(keyText) {
  if (!keyText) return null;
  if (!/^[a-f0-9]{64}$/i.test(keyText))
    throw new Error('PIP_CHILD_PICTURE_KEY must be 64 hexadecimal characters.');
  const key = Buffer.from(keyText, 'hex');
  return {
    seal(value, childId) {
      const iv = randomBytes(12),
        cipher = createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(Buffer.from('pip-child:' + childId));
      const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
    },
    open(value, childId) {
      const bytes = Buffer.from(value, 'base64'),
        decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
      decipher.setAAD(Buffer.from('pip-child:' + childId));
      decipher.setAuthTag(bytes.subarray(12, 28));
      return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString(
        'utf8',
      );
    },
  };
}
