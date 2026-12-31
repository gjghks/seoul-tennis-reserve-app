-- booked_courts counts every court that is not open, including rounds that ended or have not started.
-- full_courts counts only 예약마감, so the real rate is full / (available + full). NULL = recorded before this column.
alter table public.reservation_snapshots add column if not exists full_courts integer;
