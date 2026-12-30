if ('serviceWorker' in navigator) {
  // Был ли SW уже до этой загрузки. Если нет — это первая установка,
  // страница и так свежая, перезагружать её не нужно.
  const swHadController = Boolean(navigator.serviceWorker.controller);
  window.addEventListener('load', () => {
    // ?v= бамп — браузер/PWA гарантированно тянет новый sw.js, иначе может
    // месяцами сидеть на старом кэше установленного веб-приложения.
    navigator.serviceWorker.register('sw.js?v=9').then((reg) => {
      reg.update().catch(() => {});
      // Периодически проверяем обновление, пока PWA открыто.
      setInterval(() => { reg.update().catch(() => {}); }, 60_000);
    }).catch(() => {});
  });
  // Когда активируется новый service worker — перезагружаем один раз.
  // Защита от цикла: не на первой установке и не чаще раза за сессию
  // (если sw.js приходит нестабильно — через прокси/провайдера — иначе
  // страница будет перегружаться по кругу).
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!swHadController) return;
    try {
      if (sessionStorage.getItem('sw-reloaded') === '1') return;
      sessionStorage.setItem('sw-reloaded', '1');
    } catch (_) { /* приватный режим — просто не перезагружаем повторно */ return; }
    window.location.reload();
  });
}

const body = document.body;
const header = document.querySelector('[data-header]');
const menuButtons = document.querySelectorAll('[data-menu-button]');
const mobileMenu = document.querySelector('[data-mobile-menu]');

const setHeaderState = () => {
  if (!header) return;
  header.classList.toggle('is-scrolled', window.scrollY > 16);
};

setHeaderState();
window.addEventListener('scroll', setHeaderState, { passive: true });

menuButtons.forEach((btn) => {
  btn.addEventListener('click', (event) => {
    event.stopPropagation();
    body.classList.toggle('menu-open');
  });
});

mobileMenu?.addEventListener('click', (event) => {
  if (event.target instanceof HTMLAnchorElement) {
    body.classList.remove('menu-open');
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    body.classList.remove('menu-open');
  }
});

document.addEventListener('click', (event) => {
  if (!body.classList.contains('menu-open')) return;
  const target = event.target;
  if (mobileMenu?.contains(target)) return;
  if (target instanceof Element && target.closest('[data-menu-button]')) return;
  body.classList.remove('menu-open');
});

/* ── Reveal-анимации при скролле ── */
(() => {
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced || !('IntersectionObserver' in window)) {
    document.documentElement.classList.remove('reveal-ready');
    return;
  }

  const SELECTOR = [
    '.editorial-heading',
    '.fees-intro',
    '.price-card',
    '.plan',
    '.concept-card',
    '.timeline-row',
    '.video-req-list li',
    '.cat-card',
    '.criteria-item',
    '.team-card',
    '.calendar-accent-card',
    '.image-slot',
    '.final-cta-content > *',
    '.hero-content > *',
  ].join(',');

  const els = Array.from(document.querySelectorAll(SELECTOR));
  if (!els.length) return;

  // Лёгкий каскад: соседние элементы одной группы появляются по очереди.
  const groupIndex = new Map();
  els.forEach((el) => {
    const key = el.parentNode;
    const idx = groupIndex.get(key) || 0;
    el.style.transitionDelay = `${Math.min(idx, 6) * 60}ms`;
    groupIndex.set(key, idx + 1);
  });

  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -8% 0px' }
  );

  els.forEach((el) => {
    // Первый экран показываем сразу: нижние кнопки иначе попадают в отступ наблюдателя.
    if (el.parentElement?.classList.contains('hero-content')) {
      requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('is-visible')));
    } else {
      io.observe(el);
    }
  });
})();

/* ── AI-консультант (визуальная заглушка) ── */
(() => {
  const panel = document.querySelector('[data-ai-panel]');
  const overlay = document.querySelector('[data-ai-overlay]');
  const fab = document.querySelector('.ai-fab');
  if (!panel || !overlay) return;

  const form = panel.querySelector('[data-ai-form]');
  const input = panel.querySelector('[data-ai-text]');
  const messages = panel.querySelector('[data-ai-messages]');
  const suggests = panel.querySelector('[data-ai-suggests]');
  const openers = document.querySelectorAll('[data-ai-open]');
  const closers = panel.querySelectorAll('[data-ai-close]');

  const API_BASE = (window.SHADOW_CONFIG && window.SHADOW_CONFIG.API_BASE) || '';

  // Статус в шапке чата: «Онлайн», если подключён бэкенд, иначе — заглушка.
  const statusEl = panel.querySelector('.ai-status');
  if (statusEl) {
    statusEl.innerHTML = API_BASE
      ? '<i class="ai-dot"></i> Онлайн'
      : '<i class="ai-dot"></i> Скоро в обновлении';
  }

  const STUB_REPLY =
    'Спасибо за вопрос! AI-консультант появится в ближайшем обновлении и сразу ответит по существу. ' +
    'А пока: правила - на странице «Положение», категории и взносы - на главной, заявку можно подать через кнопку «Подать заявку».';

  // История диалога для контекста (роли user/assistant).
  const history = [];

  const openChat = () => {
    body.classList.remove('menu-open');
    panel.hidden = false;
    overlay.hidden = false;
    requestAnimationFrame(() => {
      body.classList.add('ai-open');
      input?.focus();
    });
  };

  const closeChat = () => {
    body.classList.remove('ai-open');
    window.setTimeout(() => {
      panel.hidden = true;
      overlay.hidden = true;
    }, 260);
  };

  const scrollDown = () => {
    messages.scrollTop = messages.scrollHeight;
  };

  // Чистим Markdown: модель иногда присылает **жирный**, списки и заголовки,
  // а сообщения выводятся как текст. Убираем разметку, сохраняя переносы строк.
  const stripMarkdown = (s) =>
    String(s)
      .replace(/```[\s\S]*?```/g, (m) => m.replace(/```/g, '').trim())
      .replace(/`([^`]+)`/g, '$1')
      .replace(/!?\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
      .replace(/^\s{0,3}#{1,6}\s+/gm, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/^\s*[-*+]\s+/gm, '• ')
      .replace(/^\s*>\s?/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

  const addMessage = (text, who) => {
    const el = document.createElement('div');
    el.className = `ai-msg ai-msg--${who}`;
    el.textContent = text;
    messages.appendChild(el);
    scrollDown();
    return el;
  };

  const showTyping = () => {
    const el = document.createElement('div');
    el.className = 'ai-msg ai-msg--bot ai-typing';
    el.innerHTML = '<span></span><span></span><span></span>';
    messages.appendChild(el);
    scrollDown();
    return el;
  };

  const cfg = window.SHADOW_CONFIG || {};
  const deviceId = cfg.getDeviceId ? cfg.getDeviceId() : '';
  const sessionId = cfg.getSessionId ? cfg.getSessionId() : '';

  const askBackend = async () => {
    const res = await fetch(`${API_BASE}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: history.slice(-10), deviceId, sessionId }),
    });
    if (!res.ok) throw new Error(`AI ${res.status}`);
    const data = await res.json();
    const reply = (data && data.reply) ? String(data.reply).trim() : '';
    if (!reply) throw new Error('empty reply');
    return reply;
  };

  const sendUserMessage = (text) => {
    const value = text.trim();
    if (!value) return;
    addMessage(value, 'user');
    history.push({ role: 'user', content: value });
    if (suggests) suggests.hidden = true;
    const typing = showTyping();

    const finish = (reply, isBot) => {
      typing.remove();
      const clean = isBot ? stripMarkdown(reply) : reply;
      addMessage(clean, 'bot');
      if (isBot) history.push({ role: 'assistant', content: reply });
    };

    if (!API_BASE) {
      // Бэкенда нет (чистый Pages) — визуальная заглушка.
      window.setTimeout(() => finish(STUB_REPLY, false), 800);
      return;
    }

    askBackend()
      .then((reply) => finish(reply, true))
      .catch(() => finish(STUB_REPLY, false));
  };

  openers.forEach((btn) =>
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      openChat();
    })
  );
  closers.forEach((btn) => btn.addEventListener('click', closeChat));
  overlay.addEventListener('click', closeChat);

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    sendUserMessage(input.value);
    input.value = '';
  });

  suggests?.addEventListener('click', (e) => {
    const chip = e.target.closest('.ai-chip');
    if (chip) sendUserMessage(chip.textContent);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && body.classList.contains('ai-open')) closeChat();
  });
})();

/* ── Нижний таб-бар: скрыт в стартовой позиции, появляется после hero ── */
(() => {
  const tabbar = document.querySelector('.tabbar');
  if (!tabbar) return;

  const hero = document.querySelector('.hero');
  if (!hero) {
    // Внутренние страницы без hero — показываем сразу.
    body.classList.add('tabbar-shown');
    return;
  }

  const update = () => {
    const show = window.scrollY > hero.offsetHeight - 90;
    body.classList.toggle('tabbar-shown', show);
  };

  update();
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
})();

/* ── Положения: подсветка активного раздела в содержании ── */
(() => {
  const toc = document.querySelector('.doc-toc');
  if (!toc) return;

  const links = Array.from(toc.querySelectorAll('a[href^="#"]'));
  const sections = links
    .map((link) => document.querySelector(link.getAttribute('href')))
    .filter(Boolean);

  if (!sections.length) return;

  const setActive = (id) => {
    links.forEach((link) => {
      link.classList.toggle('is-active', link.getAttribute('href') === `#${id}`);
    });
  };

  const observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
      if (visible[0]?.target?.id) setActive(visible[0].target.id);
    },
    { rootMargin: '-20% 0px -65% 0px', threshold: [0, 0.25, 0.5, 1] }
  );

  sections.forEach((section) => observer.observe(section));

  if (location.hash) {
    const target = document.querySelector(location.hash);
    if (target?.id) setActive(target.id);
  }
})();

/* ── Аналитика: фиксируем клик по «Купить билет» спектакля «Виновна ли» ── */
(() => {
  const link = document.querySelector('.promo-card[href*="vinovnali"]');
  if (!link) return;

  const cfg = window.SHADOW_CONFIG || {};
  const base = cfg.API_BASE || "";
  if (!base) return; // без бэкенда трекать некуда

  let sent = false;
  const track = () => {
    if (sent) return;
    sent = true;
    setTimeout(() => { sent = false; }, 2000);

    const payload = JSON.stringify({
      type: "vinovnali_click",
      deviceId: (cfg.getDeviceId && cfg.getDeviceId()) || "",
      referrer: document.referrer || location.href || "",
    });
    const url = base + "/api/events";
    try {
      // Карточка открывается в новой вкладке (target=_blank) — страница не уходит,
      // поэтому fetch надёжнее sendBeacon: application/json на бэке уже работает,
      // а sendBeacon+json на кросс-домене раньше тихо глох по CORS.
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive: true,
        mode: "cors",
      }).catch(() => {
        // Фолбэк: text/plain без preflight (после редеплоя бэка тоже ок).
        try {
          if (navigator.sendBeacon) {
            navigator.sendBeacon(url, new Blob([payload], { type: "text/plain;charset=UTF-8" }));
          }
        } catch { /* ignore */ }
      });
    } catch { /* аналитика не должна мешать переходу */ }
  };

  // capture: ловим клик даже если внутри карточки кликнули по картинке/кнопке
  link.addEventListener("click", track, true);
  link.addEventListener("auxclick", (e) => { if (e.button === 1) track(); }, true);
})();

(function lockMobileHeroHeight() {
  const hero = document.querySelector(".hero");
  if (!hero) return;
  const mq = window.matchMedia("(max-width: 720px)");
  let locked = 0;
  const apply = (force) => {
    if (!mq.matches) {
      hero.style.height = "";
      hero.style.minHeight = "";
      hero.style.maxHeight = "";
      locked = 0;
      return;
    }
    if (!force && locked) return;
    locked = window.innerHeight;
    hero.style.height = locked + "px";
    hero.style.minHeight = locked + "px";
    hero.style.maxHeight = locked + "px";
  };
  apply(true);
  window.addEventListener("orientationchange", () => {
    setTimeout(() => apply(true), 280);
  });
  mq.addEventListener("change", () => apply(true));
})();

(function initSeasonClock() {
  const countdownEl = document.querySelector("[data-countdown]");
  const priceNow = document.querySelector("[data-price-now]");
  const priceBadge = document.querySelector("[data-price-badge]");
  if (!countdownEl && !priceNow) return;

  function mskParts(date = new Date()) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Moscow",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
    }).formatToParts(date);
    const get = (type) => Number(parts.find((p) => p.type === type)?.value || 0);
    return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute"), second: get("second") };
  }
  function stamp(p) {
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  }
  function feeNow() {
    const now = stamp(mskParts());
    if (now < Date.UTC(2027, 0, 8, 9, 0, 0)) return { amount: 1700, badge: "Видеоотбор · 7 января" };
    if (now < Date.UTC(2027, 1, 1, 9, 0, 0)) return { amount: 2000, badge: "Видеоотбор · 8–31 января" };
    return { amount: 2500, badge: "Видеоотбор · 1–28 февраля" };
  }
  function battleFeeNow() {
    const now = stamp(mskParts());
    return now <= Date.UTC(2027, 1, 28, 23, 59, 59) ? 4500 : 5000;
  }
  function battleOnlySelected() {
    const checked = [...document.querySelectorAll(".format-cb:checked")];
    return checked.length === 1 && checked[0].value === "battle";
  }
  function pad(n) { return String(n).padStart(2, "0"); }
  function tick() {
    const now = stamp(mskParts());
    const start = Date.UTC(2027, 0, 7, 0, 0, 0);
    if (countdownEl) {
      if (now >= start) {
        countdownEl.textContent = "приём заявок открыт";
      } else {
        let left = Math.max(0, Math.floor((start - now) / 1000));
        const days = Math.floor(left / 86400); left %= 86400;
        const hours = Math.floor(left / 3600); left %= 3600;
        const mins = Math.floor(left / 60);
        const secs = left % 60;
        countdownEl.textContent = `${days} дн. ${pad(hours)}:${pad(mins)}:${pad(secs)}`;
      }
    }
    const fee = battleOnlySelected()
      ? { amount: battleFeeNow(), badge: "Батлы · взнос" }
      : feeNow();
    if (priceNow) priceNow.textContent = fee.amount.toLocaleString("ru-RU") + " ₽";
    if (priceBadge) priceBadge.textContent = fee.badge;
  }
  tick();
  setInterval(tick, 1000);
})();

/* ── Взнос участника: направление → пакет → сумма ── */
(() => {
  const root = document.querySelector("[data-fee-dirs]");
  if (!root) return;

  const closePacks = (panel) => {
    panel.querySelectorAll(".fee-pack-toggle").forEach((btn) => {
      btn.setAttribute("aria-expanded", "false");
      const pack = document.getElementById(btn.getAttribute("aria-controls"));
      if (pack) pack.hidden = true;
    });
  };

  root.querySelectorAll(".fee-dir-toggle").forEach((btn) => {
    btn.addEventListener("click", () => {
      const expanded = btn.getAttribute("aria-expanded") === "true";
      root.querySelectorAll(".fee-dir-toggle").forEach((other) => {
        const panel = document.getElementById(other.getAttribute("aria-controls"));
        other.setAttribute("aria-expanded", "false");
        if (panel) {
          panel.hidden = true;
          closePacks(panel);
        }
      });
      if (!expanded) {
        const panel = document.getElementById(btn.getAttribute("aria-controls"));
        btn.setAttribute("aria-expanded", "true");
        if (panel) panel.hidden = false;
      }
    });
  });

  root.querySelectorAll(".fee-pack-toggle").forEach((btn) => {
    btn.addEventListener("click", () => {
      const panel = btn.closest(".fee-dir-panel");
      const expanded = btn.getAttribute("aria-expanded") === "true";
      if (panel) closePacks(panel);
      if (!expanded) {
        const pack = document.getElementById(btn.getAttribute("aria-controls"));
        btn.setAttribute("aria-expanded", "true");
        if (pack) pack.hidden = false;
      }
    });
  });
})();
