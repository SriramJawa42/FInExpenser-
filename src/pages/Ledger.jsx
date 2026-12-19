import { useState } from "react";
import GroupList from "../ledger/ui/GroupList";
import GroupView from "../ledger/ui/GroupView";
import { dropGroup, useRegistry } from "../ledger/ui/useLedger";

export default function Ledger() {
  const groups = useRegistry();
  const [id, setId] = useState(null);
  const meta = groups.find((g) => g.id === id);
  if (meta) return <GroupView key={meta.id} meta={meta} onBack={() => setId(null)} onLeave={() => { dropGroup(meta.id); setId(null); }} />;
  return <GroupList groups={groups} onOpen={setId} />;
}
