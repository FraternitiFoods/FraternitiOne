import type { ReactNode } from "react";

/** The company side has its own colour: teal instead of purple, for every shared component below. */
export default function CompanyAttendanceLayout({ children }: { children: ReactNode }) {
  return <div className="[--primary:#0f766e] [--ring:#0f766e73]">{children}</div>;
}
