-- One client-generated key per logical write. Older clients may omit the key.
alter table public.events add column client_id text check (length(client_id) between 1 and 100),
  add unique (host_id, client_id);
alter table public.messages add column client_id text check (length(client_id) between 1 and 100),
  add unique (user_id, client_id);
alter table public.direct_messages add column client_id text check (length(client_id) between 1 and 100),
  add unique (sender_id, client_id);
grant insert (client_id) on public.events, public.messages, public.direct_messages to authenticated;
