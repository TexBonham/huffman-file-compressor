# The .huf file format

A `.huf` file carries everything needed to decode it. The Huffman code is stored as a canonical code-length table, the same idea DEFLATE ([RFC 1951](https://www.rfc-editor.org/rfc/rfc1951), section 3.2.2) uses, so no tree or other side file is needed.

## Layout

All integers are big-endian.

| Offset | Size | Field |
|---:|---|---|
| 0 | 4 | Signature `HUF1` (`48 55 46 31`) |
| 4 | 1 | Mode: 0 = byte symbols, 1 = word tokens |
| 5 | 8 | Original file length in bytes |
| 13 | 8 | Number of encoded symbols |
| 21 | 4 | Number of table entries, n |
| 25 | varies | n table entries in canonical order |
| after the table | varies | Payload |

## Table entries

Entries are sorted by code length, shortest first, and within one length by symbol. The decoder reads them in file order and never needs to know how ties were ordered.

- **Mode 0 (bytes):** `[symbol u8][code length u8]`, two bytes per entry.
- **Mode 1 (words):** `[code length u8][token size varint][token bytes]`. The varint stores 7 bits per byte, low bits first, with the high bit set on every byte but the last. Tokens are raw bytes, so any encoding round-trips.

Code lengths must be 1 to 48.

## Rebuilding the codes

1. Take the entries in file order.
2. The first entry's code is all zeros, at its length.
3. Each later code is the previous code plus 1, shifted left by the difference between the two lengths.

Lengths 1, 2, 3, 3 give `0`, `10`, `110`, `111`.

## Payload

Codewords are concatenated most significant bit first. The last byte is padded with zero bits. The decoder stops after the stored number of symbols, so padding is never read as data.

## Checks a decoder should make

| Check | Error |
|---|---|
| First 4 bytes are `HUF1` | Not a .huf file |
| Mode is known | Unknown mode |
| Header and table are complete | File is truncated |
| Lengths are 1 to 48 and never decrease | Invalid code length / not in canonical order |
| Sum of 2^-length over the table is at most 1 (Kraft) | Not a valid prefix code |
| Every codeword read is in the table | Invalid codeword |
| Payload holds all the symbols | Payload ends early |
| Decoded size equals the stored length | Decoded size mismatch |

## Worked example

`abracadabra` has counts a 5, b 2, r 2, c 1, d 1. Huffman gives a a 1-bit code and the other four 3-bit codes. In canonical order the codes are a `0`, b `100`, c `101`, d `110`, r `111`.

The 11 characters take 23 bits, padded to 3 bytes. The whole file is 38 bytes:

```
48 55 46 31                 HUF1
00                          mode 0 (bytes)
00 00 00 00 00 00 00 0b     original length 11
00 00 00 00 00 00 00 0b     11 symbols
00 00 00 05                 5 table entries
61 01 62 03 63 03 64 03 72 03     a:1 b:3 c:3 d:3 r:3
4e ac 9c                    0 100 111 0 101 0 110 0 100 111 0 + 1 pad bit
```

`tests/format.test.js` includes a second decoder written only from this document; it must agree with the real decoder on every file.
