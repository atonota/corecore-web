// Conductor client (CW-P53). The user talks only to the conductor; specialists answer the conductor.
//
// Contract: `askConductor` in `contracts/openapi/platform_core-ai.openapi.yaml` (CC-P364).
// The answer is untrusted data. A reply that does not match the contract is refused.
// A write only opens a proposal. `decide` runs only when the user presses a button.
import type { ApiClient } from './client';
import { ApiError } from './errors';
import type { components } from './generated/platform_core-ai';

export type ConductorAnswer = components['schemas']['ConductorAnswer'];
export interface ConductorTurn {
  role: 'user' | 'assistant';
  content: string;
}
export type ConductorDecision = 'approved' | 'rejected';

const PATH = '/api/method/platform_core.api.ai.ask_conductor';
const STATUSES = new Set(['answered', 'partial', 'clarification_needed', 'unavailable', 'stopped']);
/** The contract keeps only the last 10 turns. */
const MAX_HISTORY = 10;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';
const listOf = (value: unknown, item: (entry: Record<string, unknown>) => boolean) =>
  Array.isArray(value) && value.every((entry) => isRecord(entry) && item(entry));

export function isConductorAnswer(value: unknown): value is ConductorAnswer {
  return (
    isRecord(value) &&
    isText(value.conversation_id) &&
    /^[0-9a-f]{64}$/.test(value.conversation_id) &&
    isText(value.status) &&
    STATUSES.has(value.status) &&
    isText(value.answer) &&
    listOf(value.specialists, (s) => isText(s.task) && isText(s.specialist) && isText(s.status)) &&
    listOf(value.missing, (m) => isText(m.task) && isText(m.specialist) && isText(m.message)) &&
    listOf(value.proposals, () => true) &&
    (value.stopped == null || (isRecord(value.stopped) && isText(value.stopped.message)))
  );
}

export interface ConductorClient {
  ask(message: string, history: ConductorTurn[], signal?: AbortSignal): Promise<ConductorAnswer>;
  /** Approves with the proposal's current digest, or rejects. Only a button press calls this. */
  decide(proposalId: string, decision: ConductorDecision, signal?: AbortSignal): Promise<void>;
}

export function createConductorClient(
  api: Pick<ApiClient, 'requestDocument' | 'getProposal' | 'approveProposal' | 'rejectProposal'>,
): ConductorClient {
  return {
    async ask(message, history, signal) {
      const response = await api.requestDocument({
        method: 'POST',
        path: PATH,
        body: { message, history: history.slice(-MAX_HISTORY) },
        signal,
        timeout: 'model',
      });
      if (!response.ok) throw response.error;
      const answer = isRecord(response.body) ? response.body.message : undefined;
      if (!isConductorAnswer(answer)) {
        throw new ApiError({ kind: 'invalid_response', status: response.status });
      }
      return answer;
    },
    async decide(proposalId, decision, signal) {
      const options = signal ? { signal } : {};
      if (decision === 'rejected') {
        await api.rejectProposal(proposalId, options);
        return;
      }
      const proposal = await api.getProposal(proposalId, options);
      const outcome = await api.approveProposal(proposalId, proposal.digest, options);
      if (outcome.proposal.status === 'rejected') {
        throw new ApiError({ kind: 'forbidden', status: 403 });
      }
    },
  };
}
