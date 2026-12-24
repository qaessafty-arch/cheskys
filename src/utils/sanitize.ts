import DOMPurify from 'dompurify';

// XSS Prevention: Strict DOMPurify Sanitizer for text & chat
export function sanitizeChatText(input: string): string {
  if (!input || typeof input !== 'string') return '';
  // Sanitize with DOMPurify removing any HTML tags or script injection
  const cleaned = DOMPurify.sanitize(input, {
    ALLOWED_TAGS: [], // No raw HTML allowed in user chat
    ALLOWED_ATTR: [],
  }).trim();

  // Enforce max length constraint
  return cleaned.slice(0, 250);
}

// DOMPurify Sanitizer for formatted display
export function sanitizeSafeHtml(input: string): string {
  if (!input || typeof input !== 'string') return '';
  return DOMPurify.sanitize(input, {
    ALLOWED_TAGS: ['b', 'i', 'em', 'strong', 'span'],
    ALLOWED_ATTR: ['class'],
  });
}
