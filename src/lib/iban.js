// Vierergruppen: leichter abzutippen, und lange IBANs können auf dem Handy umbrechen.
export function formatIban(iban) {
  return iban.replace(/\s/g, "").replace(/(.{4})(?=.)/g, "$1 ");
}
