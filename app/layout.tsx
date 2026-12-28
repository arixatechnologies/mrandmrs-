import type { Metadata } from "next";
import "./styles.css";
import "./checkout-staff.css";
import "./staff-revenue-chart.css";
import "./invoice-bill.css";
import "./checkout-client-profile.css";
import "./checkout-tips.css";
import "./login-salon.css";
import "./appointment-management.css";
import "./appointment-editor-compact.css";
import "./appointment-date-time-picker.css";
import "./staff-directory.css";
import "./settings-overview.css";
import "./shell-branding.css";
import "./manual-attendance.css";
import "./membership-management.css";
import "./premium-theme.css";
export const metadata: Metadata = { title: "Arixa | Salon Operations", description: "Salon billing, appointments and business operations." };
export default function RootLayout({ children }: { children: React.ReactNode }) { return <html lang="en"><body>{children}</body></html>; }
