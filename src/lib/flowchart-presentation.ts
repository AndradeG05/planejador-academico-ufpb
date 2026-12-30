import type { CSSProperties } from "react";

export type PathRelation = "selected" | "ancestor" | "descendant" | "unrelated" | "none";
export type EdgePathLayer = "background" | "foreground";

export function courseRelationStyle(relation: PathRelation): CSSProperties {
  return relation === "unrelated" ? { filter: "brightness(0.55) saturate(0.5)" } : {};
}

export function edgePathLayer(relation: PathRelation, hasRelatedPath: boolean): EdgePathLayer {
  return hasRelatedPath && (relation === "ancestor" || relation === "descendant")
    ? "foreground"
    : "background";
}
