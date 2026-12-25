import { useEffect, useState } from "react";
import { Widget, getPreferenceValues } from "@raycast/api";
import {
  collectUsageRows,
  isSourceEnabled,
  type QuotaPreferences,
  type UsageRawSources,
} from "../usage";
import { readSources } from "../providers";

type Row = ReturnType<typeof collectUsageRows>[number];

export default function QuotasWidget() {
  const preferences = getPreferenceValues<QuotaPreferences>();
  const [rows, setRows] = useState<Row[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    readSources(preferences)
      .then((raw: UsageRawSources) => {
        if (cancelled) return;
        setRows(collectUsageRows(raw, new Date(), preferences));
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

  const allDisabled =
    !isSourceEnabled(preferences.showClaude) &&
    !isSourceEnabled(preferences.showCodex) &&
    !isSourceEnabled(preferences.showBoundless);

  return (
    <Widget.List layout="rows" isLoading={!ready}>
      {allDisabled && ready ? (
        <Widget.EmptyState
          title="表示するサービスを選択"
          subtitle="ウィジェット設定で変更できます"
        />
      ) : null}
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
