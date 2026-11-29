# Especificación de Seguridad — FRANCONIA FINANCE

## 1. Invariantes de Datos y Reglas Contables
1. Ninguna transacción financiera (`transactions`) puede existir con `amount <= 0` ni sin un `clubId` válido existente.
2. Ninguna transacción confirmada ni registro de auditoría (`audit_logs`) ni transferencia (`transfers`) puede eliminarse (`allow delete: if false`). Las correcciones se realizan mediante anulación (`status: 'anulado'`) y contra-asiento de reverso trazable.
3. Un usuario autenticado jamás puede autoasignarse roles elevados (`admin_general`, `tesorero_general`, `director_club`, `tesorero_club`) en `user_roles`; solo `admin_general` (o el administrador inicial verificado) puede modificar roles.
4. Los directores y tesoreros de club únicamente pueden leer documentos cuyo `clubId` coincide con su `clubId` asignado en `user_roles`. Los directores de club tienen acceso de solo lectura financiera (no crean ni anulan movimientos).
5. Todo documento de auditoría es estrictamente inmutable (`update` y `delete` denegados).
6. Todo timestamp de auditoría/creación (`createdAt`, `updatedAt`) en escritura se valida con `request.time`.

## 2. Payloads Adversarios ("Dirty Dozen")
1. **Auto-escalamiento de rol**: Usuario común intenta escribir `role: 'admin_general'` en `/user_roles/{uid}` -> `PERMISSION_DENIED`.
2. **Campo fantasma (Shadow Field)**: Payload de transacción incluye `isApprovedBypass: true` no permitido por `hasOnly()` -> `PERMISSION_DENIED`.
3. **Monto negativo o cero**: Transacción con `amount: -500` o `amount: 0` -> `PERMISSION_DENIED`.
4. **Suplantación de autor (`createdByUid`)**: Usuario A intenta registrar movimiento con `createdByUid: 'otro-uid'` -> `PERMISSION_DENIED`.
5. **Correo no verificado**: Token con `email_verified: false` intentando escribir en `transactions` -> `PERMISSION_DENIED`.
6. **Eliminación directa de movimiento**: Intento de `delete` sobre `/transactions/{txId}` -> `PERMISSION_DENIED`.
7. **Manipulación de auditoría**: Intento de `update` o `delete` sobre `/audit_logs/{logId}` -> `PERMISSION_DENIED`.
8. **Lectura cruzada de club (Director)**: Director de `aventureros-delfines` intenta leer `/transactions/{txId}` de `conquistadores-javerim` -> `PERMISSION_DENIED`.
9. **Escritura por Director de Club**: Director de club intenta crear una transacción en su propio club -> `PERMISSION_DENIED`.
10. **Transferencia circular**: Transferencia con `fromClubId == toClubId` -> `PERMISSION_DENIED`.
11. **Envenenamiento de ID**: ID de documento de 300 caracteres o con caracteres `/` / espacios -> `PERMISSION_DENIED`.
12. **Lectura de PII ajena**: Usuario no administrador intenta hacer `get` sobre `/users/{otroUid}` -> `PERMISSION_DENIED`.
