/** Общий контейнер страниц: одна ширина и одни отступы для шапки, подвала и контента — всё на одной линии. */
export const CONTAINER = "mx-auto w-full max-w-7xl px-6 lg:px-10";

export function Container({
  as: Tag = "div",
  className = "",
  children,
  ...rest
}: { as?: "div" | "main" | "section" | "header" | "footer" | "nav"; className?: string; children: React.ReactNode } & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag className={`${CONTAINER} ${className}`} {...rest}>
      {children}
    </Tag>
  );
}
