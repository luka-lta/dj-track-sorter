import type { ReactNode } from "react";

export function ViewHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="drag-region flex shrink-0 items-center justify-between gap-4 px-6 pt-5 pb-4 [[data-platform=win32]_&]:pr-40">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="truncate text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </header>
  );
}
