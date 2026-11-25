import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import Colors from '@/constants/colors';
import type { CopartAuctionState } from '@/hooks/useCopartWebSocket';

export interface CockpitLaneSummary {
  lotNumber: string;
  vehicleId: string | null;
  label: string;
  yardNumber: string | null;
  laneName: string | null;
  currentBid: number | null;
  myMaxBid: number | null;
}

interface LiveAuctionCockpitProps {
  auctionState: CopartAuctionState;
  selectedRow: CockpitLaneSummary | null;
  laneRows: CockpitLaneSummary[];
  canPlaceBid: boolean;
  onSelectLaneRow: (row: CockpitLaneSummary) => void;
  onQuickBid?: (amount: number) => void;
  onReloadSession: () => void;
}

const formatUsd = (amount: number) => `$${Math.max(0, Math.round(amount)).toLocaleString('en-US')}`;

const getCopartBidIncrement = (currentBid: number) => {
  if (currentBid < 100) return 25;
  if (currentBid < 500) return 25;
  if (currentBid < 2000) return 50;
  if (currentBid < 5000) return 100;
  if (currentBid < 15000) return 100;
  return 250;
};

type DialTone = {
  ring: string;
  glow: string;
  badgeBg: string;
  badgeText: string;
  label: string;
};

function resolveDialTone(state: CopartAuctionState): DialTone {
  const isBonus = state.timeRemaining > 0 && state.timeRemaining <= 5000;
  const normalizedStatus = (state.status || '').toUpperCase();

  if (state.myBidStatus === 'OUTBID') {
    return {
      ring: '#ef4444',
      glow: 'rgba(239, 68, 68, 0.24)',
      badgeBg: 'rgba(239, 68, 68, 0.18)',
      badgeText: '#fca5a5',
      label: 'OUTBID',
    };
  }

  if (state.myBidStatus === 'WINNING') {
    return {
      ring: '#22c55e',
      glow: 'rgba(34, 197, 94, 0.22)',
      badgeBg: 'rgba(34, 197, 94, 0.18)',
      badgeText: '#86efac',
      label: 'HIGH BIDDER',
    };
  }

  if (isBonus || normalizedStatus.includes('BONUS') || normalizedStatus.includes('GOING')) {
    return {
      ring: '#f59e0b',
      glow: 'rgba(245, 158, 11, 0.24)',
      badgeBg: 'rgba(245, 158, 11, 0.18)',
      badgeText: '#fde68a',
      label: 'BONUS TIME',
    };
  }

  if (state.myBidStatus === 'PENDING') {
    return {
      ring: Colors.gold,
      glow: 'rgba(212, 160, 23, 0.22)',
      badgeBg: 'rgba(212, 160, 23, 0.18)',
      badgeText: '#fde047',
      label: 'MAX BID SET',
    };
  }

  return {
    ring: '#0a84ff',
    glow: 'rgba(10, 132, 255, 0.22)',
    badgeBg: 'rgba(10, 132, 255, 0.18)',
    badgeText: '#93c5fd',
    label: normalizedStatus && normalizedStatus !== 'UNKNOWN' ? normalizedStatus : 'LIVE LANE',
  };
}

export function LiveAuctionCockpit({
  auctionState,
  selectedRow,
  laneRows,
  canPlaceBid,
  onSelectLaneRow,
  onQuickBid,
  onReloadSession,
}: LiveAuctionCockpitProps) {
  const [compact, setCompact] = useState(false);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const previousBidStatusRef = useRef(auctionState.myBidStatus);
  const previousBonusRef = useRef(false);

  const tone = useMemo(() => resolveDialTone(auctionState), [auctionState]);
  const liveBid = auctionState.currentBid || selectedRow?.currentBid || 0;
  const activeLot = auctionState.currentLot || selectedRow?.lotNumber || 'Pending';
  const secondsLeft =
    auctionState.timeRemaining > 0 ? Math.ceil(auctionState.timeRemaining / 1000) : null;
  const isBonus = secondsLeft !== null && secondsLeft <= 5;
  const nextIncrement = getCopartBidIncrement(liveBid);
  const nextBidAmount = liveBid > 0 ? liveBid + nextIncrement : 500;

  // Trigger iOS/Android haptic feedback on outbid or bonus-time transitions
  useEffect(() => {
    if (auctionState.myBidStatus === 'OUTBID' && previousBidStatusRef.current !== 'OUTBID') {
      Vibration.vibrate([0, 70, 60, 90]);
    } else if (
      auctionState.myBidStatus === 'WINNING' &&
      previousBidStatusRef.current !== 'WINNING'
    ) {
      Vibration.vibrate(35);
    }
    previousBidStatusRef.current = auctionState.myBidStatus;
  }, [auctionState.myBidStatus]);

  useEffect(() => {
    if (isBonus && !previousBonusRef.current) {
      Vibration.vibrate(40);
    }
    previousBonusRef.current = isBonus;
  }, [isBonus]);

  // Subtle VB3 countdown ring pulse when live/urgent
  useEffect(() => {
    if (auctionState.myBidStatus === 'OUTBID' || isBonus) {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.05, duration: 420, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 420, useNativeDriver: true }),
        ]),
      );
      loop.start();
      return () => loop.stop();
    }

    pulseAnim.setValue(1);
    return undefined;
  }, [auctionState.myBidStatus, isBonus, pulseAnim]);

  const switcherRows = useMemo(() => laneRows.slice(0, 6), [laneRows]);
  const upNextRows = useMemo(() => {
    if (!selectedRow) return laneRows.slice(0, 3);
    const currentIndex = laneRows.findIndex(
      (row) => row.lotNumber && row.lotNumber === selectedRow.lotNumber,
    );
    if (currentIndex < 0) return laneRows.slice(0, 3);
    return laneRows.slice(currentIndex + 1, currentIndex + 4);
  }, [laneRows, selectedRow]);

  return (
    <View style={styles.shell}>
      {/* Quick Lane Switcher Strip */}
      {switcherRows.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.laneSwitcherRow}
        >
          {switcherRows.map((row, idx) => {
            const isCurrent =
              selectedRow &&
              ((row.lotNumber && row.lotNumber === selectedRow.lotNumber) ||
                (row.yardNumber &&
                  row.laneName &&
                  row.yardNumber === selectedRow.yardNumber &&
                  row.laneName === selectedRow.laneName));
            const pillLabel =
              row.yardNumber && row.laneName
                ? `Y${row.yardNumber} · L${row.laneName}`
                : row.lotNumber
                  ? `#${row.lotNumber.slice(-5)}`
                  : `Lane ${idx + 1}`;
            return (
              <TouchableOpacity
                key={`${row.lotNumber}-${row.yardNumber}-${row.laneName}-${idx}`}
                style={[styles.lanePill, isCurrent && styles.lanePillActive]}
                onPress={() => {
                  if (!isCurrent) onSelectLaneRow(row);
                }}
                activeOpacity={0.8}
              >
                <View style={[styles.liveDot, isCurrent && styles.liveDotActive]} />
                <Text style={[styles.lanePillText, isCurrent && styles.lanePillTextActive]}>
                  {pillLabel}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      {/* VB3 Compact or Full Cockpit HUD */}
      {compact ? (
        <View style={styles.compactRow}>
          <View style={[styles.compactStatusDot, { backgroundColor: tone.ring }]} />
          <Text style={styles.compactBid}>{formatUsd(liveBid)}</Text>
          <Text style={styles.compactMeta} numberOfLines={1}>
            Lot #{activeLot} · {secondsLeft !== null ? `${secondsLeft}s` : tone.label}
          </Text>
          <TouchableOpacity style={styles.hudToggleBtn} onPress={() => setCompact(false)}>
            <Ionicons name="chevron-down" size={16} color="#cbd5e1" />
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.cockpitCard}>
          <View style={styles.cockpitTopRow}>
            {/* Iconic VB3 Circular Dial */}
            <Animated.View
              style={[
                styles.dialOuter,
                {
                  borderColor: tone.ring,
                  backgroundColor: tone.glow,
                  transform: [{ scale: pulseAnim }],
                },
              ]}
            >
              <View style={[styles.dialInner, { borderColor: tone.ring }]}>
                <Text style={[styles.dialTimer, { color: tone.badgeText }]}>
                  {secondsLeft !== null ? `${secondsLeft}s` : 'LIVE'}
                </Text>
                <Text style={styles.dialBid} numberOfLines={1} adjustsFontSizeToFit>
                  {formatUsd(liveBid)}
                </Text>
                <Text style={styles.dialCaption}>CURRENT BID</Text>
              </View>
            </Animated.View>

            {/* Right Status & Lot Telemetry */}
            <View style={styles.telemetryCol}>
              <View style={styles.telemetryHeader}>
                <View style={[styles.statusBadge, { backgroundColor: tone.badgeBg }]}>
                  <Text style={[styles.statusBadgeText, { color: tone.badgeText }]}>
                    {tone.label}
                  </Text>
                </View>
                <View style={styles.hudActions}>
                  <TouchableOpacity
                    accessibilityLabel="Reload live session"
                    style={styles.hudToggleBtn}
                    onPress={onReloadSession}
                  >
                    <Ionicons name="refresh" size={14} color="#cbd5e1" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    accessibilityLabel="Collapse HUD"
                    style={styles.hudToggleBtn}
                    onPress={() => setCompact(true)}
                  >
                    <Ionicons name="chevron-up" size={16} color="#cbd5e1" />
                  </TouchableOpacity>
                </View>
              </View>

              <Text style={styles.lotLabel} numberOfLines={1}>
                Lot #{activeLot}
              </Text>
              <Text style={styles.maxBidLabel} numberOfLines={1}>
                Tracked max: {formatUsd(auctionState.myBidAmount || selectedRow?.myMaxBid || 0)}
              </Text>

              {/* Up Next Strip */}
              {upNextRows.length > 0 ? (
                <View style={styles.upNextWrap}>
                  <Text style={styles.upNextTitle}>UP NEXT</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.upNextList}
                  >
                    {upNextRows.map((row, idx) => (
                      <TouchableOpacity
                        key={`next-${row.lotNumber}-${idx}`}
                        style={styles.upNextChip}
                        onPress={() => onSelectLaneRow(row)}
                      >
                        <Text style={styles.upNextText} numberOfLines={1}>
                          #{row.lotNumber.slice(-5)} · {row.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              ) : null}
            </View>
          </View>

          {/* Thumb-Zone Quick Bid Ladder (Copart VB3 style) */}
          {canPlaceBid && selectedRow?.vehicleId && onQuickBid ? (
            <View style={styles.quickBidBar}>
              <TouchableOpacity
                style={[styles.primaryBidBtn, { backgroundColor: tone.ring }]}
                activeOpacity={0.85}
                onPress={() => {
                  Vibration.vibrate(25);
                  onQuickBid(nextBidAmount);
                }}
              >
                <Ionicons name="flash" size={15} color="#ffffff" />
                <Text style={styles.primaryBidText}>BID {formatUsd(nextBidAmount)}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.monsterBidBtn}
                activeOpacity={0.85}
                onPress={() => {
                  Vibration.vibrate(25);
                  onQuickBid(nextBidAmount + 200);
                }}
              >
                <Text style={styles.monsterBidText}>+$200</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.monsterBidBtn}
                activeOpacity={0.85}
                onPress={() => {
                  Vibration.vibrate(25);
                  onQuickBid(nextBidAmount + 500);
                }}
              >
                <Text style={styles.monsterBidText}>+$500</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    backgroundColor: '#0b0f19',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  laneSwitcherRow: {
    gap: 8,
    paddingBottom: 2,
  },
  lanePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#151c2c',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  lanePillActive: {
    backgroundColor: 'rgba(212,160,23,0.18)',
    borderColor: Colors.gold,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#64748b',
  },
  liveDotActive: {
    backgroundColor: '#ef4444',
  },
  lanePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#cbd5e1',
  },
  lanePillTextActive: {
    color: '#fde047',
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  compactStatusDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  compactBid: {
    fontSize: 16,
    fontWeight: '800',
    color: '#ffffff',
    fontVariant: ['tabular-nums'],
  },
  compactMeta: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#94a3b8',
  },
  cockpitCard: {
    gap: 10,
  },
  cockpitTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  dialOuter: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2,
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialInner: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 3,
    backgroundColor: '#0f172a',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  dialTimer: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  dialBid: {
    fontSize: 17,
    fontWeight: '800',
    color: '#ffffff',
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  dialCaption: {
    fontSize: 8,
    fontWeight: '700',
    color: '#94a3b8',
    letterSpacing: 0.5,
    marginTop: 1,
  },
  telemetryCol: {
    flex: 1,
    gap: 4,
    minWidth: 0,
  },
  telemetryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  hudActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  hudToggleBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#1e293b',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lotLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#ffffff',
  },
  maxBidLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#cbd5e1',
  },
  upNextWrap: {
    marginTop: 2,
    gap: 3,
  },
  upNextTitle: {
    fontSize: 9,
    fontWeight: '800',
    color: '#64748b',
    letterSpacing: 0.8,
  },
  upNextList: {
    gap: 6,
  },
  upNextChip: {
    maxWidth: 160,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#151c2c',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  upNextText: {
    fontSize: 11,
    color: '#cbd5e1',
    fontWeight: '600',
  },
  quickBidBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryBidBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 10,
  },
  primaryBidText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: 0.3,
  },
  monsterBidBtn: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#1e293b',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  monsterBidText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#fde047',
  },
});
