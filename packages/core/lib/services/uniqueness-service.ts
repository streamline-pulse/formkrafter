import type { UniqueReuse } from "../utils/unique.js";

export interface UniquenessQuestion {
  /** Where the answer is: `code`, or `items[0].code`. */
  key: string;
  /** The field it answers: `code`, or `items.code`. */
  field: string;
  value: unknown;
  /** Whether whoever gave it may give it again. */
  reuse: UniqueReuse;
  /** What the host gives the form beside its answers. */
  context?: Record<string, unknown>;
}

/** Says whether another submission already holds an answer, for the fields that carry `unique`. */
export interface UniquenessService {
  isTaken(question: UniquenessQuestion): Promise<boolean>;
}
