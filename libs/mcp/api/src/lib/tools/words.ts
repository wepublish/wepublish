const SHORTEST = 4;

const lettersOf = (text: string) => text.match(/[\p{L}\p{N}]+/gu) ?? [];

export const mainWords = (query: string) => {
  const words = [...new Set(lettersOf(query))];
  const long = words.filter(({ length }) => length >= SHORTEST);

  return (long.length ? long : words).sort((a, b) => b.length - a.length);
};

export const countWords = (
  words: string[],
  texts: (string | null | undefined)[]
) => {
  const text = texts.filter(Boolean).join(' ').toLowerCase();

  return words.filter(word => text.includes(word.toLowerCase())).length;
};
