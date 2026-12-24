import type { Metadata } from "next";
import "./styles.css";
import "./invoice-bill.css";
import "./checkout-client-profile.css";
export const metadata: Metadata = { title: "Arixa | Salon Operations", description: "Salon billing, appointments and business operations." };
export default function RootLayout({ children }: { children: React.ReactNode }) { return <html lang="en"><body>{children}</body></html>; }
