import { createFileRoute } from "@tanstack/react-router";
import qrcode from "qrcode-generator";
import { Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { CopyButton } from "@/client/components/CopyButton";
import { FormField } from "@/client/components/FormDialog";
import { PageHeader } from "@/client/components/PageHeader";
import { Panel, Section } from "@/client/components/Panel";
import { StaffShell } from "@/client/components/StaffShell";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { Switch } from "@/client/components/ui/switch";
import { useAct } from "@/client/lib/act";
import { addRoom, addTable, deleteRoom, deleteTable, getSettingsPage, saveSettings } from "@/serverFunctions/staff";

export const Route = createFileRoute("/settings")({
  loader: () => getSettingsPage(),
  head: () => ({ meta: [{ title: "Settings · Restaurant Till" }] }),
  component: SettingsPage,
});

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function SettingsPage() {
  const { admin, settings, rooms, origin } = Route.useLoaderData();
  const menuUrl = `${origin}/p/menu`;
  const bookingUrl = `${origin}/p/book`;
  const qr = useMemo(() => {
    const code = qrcode(0, "M");
    code.addData(menuUrl);
    code.make();
    return code.createDataURL(6, 2);
  }, [menuUrl]);

  return (
    <StaffShell>
      <PageHeader title="Settings" description={admin ? undefined : "Only an admin can change these."} />
      <Section title="Guest pages">
        <Panel className="flex flex-wrap items-start gap-6 px-4 py-4 text-sm">
          <img data-testid="menu-qr" src={qr} alt="QR code for the menu" className="size-36 rounded-md border border-border" />
          <div className="min-w-0 flex-1 space-y-4">
            <LinkRow label="Menu" url={menuUrl} testId="public-menu-link" />
            <LinkRow label="Booking" url={bookingUrl} testId="public-booking-link" />
          </div>
        </Panel>
      </Section>
      {admin ? <SettingsForm initial={settings} /> : null}
      {admin ? <Rooms rooms={rooms} /> : null}
    </StaffShell>
  );
}

function LinkRow({ label, url, testId }: { label: string; url: string; testId: string }) {
  return (
    <div className="space-y-1">
      <div className="font-medium">{label}</div>
      <div className="flex items-center gap-2">
        <a href={url} target="_blank" rel="noreferrer" data-testid={testId} className="truncate text-primary hover:underline">
          {url}
        </a>
        <CopyButton value={url} successMessage="Link copied" />
      </div>
    </div>
  );
}

type Initial = Awaited<ReturnType<typeof getSettingsPage>>["settings"];

function SettingsForm({ initial }: { initial: Initial }) {
  const { act, busy } = useAct();
  const [form, setForm] = useState({
    restaurantName: initial.restaurantName,
    timeZone: initial.timeZone,
    currency: initial.currency,
    lateMinutes: String(initial.lateMinutes),
    autoConfirm: initial.autoConfirm,
    minParty: String(initial.minParty),
    maxParty: String(initial.maxParty),
    slotMinutes: String(initial.slotMinutes),
    slotCapacity: String(initial.slotCapacity),
    openingHours: initial.openingHours,
    closedDays: initial.closedDays,
  });
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const field = (key: keyof typeof form, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <FormField label={label} htmlFor={`setting-${key}`}>
      <Input id={`setting-${key}`} value={String(form[key])} onChange={set(key)} {...props} />
    </FormField>
  );
  return (
    <form
      className="space-y-8"
      onSubmit={(e) => {
        e.preventDefault();
        void act(
          () =>
            saveSettings({
              data: {
                ...form,
                lateMinutes: Number(form.lateMinutes),
                minParty: Number(form.minParty),
                maxParty: Number(form.maxParty),
                slotMinutes: Number(form.slotMinutes),
                slotCapacity: Number(form.slotCapacity),
              },
            }),
          "Settings saved",
        );
      }}
    >
      <Section title="Restaurant">
        <Panel className="grid gap-4 px-4 py-4 sm:grid-cols-2">
          {field("restaurantName", "Restaurant name")}
          {field("timeZone", "Time zone", { placeholder: "Europe/Paris" })}
          {field("currency", "Currency", { maxLength: 3 })}
          {field("lateMinutes", "Late after (minutes)", { type: "number", min: 0 })}
        </Panel>
      </Section>
      <Section title="Bookings">
        <Panel className="grid gap-4 px-4 py-4 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Switch data-testid="auto-confirm" checked={form.autoConfirm} onCheckedChange={(autoConfirm) => setForm((f) => ({ ...f, autoConfirm }))} />
            Confirm bookings automatically
          </label>
          {field("openingHours", "Opening hours", { placeholder: "12:00-14:30, 19:00-22:30" })}
          {field("slotMinutes", "Slot length (minutes)", { type: "number", min: 5 })}
          {field("slotCapacity", "Covers per slot", { type: "number", min: 1 })}
          <div className="grid grid-cols-2 gap-3">
            {field("minParty", "Smallest party", { type: "number", min: 1 })}
            {field("maxParty", "Largest party", { type: "number", min: 1 })}
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <span className="text-sm font-medium">Closed on</span>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((day, i) => {
                const closed = form.closedDays.includes(i);
                return (
                  <Button
                    key={day}
                    type="button"
                    size="sm"
                    variant={closed ? "default" : "outline"}
                    aria-pressed={closed}
                    onClick={() =>
                      setForm((f) => ({ ...f, closedDays: closed ? f.closedDays.filter((d) => d !== i) : [...f.closedDays, i] }))
                    }
                  >
                    {day}
                  </Button>
                );
              })}
            </div>
          </div>
        </Panel>
      </Section>
      <Button type="submit" data-testid="save-settings" disabled={busy}>
        Save settings
      </Button>
    </form>
  );
}

type RoomList = Awaited<ReturnType<typeof getSettingsPage>>["rooms"];

function Rooms({ rooms }: { rooms: RoomList }) {
  const { act } = useAct();
  const [name, setName] = useState("");
  return (
    <Section title="Rooms and tables">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await act(() => addRoom({ data: { name } }))) setName("");
        }}
      >
        <FormField label="Room name" htmlFor="room-name">
          <Input id="room-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Terrace" />
        </FormField>
        <Button type="submit" variant="outline" data-testid="add-room" disabled={!name.trim()}>
          Add room
        </Button>
      </form>
      <div className="grid gap-4 md:grid-cols-2">
        {rooms.map((room) => (
          <RoomCard key={room.id} room={room} onDeleteRoom={() => act(() => deleteRoom({ data: { id: room.id } }))} onDeleteTable={(id) => act(() => deleteTable({ data: { id } }))} />
        ))}
      </div>
    </Section>
  );
}

function RoomCard({
  room,
  onDeleteRoom,
  onDeleteTable,
}: {
  room: RoomList[number];
  onDeleteRoom: () => void;
  onDeleteTable: (id: number) => void;
}) {
  const { act } = useAct();
  const [name, setName] = useState("");
  const [seats, setSeats] = useState("2");
  return (
    <Panel data-testid="room-card" className="space-y-3 px-4 py-3">
      <div className="flex items-center justify-between">
        <span className="font-semibold">{room.name}</span>
        <Button size="icon-sm" variant="ghost" aria-label={`Delete ${room.name}`} onClick={onDeleteRoom}>
          <Trash2 />
        </Button>
      </div>
      <div className="divide-y divide-border text-sm">
        {room.tables.map((t) => (
          <div key={t.id} data-testid="table-row" className="flex items-center justify-between py-1.5">
            <span>{t.name}</span>
            <span className="flex items-center gap-2 text-muted-foreground">
              {t.seats} seats
              <Button size="icon-xs" variant="ghost" aria-label={`Delete ${t.name}`} onClick={() => onDeleteTable(t.id)}>
                <Trash2 />
              </Button>
            </span>
          </div>
        ))}
      </div>
      <form
        className="flex items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await act(() => addTable({ data: { roomId: room.id, name, seats: Number(seats) } }))) setName("");
        }}
      >
        <FormField label="Table name" htmlFor={`table-name-${room.id}`}>
          <Input id={`table-name-${room.id}`} value={name} onChange={(e) => setName(e.target.value)} />
        </FormField>
        <FormField label="Seats" htmlFor={`table-seats-${room.id}`}>
          <Input id={`table-seats-${room.id}`} type="number" min={1} className="w-20" value={seats} onChange={(e) => setSeats(e.target.value)} />
        </FormField>
        <Button type="submit" variant="outline" data-testid="add-table" disabled={!name.trim()}>
          Add table
        </Button>
      </form>
    </Panel>
  );
}
