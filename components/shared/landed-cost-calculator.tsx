'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CarFront,
  Loader2,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { get } from '@/lib/api';

type PaymentMethod = 'secured' | 'unsecured';

type RecallItem = {
  campaignNumber: string;
  component: string | null;
  summary: string | null;
  remedy: string | null;
  parkIt: boolean;
  parkOutSide: boolean;
};

type SafetyRecallsSummary = {
  recallCount: number;
  hasDoNotDrive: boolean;
  hasParkOutside: boolean;
  recalls: RecallItem[];
};

type DecodedVin = {
  vin: string;
  year: number | null;
  make: string | null;
  model: string | null;
  trim: string | null;
  bodyClass: string | null;
  driveType: string | null;
  fuelType: string | null;
  engineCylinders: string | null;
  engineDisplacementL: string | null;
  engineHp: string | null;
  transmissionStyle: string | null;
  plantCountry: string | null;
  recalls?: SafetyRecallsSummary | null;
};

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const roundCents = (value: number) => Math.round(value * 100) / 100;

export function computeBuyerFee(bidAmount: number, paymentMethod: PaymentMethod): number {
  const amount = Math.max(0, Number.isFinite(bidAmount) ? bidAmount : 0);
  let securedFee: number;
  if (amount < 100) securedFee = 1;
  else if (amount < 200) securedFee = 25;
  else if (amount < 300) securedFee = 50;
  else if (amount < 400) securedFee = 75;
  else if (amount < 500) securedFee = 110;
  else if (amount < 600) securedFee = 135;
  else if (amount < 700) securedFee = 150;
  else if (amount < 800) securedFee = 165;
  else if (amount < 900) securedFee = 180;
  else if (amount < 1000) securedFee = 195;
  else if (amount < 1200) securedFee = 230;
  else if (amount < 1300) securedFee = 250;
  else if (amount < 1400) securedFee = 265;
  else if (amount < 1500) securedFee = 280;
  else if (amount < 1600) securedFee = 295;
  else if (amount < 1800) securedFee = 325;
  else if (amount < 2000) securedFee = 355;
  else if (amount < 2400) securedFee = 390;
  else if (amount < 2500) securedFee = 425;
  else if (amount < 3000) securedFee = 460;
  else if (amount < 3500) securedFee = 505;
  else if (amount < 4000) securedFee = 555;
  else if (amount < 4500) securedFee = 600;
  else if (amount < 5000) securedFee = 625;
  else if (amount < 6000) securedFee = 650;
  else if (amount < 7500) securedFee = 675;
  else if (amount < 10000) securedFee = 700;
  else if (amount < 15000) securedFee = 725;
  else securedFee = roundCents(amount * 0.06);

  return paymentMethod === 'unsecured'
    ? roundCents(securedFee + Math.max(25, amount * 0.02))
    : roundCents(securedFee);
}

export function computeVirtualBidFee(bidAmount: number): number {
  const amount = Math.max(0, Number.isFinite(bidAmount) ? bidAmount : 0);
  if (amount < 100) return 0;
  if (amount < 500) return 39;
  if (amount < 1000) return 49;
  if (amount < 1500) return 69;
  if (amount < 2000) return 79;
  if (amount < 4000) return 89;
  if (amount < 6000) return 99;
  if (amount < 8000) return 119;
  return 129;
}

export function computeLocalValuation(params: {
  year?: number | null;
  odometer?: string | null;
  damage?: string | null;
  titleCode?: string | null;
  estimatedRetailValue?: number | null;
  shipping: number;
  broker: number;
  exp: number;
  paymentMethod: PaymentMethod;
}) {
  const currentYear = new Date().getFullYear();
  const vehicleYear =
    params.year && params.year > 1960 && params.year <= currentYear + 2
      ? params.year
      : currentYear - 6;
  const ageYears = Math.max(0, currentYear - vehicleYear);
  const cleanRetail =
    params.estimatedRetailValue && params.estimatedRetailValue > 500
      ? Math.round(params.estimatedRetailValue)
      : Math.max(4500, Math.round(34000 * Math.pow(0.89, ageYears)));

  const digits = (params.odometer ?? '').replace(/[^0-9]/g, '');
  const miles = digits ? Number.parseInt(digits, 10) : null;
  let mileageAdj = 0;
  if (miles !== null && Number.isFinite(miles) && miles < 2_000_000) {
    const expected = Math.max(12000, ageYears * 12500);
    const maxAdj = Math.round(cleanRetail * 0.2);
    mileageAdj = Math.max(-maxAdj, Math.min(maxAdj, -Math.round((miles - expected) * 0.05)));
  }

  const titleNorm = (params.titleCode ?? '').toLowerCase();
  const titleDiscount =
    titleNorm.includes('destruction') || titleNorm.includes('non-repairable')
      ? 0.58
      : titleNorm.includes('salvage') || titleNorm.includes('flood')
        ? 0.36
        : titleNorm.includes('rebuilt')
          ? 0.22
          : titleNorm.includes('clean') || titleNorm.includes('clear')
            ? 0
            : 0.28;

  const damageNorm = (params.damage ?? '').toLowerCase();
  const damageDiscount =
    !damageNorm || damageNorm.includes('minor') || damageNorm.includes('normal wear')
      ? 0.08
      : damageNorm.includes('burn') ||
          damageNorm.includes('fire') ||
          damageNorm.includes('flood') ||
          damageNorm.includes('water') ||
          damageNorm.includes('biohazard')
        ? 0.55
        : damageNorm.includes('rollover') ||
            damageNorm.includes('frame') ||
            damageNorm.includes('all over')
          ? 0.4
          : 0.28;

  const adjustedRetail = Math.max(1500, cleanRetail + mileageAdj);
  const salvageAcv = Math.max(
    0,
    Math.round(adjustedRetail * (1 - Math.min(0.82, titleDiscount + damageDiscount * 0.65))),
  );
  const targetBudget = salvageAcv * 0.82;

  let low = 0;
  let high = Math.max(0, Math.round(targetBudget));
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const landed =
      mid +
      computeBuyerFee(mid, params.paymentMethod) +
      computeVirtualBidFee(mid) +
      (mid > 0 ? 109 : 0) +
      params.shipping +
      params.broker +
      params.exp;
    if (landed <= targetBudget) low = mid;
    else high = mid - 1;
  }

  const recommendedMaxBid = Math.floor(low / 50) * 50;
  return { cleanRetail, salvageAcv, recommendedMaxBid };
}

type LandedCostCalculatorProps = {
  initialBid?: number;
  vin?: string | null;
  year?: number | null;
  odometer?: string | null;
  damage?: string | null;
  titleCode?: string | null;
  estimatedRetailValue?: number | null;
  enableVinDecode?: boolean;
};

export function LandedCostCalculator({
  initialBid = 5000,
  vin,
  year,
  odometer,
  damage,
  titleCode,
  estimatedRetailValue,
  enableVinDecode = true,
}: LandedCostCalculatorProps) {
  const [bidAmount, setBidAmount] = useState<string>(String(initialBid > 0 ? initialBid : 5000));
  const [shipping, setShipping] = useState<string>('650');
  const [brokerFee, setBrokerFee] = useState<string>('250');
  const [exportFee, setExportFee] = useState<string>('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('secured');

  const [vinInput, setVinInput] = useState<string>(vin ?? '');
  const [decodedVin, setDecodedVin] = useState<DecodedVin | null>(null);
  const [decoding, setDecoding] = useState(false);
  const [vinError, setVinError] = useState<string | null>(null);

  const summary = useMemo(() => {
    const bid = Math.max(0, Number.parseFloat(bidAmount) || 0);
    const ship = Math.max(0, Number.parseFloat(shipping) || 0);
    const broker = Math.max(0, Number.parseFloat(brokerFee) || 0);
    const exp = Math.max(0, Number.parseFloat(exportFee) || 0);
    const buyerFee = computeBuyerFee(bid, paymentMethod);
    const virtualBidFee = computeVirtualBidFee(bid);
    const fixedFees = bid > 0 ? 79 + 10 + 20 : 0;
    const copartSubtotal = roundCents(buyerFee + virtualBidFee + fixedFees);
    const total = roundCents(bid + copartSubtotal + ship + broker + exp);
    const valuation = computeLocalValuation({
      year: decodedVin?.year ?? year,
      odometer,
      damage,
      titleCode,
      estimatedRetailValue: estimatedRetailValue ?? (initialBid > 500 ? initialBid : null),
      shipping: ship,
      broker,
      exp,
      paymentMethod,
    });
    return {
      bid,
      buyerFee,
      virtualBidFee,
      fixedFees,
      copartSubtotal,
      ship,
      broker,
      exp,
      total,
      valuation,
    };
  }, [
    bidAmount,
    shipping,
    brokerFee,
    exportFee,
    paymentMethod,
    decodedVin?.year,
    year,
    odometer,
    damage,
    titleCode,
    estimatedRetailValue,
    initialBid,
  ]);

  const handleDecodeVin = async () => {
    const cleaned = vinInput.trim().toUpperCase();
    if (cleaned.length !== 17) {
      setVinError('Enter a valid 17-character VIN.');
      return;
    }
    setDecoding(true);
    setVinError(null);
    try {
      const result = await get<DecodedVin>(`/ai/vin/${encodeURIComponent(cleaned)}`);
      setDecodedVin(result);
    } catch (err) {
      setVinError(err instanceof Error ? err.message : 'Unable to decode VIN.');
    } finally {
      setDecoding(false);
    }
  };

  const recalls = decodedVin?.recalls ?? null;

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card className="space-y-4 p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calculator size={16} className="text-gold" />
            <h2 className="text-base font-semibold">Copart Landed-Cost & Valuation</h2>
          </div>
          <div className="border-border flex gap-1 rounded-lg border p-0.5 text-xs">
            {(['secured', 'unsecured'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPaymentMethod(mode)}
                className={`rounded-md px-2.5 py-1 capitalize transition-colors ${
                  paymentMethod === mode
                    ? 'bg-textPrimary text-white'
                    : 'text-textSecondary hover:text-textPrimary'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        <div className="border-border bg-background/60 grid gap-2.5 rounded-lg border p-3 text-xs sm:grid-cols-3">
          <div>
            <p className="text-textSecondary">Est. Clean Retail</p>
            <p className="text-textPrimary mt-0.5 text-sm font-semibold">
              {usd.format(summary.valuation.cleanRetail)}
            </p>
          </div>
          <div>
            <p className="text-textSecondary">Salvage / Damage ACV</p>
            <p className="text-textPrimary mt-0.5 text-sm font-semibold">
              {usd.format(summary.valuation.salvageAcv)}
            </p>
          </div>
          <div className="flex items-center justify-between gap-2 sm:block">
            <div>
              <p className="text-textSecondary inline-flex items-center gap-1">
                <TrendingUp size={12} className="text-gold" />
                Max Bid Guardrail
              </p>
              <p className="text-gold mt-0.5 text-sm font-semibold">
                {usd.format(summary.valuation.recommendedMaxBid)}
              </p>
            </div>
            {summary.valuation.recommendedMaxBid > 0 ? (
              <button
                type="button"
                onClick={() => setBidAmount(String(summary.valuation.recommendedMaxBid))}
                className="text-gold mt-1 text-[11px] font-medium underline hover:opacity-80"
              >
                Apply bid
              </button>
            ) : null}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-textSecondary space-y-1 text-xs">
            <span>Target Bid (USD)</span>
            <Input
              type="number"
              min={0}
              step={50}
              value={bidAmount}
              onChange={(e) => setBidAmount(e.target.value)}
            />
          </label>
          <label className="text-textSecondary space-y-1 text-xs">
            <span>Shipping Estimate (USD)</span>
            <Input
              type="number"
              min={0}
              step={25}
              value={shipping}
              onChange={(e) => setShipping(e.target.value)}
            />
          </label>
          <label className="text-textSecondary space-y-1 text-xs">
            <span>Broker Fee (USD)</span>
            <Input
              type="number"
              min={0}
              step={25}
              value={brokerFee}
              onChange={(e) => setBrokerFee(e.target.value)}
            />
          </label>
          <label className="text-textSecondary space-y-1 text-xs">
            <span>Export / Documentation (USD)</span>
            <Input
              type="number"
              min={0}
              step={25}
              value={exportFee}
              onChange={(e) => setExportFee(e.target.value)}
            />
          </label>
        </div>

        <div className="border-border bg-background/60 space-y-1.5 rounded-lg border p-3 text-sm">
          <div className="text-textSecondary flex justify-between">
            <span>Copart Buyer Fee ({paymentMethod})</span>
            <span className="text-textPrimary font-medium">{usd.format(summary.buyerFee)}</span>
          </div>
          <div className="text-textSecondary flex justify-between">
            <span>Virtual Bid Fee</span>
            <span className="text-textPrimary font-medium">
              {usd.format(summary.virtualBidFee)}
            </span>
          </div>
          <div className="text-textSecondary flex justify-between">
            <span>Gate ($79) + Env ($10) + Title ($20)</span>
            <span className="text-textPrimary font-medium">{usd.format(summary.fixedFees)}</span>
          </div>
          <div className="border-border text-textPrimary flex justify-between border-t pt-2 font-semibold">
            <span>Estimated Total Landed Cost</span>
            <span className="text-gold">{usd.format(summary.total)}</span>
          </div>
        </div>
      </Card>

      {enableVinDecode ? (
        <Card className="space-y-4 p-5">
          <div className="flex items-center gap-2">
            <CarFront size={16} className="text-gold" />
            <h2 className="text-base font-semibold">NHTSA VIN Decoder & Open Safety Recalls</h2>
          </div>

          <div className="flex gap-2">
            <Input
              placeholder="Enter 17-character VIN"
              maxLength={17}
              value={vinInput}
              onChange={(e) => setVinInput(e.target.value.toUpperCase())}
            />
            <Button type="button" onClick={() => void handleDecodeVin()} disabled={decoding}>
              {decoding ? <Loader2 size={14} className="animate-spin" /> : 'Decode'}
            </Button>
          </div>

          {vinError ? <p className="text-xs text-red-600">{vinError}</p> : null}

          {decodedVin ? (
            <div className="space-y-3">
              <div className="border-border bg-background/60 grid gap-2.5 rounded-lg border p-3 text-xs sm:grid-cols-2">
                <div>
                  <p className="text-textSecondary">Vehicle</p>
                  <p className="text-textPrimary font-semibold">
                    {[decodedVin.year, decodedVin.make, decodedVin.model, decodedVin.trim]
                      .filter(Boolean)
                      .join(' ') || '—'}
                  </p>
                </div>
                <div>
                  <p className="text-textSecondary">Body / Drive</p>
                  <p className="text-textPrimary font-semibold">
                    {[decodedVin.bodyClass, decodedVin.driveType].filter(Boolean).join(' · ') ||
                      '—'}
                  </p>
                </div>
                <div>
                  <p className="text-textSecondary">Engine</p>
                  <p className="text-textPrimary font-semibold">
                    {[
                      decodedVin.engineDisplacementL ? `${decodedVin.engineDisplacementL}L` : null,
                      decodedVin.engineCylinders ? `${decodedVin.engineCylinders}-cyl` : null,
                      decodedVin.engineHp ? `${decodedVin.engineHp} HP` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </p>
                </div>
                <div>
                  <p className="text-textSecondary">Fuel / Transmission</p>
                  <p className="text-textPrimary font-semibold">
                    {[decodedVin.fuelType, decodedVin.transmissionStyle]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-textSecondary">Assembly Country</p>
                  <p className="text-textPrimary font-semibold">{decodedVin.plantCountry ?? '—'}</p>
                </div>
              </div>

              {recalls ? (
                <div className="border-border bg-background/60 space-y-2 rounded-lg border p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-textPrimary inline-flex items-center gap-1.5 font-semibold">
                      <ShieldAlert
                        size={14}
                        className={recalls.recallCount > 0 ? 'text-amber-500' : 'text-emerald-600'}
                      />
                      NHTSA Safety Recalls ({recalls.recallCount})
                    </span>
                    {recalls.hasDoNotDrive || recalls.hasParkOutside ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                        <AlertTriangle size={11} />
                        {recalls.hasDoNotDrive ? 'Do Not Drive' : 'Park Outside'}
                      </span>
                    ) : null}
                  </div>
                  {recalls.recalls.length === 0 ? (
                    <p className="text-textSecondary">
                      No NHTSA safety recalls reported for this model year.
                    </p>
                  ) : (
                    <div className="max-h-40 space-y-2 overflow-y-auto pr-1">
                      {recalls.recalls.slice(0, 4).map((recall) => (
                        <div
                          key={recall.campaignNumber}
                          className="border-border bg-card rounded border p-2"
                        >
                          <p className="text-textPrimary font-semibold">
                            {recall.campaignNumber} · {recall.component ?? 'Safety Component'}
                          </p>
                          {recall.summary ? (
                            <p className="text-textSecondary mt-0.5 line-clamp-2">
                              {recall.summary}
                            </p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          ) : (
            <p className="text-textSecondary text-xs">
              Decode factory build specs and open NHTSA safety recalls directly from free federal
              NHTSA databases (cached in Redis).
            </p>
          )}
        </Card>
      ) : null}
    </div>
  );
}
