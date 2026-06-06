#!/usr/bin/env node
/**
 * Seed Vendor records into a Twenty workspace from vendors.seed.json.
 *
 * Uses Twenty's DATA API (<TWENTY_BASE_URL>/graphql) and the auto-generated
 * `createVendor` mutation for the custom `vendor` object. Run AFTER
 * setup-vendor-platform.ts has provisioned the schema.
 *
 * Readable values in the JSON are mapped to Twenty's composite field inputs
 * (LINKS / PHONES / ADDRESS) and SELECT option values here.
 *
 * Usage:
 *   export TWENTY_API_KEY="eyJ..."
 *   export TWENTY_BASE_URL="https://your-workspace.twenty.com"
 *   npx tsx examples/vendor-platform/seed-vendors.ts [--dry-run] [--file=vendors.seed.json] [--include-notes]
 */

import { readFile } from 'fs/promises';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const API_KEY = process.env.TWENTY_API_KEY;
const BASE_URL = (process.env.TWENTY_BASE_URL || 'https://api.twenty.com').replace(/\/+$/, '');
const DATA_URL = `${BASE_URL}/graphql`;

const DRY_RUN = process.argv.includes('--dry-run');
const INCLUDE_NOTES = process.argv.includes('--include-notes');
const FILE_ARG = process.argv.find((a) => a.startsWith('--file='));
const HERE = dirname(fileURLToPath(import.meta.url));
const SEED_FILE = resolve(HERE, FILE_ARG ? FILE_ARG.slice('--file='.length) : 'vendors.seed.json');

if (!API_KEY && !DRY_RUN) {
  console.error('❌ TWENTY_API_KEY is required (set it in the environment or a .env file).');
  process.exit(1);
}

interface SeedVendor {
  name: string;
  legalName?: string;
  category?: string;
  status?: string;
  taxId?: string;
  website?: string;
  /** Structured (preferred) or a string like "+45 43438543". */
  phone?: { callingCode?: string; number: string } | string;
  address?: { street1?: string; street2?: string; city?: string; postcode?: string; state?: string; country?: string };
  notes?: string;
  skip?: boolean;
}

const toOptionValue = (label: string) =>
  label.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');

/** Build a PHONES composite input. Prefer the structured form to avoid ambiguity. */
function toPhoneInput(phone: NonNullable<SeedVendor['phone']>) {
  if (typeof phone === 'object') {
    return {
      primaryPhoneNumber: phone.number.replace(/\s+/g, ''),
      ...(phone.callingCode ? { primaryPhoneCallingCode: phone.callingCode } : {}),
    };
  }
  // String form: only split when a separator makes the calling code unambiguous.
  const m = phone.trim().match(/^\+(\d{1,3})\s+(.*)$/);
  if (m) return { primaryPhoneNumber: m[2].replace(/\s+/g, ''), primaryPhoneCallingCode: `+${m[1]}` };
  return { primaryPhoneNumber: phone.replace(/\s+/g, '') };
}

/** Build the VendorCreateInput `data` object from a readable seed record. */
function toVendorInput(v: SeedVendor): Record<string, unknown> {
  const data: Record<string, unknown> = { name: v.name };
  if (v.legalName) data.legalName = v.legalName;
  if (v.category) data.category = toOptionValue(v.category);
  if (v.status) data.status = toOptionValue(v.status);
  if (v.taxId) data.taxId = v.taxId;
  if (v.website) data.website = { primaryLinkUrl: v.website, primaryLinkLabel: '' };
  if (v.phone) data.vendorPhone = toPhoneInput(v.phone);
  if (v.address) {
    data.vendorAddress = {
      addressStreet1: v.address.street1 ?? '',
      addressStreet2: v.address.street2 ?? '',
      addressCity: v.address.city ?? '',
      addressPostcode: v.address.postcode ?? '',
      addressState: v.address.state ?? '',
      addressCountry: v.address.country ?? '',
    };
  }
  // RICH_TEXT input varies by Twenty version (V2 expects { markdown }). Off by default.
  if (INCLUDE_NOTES && v.notes) data.internalNotes = v.notes;
  return data;
}

async function gql<T = any>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(DATA_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const text = await res.text();
  let json: any;
  try { json = JSON.parse(text); } catch {
    throw new Error(`Non-JSON response from ${DATA_URL} (HTTP ${res.status}): ${text.slice(0, 300)}`);
  }
  if (json.errors?.length) throw new Error(json.errors.map((e: any) => e.message).join('; '));
  return json.data as T;
}

async function createVendor(data: Record<string, unknown>): Promise<{ id: string; name: string }> {
  const res = await gql<{ createVendor: { id: string; name: string } }>(`
    mutation CreateVendor($data: VendorCreateInput!) {
      createVendor(data: $data) { id name }
    }
  `, { data });
  return res.createVendor;
}

async function main() {
  const raw = await readFile(SEED_FILE, 'utf8');
  const vendors = JSON.parse(raw) as SeedVendor[];
  const active = vendors.filter((v) => !v.skip);
  const skipped = vendors.filter((v) => v.skip);

  console.log(`\n🌱 Seeding vendors from ${SEED_FILE}`);
  console.log(`   Endpoint : ${DATA_URL}`);
  console.log(`   Mode     : ${DRY_RUN ? 'DRY RUN (no changes)' : 'APPLY'}`);
  console.log(`   To create: ${active.map((v) => v.name).join(', ') || '(none)'}`);
  if (skipped.length) console.log(`   Skipped  : ${skipped.map((v) => v.name).join(', ')} (skip:true)\n`);
  else console.log('');

  for (const v of active) {
    const data = toVendorInput(v);
    if (DRY_RUN) {
      console.log(`📦 ${v.name}\n${JSON.stringify(data, null, 2)}\n`);
      continue;
    }
    try {
      const created = await createVendor(data);
      console.log(`📦 ${v.name}: created (id ${created.id})`);
    } catch (e) {
      console.error(`📦 ${v.name}: FAILED — ${(e as Error).message}`);
    }
  }

  if (DRY_RUN) console.log('Dry run complete — no API calls made.');
  else console.log('\n✅ Done. Verify with the MCP server: list vendors / get_object_schema vendor');
}

main().catch((e) => { console.error(`\n💥 ${e.message}`); process.exit(1); });
