function scramble(numb: number) {
    numb = Math.imul(0xcc9e2d51, numb);
    numb = (numb << 15) | (numb >>> 17);
    numb = Math.imul(0x1b873593, numb);
    return numb;
}
const enc = new TextEncoder();
export function hash(str: string, seed = 0): number {
    let hash = seed;
    const arr = new DataView(enc.encode(str).buffer);
    let index = 0;
    const len = arr.buffer.byteLength;
    for (let i = len >>> 2; i; i--) {
        const k = arr.getUint32(index, true);
        index += 4;
        hash ^= scramble(k);
        hash = (hash << 13) | (hash >>> 19);
        hash = ((Math.imul(hash, 5) >>> 0) + 0xe6546b64) >>> 0;
    }

    let k = 0;
    for (let i = 0; i < (len & 3); i++) {
        k |= arr.getUint8(index + i) << (i * 8);
    }

    hash ^= scramble(k);
    hash ^= len;
    hash ^= hash >>> 16;
    hash = Math.imul(0x85ebca6b, hash);
    hash ^= hash >>> 13;
    hash = Math.imul(0xc2b2ae35, hash);
    hash ^= hash >>> 16;
    return hash >>> 0;
}
