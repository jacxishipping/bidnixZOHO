import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';
import { get } from '@/lib/api';

type PaymentMethod = 'secured' | 'unsecured';

type RecallItem = {
  campaignNumber: string;
  component: string | null;
  summary: string | null;
  parkIt: boolean;
  parkOutSide: boolean;
};

type DecodedVinResponse = {
  vin: string;
  year: number | null;
  make: string | null;
  model: string | null;
  trim: string | null;
  bodyClass: string | null;
  driveType: string | null;
  fuelType: string | null;
  engineDisplacementL: string | null;
  engineCylinders: string | null;
  engineHp: string | null;
  transmissionStyle: string | null;
  plantCountry: string | null;
  recalls?: {
    recallCount: number;
    hasDoNotDrive: boolean;
    hasParkOutside: boolean;
    recalls: RecallItem[];
  } | null;
};

export interface LotInsightsCardProps {
  vin?: string | null;
  year?: number | null;
  odometer?: string | null;
  damage?: string | null;
  titleCode?: string | null;
  estimatedValue?: number | null;
  canDecodeVin?: boolean;
  onApplyBidAmount?: (amount: number) => void;
}

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

const roundCents = (value: number) => Math.round(value * 100) / 100;

function computeBuyerFee(bidAmount: number, method: PaymentMethod): number {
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

  return method === 'unsecured'
    ? roundCents(securedFee + Math.max(25, amount * 0.02))
    : roundCents(securedFee);
}

function computeVirtualBidFee(bidAmount: number): number {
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

function computeValuation(params: {
  year?: number | null;
  odometer?: string | null;
  damage?: string | null;
  titleCode?: string | null;
  estimatedValue?: number | null;
  shipping: number;
  broker: number;
  method: PaymentMethod;
}) {
  const currentYear = new Date().getFullYear();
  const vehicleYear =
    params.year && params.year > 1960 && params.year <= currentYear + 2
      ? params.year
      : currentYear - 6;
  const ageYears = Math.max(0, currentYear - vehicleYear);
  const cleanRetail =
    params.estimatedValue && params.estimatedValue > 500
      ? Math.round(params.estimatedValue)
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
      computeBuyerFee(mid, params.method) +
      computeVirtualBidFee(mid) +
      (mid > 0 ? 109 : 0) +
      params.shipping +
      params.broker;
    if (landed <= targetBudget) low = mid;
    else high = mid - 1;
  }

  return {
    cleanRetail,
    salvageAcv,
    recommendedMaxBid: Math.floor(low / 50) * 50,
  };
}

export function LotInsightsCard({
  vin,
  year,
  odometer,
  damage,
  titleCode,
  estimatedValue,
  canDecodeVin = true,
  onApplyBidAmount,
}: LotInsightsCardProps) {
  const [bidText, setBidText] = useState(
    String(estimatedValue && estimatedValue > 500 ? Math.round(estimatedValue * 0.4) : 4500),
  );
  const [shippingText, setShippingText] = useState('650');
  const [brokerText, setBrokerText] = useState('250');
  const [method, setMethod] = useState<PaymentMethod>('secured');

  const [vinInput, setVinInput] = useState((vin ?? '').toUpperCase());
  const [decoded, setDecoded] = useState<DecodedVinResponse | null>(null);
  const [decoding, setDecoding] = useState(false);
  const [vinError, setVinError] = useState<string | null>(null);

  const calc = useMemo(() => {
    const bid = Math.max(0, Number.parseFloat(bidText) || 0);
    const shipping = Math.max(0, Number.parseFloat(shippingText) || 0);
    const broker = Math.max(0, Number.parseFloat(brokerText) || 0);
    const buyerFee = computeBuyerFee(bid, method);
    const virtualFee = computeVirtualBidFee(bid);
    const fixedFees = bid > 0 ? 109 : 0;
    const totalLanded = Math.round(bid + buyerFee + virtualFee + fixedFees + shipping + broker);
    const valuation = computeValuation({
      year: decoded?.year ?? year,
      odometer,
      damage,
      titleCode,
      estimatedValue,
      shipping,
      broker,
      method,
    });
    return { bid, buyerFee, virtualFee, fixedFees, shipping, broker, totalLanded, valuation };
  }, [
    bidText,
    shippingText,
    brokerText,
    method,
    decoded?.year,
    year,
    odometer,
    damage,
    titleCode,
    estimatedValue,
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
      const response = await get<DecodedVinResponse>(`/ai/vin/${encodeURIComponent(cleaned)}`);
      setDecoded(response);
    } catch (error) {
      setVinError(error instanceof Error ? error.message : 'Unable to decode VIN right now.');
    } finally {
      setDecoding(false);
    }
  };

  const recalls = decoded?.recalls ?? null;

  return (
    <View style={styles.stack}>
      {/* Valuation & Landed-Cost Card */}
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <View style={styles.titleGroup}>
            <Ionicons name="calculator-outline" size={18} color={Colors.highlightSoft} />
            <Text style={styles.cardTitle}>Landed Cost & Valuation</Text>
          </View>
          <View style={styles.segmentWrap}>
            {(['secured', 'unsecured'] as const).map((item) => (
              <TouchableOpacity
                key={item}
                style={[styles.segmentBtn, method === item && styles.segmentBtnActive]}
                onPress={() => setMethod(item)}
              >
                <Text style={[styles.segmentText, method === item && styles.segmentTextActive]}>
                  {item === 'secured' ? 'Secured' : 'Unsecured'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Valuation Guardrail Bar */}
        <View style={styles.valuationGrid}>
          <View style={styles.valBox}>
            <Text style={styles.valLabel}>Clean Retail</Text>
            <Text style={styles.valValue}>{usd.format(calc.valuation.cleanRetail)}</Text>
          </View>
          <View style={styles.valBox}>
            <Text style={styles.valLabel}>Salvage ACV</Text>
            <Text style={styles.valValue}>{usd.format(calc.valuation.salvageAcv)}</Text>
          </View>
          <View style={[styles.valBox, styles.valBoxAccent]}>
            <Text style={styles.valLabel}>Max Bid</Text>
            <Text style={styles.valValueAccent}>
              {usd.format(calc.valuation.recommendedMaxBid)}
            </Text>
            {calc.valuation.recommendedMaxBid > 0 ? (
              <TouchableOpacity
                onPress={() => {
                  setBidText(String(calc.valuation.recommendedMaxBid));
                  onApplyBidAmount?.(calc.valuation.recommendedMaxBid);
                }}
              >
                <Text style={styles.applyLink}>Apply</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {/* Editable Inputs */}
        <View style={styles.inputRow}>
          <View style={styles.inputCol}>
            <Text style={styles.inputLabel}>Target Bid ($)</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={bidText}
              onChangeText={setBidText}
            />
          </View>
          <View style={styles.inputCol}>
            <Text style={styles.inputLabel}>Shipping ($)</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={shippingText}
              onChangeText={setShippingText}
            />
          </View>
          <View style={styles.inputCol}>
            <Text style={styles.inputLabel}>Broker ($)</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={brokerText}
              onChangeText={setBrokerText}
            />
          </View>
        </View>

        {/* Fee Breakdown */}
        <View style={styles.breakdownBox}>
          <View style={styles.feeRow}>
            <Text style={styles.feeLabel}>Copart Buyer Fee ({method})</Text>
            <Text style={styles.feeValue}>{usd.format(calc.buyerFee)}</Text>
          </View>
          <View style={styles.feeRow}>
            <Text style={styles.feeLabel}>Virtual Bid + Gate/Env/Title ($109)</Text>
            <Text style={styles.feeValue}>{usd.format(calc.virtualFee + calc.fixedFees)}</Text>
          </View>
          <View style={[styles.feeRow, styles.totalRow]}>
            <Text style={styles.totalLabel}>Estimated Landed Cost</Text>
            <Text style={styles.totalValue}>{usd.format(calc.totalLanded)}</Text>
          </View>
        </View>
      </View>

      {/* NHTSA VIN Decoder & Open Safety Recalls */}
      {canDecodeVin ? (
        <View style={styles.card}>
          <View style={styles.titleGroup}>
            <Ionicons name="shield-checkmark-outline" size={18} color={Colors.highlightSoft} />
            <Text style={styles.cardTitle}>NHTSA VIN & Safety Recalls</Text>
          </View>

          <View style={styles.vinRow}>
            <TextInput
              style={[styles.input, styles.vinInput]}
              placeholder="17-character VIN"
              placeholderTextColor={Colors.textMuted}
              autoCapitalize="characters"
              maxLength={17}
              value={vinInput}
              onChangeText={(text) => setVinInput(text.toUpperCase())}
            />
            <TouchableOpacity
              style={styles.decodeBtn}
              onPress={() => void handleDecodeVin()}
              disabled={decoding}
            >
              {decoding ? (
                <ActivityIndicator size="small" color={Colors.textInverse} />
              ) : (
                <Text style={styles.decodeBtnText}>Decode</Text>
              )}
            </TouchableOpacity>
          </View>

          {vinError ? <Text style={styles.errorText}>{vinError}</Text> : null}

          {decoded ? (
            <View style={styles.vinResultBox}>
              <Text style={styles.vinHeadline}>
                {[decoded.year, decoded.make, decoded.model, decoded.trim]
                  .filter(Boolean)
                  .join(' ') || decoded.vin}
              </Text>
              <Text style={styles.vinSubline}>
                {[
                  decoded.bodyClass,
                  decoded.driveType,
                  decoded.engineDisplacementL ? `${decoded.engineDisplacementL}L` : null,
                  decoded.engineCylinders ? `${decoded.engineCylinders}-cyl` : null,
                  decoded.fuelType,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Factory specs decoded'}
              </Text>

              {recalls ? (
                <View style={styles.recallSection}>
                  <View style={styles.recallHeader}>
                    <View style={styles.titleGroup}>
                      <Ionicons
                        name={recalls.recallCount > 0 ? 'warning' : 'checkmark-circle'}
                        size={15}
                        color={recalls.recallCount > 0 ? Colors.warningDark : Colors.successDark}
                      />
                      <Text style={styles.recallTitle}>
                        Open Safety Recalls ({recalls.recallCount})
                      </Text>
                    </View>
                    {recalls.hasDoNotDrive || recalls.hasParkOutside ? (
                      <View style={styles.dangerPill}>
                        <Text style={styles.dangerPillText}>
                          {recalls.hasDoNotDrive ? 'DO NOT DRIVE' : 'PARK OUTSIDE'}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {recalls.recalls.length === 0 ? (
                    <Text style={styles.recallEmpty}>
                      No NHTSA safety recalls reported for this model year.
                    </Text>
                  ) : (
                    recalls.recalls.slice(0, 3).map((item) => (
                      <View key={item.campaignNumber} style={styles.recallCard}>
                        <Text style={styles.recallCampaign}>
                          {item.campaignNumber} · {item.component ?? 'Safety Component'}
                        </Text>
                        {item.summary ? (
                          <Text style={styles.recallSummary} numberOfLines={2}>
                            {item.summary}
                          </Text>
                        ) : null}
                      </View>
                    ))
                  )}
                </View>
              ) : null}
            </View>
          ) : (
            <Text style={styles.helperText}>
              Tap Decode to pull factory build specs & NHTSA open safety recalls (free, cached in
              Redis).
            </Text>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: 12,
  },
  card: {
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    gap: 12,
    ...Shadows.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardTitle: {
    ...Typography.h5,
    color: Colors.slate,
  },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: Colors.cardAlt,
    borderRadius: 8,
    padding: 2,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  segmentBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  segmentBtnActive: {
    backgroundColor: Colors.slate,
  },
  segmentText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  segmentTextActive: {
    color: Colors.white,
  },
  valuationGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  valBox: {
    flex: 1,
    backgroundColor: Colors.surfaceRaised,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    padding: 10,
    gap: 2,
  },
  valBoxAccent: {
    borderColor: 'rgba(212,160,23,0.45)',
    backgroundColor: 'rgba(212,160,23,0.08)',
  },
  valLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
  },
  valValue: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.slate,
  },
  valValueAccent: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.goldDark,
  },
  applyLink: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: '700',
    color: Colors.brandBlue,
    textDecorationLine: 'underline',
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  inputCol: {
    flex: 1,
    gap: 4,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  input: {
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.inputBg,
    paddingHorizontal: 10,
    fontSize: 14,
    fontWeight: '600',
    color: Colors.slate,
  },
  breakdownBox: {
    backgroundColor: Colors.surfaceRaised,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    padding: 12,
    gap: 6,
  },
  feeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  feeLabel: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  feeValue: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.slate,
  },
  totalRow: {
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  totalLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: Colors.slate,
  },
  totalValue: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.goldDark,
  },
  vinRow: {
    flexDirection: 'row',
    gap: 8,
  },
  vinInput: {
    flex: 1,
    letterSpacing: 0.8,
  },
  decodeBtn: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: Colors.slate,
    alignItems: 'center',
    justifyContent: 'center',
  },
  decodeBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.white,
  },
  errorText: {
    fontSize: 12,
    color: Colors.dangerDark,
  },
  helperText: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  vinResultBox: {
    backgroundColor: Colors.surfaceRaised,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    padding: 12,
    gap: 6,
  },
  vinHeadline: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.slate,
  },
  vinSubline: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  recallSection: {
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    gap: 8,
  },
  recallHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  recallTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.slate,
  },
  dangerPill: {
    backgroundColor: Colors.dangerDark,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  dangerPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.white,
  },
  recallEmpty: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  recallCard: {
    backgroundColor: Colors.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 8,
    gap: 2,
  },
  recallCampaign: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.slate,
  },
  recallSummary: {
    fontSize: 11,
    color: Colors.textSecondary,
    lineHeight: 16,
  },
});
