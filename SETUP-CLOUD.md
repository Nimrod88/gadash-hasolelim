# הפעלת סנכרון ענן (Supabase, תכנית חינמית)

1. supabase.com > Sign in with GitHub > New project (שם: gadash-netofa, תכנית Free). לא להזין כרטיס אשראי.
2. SQL Editor > להריץ:

```sql
create table public.records (
  k text primary key, v jsonb, t bigint not null default 0,
  del boolean not null default false, updated_at timestamptz not null default now());
create table public.members (email text primary key);
insert into public.members(email) values ('EMAIL1@example.com'); -- להחליף/להוסיף מיילים מורשים
create or replace function public.touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger records_touch before insert or update on public.records
  for each row execute function public.touch();
create index on public.records(updated_at);
alter table public.records enable row level security;
alter table public.members enable row level security;
create policy rec_all on public.records for all to authenticated
  using (lower(auth.jwt()->>'email') in (select lower(email) from public.members))
  with check (lower(auth.jwt()->>'email') in (select lower(email) from public.members));
```
3. Authentication > Providers > Email: מופעל. Authentication > Sign In / Providers: לכבות "Allow new users to sign up" אחרי שיצרת משתמשים, או להשאיר (הרשאות הנתונים נשלטות ע"י members).
4. Authentication > Email Templates > Magic Link: להחליף את הגוף ל: `קוד הכניסה שלך: {{ .Token }}`
5. Project Settings > API: להעתיק Project URL ו-anon public key (לא service_role!) ולשלוח לבונה. הם ערכים ציבוריים בתכנון.
הערה: בתכנית החינמית פרויקט לא פעיל שבוע נעצר זמנית; פותחים אותו מחדש בלחיצה.


## מצב בפועל
הפרויקט gadash-netofa הוקם (Free), ה-SQL הורץ (כולל GRANT ל-authenticated, כי ה-Data API לא מקבל טבלאות אוטומטית), Site URL ו-Redirect = כתובת האפליקציה. כניסה: קישור קסם במייל (התבנית הקבועה של Supabase; עריכת תבנית לקוד דורשת SMTP חיצוני). הוספת משתמש מורשה: `insert into members(email) values ('...');`
