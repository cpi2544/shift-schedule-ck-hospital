-- ============================================================================
-- ระบบจัดตารางเวรพยาบาล หอผู้ป่วยสูตินรีเวชกรรม (Supabase Cloud Schema)
-- วิธีใช้: คัดลอกไฟล์นี้ทั้งหมดไปวางใน Supabase Dashboard > SQL Editor แล้วกด Run
-- ** สามารถเปลี่ยนรหัสผ่านเริ่มต้น 'ck2569' ด้านล่างเป็นรหัสผ่านที่ต้องการก่อนกด Run ได้ **
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

-- 1. ตารางเก็บรหัสผ่านหอผู้ป่วย (เข้ารหัสด้วย bcrypt ฝั่งเซิร์ฟเวอร์)
create table if not exists public.ward_config (
  id integer primary key check (id = 1),
  passcode_hash text not null,
  updated_at timestamptz not null default now()
);

-- ตั้งรหัสผ่านเริ่มต้น (เปลี่ยน 'ck2569' เป็นรหัสที่ต้องการก่อนกด Run ได้เลย)
insert into public.ward_config (id, passcode_hash)
values (1, extensions.crypt('ck2569', extensions.gen_salt('bf')))
on conflict (id) do nothing;

-- 2. ตารางเก็บข้อมูลตารางเวรรายเดือนและอัตราค่าเวร
create table if not exists public.ward_store (
  key text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- 3. เปิด Row Level Security (RLS) และปิดการเข้าถึงตารางโดยตรงจากภายนอกทั้งหมด
--    (ต้องผ่าน RPC ที่ตรวจรหัสผ่านเท่านั้น จึงจะอ่าน/เขียนข้อมูลได้)
alter table public.ward_config enable row level security;
alter table public.ward_store enable row level security;

revoke all on public.ward_config from anon, authenticated;
revoke all on public.ward_store from anon, authenticated;

-- 4. ฟังก์ชันตรวจสอบรหัสผ่าน (Internal Helper)
create or replace function public._ward_check_passcode(p_passcode text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hash text;
begin
  if p_passcode is null or length(trim(p_passcode)) = 0 then
    return false;
  end if;

  select passcode_hash into v_hash
  from public.ward_config
  where id = 1;

  if v_hash is null then
    return false;
  end if;

  return extensions.crypt(p_passcode, v_hash) = v_hash;
end;
$$;

revoke all on function public._ward_check_passcode(text) from public, anon, authenticated;

-- 5. RPC: ตรวจรหัสผ่านตอนเข้าสู่ระบบ
create or replace function public.ward_verify_passcode(p_passcode text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  return public._ward_check_passcode(p_passcode);
end;
$$;

-- 6. RPC: ดึงข้อมูลตาม key (เช่น month_2570_01 หรือ pay_rates)
create or replace function public.ward_get_item(p_passcode text, p_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.ward_store%rowtype;
begin
  if not public._ward_check_passcode(p_passcode) then
    raise exception 'INVALID_PASSCODE' using errcode = '28000';
  end if;

  select * into v_row
  from public.ward_store
  where key = p_key;

  if not found then
    return jsonb_build_object('found', false, 'data', null, 'updated_at', null);
  end if;

  return jsonb_build_object(
    'found', true,
    'data', v_row.data,
    'updated_at', v_row.updated_at
  );
end;
$$;

-- 7. RPC: บันทึก/อัปเดตข้อมูลขึ้น Cloud
create or replace function public.ward_upsert_item(p_passcode text, p_key text, p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_updated timestamptz;
begin
  if not public._ward_check_passcode(p_passcode) then
    raise exception 'INVALID_PASSCODE' using errcode = '28000';
  end if;

  insert into public.ward_store (key, data, updated_at)
  values (p_key, p_data, now())
  on conflict (key)
  do update set
    data = excluded.data,
    updated_at = now()
  returning updated_at into v_updated;

  return jsonb_build_object('ok', true, 'updated_at', v_updated);
end;
$$;

-- 8. RPC: ดูรายการเดือนทั้งหมดที่บันทึกไว้บน Cloud
create or replace function public.ward_list_keys(p_passcode text)
returns table(key text, updated_at timestamptz)
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if not public._ward_check_passcode(p_passcode) then
    raise exception 'INVALID_PASSCODE' using errcode = '28000';
  end if;

  return query
  select s.key, s.updated_at
  from public.ward_store s
  order by s.updated_at desc;
end;
$$;

-- 9. RPC: เปลี่ยนรหัสผ่านหอผู้ป่วย
create or replace function public.ward_change_passcode(p_old_passcode text, p_new_passcode text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if not public._ward_check_passcode(p_old_passcode) then
    return false;
  end if;

  if p_new_passcode is null or length(trim(p_new_passcode)) < 4 then
    raise exception 'PASSCODE_TOO_SHORT';
  end if;

  update public.ward_config
  set passcode_hash = extensions.crypt(trim(p_new_passcode), extensions.gen_salt('bf')),
      updated_at = now()
  where id = 1;

  return true;
end;
$$;

-- อนุญาตให้ anon เรียกเฉพาะ RPC ที่ปลอดภัยเหล่านี้เท่านั้น
grant execute on function public.ward_verify_passcode(text) to anon, authenticated;
grant execute on function public.ward_get_item(text, text) to anon, authenticated;
grant execute on function public.ward_upsert_item(text, text, jsonb) to anon, authenticated;
grant execute on function public.ward_list_keys(text) to anon, authenticated;
grant execute on function public.ward_change_passcode(text, text) to anon, authenticated;
