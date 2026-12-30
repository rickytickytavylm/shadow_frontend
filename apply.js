(() => {
  "use strict";

  const API_BASE = (window.SHADOW_CONFIG && window.SHADOW_CONFIG.API_BASE) || "";

  const PENDING_KEY = "shadow_pending_app";

  // Сохраняем заполненную заявку, пока пользователь оплачивает на ЮKassa.
  function savePending(payload, paymentId) {
    try {
      localStorage.setItem(PENDING_KEY, JSON.stringify({ payload, paymentId, at: Date.now() }));
    } catch {}
  }
  function loadPending() {
    try {
      return JSON.parse(localStorage.getItem(PENDING_KEY) || "null");
    } catch {
      return null;
    }
  }
  function clearPending() {
    try {
      localStorage.removeItem(PENDING_KEY);
    } catch {}
  }

  const form = document.getElementById("apply-form");
  if (!form) return;

  const statusEl = document.getElementById("form-status");
  const submitBtn = document.getElementById("apply-submit");
  const $ = (id) => document.getElementById(id);
  const tgNoNick = $("tg-no-nick");
  const tgNick = $("tg-nick");
  const tgPhone = $("tg-phone");
  const tgAsk = $("tg-ask");
  const hasPron = $("has-pronunciation");
  const pronInput = $("name-pronunciation");
  const hasDiploma = $("has-diploma-name");
  const diplomaInput = $("diploma-name");

  const REQUIRED_CHECKBOXES = ["age", "rules", "privacy", "media", "refund", "offer", "health"];

  function toggleField(wrapId, input, on) {
    $(wrapId).hidden = !on;
    input.required = on;
  }
  function updateStageNameUI() {
    toggleField("pronunciation-field", pronInput, hasPron.checked);
    toggleField("diploma-field", diplomaInput, hasDiploma.checked);
    $("diploma-hint").hidden = hasDiploma.checked;
  }
  [[hasPron, pronInput], [hasDiploma, diplomaInput]].forEach(([cb, input]) => {
    cb.addEventListener("change", () => {
      updateStageNameUI();
      if (cb.checked) input.focus();
    });
  });
  updateStageNameUI();

  // ── Telegram: никнейм или телефон ──
  const digitsOf = (v) => v.replace(/\D/g, "");
  const stripTgLink = (v) => v.trim().replace(/^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me|telegram\.dog)\//i, "");
  function looksLikePhone(v, minDigits = 7) {
    const s = stripTgLink(v).replace(/^@+/, "");
    return /^\+?[\d\s().-]+$/.test(s) && digitsOf(s).length >= minDigits;
  }
  function normalizeTg(v) {
    const s = stripTgLink(v).replace(/^@+/, "").replace(/[/?#].*$/, "");
    return /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(s) ? "@" + s : "";
  }
  function updateTgUI() {
    const noNick = tgNoNick.checked;
    toggleField("tg-nick-field", tgNick, !noNick);
    toggleField("tg-phone-field", tgPhone, noNick);
    tgAsk.hidden = true;
  }
  function movePhoneToTg() {
    tgPhone.value = stripTgLink(tgNick.value).replace(/^@+/, "").trim();
    tgNick.value = "";
    tgNoNick.checked = true;
    updateTgUI();
  }
  tgNoNick.addEventListener("change", () => {
    if (tgNoNick.checked && looksLikePhone(tgNick.value)) movePhoneToTg();
    else updateTgUI();
  });
  tgNick.addEventListener("input", () => {
    tgAsk.hidden = !looksLikePhone(tgNick.value, tgAsk.hidden ? 10 : 7);
  });
  tgNick.addEventListener("change", () => {
    if (looksLikePhone(tgNick.value)) tgAsk.hidden = false;
    else {
      const nick = normalizeTg(tgNick.value);
      if (nick) tgNick.value = nick;
    }
  });
  tgAsk.addEventListener("click", (e) => {
    const answer = e.target.closest("[data-tg-answer]")?.dataset.tgAnswer;
    if (answer === "no") {
      movePhoneToTg();
      tgPhone.focus();
    } else if (answer === "yes") {
      tgNick.value = "";
      tgAsk.hidden = true;
      tgNick.focus();
    }
  });
  updateTgUI();

  // ── Категории: формат → уточнение ──
  const FORMAT_LABELS = {
    solo: "Pole Exotic · Соло", duet: "Pole Exotic · Дуэт", team: "Pole Exotic · Команда",
    battle: "Pole Exotic · Батл", shadow: "Pole Exotic · Тень",
    "pole-art": "Pole Art · Соло", "pole-art-duet": "Pole Art · Дуэт", "frame-solo": "Frame Up · Соло", "frame-duet": "Frame Up · Дуэт",
    "frame-team": "Frame Up · Команда", "heels-solo": "High Heels · Соло",
    "heels-duet": "High Heels · Дуэт", "heels-team": "High Heels · Команда",
  };
  const SOLO_LEVEL_LABELS = {
    beginner: "Начинающие",
    amateur: "Любители",
    "semi-professional": "Полупрофессионалы",
    professional: "Профессионалы",
    star: "Звёзды",
  };
  const BATTLE_LEVEL_LABELS = { amateur: "Начинающие", professional: "Профессионалы" };
  const SHADOW_TYPE_LABELS = { solo: "соло", duet: "дуэт", group: "команда" };
  const LEVEL_RADIO = {
    "pole-art": "poleArtLevel",
    "frame-solo": "frameSoloLevel",
    "frame-duet": "frameDuetLevel",
    "frame-team": "frameTeamLevel",
    "heels-solo": "heelsSoloLevel",
    "heels-duet": "heelsDuetLevel",
    "heels-team": "heelsTeamLevel",
  };

  const formatItems = [...document.querySelectorAll(".format-item")];
  const summaryWrap = document.getElementById("cat-summary");
  const summaryChips = document.getElementById("cat-summary-chips");

  function getSelectedFormats() {
    return formatItems.filter((it) => it.querySelector(".format-cb")?.checked);
  }

  function radioVal(scope, name) {
    const el = scope.querySelector(`input[name="${name}"]:checked`);
    return el ? el.value : "";
  }

  function renderSummary() {
    const chips = [];
    getSelectedFormats().forEach((it) => {
      const fmt = it.dataset.format;
      if (fmt === "solo") {
        const lvl = radioVal(it, "soloLevel");
        chips.push("Соло" + (lvl ? " · " + SOLO_LEVEL_LABELS[lvl] : " · выберите уровень"));
      } else if (fmt === "battle") {
        const lvl = radioVal(it, "battleLevel");
        chips.push("Батл" + (lvl ? " · " + BATTLE_LEVEL_LABELS[lvl] : " · выберите уровень"));
      } else if (fmt === "shadow") {
        const st = radioVal(it, "shadowType");
        chips.push("Тень" + (st ? " · " + SHADOW_TYPE_LABELS[st] : " · выберите состав"));
      } else if (LEVEL_RADIO[fmt]) {
        const lvl = radioVal(it, LEVEL_RADIO[fmt]);
        const lvlName = it.querySelector(`input[name="${LEVEL_RADIO[fmt]}"]:checked + .level-name`)?.textContent;
        chips.push(FORMAT_LABELS[fmt] + " · " + (lvl && lvlName ? lvlName : "выберите уровень"));
      } else {
        chips.push(FORMAT_LABELS[fmt]);
      }
    });
    if (!summaryWrap || !summaryChips) return;
    if (chips.length === 0) {
      summaryWrap.hidden = true;
      summaryChips.innerHTML = "";
      return;
    }
    summaryWrap.hidden = false;
    summaryChips.innerHTML = chips
      .map((c) => `<span class="cat-summary-chip">${c}</span>`)
      .join("");
  }

  function updateFormatUI() {
    formatItems.forEach((it) => {
      const checked = it.querySelector(".format-cb")?.checked;
      it.classList.toggle("is-selected", !!checked);
      const body = it.querySelector(".format-body");
      if (body) body.hidden = !checked;
    });
    renderSummary();
  }

  const CLOSED_FORMATS = new Set();
  const CLOSED_MSG = "Приём заявок на эту категорию закрыт.";

  function selectedDirections() {
    return [...document.querySelectorAll('input[name="direction"]:checked')].map((el) => el.value);
  }
  function syncDirections() {
    const dirs = new Set(selectedDirections());
    formatItems.forEach((it) => {
      const show = dirs.has(it.dataset.direction);
      it.hidden = !show;
      if (!show) {
        const cb = it.querySelector(".format-cb");
        if (cb) cb.checked = false;
      }
    });
    updateFormatUI();
    updatePayNote();
  }
  function battleOnlySelected() {
    const selected = getSelectedFormats();
    return selected.length === 1 && selected[0].dataset.format === "battle";
  }
  function battleFeeNow() {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Moscow",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
    }).formatToParts(new Date());
    const get = (type) => Number(parts.find((p) => p.type === type)?.value || 0);
    const now = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
    return now <= Date.UTC(2027, 1, 28, 23, 59, 59) ? 4500 : 5000;
  }
  let videoPrice = null;
  function updatePayNote() {
    const note = document.getElementById("pay-now-note");
    if (!note) return;
    const amounts = [...document.querySelectorAll("[data-price-now]")];
    const badges = [...document.querySelectorAll("[data-price-badge]")];
    if (battleOnlySelected()) {
      if (!videoPrice) videoPrice = [...amounts, ...badges].map((el) => [el, el.textContent]);
      const amount = battleFeeNow();
      note.textContent = `Сейчас оплачивается взнос за батлы — ${amount.toLocaleString("ru-RU")} ₽. Видеоотбор не нужен.`;
      amounts.forEach((el) => { el.textContent = `${amount.toLocaleString("ru-RU")} ₽`; });
      badges.forEach((el) => { el.textContent = "Батлы · взнос"; });
    } else {
      note.textContent = "Сейчас оплачивается видеоотбор. Взнос за участие — после прохождения отбора.";
      if (videoPrice) {
        videoPrice.forEach(([el, text]) => { el.textContent = text; });
        videoPrice = null;
      }
    }
  }

  // Одна заявка — одна категория.
  const CONFLICT_MSG =
    "В одной заявке можно выбрать только одну категорию. Для участия в нескольких направлениях или категориях подайте отдельную заявку на каждое.";

  function clearConflict() {
    document.querySelectorAll(".one-cat-note").forEach((n) => n.remove());
  }
  function showConflict(anchor, inside, onSwitch) {
    clearConflict();
    const note = document.createElement("div");
    note.className = "one-cat-note";
    note.setAttribute("role", "alert");
    const text = document.createElement("p");
    text.textContent = CONFLICT_MSG;
    const actions = document.createElement("div");
    actions.className = "inline-actions";
    const keep = document.createElement("button");
    keep.type = "button";
    keep.textContent = "Оставить как есть";
    keep.addEventListener("click", clearConflict);
    const swap = document.createElement("button");
    swap.type = "button";
    swap.textContent = "Заменить выбор";
    swap.addEventListener("click", () => { clearConflict(); onSwitch(); syncDirections(); });
    actions.append(keep, swap);
    note.append(text, actions);
    if (inside) anchor.appendChild(note);
    else anchor.after(note);
  }

  const directionList = document.getElementById("direction-list");
  directionList?.addEventListener("change", (e) => {
    const cb = e.target;
    if (cb.checked && selectedDirections().length > 1) {
      cb.checked = false;
      showConflict(directionList, false, () => {
        directionList.querySelectorAll('input[name="direction"]').forEach((el) => { el.checked = el === cb; });
      });
      return;
    }
    clearConflict();
    syncDirections();
  });

  document.getElementById("format-list")?.addEventListener("click", (e) => {
    const itemEl = e.target?.closest?.(".format-item--closed");
    if (!itemEl) return;
    e.preventDefault();
    document.querySelectorAll(".format-conflict").forEach((n) => n.remove());
    const note = document.createElement("p");
    note.className = "format-conflict";
    note.textContent = CLOSED_MSG;
    itemEl.appendChild(note);
  });

  document.getElementById("format-list")?.addEventListener("change", (e) => {
    const itemEl = e.target?.closest?.(".format-item");
    const cb = itemEl?.querySelector?.(".format-cb");
    if (itemEl && CLOSED_FORMATS.has(itemEl.dataset.format) && e.target === cb) {
      cb.checked = false;
      updateFormatUI();
      return;
    }
    if (e.target === cb && cb.checked && getSelectedFormats().length > 1) {
      cb.checked = false;
      updateFormatUI();
      showConflict(itemEl, true, () => {
        formatItems.forEach((it) => { const c = it.querySelector(".format-cb"); if (c) c.checked = c === cb; });
      });
      return;
    }
    clearConflict();
    updateFormatUI();
    updatePayNote();
  });
  syncDirections();

  function resetForm() {
    form.reset();
    clearConflict();
    updateStageNameUI();
    updateTgUI();
    syncDirections();
  }

  function setStatus(message, type, scroll = true) {
    statusEl.hidden = false;
    statusEl.textContent = message;
    statusEl.className = `form-status form-status--${type}`;
    // Прокручиваем сообщение в центр экрана — иначе оно теряется внизу
    // и создаётся впечатление, что ничего не произошло.
    if (scroll) {
      try {
        statusEl.scrollIntoView({ behavior: "smooth", block: "center" });
      } catch {}
    }
  }

  // ── Промокоды (сумма — итоговая, не скидка) ──
  const PROMO_PRICES = { ZVEZDA: 0, WELCOME: 0, PROBRO: 1500 };
  let appliedPromo = "";
  const promoInput = document.getElementById("promo-code");
  const promoApplyBtn = document.getElementById("promo-apply");
  const promoStatusEl = document.getElementById("promo-status");

  const fmtRub = (n) => n.toLocaleString("ru-RU") + " ₽";

  function updateSubmitLabel() {
    if (!(appliedPromo in PROMO_PRICES)) {
      submitBtn.textContent = "Оплатить и отправить заявку";
      return;
    }
    const amt = PROMO_PRICES[appliedPromo];
    submitBtn.textContent = amt === 0 ? "Отправить заявку (бесплатно)" : `Оплатить ${fmtRub(amt)} и отправить`;
  }

  function setPromoStatus(msg, type) {
    if (!promoStatusEl) return;
    promoStatusEl.hidden = false;
    promoStatusEl.textContent = msg;
    promoStatusEl.className = `promo-status promo-status--${type}`;
  }
  function clearPromoStatus() {
    if (!promoStatusEl) return;
    promoStatusEl.hidden = true;
    promoStatusEl.textContent = "";
  }

  function applyPromo() {
    const code = (promoInput?.value || "").trim().toUpperCase();
    if (!code) { appliedPromo = ""; clearPromoStatus(); updateSubmitLabel(); return; }
    if (code in PROMO_PRICES) {
      appliedPromo = code;
      const amt = PROMO_PRICES[code];
      setPromoStatus(
        amt === 0
          ? `Промокод «${code}» применён — подача бесплатна.`
          : `Промокод «${code}» применён — сумма ${fmtRub(amt)}.`,
        "success"
      );
    } else {
      appliedPromo = "";
      setPromoStatus("Промокод не найден. Проверьте написание.", "error");
    }
    updateSubmitLabel();
  }

  if (promoApplyBtn) promoApplyBtn.addEventListener("click", applyPromo);
  if (promoInput) {
    promoInput.addEventListener("input", () => {
      // Изменили поле после применения — сбрасываем, нужно применить заново.
      if (appliedPromo && promoInput.value.trim().toUpperCase() !== appliedPromo) {
        appliedPromo = "";
        clearPromoStatus();
        updateSubmitLabel();
      }
    });
    promoInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); applyPromo(); }
    });
  }

  function resetSubmitBtn() {
    submitBtn.disabled = false;
    updateSubmitLabel();
  }

  // Отправка заявки на сервер (бэкенд сам проверит факт оплаты по paymentId).
  async function submitApplication(payload, paymentId) {
    return fetch(`${API_BASE}/api/applications`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, paymentId }),
    });
  }

  const PAID_OK_MSG =
    "Оплата прошла и заявка отправлена! Мы отправили письмо со сроками рассмотрения на вашу почту. " +
    "Если письма нет во «Входящих» — проверьте папки «Спам» и «Рассылки/Промоакции».";

  // ── Восстановление заполненных полей после возврата с ЮKassa ──
  function setInputValue(name, value) {
    if (value == null) return;
    const el = form.elements[name];
    if (el && typeof el.value !== "undefined") {
      try { el.value = value; } catch {}
    }
  }
  function checkRadioValue(name, value) {
    if (!value) return;
    const el = form.querySelector(`input[name="${name}"][value="${value}"]`);
    if (el) el.checked = true;
  }
  function restoreForm(p) {
    if (!p) return;
    setInputValue("firstName", p.firstName);
    setInputValue("lastName", p.lastName);
    setInputValue("stageName", p.stageName);
    hasPron.checked = Boolean(p.namePronunciation);
    setInputValue("namePronunciation", p.namePronunciation || "");
    hasDiploma.checked = Boolean(p.diplomaName && p.diplomaName !== p.stageName);
    setInputValue("diplomaName", hasDiploma.checked ? p.diplomaName : "");
    updateStageNameUI();
    setInputValue("email", p.email);
    setInputValue("phone", p.phone);
    tgNoNick.checked = Boolean(p.telegramNoNick) || looksLikePhone(p.telegram || "");
    tgNick.value = tgNoNick.checked ? "" : (p.telegram || "");
    tgPhone.value = tgNoNick.checked ? (p.telegram || "") : "";
    updateTgUI();
    setInputValue("instagram", p.instagram);
    setInputValue("city", p.city);
    setInputValue("experience", p.experience);
    setInputValue("awards", p.awards);
    setInputValue("videoUrl", p.videoUrl);
    setInputValue("comment", p.comment);
    checkRadioValue("role", p.role);

    const cats = Array.isArray(p.categories) ? p.categories.slice(0, 1) : [];
    const dirs = new Set();
    cats.forEach((c) => {
      if (["beginner", "amateur", "semi-professional", "professional", "star", "duet", "team", "battle", "shadow"].includes(c)) dirs.add("exotic");
      if (String(c).startsWith("pole-art")) dirs.add("pole-art");
      if (String(c).startsWith("frame-")) dirs.add("frame");
      if (String(c).startsWith("heels-")) dirs.add("heels");
    });
    document.querySelectorAll('input[name="direction"]').forEach((el) => { el.checked = dirs.has(el.value); });
    syncDirections();
    const soloLevels = Object.keys(SOLO_LEVEL_LABELS);
    formatItems.forEach((it) => {
      const fmt = it.dataset.format;
      const cb = it.querySelector(".format-cb");
      if (!cb) return;
      if (fmt === "solo") {
        const lvl = cats.find((c) => soloLevels.includes(c));
        if (lvl) { cb.checked = true; checkRadioValue("soloLevel", lvl); }
      } else if (fmt === "battle") {
        if (cats.includes("battle")) { cb.checked = true; checkRadioValue("battleLevel", p.battleLevel); }
      } else if (fmt === "shadow") {
        if (cats.includes("shadow")) {
          cb.checked = true;
          checkRadioValue("shadowType", p.shadowType);
          const idea = it.querySelector("#shadow-idea");
          if (idea && p.shadowIdea) idea.value = p.shadowIdea;
        }
      } else if (LEVEL_RADIO[fmt]) {
        const chosen = cats.find((c) => {
          if (fmt === "pole-art") return ["pole-art-beginner", "pole-art-semi", "pole-art-pro"].includes(c);
          if (fmt === "frame-solo") return ["frame-beginner", "frame-pro", "frame-star"].includes(c);
          if (fmt === "heels-solo") return ["heels-beginner", "heels-pro", "heels-star"].includes(c);
          if (fmt === "frame-duet") return c.startsWith("frame-duet-");
          if (fmt === "frame-team") return c.startsWith("frame-team-");
          if (fmt === "heels-duet") return c.startsWith("heels-duet-");
          if (fmt === "heels-team") return c.startsWith("heels-team-");
          return false;
        });
        if (chosen) { cb.checked = true; checkRadioValue(LEVEL_RADIO[fmt], chosen); }
      } else if (cats.includes(fmt)) {
        cb.checked = true;
      }
    });
    // Согласия участник уже принимал — проставим галочки.
    REQUIRED_CHECKBOXES.forEach((name) => {
      if (form.elements[name]) form.elements[name].checked = true;
    });
    updateFormatUI();
    updatePayNote();
  }

  // Возврат с ЮKassa.
  // Поля НЕ теряем: сразу восстанавливаем их из сохранённой заявки.
  // Заявка уже создана при переходе к оплате (на сервере, статус «Не оплачено»);
  // здесь лишь подтверждаем оплату и показываем зелёную плашку.
  // Если не оплатил/отменил — тихо, без красных сообщений (ЮKassa уже всё показала).
  async function handleReturnFromPayment() {
    const pending = loadPending();
    if (!pending || !pending.paymentId || !API_BASE) return;

    // 1) Мгновенно возвращаем всё, что человек заполнил.
    restoreForm(pending.payload);

    // 2) Подтверждаем оплату на сервере (он проверит платёж в ЮKassa и
    //    переведёт заявку в «Оплачено», если этого ещё не сделал webhook).
    let paid = false;
    try {
      const res = await fetch(`${API_BASE}/api/payment/finalize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId: pending.paymentId }),
      });
      if (res.ok) {
        const b = await res.json().catch(() => ({}));
        paid = Boolean(b.paid);
      }
    } catch {}

    // Не оплачено — молчим. Поля на месте, pending храним: можно снова оплатить.
    if (!paid) return;

    // 3) Оплата подтверждена — очищаем форму и показываем зелёную плашку.
    clearPending();
    resetForm();
    setStatus(PAID_OK_MSG, "success");
    resetSubmitBtn();
  }

  handleReturnFromPayment();

  // Возврат кнопкой «Назад» из ЮKassa: браузер восстанавливает страницу из
  // кэша (bfcache) вместе со старой плашкой «Переходим на страницу оплаты…».
  // Наш код при этом не перезапускается — поэтому вручную убираем плашку,
  // разблокируем кнопку и тихо перепроверяем оплату (поля браузер сохраняет сам).
  window.addEventListener("pageshow", (e) => {
    if (!e.persisted) return;
    statusEl.hidden = true;
    resetSubmitBtn();
    handleReturnFromPayment();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    statusEl.hidden = true;

    // Базовые обязательные поля
    const firstName = form.firstName.value.trim();
    const lastName = form.lastName.value.trim();
    const fullName = `${firstName} ${lastName}`.trim();
    const stageName = form.stageName.value.trim();
    const namePronunciation = hasPron.checked ? pronInput.value.trim() : "";
    const diplomaName = hasDiploma.checked ? diplomaInput.value.trim() : stageName;
    const email = form.email.value.trim();
    const phone = form.phone.value.trim();
    const telegramNoNick = tgNoNick.checked;
    const telegram = telegramNoNick ? tgPhone.value.trim() : normalizeTg(tgNick.value);
    const instagram = form.instagram.value.trim();
    const city = form.city.value.trim();
    const videoUrl = form.videoUrl.value.trim();

    if (!firstName || !lastName || !email || !phone) {
      return setStatus("Заполните отдельно имя, фамилию, email и телефон.", "error");
    }
    if (telegramNoNick) {
      const n = digitsOf(telegram).length;
      if (!/^\+?[\d\s().-]+$/.test(telegram) || n < 10 || n > 15) {
        return setStatus("Укажите корректный номер телефона для Telegram.", "error");
      }
    } else if (!telegram) {
      if (looksLikePhone(tgNick.value)) {
        tgAsk.hidden = false;
        tgAsk.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      return setStatus("Укажите никнейм в Telegram в формате @username. Если никнейма нет, отметьте «У меня нет никнейма в Telegram».", "error");
    }
    if (!instagram) {
      return setStatus("Укажите Instagram.", "error");
    }
    if (!city) {
      return setStatus("Укажите город.", "error");
    }

    if (!stageName) return setStatus("Укажите, как вас представить на сцене.", "error");
    if (hasPron.checked && !namePronunciation) return setStatus("Укажите правильное произношение имени.", "error");
    if (!diplomaName) return setStatus("Укажите имя для диплома.", "error");

    // Роль и стаж
    const roleEl = form.querySelector('input[name="role"]:checked');
    if (!roleEl) {
      return setStatus("Выберите: ученик или педагог.", "error");
    }
    const experience = form.experience.value.trim();
    if (!experience) {
      return setStatus("Укажите стаж.", "error");
    }

    if (!selectedDirections().length) {
      return setStatus("Сначала выберите направление.", "error");
    }
    // Категории: формат → уточнение
    const selectedFormats = getSelectedFormats();
    if (selectedFormats.length === 0) {
      return setStatus("Выберите категорию участия.", "error");
    }
    if (selectedFormats.some((it) => CLOSED_FORMATS.has(it.dataset.format))) {
      return setStatus(CLOSED_MSG, "error");
    }
    if (selectedFormats.length > 1) {
      return setStatus(CONFLICT_MSG, "error");
    }
    // Тень без выбранного состава — нельзя
    const shadowItem = selectedFormats.find((it) => it.dataset.format === "shadow");
    if (shadowItem && !radioVal(shadowItem, "shadowType")) {
      return setStatus("Для «Тень» выберите состав: соло, дуэт или команда.", "error");
    }

    const categories = [];
    let battleLevel = "";
    let shadowType = "";
    let shadowIdeaText = "";

    for (const it of selectedFormats) {
      const fmt = it.dataset.format;
      if (fmt === "solo") {
        const lvl = radioVal(it, "soloLevel");
        if (!lvl) return setStatus("Для «Соло» выберите уровень.", "error");
        categories.push(lvl);
      } else if (fmt === "battle") {
        battleLevel = radioVal(it, "battleLevel");
        if (!battleLevel) return setStatus("Для «Батл» выберите уровень.", "error");
        categories.push("battle");
      } else if (fmt === "shadow") {
        shadowType = radioVal(it, "shadowType");
        if (!shadowType) return setStatus("Для «Тень» выберите состав.", "error");
        const ideaEl = it.querySelector("#shadow-idea");
        shadowIdeaText = ideaEl ? ideaEl.value.trim() : "";
        if (!shadowIdeaText) {
          return setStatus("Для категории «Тень» опишите идею номера.", "error");
        }
        categories.push("shadow");
      } else if (LEVEL_RADIO[fmt]) {
        const lvl = radioVal(it, LEVEL_RADIO[fmt]);
        if (!lvl) return setStatus("Выберите уровень для выбранной категории.", "error");
        categories.push(lvl);
      } else {
        categories.push(fmt); // duet, team
      }
    }

    // Принимаем одну или несколько ссылок (по одной на строку)
    const videoLines = videoUrl.split(/\n/).map((l) => l.trim()).filter(Boolean);
    const urlRe = /^https?:\/\/.+/i;
    const onlyBattle = categories.length === 1 && categories[0] === "battle";
    if (!onlyBattle && (videoLines.length === 0 || !videoLines.every((l) => urlRe.test(l)))) {
      return setStatus("Укажите корректную ссылку на видео (http/https). Каждая ссылка — с новой строки.", "error");
    }

    const allChecked = REQUIRED_CHECKBOXES.every((name) => form[name] && form[name].checked);
    if (!allChecked) {
      return setStatus("Подтвердите все обязательные согласия.", "error");
    }

    const payload = {
      fullName,
      firstName,
      lastName,
      stageName,
      useLegalName: false,
      namePronunciation,
      diplomaName,
      email,
      phone,
      telegram,
      telegramNoNick,
      instagram,
      city,
      role: roleEl.value,
      experience,
      awards: form.awards ? form.awards.value.trim() : "",
      categories,
      category: categories[0], // основная категория (первая выбранная) для обратной совместимости
      shadowIdea: shadowIdeaText,
      shadowType,
      battleLevel,
      age: Boolean(form.age && form.age.checked),
      videoUrl,
      comment: form.comment ? form.comment.value.trim() : "",
      promoCode: appliedPromo,
      deviceId: (window.SHADOW_CONFIG && window.SHADOW_CONFIG.getDeviceId)
        ? window.SHADOW_CONFIG.getDeviceId()
        : "",
      website: form.website ? form.website.value : "", // honeypot
      consent: true,
    };

    // Бэкенд не подключён — режим заглушки.
    if (!API_BASE) {
      resetForm();
      return setStatus("Спасибо! Заявка принята — мы скоро свяжемся с вами.", "success");
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "Готовим оплату…";
    setStatus("Готовим оплату, секунду…", "success");

    // Создаём платёж на сервере (сумму определяет сервер). Первый запрос к
    // «спящему» серверу бывает медленным или срывается — делаем несколько
    // тихих повторов, чтобы не показывать ложную ошибку перед переходом.
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let createData = null;
    let paymentsDisabled = false;
    let freeAccepted = false;
    let invalidMsg = "";

    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const res = await fetch(`${API_BASE}/api/payment/create`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          // Шлём всю анкету: сервер сохранит её и создаст заявку по факту
          // оплаты (webhook), даже если пользователь не вернётся на сайт.
          body: JSON.stringify(payload),
        });

        if (res.status === 503) { paymentsDisabled = true; break; }

        const data = await res.json().catch(() => ({}));
        // Бесплатная подача по промокоду (0 ₽): заявка уже создана на сервере.
        if (res.ok && data.free) { freeAccepted = true; break; }
        if (res.ok && data.confirmationUrl && data.paymentId) {
          createData = data;
          break;
        }
        // 5xx — сервер, вероятно, «просыпается»: подождём и повторим.
        if (res.status >= 500 && attempt < 3) { await sleep(1500); continue; }
        if (res.status === 422 && Array.isArray(data.details) && data.details.length) {
          const msg = String(data.details[0]).replace(/^[A-Za-z]+:\s*/, "");
          invalidMsg = msg.charAt(0).toUpperCase() + msg.slice(1);
        }
        break;
      } catch {
        if (attempt < 3) { await sleep(1500); continue; }
      }
    }

    // Бесплатная подача по промокоду — оплата не нужна, заявка принята.
    if (freeAccepted) {
      clearPending();
      resetForm();
      appliedPromo = "";
      clearPromoStatus();
      setStatus(
        "Заявка принята бесплатно по промокоду! Мы отправили письмо со сроками рассмотрения на вашу почту. " +
        "Если письма нет во «Входящих» — проверьте папки «Спам» и «Рассылки/Промоакции».",
        "success"
      );
      resetSubmitBtn();
      return;
    }

    // Оплата не подключена на сервере — принимаем заявку без оплаты.
    if (paymentsDisabled) {
      const appRes = await submitApplication(payload, "");
      if (appRes.ok) {
        resetForm();
        setStatus("Заявка отправлена! Мы свяжемся с вами по видеоотбору.", "success");
      } else {
        setStatus("Не удалось отправить заявку. Попробуйте позже.", "error");
      }
      resetSubmitBtn();
      return;
    }

    if (!createData) {
      resetSubmitBtn();
      if (invalidMsg) return setStatus(invalidMsg, "error");
      return setStatus("Не удалось перейти к оплате. Проверьте интернет и нажмите «Оплатить» ещё раз.", "error");
    }

    // Сохраняем заявку и уходим на страницу оплаты ЮKassa.
    // После оплаты ЮKassa вернёт на apply.html?pay=return — заявка отправится.
    savePending(payload, createData.paymentId);
    setStatus("Переходим на страницу оплаты…", "success");
    location.href = createData.confirmationUrl;
  });
})();
