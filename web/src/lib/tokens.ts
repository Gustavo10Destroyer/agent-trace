/** Compact token counts for counters that can reach the millions. */
export function formatTokens(value: number): string {
  const count = Math.max(0, Math.round(Number.isFinite(value) ? value : 0));
  if (count < 1_000) return String(count);
  if (count < 999_500) {
    const thousands = count / 1_000;
    return `${thousands >= 100 ? Math.round(thousands) : thousands.toFixed(1).replace(".", ",").replace(",0", "")}k`;
  }
  const millions = count / 1_000_000;
  return `${millions >= 100 ? Math.round(millions) : millions.toFixed(1).replace(".", ",").replace(",0", "")}M`;
}

export function tokenTitle(input: number, output: number, scope: string | null): string {
  const where = scope ? `de ${scope}` : "de todos os workspaces";
  return `Tokens ${where}: ${input.toLocaleString("pt-BR")} de entrada e ${output.toLocaleString("pt-BR")} de saída`;
}
