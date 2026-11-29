/** "1 item", "3 items". */
export function unitsLabel(units: number): string {
  return `${units} ${units === 1 ? "item" : "items"}`;
}
