import type { Actor, Ctx } from '../../shared/context.js';
import { AppError, forbidden } from '../../shared/errors.js';
import type { UploadSignature } from './uploads.types.js';

export class UploadsService {
  constructor(private ctx: Ctx) {}
  sign(a: Actor, folder: 'proofs' | 'photos' | 'logos'): UploadSignature {
    if (folder === 'logos' && a.role !== 'OWNER') throw forbidden();
    const s = this.ctx.storage.signUpload(`immo/${folder}`);
    if (!s) throw new AppError(501, 'STORAGE_NOT_CONFIGURED', 'Stockage de fichiers non configuré');
    return s;
  }
}
