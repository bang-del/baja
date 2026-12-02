# Security Specification — AB Fertilizer Lab (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Single-Owner Isolation**: Every document across all 9 collections (`materials`, `formulas`, `formula_versions`, `productions`, `inventory_transactions`, `suppliers`, `price_history`, `settings`, `financial_records`) MUST belong to `request.auth.uid` via `ownerId == request.auth.uid`, and require `request.auth.token.email_verified == true`.
2. **Default-Deny Catch-All**: Any unmatched collection or path is explicitly denied (`allow read, write: if false;`).
3. **Immutable History & Ledger**: Documents in `formula_versions`, `inventory_transactions`, and `price_history` are append-only snapshots and MUST reject all `update` requests.
4. **Terminal Production Lock**: Once a `productions/{productionId}` document reaches `status == 'completed'` or `status == 'cancelled'`, it is permanently locked against further updates so historical batch records and stock deductions cannot be altered or double-deducted.
5. **Strict Key & Size Discipline**: Every create checks `hasAll` + `hasOnly` (blocking shadow fields), every update uses action-based `affectedKeys().hasOnly(...)` wrapped by `isValid[Entity](incoming())`, every string has a `.size()` limit, every ID passes `isValidId()`, and every array has `.size() <= 50`.
6. **Temporal Integrity**: `createdAt == request.time` on create; `updatedAt == request.time` on update; `createdAt` and `ownerId` are immutable on update.
7. **PII Isolation**: Supplier contacts (`phone`, `email`, `contactName`) are strictly restricted to `isOwner(resource.data.ownerId)` for both `get` and `list`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Attempt to read `/materials/mat_1` without `request.auth`.
2. **Unverified Email Spoof**: Authenticated user with `email_verified: false` attempts to create `/materials/mat_1`.
3. **Cross-Owner Identity Spoofing**: User A creates `/formulas/f1` with `ownerId: "user_B"`.
4. **Shadow Field Injection on Create**: Valid user creates `/materials/mat_1` with an extra undeclared field `isAdmin: true`.
5. **ID Poisoning**: Attempt to create `/materials/../../evil_1500_char_id` failing `isValidId()`.
6. **Value Poisoning on Update**: Attempt to update `pricePerKg` on `/materials/mat_1` to a negative number `-500` or string `"free"`.
7. **Oversized String Exhaustion (Denial of Wallet)**: Attempt to set `notes` to a 5,000-character string exceeding `maxLength: 1000`.
8. **Unbounded Array Bomb**: Attempt to write 100 entries into `formulas.itemsA` (limit is 50).
9. **Terminal Production Tampering / Double Stock Deduction**: Attempt to update a `productions/{id}` where `existing().status == 'completed'` to re-trigger `stockDeducted`.
10. **Audit Ledger Tampering**: Attempt to `update` an existing `inventory_transactions/{txId}` or `formula_versions/{versionId}` document.
11. **Owner Reassignment Attack**: Attempt to update `ownerId` or `createdAt` on `/formulas/f1`.
12. **Cross-User PII Scraping**: User B attempts `get` or `list` on `/suppliers/{supplierId}` belonging to User A.
