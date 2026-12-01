import { SpendSummary } from "@/components/SpendSummary";
import { RecentReceipts } from "@/components/RecentReceipts";
import { PriceMovers } from "@/components/PriceMovers";
import { RestockRadar } from "@/components/RestockRadar";
import { ChevronRight } from "lucide-react";
import Link from "next/link";

export default function HomePage() {
  return (
    <div className="fam-fade-in">
      <div className="hidden lg:flex lg:items-baseline lg:justify-between mb-6">
        <div>
          <h1 className="font-display text-heading-lg text-ink-black">Overview</h1>
          <p className="text-caption text-body-brown mt-0.5">
            Monthly spend, pantry radar, and recent scans
          </p>
        </div>
      </div>

      <div className="space-y-8 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
        <div className="lg:col-span-7 lg:col-start-1 lg:row-start-1 lg:h-full">
          <SpendSummary />
        </div>

        <div className="lg:col-span-5 lg:col-start-8 lg:row-start-1 lg:h-full">
          <RestockRadar />
        </div>

        <div className="lg:col-span-5 lg:col-start-8 lg:row-start-2">
          <PriceMovers />
        </div>

        <div className="lg:col-span-7 lg:col-start-1 lg:row-start-2 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h3 className="fam-eyebrow">Recent Scans</h3>
            <Link
              href="/receipts"
              className="text-micro font-semibold text-link-blue flex items-center space-x-0.5"
            >
              <span>See all</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <RecentReceipts />
        </div>
      </div>
    </div>
  );
}
