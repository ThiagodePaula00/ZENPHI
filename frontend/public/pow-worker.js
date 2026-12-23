/* Proof-of-work worker: finds a nonce where sha256(challengeId + ":" + nonce)
 * has `difficulty` leading zero bits. Pure JS SHA-256 runs locally, without
 * external libraries or requests. */
"use strict";

var K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];

function rotr(value, bits) {
  return ((value >>> bits) | (value << (32 - bits))) >>> 0;
}

function sha256(message) {
  var bytes = new TextEncoder().encode(message);
  var bitLength = bytes.length * 8;
  var paddedLength = ((bytes.length + 9 + 63) >> 6) << 6;
  var padded = new Uint8Array(paddedLength);

  padded.set(bytes);
  padded[bytes.length] = 0x80;

  var view = new DataView(padded.buffer);

  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000));
  view.setUint32(paddedLength - 4, bitLength >>> 0);

  var h0 = 0x6a09e667;
  var h1 = 0xbb67ae85;
  var h2 = 0x3c6ef372;
  var h3 = 0xa54ff53a;
  var h4 = 0x510e527f;
  var h5 = 0x9b05688c;
  var h6 = 0x1f83d9ab;
  var h7 = 0x5be0cd19;
  var w = new Uint32Array(64);

  for (var offset = 0; offset < paddedLength; offset += 64) {
    var i;

    for (i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4);
    }

    for (i = 16; i < 64; i += 1) {
      var s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      var s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);

      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    var a = h0;
    var b = h1;
    var c = h2;
    var d = h3;
    var e = h4;
    var f = h5;
    var g = h6;
    var h = h7;

    for (i = 0; i < 64; i += 1) {
      var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      var ch = (e & f) ^ (~e & g);
      var t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      var maj = (a & b) ^ (a & c) ^ (b & c);
      var t2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  var output = new Uint8Array(32);
  var outView = new DataView(output.buffer);

  outView.setUint32(0, h0);
  outView.setUint32(4, h1);
  outView.setUint32(8, h2);
  outView.setUint32(12, h3);
  outView.setUint32(16, h4);
  outView.setUint32(20, h5);
  outView.setUint32(24, h6);
  outView.setUint32(28, h7);

  return output;
}

function hasLeadingZeroBits(digest, bits) {
  var remaining = bits;

  for (var i = 0; i < digest.length; i += 1) {
    if (remaining <= 0) return true;

    var byte = digest[i];

    if (byte === 0) {
      remaining -= 8;
      continue;
    }

    var leading = Math.clz32(byte) - 24;

    return leading >= remaining;
  }

  return remaining <= 0;
}

self.onmessage = function (event) {
  var data = event.data || {};
  var challengeId = typeof data.challengeId === "string" ? data.challengeId : "";
  var difficulty = Number(data.difficulty);

  if (
    !challengeId ||
    challengeId.length > 64 ||
    !Number.isInteger(difficulty) ||
    difficulty < 1 ||
    difficulty > 32
  ) {
    self.postMessage({ error: "invalid" });
    return;
  }

  var nonce = 0;

  for (;;) {
    var digest = sha256(challengeId + ":" + nonce);

    if (hasLeadingZeroBits(digest, difficulty)) {
      self.postMessage({ nonce: String(nonce) });
      return;
    }

    nonce += 1;
  }
};
