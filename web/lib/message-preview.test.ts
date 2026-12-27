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

  it("finishes quickly on a very long message with many unclosed brackets", () => {
    const startedAt = performance.now();
    const preview = plainTextPreview("[".repeat(500_000));
    assert.ok(performance.now() - startedAt < 100);
    assert.ok(preview.length <= 400);
  });
});
