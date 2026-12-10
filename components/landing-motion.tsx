"use client";

import { useEffect, useRef } from "react";
import type { createVaultScene } from "../lib/landing-vault-scene";

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function LandingMotion() {
  useEffect(() => {
    const page = document.querySelector<HTMLElement>(".product-landing");
    const hero = page?.querySelector<HTMLElement>(".landing-hero");
    const art = hero?.querySelector<HTMLElement>(".landing-hero-art");
    if (!page || !hero || !art) return;
    const motion = window.matchMedia("(prefers-reduced-motion: no-preference)");

    function start() {
      if (!page || !hero || !art || !motion.matches) return;
      const elements = [...page.querySelectorAll<HTMLElement>("[data-landing-reveal]")];
      const observer = new IntersectionObserver((entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue;
          const element = target as HTMLElement;
          if (element.dataset.reveal === "waiting") element.dataset.reveal = "shown";
          observer.unobserve(element);
        }
      }, { threshold: 0.14 });
      for (const element of elements) {
        if (element.getBoundingClientRect().top < window.innerHeight) continue;
        element.dataset.reveal = "waiting";
        observer.observe(element);
      }

      let frame = 0;
      function update() {
        frame = 0;
        if (!page || !hero || !art) return;
        const documentHeight = document.documentElement.scrollHeight - window.innerHeight;
        const scroll = window.scrollY;
        page.style.setProperty("--page-progress", String(clamp(scroll / Math.max(1, documentHeight), 0, 1)));
        const box = hero.getBoundingClientRect();
        if (box.bottom > 0) art.style.setProperty("--hero-scroll", `${clamp(-box.top * .105, 0, 49)}px`);
      }
      function onScroll() {
        if (!frame) frame = requestAnimationFrame(update);
      }
      function onPointer(event: PointerEvent) {
        if (!hero || !art || event.pointerType !== "mouse") return;
        const box = hero.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width - .5;
        const y = (event.clientY - box.top) / box.height - .5;
        art.style.setProperty("--hero-x", `${x * 19}px`);
        art.style.setProperty("--hero-tilt", `${y * -5}deg`);
      }
      function resetPointer() {
        art?.style.removeProperty("--hero-x");
        art?.style.removeProperty("--hero-tilt");
      }
      update();
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", onScroll);
      hero.addEventListener("pointermove", onPointer);
      hero.addEventListener("pointerleave", resetPointer);
      return () => {
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("resize", onScroll);
        hero.removeEventListener("pointermove", onPointer);
        hero.removeEventListener("pointerleave", resetPointer);
        cancelAnimationFrame(frame);
        observer.disconnect();
        for (const element of elements) delete element.dataset.reveal;
        resetPointer();
        art.style.removeProperty("--hero-scroll");
        page.style.removeProperty("--page-progress");
      };
    }

    let cleanup = start();
    const onPreference = () => { cleanup?.(); cleanup = start(); };
    motion.addEventListener("change", onPreference);
    return () => { motion.removeEventListener("change", onPreference); cleanup?.(); };
  }, []);
  return null;
}

export function LandingVaultStory() {
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = stage.current;
    const story = host?.parentElement;
    if (!host || !story) return;
    const chapters = [...story.querySelectorAll<HTMLElement>(".landing-feature")];
    const motion = window.matchMedia("(min-width: 1020px) and (prefers-reduced-motion: no-preference)");
    let clear: (() => void) | undefined;

    function mount() {
      if (!motion.matches || !host || !story) return;
      const element = host, container = story;
      const target = document.createElement("canvas");
      element.append(target);
      let scene: ReturnType<typeof createVaultScene> | undefined;
      let started = false, active = false, stopped = false;
      let frame = 0, lastFrame = 0;
      let marks: number[] = [];
      let current = 0, x = 0, y = 0, pointerX = 0, pointerY = 0;

      function getProgress() {
        const eye = window.scrollY + window.innerHeight * .54;
        for (let i = 0; i < marks.length - 1; i++) {
          if (eye >= marks[i + 1]) continue;
          return i + clamp((eye - marks[i]) / Math.max(1, marks[i + 1] - marks[i]), 0, 1);
        }
        return Math.max(0, marks.length - 1);
      }

      function paint(time: number) {
        frame = 0;
        if (!active || !scene) return;
        const delta = lastFrame === 0 ? .016 : clamp((time - lastFrame) / 1000, .001, .04);
        const progress = getProgress();
        const ease = 1 - Math.exp(-9 * delta);
        lastFrame = time;
        current += (progress - current) * ease;
        x += (pointerX - x) * ease;
        y += (pointerY - y) * ease;
        scene.draw(current, x, y);
        const chapter = String(Math.round(current));
        if (element.dataset.chapter !== chapter) element.dataset.chapter = chapter;
        if (Math.abs(progress - current) + Math.abs(x - pointerX) + Math.abs(y - pointerY) > .002) schedule();
        else lastFrame = 0;
      }

      function schedule() {
        if (active && scene && !frame) frame = requestAnimationFrame(paint);
      }

      function measure() {
        const scroll = window.scrollY;
        marks = chapters.map((section) => {
          const box = section.getBoundingClientRect();
          return scroll + box.top + box.height * .46;
        });
        const { width, height } = element.getBoundingClientRect();
        if (width && height) scene?.resize(width, height);
        schedule();
      }

      async function load() {
        if (started) return;
        started = true;
        try {
          const { createVaultScene } = await import("../lib/landing-vault-scene");
          if (stopped) return;
          scene = createVaultScene(target);
          measure();
          current = getProgress();
          scene.draw(current, 0, 0);
          element.dataset.scene = "ready";
          schedule();
        } catch {
          // The static image remains available if the graphics context cannot be created.
          scene?.dispose();
          scene = undefined;
        }
      }

      const intersection = new IntersectionObserver(([entry]) => {
        active = entry.isIntersecting;
        if (active) {
          if (!scene) void load();
          else schedule();
        }
      }, { rootMargin: "120px" });
      intersection.observe(element);
      const sizes = new ResizeObserver(measure);
      sizes.observe(container);
      sizes.observe(element);
      function onPointer(event: PointerEvent) {
        if (event.pointerType !== "mouse") return;
        const box = element.getBoundingClientRect();
        pointerX = clamp((event.clientX - box.left) / box.width * 2 - 1, -1, 1);
        pointerY = clamp((event.clientY - box.top) / box.height * 2 - 1, -1, 1);
        schedule();
      }
      function leave() { pointerX = 0; pointerY = 0; schedule(); }
      function contextLost() {
        delete element.dataset.scene;
        active = false;
      }
      target.addEventListener("webglcontextlost", contextLost);
      element.addEventListener("pointermove", onPointer);
      element.addEventListener("pointerleave", leave);
      window.addEventListener("scroll", schedule, { passive: true });
      window.addEventListener("resize", measure);

      return () => {
        stopped = true;
        cancelAnimationFrame(frame);
        intersection.disconnect();
        sizes.disconnect();
        target.removeEventListener("webglcontextlost", contextLost);
        element.removeEventListener("pointermove", onPointer);
        element.removeEventListener("pointerleave", leave);
        window.removeEventListener("scroll", schedule);
        window.removeEventListener("resize", measure);
        delete element.dataset.scene;
        delete element.dataset.chapter;
        scene?.dispose();
        target.remove();
      };
    }

    function applyPreference() { clear?.(); clear = mount(); }
    applyPreference();
    motion.addEventListener("change", applyPreference);
    return () => { motion.removeEventListener("change", applyPreference); clear?.(); };
  }, []);

  return <div className="landing-story-stage" ref={stage} aria-hidden="true">
    <div className="landing-stage-fallback" />
  </div>;
}
