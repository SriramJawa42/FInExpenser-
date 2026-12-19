-- SpendSense Group Ledger: Supabase / Postgres schema.
-- Run once in the Supabase SQL editor. Then: Authentication > Providers > enable "Anonymous sign-ins".
-- All writes go through ledger_apply_op() (security definer). Tables are read-only to clients, protected by
-- row level security: you can only read groups you are a member of. Money is always bigint minor units.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- tables
create table if not exists ledger_groups (
  id            text primary key,
  name          text not null check (char_length(name) between 1 and 80),
  base_currency char(3) not null,
  invite_code   text not null,
  budget_minor  bigint check (budget_minor is null or budget_minor > 0),
  locked        boolean not null default false,
  archived      boolean not null default false,
  created_by    text not null,
  created_at    timestamptz not null default now(),
  last_ts       bigint not null default 0,          -- highest server timestamp handed out in this group
  server_ts     bigint not null default 0,
  doc           jsonb not null                      -- the entity exactly as the app uses it
);

create table if not exists ledger_members (
  group_id      text not null references ledger_groups(id) on delete cascade,
  id            text not null,
  name          text not null check (char_length(name) between 1 and 60),
  is_guest      boolean not null default true,      -- placeholder added by name, not yet claimed
  auth_uid      uuid,                               -- the signed-in device that owns this profile
  role          text not null default 'member' check (role in ('admin','member')),
  upi_id        text,
  budget_minor  bigint check (budget_minor is null or budget_minor > 0),
  joined_at     timestamptz not null default now(),
  server_ts     bigint not null,
  doc           jsonb not null,
  primary key (group_id, id)
);
create index if not exists ledger_members_auth on ledger_members(auth_uid);

create table if not exists ledger_expenses (
  group_id            text not null references ledger_groups(id) on delete cascade,
  id                  text not null,                 -- client id; recurring bills use rec_<rule>_<yyyymmdd>
  title               text not null,
  category            text,
  notes               text,
  spent_at            timestamptz not null,          -- UTC
  currency            char(3) not null,
  amount_minor        bigint not null check (amount_minor > 0),
  fx_rate             numeric(24,8) not null default 1,   -- locked when the expense was logged
  base_amount_minor   bigint not null check (base_amount_minor > 0),
  split_type          text not null check (split_type in ('equal','exact','percentage','shares','itemized')),
  payers              jsonb not null,                -- multi payer: [{memberId, amountMinor}] in expense currency
  split_input         jsonb,                         -- what the user entered (members, percentages, shares, items, tax, tip)
  split_details       jsonb not null,                -- SplitDetail: [{memberId, amountMinor (base), shareInCurrency}]
  payers_base         jsonb not null,                -- payers converted to base currency
  recurring_rule_id   text,
  is_deleted          boolean not null default false, -- soft delete: history stays, undo is a restore
  deleted_at          timestamptz,
  version             integer not null default 1,
  created_by          text not null,
  updated_by          text not null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  server_ts           bigint not null,
  doc                 jsonb not null,
  primary key (group_id, id)
);
create index if not exists ledger_expenses_sync on ledger_expenses(group_id, server_ts);
create index if not exists ledger_expenses_spent on ledger_expenses(group_id, spent_at) where not is_deleted;

create table if not exists ledger_settlements (
  group_id        text not null references ledger_groups(id) on delete cascade,
  id              text not null,
  from_member_id  text not null,                     -- debtor who paid
  to_member_id    text not null,                     -- creditor who received
  amount_minor    bigint not null check (amount_minor > 0),
  note            text,
  settled_at      timestamptz not null,
  is_deleted      boolean not null default false,
  created_by      text not null,
  server_ts       bigint not null,
  doc             jsonb not null,
  primary key (group_id, id),
  check (from_member_id <> to_member_id)
);
create index if not exists ledger_settlements_sync on ledger_settlements(group_id, server_ts);

create table if not exists ledger_recurring (
  group_id    text not null references ledger_groups(id) on delete cascade,
  id          text not null,
  freq        text not null check (freq in ('daily','weekly','monthly','yearly')),
  every_n     integer not null default 1 check (every_n > 0),
  start_at    timestamptz not null,
  end_at      timestamptz,
  active      boolean not null default true,
  template    jsonb not null,                        -- expense input repeated on each date
  created_by  text not null,
  server_ts   bigint not null,
  doc         jsonb not null,
  primary key (group_id, id)
);

-- Immutable activity log: one row per change, never updated or deleted (trigger below).
create table if not exists ledger_audit (
  id          text primary key,                      -- a_<opId>[_n]; a replayed op cannot write twice
  group_id    text not null references ledger_groups(id) on delete cascade,
  at          bigint not null,                       -- server timestamp (ms since epoch, UTC)
  actor_id    text,
  actor_name  text,
  action      text not null,
  target_id   text,
  summary     text not null check (char_length(summary) <= 400),
  changes     jsonb not null default '[]',
  conflict    jsonb,
  doc         jsonb not null
);
create index if not exists ledger_audit_sync on ledger_audit(group_id, at);

create table if not exists ledger_ops (               -- applied operation ids: makes retries safe
  op_id text primary key, group_id text not null, applied_at timestamptz not null default now()
);

create table if not exists ledger_notification_queue ( -- a worker or Edge Function drains this and sends push
  id                  bigserial primary key,
  group_id            text not null,
  recipient_member_id text not null,
  kind                text not null,
  title               text not null,
  body                text not null,
  created_at          timestamptz not null default now(),
  sent_at             timestamptz
);

create or replace view ledger_split_details as        -- SplitDetail as rows, for reports and SQL analytics
  select e.group_id, e.id as expense_id, d->>'memberId' as member_id,
         (d->>'amountMinor')::bigint as share_minor, (d->>'shareInCurrency')::bigint as share_in_currency
  from ledger_expenses e, jsonb_array_elements(e.split_details) d
  where not e.is_deleted;

-- ---------------------------------------------------------------- guards
create or replace function ledger_audit_immutable() returns trigger language plpgsql as $$
begin raise exception 'ledger_audit is append-only'; end $$;
drop trigger if exists ledger_audit_no_change on ledger_audit;
create trigger ledger_audit_no_change before update or delete on ledger_audit
  for each row execute function ledger_audit_immutable();

create or replace function ledger_is_member(gid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from ledger_members m where m.group_id = gid and m.auth_uid = auth.uid());
$$;

-- ---------------------------------------------------------------- row level security
alter table ledger_groups enable row level security;
alter table ledger_members enable row level security;
alter table ledger_expenses enable row level security;
alter table ledger_settlements enable row level security;
alter table ledger_recurring enable row level security;
alter table ledger_audit enable row level security;
alter table ledger_ops enable row level security;
alter table ledger_notification_queue enable row level security;

drop policy if exists p_read on ledger_groups;       create policy p_read on ledger_groups      for select to authenticated using (ledger_is_member(id));
drop policy if exists p_read on ledger_members;      create policy p_read on ledger_members     for select to authenticated using (ledger_is_member(group_id));
drop policy if exists p_read on ledger_expenses;     create policy p_read on ledger_expenses    for select to authenticated using (ledger_is_member(group_id));
drop policy if exists p_read on ledger_settlements;  create policy p_read on ledger_settlements for select to authenticated using (ledger_is_member(group_id));
drop policy if exists p_read on ledger_recurring;    create policy p_read on ledger_recurring   for select to authenticated using (ledger_is_member(group_id));
drop policy if exists p_read on ledger_audit;        create policy p_read on ledger_audit       for select to authenticated using (ledger_is_member(group_id));
-- no insert/update/delete policies: clients cannot write tables directly.
revoke all on ledger_groups, ledger_members, ledger_expenses, ledger_settlements, ledger_recurring, ledger_audit, ledger_ops, ledger_notification_queue from anon, authenticated;
grant select on ledger_groups, ledger_members, ledger_expenses, ledger_settlements, ledger_recurring, ledger_audit to authenticated;

-- ---------------------------------------------------------------- helpers
create or replace function ledger_iso(ts bigint) returns text language sql immutable as $$
  select to_char(to_timestamp(ts / 1000.0) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
$$;
create or replace function ledger_reject(reason text) returns jsonb language sql immutable as $$
  select jsonb_build_object('status','rejected','reason',reason,'entities','[]'::jsonb,'audit','[]'::jsonb);
$$;
create or replace function ledger_sum(arr jsonb) returns bigint language sql immutable as $$
  select coalesce(sum((x->>'amountMinor')::bigint), 0) from jsonb_array_elements(coalesce(arr,'[]'::jsonb)) x;
$$;

-- What an invite link shows before the person joins (name and claimable guest profiles).
create or replace function ledger_invite_preview(gid text, code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g ledger_groups;
begin
  select * into g from ledger_groups where id = gid and invite_code = code;
  if not found then raise exception 'That invite is not valid'; end if;
  return jsonb_build_object('name', g.name, 'baseCurrency', g.base_currency,
    'guests', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name)) from ledger_members m where m.group_id = gid and m.is_guest), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------- the one write path
-- op = {opId, type, groupId, baseTs, payload, auditDraft:[{action,targetId,summary,changes}]}
-- Returns {status: ok|rejected|duplicate|exists, reason, conflict, entities:[{kind,row}], audit:[...], serverTs}
create or replace function ledger_apply_op(op jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  gid text := op->>'groupId';
  typ text := op->>'type';
  p   jsonb := op->'payload';
  g   ledger_groups;
  actor ledger_members;
  cur jsonb; e jsonb; row jsonb; ts bigint; base_ts bigint;
  ents jsonb := '[]'::jsonb; auds jsonb := '[]'::jsonb; conflict jsonb := null;
  d jsonb; i int := 0; aid text; ver int; m ledger_members;
  stamp jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if exists (select 1 from ledger_ops where op_id = op->>'opId') then
    return jsonb_build_object('status','duplicate','entities','[]'::jsonb,'audit','[]'::jsonb);
  end if;

  if typ = 'group.create' then
    if exists (select 1 from ledger_groups where id = gid) then return ledger_reject('exists'); end if;
    ts := (extract(epoch from clock_timestamp()) * 1000)::bigint;
    stamp := jsonb_build_object('serverTs', ts, 'updatedAt', ledger_iso(ts));
    row := (p->'group') || jsonb_build_object('locked', false, 'archived', false) || stamp;
    insert into ledger_groups(id, name, base_currency, invite_code, budget_minor, created_by, last_ts, server_ts, doc)
      values (gid, row->>'name', row->>'baseCurrency', row->>'inviteCode', nullif(row->>'budgetMinor','')::bigint, p->'creator'->>'id', ts, ts, row);
    ents := ents || jsonb_build_object('kind','group','row',row);
    d := (p->'creator') || jsonb_build_object('groupId', gid, 'role','admin', 'isGuest', false, 'claimedBy', uid::text, 'joinedAt', ledger_iso(ts)) || stamp;
    insert into ledger_members(group_id, id, name, is_guest, auth_uid, role, upi_id, server_ts, doc)
      values (gid, d->>'id', d->>'name', false, uid, 'admin', d->>'upiId', ts, d);
    ents := ents || jsonb_build_object('kind','member','row',d);
    auds := jsonb_build_array(jsonb_build_object('id','a_'||(op->>'opId'),'groupId',gid,'at',ts,'actorId',d->>'id','actorName',d->>'name','action','group.create','targetId',gid,'summary',(d->>'name')||' created the group "'||(row->>'name')||'"','changes','[]'::jsonb));
    insert into ledger_audit(id, group_id, at, actor_id, actor_name, action, target_id, summary, changes, doc)
      select a->>'id', gid, ts, a->>'actorId', a->>'actorName', a->>'action', a->>'targetId', a->>'summary', '[]', a from jsonb_array_elements(auds) a;
    insert into ledger_ops(op_id, group_id) values (op->>'opId', gid);
    return jsonb_build_object('status','ok','entities',ents,'audit',auds,'serverTs',ts);
  end if;

  select * into g from ledger_groups where id = gid for update;      -- serialises writers per group
  if not found then return ledger_reject('no_group'); end if;
  ts := greatest((extract(epoch from clock_timestamp()) * 1000)::bigint, g.last_ts + 1);
  update ledger_groups set last_ts = ts where id = gid;
  stamp := jsonb_build_object('serverTs', ts, 'updatedAt', ledger_iso(ts));

  -- joining with an invite code
  if typ in ('member.join','member.claim') then
    if g.invite_code is distinct from p->>'inviteCode' then return ledger_reject('bad_invite'); end if;
    if g.archived then return ledger_reject('group_locked'); end if;
    if typ = 'member.join' then
      if exists (select 1 from ledger_members where group_id = gid and auth_uid = uid) then return ledger_reject('already_member'); end if;
      d := (p->'member') || jsonb_build_object('groupId', gid, 'role','member', 'isGuest', false, 'claimedBy', uid::text, 'joinedAt', ledger_iso(ts)) || stamp;
      insert into ledger_members(group_id, id, name, is_guest, auth_uid, role, upi_id, server_ts, doc)
        values (gid, d->>'id', d->>'name', false, uid, 'member', d->>'upiId', ts, d);
      aid := d->>'id';
      auds := jsonb_build_array(jsonb_build_object('action','member.join','targetId',aid,'summary',(d->>'name')||' joined the group','changes','[]'::jsonb));
    else
      select * into m from ledger_members where group_id = gid and id = p->>'memberId' for update;
      if not found then return ledger_reject('no_member'); end if;
      if not m.is_guest and m.auth_uid is not null and m.auth_uid <> uid then return ledger_reject('already_claimed'); end if;
      d := m.doc || jsonb_build_object('isGuest', false, 'claimedBy', uid::text) || stamp;
      update ledger_members set is_guest = false, auth_uid = uid, server_ts = ts, doc = d where group_id = gid and id = m.id;
      aid := m.id;
      auds := jsonb_build_array(jsonb_build_object('action','member.claim','targetId',aid,'summary',(m.name)||' joined and claimed their profile','changes','[]'::jsonb));
    end if;
    ents := jsonb_build_array(jsonb_build_object('kind','member','row',d));
    -- fall through to the audit writer with the joiner as actor
    insert into ledger_audit(id, group_id, at, actor_id, actor_name, action, target_id, summary, changes, doc)
      values ('a_'||(op->>'opId'), gid, ts, aid, d->>'name', auds->0->>'action', aid, auds->0->>'summary', '[]',
              (auds->0) || jsonb_build_object('id','a_'||(op->>'opId'),'groupId',gid,'at',ts,'actorId',aid,'actorName',d->>'name'));
    insert into ledger_ops(op_id, group_id) values (op->>'opId', gid);
    return jsonb_build_object('status','ok','entities',ents,
      'audit', jsonb_build_array((auds->0) || jsonb_build_object('id','a_'||(op->>'opId'),'groupId',gid,'at',ts,'actorId',aid,'actorName',d->>'name')),'serverTs',ts);
  end if;

  -- everything else: the caller must own a claimed member profile in this group
  select * into actor from ledger_members where group_id = gid and auth_uid = uid and not is_guest;
  if not found then return ledger_reject('not_a_member'); end if;
  if (g.locked or g.archived) and typ <> 'nudge' then
    if not (typ = 'group.update' and actor.role = 'admin'
            and not exists (select 1 from jsonb_object_keys(p->'patch') k where k not in ('locked','archived'))) then
      return ledger_reject('group_locked');
    end if;
  end if;

  if typ in ('expense.upsert','expense.ensure') then
    e := p->'expense';
    if (e->>'baseAmountMinor')::bigint <= 0
       or ledger_sum(e->'payersBase') <> (e->>'baseAmountMinor')::bigint
       or ledger_sum(e->'shares')     <> (e->>'baseAmountMinor')::bigint
       or ledger_sum(e->'payers')     <> (e->>'amountMinor')::bigint then
      return ledger_reject('invalid_expense');
    end if;
    if exists (select 1 from jsonb_array_elements((e->'payersBase') || (e->'shares')) x
               where not exists (select 1 from ledger_members mm where mm.group_id = gid and mm.id = x->>'memberId')) then
      return ledger_reject('unknown_member');
    end if;
    select doc, version, server_ts into cur, ver, base_ts from ledger_expenses where group_id = gid and id = e->>'id' for update;
    if cur is not null and typ = 'expense.ensure' then
      insert into ledger_ops(op_id, group_id) values (op->>'opId', gid);
      return jsonb_build_object('status','exists','entities','[]'::jsonb,'audit','[]'::jsonb);
    end if;
    if cur is not null and (cur->>'isDeleted')::boolean then return ledger_reject('deleted'); end if;
    ver := coalesce(ver, 0) + 1;
    row := e || jsonb_build_object('groupId', gid, 'isDeleted', false, 'version', ver, 'updatedBy', actor.id,
             'createdBy', coalesce(cur->>'createdBy', e->>'createdBy', actor.id),
             'createdAt', coalesce(cur->>'createdAt', e->>'createdAt', ledger_iso(ts))) || stamp;
    insert into ledger_expenses(group_id, id, title, category, notes, spent_at, currency, amount_minor, fx_rate, base_amount_minor, split_type,
        payers, split_input, split_details, payers_base, recurring_rule_id, version, created_by, updated_by, created_at, updated_at, server_ts, doc)
      values (gid, row->>'id', row->>'title', row->>'category', row->>'notes', (row->>'spentAt')::timestamptz, row->>'currency',
        (row->>'amountMinor')::bigint, (row->>'fxRate')::numeric, (row->>'baseAmountMinor')::bigint, row->>'splitType',
        row->'payers', row->'split', row->'shares', row->'payersBase', row->>'recurringRuleId', ver, row->>'createdBy', actor.id,
        (row->>'createdAt')::timestamptz, to_timestamp(ts / 1000.0), ts, row)
      on conflict (group_id, id) do update set title = excluded.title, category = excluded.category, notes = excluded.notes,
        spent_at = excluded.spent_at, currency = excluded.currency, amount_minor = excluded.amount_minor, fx_rate = excluded.fx_rate,
        base_amount_minor = excluded.base_amount_minor, split_type = excluded.split_type, payers = excluded.payers, split_input = excluded.split_input,
        split_details = excluded.split_details, payers_base = excluded.payers_base, version = excluded.version, updated_by = excluded.updated_by,
        updated_at = excluded.updated_at, server_ts = excluded.server_ts, doc = excluded.doc;
    ents := jsonb_build_array(jsonb_build_object('kind','expense','row',row));
    if cur is not null and nullif(op->>'baseTs','') is not null and base_ts > (op->>'baseTs')::bigint and cur->>'updatedBy' <> actor.id then
      conflict := jsonb_build_object('overwrote', cur->>'updatedBy',
        'overwroteName', (select name from ledger_members where group_id = gid and id = cur->>'updatedBy'), 'at', base_ts);
    end if;

  elsif typ in ('expense.delete','expense.restore') then
    select doc, version into cur, ver from ledger_expenses where group_id = gid and id = p->>'id' for update;
    if cur is null then return ledger_reject('not_found'); end if;
    if (cur->>'isDeleted')::boolean = (typ = 'expense.delete') then
      insert into ledger_ops(op_id, group_id) values (op->>'opId', gid);
      return jsonb_build_object('status','ok','entities','[]'::jsonb,'audit','[]'::jsonb,'serverTs',ts);
    end if;
    row := cur || jsonb_build_object('isDeleted', typ = 'expense.delete', 'deletedAt', case when typ = 'expense.delete' then to_jsonb(ledger_iso(ts)) else 'null'::jsonb end,
             'deletedBy', case when typ = 'expense.delete' then to_jsonb(actor.id) else 'null'::jsonb end, 'updatedBy', actor.id, 'version', ver + 1) || stamp;
    update ledger_expenses set is_deleted = (typ = 'expense.delete'), deleted_at = case when typ = 'expense.delete' then to_timestamp(ts / 1000.0) end,
      version = ver + 1, updated_by = actor.id, updated_at = to_timestamp(ts / 1000.0), server_ts = ts, doc = row where group_id = gid and id = p->>'id';
    ents := jsonb_build_array(jsonb_build_object('kind','expense','row',row));

  elsif typ = 'settlement.add' then
    e := p->'settlement';
    if (e->>'amountMinor')::bigint <= 0 or e->>'fromMemberId' = e->>'toMemberId'
       or (select count(*) from ledger_members where group_id = gid and id in (e->>'fromMemberId', e->>'toMemberId')) <> 2 then
      return ledger_reject('bad_settlement');
    end if;
    row := e || jsonb_build_object('groupId', gid, 'isDeleted', false, 'createdBy', actor.id) || stamp;
    insert into ledger_settlements(group_id, id, from_member_id, to_member_id, amount_minor, note, settled_at, created_by, server_ts, doc)
      values (gid, row->>'id', row->>'fromMemberId', row->>'toMemberId', (row->>'amountMinor')::bigint, row->>'note', (row->>'settledAt')::timestamptz, actor.id, ts, row)
      on conflict (group_id, id) do nothing;
    ents := jsonb_build_array(jsonb_build_object('kind','settlement','row',row));

  elsif typ in ('settlement.delete','settlement.restore') then
    select doc into cur from ledger_settlements where group_id = gid and id = p->>'id' for update;
    if cur is null then return ledger_reject('not_found'); end if;
    row := cur || jsonb_build_object('isDeleted', typ = 'settlement.delete') || stamp;
    update ledger_settlements set is_deleted = (typ = 'settlement.delete'), server_ts = ts, doc = row where group_id = gid and id = p->>'id';
    ents := jsonb_build_array(jsonb_build_object('kind','settlement','row',row));

  elsif typ = 'member.add' then
    d := (p->'member') || jsonb_build_object('groupId', gid, 'role','member', 'isGuest', true, 'claimedBy', null, 'joinedAt', ledger_iso(ts)) || stamp;
    insert into ledger_members(group_id, id, name, is_guest, role, server_ts, doc) values (gid, d->>'id', d->>'name', true, 'member', ts, d) on conflict do nothing;
    ents := jsonb_build_array(jsonb_build_object('kind','member','row',d));

  elsif typ = 'member.update' then
    select * into m from ledger_members where group_id = gid and id = p->>'id' for update;
    if not found then return ledger_reject('not_found'); end if;
    if m.id <> actor.id and actor.role <> 'admin' and not m.is_guest then return ledger_reject('forbidden'); end if;
    d := m.doc;
    if p->'patch' ? 'name'        then d := d || jsonb_build_object('name', p->'patch'->'name'); end if;
    if p->'patch' ? 'upiId'       then d := d || jsonb_build_object('upiId', p->'patch'->'upiId'); end if;
    if p->'patch' ? 'budgetMinor' then d := d || jsonb_build_object('budgetMinor', p->'patch'->'budgetMinor'); end if;
    if p->'patch' ? 'role' and actor.role = 'admin' and m.id <> actor.id then d := d || jsonb_build_object('role', p->'patch'->'role'); end if;
    d := d || stamp;
    update ledger_members set name = d->>'name', upi_id = d->>'upiId', budget_minor = nullif(d->>'budgetMinor','')::bigint, role = d->>'role', server_ts = ts, doc = d
      where group_id = gid and id = m.id;
    ents := jsonb_build_array(jsonb_build_object('kind','member','row',d));

  elsif typ = 'group.update' then
    if actor.role <> 'admin' then return ledger_reject('forbidden'); end if;
    row := g.doc;
    if p->'patch' ? 'name'        then row := row || jsonb_build_object('name', p->'patch'->'name'); end if;
    if p->'patch' ? 'budgetMinor' then row := row || jsonb_build_object('budgetMinor', p->'patch'->'budgetMinor'); end if;
    if p->'patch' ? 'locked'      then row := row || jsonb_build_object('locked', p->'patch'->'locked'); end if;
    if p->'patch' ? 'archived'    then row := row || jsonb_build_object('archived', p->'patch'->'archived'); end if;
    row := row || stamp;
    update ledger_groups set name = row->>'name', budget_minor = nullif(row->>'budgetMinor','')::bigint,
      locked = (row->>'locked')::boolean, archived = (row->>'archived')::boolean, server_ts = ts, doc = row where id = gid;
    ents := jsonb_build_array(jsonb_build_object('kind','group','row',row));

  elsif typ = 'recurring.upsert' then
    e := p->'rule';
    row := e || jsonb_build_object('groupId', gid, 'createdBy', actor.id) || stamp;
    insert into ledger_recurring(group_id, id, freq, every_n, start_at, end_at, active, template, created_by, server_ts, doc)
      values (gid, row->>'id', row->>'freq', coalesce((row->>'interval')::int, 1), (row->>'startAt')::timestamptz, nullif(row->>'endAt','')::timestamptz,
              coalesce((row->>'active')::boolean, true), row->'template', actor.id, ts, row)
      on conflict (group_id, id) do update set freq = excluded.freq, every_n = excluded.every_n, start_at = excluded.start_at, end_at = excluded.end_at,
        active = excluded.active, template = excluded.template, server_ts = excluded.server_ts, doc = excluded.doc;
    ents := jsonb_build_array(jsonb_build_object('kind','recurring','row',row));

  elsif typ = 'recurring.stop' then
    select doc into cur from ledger_recurring where group_id = gid and id = p->>'id' for update;
    if cur is null then return ledger_reject('not_found'); end if;
    row := cur || jsonb_build_object('active', false) || stamp;
    update ledger_recurring set active = false, server_ts = ts, doc = row where group_id = gid and id = p->>'id';
    ents := jsonb_build_array(jsonb_build_object('kind','recurring','row',row));

  elsif typ = 'nudge' then
    if not exists (select 1 from ledger_members where group_id = gid and id = p->>'toMemberId') then return ledger_reject('not_found'); end if;

  else
    return ledger_reject('unknown_op');
  end if;

  -- audit rows: text from the client, actor / time / ids from the server
  for d in select * from jsonb_array_elements(coalesce(op->'auditDraft', '[]'::jsonb)) loop
    aid := 'a_' || (op->>'opId') || case when i = 0 then '' else '_' || i end;
    row := jsonb_build_object('id', aid, 'groupId', gid, 'at', ts, 'actorId', actor.id, 'actorName', actor.name, 'action', d->>'action', 'targetId', d->>'targetId',
             'summary', left(d->>'summary', 400), 'changes', coalesce(d->'changes', '[]'::jsonb));
    if conflict is not null and i = 0 then row := row || jsonb_build_object('conflict', conflict); end if;
    insert into ledger_audit(id, group_id, at, actor_id, actor_name, action, target_id, summary, changes, conflict, doc)
      values (aid, gid, ts, actor.id, actor.name, row->>'action', row->>'targetId', row->>'summary', row->'changes', conflict, row);
    auds := auds || row; i := i + 1;
  end loop;

  insert into ledger_ops(op_id, group_id) values (op->>'opId', gid);
  return jsonb_build_object('status','ok','entities',ents,'audit',auds,'conflict',conflict,'serverTs',ts);
end $$;

revoke all on function ledger_apply_op(jsonb) from public, anon;
grant execute on function ledger_apply_op(jsonb) to authenticated;
grant execute on function ledger_invite_preview(text, text) to authenticated;

-- ---------------------------------------------------------------- push notification hook
-- Each audit row queues a notification for the members it affects. Deliver them with a Supabase Edge Function
-- or a cron worker that reads rows where sent_at is null (FCM / Web Push / WhatsApp), then sets sent_at.
create or replace function ledger_queue_notifications() returns trigger language plpgsql security definer set search_path = public as $$
declare e jsonb; s jsonb; gname text; ids text[];
begin
  select name into gname from ledger_groups where id = new.group_id;
  if new.action in ('expense.create','expense.update','expense.delete','expense.restore') then
    select doc into e from ledger_expenses where group_id = new.group_id and id = new.target_id;
    select array_agg(distinct x->>'memberId') into ids from jsonb_array_elements(coalesce(e->'shares','[]'::jsonb) || coalesce(e->'payersBase','[]'::jsonb)) x;
  elsif new.action = 'settlement.add' then
    select doc into s from ledger_settlements where group_id = new.group_id and id = new.target_id;
    ids := array[s->>'fromMemberId', s->>'toMemberId'];
  elsif new.action = 'nudge' then ids := array[new.target_id];
  else return new; end if;
  insert into ledger_notification_queue(group_id, recipient_member_id, kind, title, body)
    select new.group_id, m.id, split_part(new.action, '.', 1),
           gname || case new.action when 'expense.create' then ': new bill' when 'expense.update' then ': split edited' when 'settlement.add' then ': payment recorded' when 'nudge' then ': reminder' else ': bill changed' end,
           new.summary
    from ledger_members m
    where m.group_id = new.group_id and m.id = any(ids) and m.id is distinct from new.actor_id and m.auth_uid is not null;
  return new;
end $$;
drop trigger if exists ledger_audit_notify on ledger_audit;
create trigger ledger_audit_notify after insert on ledger_audit for each row execute function ledger_queue_notifications();

-- ---------------------------------------------------------------- realtime
-- Realtime respects the row level security above, so a device only receives rows of its own groups.
do $$ begin
  begin alter publication supabase_realtime add table ledger_groups, ledger_members, ledger_expenses, ledger_settlements, ledger_recurring, ledger_audit;
  exception when duplicate_object then null; end;
end $$;
