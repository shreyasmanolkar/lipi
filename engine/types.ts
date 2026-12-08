export type LanguageId = 'hi' | 'mr' | 'ta' | 'bn';
export type CandidateSource = 'override' | 'lexicon' | 'rules' | 'cloud';

export interface Candidate {
  readonly id: string;
  readonly text: string;
  readonly source: CandidateSource;
  /** Ranking score in [0, 1], comparable only within this pack policy version. */
  readonly score: number;
}

export interface TokenRequest {
  readonly language: LanguageId;
  readonly raw: string;
  readonly limit: number;
}

export interface LiteralFallback {
  readonly kind: 'latin';
  readonly text: string;
}

export interface ConfidenceAssessment {
  readonly topCandidateId: string | null;
  readonly score: number | null;
  readonly threshold: number | null;
  readonly calibrated: boolean;
  readonly canAutoCommit: boolean;
}

export interface CandidateGeneration {
  readonly candidates: readonly Candidate[];
  readonly literalFallback: LiteralFallback;
  readonly expansions: number;
  readonly ruleCandidates: number;
  readonly budgetExhausted: boolean;
}

export interface RuntimeAlias {
  readonly text: string;
  readonly normalizedKey: string;
  readonly naturalness: 'natural' | 'acceptable';
}

export interface RuntimeEntry {
  readonly id: string;
  readonly native: string;
  readonly commonness: 'common' | 'other';
  readonly aliases: readonly RuntimeAlias[];
}

export interface RuntimeRule {
  readonly id: string;
  readonly kind: 'roman-map' | 'orthographic-map';
  readonly from: string;
  readonly to: string;
  readonly priority: number;
}

export type CandidatePrecedence = 'override' | 'exact-alias' | 'fuzzy-alias' | 'rules';

export interface RankingPriors {
  readonly source: Readonly<Record<CandidatePrecedence, number>>;
  readonly commonnessBonus: number;
  readonly naturalnessBonus: number;
  readonly editDistancePenalty: number;
}

export interface RuntimePack {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly language: LanguageId;
  readonly packVersion: string;
  readonly rankingPolicy: {
    readonly id: string;
    readonly version: string;
    readonly scoreScale: '0..1';
    readonly candidatePrecedence: readonly CandidatePrecedence[];
    readonly tieBreak: readonly ['score-desc', 'candidate-nfc-lexical'];
    readonly aliasNormalization: 'ascii-lowercase';
    readonly priors: RankingPriors;
    readonly autoCommit: {
      readonly confidenceMetric: 'top1-score';
      readonly targetPrecision: number;
      readonly threshold: number | null;
      readonly calibrationSetId: string | null;
    };
  };
  readonly entries: readonly RuntimeEntry[];
  readonly rules: readonly RuntimeRule[];
}

export interface LocalEngine {
  suggest(request: TokenRequest): readonly Candidate[];
  suggestDetailed(request: TokenRequest): CandidateGeneration;
  assessConfidence(language: LanguageId, candidates: readonly Candidate[]): ConfidenceAssessment;
  canAutoCommit(request: TokenRequest, candidate: Candidate): boolean;
  /** True when raw is a prefix of a reviewed alias that contains an internal apostrophe or hyphen. */
  canContinueToken(language: LanguageId, raw: string): boolean;
  configureUserDictionary?(dictionary: import("./user-dictionary.ts").UserDictionary): void;
  literalFallback(raw: string): LiteralFallback;
}
