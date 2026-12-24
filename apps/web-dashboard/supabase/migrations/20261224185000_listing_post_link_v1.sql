-- A beat sold from its own post is promoted by that post, unless the post already promotes something.
-- Without this the feed and the beat's page cannot tell that the beat is for sale.
create function private.promote_listing_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- check_listing already made sure that the post is the seller's own beat.
  update public.sandbox_posts p set listing_id = new.id
    where p.id = new.post_id and p.listing_id is null
      and private.listing_visible_v1(new, false);
  return null;
end;
$$;
revoke all on function private.promote_listing_v1() from public, anon, authenticated, service_role;
create trigger promote_listing after insert or update of post_id, status on public.listings
  for each row when (new.post_id is not null and new.status = 'published')
  execute function private.promote_listing_v1();

update public.sandbox_posts p set listing_id = l.id
  from public.listings l
  where l.post_id = p.id and p.listing_id is null and l.status = 'published' and l.removed_at is null;
