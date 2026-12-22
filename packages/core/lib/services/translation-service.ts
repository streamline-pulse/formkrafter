import type { TranslatableText } from "../utils/translatable-texts.js";

/** What a builder asks the host to translate: the texts of a spec, from one language to another. */
export interface TranslationRequest {
  sourceLocale: string;
  targetLocale: string;
  texts: TranslatableText[];
}

/** One proposed text, by the pointer of the text it translates. */
export interface TranslationProposal {
  pointer: string;
  text: string;
}

/**
 * Optional: proposes translations (a model, a memory). The builder shows them to be kept,
 * corrected or refused one by one and writes nothing the person has not validated.
 */
export interface TranslationService {
  propose(request: TranslationRequest): Promise<{ proposals: TranslationProposal[] }>;
}
