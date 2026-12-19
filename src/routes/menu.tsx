import { createFileRoute } from "@tanstack/react-router";
import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/client/components/EmptyState";
import { FormDialog, FormField } from "@/client/components/FormDialog";
import { PageHeader } from "@/client/components/PageHeader";
import { Choice, Panel, Section } from "@/client/components/Panel";
import { StaffShell } from "@/client/components/StaffShell";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/client/components/ui/select";
import { Switch } from "@/client/components/ui/switch";
import { useAct } from "@/client/lib/act";
import { COURSE_LABEL } from "@/client/lib/labels";
import { formatMoney, formatRate, parseAmount } from "@/lib/money";
import { deleteCategory, deleteItem, getCatalogue, saveCategory, saveItem, setItemAvailable } from "@/serverFunctions/staff";

export const Route = createFileRoute("/menu")({
  loader: () => getCatalogue(),
  head: () => ({ meta: [{ title: "Menu · Restaurant Till" }] }),
  component: MenuPage,
});

type Catalogue = Awaited<ReturnType<typeof getCatalogue>>;
type Item = Catalogue["categories"][number]["items"][number];

function MenuPage() {
  const { categories, admin, currency } = Route.useLoaderData();
  const { act } = useAct();
  const [categoryDialog, setCategoryDialog] = useState<{ id?: number; name: string; sort: number } | null>(null);
  const [itemDialog, setItemDialog] = useState<Partial<Item> | null>(null);

  return (
    <StaffShell>
      <PageHeader
        title="Menu"
        actions={
          admin ? (
            <>
              <Button variant="outline" data-testid="new-category" onClick={() => setCategoryDialog({ name: "", sort: categories.length })}>
                New category
              </Button>
              <Button data-testid="new-item" disabled={categories.length === 0} onClick={() => setItemDialog({})}>
                New item
              </Button>
            </>
          ) : null
        }
      />
      {categories.length === 0 ? (
        <EmptyState title="The menu is empty" description={admin ? "Add a category, then its items." : "An admin adds the menu."} />
      ) : (
        categories.map((category) => (
          <div key={category.id} data-testid="category-section">
            <Section
              title={category.name}
              actions={
                admin ? (
                  <div className="flex gap-1">
                    <Button size="icon-sm" variant="ghost" aria-label={`Rename ${category.name}`} onClick={() => setCategoryDialog(category)}>
                      <Pencil />
                    </Button>
                    <Button size="icon-sm" variant="ghost" aria-label={`Delete ${category.name}`} onClick={() => act(() => deleteCategory({ data: { id: category.id } }))}>
                      <Trash2 />
                    </Button>
                  </div>
                ) : null
              }
            >
              <Panel className="divide-y divide-border">
                {category.items.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-muted-foreground">No items in this category.</p>
                ) : (
                  category.items.map((item) => (
                    <div key={item.id} data-testid="menu-item" className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{item.name}</span>
                          {!item.available ? <Badge variant="warning">Sold out</Badge> : null}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {COURSE_LABEL[item.course]} · {item.station === "bar" ? "Bar" : "Kitchen"} · VAT {formatRate(item.vatBp)}
                        </p>
                      </div>
                      <span className="tabular-nums">{formatMoney(item.priceCents, currency)}</span>
                      {admin ? (
                        <>
                          <Switch
                            data-testid="toggle-available"
                            aria-label={`${item.name} available`}
                            checked={item.available}
                            onCheckedChange={(available) => act(() => setItemAvailable({ data: { id: item.id, available } }))}
                          />
                          <Button size="icon-sm" variant="ghost" data-testid="edit-item" aria-label={`Edit ${item.name}`} onClick={() => setItemDialog(item)}>
                            <Pencil />
                          </Button>
                          <Button size="icon-sm" variant="ghost" data-testid="delete-item" aria-label={`Delete ${item.name}`} onClick={() => act(() => deleteItem({ data: { id: item.id } }))}>
                            <Trash2 />
                          </Button>
                        </>
                      ) : null}
                    </div>
                  ))
                )}
              </Panel>
            </Section>
          </div>
        ))
      )}

      {categoryDialog ? (
        <CategoryDialog
          initial={categoryDialog}
          onClose={() => setCategoryDialog(null)}
          onSave={(value) => act(() => saveCategory({ data: value }))}
        />
      ) : null}
      {itemDialog ? (
        <ItemDialog
          initial={itemDialog}
          categories={categories.map((c) => ({ id: c.id, name: c.name }))}
          onClose={() => setItemDialog(null)}
          onSave={(value) => act(() => saveItem({ data: value }))}
        />
      ) : null}
    </StaffShell>
  );
}

function CategoryDialog({
  initial,
  onClose,
  onSave,
}: {
  initial: { id?: number; name: string; sort: number };
  onClose: () => void;
  onSave: (value: { id?: number; name: string; sort: number }) => Promise<unknown>;
}) {
  const [name, setName] = useState(initial.name);
  const [sort, setSort] = useState(String(initial.sort));
  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={initial.id ? "Edit category" : "New category"}
      saveDisabled={name.trim() === ""}
      onSave={async () => (await onSave({ id: initial.id, name, sort: Number(sort) || 0 })) !== null}
    >
      <FormField label="Name" htmlFor="category-name">
        <Input id="category-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </FormField>
      <FormField label="Sort order" htmlFor="category-sort">
        <Input id="category-sort" type="number" min={0} value={sort} onChange={(e) => setSort(e.target.value)} />
      </FormField>
    </FormDialog>
  );
}

const STATIONS = [
  { value: "kitchen", label: "Kitchen" },
  { value: "bar", label: "Bar" },
] as const;
const COURSES = (Object.keys(COURSE_LABEL) as (keyof typeof COURSE_LABEL)[]).map((value) => ({ value, label: COURSE_LABEL[value] }));

function ItemDialog({
  initial,
  categories,
  onClose,
  onSave,
}: {
  initial: Partial<Item>;
  categories: { id: number; name: string }[];
  onClose: () => void;
  onSave: (value: {
    id?: number;
    name: string;
    categoryId: number;
    priceCents: number;
    vatBp: number;
    station: "kitchen" | "bar";
    course: "starter" | "main" | "dessert" | "drink";
    sort: number;
    available: boolean;
  }) => Promise<unknown>;
}) {
  const [name, setName] = useState(initial.name ?? "");
  const [categoryId, setCategoryId] = useState<string | null>(initial.categoryId ? String(initial.categoryId) : null);
  const [price, setPrice] = useState(initial.priceCents !== undefined ? (initial.priceCents / 100).toFixed(2) : "");
  const [vat, setVat] = useState(initial.vatBp !== undefined ? String(initial.vatBp / 100) : "10");
  const [station, setStation] = useState<"kitchen" | "bar">(initial.station ?? "kitchen");
  const [course, setCourse] = useState<"starter" | "main" | "dessert" | "drink">(initial.course ?? "main");
  const [sort, setSort] = useState(String(initial.sort ?? 0));
  const [available, setAvailable] = useState(initial.available ?? true);
  const priceCents = parseAmount(price);
  const vatBp = Math.round(Number(vat.replace(",", ".")) * 100);
  const valid = name.trim() !== "" && categoryId !== null && priceCents !== null && Number.isFinite(vatBp) && vatBp >= 0 && vatBp <= 10000;
  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={initial.id ? "Edit item" : "New item"}
      saveDisabled={!valid}
      onSave={async () =>
        (await onSave({
          id: initial.id,
          name,
          categoryId: Number(categoryId),
          priceCents: priceCents ?? 0,
          vatBp,
          station,
          course,
          sort: Number(sort) || 0,
          available,
        })) !== null
      }
    >
      <FormField label="Name" htmlFor="item-name">
        <Input id="item-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </FormField>
      <FormField label="Category" htmlFor="item-category">
        <Select value={categoryId} onValueChange={(v) => setCategoryId(String(v))} items={categories.map((c) => ({ value: String(c.id), label: c.name }))}>
          <SelectTrigger id="item-category" data-testid="item-category" className="w-full">
            <SelectValue placeholder="Pick a category" />
          </SelectTrigger>
          <SelectContent>
            {categories.map((c) => (
              <SelectItem key={c.id} value={String(c.id)}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Price" htmlFor="item-price">
          <Input id="item-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" />
        </FormField>
        <FormField label="VAT rate (%)" htmlFor="item-vat">
          <Input id="item-vat" inputMode="decimal" value={vat} onChange={(e) => setVat(e.target.value)} />
        </FormField>
      </div>
      <div className="grid gap-1.5">
        <span className="text-sm font-medium">Station</span>
        <Choice testIdPrefix="station" options={STATIONS} value={station} onChange={setStation} />
      </div>
      <div className="grid gap-1.5">
        <span className="text-sm font-medium">Course</span>
        <Choice testIdPrefix="course" options={COURSES} value={course} onChange={setCourse} />
      </div>
      <div className="grid grid-cols-2 items-end gap-3">
        <FormField label="Sort order" htmlFor="item-sort">
          <Input id="item-sort" type="number" min={0} value={sort} onChange={(e) => setSort(e.target.value)} />
        </FormField>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <Switch checked={available} onCheckedChange={setAvailable} />
          Available
        </label>
      </div>
    </FormDialog>
  );
}
