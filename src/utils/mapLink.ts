import { tidyText } from './display'

/** Pesquisa do local no Google Maps (abre a app de mapas no telemóvel); sem local certo não há ligação. */
export function mapUrl(place: string | null | undefined): string | null {
  const text = tidyText(place).trim()
  if (!text || /\b(a|por) (definir|confirmar|anunciar)\b/i.test(text)) return null
  const query = /portugal/i.test(text) ? text : `${text}, Portugal`
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}
