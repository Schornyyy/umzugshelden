import type { SchemaNode } from "@/lib/structuredData";

export function schemaDocument(graph: readonly SchemaNode[]) {
  return { "@context": "https://schema.org", "@graph": [...graph] };
}

/** Gibt strukturierte Daten als ein JSON-LD-Script aus. */
export default function JsonLd({ graph }: { graph: readonly SchemaNode[] }) {
  const json = JSON.stringify(schemaDocument(graph)).replaceAll("<", "\\u003c");
  return (
    <script type='application/ld+json' dangerouslySetInnerHTML={{ __html: json }} />
  );
}
