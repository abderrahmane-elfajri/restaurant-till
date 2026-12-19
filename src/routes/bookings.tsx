import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { EmptyState } from "@/client/components/EmptyState";
import { FormDialog, FormField } from "@/client/components/FormDialog";
import { TableSelect } from "@/client/components/OrderDialogs";
import { PageHeader } from "@/client/components/PageHeader";
import { Choice, Panel } from "@/client/components/Panel";
import { StaffShell } from "@/client/components/StaffShell";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { useAct } from "@/client/lib/act";
import { decideBooking, getBookings, seatBooking } from "@/serverFunctions/back";

export const Route = createFileRoute("/bookings")({
  validateSearch: (search: Record<string, unknown>): { date?: string } => ({
    date: typeof search.date === "string" ? search.date : undefined,
  }),
  loaderDeps: ({ search }) => ({ date: search.date }),
  loader: ({ deps }) => getBookings({ data: deps }),
  head: () => ({ meta: [{ title: "Bookings · Restaurant Till" }] }),
  component: BookingsPage,
});

const STATUS_LABEL = {
  pending: "Pending",
  confirmed: "Confirmed",
  declined: "Declined",
  cancelled: "Cancelled",
  seated: "Seated",
} as const;
const STATUS_VARIANT = {
  pending: "warning",
  confirmed: "success",
  declined: "destructive",
  cancelled: "outline",
  seated: "info",
} as const;
type Filter = "all" | keyof typeof STATUS_LABEL;

function BookingsPage() {
  const { date, bookings, freeTables } = Route.useLoaderData();
  const navigate = useNavigate();
  const { act } = useAct();
  const [filter, setFilter] = useState<Filter>("all");
  const [seating, setSeating] = useState<{ id: number; name: string; partySize: number } | null>(null);
  const [tableId, setTableId] = useState<string | null>(null);
  const shown = filter === "all" ? bookings : bookings.filter((b) => b.status === filter);
  const covers = bookings.filter((b) => b.status !== "declined" && b.status !== "cancelled").reduce((a, b) => a + b.partySize, 0);

  return (
    <StaffShell>
      <PageHeader title="Bookings" description={`${covers} covers booked`} />
      <div className="flex flex-wrap items-end gap-4">
        <FormField label="Date" htmlFor="bookings-date">
          <Input
            id="bookings-date"
            data-testid="bookings-date"
            type="date"
            value={date}
            onChange={(e) => e.target.value && navigate({ to: "/bookings", search: { date: e.target.value } })}
          />
        </FormField>
        <Choice
          testIdPrefix="status-filter"
          options={[{ value: "all", label: "All" }, ...(Object.keys(STATUS_LABEL) as (keyof typeof STATUS_LABEL)[]).map((value) => ({ value, label: STATUS_LABEL[value] }))]}
          value={filter}
          onChange={setFilter}
        />
      </div>
      {shown.length === 0 ? (
        <EmptyState title="No bookings" description={filter === "all" ? "Bookings for this date appear here." : "None with this status."} kind={filter === "all" ? "no-data" : "filtered"} />
      ) : (
        <Panel className="divide-y divide-border">
          {shown.map((b) => (
            <div key={b.id} data-testid="booking-row" className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="w-14 font-semibold tabular-nums">{b.time}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{b.name}</span>
                  <span className="text-sm text-muted-foreground">{b.partySize} people</span>
                  <Badge data-testid="booking-status" variant={STATUS_VARIANT[b.status]}>
                    {STATUS_LABEL[b.status]}
                  </Badge>
                </div>
                <div className="text-xs text-muted-foreground">
                  {b.phone} · {b.email}
                </div>
                {b.note ? <div className="text-sm">{b.note}</div> : null}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {b.status === "pending" ? (
                  <>
                    <Button size="sm" data-testid="confirm-booking" onClick={() => act(() => decideBooking({ data: { id: b.id, action: "confirm" } }))}>
                      Confirm
                    </Button>
                    <Button size="sm" variant="outline" data-testid="decline-booking" onClick={() => act(() => decideBooking({ data: { id: b.id, action: "decline" } }))}>
                      Decline
                    </Button>
                  </>
                ) : null}
                {b.status === "pending" || b.status === "confirmed" ? (
                  <>
                    <Button size="sm" variant="outline" data-testid="seat-booking" onClick={() => {
                      setTableId(null);
                      setSeating(b);
                    }}>
                      Seat
                    </Button>
                    <Button size="sm" variant="ghost" data-testid="cancel-booking" onClick={() => act(() => decideBooking({ data: { id: b.id, action: "cancel" } }))}>
                      Cancel
                    </Button>
                  </>
                ) : null}
                {b.status === "seated" && b.orderId ? (
                  <Button size="sm" variant="ghost" onClick={() => navigate({ to: "/orders/$orderId", params: { orderId: String(b.orderId) } })}>
                    Order
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </Panel>
      )}
      <FormDialog
        open={seating !== null}
        onOpenChange={(o) => !o && setSeating(null)}
        title={`Seat ${seating?.name ?? ""}`}
        description={seating ? `${seating.partySize} covers` : undefined}
        saveLabel="Seat and open order"
        saveDisabled={!tableId}
        onSave={async () => {
          if (!seating || !tableId) return false;
          const result = await act(() => seatBooking({ data: { id: seating.id, tableId: Number(tableId) } }));
          if (!result) return false;
          await navigate({ to: "/orders/$orderId", params: { orderId: String(result.value) } });
        }}
      >
        {freeTables.length === 0 ? (
          <p className="text-sm text-muted-foreground">No table is free.</p>
        ) : (
          <TableSelect testId="seat-table" tables={freeTables} value={tableId} onChange={setTableId} />
        )}
      </FormDialog>
    </StaffShell>
  );
}
