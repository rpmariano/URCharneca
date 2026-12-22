/**
 * Lista escrita num só campo ("6,2 km às 09:30, 3,3 km às 10:20"). A vírgula entre dois algarismos é decimal e não
 * separa; "10 km,5 km" (sem espaço) separa, porque antes da vírgula não há um algarismo.
 * Depois de uma hora ("09:30,5 km") também separa. Sem lookbehind: os iPhones com iOS anterior ao 16.4 não o leem.
 */
export const splitList = (v: string): string[] =>
  v
    .replace(/(:\d\d),/g, '$1;')
    .replace(/(\d),(?=\d)/g, '$1\u0000')
    .split(/[,;]/)
    .map((s) => s.replace(/\u0000/g, ',').trim())
    .filter(Boolean)
