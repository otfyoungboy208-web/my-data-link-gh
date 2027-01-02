-- All rows here are private test records with no link to any customer/account.
insert into public.advertisements(id,title,is_active,placements) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Private test ad',true,array['home']);
select public.record_advertisement_event('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','impression');
select public.record_advertisement_event('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','click');
do $$ begin
 if (select impressions from public.advertisement_stats limit 1) <> 1 then raise exception 'Wrong impressions'; end if;
 if (select clicks from public.advertisement_stats limit 1) <> 1 then raise exception 'Wrong clicks'; end if;
end $$;
update public.advertisements set is_active=false;
do $$ begin if public.record_advertisement_event('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','click') then raise exception 'Inactive ad counted'; end if;end $$;
update public.advertisements set is_active=true,starts_at=now()+interval '1 day';
do $$ begin if public.record_advertisement_event('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','impression') then raise exception 'Future ad counted'; end if;end $$;
update public.advertisements set starts_at=null,ends_at=now()-interval '1 second';
do $$ begin if public.record_advertisement_event('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','impression') then raise exception 'Ended ad counted'; end if;end $$;
insert into public.support_tickets(id,reference,customer_email,subject,channel,guest_name) values('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','CHAT-TEST','','Live chat','chat','Guest Test');
insert into public.support_chat_guests(ticket_id,token_hash) values('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',repeat('a',64));
insert into public.support_messages(ticket_id,sender_role,message) values('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','customer','Private test message');
set role authenticated;
select set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}',false);
do $$ begin
 if (select count(*) from public.support_tickets) <> 0 then raise exception 'Guest ticket leaked'; end if;
 if (select count(*) from public.support_messages) <> 0 then raise exception 'Guest message leaked'; end if;
 if (select count(*) from public.advertisements) <> 0 then raise exception 'Admin ads leaked'; end if;
 if has_table_privilege(current_user,'public.support_chat_guests','SELECT') then raise exception 'Guest tokens granted to authenticated'; end if;
end $$;
reset role;
set role anon;
do $$ begin
 if has_table_privilege(current_user,'public.support_tickets','SELECT') then raise exception 'Anonymous ticket grant'; end if;
 if has_function_privilege(current_user,'public.record_advertisement_event(uuid,text)','EXECUTE') then raise exception 'Anonymous event grant'; end if;
end $$;
reset role;
set role service_role;
select count(*) from public.advertisements;
select count(*) from public.support_chat_guests;
reset role;
delete from public.support_tickets where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
do $$ begin if (select count(*) from public.support_chat_guests) <> 0 or (select count(*) from public.support_messages)<>0 then raise exception 'Cascade failed'; end if; end $$;
select 'PART4_DATABASE_ASSERTIONS_PASS' as result;
