import { createFileRoute } from "@tanstack/react-router";
import { BookingRefused, submitBooking } from "@/server/bookings";

// Public (everyapp.config.ts): a guest's booking request. Answers only with
// this request's own status.
export const Route = createFileRoute("/p/book_/submit")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ error: "Send the form as JSON." }, { status: 400 });
        }
        try {
          const { status } = await submitBooking(body);
          return Response.json({ status }, { status: 201 });
        } catch (error) {
          if (error instanceof BookingRefused) {
            return Response.json({ error: error.message }, { status: error.status });
          }
          throw error;
        }
      },
    },
  },
});
