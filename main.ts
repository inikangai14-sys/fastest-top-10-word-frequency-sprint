// Fastest Top-10 Word Frequency Sprint in Node.
//
// Reads the single input file, counts lowercase ASCII words exactly, and
// writes the ten most frequent words (count descending, then word
// ascending in byte order, a prefix before its extensions) to the
// matching .out file.
//
// Counting strategy, chosen for speed without giving up exactness:
//
//   * Words of up to 11 letters are packed into one exact integer key in
//     base 27 (digits 1..26 for a..z). 27^11 < 2^53, so every such word
//     has a unique, exactly representable key: different words never
//     share a key, whatever their hashes do, and "constructor" is just
//     another key. No string is allocated for these words.
//   * Words of up to 3 letters index a direct count array by that key.
//   * Words of 4..11 letters go into an open-addressing hash table over
//     typed arrays, keyed and compared by the full packed key.
//   * Longer words (up to thousands of letters, sharing long prefixes)
//     are counted whole, as strings, in a Map. They are never truncated
//     or reduced to a hash.
//   * If a sample of the input shows very long words on average, the
//     native regex scanner finds word boundaries faster than a JS byte
//     loop, so that path counts whole-word strings in a Map instead.
//
// Selection keeps only the best ten under (count desc, word asc), so
// ties at the tenth place are resolved lexicographically before any
// word is cut, and the distinct words are never fully sorted. For a
// packed key, multiplying by a power of 27 aligns it to 11 digits;
// that aligned value orders exactly like the word itself, prefix first.

const fs = require('node:fs');

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const names = fs.readdirSync(inputDir);
let inputName = '';
for (let i = 0; i < names.length; i++) {
  if (names[i][0] !== '.') { inputName = names[i]; break; }
}
if (!inputName && names.length > 0) inputName = names[0];

const buf = fs.readFileSync(inputDir + '/' + inputName);
const n = buf.length;

// ---- top-ten selection state -------------------------------------------
// Parallel arrays, kept in final order. For a packed entry, bestWord is
// null, bestKey holds the packed key and bestLex its aligned value; for
// a long-word entry, bestWord holds the string and bestLex is null.
const bestWord = [];
const bestKey = [];
const bestLex = [];
const bestCount = [];

const POW27 = [1, 27, 729, 19683, 531441, 14348907, 387420489,
  10460353203, 282429536481, 7626207484987, 205891132094649,
  5559060566555523];

function keyLength(key) {
  if (key < 19683) return key < 729 ? (key < 27 ? 1 : 2) : 3;
  if (key < 14348907) return key < 531441 ? 4 : 5;
  if (key < 387420489) return 6;
  if (key < 10460353203) return 7;
  if (key < 282429536481) return 8;
  if (key < 7626207484987) return 9;
  if (key < 205891132094649) return 10;
  return 11;
}

function decodeKey(key) {
  const len = keyLength(key);
  const chars = new Array(len);
  for (let i = len - 1; i >= 0; i--) {
    const digit = key % 27;
    chars[i] = String.fromCharCode(96 + digit);
    key = (key - digit) / 27;
  }
  return chars.join('');
}

function considerPacked(key, count) {
  const size = bestCount.length;
  if (size === 10 && count < bestCount[9]) return;
  const lex = key * POW27[11 - keyLength(key)];
  if (size === 10 && count === bestCount[9]) {
    if (bestLex[9] !== null) { if (lex > bestLex[9]) return; }
    else if (decodeKey(key) > bestWord[9]) return;
  }
  let pos = size < 10 ? size : 9;
  while (pos > 0) {
    const other = bestCount[pos - 1];
    if (count < other) break;
    if (count === other) {
      if (bestLex[pos - 1] !== null) { if (lex > bestLex[pos - 1]) break; }
      else if (decodeKey(key) > bestWord[pos - 1]) break;
    }
    pos--;
  }
  const limit = size < 10 ? size : 9;
  for (let j = limit; j > pos; j--) {
    bestWord[j] = bestWord[j - 1];
    bestKey[j] = bestKey[j - 1];
    bestLex[j] = bestLex[j - 1];
    bestCount[j] = bestCount[j - 1];
  }
  bestWord[pos] = null;
  bestKey[pos] = key;
  bestLex[pos] = lex;
  bestCount[pos] = count;
}

function considerWord(word, count) {
  const size = bestCount.length;
  if (size === 10 && count < bestCount[9]) return;
  if (size === 10 && count === bestCount[9]) {
    const worst = bestWord[9] !== null ? bestWord[9] : decodeKey(bestKey[9]);
    if (word > worst) return;
  }
  let pos = size < 10 ? size : 9;
  while (pos > 0) {
    const other = bestCount[pos - 1];
    if (count < other) break;
    if (count === other) {
      const otherWord = bestWord[pos - 1] !== null
        ? bestWord[pos - 1] : decodeKey(bestKey[pos - 1]);
      if (word > otherWord) break;
    }
    pos--;
  }
  const limit = size < 10 ? size : 9;
  for (let j = limit; j > pos; j--) {
    bestWord[j] = bestWord[j - 1];
    bestKey[j] = bestKey[j - 1];
    bestLex[j] = bestLex[j - 1];
    bestCount[j] = bestCount[j - 1];
  }
  bestWord[pos] = word;
  bestKey[pos] = 0;
  bestLex[pos] = null;
  bestCount[pos] = count;
}

// ---- choose a counting path from a small sample -------------------------
let sampleLetters = 0;
let sampleWords = 0;
const sampleEnd = n < 8192 ? n : 8192;
let inWord = false;
for (let i = 0; i < sampleEnd; i++) {
  const c = buf[i];
  if (c >= 97 && c <= 122) {
    sampleLetters++;
    if (!inWord) { sampleWords++; inWord = true; }
  } else {
    inWord = false;
  }
}

if (sampleWords > 0 && sampleLetters >= sampleWords * 24) {
  // Very long words on average: let the native scanner cut the words.
  const text = buf.toString('latin1');
  const counts = new Map();
  const words = text.match(/[a-z]+/g);
  if (words !== null) {
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      const prev = counts.get(word);
      counts.set(word, prev === undefined ? 1 : prev + 1);
    }
    for (const [word, count] of counts) considerWord(word, count);
  }
} else {
  // Packed-key path over the raw bytes.
  // Sized from the input length, capped so the typed arrays stay small;
  // the table still grows and rehashes if distinct words demand it.
  let tableSize = 32768;
  while (tableSize < n / 4 && tableSize < 262144) tableSize *= 2;
  let mask = tableSize - 1;
  let tableKeys = new Float64Array(tableSize);
  let tableCounts = new Int32Array(tableSize);
  let tableSeen = [];
  let tableUsed = 0;

  const directCounts = new Int32Array(19683); // keys of words up to 3 letters
  const directSeen = [];
  const longCounts = new Map();
  let text = null; // latin1 view, built only if a long word appears

  let i = 0;
  while (i < n) {
    let c = buf[i];
    if (c < 97 || c > 122) { i++; continue; }
    const start = i;
    let key = 0;
    while (i < n) {
      c = buf[i];
      if (c < 97 || c > 122) break;
      key = key * 27 + (c - 96);
      i++;
    }
    // The key's magnitude tells the length class: below 27^3 the word
    // has at most 3 letters, below 27^11 at most 11 (and the key is
    // exact); at or above 27^11 the word is longer and counted whole.
    if (key < 19683) {
      if (directCounts[key] === 0) directSeen.push(key);
      directCounts[key]++;
      continue;
    }
    if (key >= 5559060566555523) {
      if (text === null) text = buf.toString('latin1');
      const word = text.slice(start, i);
      const prev = longCounts.get(word);
      longCounts.set(word, prev === undefined ? 1 : prev + 1);
      continue;
    }
    let idx = (Math.imul(key | 0, 2654435761) >>> 0) & mask;
    for (;;) {
      const existing = tableKeys[idx];
      if (existing === key) { tableCounts[idx]++; break; }
      if (existing === 0) {
        tableKeys[idx] = key;
        tableCounts[idx] = 1;
        tableSeen.push(idx);
        tableUsed++;
        if (tableUsed * 2 > tableSize) {
          // Grow and rehash; correctness never depends on the size.
          const oldKeys = tableKeys;
          const oldCounts = tableCounts;
          tableSize *= 2;
          mask = tableSize - 1;
          tableKeys = new Float64Array(tableSize);
          tableCounts = new Int32Array(tableSize);
          tableSeen = [];
          for (let j = 0; j < oldKeys.length; j++) {
            const k = oldKeys[j];
            if (k === 0) continue;
            let slot = (Math.imul(k | 0, 2654435761) >>> 0) & mask;
            while (tableKeys[slot] !== 0) slot = (slot + 1) & mask;
            tableKeys[slot] = k;
            tableCounts[slot] = oldCounts[j];
            tableSeen.push(slot);
          }
        }
        break;
      }
      idx = (idx + 1) & mask;
    }
  }

  for (let j = 0; j < directSeen.length; j++) {
    const key = directSeen[j];
    considerPacked(key, directCounts[key]);
  }
  for (let j = 0; j < tableSeen.length; j++) {
    const idx = tableSeen[j];
    considerPacked(tableKeys[idx], tableCounts[idx]);
  }
  for (const [word, count] of longCounts) considerWord(word, count);
}

let out = '';
for (let k = 0; k < bestCount.length; k++) {
  const word = bestWord[k] !== null ? bestWord[k] : decodeKey(bestKey[k]);
  out += word + ' ' + bestCount[k] + '\n';
}

const dot = inputName.lastIndexOf('.');
const outputName = (dot > 0 ? inputName.slice(0, dot) : inputName) + '.out';
fs.writeFileSync(outputDir + '/' + outputName, out);
