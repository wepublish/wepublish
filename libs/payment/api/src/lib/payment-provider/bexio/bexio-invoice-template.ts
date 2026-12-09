interface InvoiceTemplateConfig {
  bexio_countryId?: number | null;
  bexio_invoiceTemplateNewMembership?: string | null;
  bexio_invoiceTemplateRenewalMembership?: string | null;
  bexio_invoiceTemplateAbroad?: string | null;
}

/**
 * The bexio document template an invoice is set in. A contact whose country is
 * not the integration's own gets the template for recipients abroad, if there
 * is one: it carries the bank details where the usual one prints a Swiss
 * payment slip. The contact's country is what bexio prints on the invoice, so
 * it decides, not the reader's address here.
 */
export function invoiceTemplate(
  config: InvoiceTemplateConfig,
  contact: { country_id?: number | null },
  isRenewal: boolean
): string {
  const abroad =
    !!contact.country_id &&
    !!config.bexio_countryId &&
    contact.country_id !== config.bexio_countryId;

  if (abroad && config.bexio_invoiceTemplateAbroad?.trim()) {
    return config.bexio_invoiceTemplateAbroad.trim();
  }

  return (
    (isRenewal ?
      config.bexio_invoiceTemplateRenewalMembership
    : config.bexio_invoiceTemplateNewMembership) || ''
  );
}
