"use client";

// The page's motion layer: GSAP ScrollTrigger for every scroll animation and Lenis for smooth
// scrolling (both from the designeer.xyz library list, see README). The page's markup carries only
// data attributes and class names; this file finds them once after hydration.
//   [data-load]      hero parts that fade up on load
//   [data-split]     headings whose letters rise when they scroll into view
//   [data-reveal]    one block that fades up; [data-stagger] fades its children up in turn
//   [data-speed]     parallax, in half-screens per section pass; [data-mouse] follows the pointer
// Under prefers-reduced-motion nothing here runs and the page stands as written.
import { useEffect } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

declare global {
  interface Window {
    __dkMotion?: boolean;
  }
}

export default function Motion() {
  useEffect(() => {
    const root = document.documentElement;
    window.__dkMotion = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      root.classList.add("anim-done");
      return;
    }
    gsap.registerPlugin(ScrollTrigger);

    const lenis = new Lenis({ lerp: 0.12 });
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (t: number) => lenis.raf(t * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    const initialHash = window.location.hash;

    // in-page links glide to their section
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href^="#"]');
      if (!a) return;
      const id = a.getAttribute("href") || "";
      const el = id.length > 1 ? document.querySelector<HTMLElement>(id) : null;
      if (!el) return;
      e.preventDefault();
      if (el.hasAttribute("tabindex")) el.focus({ preventScroll: true });
      lenis.scrollTo(el, { duration: 1.3 });
      history.replaceState(null, "", id);
    };
    document.addEventListener("click", onClick);

    const all = (sel: string, scope: ParentNode = document) => Array.from(scope.querySelectorAll<HTMLElement>(sel));
    const cleanups: (() => void)[] = [];
    const mm = gsap.matchMedia();

    const ctx = gsap.context(() => {
      /* ---------------------------------------------------------- hero: load */
      const hero = document.querySelector<HTMLElement>(".v-hero");
      if (hero) {
        const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
        tl.set(".v-hero__title", { opacity: 1 })
          .fromTo(".v-hero__title .ch", { yPercent: 118 }, { yPercent: 0, duration: 1.15, stagger: 0.022 }, 0.05)
          .fromTo(".v-hero [data-load]", { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: 1, stagger: 0.09 }, 0.5)
          .fromTo(".v-stage__in", { opacity: 0, y: 90 }, { opacity: 1, y: 0, duration: 1.3 }, 0.55)
          .fromTo(
            ".v-hero .v-mascot",
            { scale: 0, rotation: -40 },
            { scale: 1, rotation: 0, duration: 1, ease: "back.out(1.7)", stagger: 0.12 },
            0.85,
          );

        // the app window lies back and stands up as the page scrolls
        gsap.fromTo(
          ".v-stage__tilt",
          { rotateX: 32, scale: 0.86 },
          { rotateX: 0, scale: 1, ease: "none", scrollTrigger: { trigger: ".v-stage", start: "top 96%", end: "top 16%", scrub: 0.5 } },
        );
        gsap.fromTo(
          ".v-stage__phone",
          { y: 150, rotation: 16 },
          { y: -36, rotation: 5, ease: "none", scrollTrigger: { trigger: ".v-stage", start: "top 96%", end: "bottom 45%", scrub: 0.7 } },
        );

        // the characters lean toward the pointer
        const movers = all("[data-mouse]", hero).map((el) => ({
          x: gsap.quickTo(el, "x", { duration: 1, ease: "power3.out" }),
          d: parseFloat(el.dataset.mouse || "1"),
        }));
        const onMove = (e: PointerEvent) => {
          const nx = e.clientX / window.innerWidth - 0.5;
          movers.forEach((m) => m.x(nx * m.d * 70));
        };
        hero.addEventListener("pointermove", onMove);
        cleanups.push(() => hero.removeEventListener("pointermove", onMove));
      }

      /* ---------------------------------------------------------- generic */
      all("[data-speed]").forEach((el) => {
        const s = parseFloat(el.dataset.speed || "0");
        gsap.to(el, {
          y: () => -s * window.innerHeight * 0.5,
          ease: "none",
          scrollTrigger: { trigger: el.closest("section, footer") || el, start: "top bottom", end: "bottom top", scrub: 0.5, invalidateOnRefresh: true },
        });
      });
      all("[data-split]").forEach((el) => {
        gsap.from(all(".ch", el), {
          yPercent: 118,
          duration: 1.05,
          ease: "expo.out",
          stagger: { amount: 0.45 },
          scrollTrigger: { trigger: el, start: "top 92%", once: true },
        });
      });
      all("[data-reveal]").forEach((el) => {
        gsap.from(el, { opacity: 0, y: 44, duration: 1, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 92%", once: true } });
      });
      all("[data-stagger]").forEach((group) => {
        gsap.from(Array.from(group.children), {
          opacity: 0,
          y: 60,
          duration: 1,
          ease: "power3.out",
          stagger: 0.09,
          scrollTrigger: { trigger: group, start: "top 88%", once: true },
        });
      });

      /* ---------------------------------------------------------- the two lines of giant type */
      all(".v-band__row").forEach((row, i) => {
        const left = i % 2 === 0;
        gsap.fromTo(
          row,
          { xPercent: left ? 0 : -30 },
          { xPercent: left ? -30 : 0, ease: "none", scrollTrigger: { trigger: row.parentElement, start: "top bottom", end: "bottom top", scrub: 0.6 } },
        );
      });

      /* ---------------------------------------------------------- OpenUI line, pairing, wordmark */
      gsap.fromTo(".v-pipe__line i", { scaleX: 0 }, { scaleX: 1, ease: "none", scrollTrigger: { trigger: ".v-pipe", start: "top 78%", end: "top 28%", scrub: 0.5 } });
      gsap.fromTo(
        ".v-pair__phone",
        { xPercent: 70, rotation: 22, opacity: 0 },
        { xPercent: 0, rotation: 6, opacity: 1, ease: "none", scrollTrigger: { trigger: ".v-pair", start: "top 88%", end: "top 28%", scrub: 0.6 } },
      );
      gsap.fromTo(
        ".v-pair__desk",
        { xPercent: -16, opacity: 0 },
        { xPercent: 0, opacity: 1, ease: "none", scrollTrigger: { trigger: ".v-pair", start: "top 88%", end: "top 34%", scrub: 0.6 } },
      );
      gsap.fromTo(".v-pair__link", { scaleX: 0 }, { scaleX: 1, ease: "none", scrollTrigger: { trigger: ".v-pair", start: "top 40%", end: "top 18%", scrub: 0.4 } });
      gsap.fromTo(
        ".v-word .ch",
        { yPercent: 105 },
        { yPercent: 0, ease: "none", stagger: 0.08, scrollTrigger: { trigger: ".v-word", start: "top 98%", end: "bottom 100%", scrub: 0.6 } },
      );

      /* ---------------------------------------------------------- nav and progress */
      const nav = document.querySelector(".v-nav");
      ScrollTrigger.create({
        start: 0,
        end: "max",
        onUpdate: (self) => {
          nav?.classList.toggle("is-hidden", self.direction === 1 && self.scroll() > 700);
          nav?.classList.toggle("is-top", self.scroll() < 40);
        },
      });
      gsap.to(".v-progress", { scaleX: 1, ease: "none", scrollTrigger: { start: 0, end: "max", scrub: 0.3 } });
    });

    /* ------------------------------------------------------------ the paragraph that reads itself in */
    // Each word rises out of a blur and carries a short blue highlight, like a reading head. The
    // pictures between the words pop in at their turn, the small balance line draws, and the last
    // words land as a button. One timeline, scrubbed by the scroll, so it also plays backwards.
    const readIn = (scrollTrigger: ScrollTrigger.Vars) => {
      const tl = gsap.timeline({ scrollTrigger, defaults: { ease: "power2.out" } });
      all(".v-what .wd").forEach((el, i) => {
        const t = i * 0.1;
        if (el.matches(".wd--chip, .wd--pill")) {
          const pill = el.matches(".wd--pill");
          tl.fromTo(
            el,
            { opacity: 0, scale: pill ? 0.6 : 0.15, rotation: pill ? 0 : -28 },
            { opacity: 1, scale: 1, rotation: 0, duration: 0.6, ease: "back.out(2.2)" },
            t,
          );
          const line = el.querySelector("[data-draw]");
          if (line) tl.fromTo(line, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.7, ease: "none" }, t + 0.15);
          return;
        }
        const rise = parseFloat(getComputedStyle(el).fontSize) * 0.3;
        tl.fromTo(el, { opacity: 0.13, y: rise, filter: "blur(6px)" }, { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.42 }, t)
          .to(el, { "--hl": 1, duration: 0.1, ease: "none" }, t)
          .to(el, { "--hl": 0, duration: 0.75, ease: "none" }, t + 0.12);
      });
      gsap.from(".v-what__label", { opacity: 0, x: -24, duration: 0.9, ease: "power3.out", scrollTrigger: { trigger: ".v-what", start: "top 72%", once: true } });
      return tl;
    };

    /* ------------------------------------------------------------ pinned scenes: desktop only */
    mm.add("(min-width: 1024px) and (min-height: 620px)", () => {
      readIn({ trigger: ".v-what", start: "top top", end: "+=170%", pin: true, scrub: 0.5 });

      const how = document.querySelector<HTMLElement>(".v-how");
      const steps = all(".v-step");
      const vis = all(".v-vis");
      if (how && steps.length) {
        let cur = 0;
        const show = (i: number) => {
          steps.forEach((s, k) => s.classList.toggle("is-on", k === i));
          vis.forEach((v, k) => v.classList.toggle("is-on", k === i));
        };
        const st = ScrollTrigger.create({
          trigger: how,
          start: "top top",
          end: "+=260%",
          pin: true,
          onUpdate: (self) => {
            const f = Math.min(steps.length - 0.001, self.progress * steps.length);
            const i = Math.floor(f);
            if (i !== cur) {
              cur = i;
              show(i);
            }
            steps.forEach((s, k) => s.style.setProperty("--p", String(k < i ? 1 : k === i ? f - i : 0)));
          },
        });
        const jump = steps.map((s, k) => {
          const fn = () => lenis.scrollTo(st.start + ((st.end - st.start) * (k + 0.35)) / steps.length, { duration: 1 });
          s.addEventListener("click", fn);
          return () => s.removeEventListener("click", fn);
        });
        return () => {
          jump.forEach((off) => off());
          show(0);
          steps.forEach((s) => s.style.removeProperty("--p"));
        };
      }
    });
    mm.add("(max-width: 1023px), (max-height: 619px)", () => {
      readIn({ trigger: ".v-what__p", start: "top 85%", end: "bottom 55%", scrub: 0.5 });
    });

    // a soft light follows the pointer across the dark cards
    const onGlow = (e: PointerEvent) => {
      const card = (e.target as Element | null)?.closest?.<HTMLElement>(".v-card, .v-build");
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    document.addEventListener("pointermove", onGlow, { passive: true });

    ScrollTrigger.sort();
    const refresh = () => ScrollTrigger.refresh();
    // Desktop pinning adds space above the browser's initial fragment position.
    // Re-align that fragment once the fonts and pinned sections have settled.
    let active = true;
    document.fonts.ready.then(() => {
      if (!active) return;
      refresh();
      if (initialHash && initialHash === window.location.hash) {
        document.getElementById(initialHash.slice(1))?.scrollIntoView({ behavior: "instant" });
      }
    });
    window.addEventListener("load", refresh);

    return () => {
      active = false;
      document.removeEventListener("click", onClick);
      document.removeEventListener("pointermove", onGlow);
      window.removeEventListener("load", refresh);
      cleanups.forEach((fn) => fn());
      mm.revert();
      ctx.revert();
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, []);

  return null;
}
