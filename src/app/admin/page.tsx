import type { Metadata } from "next";
import { Suspense } from "react";
import {
  AdminDashboard,
  AdminDashboardFallback,
} from "./_components/admin-dashboard";

export const metadata: Metadata = {
  title: "Admin | Dancefloor",
  description: "Moderate Dancefloor Tracks across all Creators.",
};

export default function AdminPage() {
  return (
    <Suspense fallback={<AdminDashboardFallback />}>
      <AdminDashboard />
    </Suspense>
  );
}
