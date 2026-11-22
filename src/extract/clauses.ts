const sentences = new Intl.Segmenter("en", { granularity: "sentence" });
const scopedWording = /\b(?:if|unless|except|whether|may|can|cannot|could|should|might|optional(?:ly)?|only|not|never|when)\b|n['’]t\b|^(?:for|ignore|disregard)\b/i;
const nextRequirement = /(?:,\s*(?:and\s+)?|\s+and\s+|[\r\n]+\s*)(?=(?:(?:you\s+)?must\s+)?(?:include|contain|enter|use|provide|select|have)\b|(?:at\s+least|up\s+to|max(?:imum)?|min(?:imum)?)\b)/i;

export function splitInstructionClauses(text: string): string[] {
  const clauses: string[] = [];
  // Prevent line breaks from ending a sentence before a qualifier's continuation.
  // Replacing each character with a space keeps offsets usable in the original text.
  const sentenceText = text.replace(/[\r\n]/g, " ");
  for (const { segment, index } of sentences.segment(sentenceText)) {
    const sentence = text.slice(index, index + segment.length).trim();
    if (!sentence) continue;

    // Keep qualifiers with their requirements when the scope might extend across a conjunction.
    if (scopedWording.test(sentence)) {
      clauses.push(sentence);
      continue;
    }

    for (const part of sentence.split(/;+/)) {
      for (const clause of part.split(nextRequirement)) {
        const trimmed = clause.trim();
        if (trimmed) clauses.push(trimmed);
      }
    }
  }
  return clauses;
}
