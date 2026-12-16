-- مرحلہ: Cloudflare منتقلی — روزانہ خودکار بیک اپ کا وقت مقرر کرنا
-- Supabase خود روزانہ صبح 7 بجے (پاکستان) نئے نظام کے بیک اپ والے
-- صفحے کو بلائے گا۔ چلانے سے پہلے نیچے YOUR_CRON_SECRET کی جگہ
-- وہی لمبا لفظ لکھیں جو Cloudflare میں CRON_SECRET کی قدر رکھی تھی۔

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('madrasa-daily-backup')
where exists (select 1 from cron.job where jobname = 'madrasa-daily-backup');

select cron.schedule(
  'madrasa-daily-backup',
  '0 2 * * *',
  $$
  select net.http_get(
    url := 'https://madarsa-management-system.hameedum673.workers.dev/api/cron/backup',
    headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET'),
    timeout_milliseconds := 55000
  );
  $$
);
