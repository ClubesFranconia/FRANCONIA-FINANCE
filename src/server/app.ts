import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  ACCOUNT_LABELS,
  PARENT_ENTITY_ID,
  getPeriodKey,
  getRolePermissions,
  generateRecordNumber,
  normalizeAccountType,
  validateTransactionInput,
  validateTransferInput,
} from '../lib/accounting.ts';
import type {
  AccountingPeriod,
  AccountType,
  AppNotification,
  AttachmentRecord,
  AuditLog,
  Budget,
  BudgetItem,
  Club,
  Organization,
  PaymentMethod,
  RoleType,
  Transaction,
  TransactionCategory,
  TransactionType,
  Transfer,
  UserRoleRecord,
} from '../types/finance.ts';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  isValidUsername,
  normalizeUsername,
  serverSafeId,
  verifyPassword,
} from './auth.ts';
import {
  dbExecute,
  dbQuery,
  ensureDatabaseReady,
  isEphemeralVercelWithoutDatabase,
  withDbTransaction,
  type SqlRunner,
} from './db.ts';

interface DbUserRow extends Record<string, unknown> {
  uid: string;
  username: string;
  email: string;
  display_name: string;
  phone: string;
  role: RoleType;
  club_id: string;
  active: number | boolean;
  password_hash: string;
  assigned_by_uid: string;
  created_at: string;
  updated_at: string;
}

interface AuthedRequest extends Request {
  authUser?: UserRoleRecord;
  authTokenHash?: string;
}

const SESSION_DAYS = 7;

function rowToUserRole(row: DbUserRow): UserRoleRecord {
  return {
    uid: row.uid,
    username: row.username,
    email: row.email || '',
    displayName: row.display_name,
    phone: row.phone || '',
    role: row.role,
    clubId: row.club_id,
    active: Boolean(row.active),
    assignedByUid: row.assigned_by_uid,
    updatedAt: row.updated_at,
  };
}

function timingSafeTextMatch(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function createSessionForUser(runner: SqlRunner, uid: string): Promise<string> {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await runner.execute(
    `INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
     VALUES ($1, $2, $3, $4)`,
    [tokenHash, uid, expires.toISOString(), now.toISOString()]
  );
  return token;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (!match) {
      res.status(401).json({ error: 'Sesión no autenticada.' });
      return;
    }
    const token = match[1].trim();
    const tokenHash = hashSessionToken(token);
    const nowIso = new Date().toISOString();

    const rows = await dbQuery<DbUserRow & { expires_at: string }>(
      `SELECT u.*, s.expires_at
       FROM sessions s
       JOIN users u ON u.uid = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > $2`,
      [tokenHash, nowIso]
    );

    if (rows.length === 0) {
      res.status(401).json({ error: 'Tu sesión expiró o es inválida. Vuelve a iniciar sesión.' });
      return;
    }

    const row = rows[0];
    if (!row.active || row.role === 'pendiente') {
      res.status(403).json({ error: 'Tu cuenta se encuentra inactiva o pendiente de asignación.' });
      return;
    }

    req.authUser = rowToUserRole(row);
    req.authTokenHash = tokenHash;
    next();
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Error de autenticación.' });
  }
}

export function createApiApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', async (_req, res) => {
    try {
      await ensureDatabaseReady();
      res.json({ ok: true, ephemeralVercel: isEphemeralVercelWithoutDatabase() });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'DB error' });
    }
  });

  app.get('/api/auth/status', async (_req, res) => {
    try {
      const admins = await dbQuery<{ uid: string }>(
        `SELECT uid FROM users WHERE role = 'admin_general' AND active = 1 LIMIT 1`
      );
      const envAdminPass = (process.env.ADMIN_INITIAL_PASSWORD || '').trim();
      const defaultAdminUsername =
        normalizeUsername(process.env.ADMIN_USERNAME || 'franconia') || 'franconia';

      res.json({
        needsAdminSetup: admins.length === 0 && envAdminPass.length === 0,
        hasEnvAdminPassword: envAdminPass.length > 0,
        defaultAdminUsername,
        isEphemeralVercel: isEphemeralVercelWithoutDatabase(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error verificando estado.' });
    }
  });

  app.post('/api/auth/setup-admin', async (req, res) => {
    try {
      const envAdminPass = (process.env.ADMIN_INITIAL_PASSWORD || '').trim();
      if (envAdminPass.length > 0) {
        res.status(409).json({
          error: 'El acceso de administrador está configurado mediante variable de entorno.',
        });
        return;
      }

      const username = normalizeUsername(req.body?.username || 'franconia');
      const password = String(req.body?.password || '');
      const displayName = String(req.body?.displayName || 'Administrador General Franconia').trim();

      if (!isValidUsername(username)) {
        res.status(400).json({
          error: 'El nombre de usuario debe tener entre 3 y 40 caracteres (letras, números, punto, guion o guion bajo).',
        });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({ error: 'La contraseña debe tener entre 6 y 128 caracteres.' });
        return;
      }
      if (displayName.length < 2 || displayName.length > 120) {
        res.status(400).json({ error: 'Ingresa un nombre válido para el administrador.' });
        return;
      }

      const result = await withDbTransaction(async (runner) => {
        const existingAdmins = await runner.query<{ uid: string }>(
          `SELECT uid FROM users WHERE role = 'admin_general' AND active = 1 LIMIT 1`
        );
        if (existingAdmins.length > 0) {
          return { conflict: true as const };
        }

        const uid = serverSafeId('usr');
        const nowIso = new Date().toISOString();
        const passwordHash = hashPassword(password);

        await runner.execute(
          `INSERT INTO users (uid, username, email, display_name, phone, role, club_id, active, password_hash, assigned_by_uid, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            uid,
            username,
            `${username}@franconia.local`,
            displayName,
            '',
            'admin_general',
            'ministerio-franconia',
            1,
            passwordHash,
            uid,
            nowIso,
            nowIso,
          ]
        );

        await runner.execute(
          `INSERT INTO audit_logs (id, action, entity_type, entity_id, club_id, summary, actor_uid, actor_name, actor_role, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            serverSafeId('aud'),
            'CONFIGURACION_ADMIN_INICIAL',
            'user',
            uid,
            'ministerio-franconia',
            `Administrador inicial configurado (@${username})`,
            uid,
            displayName,
            'admin_general',
            nowIso,
          ]
        );

        const token = await createSessionForUser(runner, uid);
        const user: UserRoleRecord = {
          uid,
          username,
          email: `${username}@franconia.local`,
          displayName,
          phone: '',
          role: 'admin_general',
          clubId: 'ministerio-franconia',
          active: true,
          assignedByUid: uid,
          updatedAt: nowIso,
        };
        return { conflict: false as const, token, user };
      });

      if (result.conflict) {
        res.status(409).json({ error: 'El administrador inicial ya fue configurado.' });
        return;
      }

      res.status(201).json({ token: result.token, user: result.user });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'No se pudo configurar el administrador.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const username = normalizeUsername(req.body?.username || '');
      const password = String(req.body?.password || '');

      if (!username || !password) {
        res.status(400).json({ error: 'Ingresa tu nombre de usuario y contraseña.' });
        return;
      }

      const envAdminPass = (process.env.ADMIN_INITIAL_PASSWORD || '').trim();
      const envAdminUsername =
        normalizeUsername(process.env.ADMIN_USERNAME || 'franconia') || 'franconia';

      if (envAdminPass.length > 0 && username === envAdminUsername) {
        if (!timingSafeTextMatch(password, envAdminPass)) {
          res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
          return;
        }
        const loginRes = await withDbTransaction(async (runner) => {
          const existing = await runner.query<DbUserRow>(
            'SELECT * FROM users WHERE username = $1 LIMIT 1',
            [envAdminUsername]
          );
          const nowIso = new Date().toISOString();
          let uid: string;
          let user: UserRoleRecord;
          if (existing.length === 0) {
            uid = serverSafeId('usr');
            await runner.execute(
              `INSERT INTO users (uid, username, email, display_name, phone, role, club_id, active, password_hash, assigned_by_uid, created_at, updated_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
              [
                uid,
                envAdminUsername,
                `${envAdminUsername}@franconia.local`,
                'Administrador General Franconia',
                '',
                'admin_general',
                'ministerio-franconia',
                1,
                hashPassword(envAdminPass),
                uid,
                nowIso,
                nowIso,
              ]
            );
            user = {
              uid,
              username: envAdminUsername,
              email: `${envAdminUsername}@franconia.local`,
              displayName: 'Administrador General Franconia',
              phone: '',
              role: 'admin_general',
              clubId: 'ministerio-franconia',
              active: true,
              assignedByUid: uid,
              updatedAt: nowIso,
            };
          } else {
            uid = existing[0].uid;
            user = rowToUserRole(existing[0]);
          }
          const token = await createSessionForUser(runner, uid);
          return { token, user };
        });
        res.json(loginRes);
        return;
      }

      const rows = await dbQuery<DbUserRow>(
        'SELECT * FROM users WHERE username = $1 OR LOWER(email) = $1 LIMIT 1',
        [username]
      );
      if (rows.length === 0) {
        res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
        return;
      }

      const userRow = rows[0];
      if (!verifyPassword(password, userRow.password_hash)) {
        res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
        return;
      }
      if (!userRow.active || userRow.role === 'pendiente') {
        res.status(403).json({
          error: 'Tu cuenta está desactivada o pendiente de asignación por el Administrador general.',
        });
        return;
      }

      const token = await withDbTransaction((runner) => createSessionForUser(runner, userRow.uid));
      res.json({ token, user: rowToUserRole(userRow) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error al iniciar sesión.' });
    }
  });

  app.post('/api/auth/logout', requireAuth, async (req: AuthedRequest, res) => {
    try {
      if (req.authTokenHash) {
        await dbExecute('DELETE FROM sessions WHERE token_hash = $1', [req.authTokenHash]);
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error cerrando sesión.' });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.authUser });
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const user = req.authUser!;
      const currentPassword = String(req.body?.currentPassword || '');
      const newPassword = String(req.body?.newPassword || '');
      if (newPassword.length < 6 || newPassword.length > 128) {
        res.status(400).json({ error: 'La nueva contraseña debe tener entre 6 y 128 caracteres.' });
        return;
      }
      const rows = await dbQuery<DbUserRow>('SELECT * FROM users WHERE uid = $1', [user.uid]);
      if (rows.length === 0 || !verifyPassword(currentPassword, rows[0].password_hash)) {
        res.status(401).json({ error: 'La contraseña actual no coincide.' });
        return;
      }
      const nowIso = new Date().toISOString();
      await dbExecute('UPDATE users SET password_hash = $1, updated_at = $2 WHERE uid = $3', [
        hashPassword(newPassword),
        nowIso,
        user.uid,
      ]);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error actualizando contraseña.' });
    }
  });

  app.get('/api/finance/state', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const user = req.authUser!;
      const perms = getRolePermissions(user.role, user.clubId);

      const orgRows = await dbQuery<{
        id: string;
        name: string;
        church_name: string;
        association: string;
        currency: 'DOP';
        timezone: string;
        fiscal_year: number;
        updated_at: string;
      }>('SELECT * FROM organizations LIMIT 1');

      const organization: Organization = orgRows[0]
        ? {
            id: orgRows[0].id,
            name: orgRows[0].name,
            churchName: orgRows[0].church_name,
            association: orgRows[0].association,
            currency: 'DOP',
            timezone: orgRows[0].timezone,
            fiscalYear: Number(orgRows[0].fiscal_year),
            updatedAt: orgRows[0].updated_at,
          }
        : {
            id: 'franconia',
            name: 'Ministerio de Clubes Franconia',
            churchName: 'Iglesia Adventista del Séptimo Día Franconia',
            association: 'Asociación Dominicana del Sureste',
            currency: 'DOP',
            timezone: 'America/Santo_Domingo',
            fiscalYear: 2026,
          };

      const clubRows = await dbQuery<{
        id: string;
        name: string;
        short_name: string;
        type: Club['type'];
        is_parent_entity: number | boolean;
        director_name: string;
        treasurer_name: string;
        active: number | boolean;
      }>('SELECT * FROM clubs');

      const clubs: Club[] = clubRows.map((c) => ({
        id: c.id,
        name: c.name,
        shortName: c.short_name,
        type: c.type,
        isParentEntity: Boolean(c.is_parent_entity),
        directorName: c.director_name || undefined,
        treasurerName: c.treasurer_name || undefined,
        active: Boolean(c.active),
      }));

      const catRows = await dbQuery<{
        id: string;
        name: string;
        type: TransactionType;
        description: string;
        active: number | boolean;
      }>('SELECT * FROM transaction_categories');

      const categories: TransactionCategory[] = catRows.map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        description: c.description || '',
        active: Boolean(c.active),
      }));

      const txRows = perms.canViewAllClubs
        ? await dbQuery<Record<string, unknown>>('SELECT * FROM transactions ORDER BY date DESC, created_at DESC')
        : await dbQuery<Record<string, unknown>>(
            'SELECT * FROM transactions WHERE club_id = $1 ORDER BY date DESC, created_at DESC',
            [perms.assignedClubId]
          );

      const transactions: Transaction[] = txRows.map((t) => ({
        id: String(t.id),
        recordNumber: String(t.record_number),
        type: t.type as TransactionType,
        status: t.status as Transaction['status'],
        isInternalTransfer: Boolean(t.is_internal_transfer),
        transferId: t.transfer_id ? String(t.transfer_id) : undefined,
        isReversal: Boolean(t.is_reversal),
        reversedTxId: t.reversed_tx_id ? String(t.reversed_tx_id) : undefined,
        concept: String(t.concept),
        description: t.description ? String(t.description) : '',
        amount: Number(t.amount),
        date: String(t.date),
        periodKey: String(t.period_key),
        clubId: String(t.club_id),
        categoryId: String(t.category_id),
        categoryName: String(t.category_name),
        counterparty: String(t.counterparty),
        paymentMethod: t.payment_method as PaymentMethod,
        accountType: normalizeAccountType(t.account_type ? String(t.account_type) : undefined),
        notes: t.notes ? String(t.notes) : '',
        attachmentId: t.attachment_id ? String(t.attachment_id) : null,
        attachmentName: t.attachment_name ? String(t.attachment_name) : null,
        createdByUid: String(t.created_by_uid),
        createdByName: String(t.created_by_name),
        createdAt: String(t.created_at),
        updatedByUid: t.updated_by_uid ? String(t.updated_by_uid) : undefined,
        updatedByName: t.updated_by_name ? String(t.updated_by_name) : undefined,
        updatedAt: String(t.updated_at),
      }));

      const trfRows = perms.canViewAllClubs
        ? await dbQuery<Record<string, unknown>>('SELECT * FROM transfers ORDER BY date DESC')
        : await dbQuery<Record<string, unknown>>(
            'SELECT * FROM transfers WHERE from_club_id = $1 OR to_club_id = $1 ORDER BY date DESC',
            [perms.assignedClubId]
          );

      const transfers: Transfer[] = trfRows.map((tr) => ({
        id: String(tr.id),
        transferCode: String(tr.transfer_code),
        fromClubId: String(tr.from_club_id),
        toClubId: String(tr.to_club_id),
        fromAccountType: normalizeAccountType(
          tr.from_account_type ? String(tr.from_account_type) : undefined
        ),
        toAccountType: normalizeAccountType(
          tr.to_account_type ? String(tr.to_account_type) : undefined
        ),
        amount: Number(tr.amount),
        date: String(tr.date),
        periodKey: String(tr.period_key),
        description: String(tr.description),
        status: tr.status as Transfer['status'],
        outboundTxId: String(tr.outbound_tx_id),
        inboundTxId: String(tr.inbound_tx_id),
        createdByUid: String(tr.created_by_uid),
        createdByName: String(tr.created_by_name),
        createdAt: String(tr.created_at),
      }));

      const budgetRows = perms.canViewAllClubs
        ? await dbQuery<Record<string, unknown>>('SELECT * FROM budgets ORDER BY created_at DESC')
        : await dbQuery<Record<string, unknown>>(
            'SELECT * FROM budgets WHERE club_id = $1 ORDER BY created_at DESC',
            [perms.assignedClubId]
          );

      const allBudgetItems = await dbQuery<Record<string, unknown>>('SELECT * FROM budget_items');
      const itemsByBudget = new Map<string, BudgetItem[]>();
      for (const bi of allBudgetItems) {
        const bId = String(bi.budget_id);
        const list = itemsByBudget.get(bId) || [];
        list.push({
          id: String(bi.id),
          budgetId: bId,
          categoryId: String(bi.category_id),
          categoryName: String(bi.category_name),
          description: String(bi.description),
          allocatedAmount: Number(bi.allocated_amount),
        });
        itemsByBudget.set(bId, list);
      }

      const budgets: Budget[] = budgetRows.map((b) => ({
        id: String(b.id),
        name: String(b.name),
        scopeType: b.scope_type as Budget['scopeType'],
        clubId: String(b.club_id),
        fiscalYear: Number(b.fiscal_year),
        allocatedAmount: Number(b.allocated_amount),
        notes: b.notes ? String(b.notes) : '',
        status: b.status as Budget['status'],
        createdByUid: String(b.created_by_uid),
        createdAt: String(b.created_at),
        updatedAt: String(b.updated_at),
        items: itemsByBudget.get(String(b.id)) || [],
      }));

      const periodRows = await dbQuery<Record<string, unknown>>(
        'SELECT * FROM accounting_periods ORDER BY period_key DESC'
      );
      const periods: AccountingPeriod[] = periodRows.map((p) => ({
        id: String(p.id),
        periodKey: String(p.period_key),
        periodType: p.period_type as AccountingPeriod['periodType'],
        year: Number(p.year),
        month: p.month !== null && p.month !== undefined ? Number(p.month) : undefined,
        status: p.status as AccountingPeriod['status'],
        notes: p.notes ? String(p.notes) : '',
        closedByUid: p.closed_by_uid ? String(p.closed_by_uid) : undefined,
        closedByName: p.closed_by_name ? String(p.closed_by_name) : undefined,
        closedAt: p.closed_at ? String(p.closed_at) : undefined,
      }));

      const auditRows = perms.canViewAllClubs
        ? await dbQuery<Record<string, unknown>>('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 300')
        : await dbQuery<Record<string, unknown>>(
            'SELECT * FROM audit_logs WHERE club_id = $1 ORDER BY created_at DESC LIMIT 300',
            [perms.assignedClubId]
          );

      const auditLogs: AuditLog[] = auditRows.map((l) => ({
        id: String(l.id),
        action: String(l.action),
        entityType: String(l.entity_type),
        entityId: String(l.entity_id),
        clubId: String(l.club_id),
        summary: String(l.summary),
        beforeSummary: l.before_summary ? String(l.before_summary) : undefined,
        afterSummary: l.after_summary ? String(l.after_summary) : undefined,
        actorUid: String(l.actor_uid),
        actorName: String(l.actor_name),
        actorRole: l.actor_role as RoleType,
        createdAt: String(l.created_at),
      }));

      const notifRows = perms.canViewAllClubs
        ? await dbQuery<Record<string, unknown>>('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 50')
        : await dbQuery<Record<string, unknown>>(
            "SELECT * FROM notifications WHERE club_id = 'all' OR club_id = $1 ORDER BY created_at DESC LIMIT 50",
            [perms.assignedClubId]
          );

      const notifications: AppNotification[] = notifRows.map((n) => ({
        id: String(n.id),
        title: String(n.title),
        message: String(n.message),
        severity: n.severity as AppNotification['severity'],
        clubId: String(n.club_id),
        createdByUid: String(n.created_by_uid),
        createdAt: String(n.created_at),
      }));

      const userRows = perms.canViewAllClubs
        ? await dbQuery<DbUserRow>('SELECT * FROM users ORDER BY created_at ASC')
        : await dbQuery<DbUserRow>('SELECT * FROM users WHERE uid = $1', [user.uid]);

      const users = userRows.map(rowToUserRole);

      res.json({
        organization,
        clubs,
        categories,
        transactions,
        transfers,
        budgets,
        periods,
        auditLogs,
        notifications,
        users,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error cargando datos.' });
    }
  });

  app.post('/api/transactions', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const actor = req.authUser!;
      const perms = getRolePermissions(actor.role, actor.clubId);
      if (!perms.canCreateTransaction) {
        res.status(403).json({ error: 'Tu rol es de solo consulta y no permite registrar movimientos.' });
        return;
      }

      const payload = req.body || {};
      const type: TransactionType = payload.type === 'egreso' ? 'egreso' : 'ingreso';
      const accountType: AccountType = normalizeAccountType(payload.accountType);
      const targetClubId = perms.canViewAllClubs ? String(payload.clubId || '') : perms.assignedClubId;

      const periodRows = await dbQuery<Record<string, unknown>>('SELECT * FROM accounting_periods');
      const periods: AccountingPeriod[] = periodRows.map((p) => ({
        id: String(p.id),
        periodKey: String(p.period_key),
        periodType: p.period_type as AccountingPeriod['periodType'],
        year: Number(p.year),
        month: p.month !== null && p.month !== undefined ? Number(p.month) : undefined,
        status: p.status as AccountingPeriod['status'],
      }));

      const check = validateTransactionInput(
        {
          concept: String(payload.concept || ''),
          amount: Number(payload.amount),
          date: String(payload.date || ''),
          clubId: targetClubId,
          categoryId: String(payload.categoryId || ''),
          counterparty: String(payload.counterparty || ''),
          allowClosedPeriodOverride: Boolean(payload.allowClosedPeriodOverride),
        },
        periods,
        perms
      );
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }

      const countRows = await dbQuery<{ cnt: number | string }>(
        'SELECT COUNT(*) as cnt FROM transactions WHERE type = $1 AND is_internal_transfer = 0',
        [type]
      );
      const existingCount = Number(countRows[0]?.cnt || 0);
      const year = Number(String(payload.date).slice(0, 4)) || new Date().getFullYear();
      const recordNumber = generateRecordNumber(type === 'ingreso' ? 'ING' : 'EGR', year, existingCount);
      const periodKey = getPeriodKey(String(payload.date));
      const txId = serverSafeId(type === 'ingreso' ? 'ing' : 'egr');
      const nowIso = new Date().toISOString();

      await withDbTransaction(async (runner) => {
        let attachmentId: string | null = null;
        let attachmentName: string | null = null;
        if (payload.attachment?.fileName) {
          attachmentId = serverSafeId('att');
          attachmentName = String(payload.attachment.fileName).slice(0, 150);
          const preview =
            typeof payload.attachment.previewData === 'string' &&
            payload.attachment.previewData.length <= 440000
              ? payload.attachment.previewData
              : null;
          await runner.execute(
            `INSERT INTO attachments (id, file_name, mime_type, size_bytes, preview_data, entity_type, entity_id, club_id, uploaded_by_uid, uploaded_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
            [
              attachmentId,
              attachmentName,
              String(payload.attachment.mimeType || 'application/octet-stream').slice(0, 80),
              Math.min(Number(payload.attachment.sizeBytes || 0), 5000000),
              preview,
              'transaction',
              txId,
              targetClubId,
              actor.uid,
              nowIso,
            ]
          );
        }

        await runner.execute(
          `INSERT INTO transactions (
            id, record_number, type, status, is_internal_transfer, is_reversal,
            concept, description, amount, date, period_key, club_id, category_id, category_name,
            counterparty, payment_method, account_type, notes, attachment_id, attachment_name,
            created_by_uid, created_by_name, created_at, updated_by_uid, updated_by_name, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26)`,
          [
            txId,
            recordNumber,
            type,
            'confirmado',
            0,
            0,
            String(payload.concept).trim().slice(0, 140),
            String(payload.description || '').trim().slice(0, 500),
            Number(payload.amount),
            String(payload.date),
            periodKey,
            targetClubId,
            String(payload.categoryId),
            String(payload.categoryName || 'General').slice(0, 80),
            String(payload.counterparty).trim().slice(0, 140),
            String(payload.paymentMethod || 'efectivo'),
            accountType,
            String(payload.notes || '').trim().slice(0, 500),
            attachmentId,
            attachmentName,
            actor.uid,
            actor.displayName,
            nowIso,
            actor.uid,
            actor.displayName,
            nowIso,
          ]
        );

        await runner.execute(
          `INSERT INTO audit_logs (id, action, entity_type, entity_id, club_id, summary, after_summary, actor_uid, actor_name, actor_role, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            serverSafeId('aud'),
            type === 'ingreso' ? 'REGISTRO_INGRESO' : 'REGISTRO_EGRESO',
            'transaction',
            txId,
            targetClubId,
            `Registro ${recordNumber}: ${String(payload.concept).trim()} (RD$ ${Number(payload.amount).toFixed(2)})`,
            `Estado: confirmado · Cuenta: ${ACCOUNT_LABELS[accountType]} · Categoría: ${String(payload.categoryName || 'General')}`,
            actor.uid,
            actor.displayName,
            actor.role,
            nowIso,
          ]
        );
      });

      res.status(201).json({ id: txId, recordNumber });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error registrando movimiento.' });
    }
  });

  app.post('/api/transactions/:id/void', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const actor = req.authUser!;
      const perms = getRolePermissions(actor.role, actor.clubId);
      if (!perms.canVoidTransaction) {
        res.status(403).json({ error: 'Tu rol no tiene permiso para anular movimientos.' });
        return;
      }

      const txId = String(req.params.id || '');
      const reason = String(req.body?.reason || '').trim();
      if (reason.length < 5) {
        res.status(400).json({ error: 'Indica un motivo válido de al menos 5 caracteres.' });
        return;
      }

      const rows = await dbQuery<Record<string, unknown>>('SELECT * FROM transactions WHERE id = $1', [txId]);
      if (rows.length === 0) {
        res.status(404).json({ error: 'Movimiento no encontrado.' });
        return;
      }

      const tx = rows[0];
      if (!perms.canViewAllClubs && String(tx.club_id) !== perms.assignedClubId) {
        res.status(403).json({ error: 'No puedes anular movimientos de otro club.' });
        return;
      }
      if (String(tx.status) !== 'confirmado' || Boolean(tx.is_reversal) || Boolean(tx.is_internal_transfer)) {
        res.status(400).json({ error: 'Este movimiento no puede anularse directamente.' });
        return;
      }

      const revCountRows = await dbQuery<{ cnt: number | string }>(
        'SELECT COUNT(*) as cnt FROM transactions WHERE is_reversal = 1'
      );
      const revNumber = generateRecordNumber(
        'REV',
        Number(String(tx.date).slice(0, 4)) || new Date().getFullYear(),
        Number(revCountRows[0]?.cnt || 0)
      );
      const revId = serverSafeId('rev');
      const nowIso = new Date().toISOString();
      const today = nowIso.slice(0, 10);
      const updatedNotes = `${tx.notes ? `${String(tx.notes)} | ` : ''}ANULADO: ${reason}`.slice(0, 490);

      await withDbTransaction(async (runner) => {
        await runner.execute(
          `UPDATE transactions SET status = 'anulado', notes = $1, updated_by_uid = $2, updated_by_name = $3, updated_at = $4 WHERE id = $5`,
          [updatedNotes, actor.uid, actor.displayName, nowIso, txId]
        );

        await runner.execute(
          `INSERT INTO transactions (
            id, record_number, type, status, is_internal_transfer, is_reversal, reversed_tx_id,
            concept, description, amount, date, period_key, club_id, category_id, category_name,
            counterparty, payment_method, account_type, notes, created_by_uid, created_by_name, created_at,
            updated_by_uid, updated_by_name, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25)`,
          [
            revId,
            revNumber,
            tx.type === 'ingreso' ? 'egreso' : 'ingreso',
            'confirmado',
            0,
            1,
            txId,
            `Reverso ${String(tx.record_number)}: ${String(tx.concept)}`.slice(0, 138),
            `Ajuste contable por anulación. Motivo: ${reason}`.slice(0, 490),
            Number(tx.amount),
            today,
            getPeriodKey(today),
            String(tx.club_id),
            String(tx.category_id),
            String(tx.category_name),
            String(tx.counterparty),
            String(tx.payment_method),
            normalizeAccountType(tx.account_type ? String(tx.account_type) : undefined),
            `Reverso auditable de ${String(tx.record_number)}`,
            actor.uid,
            actor.displayName,
            nowIso,
            actor.uid,
            actor.displayName,
            nowIso,
          ]
        );

        await runner.execute(
          `INSERT INTO audit_logs (id, action, entity_type, entity_id, club_id, summary, before_summary, after_summary, actor_uid, actor_name, actor_role, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            serverSafeId('aud'),
            'ANULACION_REVERSO',
            'transaction',
            txId,
            String(tx.club_id),
            `Anulación de ${String(tx.record_number)} y generación de reverso ${revNumber} (${reason})`,
            `Estado: confirmado · Monto: RD$ ${Number(tx.amount).toFixed(2)}`,
            `Estado: anulado · Reverso: ${revNumber}`,
            actor.uid,
            actor.displayName,
            actor.role,
            nowIso,
          ]
        );
      });

      res.json({ ok: true, revNumber });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error al anular movimiento.' });
    }
  });

  app.get('/api/attachments/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const actor = req.authUser!;
      const perms = getRolePermissions(actor.role, actor.clubId);
      const rows = await dbQuery<Record<string, unknown>>('SELECT * FROM attachments WHERE id = $1', [
        String(req.params.id || ''),
      ]);
      if (rows.length === 0) {
        res.status(404).json({ error: 'Comprobante no encontrado.' });
        return;
      }
      const a = rows[0];
      if (!perms.canViewAllClubs && String(a.club_id) !== perms.assignedClubId) {
        res.status(403).json({ error: 'Sin permisos para ver este comprobante.' });
        return;
      }
      const record: AttachmentRecord = {
        id: String(a.id),
        fileName: String(a.file_name),
        mimeType: String(a.mime_type),
        sizeBytes: Number(a.size_bytes),
        previewData: a.preview_data ? String(a.preview_data) : undefined,
        entityType: a.entity_type as AttachmentRecord['entityType'],
        entityId: String(a.entity_id),
        clubId: String(a.club_id),
        uploadedByUid: String(a.uploaded_by_uid),
        uploadedAt: String(a.uploaded_at),
      };
      res.json({ attachment: record });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error leyendo comprobante.' });
    }
  });

  app.post('/api/transfers', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const actor = req.authUser!;
      const perms = getRolePermissions(actor.role, actor.clubId);
      const p = req.body || {};
      const requestedFromClubId = String(p.fromClubId || '').trim();
      const fromClubId = perms.canTransferBetweenClubs
        ? requestedFromClubId
        : perms.assignedClubId;
      const toClubId = perms.canTransferBetweenClubs
        ? String(p.toClubId || '').trim()
        : String(p.toClubId || perms.assignedClubId).trim();
      const fromAccountType = normalizeAccountType(p.fromAccountType);
      const toAccountType = normalizeAccountType(p.toAccountType);

      if (!perms.canCreateTransfer) {
        res.status(403).json({ error: 'Tu rol no tiene autorización para registrar transferencias.' });
        return;
      }

      const clubRows = await dbQuery<{ id: string; name: string; is_parent_entity: number | boolean }>(
        'SELECT id, name, is_parent_entity FROM clubs'
      );
      const parentClubRow = clubRows.find((c) => Boolean(c.is_parent_entity));
      const parentEntityId = parentClubRow ? String(parentClubRow.id) : PARENT_ENTITY_ID;

      if (!perms.canTransferBetweenClubs) {
        if (requestedFromClubId && requestedFromClubId !== perms.assignedClubId) {
          res.status(403).json({
            error: 'Solo puedes transferir fondos desde tu propia entidad o club asignado.',
          });
          return;
        }
        if (toClubId !== perms.assignedClubId && toClubId !== parentEntityId) {
          res.status(403).json({
            error:
              'Solo el Administrador general puede transferir entre clubes. Puedes transferir entre tus propias cuentas o hacia el Ministerio.',
          });
          return;
        }
      }

      const periodRows = await dbQuery<Record<string, unknown>>('SELECT * FROM accounting_periods');
      const periods: AccountingPeriod[] = periodRows.map((pr) => ({
        id: String(pr.id),
        periodKey: String(pr.period_key),
        periodType: pr.period_type as AccountingPeriod['periodType'],
        year: Number(pr.year),
        month: pr.month !== null && pr.month !== undefined ? Number(pr.month) : undefined,
        status: pr.status as AccountingPeriod['status'],
      }));

      const check = validateTransferInput(
        {
          fromClubId,
          toClubId,
          fromAccountType,
          toAccountType,
          amount: Number(p.amount),
          date: String(p.date || ''),
          description: String(p.description || ''),
        },
        periods,
        perms,
        parentEntityId
      );
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }

      const clubNameMap = new Map(clubRows.map((c) => [c.id, c.name]));
      const fromClubName = clubNameMap.get(fromClubId) || fromClubId;
      const toClubName = clubNameMap.get(toClubId) || toClubId;
      const fromAccLabel = ACCOUNT_LABELS[fromAccountType];
      const toAccLabel = ACCOUNT_LABELS[toAccountType];

      const countRows = await dbQuery<{ cnt: number | string }>('SELECT COUNT(*) as cnt FROM transfers');
      const transferCode = generateRecordNumber(
        'TRF',
        Number(String(p.date).slice(0, 4)) || new Date().getFullYear(),
        Number(countRows[0]?.cnt || 0)
      );
      const trfId = serverSafeId('trf');
      const outTxId = serverSafeId('txout');
      const inTxId = serverSafeId('txin');
      const periodKey = getPeriodKey(String(p.date));
      const nowIso = new Date().toISOString();

      await withDbTransaction(async (runner) => {
        await runner.execute(
          `INSERT INTO transactions (
            id, record_number, type, status, is_internal_transfer, transfer_id, is_reversal,
            concept, description, amount, date, period_key, club_id, category_id, category_name,
            counterparty, payment_method, account_type, notes, created_by_uid, created_by_name, created_at,
            updated_by_uid, updated_by_name, updated_at
          ) VALUES ($1, $2, 'egreso', 'confirmado', 1, $3, 0, $4, $5, $6, $7, $8, $9, 'egr-administracion', 'Transferencia interna', $10, 'transferencia', $11, $12, $13, $14, $15, $13, $14, $15)`,
          [
            outTxId,
            `${transferCode}-OUT`,
            trfId,
            `Transferencia enviada a ${toClubName} (${toAccLabel})`.slice(0, 138),
            String(p.description).trim().slice(0, 400),
            Number(p.amount),
            String(p.date),
            periodKey,
            fromClubId,
            `${toClubName} · ${toAccLabel}`.slice(0, 138),
            fromAccountType,
            `Salida automática por transferencia ${transferCode} (${fromAccLabel})`,
            actor.uid,
            actor.displayName,
            nowIso,
          ]
        );

        await runner.execute(
          `INSERT INTO transactions (
            id, record_number, type, status, is_internal_transfer, transfer_id, is_reversal,
            concept, description, amount, date, period_key, club_id, category_id, category_name,
            counterparty, payment_method, account_type, notes, created_by_uid, created_by_name, created_at,
            updated_by_uid, updated_by_name, updated_at
          ) VALUES ($1, $2, 'ingreso', 'confirmado', 1, $3, 0, $4, $5, $6, $7, $8, $9, 'ing-otros', 'Transferencia interna', $10, 'transferencia', $11, $12, $13, $14, $15, $13, $14, $15)`,
          [
            inTxId,
            `${transferCode}-IN`,
            trfId,
            `Transferencia recibida de ${fromClubName} (${fromAccLabel})`.slice(0, 138),
            String(p.description).trim().slice(0, 400),
            Number(p.amount),
            String(p.date),
            periodKey,
            toClubId,
            `${fromClubName} · ${fromAccLabel}`.slice(0, 138),
            toAccountType,
            `Entrada automática por transferencia ${transferCode} (${toAccLabel})`,
            actor.uid,
            actor.displayName,
            nowIso,
          ]
        );

        await runner.execute(
          `INSERT INTO transfers (id, transfer_code, from_club_id, to_club_id, from_account_type, to_account_type, amount, date, period_key, description, status, outbound_tx_id, inbound_tx_id, created_by_uid, created_by_name, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'confirmado', $11, $12, $13, $14, $15)`,
          [
            trfId,
            transferCode,
            fromClubId,
            toClubId,
            fromAccountType,
            toAccountType,
            Number(p.amount),
            String(p.date),
            periodKey,
            String(p.description).trim().slice(0, 400),
            outTxId,
            inTxId,
            actor.uid,
            actor.displayName,
            nowIso,
          ]
        );

        await runner.execute(
          `INSERT INTO audit_logs (id, action, entity_type, entity_id, club_id, summary, after_summary, actor_uid, actor_name, actor_role, created_at)
           VALUES ($1, 'TRANSFERENCIA_INTERNA', 'transfer', $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            serverSafeId('aud'),
            trfId,
            fromClubId,
            `Transferencia ${transferCode} de ${fromClubName} (${fromAccLabel}) a ${toClubName} (${toAccLabel}) por RD$ ${Number(p.amount).toFixed(2)}`,
            `Salida: ${transferCode}-OUT · Entrada: ${transferCode}-IN`,
            actor.uid,
            actor.displayName,
            actor.role,
            nowIso,
          ]
        );
      });

      res.status(201).json({ id: trfId, transferCode });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error ejecutando transferencia.' });
    }
  });

  app.post('/api/budgets', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const actor = req.authUser!;
      const perms = getRolePermissions(actor.role, actor.clubId);
      if (!perms.canManageBudgets) {
        res.status(403).json({ error: 'Tu rol no tiene permiso para crear presupuestos.' });
        return;
      }

      const p = req.body || {};
      const clubId = perms.canViewAllClubs ? String(p.clubId || '') : perms.assignedClubId;
      const allocatedAmount = Number(p.allocatedAmount);
      const name = String(p.name || '').trim();
      if (name.length < 2 || !Number.isFinite(allocatedAmount) || allocatedAmount <= 0) {
        res.status(400).json({ error: 'Nombre y monto presupuestado mayor a RD$ 0.00 son obligatorios.' });
        return;
      }

      const budgetId = serverSafeId('bud');
      const nowIso = new Date().toISOString();
      const items = Array.isArray(p.items) ? p.items : [];

      await withDbTransaction(async (runner) => {
        await runner.execute(
          `INSERT INTO budgets (id, name, scope_type, club_id, fiscal_year, allocated_amount, notes, status, created_by_uid, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'activo', $8, $9, $9)`,
          [
            budgetId,
            name.slice(0, 140),
            String(p.scopeType || 'club'),
            clubId,
            Number(p.fiscalYear || new Date().getFullYear()),
            allocatedAmount,
            String(p.notes || '').trim().slice(0, 400),
            actor.uid,
            nowIso,
          ]
        );

        for (const item of items) {
          await runner.execute(
            `INSERT INTO budget_items (id, budget_id, category_id, category_name, description, allocated_amount)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              serverSafeId('bi'),
              budgetId,
              String(item.categoryId || ''),
              String(item.categoryName || 'General').slice(0, 80),
              String(item.description || '').trim().slice(0, 140),
              Number(item.allocatedAmount || 0),
            ]
          );
        }

        await runner.execute(
          `INSERT INTO audit_logs (id, action, entity_type, entity_id, club_id, summary, actor_uid, actor_name, actor_role, created_at)
           VALUES ($1, 'CREACION_PRESUPUESTO', 'budget', $2, $3, $4, $5, $6, $7, $8)`,
          [
            serverSafeId('aud'),
            budgetId,
            clubId,
            `Presupuesto creado: ${name} (RD$ ${allocatedAmount.toFixed(2)})`,
            actor.uid,
            actor.displayName,
            actor.role,
            nowIso,
          ]
        );
      });

      res.status(201).json({ id: budgetId });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error creando presupuesto.' });
    }
  });

  app.patch('/api/budgets/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const actor = req.authUser!;
      const perms = getRolePermissions(actor.role, actor.clubId);
      if (!perms.canManageBudgets) {
        res.status(403).json({ error: 'Tu rol no tiene permiso para editar presupuestos.' });
        return;
      }

      const budgetId = String(req.params.id || '').trim();
      if (!budgetId) {
        res.status(400).json({ error: 'Identificador de presupuesto inválido.' });
        return;
      }

      const existingRows = await dbQuery<Record<string, unknown>>(
        'SELECT * FROM budgets WHERE id = $1 LIMIT 1',
        [budgetId]
      );
      if (existingRows.length === 0) {
        res.status(404).json({ error: 'Presupuesto no encontrado.' });
        return;
      }
      const prev = existingRows[0];

      if (!perms.canViewAllClubs && String(prev.club_id) !== perms.assignedClubId) {
        res.status(403).json({ error: 'No puedes editar presupuestos de otro club.' });
        return;
      }

      const p = req.body || {};
      const name = String(p.name ?? prev.name ?? '').trim();
      const allocatedAmount = Number(p.allocatedAmount ?? prev.allocated_amount);
      const allowedScopes = new Set(['club', 'actividad', 'campamento', 'camporee', 'anual']);
      const rawScope = String(p.scopeType ?? prev.scope_type ?? 'club');
      const scopeType = allowedScopes.has(rawScope) ? rawScope : String(prev.scope_type || 'club');
      const clubId = perms.canViewAllClubs
        ? String(p.clubId || prev.club_id || '').trim()
        : perms.assignedClubId;
      const fiscalYear = Number(p.fiscalYear ?? prev.fiscal_year);
      const notes = String(p.notes ?? prev.notes ?? '').trim().slice(0, 400);
      const status =
        p.status === 'cerrado' || p.status === 'activo'
          ? p.status
          : (String(prev.status) === 'cerrado' ? 'cerrado' : 'activo');

      if (name.length < 2 || !Number.isFinite(allocatedAmount) || allocatedAmount <= 0) {
        res.status(400).json({ error: 'Nombre y monto presupuestado mayor a RD$ 0.00 son obligatorios.' });
        return;
      }
      if (!clubId) {
        res.status(400).json({ error: 'Debe seleccionar un club válido.' });
        return;
      }
      if (!Number.isInteger(fiscalYear) || fiscalYear < 2020 || fiscalYear > 2100) {
        res.status(400).json({ error: 'El año fiscal debe estar entre 2020 y 2100.' });
        return;
      }

      const shouldReplaceItems = Array.isArray(p.items);
      const sanitizedItems = shouldReplaceItems
        ? (p.items as Record<string, unknown>[])
            .filter((item) => item && Number(item.allocatedAmount) > 0 && Number.isFinite(Number(item.allocatedAmount)))
            .map((item) => ({
              categoryId: String(item.categoryId || '').slice(0, 80),
              categoryName: String(item.categoryName || 'General').slice(0, 80),
              description: String(item.description || '').trim().slice(0, 140) || 'Partida presupuestaria',
              allocatedAmount: Number(item.allocatedAmount),
            }))
        : [];

      const nowIso = new Date().toISOString();

      await withDbTransaction(async (runner) => {
        await runner.execute(
          `UPDATE budgets
           SET name = $1, scope_type = $2, club_id = $3, fiscal_year = $4, allocated_amount = $5,
               notes = $6, status = $7, updated_at = $8
           WHERE id = $9`,
          [name.slice(0, 140), scopeType, clubId, fiscalYear, allocatedAmount, notes, status, nowIso, budgetId]
        );

        if (shouldReplaceItems) {
          await runner.execute('DELETE FROM budget_items WHERE budget_id = $1', [budgetId]);
          for (const item of sanitizedItems) {
            await runner.execute(
              `INSERT INTO budget_items (id, budget_id, category_id, category_name, description, allocated_amount)
               VALUES ($1, $2, $3, $4, $5, $6)`,
              [
                serverSafeId('bi'),
                budgetId,
                item.categoryId,
                item.categoryName,
                item.description,
                item.allocatedAmount,
              ]
            );
          }
        }

        await runner.execute(
          `INSERT INTO audit_logs (id, action, entity_type, entity_id, club_id, summary, before_summary, after_summary, actor_uid, actor_name, actor_role, created_at)
           VALUES ($1, 'ACTUALIZACION_PRESUPUESTO', 'budget', $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            serverSafeId('aud'),
            budgetId,
            clubId,
            `Presupuesto actualizado: ${name} (RD$ ${allocatedAmount.toFixed(2)})`,
            `Nombre: ${String(prev.name)} · Monto: RD$ ${Number(prev.allocated_amount).toFixed(2)} · Estado: ${String(prev.status)}`,
            `Nombre: ${name} · Monto: RD$ ${allocatedAmount.toFixed(2)} · Estado: ${status}`,
            actor.uid,
            actor.displayName,
            actor.role,
            nowIso,
          ]
        );
      });

      res.json({ ok: true, id: budgetId });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error actualizando presupuesto.' });
    }
  });

  app.post('/api/users', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const actor = req.authUser!;
      const perms = getRolePermissions(actor.role, actor.clubId);
      if (!perms.canManageUsers) {
        res.status(403).json({ error: 'Solo el Administrador general puede crear usuarios.' });
        return;
      }

      const username = normalizeUsername(req.body?.username || '');
      const displayName = String(req.body?.displayName || '').trim();
      const role = String(req.body?.role || 'tesorero_club') as RoleType;
      const clubId = String(req.body?.clubId || 'ministerio-franconia');
      const password = String(req.body?.password || '');
      const active = req.body?.active !== false;

      if (!isValidUsername(username)) {
        res.status(400).json({
          error: 'El nombre de usuario debe tener entre 3 y 40 caracteres (letras minúsculas, números, punto, guion o guion bajo).',
        });
        return;
      }
      if (displayName.length < 2) {
        res.status(400).json({ error: 'Ingresa el nombre completo o cargo del usuario.' });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({ error: 'La contraseña debe tener entre 6 y 128 caracteres.' });
        return;
      }

      const existing = await dbQuery<{ uid: string }>('SELECT uid FROM users WHERE username = $1', [username]);
      if (existing.length > 0) {
        res.status(409).json({ error: `El nombre de usuario "${username}" ya existe.` });
        return;
      }

      const uid = serverSafeId('usr');
      const nowIso = new Date().toISOString();

      await withDbTransaction(async (runner) => {
        await runner.execute(
          `INSERT INTO users (uid, username, email, display_name, phone, role, club_id, active, password_hash, assigned_by_uid, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            uid,
            username,
            `${username}@franconia.local`,
            displayName.slice(0, 120),
            '',
            role,
            clubId,
            active ? 1 : 0,
            hashPassword(password),
            actor.uid,
            nowIso,
            nowIso,
          ]
        );

        await runner.execute(
          `INSERT INTO audit_logs (id, action, entity_type, entity_id, club_id, summary, after_summary, actor_uid, actor_name, actor_role, created_at)
           VALUES ($1, 'CREACION_USUARIO', 'user', $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            serverSafeId('aud'),
            uid,
            clubId,
            `Usuario creado: @${username} (${displayName})`,
            `Rol: ${role} · Club: ${clubId}`,
            actor.uid,
            actor.displayName,
            actor.role,
            nowIso,
          ]
        );
      });

      res.status(201).json({
        user: {
          uid,
          username,
          email: `${username}@franconia.local`,
          displayName,
          phone: '',
          role,
          clubId,
          active,
          assignedByUid: actor.uid,
          updatedAt: nowIso,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error creando usuario.' });
    }
  });

  app.patch('/api/users/:uid', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const actor = req.authUser!;
      const perms = getRolePermissions(actor.role, actor.clubId);
      if (!perms.canManageUsers) {
        res.status(403).json({ error: 'Solo el Administrador general puede editar permisos.' });
        return;
      }

      const targetUid = String(req.params.uid || '');
      const existingRows = await dbQuery<DbUserRow>('SELECT * FROM users WHERE uid = $1', [targetUid]);
      if (existingRows.length === 0) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      const prev = existingRows[0];

      const role = (req.body?.role || prev.role) as RoleType;
      const clubId = String(req.body?.clubId || prev.club_id);
      const active = typeof req.body?.active === 'boolean' ? req.body.active : Boolean(prev.active);
      const displayName = req.body?.displayName ? String(req.body.displayName).trim() : prev.display_name;
      const newPassword = req.body?.newPassword ? String(req.body.newPassword) : '';

      if (newPassword && (newPassword.length < 6 || newPassword.length > 128)) {
        res.status(400).json({ error: 'La nueva contraseña debe tener entre 6 y 128 caracteres.' });
        return;
      }

      const nowIso = new Date().toISOString();
      await withDbTransaction(async (runner) => {
        if (newPassword) {
          await runner.execute(
            `UPDATE users SET role = $1, club_id = $2, active = $3, display_name = $4, password_hash = $5, assigned_by_uid = $6, updated_at = $7 WHERE uid = $8`,
            [role, clubId, active ? 1 : 0, displayName, hashPassword(newPassword), actor.uid, nowIso, targetUid]
          );
        } else {
          await runner.execute(
            `UPDATE users SET role = $1, club_id = $2, active = $3, display_name = $4, assigned_by_uid = $5, updated_at = $6 WHERE uid = $7`,
            [role, clubId, active ? 1 : 0, displayName, actor.uid, nowIso, targetUid]
          );
        }

        if (!active) {
          await runner.execute('DELETE FROM sessions WHERE user_id = $1', [targetUid]);
        }

        await runner.execute(
          `INSERT INTO audit_logs (id, action, entity_type, entity_id, club_id, summary, before_summary, after_summary, actor_uid, actor_name, actor_role, created_at)
           VALUES ($1, 'ACTUALIZACION_ROL', 'user', $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            serverSafeId('aud'),
            targetUid,
            clubId,
            `Permisos actualizados para @${prev.username}: ${role} (${active ? 'activo' : 'inactivo'})${newPassword ? ' + contraseña actualizada' : ''}`,
            `Rol: ${prev.role} · Club: ${prev.club_id}`,
            `Rol: ${role} · Club: ${clubId}`,
            actor.uid,
            actor.displayName,
            actor.role,
            nowIso,
          ]
        );
      });

      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error actualizando usuario.' });
    }
  });

  app.patch('/api/profile', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const actor = req.authUser!;
      const displayName = String(req.body?.displayName || '').trim().slice(0, 120);
      const phone = String(req.body?.phone || '').trim().slice(0, 40);
      if (displayName.length < 2) {
        res.status(400).json({ error: 'Ingresa un nombre válido.' });
        return;
      }
      const nowIso = new Date().toISOString();
      await dbExecute('UPDATE users SET display_name = $1, phone = $2, updated_at = $3 WHERE uid = $4', [
        displayName,
        phone,
        nowIso,
        actor.uid,
      ]);
      res.json({ ok: true, displayName, phone });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error actualizando perfil.' });
    }
  });

  app.put('/api/organization', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const actor = req.authUser!;
      const perms = getRolePermissions(actor.role, actor.clubId);
      if (!perms.canConfigureOrg) {
        res.status(403).json({ error: 'Solo el Administrador general puede configurar la organización.' });
        return;
      }
      const org = req.body || {};
      const nowIso = new Date().toISOString();
      await withDbTransaction(async (runner) => {
        await runner.execute(
          `UPDATE organizations SET name = $1, church_name = $2, association = $3, fiscal_year = $4, updated_at = $5 WHERE id = $6`,
          [
            String(org.name || '').trim().slice(0, 140),
            String(org.churchName || '').trim().slice(0, 140),
            String(org.association || '').trim().slice(0, 140),
            Number(org.fiscalYear || 2026),
            nowIso,
            String(org.id || 'franconia'),
          ]
        );
        await runner.execute(
          `INSERT INTO audit_logs (id, action, entity_type, entity_id, club_id, summary, actor_uid, actor_name, actor_role, created_at)
           VALUES ($1, 'CONFIGURACION_ORG', 'organization', $2, 'ministerio-franconia', $3, $4, $5, $6, $7)`,
          [
            serverSafeId('aud'),
            String(org.id || 'franconia'),
            `Actualización de configuración institucional (${String(org.name || '')})`,
            actor.uid,
            actor.displayName,
            actor.role,
            nowIso,
          ]
        );
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error actualizando organización.' });
    }
  });

  app.post('/api/categories', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const actor = req.authUser!;
      const perms = getRolePermissions(actor.role, actor.clubId);
      if (!perms.canManageCategories) {
        res.status(403).json({ error: 'Sin permisos para administrar categorías.' });
        return;
      }
      const cat = req.body || {};
      const id = String(cat.id || '').trim();
      const name = String(cat.name || '').trim();
      const type = cat.type === 'egreso' ? 'egreso' : 'ingreso';
      const description = String(cat.description || '').trim().slice(0, 240);
      const active = cat.active !== false;
      if (!id || name.length < 2) {
        res.status(400).json({ error: 'ID y nombre de categoría válidos son requeridos.' });
        return;
      }

      const nowIso = new Date().toISOString();
      await withDbTransaction(async (runner) => {
        const existing = await runner.query<{ id: string }>(
          'SELECT id FROM transaction_categories WHERE id = $1',
          [id]
        );
        if (existing.length > 0) {
          await runner.execute(
            `UPDATE transaction_categories SET name = $1, type = $2, description = $3, active = $4 WHERE id = $5`,
            [name, type, description, active ? 1 : 0, id]
          );
        } else {
          await runner.execute(
            `INSERT INTO transaction_categories (id, name, type, description, active) VALUES ($1, $2, $3, $4, $5)`,
            [id, name, type, description, active ? 1 : 0]
          );
        }

        await runner.execute(
          `INSERT INTO audit_logs (id, action, entity_type, entity_id, club_id, summary, actor_uid, actor_name, actor_role, created_at)
           VALUES ($1, 'CATEGORIA_CONTABLE', 'category', $2, 'ministerio-franconia', $3, $4, $5, $6, $7)`,
          [
            serverSafeId('aud'),
            id,
            `Categoría guardada: ${name} (${type})`,
            actor.uid,
            actor.displayName,
            actor.role,
            nowIso,
          ]
        );
      });

      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error guardando categoría.' });
    }
  });

  app.post('/api/periods', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const actor = req.authUser!;
      const perms = getRolePermissions(actor.role, actor.clubId);
      if (!perms.canClosePeriods) {
        res.status(403).json({ error: 'Sin permisos para abrir o cerrar períodos contables.' });
        return;
      }
      const p = req.body || {};
      const id = String(p.id || p.periodKey || '').trim();
      const periodKey = String(p.periodKey || id).trim();
      const periodType = p.periodType === 'anual' ? 'anual' : 'mensual';
      const year = Number(p.year || new Date().getFullYear());
      const month = periodType === 'mensual' && p.month ? Number(p.month) : null;
      const status = p.status === 'cerrado' ? 'cerrado' : 'abierto';
      const notes = String(p.notes || '').trim().slice(0, 300);
      const nowIso = new Date().toISOString();

      await withDbTransaction(async (runner) => {
        const existing = await runner.query<{ id: string }>(
          'SELECT id FROM accounting_periods WHERE id = $1',
          [id]
        );
        if (existing.length > 0) {
          await runner.execute(
            `UPDATE accounting_periods SET status = $1, notes = $2, closed_by_uid = $3, closed_by_name = $4, closed_at = $5 WHERE id = $6`,
            [
              status,
              notes,
              status === 'cerrado' ? actor.uid : null,
              status === 'cerrado' ? actor.displayName : null,
              status === 'cerrado' ? nowIso : null,
              id,
            ]
          );
        } else {
          await runner.execute(
            `INSERT INTO accounting_periods (id, period_key, period_type, year, month, status, notes, closed_by_uid, closed_by_name, closed_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
            [
              id,
              periodKey,
              periodType,
              year,
              month,
              status,
              notes,
              status === 'cerrado' ? actor.uid : null,
              status === 'cerrado' ? actor.displayName : null,
              status === 'cerrado' ? nowIso : null,
            ]
          );
        }

        await runner.execute(
          `INSERT INTO audit_logs (id, action, entity_type, entity_id, club_id, summary, actor_uid, actor_name, actor_role, created_at)
           VALUES ($1, $2, 'accounting_period', $3, 'ministerio-franconia', $4, $5, $6, $7, $8)`,
          [
            serverSafeId('aud'),
            status === 'cerrado' ? 'CIERRE_PERIODO' : 'APERTURA_PERIODO',
            id,
            `Período ${periodKey} (${periodType}) marcado como ${status}`,
            actor.uid,
            actor.displayName,
            actor.role,
            nowIso,
          ]
        );
      });

      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error guardando período.' });
    }
  });

  return app;
}
