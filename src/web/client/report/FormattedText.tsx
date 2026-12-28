// Lighthouse writes code between backticks and gives links as plain addresses. This text can come
// from audited sites, so it is never used as HTML and only web addresses become links.
export function FormattedText({ text }: { text: string }) {
  return text.split(/(`[^`]+`|https?:\/\/[^\s)]+)/).map((part, index) => {
    if (/^`.+`$/.test(part)) return <code key={index}>{part.slice(1, -1)}</code>;
    if (!/^https?:\/\//.test(part)) return part;
    return (
      <a key={index} href={part} title={part} target="_blank" rel="noopener noreferrer">
        guide
      </a>
    );
  });
}
