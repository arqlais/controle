/** Hoje no horário de quem está usando (AAAA-MM-DD). Com toISOString, depois das 21h no Brasil já virava "amanhã". */
export const hojeLocal = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
