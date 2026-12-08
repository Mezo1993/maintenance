# CSV Formula Injection and Financial Recalculation Audit — 2026-12-08

## Scope and evidence
Read-only static inspection of `maintenance-site/app.js` on main:
- SHA: `092bdff3bd9cd229a1dbe3769eb4d5a783455cc0`
- Export helpers: `V0`, `K0`, `k0`
- Financial helper: `dn`
- Invoice entry component: `Xh`

No exports were generated from production data. No code or data was changed.

## 1. Confirmed CSV formula injection weakness
The CSV serializer:
- wraps every field in double quotes;
- escapes embedded double quotes;
- does not neutralize spreadsheet formula prefixes;
- does not strip or neutralize leading whitespace/control characters before checking the first meaningful character.

Values beginning with formula-leading characters such as `=`, `+`, `-`, or `@` may be interpreted as formulas by spreadsheet software when a user opens the exported CSV. Quoting alone is not a sufficient mitigation.

This is a confirmed export-sanitization defect. There is no evidence that a malicious value was entered or that any user opened a harmful export.

The print path uses a separate HTML-escaping helper before inserting cell values into a generated print document; the CSV weakness should not be conflated with the print path.

## 2. Financial calculation behavior
The current shared calculation helper:
- converts quantity and price to numbers (invalid/empty values fall back to zero);
- calculates subtotal as quantity × unit price;
- calculates VAT at a hard-coded 15%;
- calculates total as subtotal + VAT;
- rounds each result to two decimal places.

The invoice entry component aggregates these calculated values for its live preview. Earlier inspection also found that the spare-part save path recalculates VAT/total on save, including unrelated edits. That behavior can alter historical stored amounts if the original invoice used a different tax treatment, rounding policy, or manually recorded amount.

The 15% assumption may be suitable for some current transactions, but this audit does not establish that it is correct for every historical invoice or every transaction type.

## 3. Additional financial-data cautions
Prior production snapshot:
- 51 invoice headers.
- 25 invoices have no stored total.
- 97 spare-part rows.
- 45 spare-part rows have missing VAT/total fields.
- Duplicate invoice-number groups exist; do not merge or renumber automatically.

These gaps require reconciliation against source invoices, not automatic recalculation.

## 4. Classification
| Finding | Classification |
|---|---|
| CSV output quotes fields and escapes double quotes | Confirmed source behavior |
| CSV does not neutralize spreadsheet formulas | Confirmed security defect |
| User data has exploited this weakness | Not established |
| VAT rate is hard-coded to 15% | Confirmed source behavior |
| Historical amounts can be overwritten by recalculation on save | Confirmed design risk from save path |
| All historical invoices should use 15% | Not established |
| Missing totals are zero-value invoices | Not established |

## 5. Remediation proposal (not implemented)
1. Add a single CSV cell sanitizer that detects formula prefixes after leading whitespace/control characters and neutralizes them before quoting.
2. Apply the sanitizer to all exported text and computed values, not only user-entered descriptions.
3. Add unit tests for `=`, `+`, `-`, `@`, tab, CR/LF, leading spaces, embedded quotes, Arabic text, and ordinary negative numeric values.
4. Keep the print HTML escaping path separate and test it independently.
5. Preserve stored historical VAT and totals on unrelated edits.
6. For new transactions, make tax treatment explicit and record rate/amount basis at transaction time; do not infer old rates from current settings.
7. Reconcile missing totals from original invoices with a review trail; do not bulk fill or overwrite.
8. Test using synthetic fixtures in an isolated environment only.

## 6. Change status
No production data, source code, schema, permissions, branch merge, or deployment changes.
