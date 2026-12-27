import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { plainTextPreview } from "./message-preview";

describe("plainTextPreview", () => {
  it("shows a code block as its code", () => {
    assert.equal(plainTextPreview("```text\nhello\n```"), "hello");
  });

  it("removes emphasis, inline code, headings, list markers and link targets", () => {
    assert.equal(plainTextPreview("# Plan\n- **bold** and `code`\n- see [the docs](https://example.com)"), "Plan bold and code see the docs");
  });

  it("collapses line breaks into one line", () => {
    assert.equal(plainTextPreview("one\n\ntwo   three"), "one two three");
  });

  it("stays fast on a very long run of opening brackets", () => {
    const startedAtMilliseconds = Date.now();
    plainTextPreview("[".repeat(2_000_000));
    assert.ok(Date.now() - startedAtMilliseconds < 200);
  });

  it("reads only the start of a long message", () => {
    assert.equal(plainTextPreview(`${"a".repeat(600)}tail`), "a".repeat(600));
  });
});
