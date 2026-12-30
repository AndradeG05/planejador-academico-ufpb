import { useLayoutEffect, useRef, type RefObject } from "react";
import { gsap } from "gsap";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";

if (typeof window !== "undefined") gsap.registerPlugin(ScrollToPlugin);

type Destination = "planejamento" | "fluxograma" | "painel-ferramenta";

/** Aguarda a troca de etapa antes de medir a nova posição da seção. */
export function usePlanningScroll(ref: RefObject<HTMLElement | null>) {
  const frame = useRef(0);
  const scroll = useRef<gsap.core.Tween | null>(null);

  const cancel = () => {
    cancelAnimationFrame(frame.current);
    scroll.current?.kill();
    scroll.current = null;
  };

  useLayoutEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    reduced.addEventListener("change", cancel);
    return () => {
      reduced.removeEventListener("change", cancel);
      cancel();
    };
  }, []);

  return (destination: Destination) => {
    cancel();
    frame.current = requestAnimationFrame(() => {
      const section = ref.current?.querySelector<HTMLElement>(`#${destination}`);
      if (!section || !section.getClientRects().length) return;
      section.focus({ preventScroll: true });
      const y =
        destination === "painel-ferramenta"
          ? 0
          : Math.max(0, window.scrollY + section.getBoundingClientRect().top - 24);
      const distance = Math.abs(window.scrollY - y);
      if (distance < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        window.scrollTo(0, y);
        return;
      }
      scroll.current = gsap.to(window, {
        scrollTo: { y, autoKill: true },
        duration: Math.min(0.72, 0.3 + distance / 4200),
        ease: "power2.inOut",
        overwrite: "auto",
      });
    });
  };
}
