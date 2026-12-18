-- Preserve existing tripod and other devices, including their booking history.
alter table public.devices
  drop constraint devices_kind_check,
  add constraint devices_kind_check check (
    kind in ('camera','lens','drone','laptop','mic','headphones','tripod','other')
  );
