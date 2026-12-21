import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui/card";
import { CustomerForm } from "../customer-form";

export const metadata: Metadata = { title: "New customer" };

export default function NewCustomerPage() {
  return (
    <div className="max-w-2xl">
      <PageHeader title="New"
        accent="customer" description="Add a customer so you can invoice them." />
      <Card className="p-6">
        <CustomerForm />
      </Card>
    </div>
  );
}
