import type {
  AccountingPeriod,
  AccountType,
  AppNotification,
  AttachmentRecord,
  AuditLog,
  Budget,
  BudgetScope,
  Club,
  Organization,
  PaymentMethod,
  RoleType,
  Transaction,
  TransactionCategory,
  TransactionType,
  Transfer,
  UserRoleRecord,
} from '../types/finance';

export interface AuthStatusResponse {
  needsAdminSetup: boolean;
  hasEnvAdminPassword: boolean;
  defaultAdminUsername: string;
  isEphemeralVercel: boolean;
}

export interface FinanceStatePayload {
  organization: Organization;
  clubs: Club[];
  categories: TransactionCategory[];
  transactions: Transaction[];
  transfers: Transfer[];
  budgets: Budget[];
  periods: AccountingPeriod[];
  auditLogs: AuditLog[];
  notifications: AppNotification[];
  users: UserRoleRecord[];
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof data?.error === 'string' && data.error
        ? data.error
        : `Error ${res.status} en el servidor.`;
    throw new Error(message);
  }
  return data as T;
}

export function fetchAuthStatus(): Promise<AuthStatusResponse> {
  return apiRequest<AuthStatusResponse>('/api/auth/status');
}

export function setupInitialAdmin(payload: {
  username: string;
  displayName: string;
  password: string;
}): Promise<{ token: string; user: UserRoleRecord }> {
  return apiRequest('/api/auth/setup-admin', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginWithUsername(payload: {
  username: string;
  password: string;
}): Promise<{ token: string; user: UserRoleRecord }> {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function logoutSession(token: string): Promise<{ ok: boolean }> {
  return apiRequest(
    '/api/auth/logout',
    {
      method: 'POST',
    },
    token
  );
}

export function fetchFinanceState(token: string): Promise<FinanceStatePayload> {
  return apiRequest<FinanceStatePayload>('/api/finance/state', {}, token);
}

export function createTransactionApi(
  token: string,
  payload: {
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
    accountType?: AccountType;
    notes: string;
    allowClosedPeriodOverride?: boolean;
    attachment?: { fileName: string; mimeType: string; sizeBytes: number; previewData?: string };
  }
): Promise<{ id: string; recordNumber: string }> {
  return apiRequest(
    '/api/transactions',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function voidTransactionApi(
  token: string,
  txId: string,
  reason: string
): Promise<{ ok: boolean; revNumber: string }> {
  return apiRequest(
    `/api/transactions/${encodeURIComponent(txId)}/void`,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    },
    token
  );
}

export async function fetchAttachmentApi(
  token: string,
  attachmentId: string
): Promise<AttachmentRecord | null> {
  const data = await apiRequest<{ attachment: AttachmentRecord }>(
    `/api/attachments/${encodeURIComponent(attachmentId)}`,
    {},
    token
  );
  return data.attachment || null;
}

export function createTransferApi(
  token: string,
  payload: {
    fromClubId: string;
    toClubId: string;
    fromAccountType?: AccountType;
    toAccountType?: AccountType;
    amount: number;
    date: string;
    description: string;
  }
): Promise<{ id: string; transferCode: string }> {
  return apiRequest(
    '/api/transfers',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function createBudgetApi(
  token: string,
  payload: {
    name: string;
    scopeType: BudgetScope;
    clubId: string;
    fiscalYear: number;
    allocatedAmount: number;
    notes: string;
    items: { categoryId: string; categoryName: string; description: string; allocatedAmount: number }[];
  }
): Promise<{ id: string }> {
  return apiRequest(
    '/api/budgets',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function updateBudgetApi(
  token: string,
  budgetId: string,
  payload: {
    name: string;
    scopeType: BudgetScope;
    clubId: string;
    fiscalYear: number;
    allocatedAmount: number;
    notes: string;
    status: 'activo' | 'cerrado';
    items: { categoryId: string; categoryName: string; description: string; allocatedAmount: number }[];
  }
): Promise<{ ok: boolean; id: string }> {
  return apiRequest(
    `/api/budgets/${encodeURIComponent(budgetId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function createUserApi(
  token: string,
  payload: {
    username: string;
    displayName: string;
    role: RoleType;
    clubId: string;
    password: string;
    active: boolean;
  }
): Promise<{ user: UserRoleRecord }> {
  return apiRequest(
    '/api/users',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function updateUserApi(
  token: string,
  uid: string,
  payload: {
    role: RoleType;
    clubId: string;
    active: boolean;
    displayName?: string;
    newPassword?: string;
  }
): Promise<{ ok: boolean }> {
  return apiRequest(
    `/api/users/${encodeURIComponent(uid)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function updateProfileApi(
  token: string,
  payload: { displayName: string; phone: string }
): Promise<{ ok: boolean }> {
  return apiRequest(
    '/api/profile',
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function updateOrganizationApi(
  token: string,
  org: Organization
): Promise<{ ok: boolean }> {
  return apiRequest(
    '/api/organization',
    {
      method: 'PUT',
      body: JSON.stringify(org),
    },
    token
  );
}

export function saveCategoryApi(
  token: string,
  cat: TransactionCategory
): Promise<{ ok: boolean }> {
  return apiRequest(
    '/api/categories',
    {
      method: 'POST',
      body: JSON.stringify(cat),
    },
    token
  );
}

export function savePeriodApi(
  token: string,
  period: AccountingPeriod
): Promise<{ ok: boolean }> {
  return apiRequest(
    '/api/periods',
    {
      method: 'POST',
      body: JSON.stringify(period),
    },
    token
  );
}
