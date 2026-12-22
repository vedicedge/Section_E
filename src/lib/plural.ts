/** '1 task', '3 tasks'. Give `many` when adding an s isn't enough. */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
