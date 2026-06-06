# Vendor Relation Platform — Twenty Schema

Turns a stock Twenty workspace into a **Vendor / Supplier Relationship platform** by
provisioning custom objects, fields, and relations through Twenty's **Metadata API**
(`<TWENTY_BASE_URL>/metadata`).

> The `twenty-mcp` server's metadata tools are **read-only** (discovery only). Schema
> creation is therefore done directly against the Metadata GraphQL endpoint by the
> script in this folder — not through an MCP tool.

## Data model

```
Vendor (1) ──< (N) VendorContact
Vendor (1) ──< (N) Contract
Vendor (1) ──< (N) ComplianceDocument
Vendor (1) ──< (N) PerformanceReview
```

### 1. Vendor  `vendor` / `vendors`  🏭
The supplier company you do business with.

| Field | Type | Notes |
|-------|------|-------|
| `name` | TEXT | Label field (created with the object) |
| `legalName` | TEXT | Registered legal entity name |
| `category` | SELECT | IT, Logistics, Professional Services, Manufacturing, Facilities, Marketing, Other |
| `status` | SELECT | Prospective, Active, On Hold, Offboarding, Terminated |
| `riskTier` | SELECT | Low, Medium, High, Critical |
| `website` | LINKS | |
| `vendorEmail` | EMAILS | General contact email |
| `vendorPhone` | PHONES | |
| `vendorAddress` | ADDRESS | |
| `paymentTerms` | SELECT | Net 15, Net 30, Net 45, Net 60, Prepaid, On Receipt |
| `taxId` | TEXT | VAT / EIN / CVR |
| `annualSpend` | CURRENCY | Estimated/actual annual spend |
| `onboardedDate` | DATE | |
| `internalNotes` | RICH_TEXT | |

### 2. VendorContact  `vendorContact` / `vendorContacts`  👤
A person at the vendor. (Custom object rather than standard *People* so the vendor
platform is fully self-contained and doesn't entangle your standard CRM contacts.)

| Field | Type | Notes |
|-------|------|-------|
| `name` | FULL_NAME | Label field |
| `contactEmail` | EMAILS | |
| `contactPhone` | PHONES | |
| `jobTitle` | TEXT | |
| `contactRole` | SELECT | Sales, Account Mgmt, Support, Billing, Technical, Executive |
| `isPrimary` | BOOLEAN | Primary point of contact |
| `linkedin` | LINKS | |
| `vendor` | RELATION → Vendor | many-to-one |

### 3. Contract  `contract` / `contracts`  📄
An agreement with a vendor.

| Field | Type | Notes |
|-------|------|-------|
| `name` | TEXT | Label field |
| `contractType` | SELECT | MSA, SOW, NDA, SLA, License, Subscription, Order Form |
| `status` | SELECT | Draft, Under Review, Active, Expiring, Expired, Terminated, Renewed |
| `startDate` | DATE | |
| `endDate` | DATE | |
| `renewalDate` | DATE | Next renewal/decision date |
| `autoRenew` | BOOLEAN | |
| `contractValue` | CURRENCY | |
| `noticePeriodDays` | NUMBER | Cancellation notice window |
| `documentLink` | LINKS | Link to signed doc |
| `contractNotes` | RICH_TEXT | |
| `vendor` | RELATION → Vendor | many-to-one |

### 4. ComplianceDocument  `complianceDocument` / `complianceDocuments`  🛡️
Certifications, insurance, and regulatory artifacts with expiry tracking.

| Field | Type | Notes |
|-------|------|-------|
| `name` | TEXT | Label field |
| `documentType` | SELECT | Insurance, W-9 / Tax, ISO 27001, SOC 2, GDPR DPA, Business License, Certification, Other |
| `status` | SELECT | Valid, Expiring Soon, Expired, Missing, Pending Review |
| `issueDate` | DATE | |
| `expiryDate` | DATE | Drives expiry tracking |
| `issuingAuthority` | TEXT | |
| `documentLink` | LINKS | |
| `complianceNotes` | RICH_TEXT | |
| `vendor` | RELATION → Vendor | many-to-one |

### 5. PerformanceReview  `performanceReview` / `performanceReviews`  ⭐
Periodic vendor scorecard.

| Field | Type | Notes |
|-------|------|-------|
| `name` | TEXT | Label field (e.g. "2026 Q1 — Acme") |
| `reviewDate` | DATE | |
| `reviewPeriod` | SELECT | Monthly, Quarterly, Semi-Annual, Annual, Ad-hoc |
| `overallRating` | RATING | 1–5 |
| `qualityScore` | RATING | 1–5 |
| `deliveryScore` | RATING | 1–5 |
| `communicationScore` | RATING | 1–5 |
| `costScore` | RATING | 1–5 |
| `recommendation` | SELECT | Continue, Monitor, Improve, Replace |
| `reviewSummary` | RICH_TEXT | |
| `vendor` | RELATION → Vendor | many-to-one |

## Running the provisioning script

```bash
# from repo root, with deps installed and built
npm install

# credentials (or use a .env file with these two keys)
export TWENTY_API_KEY="eyJ..."
export TWENTY_BASE_URL="https://your-workspace.twenty.com"

# dry run first — prints the plan, makes no changes
npx tsx examples/vendor-platform/setup-vendor-platform.ts --dry-run

# apply it
npx tsx examples/vendor-platform/setup-vendor-platform.ts
```

The script is **idempotent**: it queries existing objects/fields first and skips
anything already present, so it is safe to re-run.

### Flags
- `--dry-run` — print the full plan without calling the API.
- `--only=vendor,contract` — provision a subset of objects (comma-separated `nameSingular`).

## Notes & caveats
- **Relation mutation varies by Twenty version.** This script creates relations with
  `createOneField` + `relationCreationPayload` (Twenty ≈ v0.32+). If your instance
  rejects it, run with `--dry-run`, then adjust `createRelationField()` to your
  version's relation API. Run `list_all_objects` / `get_object_schema` via the MCP
  server afterward to verify.
- Standard objects (People, Companies, Opportunities) are left untouched.
- To remove everything, delete the custom objects from Twenty Settings → Data Model,
  or extend the script with `deleteOneObject` mutations.
