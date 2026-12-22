/** "Ola", "Ola and Jan", "Ola, Jan and Zosia". */
export const andList = (n: string[]) => (n.length < 2 ? n.join("") : `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`);
