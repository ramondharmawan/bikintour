-- Guard and audit triggers

drop trigger if exists operators_guard on public.operators;
create trigger operators_guard before update on public.operators
for each row execute function public.operators_guard();
drop trigger if exists operators_audit on public.operators;
create trigger operators_audit after insert or update or delete on public.operators
for each row execute function public.audit_row();

drop trigger if exists boats_move on public.boats;
create trigger boats_move before update on public.boats
for each row execute function public.block_operator_move();
drop trigger if exists boats_audit on public.boats;
create trigger boats_audit after insert or update or delete on public.boats
for each row execute function public.audit_row();

drop trigger if exists routes_move on public.routes;
create trigger routes_move before update on public.routes
for each row execute function public.block_operator_move();
drop trigger if exists routes_audit on public.routes;
create trigger routes_audit after insert or update or delete on public.routes
for each row execute function public.audit_row();

drop trigger if exists templates_same on public.schedule_templates;
create trigger templates_same before insert or update on public.schedule_templates
for each row execute function public.same_operator_boat_route();

drop trigger if exists departures_guard on public.departures;
create trigger departures_guard before insert or update on public.departures
for each row execute function public.departures_guard();
drop trigger if exists departures_audit on public.departures;
create trigger departures_audit after insert or update or delete on public.departures
for each row execute function public.audit_row();

drop trigger if exists fares_guard on public.fare_rules;
create trigger fares_guard before insert or update on public.fare_rules
for each row execute function public.fare_guard();
drop trigger if exists fares_audit on public.fare_rules;
create trigger fares_audit after insert or update or delete on public.fare_rules
for each row execute function public.audit_row();

drop trigger if exists commission_audit on public.commission_rules;
create trigger commission_audit after insert or update or delete on public.commission_rules
for each row execute function public.audit_row();

drop trigger if exists images_guard on public.boat_images;
create trigger images_guard before insert or update on public.boat_images
for each row execute function public.boat_image_guard();

drop trigger if exists docs_guard on public.operator_documents;
create trigger docs_guard before insert or update on public.operator_documents
for each row execute function public.documents_guard();

drop trigger if exists items_guard on public.booking_items;
create trigger items_guard before insert or update on public.booking_items
for each row execute function public.booking_items_guard();

drop trigger if exists members_guard on public.operator_memberships;
create trigger members_guard before insert or update on public.operator_memberships
for each row execute function public.memberships_guard();
drop trigger if exists members_audit on public.operator_memberships;
create trigger members_audit after insert or update or delete on public.operator_memberships
for each row execute function public.audit_row();

drop trigger if exists settlements_audit on public.settlements;
create trigger settlements_audit after insert or update or delete on public.settlements
for each row execute function public.audit_row();
