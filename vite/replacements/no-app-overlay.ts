import { unusedAntdPart } from './unused-antd-part';

// The panel only reads message from App.useApp(). Its dialogs use the Modal component directly.
const unavailable = new Proxy({}, { get: unusedAntdPart('App.modal and App.notification') });

export default function useNoAppOverlay() {
  return [unavailable, null] as const;
}
