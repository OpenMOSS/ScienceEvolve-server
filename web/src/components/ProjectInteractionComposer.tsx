import type { ComponentProps, ReactNode } from "react";

import "./project-interaction.css";

interface ProjectInteractionComposerProps {
  textarea: ComponentProps<"textarea">;
  action: ReactNode;
}

export function ProjectInteractionComposer({ textarea, action }: ProjectInteractionComposerProps) {
  return (
    <div className="project-interaction-composer">
      <textarea {...textarea} />
      <div className="project-interaction-composer-toolbar">{action}</div>
    </div>
  );
}
