import type { ReactNode } from "react";

/** Ganzflächige Meldung für leere Ansichten und Fehler */
export function Message({
  icon,
  title,
  children,
  actions,
}: {
  icon?: ReactNode;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-8 pb-10 text-center">
      {icon && <div className="mb-5 text-muted-foreground [&_svg]:size-10 [&_svg]:stroke-[1.25]">{icon}</div>}
      <h2 className="text-lg font-semibold text-balance">{title}</h2>
      <div className="mt-1.5 max-w-[46ch] text-pretty text-muted-foreground select-text">{children}</div>
      {actions && <div className="mt-6 flex gap-2">{actions}</div>}
    </div>
  );
}
