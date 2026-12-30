import { useLayoutEffect, type RefObject } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";

if (typeof window !== "undefined") gsap.registerPlugin(ScrollTrigger, DrawSVGPlugin);

const motionAllowed = "(prefers-reduced-motion: no-preference)";
type Scope = RefObject<HTMLElement | null>;

export function usePanelMotion(ref: Scope, view: string, step: number) {
  useLayoutEffect(() => {
    const panel = ref.current?.querySelector<HTMLElement>(".planner-panel:not([hidden])");
    if (!panel) return;
    const media = gsap.matchMedia();
    media.add(
      motionAllowed,
      () => {
        const toolbar = panel.querySelector(".planner-toolbar");
        const ocean = panel.querySelector(".planner-ocean");
        if (toolbar && ocean) {
          gsap.to(ocean, {
            xPercent: 2.5,
            ease: "none",
            scrollTrigger: { trigger: toolbar, start: 0, end: "bottom top", scrub: true },
          });
        }
        const intro = panel.querySelectorAll(
          ".planner-heading, .planner-progress, .planner-guide > li, .planner-contact-layout",
        );
        if (intro.length) {
          gsap.from(intro, {
            opacity: 0.7,
            y: 10,
            stagger: 0.05,
            duration: 0.36,
            ease: "power2.out",
            clearProps: "transform,opacity",
          });
        }
      },
      panel,
    );
    return () => media.revert();
  }, [ref, view]);

  useLayoutEffect(() => {
    const content = ref.current?.querySelector<HTMLElement>(
      ".planner-panel:not([hidden]) .planning-content",
    );
    if (!content) return;
    const media = gsap.matchMedia();
    media.add(
      motionAllowed,
      () => {
        gsap.from(content.children, {
          opacity: 0.7,
          y: 8,
          duration: 0.28,
          ease: "power2.out",
          clearProps: "transform,opacity",
        });
      },
      content,
    );
    return () => media.revert();
  }, [ref, step, view]);
}

export function useCourseGroupScrollMotion(ref: Scope, enabled: boolean) {
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list || !enabled) return;
    const media = gsap.matchMedia();
    media.add(
      motionAllowed,
      () => {
        for (const group of list.querySelectorAll<HTMLElement>(".course-group")) {
          if (group.getBoundingClientRect().top < window.innerHeight) continue;
          gsap.from(group.children, {
            y: 12,
            opacity: 0.6,
            duration: 0.35,
            ease: "power2.out",
            clearProps: "transform,opacity",
            scrollTrigger: { trigger: group, start: "top bottom", once: true },
          });
        }
        // Os requisitos exibidos mudam a altura da lista ao marcar ou desmarcar.
        const resize = new ResizeObserver(() => ScrollTrigger.refresh());
        resize.observe(list);
        return () => resize.disconnect();
      },
      list,
    );
    return () => media.revert();
  }, [ref, enabled]);
}

export function usePrerequisiteMotion(ref: Scope, activeCode: string | null) {
  useLayoutEffect(() => {
    const chart = ref.current;
    if (!chart || !activeCode) return;
    const media = gsap.matchMedia();
    media.add(
      motionAllowed,
      () => {
        for (const relation of ["ancestor", "descendant"]) {
          const paths = chart.querySelectorAll<SVGPathElement>(
            `path[data-path-relation="${relation}"]`,
          );
          if (!paths.length) continue;
          gsap.fromTo(
            paths,
            {
              drawSVG: relation === "ancestor" ? "72% 100%" : "0% 28%",
            },
            {
              drawSVG: "100%",
              duration: 0.32,
              ease: "power2.out",
              onComplete: () => {
                // Devolve o traço contínuo ao SVG para que o zoom não repita o desenho.
                for (const path of paths) {
                  path.style.removeProperty("stroke-dasharray");
                  path.style.removeProperty("stroke-dashoffset");
                }
              },
            },
          );
        }
      },
      chart,
    );
    return () => media.revert();
  }, [ref, activeCode]);
}
