document.addEventListener("DOMContentLoaded", function () {
  const pagination = document.querySelector(".pagination");
  const topPanel   = document.querySelector(".top-panel");
  const postList   = topPanel?.querySelector(".post-list");

  if (!pagination || !topPanel || !postList) {
    console.warn("scroll-sync: required elements not found.");
    return;
  }

  // 홈 패널 스크롤
  const html         = document.documentElement;
  const pageScroller = document.scrollingElement || document.documentElement;
  const palmQuery    = window.matchMedia("(max-width: 600px)");
  const BLEED        = parseFloat(getComputedStyle(pagination).getPropertyValue("--panel-bleed")) || 0;

  // 새로고침 시 맨 위에서 시작
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";

  function viewport() {
    return window.innerHeight;
  }

  // 박스 높이·BLEED
  const showWindow = document.querySelector(".show-window");

  function sizeBox() {
    html.style.setProperty("--view-h", viewport() + "px");
    pagination.style.height = viewport() + BLEED * 2 + "px";
  }

  sizeBox();
  pagination.scrollTop = 0;
  window.scrollTo(0, BLEED);


  // ─────────────────────────────────────────────
  // 1. 헤더 scroll-status 동기화
  // ─────────────────────────────────────────────
  function setScrollStatus(status) {
    if (html.getAttribute("data-scroll-status") !== status) {
      html.setAttribute("data-scroll-status", status);
    }
  }

  const lastScrollTops = new WeakMap();

  function syncScrollStatus(el) {
    const y    = el.scrollTop;
    const last = lastScrollTops.has(el) ? lastScrollTops.get(el) : y;
    lastScrollTops.set(el, y);

    if (pagination.scrollTop === 0 && !footerShown()) setScrollStatus("top");
    else if (y !== last) setScrollStatus(y > last ? "down" : "up");
  }

  document.addEventListener("scroll", (e) => {
    if (e.target instanceof Element) syncScrollStatus(e.target);
  }, { capture: true, passive: true });

  // 창 스크롤: 헤더 상태
  window.addEventListener("scroll", () => syncScrollStatus(pageScroller), { passive: true });


  // ─────────────────────────────────────────────
  // 2. Top Panel: 세로 휠 → 가로 스크롤 변환
  // ─────────────────────────────────────────────
  topPanel.addEventListener("wheel", function (e) {
    if (e.deltaY === 0) return;

    const scrollable = postList.scrollWidth > postList.clientWidth;
    if (!scrollable) return;

    const atLeft  = postList.scrollLeft <= 0;
    // 소수점 오차 보정
    const atRight = Math.ceil(postList.scrollLeft + postList.clientWidth) >= postList.scrollWidth;

    if ((e.deltaY < 0 && !atLeft) || (e.deltaY > 0 && !atRight)) {
      e.preventDefault();
      postList.scrollLeft += e.deltaY;
    }
  }, { passive: false });


  // ─────────────────────────────────────────────
  // 3. 공통 도구: 스크롤 애니메이션, 스냅 지점 계산
  // ─────────────────────────────────────────────
  const animations = new Map();
  const wheelGoal  = new Map();

  function stopAnimations() {
    animations.forEach((id) => cancelAnimationFrame(id));
    animations.clear();
  }

  function stopAnimation(scroller) {
    cancelAnimationFrame(animations.get(scroller));
    animations.delete(scroller);
  }

  function animateTo(scroller, target, duration, onDone) {
    cancelAnimationFrame(animations.get(scroller));
    wheelGoal.delete(scroller);

    const start    = scroller.scrollTop;
    const distance = target - start;
    let startTime  = null;

    function frame(now) {
      if (startTime === null) startTime = now;
      const progress = Math.min((now - startTime) / duration, 1);
      // easeInOutQuad
      const ease = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
      scroller.scrollTop = start + distance * ease;

      if (progress < 1) {
        animations.set(scroller, requestAnimationFrame(frame));
      } else {
        animations.delete(scroller);
        if (onDone) onDone();
      }
    }
    animations.set(scroller, requestAnimationFrame(frame));
  }

  // 요소 상단 → scrollTop
  function positionsIn(scroller, elements) {
    const base = scroller.getBoundingClientRect().top - scroller.scrollTop;
    const max  = scroller.scrollHeight - scroller.clientHeight;
    const tops = elements.map((el) => Math.min(Math.round(el.getBoundingClientRect().top - base), max));
    return [...new Set(tops)].sort((a, b) => a - b);
  }

  // 다음 스냅 지점
  function nextPoint(points, current, direction) {
    const found = direction > 0
      ? points.find((p) => p > current + 2)
      : [...points].reverse().find((p) => p < current - 2);
    return found ?? null;
  }

  function nearestPoint(points, current) {
    return points.reduce((best, p) => (Math.abs(p - current) < Math.abs(best - current) ? p : best));
  }


  // ─────────────────────────────────────────────
  // 4. 패널 전환
  // ─────────────────────────────────────────────
  const COVER_SNAP = 0.5;
  const panelEls   = [...pagination.children].filter((el) => el.matches(".show-window-spacer, .top-panel, .panels-wrapper"));
  let stack = [];

  // 박스 높이 H
  function boxHeight() {
    return pagination.clientHeight;
  }

  function maxScroll() {
    return pagination.scrollHeight - pagination.clientHeight;
  }

  function layoutStack() {
    const h = boxHeight();
    let start = 0;
    stack = panelEls.map((el) => {
      const height = el.offsetHeight;
      const isSpacer = el.classList.contains("show-window-spacer");
      // 긴 패널 고정 위치
      if (!isSpacer) el.style.top = Math.min(0, h - height) + "px";
      const panel = { el, dimEl: isSpacer ? showWindow : el, start, label: el.querySelector(".panel-cover-label") };
      start += height;
      return panel;
    });
    updateCoverProgress();
  }

  // 패널 덮임 정도
  function updateCoverProgress() {
    const y = pagination.scrollTop;
    const h = boxHeight();
    stack.forEach(({ el, start, label }, i) => {
      if (i === 0) return;
      const progress = Math.min(Math.max((y - (start - h)) / h, 0), 1);
      el.style.setProperty("--cover-progress", progress.toFixed(3));
      if (stack[i - 1].dimEl) stack[i - 1].dimEl.style.setProperty("--cover-dim", progress.toFixed(3));
      if (label) label.classList.toggle("is-visible", progress > 0 && progress < 1);
    });
  }

  function panelTop(panel) {
    return Math.min(panel.start, maxScroll());
  }

  // 처음 넘은 스냅 지점
  function crossedSnap(from, to) {
    const direction = Math.sign(to - from);
    if (!direction) return null;

    const h = boxHeight();
    const v = viewport();
    let found = null;
    for (let i = 1; i < stack.length; i++) {
      const end = panelTop(stack[i]);
      const at  = direction > 0 ? end - v * (1 - COVER_SNAP) : end - v * COVER_SNAP;
      const crossed = direction > 0 ? from < at && to >= at : from > at && to <= at;
      if (!crossed) continue;
      // 가장 먼저 만난 지점
      if (!found || (direction > 0 ? at < found.at : at > found.at)) {
        found = { at, target: direction > 0 ? end : end - h };
      }
    }
    return found ? found.target : null;
  }

  // 스냅
  let snapping  = false;
  let lastInput = "trackpad";

  function snapTo(target) {
    const y = pagination.scrollTop;
    snapping = true;
    buttonTarget = null;
    if (lastInput === "trackpad") {
      pageWheel.locked = true;
    } else {
      pagination.style.overflowY = "hidden";
      pagination.scrollTop = y;
      requestAnimationFrame(() => requestAnimationFrame(() => { pagination.style.overflowY = ""; }));
    }
    animateTo(pagination, target, Math.min(250 + Math.abs(target - y) * 0.3, 600), () => { snapping = false; });
  }

  // 사용자 스크롤 감시
  let lastBoxY = 0;

  function watchSnap() {
    const y = pagination.scrollTop;
    if (!snapping && (!animations.has(pagination) || wheelGoal.has(pagination))) {
      const stop   = panelStop(lastBoxY, y);
      const target = stop !== null ? stop : crossedSnap(lastBoxY, y);
      if (target !== null) snapTo(target);
    }
    lastBoxY = y;
  }

  // right-panel 멈춤 지점
  function panelStop(from, to) {
    const direction = Math.sign(to - from);
    if (!direction) return null;
    const panels = direction > 0 ? stack : [...stack].reverse();
    for (const panel of panels) {
      const right = panel.el.querySelector(".right-panel");
      if (!right) continue;
      const top = panelTop(panel);
      const crossed = direction > 0 ? from < top - 0.5 && to > top + 0.5 : from > top + 0.5 && to < top - 0.5;
      if (!crossed) continue;
      const max = right.scrollHeight - right.clientHeight;
      if (max > 1 && (direction > 0 ? right.scrollTop < max - 1 : right.scrollTop > 1)) return top;
    }
    return null;
  }

  // 푸터 열기·닫기
  function footerShown() {
    return pageScroller.scrollTop > BLEED + 1;
  }

  function pageMax() {
    return pageScroller.scrollHeight - pageScroller.clientHeight;
  }

  function atPaginationEnd() {
    return pagination.scrollTop >= maxScroll() - 1;
  }

  // 창 위치 BLEED 복원
  let footerOpen = false;

  function showFooter() {
    footerOpen = true;
    animateTo(pageScroller, pageMax(), 450);
  }

  function hideFooter() {
    footerOpen = false;
    animateTo(pageScroller, BLEED, 450);
  }

  // 더 스크롤할 수 있는 요소
  function canScrollInside(target, direction) {
    for (let el = target; el && el !== pagination && el instanceof Element; el = el.parentElement) {
      const max = el.scrollHeight - el.clientHeight;
      if (max > 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) {
        if (direction > 0 ? el.scrollTop < max - 1 : el.scrollTop > 1) return true;
      }
    }
    return false;
  }

  layoutStack();
  pagination.addEventListener("scroll", () => {
    watchSnap();
    updateCoverProgress();
  }, { passive: true });

  // 창 위치 제한
  window.addEventListener("scroll", () => {
    if (animations.has(pageScroller)) return;
    const y = pageScroller.scrollTop;
    if (y < BLEED - 1 || (!footerOpen && y > BLEED + 1)) pageScroller.scrollTop = BLEED;
  }, { passive: true });
  // 화면 크기 변경
  function relayout() {
    sizeBox();
    layoutStack();
    if (!footerShown()) window.scrollTo(0, BLEED);
  }

  window.addEventListener("resize", relayout);
  // 패널 높이 변경
  if (window.ResizeObserver) {
    const observer = new ResizeObserver(layoutStack);
    panelEls.forEach((el) => observer.observe(el));
  }


  // ─────────────────────────────────────────────
  // 5. 데스크톱 배치: right-panel 안 스크롤
  // ─────────────────────────────────────────────

  // 보이는 항목
  function itemPoints(right) {
    const items = [...right.querySelectorAll(".post-item")].filter((li) => li.getClientRects().length > 0);
    return positionsIn(right, items);
  }

  function itemTarget(right, direction) {
    const top = nextPoint(itemPoints(right), right.scrollTop, direction);
    return top === null ? null : { scroller: right, top, points: () => itemPoints(right) };
  }


  // ─────────────────────────────────────────────
  // 6. 휠
  // ─────────────────────────────────────────────
  const pageWheel = {
    time: 0, direction: 0, locked: false,
    lastAbs: 0, peak: 0, declines: 0, rises: 0, inTail: false, valley: 0,
  };

  // 새 스와이프 시작 판단
  function isFreshWheel(now, direction, abs) {
    const w = pageWheel;
    w.rises = abs > w.lastAbs ? w.rises + 1 : 0;

    const fresh = now - w.time > 200
      || direction !== w.direction
      || (w.inTail && w.rises >= 2 && abs >= w.valley + 4 && abs >= w.valley * 1.5);

    if (fresh) {
      w.peak     = abs;
      w.declines = 0;
      w.rises    = 0;
      w.inTail   = false;
    } else {
      w.peak     = Math.max(w.peak, abs);
      w.declines = abs <= w.lastAbs ? w.declines + 1 : 0;
      if (w.inTail) {
        w.valley = Math.min(w.valley, abs);
      } else if (w.declines >= 3 && abs < w.peak * 0.7) {
        w.inTail = true;
        w.valley = abs;
      }
    }

    w.time      = now;
    w.direction = direction;
    w.lastAbs   = abs;
    return fresh;
  }

  function wheelDelta(e) {
    if (e.deltaMode === 1) return e.deltaY * 16;
    if (e.deltaMode === 2) return e.deltaY * viewport();
    return e.deltaY;
  }

  // PC 배치: left-panel 휠
  function rightPanelFirst(target, direction) {
    if (palmQuery.matches || !target.closest || !target.closest(".left-panel")) return null;
    const wrapper = target.closest(".panels-wrapper");
    const panel   = stack.find((p) => p.el === wrapper);
    const right   = wrapper && wrapper.querySelector(".right-panel");
    if (!panel || !right || Math.abs(pagination.scrollTop - panelTop(panel)) >= 1) return null;

    const max = right.scrollHeight - right.clientHeight;
    return (direction > 0 ? right.scrollTop < max - 1 : right.scrollTop > 1) ? right : null;
  }

  // 패널 정착 여부
  function settledPanel(wrapper) {
    const panel = stack.find((p) => p.el === wrapper);
    return !!panel && Math.abs(pagination.scrollTop - panelTop(panel)) < 1;
  }

  // 휠 대상 요소
  function wheelScroller(target, direction) {
    const right = rightPanelFirst(target, direction);
    if (right) return right;
    // 박스 밖 휠
    for (let el = target; el && el !== pagination && el !== document.body && el instanceof Element; el = el.parentElement) {
      // 올라오는 패널 건너뛰기
      if (el.classList.contains("right-panel") && !settledPanel(el.closest(".panels-wrapper"))) continue;
      const max = el.scrollHeight - el.clientHeight;
      if (max > 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)
        && (direction > 0 ? el.scrollTop < max - 1 : el.scrollTop > 1)) return el;
    }
    if (direction > 0) return atPaginationEnd() ? null : pagination;
    return pagination.scrollTop > 0 ? pagination : null;
  }

  // 트랙패드·마우스 휠 이동
  function wheelScrollBy(scroller, delta, smooth = false) {
    const limit = (from, to) => {
      const stop = scroller === pagination ? panelStop(from, to) : null;
      return stop !== null ? stop : to;
    };
    if (!smooth) {
      if (animations.has(scroller)) stopAnimation(scroller);
      scroller.scrollTop = limit(scroller.scrollTop, scroller.scrollTop + delta);
      return;
    }
    const max  = scroller.scrollHeight - scroller.clientHeight;
    const from = wheelGoal.has(scroller) ? wheelGoal.get(scroller) : scroller.scrollTop;
    const goal = limit(from, Math.max(0, Math.min(max, from + delta)));
    animateTo(scroller, goal, 160, () => wheelGoal.delete(scroller));
    wheelGoal.set(scroller, goal);
  }

  // 마우스 휠 판별
  function isMouseWheel(e) {
    if (e.deltaMode !== 0) return true;
    const legacy = e.wheelDeltaY;
    return typeof legacy === "number" && legacy !== 0 && legacy % 120 === 0 && legacy !== -3 * e.deltaY;
  }

  // 마우스 휠
  function handleMouseWheel(e, direction) {
    lastInput = "native";
    if (snapping || animations.has(pageScroller)) {
      e.preventDefault();
      return;
    }

    if (footerShown()) {
      if (direction < 0) {
        e.preventDefault();
        hideFooter();
      }
      return;
    }

    // 직접 처리
    const scroller = wheelScroller(e.target, direction);
    const native   = scroller && scroller === nativeScroller(e.target, direction);
    if (scroller && !native) {
      e.preventDefault();
      wheelScrollBy(scroller, wheelDelta(e), true);
      return;
    }

    // 박스 끝 → 푸터
    if (!scroller && direction > 0) {
      e.preventDefault();
      showFooter();
    }
  }

  // 기본 스크롤 대상
  function nativeScroller(target, direction) {
    for (let el = target; el && el !== pagination && el !== document.body && el instanceof Element; el = el.parentElement) {
      const max = el.scrollHeight - el.clientHeight;
      if (max > 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)
        && (direction > 0 ? el.scrollTop < max - 1 : el.scrollTop > 1)) return el;
    }
    return pagination;
  }

  // 트랙패드
  window.addEventListener("wheel", function (e) {
    // 가로 스크롤·핀치 제외
    if (e.defaultPrevented || e.ctrlKey || e.deltaY === 0 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;

    const direction = Math.sign(e.deltaY);
    const fresh     = isFreshWheel(performance.now(), direction, Math.abs(e.deltaY));
    if (isMouseWheel(e)) {
      handleMouseWheel(e, direction);
      return;
    }

    e.preventDefault();
    lastInput = "trackpad";
    if (fresh) pageWheel.locked = false;

    // 스냅 중 이벤트 버림
    if (snapping || pageWheel.locked || animations.has(pageScroller)) return;

    if (footerShown()) {
      if (direction < 0) {
        pageWheel.locked = true;
        hideFooter();
      } else {
        pageScroller.scrollTop = Math.min(pageMax(), pageScroller.scrollTop + wheelDelta(e));
      }
      return;
    }

    const scroller = wheelScroller(e.target, direction);
    if (scroller) {
      wheelScrollBy(scroller, wheelDelta(e));
      return;
    }

    // 박스 끝 → 푸터
    if (direction > 0 && fresh) {
      pageWheel.locked = true;
      showFooter();
    }
  }, { passive: false });


  // ─────────────────────────────────────────────
  // 7. 터치
  // ─────────────────────────────────────────────
  let touch = null;   // { x, y, decided, blocked, right, lastY, lastTime, velocity }
  let glidingRight = null;

  // left-panel 터치 → right-panel
  function dragRight(t, time) {
    const dy = touch.lastY - t.clientY;
    const dt = Math.max(time - touch.lastTime, 1);
    touch.right.scrollTop += dy;
    touch.velocity = 0.8 * (dy / dt) + 0.2 * touch.velocity;
    touch.lastY    = t.clientY;
    touch.lastTime = time;
  }

  function glideRight(right, velocity) {
    const max = right.scrollHeight - right.clientHeight;
    let pos  = right.scrollTop;
    let last = null;
    glidingRight = right;
    function frame(now) {
      if (last !== null) {
        const dt = now - last;
        pos = Math.max(0, Math.min(max, pos + velocity * dt));
        right.scrollTop = pos;
        velocity *= Math.pow(0.998, dt);
        // 관성 정지 조건
        if (Math.abs(velocity) < 0.02 || pos <= 0 || pos >= max) {
          animations.delete(right);
          glidingRight = null;
          return;
        }
      }
      last = now;
      animations.set(right, requestAnimationFrame(frame));
    }
    animations.set(right, requestAnimationFrame(frame));
  }

  document.addEventListener("touchstart", function (e) {
    lastInput = "native";
    // 관성 중 터치 정지
    if (glidingRight) {
      stopAnimation(glidingRight);
      glidingRight = null;
    }
    touch = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, decided: false, blocked: false, right: null } : null;
  }, { passive: true });

  document.addEventListener("touchmove", function (e) {
    // 스냅 중 터치 무시
    if (snapping || (touch && touch.blocked)) {
      e.preventDefault();
      return;
    }
    if (touch && touch.right && e.touches.length === 1) {
      e.preventDefault();
      dragRight(e.touches[0], e.timeStamp);
      return;
    }
    if (!touch || touch.decided || e.touches.length !== 1) return;

    const t      = e.touches[0];
    const deltaX = t.clientX - touch.x;
    const deltaY = touch.y - t.clientY;
    if (deltaY === 0) return;
    touch.decided = true;
    if (Math.abs(deltaX) > Math.abs(deltaY)) return;

    const direction = Math.sign(deltaY);
    const right = rightPanelFirst(e.target, direction);
    if (right) {
      e.preventDefault();
      Object.assign(touch, { right, lastY: touch.y, lastTime: e.timeStamp, velocity: 0 });
      dragRight(t, e.timeStamp);
      return;
    }

    if (footerShown() ? direction < 0 : direction > 0 && atPaginationEnd() && !canScrollInside(e.target, 1)) {
      e.preventDefault();
      touch.blocked = true;
      if (direction < 0) hideFooter();
      else showFooter();
    }
  }, { passive: false });

  function endTouch(e) {
    if (touch && touch.right) {
      // 관성 조건
      const velocity = e.timeStamp - touch.lastTime < 100 ? touch.velocity : 0;
      if (Math.abs(velocity) > 0.05) glideRight(touch.right, velocity);
    }
    touch = null;
  }

  document.addEventListener("touchend", endTouch, { passive: true });
  document.addEventListener("touchcancel", endTouch, { passive: true });


  // ─────────────────────────────────────────────
  // 8. Load more
  // ─────────────────────────────────────────────
  const LOAD_MORE_COUNT = 8;

  // 목록 끝 판별
  pagination.querySelectorAll(".load-more").forEach((more) => {
    const right  = more.parentElement;
    const list   = right.querySelector(".post-list");
    const bubble = more.querySelector(".load-more-bubble");
    let inView   = false;

    function update() {
      const atEnd = palmQuery.matches ? inView : itemTarget(right, 1) === null;
      more.classList.toggle("is-visible", atEnd);
    }

    if (window.IntersectionObserver) {
      new IntersectionObserver((entries) => {
        entries.forEach((entry) => { inView = entry.isIntersecting; });
        update();
      }, { threshold: 1 }).observe(more);
    } else {
      inView = true;
    }
    right.addEventListener("scroll", update, { passive: true });
    palmQuery.addEventListener("change", update);
    update();

    bubble.addEventListener("click", () => {
      const hidden = [...list.querySelectorAll(".post-item.is-more:not(.is-shown)")];
      hidden.slice(0, LOAD_MORE_COUNT).forEach((li) => li.classList.add("is-shown"));
      if (hidden.length <= LOAD_MORE_COUNT) more.remove();
      else update();
      layoutStack();
    });
  });


  // ─────────────────────────────────────────────
  // 9. 패널 내비게이션 버튼 (홈 전용)
  // ─────────────────────────────────────────────
  function currentPanelIndex() {
    if (footerShown()) return stack.length - 1;
    const bottom = pagination.scrollTop + BLEED + viewport() - 1;
    let index = 0;
    stack.forEach((p, i) => {
      if (panelTop(p) < bottom) index = i;
    });
    return index;
  }

  function resetRightPanels(duration) {
    stack.slice(0, currentPanelIndex() + 1).forEach(({ el }) => {
      const right = el.querySelector(".right-panel");
      if (right && right.scrollTop > 0) animateTo(right, 0, duration);
    });
  }

  // to-the-top
  let buttonTarget = null;

  function buttonScroll(top, duration) {
    buttonTarget = top;
    animateTo(pagination, top, duration, () => { buttonTarget = null; });
  }

  const clickToTop = document.getElementById("click-to-top");
  if (clickToTop) {
    document.addEventListener("click", (e) => {
      if (!e.target.closest || !e.target.closest("#click-to-top")) return;
      e.stopPropagation();
      resetRightPanels(600);
      if (footerShown()) hideFooter();
      buttonScroll(0, Math.min(300 + pagination.scrollTop * 0.1, 900));
    }, { capture: true });
  }

  const nav = document.querySelector(".panel-nav");
  if (nav) {
    const prevButton = nav.querySelector(".panel-nav-prev");
    const nextButton = nav.querySelector(".panel-nav-next");

    function panelStops() {
      return [...new Set(stack.map((p) => Math.round(panelTop(p))))];
    }

    function goTo(top) {
      const distance = Math.abs(top - pagination.scrollTop);
      const duration = Math.min(300 + distance * 0.2, 900);
      buttonScroll(top, duration);
      return duration;
    }

    prevButton.addEventListener("click", () => {
      if (footerShown()) {
        resetRightPanels(450);
        hideFooter();
        return;
      }
      const stop = [...panelStops()].reverse().find((s) => s < pagination.scrollTop - 1);
      if (stop !== undefined) resetRightPanels(goTo(stop));
    });

    nextButton.addEventListener("click", () => {
      if (footerShown()) return;
      const stop = panelStops().find((s) => s > pagination.scrollTop + 1);
      if (stop !== undefined) goTo(stop);
      else showFooter();
    });

    function updateNav() {
      prevButton.disabled = pagination.scrollTop <= 1 && !footerShown();
      nextButton.disabled = footerShown() && pageScroller.scrollTop >= pageMax() - 1;
    }

    // show-window 타이포 로고
    const logo = document.querySelector(".show-window-logo");

    function updateLogo(staggered) {
      if (!logo) return;
      // 기준 위치
      const y = buttonTarget !== null && animations.has(pagination) && !wheelGoal.has(pagination) ? buttonTarget : pagination.scrollTop;
      const inShowWindow = y < boxHeight() - 1 && !footerShown();
      const show = inShowWindow && !nav.classList.contains("is-scrolling");
      logo.classList.toggle("is-staggered", show && staggered === true);
      logo.classList.toggle("is-hidden", !show);
    }

    updateNav();
    updateLogo();
    pagination.addEventListener("scroll", () => { updateNav(); updateLogo(); }, { passive: true });
    window.addEventListener("scroll", () => { updateNav(); updateLogo(); }, { passive: true });

    // 스크롤 중 버튼 감춤
    let idleTimer = null;
    let touching  = false;

    function hideWhileScrolling() {
      buttonTarget = null;
      nav.classList.add("is-scrolling");
      updateLogo();
      clearTimeout(idleTimer);
      if (!touching) {
        idleTimer = setTimeout(() => {
          nav.classList.remove("is-scrolling");
          updateLogo(true);
        }, 1000);
      }
    }

    document.addEventListener("wheel", hideWhileScrolling, { capture: true, passive: true });
    document.addEventListener("touchmove", () => {
      touching = true;
      hideWhileScrolling();
    }, { capture: true, passive: true });

    function endTouchScroll() {
      if (!touching) return;
      touching = false;
      hideWhileScrolling();
    }

    document.addEventListener("touchend", endTouchScroll, { capture: true, passive: true });
    document.addEventListener("touchcancel", endTouchScroll, { capture: true, passive: true });
  }

});
