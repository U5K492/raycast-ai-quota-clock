import { useEffect, useState } from "react";
import { Widget } from "@raycast/api";
import { collectUsageRows, type UsageRawSources } from "../usage";
import { readSources } from "../providers";

type Row = ReturnType<typeof collectUsageRows>[number];

export default function QuotasWidget() {
  const [rows, setRows] = useState<Row[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    readSources()
      .then((raw: UsageRawSources) => {
        if (cancelled) return;
        setRows(collectUsageRows(raw, new Date()));
      })
      .catch(() => {
        if (cancelled) return;
        setRows([]);
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Widget.List layout="rows" isLoading={!ready}>
      {rows.map((row) => (
        <Widget.List.Item
          key={row.id}
          id={row.id}
          title={row.title}
          accessories={[{ text: row.detail }]}
        />
      ))}
    </Widget.List>
  );
}
