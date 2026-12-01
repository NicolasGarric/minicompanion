-- =============================================================================================
-- Army rules and list detachments (owner request 2026-12-01: a "Rules" tab tied to the army and
-- the player's list):
--   * each army keeps its rules as one JSON document: titled groups of rules (name, tag, text) and
--     detachments with their own groups. Open to every game, no template. Private like the rest of
--     the pile (policy "pile armies: owner only" unchanged).
--   * a list (deck) keeps the ids of the detachments it plays.
-- The app works before this migration: it then keeps both values on the device only.
-- =============================================================================================

alter table public.pile_armies add column if not exists rules jsonb
  check (rules is null or (jsonb_typeof(rules) = 'object' and octet_length(rules::text) <= 600000));

alter table public.decks add column if not exists detachments jsonb not null default '[]'::jsonb
  check (jsonb_typeof(detachments) = 'array' and jsonb_array_length(detachments) <= 10
         and octet_length(detachments::text) <= 1000);

-- decks are written column by column (share_code only through deck_share()): detachments are one of them.
grant insert (detachments), update (detachments) on public.decks to authenticated;
