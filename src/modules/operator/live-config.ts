/**
 * Live setting of the operator pages (CW-P37).
 *
 * The system architect has not chosen the access path to Press yet. The options are a panel on the
 * Press origin or a proxy endpoint on the tenant site. Both keep the same method path, so the live
 * client sends its calls through the shared API client. Until that decision the live client stays
 * behind this setting. The setting is off by default. Only `VITE_OPERATOR_LIVE=on` turns it on.
 */
export interface OperatorLiveEnv {
  VITE_OPERATOR_LIVE?: string | undefined;
}

/** `true` only when the setting is exactly `on`. */
export function readOperatorLive(env: OperatorLiveEnv): boolean {
  return env.VITE_OPERATOR_LIVE?.trim() === 'on';
}

/** The setting of this build. Only the named key is read. */
export function buildOperatorLive(): boolean {
  return readOperatorLive({ VITE_OPERATOR_LIVE: import.meta.env.VITE_OPERATOR_LIVE });
}
