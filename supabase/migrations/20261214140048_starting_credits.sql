-- Award the opening balance once, when Supabase Auth creates the account.
create or replace function private.init_wallet()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.wallets(user_id) values (new.id);
  perform public.post_credits(new.id, gen_random_uuid(), 1000, 'Starting credits');
  return new;
end;
$$;
