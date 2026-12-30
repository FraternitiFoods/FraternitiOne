import Link from "next/link";
import { cn } from "cn";
import { GROUP_PATH, type AttGroup } from "@/lib/attendance/groups";

const LABEL: Record<AttGroup, string> = { SITE: "Sites", COMPANY: "Company" };

/** Admin only: site supervisors on one side, office employees on the other. */
export function GroupSwitch({ group }: { group: AttGroup }) {
  return (
    <nav aria-label="Attendance type" className="flex rounded-full bg-muted p-1 text-sm">
      {(["SITE", "COMPANY"] as const).map((g) => (
        <Link key={g} href={GROUP_PATH[g]} aria-current={g === group ? "page" : undefined} className={cn("rounded-full px-4 py-1 transition-colors", g === group ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground")}>
          {LABEL[g]}
        </Link>
      ))}
    </nav>
  );
}
