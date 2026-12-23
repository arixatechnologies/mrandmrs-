import { Suspense } from "react";
import { PublicBooking } from "@/components/public-booking";
async function Booking({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  return <PublicBooking businessId={businessId}/>;
}
export default function Page(props: { params: Promise<{ businessId: string }> }) {
  return <Suspense fallback={<p>Loading booking page…</p>}><Booking {...props}/></Suspense>;
}
