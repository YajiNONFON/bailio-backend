-- Contraintes d'intégrité non exprimables dans schema.prisma (Prisma les ignore lors de la détection de dérive).

-- 1. Tables en ajout seul : aucune modification ni suppression de ligne, même par SQL direct.
CREATE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'La table % est en ajout seul (% interdit)', TG_TABLE_NAME, TG_OP USING ERRCODE = '23000';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_append_only BEFORE UPDATE OR DELETE ON "LedgerEntry" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER allocation_append_only BEFORE UPDATE OR DELETE ON "PaymentAllocation" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER incident_comment_append_only BEFORE UPDATE OR DELETE ON "IncidentComment" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- 2. Une unité ne peut avoir qu'un seul contrat non clôturé.
CREATE UNIQUE INDEX "Lease_one_open_per_unit" ON "Lease"("unitId") WHERE "status" <> 'CLOSED';

-- 3. Une maison ne peut avoir qu'une seule agence active.
CREATE UNIQUE INDEX "AgencyAssignment_one_active_per_property" ON "AgencyAssignment"("propertyId") WHERE "status" = 'ACTIVE';

-- 4. Numérotation séquentielle des reçus.
CREATE SEQUENCE receipt_seq START 1;

-- 5. Cohérence des montants.
ALTER TABLE "Unit" ADD CONSTRAINT "Unit_rent_check" CHECK ("rent" >= 0 AND "deposit" >= 0 AND "advanceMonths" >= 0);
ALTER TABLE "UnitFee" ADD CONSTRAINT "UnitFee_amount_check" CHECK ("amount" >= 0);
ALTER TABLE "Lease" ADD CONSTRAINT "Lease_amounts_check" CHECK ("advanceAmount" >= 0 AND "depositAmount" >= 0);
ALTER TABLE "LeaseTerm" ADD CONSTRAINT "LeaseTerm_rent_check" CHECK ("rent" >= 0);
ALTER TABLE "InstallmentLine" ADD CONSTRAINT "InstallmentLine_amount_check" CHECK ("amount" >= 0);
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_amount_check" CHECK ("amount" > 0);
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_amount_check" CHECK ("amount" <> 0);
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_amount_check" CHECK ("amount" > 0);
ALTER TABLE "PaymentReport" ADD CONSTRAINT "PaymentReport_amount_check" CHECK ("amount" > 0);
ALTER TABLE "Property" ADD CONSTRAINT "Property_dueDay_check" CHECK ("dueDay" IS NULL OR ("dueDay" BETWEEN 1 AND 28));
