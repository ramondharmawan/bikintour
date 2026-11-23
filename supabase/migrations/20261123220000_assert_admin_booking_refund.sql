-- Penegasan tinjauan: admin booking & refund hanya staf/admin platform.

-- (definisi akhir public.admin_create_booking(p_legsjsonb,p_contact_nametext,p_contact_emailtext,p_contact_phonetext,p_customeruuiddefaultnull,p_mark_paidbooleandefaultfalse,p_referencetextdefaultnull) sudah di migrasi lebih awal)

-- (definisi akhir public.refund_booking_item(p_itemuuid,p_reasontext) sudah di migrasi lebih awal)

revoke all on function public.admin_create_booking(jsonb, text, text, text, uuid, boolean, text) from public, anon;
revoke all on function public.refund_booking_item(uuid, text) from public, anon;
grant execute on function public.admin_create_booking(jsonb, text, text, text, uuid, boolean, text) to authenticated;
grant execute on function public.refund_booking_item(uuid, text) to authenticated;
