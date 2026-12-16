import { createHash } from 'node:crypto';
import type { Config } from './config.js';

/** Les fichiers ne transitent jamais par ce serveur : on signe un envoi direct vers Cloudinary (fournisseur remplaçable). */
export interface StorageProvider { signUpload(folder: string): { cloudName: string; apiKey: string; timestamp: number; folder: string; signature: string } | null }
export const createStorage = (c: Config): StorageProvider => ({
  signUpload(folder) {
    if (!c.CLOUDINARY_CLOUD_NAME || !c.CLOUDINARY_API_KEY || !c.CLOUDINARY_API_SECRET) return null;
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHash('sha1').update(`folder=${folder}&timestamp=${timestamp}${c.CLOUDINARY_API_SECRET}`).digest('hex');
    return { cloudName: c.CLOUDINARY_CLOUD_NAME, apiKey: c.CLOUDINARY_API_KEY, timestamp, folder, signature };
  },
});
