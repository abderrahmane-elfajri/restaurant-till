import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { EmptyState } from "@/client/components/EmptyState";
import { FormDialog, FormField } from "@/client/components/FormDialog";
import { PageHeader } from "@/client/components/PageHeader";
import { Panel, Section } from "@/client/components/Panel";
import { StaffShell } from "@/client/components/StaffShell";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { useAct } from "@/client/lib/act";
import { useLiveRefresh } from "@/client/lib/live";
import { getFloor, openCounterOrder, openTableOrder } from "@/serverFunctions/orders";

export const Route = createFileRoute("/")({
  loader: () => getFloor(),
  head: () => ({ meta: [{ title: "Floor · Restaurant Till" }] }),
  component: Floor,
});

const STATE_LABEL = { free: "Free", open: "Open", held: "On hold", ready: "Ready" } as const;
const STATE_VARIANT = { free: "outline", open: "info", held: "warning", ready: "success" } as const;

function Floor() {
  const { rooms, counter } = Route.useLoaderData();
  useLiveRefresh();
  const navigate = useNavigate();
  const { act } = useAct();
  const [table, setTable] = useState<{ id: number; name: string; seats: number } | null>(null);
  const [covers, setCovers] = useState("2");
  const [counterOpen, setCounterOpen] = useState(false);
  const [guestName, setGuestName] = useState("");

  const goTo = (orderId: number) =>
    navigate({ to: "/orders/$orderId", params: { orderId: String(orderId) } });

  return (
    <StaffShell>
      <PageHeader
        title="Floor"
        actions={
          <Button
            data-testid="new-counter-order"
            onClick={() => {
              setGuestName("");
              setCounterOpen(true);
            }}
          >
            Counter order
          </Button>
        }
      />

      {rooms.length === 0 ? (
        <EmptyState
          title="No tables yet"
          description="An admin adds rooms and tables in Settings."
        />
      ) : (
        rooms.map((room) => (
          <Section key={room.id} title={room.name}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {room.tables.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  data-testid="table-card"
                  data-table={t.name}
                  data-state={t.state}
                  onClick={() => {
                    if (t.orderId) void goTo(t.orderId);
                    else {
                      setCovers(String(Math.min(2, t.seats)));
                      setTable(t);
                    }
                  }}
                  className="rounded-xl border border-border bg-card p-4 text-left shadow-xs transition-colors hover:bg-muted"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-lg font-semibold">{t.name}</span>
                    <Badge variant={STATE_VARIANT[t.state]}>{STATE_LABEL[t.state]}</Badge>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {t.orderId ? `${t.covers} of ${t.seats} seats` : `${t.seats} seats`}
                  </p>
                </button>
              ))}
            </div>
          </Section>
        ))
      )}

      {counter.length > 0 ? (
        <Section title="Counter and takeaway">
          <Panel className="divide-y divide-border">
            {counter.map((o) => (
              <button
                key={o.id}
                type="button"
                data-testid="counter-order"
                onClick={() => void goTo(o.id)}
                className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-muted"
              >
                <span>{o.guestName ?? `Order #${o.id}`}</span>
                <Badge variant={STATE_VARIANT[o.state]}>{STATE_LABEL[o.state]}</Badge>
              </button>
            ))}
          </Panel>
        </Section>
      ) : null}

      <FormDialog
        open={table !== null}
        onOpenChange={(open) => !open && setTable(null)}
        title={`Open ${table?.name ?? ""}`}
        saveLabel="Open order"
        onSave={async () => {
          if (!table) return;
          const id = await act(() => openTableOrder({ data: { tableId: table.id, covers: Number(covers) } }));
          if (!id) return false;
          await goTo(id.value);
        }}
      >
        <FormField label="Covers" htmlFor="covers">
          <Input id="covers" type="number" min={1} value={covers} onChange={(e) => setCovers(e.target.value)} required />
        </FormField>
      </FormDialog>

      <FormDialog
        open={counterOpen}
        onOpenChange={setCounterOpen}
        title="Counter order"
        saveLabel="Open order"
        onSave={async () => {
          const id = await act(() => openCounterOrder({ data: { guestName } }));
          if (!id) return false;
          await goTo(id.value);
        }}
      >
        <FormField label="Guest name" htmlFor="guest-name">
          <Input id="guest-name" value={guestName} onChange={(e) => setGuestName(e.target.value)} placeholder="Optional" />
        </FormField>
      </FormDialog>
    </StaffShell>
  );
}
