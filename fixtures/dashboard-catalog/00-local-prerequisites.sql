-- The imported waitlist hardening migration assumes a hosted helper exists.
-- Stock local stacks may omit it. No event trigger is installed by this shim.
do $bootstrap$
begin
  if to_regprocedure('public.rls_auto_enable()') is null then
    execute 'create function public.rls_auto_enable() returns event_trigger
             language plpgsql as $$ begin null; end; $$';
  end if;
end
$bootstrap$;
