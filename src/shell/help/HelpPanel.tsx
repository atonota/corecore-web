import { ArrowSquareOut, WarningCircle, X } from '@phosphor-icons/react';
import { forwardRef, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { Button } from '@/components/controls/SurfaceControls';
import { Switch } from '@/components/controls/Switch';

import { t } from '../messages';
import type { QuickAction } from '../nav';
import type { ShellHelpAnswer, ShellHelpData } from '../view-data/context';
import { useViewData } from '../view-data/useViewData';
import type { HelpTarget } from './context';
import { type HelpLink, helpLinks, safeHelpHref } from './links';

import './help-panel.css';

export type HelpPanelMode = 'dock' | 'drawer';

interface Loaded {
  key: string;
  answer: ShellHelpAnswer | null;
  /** İstek başarısız oldu. Bu, sunucunun "yardım yok" yanıtından ayrıdır. */
  failed: boolean;
}

interface ServerHelp {
  loading: boolean;
  failed: boolean;
  answer: ShellHelpAnswer | null;
  /** Başarısız isteği yeniden gönderir. */
  retry: () => void;
}

/** Sunucuya sorulacak konu. Sayfa yardımı ve belge türü olmayan alan sorulmaz. */
function requestOf(target: HelpTarget, help: ShellHelpData | undefined) {
  if (!help) return null;
  if (target.kind === 'component') {
    return {
      key: `c:${target.componentId}`,
      load: (signal: AbortSignal) => help.loadComponent(target.componentId, signal),
    };
  }
  if (target.kind === 'field' && target.doctype) {
    const query = { doctype: target.doctype, fieldname: target.fieldname };
    return {
      key: `f:${query.doctype}:${query.fieldname}`,
      load: (signal: AbortSignal) => help.loadField(query, signal),
    };
  }
  return null;
}

/**
 * Alan ya da bileşen bölümünün metni.
 * Sıra: sunucu yardımı, sonra alan açıklaması, sonra "yardım metni yok".
 * Sunucu yanıtı beklenirken yedek metin yoksa "yükleniyor" yazılır.
 * İstek başarısızsa "yardım metni yok" yazılmaz: yardımın olup olmadığı bilinmez.
 * Bu durumda panel ayrı bir hata iletisi gösterir.
 */
function targetText(target: HelpTarget, server: ServerHelp): string | null {
  const fromServer = server.answer?.content?.trim();
  if (fromServer) return fromServer;
  const fallback = target.kind === 'field' ? target.description?.trim() : undefined;
  if (fallback) return fallback;
  if (server.loading) return t.help.loading;
  if (server.failed) return null;
  return target.kind === 'component' ? t.help.componentEmpty : t.help.fieldEmpty;
}

/**
 * Konunun sunucu yardımını okur (G-138).
 * İstek başarısız olursa panel açık kalır, hata iletisi görünür ve bağlantı çizilmez.
 * Başarılı yanıt saklanır. Hata saklanmaz. İstek iki durumda yeniden gider:
 * panel yeniden açılınca ya da kullanıcı açık panelde yardımı yeniden isteyince (`attempt`).
 * Sabit panel açık kalır. Kullanıcı aynı işarete basınca konu ve açık durumu değişmez.
 * Bu yüzden kabuk her açma isteğinde `attempt` sayısını artırır.
 */
function useServerHelp(target: HelpTarget, open: boolean, attempt: number): ServerHelp {
  const help = useViewData()?.help;
  const request = requestOf(target, help);
  const key = request?.key ?? null;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // Son başarılı isteğin konusu ve kaynağı. Aynı konu yeniden açılınca istek yinelenmez.
  const done = useRef<{ key: string; help: ShellHelpData | undefined } | null>(null);
  // Yeniden deneme sayısı. Yalnız başarısız isteğin ardından gelen yeni istekte artar.
  // Böylece süren istek kesilmez ve başarılı yanıt yeniden istenmez.
  const [retry, setRetry] = useState(0);
  const [seenAttempt, setSeenAttempt] = useState(attempt);
  if (seenAttempt !== attempt) {
    setSeenAttempt(attempt);
    if (loaded?.failed && loaded.key === key) {
      setLoaded(null);
      setRetry((n) => n + 1);
    }
  }

  useEffect(() => {
    if (!request || !open) return undefined;
    if (done.current?.key === request.key && done.current.help === help) return undefined;
    const controller = new AbortController();
    request.load(controller.signal).then(
      (answer) => {
        if (controller.signal.aborted) return;
        done.current = { key: request.key, help };
        setLoaded({ key: request.key, answer, failed: false });
      },
      () => {
        if (controller.signal.aborted) return;
        done.current = null;
        setLoaded({ key: request.key, answer: null, failed: true });
      },
    );
    return () => controller.abort();
    // İstek konu değişince, panel yeniden açılınca ya da yeniden denemede yenilenir.
    // `request` her çizimde yeni nesnedir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, help, open, retry]);

  const retryNow = () => {
    setLoaded(null);
    setRetry((n) => n + 1);
  };
  if (!key) return { loading: false, failed: false, answer: null, retry: retryNow };
  if (loaded?.key !== key) return { loading: true, failed: false, answer: null, retry: retryNow };
  return { loading: false, failed: loaded.failed, answer: loaded.answer, retry: retryNow };
}

/**
 * İlgili bağlantılar. Sunucu konunun bağlantılarını verir.
 * Konunun yardımı yoksa genel destek bağlantısı "Destek talebi" satırı olur (G-138, F8).
 * Genel bağlantı da güvenlik denetiminden geçer.
 */
function relatedLinks(
  target: HelpTarget,
  server: ServerHelp,
  text: string | null,
  genericSupport: string | null | undefined,
): HelpLink[] {
  const links = server.answer ? helpLinks(server.answer) : [];
  const empty =
    target.kind !== 'page' &&
    !server.loading &&
    !server.failed &&
    (text === t.help.fieldEmpty || text === t.help.componentEmpty);
  if (!empty || links.some((l) => l.key === 'support')) return links;
  const href = safeHelpHref(genericSupport);
  return href ? [...links, { key: 'support', href }] : links;
}

interface HelpPanelProps {
  open: boolean;
  /** `dock` içerikle yan yana durur. `drawer` tam ekran modal çekmecedir. */
  mode: HelpPanelMode;
  target: HelpTarget;
  /** Kullanıcının kaçıncı açma isteği olduğu. Açık panelde aynı işarete basınca da artar. */
  attempt: number;
  selfHelp: boolean;
  onSelfHelpChange: (on: boolean) => void;
  onClose: () => void;
  /** Sık görevler. Kabuğun izin süzgecinden geçmiş hızlı eylemleridir. */
  tasks: QuickAction[];
}

/**
 * Yardım paneli. Kabuk paneli ilk açılışta yükler (`React.lazy`). Böylece panel ilk yüke girmez.
 * Panel bir kez yüklenince kapalıyken de DOM'da kalır. Böylece yön değişince açık panel, anahtar ve
 * odak korunur. Yalnız yerleşim öznitelikleri değişir; öğe yeniden kurulmaz.
 */
export const HelpPanel = forwardRef<HTMLElement, HelpPanelProps>(function HelpPanel(
  { open, mode, target, attempt, selfHelp, onSelfHelpChange, onClose, tasks },
  ref,
) {
  const titleId = useId();
  const switchLabelId = useId();
  const drawer = mode === 'drawer';
  const links = tasks.filter((a): a is QuickAction & { to: string } => !!a.to);
  const server = useServerHelp(target, open, attempt);
  const genericSupport = useViewData()?.help?.supportUrl;
  const text = target.kind === 'page' ? null : targetText(target, server);
  const related = relatedLinks(target, server, text, genericSupport);
  // Kişi "Yeniden dene" düğmesine basınca istek bitene kadar düğme yerinde kalır. Odak kaybolmaz.
  const [retrying, setRetrying] = useState(false);
  if (retrying && !server.loading) setRetrying(false);
  const showRetry = server.failed || (retrying && server.loading);

  return (
    <aside
      ref={ref}
      id="shell-help"
      className="shell-help"
      data-mode={mode}
      hidden={!open}
      aria-labelledby={titleId}
      {...(drawer ? { role: 'dialog', 'aria-modal': true } : {})}
    >
      <div className="shell-help-head">
        <h2 id={titleId} className="shell-help-title">
          {t.help.title}
        </h2>
        <button
          type="button"
          className="shell-iconbtn"
          data-help-close=""
          aria-label={t.help.close}
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </button>
      </div>

      <div className="shell-help-body">
        {target.kind !== 'page' && (
          <section className="shell-help-sec" aria-labelledby={`${titleId}-field`}>
            <h3 id={`${titleId}-field`} className="shell-help-h">
              {target.label}
            </h3>
            {/* Yükleniyor yazısı durum bölgesindedir. Ekran okuyucu yazıyı bir kez okur (F4). */}
            {text &&
              (text === t.help.loading ? (
                <p className="shell-muted" role="status">
                  {text}
                </p>
              ) : (
                <p className="shell-muted">{text}</p>
              ))}
            {showRetry && (
              <div className="shell-help-retry">
                {server.failed && (
                  <div className="shell-hd-err" role="alert">
                    <WarningCircle aria-hidden="true" />
                    <span>{t.help.answerFailed}</span>
                  </div>
                )}
                <Button
                  onClick={() => {
                    setRetrying(true);
                    server.retry();
                  }}
                >
                  {t.help.retry}
                </Button>
              </div>
            )}
          </section>
        )}

        {related.length > 0 && (
          <section className="shell-help-sec" aria-labelledby={`${titleId}-links`}>
            <h3 id={`${titleId}-links`} className="shell-help-h">
              {t.help.links}
            </h3>
            {/* Adres sunucudan gelir ve `safeHelpHref` denetiminden geçmiştir. */}
            {/* Bağlantı yeni sekmede açılır. Böylece kullanıcı kaydedilmemiş formunu kaybetmez. */}
            {/* Site içi yollar (tur, destek) bu arayüzün sayfası değildir; yönlendiriciden geçmez. */}
            <ul className="shell-help-tasks">
              {related.map((link) => (
                <li key={link.key}>
                  <a
                    className="shell-item"
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-describedby={`${titleId}-newtab`}
                  >
                    <span>{t.help[link.key]}</span>
                    <ArrowSquareOut aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
            <p id={`${titleId}-newtab`} hidden>
              {t.help.newTab}
            </p>
          </section>
        )}

        <section className="shell-help-sec" aria-labelledby={`${titleId}-page`}>
          <h3 id={`${titleId}-page`} className="shell-help-h">
            {t.help.pageHelp}
          </h3>
          <p className="shell-muted">{selfHelp ? t.help.pageEmptyModeOn : t.help.pageEmpty}</p>
        </section>

        <section className="shell-help-sec" aria-labelledby={`${titleId}-tasks`}>
          <h3 id={`${titleId}-tasks`} className="shell-help-h">
            {t.help.tasks}
          </h3>
          {links.length > 0 ? (
            <ul className="shell-help-tasks">
              {links.map((a) => (
                <li key={a.key}>
                  <Link className="shell-item" to={a.to} onClick={drawer ? onClose : undefined}>
                    <span>{a.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="shell-muted">{t.help.tasksEmpty}</p>
          )}
        </section>

        <section className="shell-help-sec shell-help-mode">
          <div className="shell-help-switch">
            <span id={switchLabelId} className="shell-help-h">
              {t.help.mode}
            </span>
            <Switch
              aria-labelledby={switchLabelId}
              aria-describedby={`${switchLabelId}-d`}
              checked={selfHelp}
              onChange={onSelfHelpChange}
            />
          </div>
          <p id={`${switchLabelId}-d`} className="shell-muted">
            {t.help.modeText}
          </p>
        </section>
      </div>
    </aside>
  );
});
