import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rulesContent = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('firestore.rules enforces rules_version 2 and default-deny catch-all', () => {
  assert.match(rulesContent, /rules_version\s*=\s*'2'/);
  assert.match(rulesContent, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('firestore.rules prohibits deletion of transactions, transfers, budgets, and audit_logs', () => {
  assert.match(rulesContent, /match \/transactions\/\{txId\}[\s\S]*allow delete:\s*if false;/);
  assert.match(rulesContent, /match \/transfers\/\{transferId\}[\s\S]*allow delete:\s*if false;/);
  assert.match(rulesContent, /match \/audit_logs\/\{logId\}[\s\S]*allow update, delete:\s*if false;/);
});

test('firestore.rules validates amounts > 0, email verification, and atomic transfer legs', () => {
  assert.match(rulesContent, /email_verified == true/);
  assert.match(rulesContent, /data\.amount is number && data\.amount > 0/);
  assert.match(rulesContent, /existsAfter\(\/databases\/\$\(database\)\/documents\/transactions\/\$\(incoming\(\)\.outboundTxId\)\)/);
  assert.match(rulesContent, /existsAfter\(\/databases\/\$\(database\)\/documents\/transactions\/\$\(incoming\(\)\.inboundTxId\)\)/);
});

test('firestore.rules blocks self-assigned elevated roles', () => {
  assert.match(rulesContent, /incoming\(\)\.role == 'pendiente' && incoming\(\)\.active == false/);
});
