import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { AdminGiftPayload, ItemId, SavedSurvivorState } from '../shared/survivalTypes.ts';

export interface AccountRecord {
  userId: string;
  username: string;
  key: string;
  passwordHash: string | null;
  isAdmin: boolean;
  protectedCounts: Partial<Record<ItemId, number>>;
  pendingGifts: AdminGiftPayload[];
  savedState?: SavedSurvivorState;
  createdAt: number;
}

interface PersistedStore {
  nextUserNum: number;
  accounts: Record<string, AccountRecord>;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'accounts.json');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

function ensureStore(): PersistedStore {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as PersistedStore;
      if (parsed && parsed.accounts && typeof parsed.nextUserNum === 'number') {
        if (!parsed.accounts.misg2733) {
          parsed.accounts.misg2733 = createRootAdminRecord();
        } else {
          parsed.accounts.misg2733.isAdmin = true;
        }
        return parsed;
      }
    } catch {
      // Fall back to fresh store if corrupted
    }
  }
  const initial: PersistedStore = {
    nextUserNum: 1002,
    accounts: {
      misg2733: createRootAdminRecord(),
    },
  };
  saveStore(initial);
  return initial;
}

function createRootAdminRecord(): AccountRecord {
  return {
    userId: 'CZ-1001',
    username: 'misg2733',
    key: 'misg2733',
    passwordHash: null,
    isAdmin: true,
    protectedCounts: {},
    pendingGifts: [],
    createdAt: Date.now(),
  };
}

const store: PersistedStore = ensureStore();

function saveStore(target: PersistedStore = store): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(target, null, 2), 'utf8');
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function sanitizeUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9_-]{3,18}$/.test(trimmed)) return null;
  return trimmed;
}

export function getAuthStatus(rawUsername: unknown): {
  valid: boolean;
  exists: boolean;
  claimed: boolean;
  isBootstrapAdmin: boolean;
} {
  const clean = sanitizeUsername(rawUsername);
  if (!clean) {
    return { valid: false, exists: false, claimed: false, isBootstrapAdmin: false };
  }
  const key = clean.toLowerCase();
  const acc = store.accounts[key];
  if (!acc) {
    return { valid: true, exists: false, claimed: false, isBootstrapAdmin: false };
  }
  return {
    valid: true,
    exists: true,
    claimed: acc.passwordHash !== null,
    isBootstrapAdmin: key === 'misg2733',
  };
}

export function createSessionToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid: userId,
      iat: Date.now(),
      nonce: crypto.randomBytes(8).toString('hex'),
    }),
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: unknown): AccountRecord | null {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
    };
    if (!parsed.uid) return null;
    return findAccountByUserId(parsed.uid);
  } catch {
    return null;
  }
}

export function findAccountByUserId(userId: string): AccountRecord | null {
  const upper = userId.trim().toUpperCase();
  for (const acc of Object.values(store.accounts)) {
    if (acc.userId.toUpperCase() === upper) return acc;
  }
  return null;
}

export function findAccountByTarget(target: string): AccountRecord | null {
  const clean = target.trim();
  if (!clean) return null;
  const byId = findAccountByUserId(clean);
  if (byId) return byId;
  return store.accounts[clean.toLowerCase()] ?? null;
}

export function authenticateUser(
  rawUsername: unknown,
  rawPassword: unknown,
  isUserOnline: (userId: string) => boolean,
):
  | { ok: true; account: AccountRecord; token: string; isNewOrClaimed: boolean }
  | { ok: false; status: number; error: string } {
  const username = sanitizeUsername(rawUsername);
  if (!username) {
    return {
      ok: false,
      status: 400,
      error: 'Username must be 3–18 characters using letters, numbers, _ or -.',
    };
  }
  if (typeof rawPassword !== 'string' || rawPassword.length < 4 || rawPassword.length > 64) {
    return {
      ok: false,
      status: 400,
      error: 'Password must be between 4 and 64 characters.',
    };
  }

  const key = username.toLowerCase();
  let acc = store.accounts[key];
  let isNewOrClaimed = false;

  if (acc) {
    if (acc.passwordHash === null) {
      // First-login claim for pre-reserved admin account misg2733
      acc.passwordHash = hashPassword(rawPassword);
      acc.username = username;
      saveStore();
      isNewOrClaimed = true;
    } else if (!verifyPassword(rawPassword, acc.passwordHash)) {
      return { ok: false, status: 401, error: 'Incorrect password for this username.' };
    }
  } else {
    const userId = `CZ-${store.nextUserNum}`;
    store.nextUserNum += 1;
    acc = {
      userId,
      username,
      key,
      passwordHash: hashPassword(rawPassword),
      isAdmin: false,
      protectedCounts: {},
      pendingGifts: [],
      createdAt: Date.now(),
    };
    store.accounts[key] = acc;
    saveStore();
    isNewOrClaimed = true;
  }

  if (isUserOnline(acc.userId)) {
    return {
      ok: false,
      status: 409,
      error: `Account ${acc.username} (${acc.userId}) is already signed in elsewhere.`,
    };
  }

  const token = createSessionToken(acc.userId);
  return { ok: true, account: acc, token, isNewOrClaimed };
}

export function setAccountAdmin(
  targetUserId: string,
  isAdmin: boolean,
): { ok: true; account: AccountRecord } | { ok: false; error: string } {
  const acc = findAccountByTarget(targetUserId);
  if (!acc) return { ok: false, error: 'User account not found.' };
  if (acc.key === 'misg2733' && !isAdmin) {
    return { ok: false, error: 'Root admin misg2733 cannot be demoted.' };
  }
  acc.isAdmin = isAdmin;
  saveStore();
  return { ok: true, account: acc };
}

export function addProtectedItem(userId: string, itemId: ItemId, count: number): void {
  const acc = findAccountByUserId(userId);
  if (!acc || count <= 0) return;
  acc.protectedCounts[itemId] = (acc.protectedCounts[itemId] ?? 0) + count;
  saveStore();
}

export function decrementProtectedItem(userId: string, itemId: ItemId, count: number): void {
  const acc = findAccountByUserId(userId);
  if (!acc || count <= 0) return;
  const cur = acc.protectedCounts[itemId] ?? 0;
  if (cur <= 0) return;
  const next = cur - count;
  if (next <= 0) {
    delete acc.protectedCounts[itemId];
  } else {
    acc.protectedCounts[itemId] = next;
  }
  saveStore();
}

export function queueOfflineGift(userId: string, gift: AdminGiftPayload): void {
  const acc = findAccountByUserId(userId);
  if (!acc) return;
  acc.pendingGifts.push(gift);
  if (gift.keepOnDeath) {
    acc.protectedCounts[gift.itemId] = (acc.protectedCounts[gift.itemId] ?? 0) + gift.count;
  }
  saveStore();
}

export function drainPendingGifts(userId: string): AdminGiftPayload[] {
  const acc = findAccountByUserId(userId);
  if (!acc || acc.pendingGifts.length === 0) return [];
  const gifts = [...acc.pendingGifts];
  acc.pendingGifts = [];
  saveStore();
  return gifts;
}

export function saveSurvivorState(userId: string, state: SavedSurvivorState): void {
  const acc = findAccountByUserId(userId);
  if (!acc) return;
  acc.savedState = state;
  saveStore();
}

export function clearSavedSurvivorState(userId: string): void {
  const acc = findAccountByUserId(userId);
  if (!acc || !acc.savedState) return;
  delete acc.savedState;
  saveStore();
}

export function listAllAccounts(): AccountRecord[] {
  return Object.values(store.accounts).sort((a, b) => a.userId.localeCompare(b.userId));
}
