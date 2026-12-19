import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { EmptyState } from "@/client/components/EmptyState";
import { PageHeader } from "@/client/components/PageHeader";
import { Choice, Panel } from "@/client/components/Panel";
import { StaffShell } from "@/client/components/StaffShell";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { useAct } from "@/client/lib/act";
import { useLiveRefresh } from "@/client/lib/live";
import { COURSE_LABEL, LINE_STATUS, LINE_STATUS_VARIANT } from "@/client/lib/labels";
import { advanceLine, getKitchen } from "@/serverFunctions/orders";

type Station = "kitchen" | "bar";

export const Route = createFileRoute("/kitchen")({
  validateSearch: (search: Record<string, unknown>): { station: Station } => ({
    station: search.station === "bar" ? "bar" : "kitchen",
  }),
  loaderDeps: ({ search }) => ({ station: search.station }),
  loader: ({ deps }) => getKitchen({ data: { station: deps.station } }),
  // The live channel and the clock need the browser.
  ssr: false,
  head: () => ({ meta: [{ title: "Kitchen · Restaurant Till" }] }),
  component: KitchenPage,
});

function useNow(serverNow: string) {
  const [offset] = useState(() => Date.parse(serverNow) - Date.now());
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() + offset), 15_000);
    return () => clearInterval(timer);
  }, [offset]);
  return now;
}

function KitchenPage() {
  const { groups, lateMinutes, now: serverNow } = Route.useLoaderData();
  const { station } = Route.useSearch();
  const navigate = useNavigate({ from: "/kitchen" });
  const connected = useLiveRefresh();
  const now = useNow(serverNow);
  const { act } = useAct();

  return (
    <StaffShell>
      <PageHeader
        title={station === "bar" ? "Bar" : "Kitchen"}
        description={
          <span data-testid="live-status" data-connected={String(connected)} className="inline-flex items-center gap-2">
            <Badge variant={connected ? "success" : "warning"}>{connected ? "Live" : "Reconnecting"}</Badge>
            Late after {lateMinutes} min
          </span>
        }
        actions={
          <Choice
            testIdPrefix="station"
            options={[
              { value: "kitchen", label: "Kitchen" },
              { value: "bar", label: "Bar" },
            ]}
            value={station}
            onChange={(next) => navigate({ search: { station: next } })}
          />
        }
      />
      {groups.length === 0 ? (
        <EmptyState title="No tickets" description="Sent orders appear here." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((group) => (
            <Panel key={group.orderId} data-testid="kitchen-order">
              <div className="flex items-center justify-between border-b border-border px-4 py-2">
                <span className="font-semibold">{group.label}</span>
                <span className="text-xs text-muted-foreground">#{group.orderId}</span>
              </div>
              <div className="divide-y divide-border">
                {group.lines.map((line) => {
                  const minutes = Math.max(0, Math.floor((now - Date.parse(line.sentAt ?? "")) / 60_000));
                  const late = line.status !== "ready" && minutes >= lateMinutes;
                  return (
                    <div
                      key={line.id}
                      data-testid="kitchen-line"
                      data-status={line.status}
                      data-late={String(late)}
                      className={`flex items-start gap-3 px-4 py-3 ${late ? "bg-destructive/10" : ""} ${line.status === "ready" ? "opacity-60" : ""}`}
                    >
                      <span className="text-lg font-semibold tabular-nums">{line.qty}×</span>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">{line.name}</div>
                        {line.note ? <div className="text-sm text-destructive">{line.note}</div> : null}
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span>{COURSE_LABEL[line.course]}</span>
                          <span className={late ? "font-semibold text-destructive" : ""}>{minutes} min</span>
                          <Badge variant={LINE_STATUS_VARIANT[line.status]}>{LINE_STATUS[line.status]}</Badge>
                        </div>
                      </div>
                      {line.status !== "ready" ? (
                        <Button size="sm" variant={line.status === "sent" ? "outline" : "default"} data-testid="advance-line" onClick={() => act(() => advanceLine({ data: { id: line.id } }))}>
                          {line.status === "sent" ? "Start" : "Ready"}
                        </Button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </Panel>
          ))}
        </div>
      )}
    </StaffShell>
  );
}
