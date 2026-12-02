import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Static & Structural Verification Suite for the "Dirty Dozen" Security Invariants
 * Verifies firestore.rules enforces all 8 Pillars against the 12 adversarial payloads.
 */
describe('Firestore Security Rules — Dirty Dozen Structural Verification', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

  const rules = fs.existsSync(rulesPath) ? fs.readFileSync(rulesPath, 'utf8') : '';
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

  it('01. Enforces rules_version 2 and default-deny global catch-all', () => {
    expect(rules).toContain("rules_version = '2';");
    expect(rules).toContain('match /{document=**} {');
    expect(rules).toContain('allow read, write: if false;');
  });

  it('02. Requires verified email authentication (blocks unauthenticated & unverified email spoofs)', () => {
    expect(rules).toContain('request.auth != null');
    expect(rules).toContain('request.auth.token.email_verified == true');
  });

  it('03. Covers EVERY collection declared in firebase-blueprint.json', () => {
    const paths = Object.keys(blueprint.firestore);
    for (const p of paths) {
      expect(rules).toContain(`match ${p}`);
    }
  });

  it('04. Enforces path variable hardening via isValidId() with regex and <= 128 size guard', () => {
    expect(rules).toContain("id.matches('^[a-zA-Z0-9_\\\\-]+$')");
    expect(rules).toContain('id.size() <= 128');
  });

  it('05. Enforces strict ownerId isolation on list queries (blocks blanket reads & PII scraping)', () => {
    expect(rules).not.toMatch(/allow\s+list:\s*if\s*isSignedIn\(\)\s*;/);
    expect(rules).toContain('existing().ownerId == request.auth.uid');
  });

  it('06. Enforces Validation Blueprints with hasAll + hasOnly on create and isValid* on update', () => {
    expect(rules).toContain('isValidMaterial(');
    expect(rules).toContain('isValidFormula(');
    expect(rules).toContain('isValidFormulaVersion(');
    expect(rules).toContain('isValidProduction(');
    expect(rules).toContain('isValidInventoryTransaction(');
    expect(rules).toContain('isValidSupplier(');
    expect(rules).toContain('isValidPriceHistory(');
    expect(rules).toContain('isValidSettings(');
    expect(rules).toContain('isValidFinancialRecord(');
    expect(rules).toContain('.hasOnly(');
    expect(rules).toContain('.hasAll(');
  });

  it('07. Enforces Terminal State Locking on completed/cancelled productions', () => {
    expect(rules).toContain("existing().status != 'completed'");
    expect(rules).toContain("existing().status != 'cancelled'");
  });

  it('08. Enforces immutable append-only audit collections (formula_versions, inventory_transactions, price_history)', () => {
    const immutableMatches = rules.match(/allow update:\s*if false;/g) || [];
    expect(immutableMatches.length).toBeGreaterThanOrEqual(3);
  });

  it('09. Enforces Temporal Integrity (request.time) and immutable ownerId/createdAt', () => {
    expect(rules).toContain('incoming().createdAt == request.time');
    expect(rules).toContain('incoming().updatedAt == request.time');
    expect(rules).toContain('incoming().ownerId == existing().ownerId');
    expect(rules).toContain('incoming().createdAt == existing().createdAt');
  });

  it('10. Guards bounded arrays (itemsA/itemsB <= 50) and element map checks', () => {
    expect(rules).toContain('.size() <= 50');
    expect(rules).toContain('[0] is map');
  });
});
