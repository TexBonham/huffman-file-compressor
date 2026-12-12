# Why Huffman codes decode uniquely

This note proves the three facts the compressor relies on: Huffman codes are prefix-free, the canonical codes stored in a `.huf` file are prefix-free too, and Huffman's greedy choice gives an optimal prefix code. `tests/prefix.test.js` checks each claim on random code tables.

**Notation.** A code gives each symbol `c` a bit string, its codeword. Draw the code as a binary tree: a codeword is the path from the root, `0` for a left edge and `1` for a right edge. For a tree `T`, `d_T(c)` is the depth of `c`'s node and the cost is `B(T) = Σ f(c) · d_T(c)`, the total number of payload bits.

## 1. Huffman codes are prefix-free

**Claim.** In a Huffman code, no codeword is a prefix of another codeword.

**Proof.** Huffman's algorithm starts with one leaf per symbol and only ever creates new nodes by merging two existing nodes under a new parent. A symbol is never attached to an internal node, so every symbol sits at a leaf. Suppose the codeword for `a` were a proper prefix of the codeword for `b`. Then the path to `a` is an initial part of the path to `b`, so `a`'s node is an ancestor of `b`'s node and has a child. That contradicts `a`'s node being a leaf. ∎

**Consequence: decoding is unique.** Suppose one bit string splits into codewords in two ways, `c(x₁)c(x₂)… = c(y₁)c(y₂)…`. Both `c(x₁)` and `c(y₁)` start the string, so one is a prefix of the other. The code is prefix-free, so they are equal and `x₁ = y₁`. Remove them and repeat. A decoder can therefore read bits left to right and emit a symbol the moment the bits match a codeword, with no separators and no lookahead.

## 2. Canonical codes keep the property

A `.huf` file stores only code lengths. The decoder rebuilds codes from them (`docs/file-format.md`), so those rebuilt codes must be prefix-free as well.

Let the table's lengths in file order be `l₀ ≤ l₁ ≤ … ≤ l_{k−1}`. The codes are `c₀ = 0` and `cᵢ = (cᵢ₋₁ + 1) · 2^(lᵢ − lᵢ₋₁)`. Write `Sᵢ = Σ_{j<i} 2^(−lⱼ)`.

**Lemma.** `cᵢ · 2^(−lᵢ) = Sᵢ` for every `i`.

**Proof.** By induction. `c₀ · 2^(−l₀) = 0 = S₀`. For `i > 0`, `cᵢ · 2^(−lᵢ) = (cᵢ₋₁ + 1) · 2^(−lᵢ₋₁) = Sᵢ₋₁ + 2^(−lᵢ₋₁) = Sᵢ`. ∎

Read codeword `i` as a binary fraction. The bit strings that start with it fill the interval `Iᵢ = [cᵢ·2^(−lᵢ), (cᵢ+1)·2^(−lᵢ)) = [Sᵢ, Sᵢ₊₁)`. These intervals sit end to end without overlapping. A Huffman tree is full, so `S_k = Σ 2^(−lⱼ) = 1` when `k ≥ 2` (Kraft's equality), and every interval lies inside `[0, 1)`. That also shows each `cᵢ < 2^(lᵢ)`, so every code fits in its length.

**Claim.** The canonical codes are prefix-free.

**Proof.** A codeword `w` is a prefix of a codeword `v` exactly when `v`'s interval lies inside `w`'s interval. The intervals are disjoint and non-empty, so none lies inside another. ∎

Canonical codes keep every symbol's length, so they also keep the cost `B(T)`. Optimality (section 3) carries over to the codes in the file.

## 3. Huffman's code is optimal

Let `x` and `y` be the two symbols with the lowest frequencies.

**Lemma A (greedy choice).** Some optimal tree has `x` and `y` as sibling leaves at the greatest depth.

**Proof.** Take an optimal tree `T`. Every internal node of `T` has two children: if one had a single child, replacing it by that child would shorten every codeword below it and lower the cost. So a deepest leaf `a` has a sibling `b`, and `b` is also a leaf, since anything below `b` would be deeper than `a`. Label them so that `f(a) ≤ f(b)` and `f(x) ≤ f(y)`. Because `x` and `y` are the two least frequent, `f(x) ≤ f(a)` and `f(y) ≤ f(b)`. Swap `x` with `a`. The cost changes by

`B(T) − B(T′) = (f(a) − f(x)) · (d(a) − d(x)) ≥ 0`,

because `f(a) ≥ f(x)` and `a` is at the greatest depth. Swap `y` with `b` the same way. The new tree costs no more than `T`, so it is optimal, and `x` and `y` are siblings at the greatest depth. (If `x` or `y` already is `a` or `b`, skip that swap.) ∎

**Lemma B (optimal substructure).** Replace `x` and `y` by one new symbol `z` with `f(z) = f(x) + f(y)`. If `T′` is an optimal tree for the new alphabet, then turning leaf `z` into an internal node with children `x` and `y` gives an optimal tree `T` for the original alphabet.

**Proof.** `x` and `y` sit one level below where `z` was, so `B(T) = B(T′) + f(x) + f(y)`. Suppose some tree `U` had `B(U) < B(T)`. By Lemma A we may assume `x` and `y` are siblings in `U`. Replacing their parent by a leaf `z` gives a tree `U′` for the new alphabet with `B(U′) = B(U) − f(x) − f(y) < B(T′)`, which contradicts the optimality of `T′`. ∎

**Theorem.** Huffman's algorithm produces an optimal prefix code.

**Proof.** By induction on the number of symbols `k`. With `k = 2` the two symbols get `0` and `1`, which is optimal. For `k > 2`, the first step merges the two least frequent symbols into `z`; the rest of the run is Huffman's algorithm on the alphabet with `z`, which is optimal by induction. Lemma B makes the whole tree optimal. ∎

With one symbol the implementation uses a 1-bit code so each occurrence still writes a bit.

## 4. The entropy bound

With probabilities `pᵢ` and order-0 entropy `H₀ = −Σ pᵢ log₂ pᵢ`, the Huffman average length `L` satisfies `H₀ ≤ L < H₀ + 1`.

- **Lower bound.** Any prefix code satisfies Kraft's inequality `Σ 2^(−lᵢ) ≤ 1`, because its intervals are disjoint inside `[0, 1)`. Then `H₀ − L = Σ pᵢ log₂(2^(−lᵢ) / pᵢ) ≤ log₂ Σ 2^(−lᵢ) ≤ 0`, using Jensen's inequality for the concave `log₂`.
- **Upper bound.** The lengths `lᵢ = ⌈−log₂ pᵢ⌉` satisfy Kraft's inequality, so some prefix code has them, and its average is below `H₀ + 1`. Huffman's code is optimal, so it does at least as well.

The gap between `L` and `H₀` comes from whole-bit codeword lengths. The app reports it for every file.

## 5. What the tests check

| Claim | Check in `tests/prefix.test.js` |
|---|---|
| Huffman codes are prefix-free | 400 random tables |
| The tree is full (Kraft sum = 1) | Same 400 tables |
| `H₀ ≤ L < H₀ + 1` | Same 400 tables |
| Canonical lemma `cᵢ · 2^(−lᵢ) = Sᵢ` | Exact equality on 200 tables |
| Greedy parsing is unique | 200 random messages decode exactly |
| A code without the property misparses | Control case `0`, `01`, `1` |
