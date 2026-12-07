-- Nozari Exchange: initial Iran -> Afghanistan payout options
-- Safe setup only: both payout routes are DISABLED by default.
-- Do not enable either route until the relevant legal approvals and provider contracts
-- have been reviewed and recorded by the operator.
-- Run after supabase/remittance_phase1.sql.

insert into public.remittance_corridors
  (code, origin_country_code, source_currency, payout_country_code, payout_currency,
   payout_method, provider_name, is_enabled, min_source_amount,
   legal_approval_reference, provider_contract_reference)
values
  ('IR-AF-CASH', 'IR', 'IRT', 'AF', 'AFN',
   'cash_pickup', null, false, 1, null, null),
  ('IR-AF-BANK', 'IR', 'IRT', 'AF', 'AFN',
   'bank_deposit', null, false, 1, null, null)
on conflict (code) do update
set origin_country_code = excluded.origin_country_code,
    source_currency = excluded.source_currency,
    payout_country_code = excluded.payout_country_code,
    payout_currency = excluded.payout_currency,
    payout_method = excluded.payout_method,
    is_enabled = false,
    updated_at = now();

-- Provider names, contract references, approved limits, fees and rates must be
-- entered through the secured admin workflow after verification.
