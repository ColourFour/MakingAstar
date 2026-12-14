-- Allow 'easy_win' motivation-floor strategy on public.sessions.selection_strategy
alter table public.sessions
  drop constraint if exists sessions_selection_strategy_check;

alter table public.sessions
  add constraint sessions_selection_strategy_check check (
    selection_strategy is null
    or selection_strategy in (
      'diagnostic',
      'easy_win',
      'retry_similar',
      'transfer_harder',
      'switch_weak_topic'
    )
  );
