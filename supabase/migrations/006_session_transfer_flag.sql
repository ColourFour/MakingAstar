-- Track whether the active stem in a session is a transfer/consolidation check
-- and record the LLM's pedagogical selection strategy for analytics & admin review.

alter table public.sessions
  add column if not exists is_transfer boolean not null default false,
  add column if not exists selection_strategy text check (
    selection_strategy is null
    or selection_strategy in ('diagnostic', 'retry_similar', 'transfer_harder', 'switch_weak_topic')
  );
