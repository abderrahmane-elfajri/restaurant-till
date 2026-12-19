import { createFileRoute } from "@tanstack/react-router";
import { EmptyState } from "@/client/components/EmptyState";
import { GuestShell } from "@/client/components/GuestShell";
import { PageHeader } from "@/client/components/PageHeader";
import { Panel, Section } from "@/client/components/Panel";
import { formatMoney } from "@/lib/money";
import { getPublicMenu } from "@/serverFunctions/public";

// Public (everyapp.config.ts): what is on sale right now.
export const Route = createFileRoute("/p/menu")({
  loader: () => getPublicMenu(),
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `${loaderData.restaurantName} · Menu` : "Menu" }] }),
  component: PublicMenu,
});

function PublicMenu() {
  const { restaurantName, categories, currency } = Route.useLoaderData();
  return (
    <GuestShell>
      <PageHeader title={restaurantName} description="Menu" />
      {categories.length === 0 ? (
        <EmptyState title="Nothing on the menu right now" />
      ) : (
        categories.map((c) => (
          <Section key={c.id} title={c.name}>
            <Panel className="divide-y divide-border">
              {c.items.map((item) => (
                <div key={item.id} data-testid="public-item" className="flex items-baseline justify-between gap-3 px-4 py-3">
                  <span>{item.name}</span>
                  <span className="tabular-nums">{formatMoney(item.priceCents, currency)}</span>
                </div>
              ))}
            </Panel>
          </Section>
        ))
      )}
    </GuestShell>
  );
}
