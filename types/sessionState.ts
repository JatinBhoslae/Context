import type { AssertionStatus, ContextEvidence } from './cir';

export const SESSION_STATE_VERSION = 1 as const;

export type DetailedTaskStatus =
  'active' | 'completed' | 'claimed-complete-by-assistant' | 'pending' | 'deferred' | 'blocked';

export interface StateTaskItem {
  id: string;
  title: string;
  status: DetailedTaskStatus;
  orderInPlan: number | null;
  sourceMessageId: string;
  assertionStatus: AssertionStatus;
  evidence: ContextEvidence[];
}

export interface ConversationState {
  conversationId: string;
  primaryObjective: string | null;
  currentObjective: string | null;
  currentProject: string | null;
  currentTopic: string | null;
  currentPhase: string | null;
  activeTask: StateTaskItem | null;
  completedTasks: StateTaskItem[];
  pendingTasks: StateTaskItem[];
  deferredTasks: StateTaskItem[];
  blockedTasks: StateTaskItem[];
  unresolvedDecisionIds: string[];
  latestConfirmedConstraints: string[];
  suggestedNextActions: string[];
  mostRecentUserInstruction: string | null;
}

export type TimelineEventType =
  | 'requirement-introduced'
  | 'decision-proposed'
  | 'decision-confirmed'
  | 'decision-superseded'
  | 'task-started'
  | 'task-completed'
  | 'correction-made'
  | 'error-encountered'
  | 'solution-attempted'
  | 'constraint-added'
  | 'scope-changed';

export interface ContextTimelineEntry {
  id: string;
  orderIndex: number;
  messageOrderIndex: number;
  timestamp: string | null;
  eventType: TimelineEventType;
  summary: string;
  sourceMessageId: string;
  evidence: ContextEvidence;
}

export interface ContextTimeline {
  conversationId: string;
  entries: ContextTimelineEntry[];
}

export interface ReferenceCandidateTarget {
  targetId: string;
  targetType: 'message' | 'task' | 'option' | 'artifact' | 'error' | 'decision';
  label: string;
  confidence: number;
  sourceMessageId: string;
}

export interface ReferenceResolutionEntry {
  id: string;
  phrase: string;
  sourceMessageId: string;
  ambiguous: boolean;
  resolutionReason?: string | undefined;
  candidates: ReferenceCandidateTarget[];
  evidence: ContextEvidence;
}

export interface ConversationalReferenceIndex {
  conversationId: string;
  entries: ReferenceResolutionEntry[];
}

export interface DetailedSessionCheckpoint {
  id: string;
  createdAt: string;
  currentObjective: string | null;
  activeBranchId: string | null;
  latestRelevantMessageIds: string[];
  currentTaskStatus: DetailedTaskStatus | 'none';
  openQuestions: string[];
  importantConfirmedDecisionIds: string[];
  relevantNegativeMemoryIds: string[];
  recentChanges: string[];
  referenceCandidates: ReferenceResolutionEntry[];
  suggestedContinuationPoint: string | null;
  evidence: ContextEvidence[];
}

export interface SessionStateResult {
  schemaVersion: typeof SESSION_STATE_VERSION;
  conversationId: string;
  state: ConversationState;
  timeline: ContextTimeline;
  referenceIndex: ConversationalReferenceIndex;
  checkpoint: DetailedSessionCheckpoint;
}
