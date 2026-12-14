# Fastest Top-10 Word Frequency Sprint in Node

![make.fun competition](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)
![make.fun rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/inikangai14-sys/fastest-top-10-word-frequency-sprint/rank.svg)
![make.fun reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/inikangai14-sys/fastest-top-10-word-frequency-sprint/reward.svg)

Entry for the [make.fun bounty "Fastest Top-10 Word Frequency Sprint in Node"](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636).

`main.ts` (plain JavaScript, Node 22, standard library only) reads the
single file in `MAKEFUN_INPUT_DIR` (fallback `/input`), counts the
lowercase ASCII words exactly, and writes the ten most frequent words
to the matching `.out` file in `MAKEFUN_OUTPUT_DIR` (fallback
`/output`), one `word count` line each, ordered by count descending
then word ascending in byte order.

How it stays fast and exact:

- Words up to 11 letters are packed into one exact base-27 integer key
  (27^11 < 2^53), so distinct words never share a key and no string is
  allocated for them. Words up to 3 letters index a direct count
  array; words of 4–11 letters use an open-addressing hash table over
  typed arrays, compared by the full key.
- Longer words are counted whole as strings in a `Map` — never
  truncated, never reduced to a hash — so `constructor`, hash-colliding
  words, and 3,000-letter words sharing a long prefix all stay distinct.
- If a sample shows very long words on average, the native regex
  scanner cuts the words instead of the JS byte loop.
- Selection keeps only the best ten under (count desc, word asc), so
  ties at the tenth place are resolved before anything is cut and the
  distinct words are never fully sorted.

## License

MIT — see [LICENSE](LICENSE).
