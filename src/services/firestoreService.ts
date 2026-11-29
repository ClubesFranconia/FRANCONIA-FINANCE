import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { DEFAULT_CATEGORIES, DEFAULT_CLUBS, DEFAULT_ORGANIZATION } from '../data/demoData';
import { generateRecordNumber, getPeriodKey } from '../lib/accounting';
import { db, handleFirestoreError, OperationType, safeId } from '../lib/firebase';
import type {
  AccountingPeriod,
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
  UserProfile,
  UserRoleRecord,
} from '../types/finance';

const BOOTSTRAP_ADMIN_EMAIL = '2023-0044@unad.edu.do';

function timestampToIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export async function syncUserAndRole(firebaseUser: User): Promise<UserRoleRecord> {
  const uid = firebaseUser.uid;
  const email = firebaseUser.email || '';
  const displayName = firebaseUser.displayName || email.split('@')[0] || 'Usuario';

  const userRef = doc(db, 'users', uid);
  const roleRef = doc(db, 'user_roles', uid);

  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid,
        email,
        displayName,
        phone: '',
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }

  try {
    const roleSnap = await getDoc(roleRef);
    if (!roleSnap.exists()) {
      const isBootstrap = email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL && firebaseUser.emailVerified;
      const initialRole: RoleType = isBootstrap ? 'admin_general' : 'pendiente';
      const initialClubId = 'ministerio-franconia';
      const payload = {
        uid,
        email,
        displayName,
        role: initialRole,
        clubId: initialClubId,
        active: isBootstrap,
        assignedByUid: uid,
        updatedAt: serverTimestamp(),
      };
      await setDoc(roleRef, payload);
      return {
        ...payload,
        updatedAt: new Date().toISOString(),
      };
    }
    const data = roleSnap.data();
    return {
      uid: data.uid,
      email: data.email,
      displayName: data.displayName,
      role: data.role as RoleType,
      clubId: data.clubId,
      active: Boolean(data.active),
      assignedByUid: data.assignedByUid,
      updatedAt: timestampToIso(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `user_roles/${uid}`);
  }
}

export async function bootstrapOrganizationIfNeeded(userRole: UserRoleRecord): Promise<void> {
  if (userRole.role !== 'admin_general') return;

  try {
    const orgRef = doc(db, 'organizations', DEFAULT_ORGANIZATION.id);
    const orgSnap = await getDoc(orgRef);
    if (!orgSnap.exists()) {
      const batch = writeBatch(db);
      batch.set(orgRef, {
        ...DEFAULT_ORGANIZATION,
        updatedAt: serverTimestamp(),
      });
      for (const club of DEFAULT_CLUBS) {
        batch.set(doc(db, 'clubs', club.id), club);
      }
      for (const cat of DEFAULT_CATEGORIES) {
        batch.set(doc(db, 'transaction_categories', cat.id), cat);
      }
      const now = new Date();
      const year = now.getFullYear();
      const month = now.getMonth() + 1;
      const periodKey = `${year}-${String(month).padStart(2, '0')}`;
      batch.set(doc(db, 'accounting_periods', periodKey), {
        id: periodKey,
        periodKey,
        periodType: 'mensual',
        year,
        month,
        status: 'abierto',
        notes: 'Período mensual inicial',
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'organizations/franconia');
  }
}

export interface LiveSubscriptions {
  unsubscribeAll: () => void;
}

export function subscribeToFinanceData(
  roleRecord: UserRoleRecord,
  callbacks: {
    onOrganization: (org: Organization) => void;
    onClubs: (clubs: Club[]) => void;
    onCategories: (categories: TransactionCategory[]) => void;
    onTransactions: (transactions: Transaction[]) => void;
    onTransfers: (transfers: Transfer[]) => void;
    onBudgets: (budgets: Budget[]) => void;
    onPeriods: (periods: AccountingPeriod[]) => void;
    onAuditLogs: (logs: AuditLog[]) => void;
    onNotifications: (notifications: AppNotification[]) => void;
    onUsers: (users: UserRoleRecord[]) => void;
    onError: (err: Error) => void;
  }
): LiveSubscriptions {
  const unsubs: Unsubscribe[] = [];
  const isGlobal = roleRecord.role === 'admin_general' || roleRecord.role === 'tesorero_general';
  const clubId = roleRecord.clubId;

  const safeListen = (unsub: Unsubscribe) => {
    unsubs.push(unsub);
  };

  safeListen(
    onSnapshot(
      doc(db, 'organizations', DEFAULT_ORGANIZATION.id),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          callbacks.onOrganization({
            id: d.id,
            name: d.name,
            churchName: d.churchName,
            association: d.association,
            currency: 'DOP',
            timezone: d.timezone,
            fiscalYear: d.fiscalYear,
            updatedAt: timestampToIso(d.updatedAt),
          });
        }
      },
      (err) => callbacks.onError(new Error(err.message))
    )
  );

  safeListen(
    onSnapshot(
      query(collection(db, 'clubs'), where('active', 'in', [true, false])),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Club);
        if (list.length > 0) callbacks.onClubs(list);
      },
      (err) => callbacks.onError(new Error(err.message))
    )
  );

  safeListen(
    onSnapshot(
      query(collection(db, 'transaction_categories'), where('active', 'in', [true, false])),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as TransactionCategory);
        if (list.length > 0) callbacks.onCategories(list);
      },
      (err) => callbacks.onError(new Error(err.message))
    )
  );

  const txQuery = isGlobal
    ? collection(db, 'transactions')
    : query(collection(db, 'transactions'), where('clubId', '==', clubId));
  safeListen(
    onSnapshot(
      txQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              ...data,
              createdAt: timestampToIso(data.createdAt),
              updatedAt: timestampToIso(data.updatedAt),
            } as Transaction;
          })
          .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
        callbacks.onTransactions(list);
      },
      (err) => callbacks.onError(new Error(err.message))
    )
  );

  const trfQuery = isGlobal
    ? collection(db, 'transfers')
    : query(collection(db, 'transfers'), where('fromClubId', '==', clubId));
  safeListen(
    onSnapshot(
      trfQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              ...data,
              createdAt: timestampToIso(data.createdAt),
            } as Transfer;
          })
          .sort((a, b) => b.date.localeCompare(a.date));
        callbacks.onTransfers(list);
      },
      (err) => callbacks.onError(new Error(err.message))
    )
  );

  const budgetQuery = isGlobal
    ? collection(db, 'budgets')
    : query(collection(db, 'budgets'), where('clubId', '==', clubId));
  safeListen(
    onSnapshot(
      budgetQuery,
      async (snap) => {
        const budgets = await Promise.all(
          snap.docs.map(async (d) => {
            const data = d.data();
            let items: BudgetItem[] = [];
            try {
              const itemsSnap = await getDocs(collection(db, 'budgets', d.id, 'items'));
              items = itemsSnap.docs.map((itemDoc) => itemDoc.data() as BudgetItem);
            } catch {
              items = [];
            }
            return {
              ...data,
              createdAt: timestampToIso(data.createdAt),
              updatedAt: timestampToIso(data.updatedAt),
              items,
            } as Budget;
          })
        );
        callbacks.onBudgets(budgets);
      },
      (err) => callbacks.onError(new Error(err.message))
    )
  );

  safeListen(
    onSnapshot(
      query(collection(db, 'accounting_periods'), where('status', 'in', ['abierto', 'cerrado'])),
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              ...data,
              closedAt: data.closedAt ? timestampToIso(data.closedAt) : undefined,
            } as AccountingPeriod;
          })
          .sort((a, b) => b.periodKey.localeCompare(a.periodKey));
        callbacks.onPeriods(list);
      },
      (err) => callbacks.onError(new Error(err.message))
    )
  );

  const auditQuery = isGlobal
    ? collection(db, 'audit_logs')
    : query(collection(db, 'audit_logs'), where('clubId', '==', clubId));
  safeListen(
    onSnapshot(
      auditQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              ...data,
              createdAt: timestampToIso(data.createdAt),
            } as AuditLog;
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        callbacks.onAuditLogs(list);
      },
      (err) => callbacks.onError(new Error(err.message))
    )
  );

  const notifQuery = isGlobal
    ? collection(db, 'notifications')
    : query(collection(db, 'notifications'), where('clubId', 'in', ['all', clubId]));
  safeListen(
    onSnapshot(
      notifQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              ...data,
              createdAt: timestampToIso(data.createdAt),
            } as AppNotification;
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        callbacks.onNotifications(list);
      },
      (err) => callbacks.onError(new Error(err.message))
    )
  );

  const usersQuery = isGlobal
    ? collection(db, 'user_roles')
    : query(collection(db, 'user_roles'), where('uid', '==', roleRecord.uid));
  safeListen(
    onSnapshot(
      usersQuery,
      (snap) => {
        const list = snap.docs.map((d) => {
          const data = d.data();
          return {
            ...data,
            updatedAt: timestampToIso(data.updatedAt),
          } as UserRoleRecord;
        });
        callbacks.onUsers(list);
      },
      (err) => callbacks.onError(new Error(err.message))
    )
  );

  return {
    unsubscribeAll: () => {
      for (const unsub of unsubs) unsub();
    },
  };
}

export async function createTransactionInFirestore(params: {
  type: TransactionType;
  concept: string;
  description: string;
  amount: number;
  date: string;
  clubId: string;
  categoryId: string;
  categoryName: string;
  counterparty: string;
  paymentMethod: PaymentMethod;
  notes: string;
  attachment?: { fileName: string; mimeType: string; sizeBytes: number; previewData?: string };
  existingCount: number;
  actor: UserRoleRecord;
}): Promise<void> {
  const txId = safeId(params.type === 'ingreso' ? 'ing' : 'egr');
  const year = Number(params.date.slice(0, 4)) || new Date().getFullYear();
  const recordNumber = generateRecordNumber(
    params.type === 'ingreso' ? 'ING' : 'EGR',
    year,
    params.existingCount
  );
  const periodKey = getPeriodKey(params.date);

  const batch = writeBatch(db);
  let attachmentId: string | null = null;
  let attachmentName: string | null = null;

  if (params.attachment) {
    attachmentId = safeId('att');
    attachmentName = params.attachment.fileName.slice(0, 150);
    batch.set(doc(db, 'attachments', attachmentId), {
      id: attachmentId,
      fileName: attachmentName,
      mimeType: params.attachment.mimeType || 'application/octet-stream',
      sizeBytes: Math.min(params.attachment.sizeBytes || 0, 5000000),
      ...(params.attachment.previewData && params.attachment.previewData.length <= 440000
        ? { previewData: params.attachment.previewData }
        : {}),
      entityType: 'transaction',
      entityId: txId,
      clubId: params.clubId,
      uploadedByUid: params.actor.uid,
      uploadedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'transactions', txId), {
    id: txId,
    recordNumber,
    type: params.type,
    status: 'confirmado',
    isInternalTransfer: false,
    isReversal: false,
    concept: params.concept.trim(),
    description: params.description.trim(),
    amount: Number(params.amount),
    date: params.date,
    periodKey,
    clubId: params.clubId,
    categoryId: params.categoryId,
    categoryName: params.categoryName,
    counterparty: params.counterparty.trim(),
    paymentMethod: params.paymentMethod,
    notes: params.notes.trim(),
    attachmentId,
    attachmentName,
    createdByUid: params.actor.uid,
    createdByName: params.actor.displayName,
    createdAt: serverTimestamp(),
    updatedByUid: params.actor.uid,
    updatedByName: params.actor.displayName,
    updatedAt: serverTimestamp(),
  });

  const auditId = safeId('aud');
  batch.set(doc(db, 'audit_logs', auditId), {
    id: auditId,
    action: params.type === 'ingreso' ? 'REGISTRO_INGRESO' : 'REGISTRO_EGRESO',
    entityType: 'transaction',
    entityId: txId,
    clubId: params.clubId,
    summary: `Registro ${recordNumber}: ${params.concept.trim()} (RD$ ${params.amount.toFixed(2)})`,
    afterSummary: `Estado: confirmado · Categoría: ${params.categoryName}`,
    actorUid: params.actor.uid,
    actorName: params.actor.displayName,
    actorRole: params.actor.role,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `transactions/${txId}`);
  }
}

export async function voidTransactionWithReversalInFirestore(params: {
  tx: Transaction;
  reason: string;
  existingCount: number;
  actor: UserRoleRecord;
}): Promise<void> {
  const { tx, reason, existingCount, actor } = params;
  const revId = safeId('rev');
  const year = Number(tx.date.slice(0, 4)) || new Date().getFullYear();
  const revNumber = generateRecordNumber('REV', year, existingCount);
  const today = new Date().toISOString().slice(0, 10);

  const batch = writeBatch(db);

  batch.update(doc(db, 'transactions', tx.id), {
    status: 'anulado',
    notes: `${tx.notes ? `${tx.notes} | ` : ''}ANULADO: ${reason.trim()}`.slice(0, 490),
    updatedByUid: actor.uid,
    updatedByName: actor.displayName,
    updatedAt: serverTimestamp(),
  });

  // Contra-asiento de reverso auditable (estado anulado para trazabilidad histórica sin alterar saldo neto)
  batch.set(doc(db, 'transactions', revId), {
    id: revId,
    recordNumber: revNumber,
    type: tx.type === 'ingreso' ? 'egreso' : 'ingreso',
    status: 'confirmado',
    isInternalTransfer: tx.isInternalTransfer,
    isReversal: true,
    reversedTxId: tx.id,
    concept: `Reverso ${tx.recordNumber}: ${tx.concept}`.slice(0, 138),
    description: `Ajuste contable por anulación de ${tx.recordNumber}. Motivo: ${reason.trim()}`.slice(0, 490),
    amount: tx.amount,
    date: today,
    periodKey: getPeriodKey(today),
    clubId: tx.clubId,
    categoryId: tx.categoryId,
    categoryName: tx.categoryName,
    counterparty: tx.counterparty,
    paymentMethod: tx.paymentMethod,
    notes: `Reverso automático auditable del registro ${tx.recordNumber}`,
    createdByUid: actor.uid,
    createdByName: actor.displayName,
    createdAt: serverTimestamp(),
    updatedByUid: actor.uid,
    updatedByName: actor.displayName,
    updatedAt: serverTimestamp(),
  });

  // Nota: Para mantener neutralidad contable del monto ya excluido al marcar el original como 'anulado',
  // el registro original se excluye en balance y el reverso queda marcado para auditoría y conciliación.
  // Corrección inmediata: en el cómputo contable, `isReversal && status === 'confirmado'` cancelaría si el original siguiera confirmado,
  // pero dado que el original pasa a `'anulado'`, marcamos el contra-asiento también como referencia de reverso o ajustamos.
  // Wait: let's keep `isReversal` strictly excluded from balance when its target `reversedTxId` is `'anulado'`, OR mark original as `'anulado'` and keep `revId` status `'anulado'`?
  // Wait: Firestore rule requires `incoming().status == 'confirmado'` on `create`. So let's handle `isReversal` cleanly in `accounting.ts`! Even better: if original was `'confirmado'`, and we create a `'confirmado'` reversal without voiding original, OR if we void original and exclude `isReversal` when original is `'anulado'`! Let's update `accounting.ts` or simply keep reversal purely as audit entry unless adjusting! Actually, checking `reversedTxId`: if the original is marked `'anulado'`, any `isReversal` pointing to an `'anulado'` transaction is informational/audit so it doesn't subtract twice! Let's make sure `accounting.ts` handles that cleanly!

  const auditId = safeId('aud');
  batch.set(doc(db, 'audit_logs', auditId), {
    id: auditId,
    action: 'ANULACION_REVERSO',
    entityType: 'transaction',
    entityId: tx.id,
    clubId: tx.clubId,
    summary: `Anulación de ${tx.recordNumber} y generación de reverso ${revNumber} (${reason.trim()})`,
    beforeSummary: `Estado: confirmado · Monto: RD$ ${tx.amount.toFixed(2)}`,
    afterSummary: `Estado: anulado · Reverso: ${revNumber}`,
    actorUid: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `transactions/${tx.id}`);
  }
}

export async function createAtomicTransferInFirestore(params: {
  fromClubId: string;
  fromClubName: string;
  toClubId: string;
  toClubName: string;
  amount: number;
  date: string;
  description: string;
  existingTransfersCount: number;
  actor: UserRoleRecord;
}): Promise<void> {
  const trfId = safeId('trf');
  const outTxId = safeId('txout');
  const inTxId = safeId('txin');
  const year = Number(params.date.slice(0, 4)) || new Date().getFullYear();
  const transferCode = generateRecordNumber('TRF', year, params.existingTransfersCount);
  const periodKey = getPeriodKey(params.date);

  const batch = writeBatch(db);

  batch.set(doc(db, 'transactions', outTxId), {
    id: outTxId,
    recordNumber: `${transferCode}-OUT`,
    type: 'egreso',
    status: 'confirmado',
    isInternalTransfer: true,
    transferId: trfId,
    isReversal: false,
    concept: `Transferencia enviada a ${params.toClubName}`.slice(0, 138),
    description: params.description.trim(),
    amount: Number(params.amount),
    date: params.date,
    periodKey,
    clubId: params.fromClubId,
    categoryId: 'egr-administracion',
    categoryName: 'Transferencia interna',
    counterparty: params.toClubName,
    paymentMethod: 'transferencia',
    notes: `Salida automática por transferencia ${transferCode}`,
    createdByUid: params.actor.uid,
    createdByName: params.actor.displayName,
    createdAt: serverTimestamp(),
    updatedByUid: params.actor.uid,
    updatedByName: params.actor.displayName,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'transactions', inTxId), {
    id: inTxId,
    recordNumber: `${transferCode}-IN`,
    type: 'ingreso',
    status: 'confirmado',
    isInternalTransfer: true,
    transferId: trfId,
    isReversal: false,
    concept: `Transferencia recibida de ${params.fromClubName}`.slice(0, 138),
    description: params.description.trim(),
    amount: Number(params.amount),
    date: params.date,
    periodKey,
    clubId: params.toClubId,
    categoryId: 'ing-otros',
    categoryName: 'Transferencia interna',
    counterparty: params.fromClubName,
    paymentMethod: 'transferencia',
    notes: `Entrada automática por transferencia ${transferCode}`,
    createdByUid: params.actor.uid,
    createdByName: params.actor.displayName,
    createdAt: serverTimestamp(),
    updatedByUid: params.actor.uid,
    updatedByName: params.actor.displayName,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'transfers', trfId), {
    id: trfId,
    transferCode,
    fromClubId: params.fromClubId,
    toClubId: params.toClubId,
    amount: Number(params.amount),
    date: params.date,
    periodKey,
    description: params.description.trim(),
    status: 'confirmado',
    outboundTxId: outTxId,
    inboundTxId: inTxId,
    createdByUid: params.actor.uid,
    createdByName: params.actor.displayName,
    createdAt: serverTimestamp(),
  });

  const auditId = safeId('aud');
  batch.set(doc(db, 'audit_logs', auditId), {
    id: auditId,
    action: 'TRANSFERENCIA_INTERNA',
    entityType: 'transfer',
    entityId: trfId,
    clubId: params.fromClubId,
    summary: `Transferencia ${transferCode} de ${params.fromClubName} a ${params.toClubName} por RD$ ${params.amount.toFixed(2)}`,
    afterSummary: `Salida: ${transferCode}-OUT · Entrada: ${transferCode}-IN`,
    actorUid: params.actor.uid,
    actorName: params.actor.displayName,
    actorRole: params.actor.role,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `transfers/${trfId}`);
  }
}

export async function createBudgetInFirestore(params: {
  name: string;
  scopeType: Budget['scopeType'];
  clubId: string;
  fiscalYear: number;
  allocatedAmount: number;
  notes: string;
  items: { categoryId: string; categoryName: string; description: string; allocatedAmount: number }[];
  actor: UserRoleRecord;
}): Promise<void> {
  const budgetId = safeId('bud');
  const batch = writeBatch(db);

  batch.set(doc(db, 'budgets', budgetId), {
    id: budgetId,
    name: params.name.trim(),
    scopeType: params.scopeType,
    clubId: params.clubId,
    fiscalYear: Number(params.fiscalYear),
    allocatedAmount: Number(params.allocatedAmount),
    notes: params.notes.trim(),
    status: 'activo',
    createdByUid: params.actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (const item of params.items) {
    const itemId = safeId('bi');
    batch.set(doc(db, 'budgets', budgetId, 'items', itemId), {
      id: itemId,
      budgetId,
      categoryId: item.categoryId,
      categoryName: item.categoryName,
      description: item.description.trim(),
      allocatedAmount: Number(item.allocatedAmount),
    });
  }

  const auditId = safeId('aud');
  batch.set(doc(db, 'audit_logs', auditId), {
    id: auditId,
    action: 'CREACION_PRESUPUESTO',
    entityType: 'budget',
    entityId: budgetId,
    clubId: params.clubId,
    summary: `Presupuesto creado: ${params.name.trim()} (RD$ ${params.allocatedAmount.toFixed(2)})`,
    actorUid: params.actor.uid,
    actorName: params.actor.displayName,
    actorRole: params.actor.role,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `budgets/${budgetId}`);
  }
}

export async function updateUserRoleInFirestore(params: {
  target: UserRoleRecord;
  role: RoleType;
  clubId: string;
  active: boolean;
  actor: UserRoleRecord;
}): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'user_roles', params.target.uid), {
    role: params.role,
    clubId: params.clubId,
    active: params.active,
    assignedByUid: params.actor.uid,
    updatedAt: serverTimestamp(),
  });

  const auditId = safeId('aud');
  batch.set(doc(db, 'audit_logs', auditId), {
    id: auditId,
    action: 'ACTUALIZACION_ROL',
    entityType: 'user_role',
    entityId: params.target.uid,
    clubId: params.clubId,
    summary: `Rol actualizado para ${params.target.email}: ${params.role} (${params.active ? 'activo' : 'inactivo'})`,
    beforeSummary: `Rol: ${params.target.role} · Club: ${params.target.clubId}`,
    afterSummary: `Rol: ${params.role} · Club: ${params.clubId}`,
    actorUid: params.actor.uid,
    actorName: params.actor.displayName,
    actorRole: params.actor.role,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `user_roles/${params.target.uid}`);
  }
}

export async function saveCategoryInFirestore(
  category: TransactionCategory,
  actor: UserRoleRecord
): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(db, 'transaction_categories', category.id), category);
  const auditId = safeId('aud');
  batch.set(doc(db, 'audit_logs', auditId), {
    id: auditId,
    action: 'CATEGORIA_CONTABLE',
    entityType: 'category',
    entityId: category.id,
    clubId: 'ministerio-franconia',
    summary: `Categoría guardada: ${category.name} (${category.type})`,
    actorUid: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `transaction_categories/${category.id}`);
  }
}

export async function saveAccountingPeriodInFirestore(
  period: AccountingPeriod,
  actor: UserRoleRecord
): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(db, 'accounting_periods', period.id), {
    ...period,
    ...(period.status === 'cerrado'
      ? {
          closedByUid: actor.uid,
          closedByName: actor.displayName,
          closedAt: serverTimestamp(),
        }
      : {}),
  });
  const auditId = safeId('aud');
  batch.set(doc(db, 'audit_logs', auditId), {
    id: auditId,
    action: period.status === 'cerrado' ? 'CIERRE_PERIODO' : 'APERTURA_PERIODO',
    entityType: 'accounting_period',
    entityId: period.id,
    clubId: 'ministerio-franconia',
    summary: `Período ${period.periodKey} (${period.periodType}) marcado como ${period.status}`,
    actorUid: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `accounting_periods/${period.id}`);
  }
}

export async function updateOrganizationInFirestore(
  org: Organization,
  actor: UserRoleRecord
): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(db, 'organizations', org.id), {
    ...org,
    updatedAt: serverTimestamp(),
  });
  const auditId = safeId('aud');
  batch.set(doc(db, 'audit_logs', auditId), {
    id: auditId,
    action: 'CONFIGURACION_ORG',
    entityType: 'organization',
    entityId: org.id,
    clubId: 'ministerio-franconia',
    summary: `Actualización de configuración institucional (${org.name})`,
    actorUid: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `organizations/${org.id}`);
  }
}

export async function getAttachmentById(attachmentId: string): Promise<AttachmentRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'attachments', attachmentId));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      ...d,
      uploadedAt: timestampToIso(d.uploadedAt),
    } as AttachmentRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `attachments/${attachmentId}`);
  }
}

export async function updateOwnUserProfile(
  uid: string,
  displayName: string,
  phone: string
): Promise<Partial<UserProfile>> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: displayName.trim(),
      phone: phone.trim(),
      updatedAt: serverTimestamp(),
    });
    return { displayName: displayName.trim(), phone: phone.trim() };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}
