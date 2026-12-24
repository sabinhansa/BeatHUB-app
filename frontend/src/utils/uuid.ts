/** A random version 4 UUID, for rows whose id the client chooses so that a retry never duplicates them. */
export function uuid(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (slot) => {
    const digit = Math.floor(Math.random() * 16);
    return (slot === "x" ? digit : (digit & 3) | 8).toString(16);
  });
}
