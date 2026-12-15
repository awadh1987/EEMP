export const DEFAULT_EEMP_WHATSAPP = '+967736735733';

export interface EempOfferPayload {
  company_name: string;
  contact_name: string;
  email: string;
  whatsapp?: string;
  tenant_slug?: string;
  currency?: 'USD' | 'SAR' | 'AED' | 'YER';
  notes?: string;
}

export async function submitEempPriceOffer(payload: EempOfferPayload) {
  const resolvedTenantSlug = payload.tenant_slug?.trim() || '_platform';
  const res = await fetch('/api/eemp/offers', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Tenant-Slug': resolvedTenantSlug,
    },
    body: JSON.stringify({
      company_name: payload.company_name,
      contact_name: payload.contact_name,
      email: payload.email,
      whatsapp: payload.whatsapp?.trim() ? payload.whatsapp.trim() : DEFAULT_EEMP_WHATSAPP,
      tenant_slug: resolvedTenantSlug,
      currency: payload.currency ?? 'USD',
      notes: payload.notes ?? '',
    }),
  });
  if (!res.ok) {
    throw new Error(`Failed to submit price offer (${res.status})`);
  }
  return res.json() as Promise<{ id: number; created_at: string }>;
}
