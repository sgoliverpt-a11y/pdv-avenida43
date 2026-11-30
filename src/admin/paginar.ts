// O Supabase devolve no máximo 1.000 linhas por consulta; para relatórios, busca em páginas.
export async function todasAsPaginas<T>(consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, maximo = 100_000): Promise<T[]> {
  const pagina = 1000
  const tudo: T[] = []
  for (let de = 0; de < maximo; de += pagina) {
    const { data, error } = await consulta(de, de + pagina - 1)
    if (error) throw new Error(error.message)
    tudo.push(...(data ?? []))
    if (!data || data.length < pagina) break
  }
  return tudo
}

/** Baixa uma tabela como planilha CSV (abre no Excel com acentos e vírgula decimal) */
export function baixarCsv(nome: string, cabecalho: string[], linhas: (string | number | null)[][]) {
  const cel = (v: string | number | null) => {
    if (v == null) return ''
    if (typeof v === 'number') return String(v).replace('.', ',')
    return /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
  }
  const texto = '﻿' + [cabecalho, ...linhas].map((l) => l.map(cel).join(';')).join('\r\n')
  const url = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url; a.download = `${nome}.csv`; a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
