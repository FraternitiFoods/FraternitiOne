"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { addCategory, addSite, editSiteName } from "../actions";
import { Card, Field, controlClass } from "./bits";
import { useRun } from "./use-run";

export function SetupView({ sites, groups, categories }: { sites: { id: string; name: string }[]; groups: string[]; categories: { name: string; groupName: string }[] }) {
  const { run, pending } = useRun();
  const [name, setName] = useState("");
  const [ren, setRen] = useState({ id: sites[0]?.id ?? "", name: "" });
  const [cat, setCat] = useState({ groupName: groups[0] ?? "", afterName: "", name: "" });
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card title="Naya site" note="Site list, forms ke dropdown, ledger, budget aur contracts me turant aa jaata hai.">
        <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => addSite(name), { success: "Site ban gayi." }); if (r.ok) setName(""); }}>
          <Field label="Site ka naam" hint="Max 90 akshar. [ ] : * ? / \ nahi chalte. Pehle se jo naam hai wo dobara nahi."><input required className={controlClass} value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Button type="submit" disabled={pending}>Site banao</Button>
        </form>
      </Card>
      <Card title="Site ka naam badlo" note="Entries site ke saath rehti hain, naam badalne se kuch nahi bigadta.">
        <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => editSiteName(ren.id, ren.name), { success: "Naam badal gaya." }); if (r.ok) setRen({ ...ren, name: "" }); }}>
          <Field label="Site"><select className={controlClass} value={ren.id} onChange={(e) => setRen({ ...ren, id: e.target.value })}>{sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <Field label="Naya naam"><input required className={controlClass} value={ren.name} onChange={(e) => setRen({ ...ren, name: e.target.value })} /></Field>
          <Button type="submit" disabled={pending || !ren.id}>Naam badlo</Button>
        </form>
      </Card>
      <Card title="Nayi budget category" note="Dropdowns, site budget aur Office form ki list me aati hai. Site form (Mistri / Material) me nahi.">
        <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => addCategory(cat), { success: "Category jud gayi." }); if (r.ok) setCat({ ...cat, name: "", afterName: "" }); }}>
          <Field label="Group"><select className={controlClass} value={cat.groupName} onChange={(e) => setCat({ ...cat, groupName: e.target.value, afterName: "" })}>{groups.map((g) => <option key={g}>{g}</option>)}</select></Field>
          <Field label="Kiske baad (optional)"><select className={controlClass} value={cat.afterName} onChange={(e) => setCat({ ...cat, afterName: e.target.value })}><option value="">Aakhir me</option>{categories.filter((c) => c.groupName === cat.groupName).map((c) => <option key={c.name}>{c.name}</option>)}</select></Field>
          <Field label="Category ka naam" hint="1-60 akshar, = + - @ se shuru nahi, pehle se na ho."><input required maxLength={60} className={controlClass} value={cat.name} onChange={(e) => setCat({ ...cat, name: e.target.value })} /></Field>
          <Button type="submit" disabled={pending}>Category jodo</Button>
        </form>
      </Card>
    </div>
  );
}
