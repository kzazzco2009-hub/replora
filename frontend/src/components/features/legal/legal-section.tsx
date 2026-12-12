interface LegalSectionProps {
  title: string;
  paragraphs: string[];
}

/** One heading and its paragraphs, shared by the privacy and terms pages. */
export function LegalSection({ title, paragraphs }: LegalSectionProps) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      {paragraphs.map((paragraph) => (
        <p key={paragraph} className="text-sm text-ink-muted">
          {paragraph}
        </p>
      ))}
    </section>
  );
}
