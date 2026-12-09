import type { ReactNode } from "react";

type ContainerProps = {
  children: ReactNode;
};

export function Container({ children }: ContainerProps) {
  return (
    <div className="mx-auto w-full px-[clamp(24px,8vw,153px)]">
      {children}
    </div>
  );
}