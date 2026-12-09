import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync, chmodSync } from 'node:fs';
import { join } from 'node:path';

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ORIGIN = /^chrome-extension:\/\/[a-p]{32}$/;
const MAX_ATTEMPTS = 5;

interface PairedClient { origin: string; tokenHash: string; createdAt: string; installationId?:string }
const INSTALL_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class PairingManager {
  private readonly path: string;
  private pending: { code: string; expiresAt: number; attempts: number } | null = null;
  private clients: PairedClient[];

  constructor(dir: string) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.path = join(dir, 'paired-extensions.json');
    if (existsSync(this.path)) {
      chmodSync(this.path, 0o600);
      const data: unknown = JSON.parse(readFileSync(this.path, 'utf8'));
      if (!Array.isArray(data)) throw new Error('Invalid paired client database');
      this.clients = data.filter((item):item is PairedClient=>
        !!item && typeof item === 'object' && typeof item.origin === 'string' &&
        typeof item.tokenHash === 'string' && typeof item.createdAt === 'string' &&
        (item.installationId===undefined||(typeof item.installationId==='string'&&INSTALL_ID.test(item.installationId))));
    } else {
      this.clients = [];
    }
  }

  begin() {
    const bytes = randomBytes(8);
    const code = Array.from(bytes, byte => CHARS[byte & 31]).join('');
    const expiresAt = Date.now() + 5 * 60_000;
    this.pending = { code, expiresAt, attempts: 0 };
    return { code, expiresAt };
  }

  claim(origin: string, enteredCode: string, installationId?: string) {
    if(installationId!==undefined&&!INSTALL_ID.test(installationId))throw new Error('Invalid Chrome installation identity');
    if (!ORIGIN.test(origin)) throw new Error('Invalid Chrome extension origin');
    const pending = this.pending;
    if (!pending || Date.now() > pending.expiresAt) throw new Error('Code invalid or expired');
    if (pending.attempts >= MAX_ATTEMPTS) throw new Error('Pairing attempt limit reached; generate a new code');
    pending.attempts++;
    if (enteredCode.trim().toUpperCase() !== pending.code) throw new Error('Invalid pairing code');
    this.pending = null;
    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    // Multiple Chrome profiles share one extension ID but have separate storage.local.
    // Only replace the token of the *same* profile, never invalidate another profile.
    this.clients=this.clients.filter(item=>item.origin!==origin||item.installationId!==installationId);
    this.clients.push({origin,tokenHash,createdAt:new Date().toISOString(),...(installationId?{installationId}:{})});
    const profileRecords=this.clients.filter(item=>item.origin===origin);
    if(profileRecords.length>12){
      const remove=new Set(profileRecords.slice(0,profileRecords.length-12).map(x=>x.tokenHash));
      this.clients=this.clients.filter(item=>item.origin!==origin||!remove.has(item.tokenHash));
    }
    if(this.clients.length>50)this.clients=this.clients.slice(-50);
    const temporary = this.path + '.' + process.pid + '.tmp';
    writeFileSync(temporary, JSON.stringify(this.clients, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    renameSync(temporary, this.path);
    chmodSync(this.path, 0o600);
    return token;
  }

  authorized(origin: string, token: string, installationId?:string) {
    if (!ORIGIN.test(origin) || !/^[0-9a-f]{64}$/.test(token)) return false;
    const candidate = Buffer.from(createHash('sha256').update(token).digest('hex'));
    return this.clients.some(client => {
      const expected = Buffer.from(client.tokenHash);
      return client.origin === origin && (!client.installationId||client.installationId===installationId) &&
        expected.length === candidate.length &&
        timingSafeEqual(expected, candidate);
    });
  }

  isPairedOrigin(origin: string) {
    return ORIGIN.test(origin) && this.clients.some(c=>c.origin===origin);
  }
  static isExtensionOrigin(origin: string) { return ORIGIN.test(origin); }
}
