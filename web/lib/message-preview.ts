const FENCE_LINE = /^\s*(```|~~~)[^\n]*$/gm;
const IMAGE_OR_LINK = /!?\[([^\]]*)\]\([^)]*\)/g;
const HEADING_OR_QUOTE_OR_LIST_MARKER = /^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+|\d+\.\s+)/gm;
const EMPHASIS_OR_INLINE_CODE = /(\*\*|__|\*|_|~~|`)/g;
const WHITESPACE_RUN = /\s+/g;

const MAXIMUM_CHARACTERS_READ_FOR_PREVIEW = 600;

/** A conversation row's one-line preview of a message body: the Markdown syntax is removed and the line breaks are collapsed, so a code block reads as its code rather than as backticks. */
export function plainTextPreview(markdownBody: string): string {
  return markdownBody
    .slice(0, MAXIMUM_CHARACTERS_READ_FOR_PREVIEW)
    .replace(FENCE_LINE, " ")
    .replace(IMAGE_OR_LINK, "$1")
    .replace(HEADING_OR_QUOTE_OR_LIST_MARKER, "")
    .replace(EMPHASIS_OR_INLINE_CODE, "")
    .replace(WHITESPACE_RUN, " ")
    .trim();
}
