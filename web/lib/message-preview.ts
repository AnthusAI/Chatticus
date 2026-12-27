const FENCE_LINE = /^\s*(```|~~~)[^\n]*$/gm;
const IMAGE_OR_LINK = /!?\[([^\]]*)\]\([^)]*\)/g;
const HEADING_OR_QUOTE_OR_LIST_MARKER = /^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+|\d+\.\s+)/gm;
const EMPHASIS_OR_INLINE_CODE = /(\*\*|__|\*|_|~~|`)/g;
const WHITESPACE_RUN = /\s+/g;
const PREVIEW_SOURCE_CHARACTER_LIMIT = 400;

/** A conversation row's one-line preview of a message body: the Markdown syntax is removed and the line breaks are collapsed, so a code block reads as its code rather than as backticks. Only the start of the body is read, which keeps the patterns from running quadratically over a very long message. */
export function plainTextPreview(markdownBody: string): string {
  return markdownBody
    .slice(0, PREVIEW_SOURCE_CHARACTER_LIMIT)
    .replace(FENCE_LINE, " ")
    .replace(IMAGE_OR_LINK, "$1")
    .replace(HEADING_OR_QUOTE_OR_LIST_MARKER, "")
    .replace(EMPHASIS_OR_INLINE_CODE, "")
    .replace(WHITESPACE_RUN, " ")
    .trim();
}
