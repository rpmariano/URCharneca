-- Quem cancela a inscrição e volta a inscrever-se vai para o fim da fila da carrinha.
-- Antes ficava com a hora do primeiro pedido e passava à frente de quem tinha subido da lista de espera.
-- Só substitui a função de 20261125_van_requests.sql (o trigger é o mesmo) e não altera nenhuma inscrição existente.

create or replace function public.set_van_requested_at() returns trigger
language plpgsql set search_path = public as $$
declare
  van_modes constant text[] := array['van_roundtrip', 'van_return_only'];
  stamp text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if not (new.transport_mode = any (van_modes)) then
    new.van_requested_at := null;               -- deixou de querer carrinha: sai da fila
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- um admin pode inscrever com uma hora indicada (ex.: pedidos recebidos por mensagem)
    if not (public.is_admin() and new.van_requested_at is not null) then
      new.van_requested_at := stamp;
    end if;
  elsif not (old.transport_mode = any (van_modes)) then
    new.van_requested_at := stamp;              -- passou agora para a carrinha
  elsif old.status = 'cancelled' and new.status is distinct from 'cancelled' then
    new.van_requested_at := stamp;              -- tinha cancelado e volta a inscrever-se: fim da fila
  elsif not public.is_admin() then
    new.van_requested_at := old.van_requested_at; -- manter a vez já conquistada (ex.: mudar de ida/volta para só regresso)
  end if;
  return new;
end $$;
