import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { hash } from "./murmur.js";

describe("murmur", () => {
    test("hash test 0", () => {
        assert.equal(hash(""), 0);
    });
    test("hash test 1", () => {
        assert.equal(hash("", 1), 0x514e28b7);
    });
    test("hash test 2", () => {
        assert.equal(hash("", 0xffffffff), 0x81f16f39);
    });
    test("hash test 3", () => {
        assert.equal(hash("test"), 0xba6bd213);
    });
    test("hash test 4", () => {
        assert.equal(hash("Hello, world!", 0x9747b28c), 0x24884cba);
    });
});
