// The public surface of the shared panel package (CW-P81). This file is the only list.
// Every name here is a versioned contract: scripts/sdk-api-gate.mjs compares it with
// packages/ui/api.json and refuses a removal unless the major version grows.
// The panel uses the same sources, so the package holds no second copy of the code.
import '@fontsource-variable/outfit';

// Theme, design CSS variables, focus mode and reduced motion for the consumer app.
export { AppProviders, type AppProvidersProps } from '@/app/AppProviders';
export {
  Button,
  Card,
  Checkbox,
  Input,
  InputNumber,
  Radio,
  Select,
  Switch,
  Tabs,
  Tag,
} from '@/components/controls';
