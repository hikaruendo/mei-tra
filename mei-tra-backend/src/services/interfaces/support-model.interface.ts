import type {
  GenerationInput,
  GenerationResult,
} from '../../types/support.types';

/** Both providers use the same bounded conversation and structured answer. */
export interface ISupportModel {
  readonly model: string;
  readonly configured: boolean;
  generate(
    input: GenerationInput,
    signal: AbortSignal,
  ): Promise<GenerationResult>;
}
