import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  isValidUsername,
  normalizeUsername,
  verifyPassword,
} from './auth.ts';

test('normalizeUsername and isValidUsername enforce clean handles', () => {
  assert.equal(normalizeUsername('  Javerim_2026  '), 'javerim_2026');
  assert.equal(isValidUsername('franconia'), true);
  assert.equal(isValidUsername('javerim'), true);
  assert.equal(isValidUsername('delfines'), true);
  assert.equal(isValidUsername('hawks'), true);
  assert.equal(isValidUsername('ab'), false);
  assert.equal(isValidUsername('bad user'), false);
  assert.equal(isValidUsername('user@example.com'), false);
});

test('hashPassword and verifyPassword use salted scrypt and reject mismatches', () => {
  const pass = 'ClubFranconia#2026';
  const hash1 = hashPassword(pass);
  const hash2 = hashPassword(pass);

  assert.notEqual(hash1, hash2);
  assert.equal(verifyPassword(pass, hash1), true);
  assert.equal(verifyPassword(pass, hash2), true);
  assert.equal(verifyPassword('WrongPassword', hash1), false);
  assert.equal(verifyPassword(pass, 'malformed-hash'), false);
});

test('session token hashing is deterministic and distinct from raw token', () => {
  const tok = generateSessionToken();
  assert.equal(tok.length, 64);
  const hashed = hashSessionToken(tok);
  assert.equal(hashed.length, 64);
  assert.notEqual(hashed, tok);
  assert.equal(hashSessionToken(tok), hashed);
});

test('Express API first-run admin setup, club user creation, and RBAC scoping', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'franconia-auth-test-'));
  const dbFile = path.join(tmpDir, 'test.sqlite');
  process.env.SQLITE_DB_PATH = dbFile;
  delete process.env.ADMIN_INITIAL_PASSWORD;

  const { createApiApp } = await import('./app.ts');
  const app = createApiApp();
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    // 1. Initial status requires admin setup
    const status1 = await fetch(`${base}/api/auth/status`).then((r) => r.json());
    assert.equal(status1.needsAdminSetup, true);

    // 2. Claim initial admin account
    const adminPass = 'AdminPass!99';
    const setupRes = await fetch(`${base}/api/auth/setup-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'franconia',
        displayName: 'Admin Franconia Test',
        password: adminPass,
      }),
    });
    assert.equal(setupRes.status, 201);
    const setupJson = await setupRes.json();
    assert.equal(setupJson.user.username, 'franconia');
    assert.equal(setupJson.user.role, 'admin_general');
    assert.ok(setupJson.token);

    // 3. Second setup attempt must fail with 409 Conflict
    const setupAgain = await fetch(`${base}/api/auth/setup-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'attacker',
        displayName: 'Attacker',
        password: 'Password123!',
      }),
    });
    assert.equal(setupAgain.status, 409);

    // 4. Create club user for Javerim
    const javerimPass = 'JaverimPass!88';
    const createUserRes = await fetch(`${base}/api/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${setupJson.token}`,
      },
      body: JSON.stringify({
        username: 'javerim',
        displayName: 'Tesorero Javerim',
        role: 'tesorero_club',
        clubId: 'conquistadores-javerim',
        password: javerimPass,
        active: true,
      }),
    });
    assert.equal(createUserRes.status, 201);

    // 5. Admin creates an income transaction for Delfines (another club)
    const txRes = await fetch(`${base}/api/transactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${setupJson.token}`,
      },
      body: JSON.stringify({
        type: 'ingreso',
        concept: 'Cuotas Delfines',
        description: 'Registro prueba',
        amount: 1500,
        date: '2026-11-28',
        clubId: 'aventureros-delfines',
        categoryId: 'ing-cuotas',
        categoryName: 'Cuotas de miembros',
        counterparty: 'Padres Delfines',
        paymentMethod: 'efectivo',
        notes: '',
      }),
    });
    assert.equal(txRes.status, 201);

    // 6. Login as javerim and verify wrong password fails
    const badLogin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'javerim', password: 'wrong' }),
    });
    assert.equal(badLogin.status, 401);

    const javLogin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'javerim', password: javerimPass }),
    });
    assert.equal(javLogin.status, 200);
    const javJson = await javLogin.json();
    assert.equal(javJson.user.clubId, 'conquistadores-javerim');

    // 7. Server-side RBAC: javerim cannot see Delfines transactions and cannot manage users
    const javState = await fetch(`${base}/api/finance/state`, {
      headers: { Authorization: `Bearer ${javJson.token}` },
    }).then((r) => r.json());
    assert.equal(javState.transactions.length, 0);

    const javForbiddenUser = await fetch(`${base}/api/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${javJson.token}`,
      },
      body: JSON.stringify({
        username: 'hawks',
        displayName: 'Hawks',
        role: 'tesorero_club',
        clubId: 'guias-hawks',
        password: 'Password123!',
      }),
    });
    assert.equal(javForbiddenUser.status, 403);

    // 8. Javerim can create and edit a budget for Conquistadores Javerim (verifies perms.canManageBudgets)
    const budRes = await fetch(`${base}/api/budgets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${javJson.token}`,
      },
      body: JSON.stringify({
        name: 'Camporee Javerim',
        scopeType: 'camporee',
        clubId: 'conquistadores-javerim',
        fiscalYear: 2026,
        allocatedAmount: 10000,
        notes: '',
        items: [],
      }),
    });
    assert.equal(budRes.status, 201);
    const budJson = await budRes.json();

    const editBudRes = await fetch(`${base}/api/budgets/${budJson.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${javJson.token}`,
      },
      body: JSON.stringify({
        name: 'Camporee Javerim Actualizado',
        scopeType: 'campamento',
        clubId: 'aventureros-delfines', // Must be ignored/forced to Javerim for club treasurer
        fiscalYear: 2026,
        allocatedAmount: 15500,
        status: 'cerrado',
        notes: 'Ajuste aprobado por directiva',
        items: [
          {
            categoryId: 'egr-materiales',
            categoryName: 'Materiales',
            description: 'Carpas y sogas',
            allocatedAmount: 5500,
          },
        ],
      }),
    });
    assert.equal(editBudRes.status, 200);

    const stateAfterEdit = await fetch(`${base}/api/finance/state`, {
      headers: { Authorization: `Bearer ${javJson.token}` },
    }).then((r) => r.json());
    const updatedBudget = stateAfterEdit.budgets.find((b: { id: string }) => b.id === budJson.id);
    assert.equal(updatedBudget.name, 'Camporee Javerim Actualizado');
    assert.equal(updatedBudget.scopeType, 'campamento');
    assert.equal(updatedBudget.clubId, 'conquistadores-javerim');
    assert.equal(updatedBudget.allocatedAmount, 15500);
    assert.equal(updatedBudget.status, 'cerrado');
    assert.equal(updatedBudget.notes, 'Ajuste aprobado por directiva');
    assert.equal(updatedBudget.items.length, 1);
    assert.equal(updatedBudget.items[0].allocatedAmount, 5500);
    assert.ok(
      stateAfterEdit.auditLogs.some(
        (l: { action: string; entityId: string }) =>
          l.action === 'ACTUALIZACION_PRESUPUESTO' && l.entityId === budJson.id
      )
    );

    // Admin creates a budget for another club; Javerim must receive 403 editing it
    const otherBudRes = await fetch(`${base}/api/budgets`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${setupJson.token}`,
      },
      body: JSON.stringify({
        name: 'Campamento Delfines',
        scopeType: 'campamento',
        clubId: 'aventureros-delfines',
        fiscalYear: 2026,
        allocatedAmount: 8000,
        notes: '',
        items: [],
      }),
    });
    assert.equal(otherBudRes.status, 201);
    const otherBudJson = await otherBudRes.json();

    const forbiddenEdit = await fetch(`${base}/api/budgets/${otherBudJson.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${javJson.token}`,
      },
      body: JSON.stringify({
        name: 'Intento no autorizado',
        allocatedAmount: 9000,
      }),
    });
    assert.equal(forbiddenEdit.status, 403);

    const missingEdit = await fetch(`${base}/api/budgets/no-existe`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${setupJson.token}`,
      },
      body: JSON.stringify({
        name: 'Inexistente',
        allocatedAmount: 1000,
      }),
    });
    assert.equal(missingEdit.status, 404);

    // 9. Javerim can record income in Caja General, replenish Caja Chica, and spend from Caja Chica
    const javIncome = await fetch(`${base}/api/transactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${javJson.token}`,
      },
      body: JSON.stringify({
        type: 'ingreso',
        concept: 'Fondo inicial Javerim',
        description: '',
        amount: 5000,
        date: '2026-11-28',
        clubId: 'conquistadores-javerim',
        categoryId: 'ing-cuotas',
        categoryName: 'Cuotas de miembros',
        counterparty: 'Padres Javerim',
        paymentMethod: 'efectivo',
        accountType: 'caja_general',
        notes: '',
      }),
    });
    assert.equal(javIncome.status, 201);

    const replenishRes = await fetch(`${base}/api/transfers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${javJson.token}`,
      },
      body: JSON.stringify({
        fromClubId: 'conquistadores-javerim',
        toClubId: 'conquistadores-javerim',
        fromAccountType: 'caja_general',
        toAccountType: 'caja_chica',
        amount: 1200,
        date: '2026-11-28',
        description: 'Reposición de Caja Chica Javerim',
      }),
    });
    assert.equal(replenishRes.status, 201);

    const javPettyExpense = await fetch(`${base}/api/transactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${javJson.token}`,
      },
      body: JSON.stringify({
        type: 'egreso',
        concept: 'Compra de agua',
        description: '',
        amount: 300,
        date: '2026-11-28',
        clubId: 'conquistadores-javerim',
        categoryId: 'egr-materiales',
        categoryName: 'Materiales',
        counterparty: 'Colmado Local',
        paymentMethod: 'efectivo',
        accountType: 'caja_chica',
        notes: '',
      }),
    });
    assert.equal(javPettyExpense.status, 201);

    const javUpdatedState = await fetch(`${base}/api/finance/state`, {
      headers: { Authorization: `Bearer ${javJson.token}` },
    }).then((r) => r.json());
    assert.equal(javUpdatedState.transfers.length, 1);
    assert.equal(javUpdatedState.transfers[0].fromAccountType, 'caja_general');
    assert.equal(javUpdatedState.transfers[0].toAccountType, 'caja_chica');
    assert.equal(javUpdatedState.transactions.length, 4);

    // 10. Non-admins cannot transfer between clubs: only own accounts or to ministry
    const javToMinistry = await fetch(`${base}/api/transfers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${javJson.token}`,
      },
      body: JSON.stringify({
        fromClubId: 'conquistadores-javerim',
        toClubId: 'ministerio-franconia',
        fromAccountType: 'caja_general',
        toAccountType: 'caja_general',
        amount: 500,
        date: '2026-11-28',
        description: 'Aporte mensual al Ministerio',
      }),
    });
    assert.equal(javToMinistry.status, 201);

    const javToOtherClub = await fetch(`${base}/api/transfers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${javJson.token}`,
      },
      body: JSON.stringify({
        fromClubId: 'conquistadores-javerim',
        toClubId: 'aventureros-delfines',
        fromAccountType: 'caja_general',
        toAccountType: 'caja_general',
        amount: 400,
        date: '2026-11-28',
        description: 'Transferencia entre clubes prohibida',
      }),
    });
    assert.equal(javToOtherClub.status, 403);

    const javFromOtherClub = await fetch(`${base}/api/transfers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${javJson.token}`,
      },
      body: JSON.stringify({
        fromClubId: 'aventureros-delfines',
        toClubId: 'ministerio-franconia',
        fromAccountType: 'caja_general',
        toAccountType: 'caja_general',
        amount: 400,
        date: '2026-11-28',
        description: 'Origen ajeno prohibido',
      }),
    });
    assert.equal(javFromOtherClub.status, 403);

    // Create tesorero_general user and confirm cross-club transfer is also 403
    const tgPass = 'TesGenPass!77';
    const createTgRes = await fetch(`${base}/api/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${setupJson.token}`,
      },
      body: JSON.stringify({
        username: 'tesgen',
        displayName: 'Tesorero General',
        role: 'tesorero_general',
        clubId: 'ministerio-franconia',
        password: tgPass,
        active: true,
      }),
    });
    assert.equal(createTgRes.status, 201);

    const tgLogin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'tesgen', password: tgPass }),
    }).then((r) => r.json());

    const tgCrossClub = await fetch(`${base}/api/transfers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tgLogin.token}`,
      },
      body: JSON.stringify({
        fromClubId: 'ministerio-franconia',
        toClubId: 'conquistadores-javerim',
        fromAccountType: 'caja_general',
        toAccountType: 'caja_general',
        amount: 500,
        date: '2026-11-28',
        description: 'Tesorero general no puede transferir a club',
      }),
    });
    assert.equal(tgCrossClub.status, 403);

    const adminCrossClub = await fetch(`${base}/api/transfers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${setupJson.token}`,
      },
      body: JSON.stringify({
        fromClubId: 'ministerio-franconia',
        toClubId: 'conquistadores-javerim',
        fromAccountType: 'caja_general',
        toAccountType: 'caja_general',
        amount: 500,
        date: '2026-11-28',
        description: 'Transferencia aprobada por admin',
      }),
    });
    assert.equal(adminCrossClub.status, 201);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
    delete process.env.SQLITE_DB_PATH;
  }
});
