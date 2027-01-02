/// <reference types="vite/client" />

/** Build-time environment variables. Values come from .env files or the command line. */
interface ImportMetaEnv {
  /** Origin of the tenant site. Defaults to the page origin. */
  readonly VITE_SITE_URL?: string;
  /** Keycloak origin. Default https://api.login.atonota.net */
  readonly VITE_IDP_URL?: string;
  /** Keycloak realm name. Default platform */
  readonly VITE_IDP_REALM?: string;
  readonly VITE_AI_ROUTE?: string;
  /** Name of the meta element carrying the CSRF token. Default csrf-token */
  readonly VITE_CSRF_META_NAME?: string;
  /** Mock server: "on" enables it in the build, "off" disables it in development. */
  readonly VITE_API_MOCKS?: 'on' | 'off' | string;
  /** Dev server only: address of the local Frappe backend. See vite/dev-backend.ts */
  readonly VITE_DEV_BACKEND?: string;
  /** Dev server only: Frappe socket.io address. */
  readonly VITE_DEV_SOCKET?: string;
  /** Dev server only: Frappe site name (X-Frappe-Site-Name). */
  readonly VITE_DEV_SITE_NAME?: string;
  /** Dev server only: Host mode, "browser" or "target". */
  readonly VITE_DEV_BACKEND_HOST?: string;
  /** Platform measurement settings JSON. See src/analytics/settings.ts. Empty in production builds. */
  readonly VITE_OLCUM_AYARLARI?: string;
  /** Support screen share (CW-P41): "on" turns it on. Off by default. */
  readonly VITE_SCREEN_SHARE?: string;
  /** Press origin. Without it Press is off. See src/api/press.ts */
  readonly VITE_SITE_MANAGER_URL?: string;
  /** Live invoice client (CW-P34): "on" turns it on. Off by default. See src/modules/billing/live-config.ts */
  readonly VITE_BILLING_LIVE?: string;
  /** Live plan and subscription client (CW-P35): "on" turns it on. Off by default. See src/modules/site-plan/live-config.ts */
  readonly VITE_PLAN_LIVE?: string;
  /** Live operator client (CW-P37): "on" turns it on. Off by default. See src/modules/operator/live-config.ts */
  readonly VITE_OPERATOR_LIVE?: string;
  /** Support access band (CW-P40): "on" turns it on. Off by default. See src/shell/support-access/config.ts */
  readonly VITE_SUPPORT_ACCESS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
