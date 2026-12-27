type SearchableService = { name: string; category: string; audience?: string };

/** Search all checkout services without changing the source catalogue. */
export function filterCheckoutServices<T extends SearchableService>(services: readonly T[], query: string): T[] {
  const needle = query.trim().toLocaleLowerCase();
  return needle ? services.filter(item => [item.name, item.category, item.audience ?? ""].some(value => value.toLocaleLowerCase().includes(needle))) : [...services];
}
