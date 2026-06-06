#!/usr/bin/env node
/**
 * Provision a Vendor Relation Platform schema in a Twenty workspace.
 *
 * Creates custom objects (Vendor, VendorContact, Contract, ComplianceDocument,
 * PerformanceReview), their fields, and many-to-one relations back to Vendor,
 * via Twenty's Metadata API (<TWENTY_BASE_URL>/metadata).
 *
 * Idempotent: existing objects/fields are detected and skipped, so re-runs are safe.
 *
 * Usage:
 *   export TWENTY_API_KEY="eyJ..."
 *   export TWENTY_BASE_URL="https://your-workspace.twenty.com"
 *   npx tsx examples/vendor-platform/setup-vendor-platform.ts [--dry-run] [--only=vendor,contract]
 *
 * See README.md in this folder for the full data-model documentation.
 */

const API_KEY = process.env.TWENTY_API_KEY;
const BASE_URL = (process.env.TWENTY_BASE_URL || 'https://api.twenty.com').replace(/\/+$/, '');
const METADATA_URL = `${BASE_URL}/metadata`;

const DRY_RUN = process.argv.includes('--dry-run');
const ONLY = (() => {
  const arg = process.argv.find((a) => a.startsWith('--only='));
  return arg ? arg.slice('--only='.length).split(',').map((s) => s.trim()).filter(Boolean) : null;
})();

if (!API_KEY && !DRY_RUN) {
  console.error('❌ TWENTY_API_KEY is required (set it in the environment or a .env file).');
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Field / object type definitions
// ---------------------------------------------------------------------------

type FieldType =
  | 'TEXT' | 'NUMBER' | 'BOOLEAN' | 'DATE' | 'DATE_TIME' | 'CURRENCY'
  | 'EMAILS' | 'PHONES' | 'LINKS' | 'ADDRESS' | 'FULL_NAME'
  | 'RATING' | 'SELECT' | 'MULTI_SELECT' | 'RICH_TEXT';

interface SelectOption { label: string; value: string; color: string; position: number; }

interface FieldDef {
  name: string;
  label: string;
  type: FieldType;
  description?: string;
  options?: string[]; // for SELECT / MULTI_SELECT — labels; values/colors derived
}

interface RelationDef {
  /** field name on THIS object pointing to the target (e.g. "vendor") */
  name: string;
  label: string;
  /** nameSingular of the target object */
  target: string;
  /** label of the reverse collection field created on the target (e.g. "Contracts") */
  reverseLabel: string;
}

interface ObjectDef {
  nameSingular: string;
  namePlural: string;
  labelSingular: string;
  labelPlural: string;
  icon: string;
  description: string;
  fields: FieldDef[];
  relations: RelationDef[];
}

const COLORS = ['green', 'turquoise', 'sky', 'blue', 'purple', 'pink', 'red', 'orange', 'yellow', 'gray'];

const toValue = (label: string) =>
  label.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');

const opts = (labels: string[]): SelectOption[] =>
  labels.map((label, i) => ({ label, value: toValue(label), color: COLORS[i % COLORS.length], position: i }));

// ---------------------------------------------------------------------------
// The model
// ---------------------------------------------------------------------------

const MODEL: ObjectDef[] = [
  {
    nameSingular: 'vendor', namePlural: 'vendors',
    labelSingular: 'Vendor', labelPlural: 'Vendors',
    icon: 'IconBuildingFactory2',
    description: 'A supplier or vendor the organization does business with.',
    fields: [
      { name: 'legalName', label: 'Legal Name', type: 'TEXT' },
      { name: 'category', label: 'Category', type: 'SELECT',
        options: ['IT', 'Logistics', 'Professional Services', 'Manufacturing', 'Facilities', 'Marketing', 'Other'] },
      { name: 'status', label: 'Status', type: 'SELECT',
        options: ['Prospective', 'Active', 'On Hold', 'Offboarding', 'Terminated'] },
      { name: 'riskTier', label: 'Risk Tier', type: 'SELECT',
        options: ['Low', 'Medium', 'High', 'Critical'] },
      { name: 'website', label: 'Website', type: 'LINKS' },
      { name: 'vendorEmail', label: 'Email', type: 'EMAILS' },
      { name: 'vendorPhone', label: 'Phone', type: 'PHONES' },
      { name: 'vendorAddress', label: 'Address', type: 'ADDRESS' },
      { name: 'paymentTerms', label: 'Payment Terms', type: 'SELECT',
        options: ['Net 15', 'Net 30', 'Net 45', 'Net 60', 'Prepaid', 'On Receipt'] },
      { name: 'taxId', label: 'Tax ID', type: 'TEXT' },
      { name: 'annualSpend', label: 'Annual Spend', type: 'CURRENCY' },
      { name: 'onboardedDate', label: 'Onboarded Date', type: 'DATE' },
      { name: 'internalNotes', label: 'Internal Notes', type: 'RICH_TEXT' },
    ],
    relations: [],
  },
  {
    nameSingular: 'vendorContact', namePlural: 'vendorContacts',
    labelSingular: 'Vendor Contact', labelPlural: 'Vendor Contacts',
    icon: 'IconUser',
    description: 'A point of contact at a vendor.',
    fields: [
      { name: 'contactEmail', label: 'Email', type: 'EMAILS' },
      { name: 'contactPhone', label: 'Phone', type: 'PHONES' },
      { name: 'jobTitle', label: 'Job Title', type: 'TEXT' },
      { name: 'contactRole', label: 'Role', type: 'SELECT',
        options: ['Sales', 'Account Mgmt', 'Support', 'Billing', 'Technical', 'Executive'] },
      { name: 'isPrimary', label: 'Primary Contact', type: 'BOOLEAN' },
      { name: 'linkedin', label: 'LinkedIn', type: 'LINKS' },
    ],
    relations: [{ name: 'vendor', label: 'Vendor', target: 'vendor', reverseLabel: 'Vendor Contacts' }],
  },
  {
    nameSingular: 'contract', namePlural: 'contracts',
    labelSingular: 'Contract', labelPlural: 'Contracts',
    icon: 'IconFileText',
    description: 'A contractual agreement with a vendor.',
    fields: [
      { name: 'contractType', label: 'Type', type: 'SELECT',
        options: ['MSA', 'SOW', 'NDA', 'SLA', 'License', 'Subscription', 'Order Form'] },
      { name: 'status', label: 'Status', type: 'SELECT',
        options: ['Draft', 'Under Review', 'Active', 'Expiring', 'Expired', 'Terminated', 'Renewed'] },
      { name: 'startDate', label: 'Start Date', type: 'DATE' },
      { name: 'endDate', label: 'End Date', type: 'DATE' },
      { name: 'renewalDate', label: 'Renewal Date', type: 'DATE' },
      { name: 'autoRenew', label: 'Auto Renew', type: 'BOOLEAN' },
      { name: 'contractValue', label: 'Value', type: 'CURRENCY' },
      { name: 'noticePeriodDays', label: 'Notice Period (days)', type: 'NUMBER' },
      { name: 'documentLink', label: 'Document', type: 'LINKS' },
      { name: 'contractNotes', label: 'Notes', type: 'RICH_TEXT' },
    ],
    relations: [{ name: 'vendor', label: 'Vendor', target: 'vendor', reverseLabel: 'Contracts' }],
  },
  {
    nameSingular: 'complianceDocument', namePlural: 'complianceDocuments',
    labelSingular: 'Compliance Document', labelPlural: 'Compliance Documents',
    icon: 'IconShieldCheck',
    description: 'Certifications, insurance, and regulatory documents for a vendor.',
    fields: [
      { name: 'documentType', label: 'Document Type', type: 'SELECT',
        options: ['Insurance', 'W-9 / Tax', 'ISO 27001', 'SOC 2', 'GDPR DPA', 'Business License', 'Certification', 'Other'] },
      { name: 'status', label: 'Status', type: 'SELECT',
        options: ['Valid', 'Expiring Soon', 'Expired', 'Missing', 'Pending Review'] },
      { name: 'issueDate', label: 'Issue Date', type: 'DATE' },
      { name: 'expiryDate', label: 'Expiry Date', type: 'DATE' },
      { name: 'issuingAuthority', label: 'Issuing Authority', type: 'TEXT' },
      { name: 'documentLink', label: 'Document', type: 'LINKS' },
      { name: 'complianceNotes', label: 'Notes', type: 'RICH_TEXT' },
    ],
    relations: [{ name: 'vendor', label: 'Vendor', target: 'vendor', reverseLabel: 'Compliance Documents' }],
  },
  {
    nameSingular: 'performanceReview', namePlural: 'performanceReviews',
    labelSingular: 'Performance Review', labelPlural: 'Performance Reviews',
    icon: 'IconStar',
    description: 'A periodic vendor performance scorecard.',
    fields: [
      { name: 'reviewDate', label: 'Review Date', type: 'DATE' },
      { name: 'reviewPeriod', label: 'Period', type: 'SELECT',
        options: ['Monthly', 'Quarterly', 'Semi-Annual', 'Annual', 'Ad-hoc'] },
      { name: 'overallRating', label: 'Overall Rating', type: 'RATING' },
      { name: 'qualityScore', label: 'Quality', type: 'RATING' },
      { name: 'deliveryScore', label: 'Delivery', type: 'RATING' },
      { name: 'communicationScore', label: 'Communication', type: 'RATING' },
      { name: 'costScore', label: 'Cost', type: 'RATING' },
      { name: 'recommendation', label: 'Recommendation', type: 'SELECT',
        options: ['Continue', 'Monitor', 'Improve', 'Replace'] },
      { name: 'reviewSummary', label: 'Summary', type: 'RICH_TEXT' },
    ],
    relations: [{ name: 'vendor', label: 'Vendor', target: 'vendor', reverseLabel: 'Performance Reviews' }],
  },
];

// ---------------------------------------------------------------------------
// Metadata API helpers
// ---------------------------------------------------------------------------

async function gql<T = any>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(METADATA_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const text = await res.text();
  let json: any;
  try { json = JSON.parse(text); } catch {
    throw new Error(`Non-JSON response from ${METADATA_URL} (HTTP ${res.status}): ${text.slice(0, 300)}`);
  }
  if (json.errors?.length) {
    throw new Error(json.errors.map((e: any) => e.message).join('; '));
  }
  return json.data as T;
}

interface ExistingObject { id: string; nameSingular: string; fields: Set<string>; }

async function fetchExistingObjects(): Promise<Map<string, ExistingObject>> {
  const data = await gql<{ objects: { edges: { node: any }[] } }>(`
    query ListObjects {
      objects(paging: { first: 500 }) {
        edges { node { id nameSingular fields(paging: { first: 200 }) { edges { node { name } } } } }
      }
    }
  `);
  const map = new Map<string, ExistingObject>();
  for (const { node } of data.objects.edges) {
    map.set(node.nameSingular, {
      id: node.id,
      nameSingular: node.nameSingular,
      fields: new Set((node.fields?.edges || []).map((e: any) => e.node.name)),
    });
  }
  return map;
}

async function createObject(o: ObjectDef): Promise<string> {
  const data = await gql<{ createOneObject: { id: string } }>(`
    mutation CreateObject($input: CreateOneObjectInput!) {
      createOneObject(input: $input) { id nameSingular }
    }
  `, {
    input: {
      object: {
        nameSingular: o.nameSingular,
        namePlural: o.namePlural,
        labelSingular: o.labelSingular,
        labelPlural: o.labelPlural,
        icon: o.icon,
        description: o.description,
      },
    },
  });
  return data.createOneObject.id;
}

async function createField(objectId: string, f: FieldDef): Promise<void> {
  const input: Record<string, unknown> = {
    field: {
      name: f.name,
      label: f.label,
      type: f.type,
      objectMetadataId: objectId,
      isNullable: true,
      ...(f.description ? { description: f.description } : {}),
      ...(f.options ? { options: opts(f.options) } : {}),
    },
  };
  await gql(`
    mutation CreateField($input: CreateOneFieldInput!) {
      createOneField(input: $input) { id name }
    }
  `, input);
}

/**
 * Create a many-to-one relation field on `objectId` pointing at `targetId`.
 *
 * NOTE: Twenty's relation API differs across versions. This uses the
 * `relationCreationPayload` form (Twenty ≈ v0.32+). If your instance rejects it,
 * adapt this single function to your version's relation mutation.
 */
async function createRelationField(objectId: string, targetId: string, r: RelationDef): Promise<void> {
  const input = {
    field: {
      name: r.name,
      label: r.label,
      type: 'RELATION',
      objectMetadataId: objectId,
      relationCreationPayload: {
        targetObjectMetadataId: targetId,
        targetFieldLabel: r.reverseLabel,
        targetFieldIcon: 'IconList',
        type: 'MANY_TO_ONE',
      },
    },
  };
  await gql(`
    mutation CreateRelationField($input: CreateOneFieldInput!) {
      createOneField(input: $input) { id name }
    }
  `, input);
}

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

async function main() {
  const targets = ONLY ? MODEL.filter((o) => ONLY.includes(o.nameSingular)) : MODEL;

  console.log(`\n🏗️  Vendor Relation Platform setup`);
  console.log(`   Endpoint : ${METADATA_URL}`);
  console.log(`   Mode     : ${DRY_RUN ? 'DRY RUN (no changes)' : 'APPLY'}`);
  console.log(`   Objects  : ${targets.map((t) => t.nameSingular).join(', ')}\n`);

  if (DRY_RUN) {
    for (const o of targets) {
      console.log(`📦 ${o.labelSingular} (${o.nameSingular})`);
      for (const f of o.fields) console.log(`   • ${f.label} [${f.type}]${f.options ? ` {${f.options.length} options}` : ''}`);
      for (const r of o.relations) console.log(`   ↳ relation ${r.name} → ${r.target} (many-to-one)`);
      console.log('');
    }
    console.log('Dry run complete — no API calls made.');
    return;
  }

  const existing = await fetchExistingObjects();
  const objectIds = new Map<string, string>();

  // Pass 1 — objects + scalar/select fields
  for (const o of targets) {
    let objId: string;
    const found = existing.get(o.nameSingular);
    if (found) {
      objId = found.id;
      console.log(`📦 ${o.labelSingular}: exists (skipping object create)`);
    } else {
      objId = await createObject(o);
      console.log(`📦 ${o.labelSingular}: created`);
    }
    objectIds.set(o.nameSingular, objId);

    const presentFields = found?.fields ?? new Set<string>();
    for (const f of o.fields) {
      if (presentFields.has(f.name)) { console.log(`   • ${f.label}: exists`); continue; }
      try {
        await createField(objId, f);
        console.log(`   • ${f.label}: created`);
      } catch (e) {
        console.error(`   • ${f.label}: FAILED — ${(e as Error).message}`);
      }
    }
  }

  // Refresh so target object ids cover everything (e.g. vendor created this run)
  const afterObjects = await fetchExistingObjects();

  // Pass 2 — relations
  for (const o of targets) {
    if (!o.relations.length) continue;
    const objId = objectIds.get(o.nameSingular)!;
    const presentFields = afterObjects.get(o.nameSingular)?.fields ?? new Set<string>();
    for (const r of o.relations) {
      if (presentFields.has(r.name)) { console.log(`↳ ${o.nameSingular}.${r.name}: exists`); continue; }
      const targetId = objectIds.get(r.target) ?? afterObjects.get(r.target)?.id;
      if (!targetId) { console.error(`↳ ${o.nameSingular}.${r.name}: target '${r.target}' not found`); continue; }
      try {
        await createRelationField(objId, targetId, r);
        console.log(`↳ ${o.nameSingular}.${r.name} → ${r.target}: created`);
      } catch (e) {
        console.error(`↳ ${o.nameSingular}.${r.name}: FAILED — ${(e as Error).message}`);
      }
    }
  }

  console.log('\n✅ Done. Verify with the MCP server: list_all_objects / get_object_schema vendor');
}

main().catch((e) => { console.error(`\n💥 ${e.message}`); process.exit(1); });
