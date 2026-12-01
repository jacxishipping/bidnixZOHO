import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Public Copart Vehicle Search",
  description:
    "Search live Copart auction inventory by make, model, lot number, VIN, title type, and damage keywords on Bidnix.",
  alternates: {
    canonical: "/vehicle-search",
  },
};

export default function VehicleSearchLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return <>{children}</>;
}
