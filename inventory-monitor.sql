-- Run after inventory-agent.sql. Does not change public catalog stock or prices.
begin;
create table if not exists public.inventory_agent_monitor_settings(
 id integer primary key check(id=1),
 rules jsonb not null default '{"min_profit_dollars":25,"min_margin_percent":12,"low_stock_quantity":2,"extra_cost_dollars":5,"fee_percent":3}'::jsonb,
 updated_at timestamptz not null default now()
);
insert into public.inventory_agent_monitor_settings(id) values(1) on conflict(id) do nothing;
create table if not exists public.inventory_agent_monitor(
 candidate_id uuid primary key references public.inventory_agent_candidates(id) on delete cascade,
 source_key text not null,
 snapshot jsonb not null,
 checked_at timestamptz not null,
 reviewed_at timestamptz
);
create index if not exists inventory_monitor_source_idx on public.inventory_agent_monitor(source_key,checked_at desc);
alter table public.inventory_agent_monitor_settings enable row level security;
alter table public.inventory_agent_monitor enable row level security;
revoke all on public.inventory_agent_monitor_settings, public.inventory_agent_monitor from public,anon,authenticated;
grant select,insert,update,delete on public.inventory_agent_monitor_settings,public.inventory_agent_monitor to service_role;

-- Private read joins current product pricing and private sourcing to the last reported observation.
create or replace function public.get_725_monitor_targets(feed_key text)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from (
  select c.id,c.external_id,c.state,c.candidate,
   case when p.id is not null then jsonb_build_object('id',p.id,'title',p.title,'status',p.status,'cents',p.cents,'order_limit',p.order_limit,'fulfillment_type',p.fulfillment_type) end as product,
   case when s.product_id is not null then jsonb_build_object('supplier_url',s.supplier_url,'supplier_cost_cents',s.supplier_cost_cents,'inbound_shipping_cents',s.inbound_shipping_cents,'pricing_mode',s.pricing_mode,'markup_percent',s.markup_percent) end as source,
   m.snapshot as monitor
  from public.inventory_agent_candidates c
  left join public.products p on p.id=c.product_id
  left join public.product_sources s on s.product_id=p.id
  left join public.inventory_agent_monitor m on m.candidate_id=c.id
  where c.source_key=feed_key and (c.state='pending' or (c.state='draft_created' and p.id is not null))
  order by c.id limit 1001
 ) t;
$$;
-- Transactional scan: candidate staging and private monitoring observations commit together.
-- Older concurrent scans cannot replace more recent results for this supplier.
create or replace function public.commit_725_monitor_scan(feed_key text, candidates jsonb, snapshots jsonb, scanned_at timestamptz)
returns integer language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 perform pg_advisory_xact_lock(hashtextextended(feed_key,725));
 if exists(select 1 from public.inventory_agent_monitor where source_key=feed_key and checked_at>scanned_at) then
   raise exception 'Newer scan already saved; rerun scan';
 end if;
 -- Serialize draft creation with scan changes for existing candidates.
 perform 1 from public.inventory_agent_candidates c
  where c.source_key=feed_key and c.state='pending'
  order by c.id for update;
 n:=public.stage_725_inventory_candidates(feed_key,candidates);
 insert into public.inventory_agent_monitor(candidate_id,source_key,snapshot,checked_at)
 select c.id,feed_key,x,scanned_at
 from jsonb_array_elements(snapshots) as x
 join public.inventory_agent_candidates c on c.source_key=feed_key and c.external_id=x->>'external_id'
 where c.state in ('pending','draft_created')
 on conflict(candidate_id) do update set snapshot=excluded.snapshot,checked_at=excluded.checked_at,
 reviewed_at=case
  when inventory_agent_monitor.snapshot->'flags' is distinct from excluded.snapshot->'flags'
    or inventory_agent_monitor.snapshot->'last_changes' is distinct from excluded.snapshot->'last_changes'
    or inventory_agent_monitor.snapshot->'observation' is distinct from excluded.snapshot->'observation'
    or inventory_agent_monitor.snapshot->'store_price_cents' is distinct from excluded.snapshot->'store_price_cents'
    or inventory_agent_monitor.snapshot->'estimate' is distinct from excluded.snapshot->'estimate'
  then null else inventory_agent_monitor.reviewed_at end;
 return n;
end $$;
-- Explicitly block approving a pending supplier record that failed its last monitoring check.
-- No automatic update of an existing published part.
create or replace function public.create_725_agent_draft(candidate_id uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare c public.inventory_agent_candidates%rowtype; p jsonb; s jsonb; new_id uuid;
begin
 select * into c from public.inventory_agent_candidates where id=candidate_id for update;
 if not found then raise exception 'Candidate not found'; end if;
 if c.state='draft_created' and c.product_id is not null then return c.product_id; end if;
 if c.state<>'pending' then raise exception 'Candidate is not pending'; end if;
 if exists(select 1 from public.inventory_agent_monitor m where m.candidate_id=c.id and m.snapshot->>'blocking'='true') then raise exception 'Candidate failed latest supplier check'; end if;
 new_id:=gen_random_uuid();
 p:=c.candidate->'product' || jsonb_build_object('id',new_id,'status','draft','stock',0);
 s:=c.candidate->'source';
 perform public.save_725_product_listing(p,s);
 update public.inventory_agent_candidates set state='draft_created',product_id=new_id,updated_at=now() where id=candidate_id;
 return new_id;
end $$;
revoke all on function public.get_725_monitor_targets(text),public.commit_725_monitor_scan(text,jsonb,jsonb,timestamptz),public.create_725_agent_draft(uuid) from public,anon,authenticated;
grant execute on function public.get_725_monitor_targets(text),public.commit_725_monitor_scan(text,jsonb,jsonb,timestamptz),public.create_725_agent_draft(uuid) to service_role;
commit;
notify pgrst,'reload schema';
