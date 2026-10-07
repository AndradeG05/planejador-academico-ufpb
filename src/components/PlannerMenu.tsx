import { useRef, type CSSProperties, type KeyboardEvent } from "react";

import "./PlannerMenu.css";

const MENU_ITEMS = [
  { id: "ferramenta", label: "Ferramenta" },
  { id: "como-utilizar", label: "Como utilizar" },
  { id: "contatos", label: "Contatos" },
] as const;

export type PlannerView = (typeof MENU_ITEMS)[number]["id"];

interface Props {
  activeView: PlannerView;
  onChange: (view: PlannerView) => void;
}

export function PlannerMenu({ activeView, onChange }: Props) {
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const activeIndex = MENU_ITEMS.findIndex((item) => item.id === activeView);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number;
    switch (event.key) {
      case "ArrowRight":
        nextIndex = (index + 1) % MENU_ITEMS.length;
        break;
      case "ArrowLeft":
        nextIndex = (index + MENU_ITEMS.length - 1) % MENU_ITEMS.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = MENU_ITEMS.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    onChange(MENU_ITEMS[nextIndex]!.id);
    tabs.current[nextIndex]?.focus();
  };

  return (
    <div
      className="planner-menu"
      role="tablist"
      aria-label="Menu principal"
      aria-orientation="horizontal"
      style={{ "--menu-index": activeIndex } as CSSProperties}
    >
      <span className="planner-menu-indicator" aria-hidden="true" />
      {MENU_ITEMS.map((item, index) => (
        <button
          key={item.id}
          ref={(node) => {
            tabs.current[index] = node;
          }}
          type="button"
          role="tab"
          id={`menu-${item.id}`}
          aria-controls={`painel-${item.id}`}
          aria-selected={activeView === item.id}
          tabIndex={activeView === item.id ? 0 : -1}
          className="planner-menu-tab"
          onClick={() => onChange(item.id)}
          onKeyDown={(event) => handleKeyDown(event, index)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
