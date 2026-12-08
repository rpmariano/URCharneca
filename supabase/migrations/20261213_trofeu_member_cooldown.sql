-- Troféu: hora do último pedido de atualização feito por um atleta (não administrador).
-- A Edge Function trofeu-sync usa-a para limitar os atletas a um pedido a cada 10 minutos,
-- mesmo quando o site ainda não publicou classificações (e por isso nada mais é gravado).
-- Só a função (service role) escreve; não muda RLS.
alter table public.trofeu_seasons add column if not exists last_member_request_at timestamptz;
