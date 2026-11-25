import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
  TextInput,
  Alert,
  Keyboard,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';
import MobileHeader from '@/components/MobileHeader';
import EmptyState from '@/components/EmptyState';
import ProgressiveImage from '@/components/ProgressiveImage';
import { get, post, del } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';

type CopartPublicSearchResult = {
  lotNumber: string;
  title: string | null;
  sourceUrl: string | null;
  imageUrl: string | null;
  location: string | null;
  saleInfo: string | null;
  titleType: string | null;
  damage: string | null;
  odometer: string | null;
  estimatedRetailValue: number | null;
  currentBid: number | null;
  aiReview?: {
    confidence: number;
    signals: Array<{
      severity: 'info' | 'warning' | 'high';
      title: string;
    }>;
  };
};

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

export default function SearchScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const isAuthenticated = Boolean(user && token);
  const canManageCopartWatchlist =
    isAuthenticated && ['admin', 'dealer', 'broker'].includes(user?.role ?? '');

  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [results, setResults] = useState<CopartPublicSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filter States
  const [showFilters, setShowFilters] = useState(false);
  const [damageFilter, setDamageFilter] = useState('All');
  const [locationFilter, setLocationFilter] = useState('All');
  const [titleQuickFilter, setTitleQuickFilter] = useState<'all' | 'clean' | 'salvage'>('all');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');

  // Keep track of which lot numbers are currently in user's watchlist
  const [savedLotKeys, setSavedLotKeys] = useState<string[]>([]);
  const fetchWatchlist = useCallback(async () => {
    if (!canManageCopartWatchlist) return;
    try {
      const currentWatchlist = await get<any[]>('/vehicles/watchlist');
      if (Array.isArray(currentWatchlist)) {
        setSavedLotKeys(currentWatchlist.map((item) => `${item.platform}:${item.lotNumber}`));
      }
    } catch (err) {
      console.log('Error fetching watchlist for sync:', err);
    }
  }, [canManageCopartWatchlist]);

  useEffect(() => {
    void fetchWatchlist();
  }, [fetchWatchlist]);

  // Signed-in users search through an authorized Copart account session on the server.
  const handleSearch = async (queryToSearch: string) => {
    const trimmed = queryToSearch.trim();
    if (trimmed.length < 2) {
      Alert.alert('Search query too short', 'Please enter at least 2 characters to search.');
      return;
    }

    Keyboard.dismiss();
    setLoading(true);
    setError(null);
    setActiveQuery(trimmed);

    try {
      const searchPath = isAuthenticated
        ? `/ai/authenticated-copart-search?query=${encodeURIComponent(trimmed)}&limit=48`
        : `/public/vehicles/copart-search?query=${encodeURIComponent(trimmed)}&limit=48`;
      const response = await get<{ results: CopartPublicSearchResult[] }>(searchPath);
      setResults(response?.results ?? []);
      setDamageFilter('All');
      setLocationFilter('All');
      setTitleQuickFilter('all');
      setMinPrice('');
      setMaxPrice('');
    } catch (err: any) {
      setError(err?.message ?? 'Failed to search Copart inventory.');
    } finally {
      setLoading(false);
    }
  };

  const uniqueLocations = useMemo(() => {
    const locations = results.map((r) => r.location).filter((loc): loc is string => Boolean(loc));
    return ['All', ...Array.from(new Set(locations))].sort();
  }, [results]);

  const uniqueDamages = useMemo(() => {
    const damages = results.map((r) => r.damage).filter((dmg): dmg is string => Boolean(dmg));
    return ['All', ...Array.from(new Set(damages))].sort();
  }, [results]);

  const filteredResults = useMemo(() => {
    return results.filter((item) => {
      if (damageFilter !== 'All' && item.damage !== damageFilter) {
        return false;
      }

      if (locationFilter !== 'All' && item.location !== locationFilter) {
        return false;
      }

      if (titleQuickFilter === 'clean') {
        const title = (item.titleType ?? '').toLowerCase();
        if (!title.includes('clean') && !title.includes('clear')) {
          return false;
        }
      } else if (titleQuickFilter === 'salvage') {
        const title = (item.titleType ?? '').toLowerCase();
        if (!title.includes('salvage')) {
          return false;
        }
      }

      if (minPrice.trim() !== '') {
        const minVal = parseFloat(minPrice);
        if (!isNaN(minVal) && (item.estimatedRetailValue ?? 0) < minVal) {
          return false;
        }
      }

      if (maxPrice.trim() !== '') {
        const maxVal = parseFloat(maxPrice);
        if (!isNaN(maxVal) && (item.estimatedRetailValue ?? 0) > maxVal) {
          return false;
        }
      }

      return true;
    });
  }, [results, damageFilter, locationFilter, titleQuickFilter, minPrice, maxPrice]);

  const handleToggleWatchlist = async (result: CopartPublicSearchResult) => {
    if (!isAuthenticated) {
      Alert.alert('Sign in required', 'Please sign in to add lots to your watchlist.');
      return;
    }

    const lotKey = `copart:${result.lotNumber}`;
    const isSaved = savedLotKeys.includes(lotKey);

    if (isSaved) {
      try {
        await del(`/vehicles/watchlist/${result.lotNumber}?platform=copart`);
        setSavedLotKeys((prev) => prev.filter((k) => k !== lotKey));
      } catch (err: any) {
        Alert.alert('Unable to remove lot', err?.message ?? 'Error removing vehicle.');
      }
    } else {
      try {
        await post('/vehicles/watchlist', {
          lotNumber: result.lotNumber,
          platform: 'copart',
          sourceUrl: result.sourceUrl,
          location: result.location,
          titleCode: result.titleType,
          damage: result.damage,
          odometer: result.odometer,
          estimatedValue: result.estimatedRetailValue,
          imageUrl: result.imageUrl,
          imageUrls: result.imageUrl ? [result.imageUrl] : [],
          saleTitle: result.title,
        });
        setSavedLotKeys((prev) => [...prev, lotKey]);
      } catch (err: any) {
        Alert.alert('Unable to save lot', err?.message ?? 'Error saving vehicle.');
      }
    }
  };

  const renderItem = ({ item }: { item: CopartPublicSearchResult }) => {
    const lotKey = `copart:${item.lotNumber}`;
    const isSaved = savedLotKeys.includes(lotKey);
    const vehicleName = item.title || `Lot ${item.lotNumber}`;
    const highestAiSeverity = item.aiReview?.signals.some((signal) => signal.severity === 'high')
      ? 'high'
      : item.aiReview?.signals.some((signal) => signal.severity === 'warning')
        ? 'warning'
        : null;

    return (
      <TouchableOpacity
        style={styles.listItem}
        activeOpacity={0.7}
        onPress={() => router.push(`/lot/${item.lotNumber}`)}
      >
        <ProgressiveImage
          uri={item.imageUrl}
          style={styles.listImage}
          placeholderLabel="No photo"
        />

        <View style={styles.listContent}>
          <View style={styles.listTopRow}>
            <Text style={styles.listVehicleName} numberOfLines={1}>
              {vehicleName}
            </Text>
            {canManageCopartWatchlist ? (
              <TouchableOpacity
                style={[styles.listHeartBtn, isSaved && styles.listHeartBtnActive]}
                onPress={(event) => {
                  event.stopPropagation();
                  void handleToggleWatchlist(item);
                }}
                activeOpacity={0.6}
              >
                <Ionicons
                  name={isSaved ? 'heart' : 'heart-outline'}
                  size={16}
                  color={isSaved ? Colors.white : Colors.textSecondary}
                />
              </TouchableOpacity>
            ) : null}
          </View>

          <View style={styles.listMetaRow}>
            <Text style={styles.listLotNumber}>Lot {item.lotNumber}</Text>
            <Text style={styles.listLocation} numberOfLines={1}>
              {item.location || 'Unknown Yard'}
            </Text>
          </View>

          <View style={styles.listSpecsRow}>
            {item.odometer ? (
              <View style={styles.listSpecBadge}>
                <Ionicons name="speedometer-outline" size={11} color={Colors.textSecondary} />
                <Text style={styles.listSpecText} numberOfLines={1}>
                  {item.odometer}
                </Text>
              </View>
            ) : null}

            {item.damage ? (
              <View style={[styles.listSpecBadge, styles.listDamageBadge]}>
                <Ionicons name="alert-circle-outline" size={11} color={Colors.danger} />
                <Text style={[styles.listSpecText, styles.listDamageText]} numberOfLines={1}>
                  {item.damage}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.listFooterRow}>
            <Text style={styles.listPrice}>
              {item.estimatedRetailValue ? usd.format(item.estimatedRetailValue) : 'Value Pending'}
            </Text>

            {item.saleInfo ? (
              <Text style={styles.listSaleInfo} numberOfLines={1}>
                {item.saleInfo}
              </Text>
            ) : null}
          </View>

          {item.aiReview ? (
            <View
              style={[
                styles.aiSummary,
                highestAiSeverity === 'high'
                  ? styles.aiSummaryHigh
                  : highestAiSeverity === 'warning'
                    ? styles.aiSummaryWarning
                    : styles.aiSummaryReady,
              ]}
            >
              <Ionicons
                name="sparkles-outline"
                size={12}
                color={
                  highestAiSeverity === 'high'
                    ? Colors.danger
                    : highestAiSeverity === 'warning'
                      ? Colors.highlightSoft
                      : Colors.success
                }
              />
              <Text style={styles.aiSummaryText} numberOfLines={1}>
                AI: {item.aiReview.confidence}% confidence
                {item.aiReview.signals[0] ? ` · ${item.aiReview.signals[0].title}` : ''}
              </Text>
            </View>
          ) : null}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <MobileHeader
        title="Copart Search"
        subtitle={
          isAuthenticated
            ? 'Search live Copart inventory through your authorized auction account session.'
            : 'Search public Copart inventory and save lots to your watchlist.'
        }
        backLabel="Home"
        onBackPress={() => router.back()}
      />

      {/* Search Input Bar */}
      <View style={styles.searchBarContainer}>
        <View style={styles.searchBar}>
          <Ionicons
            name="search"
            size={20}
            color={Colors.textSecondary}
            style={styles.searchIcon}
          />
          <TextInput
            style={styles.input}
            placeholder="Search make, model, year, VIN..."
            placeholderTextColor={Colors.textMuted}
            value={searchInput}
            onChangeText={setSearchInput}
            onSubmitEditing={() => handleSearch(searchInput)}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
          {searchInput.length > 0 ? (
            <TouchableOpacity onPress={() => setSearchInput('')} style={styles.clearIcon}>
              <Ionicons name="close-circle" size={18} color={Colors.textSecondary} />
            </TouchableOpacity>
          ) : null}
        </View>
        <TouchableOpacity
          style={styles.searchButton}
          onPress={() => handleSearch(searchInput)}
          activeOpacity={0.8}
        >
          <Text style={styles.searchButtonText}>Search</Text>
        </TouchableOpacity>
      </View>

      {/* Copart-Style 1-Tap Quick Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.quickChipsRow}
        style={styles.quickChipsScroll}
      >
        {results.length === 0 ? (
          ['Toyota Camry', 'Honda Accord', 'Ford F-150', 'BMW X5', 'Lexus RX', 'Tesla Model 3'].map(
            (preset) => (
              <TouchableOpacity
                key={preset}
                style={styles.quickChip}
                onPress={() => {
                  setSearchInput(preset);
                  void handleSearch(preset);
                }}
              >
                <Ionicons name="sparkles-outline" size={12} color={Colors.highlightSoft} />
                <Text style={styles.quickChipText}>{preset}</Text>
              </TouchableOpacity>
            ),
          )
        ) : (
          <>
            {(
              [
                { key: 'all', label: 'All Titles' },
                { key: 'clean', label: 'Clean Title' },
                { key: 'salvage', label: 'Salvage' },
              ] as const
            ).map((chip) => (
              <TouchableOpacity
                key={chip.key}
                style={[styles.quickChip, titleQuickFilter === chip.key && styles.quickChipActive]}
                onPress={() => setTitleQuickFilter(chip.key)}
              >
                <Text
                  style={[
                    styles.quickChipText,
                    titleQuickFilter === chip.key && styles.quickChipTextActive,
                  ]}
                >
                  {chip.label}
                </Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={[styles.quickChip, maxPrice === '15000' && styles.quickChipActive]}
              onPress={() => setMaxPrice((current) => (current === '15000' ? '' : '15000'))}
            >
              <Text
                style={[styles.quickChipText, maxPrice === '15000' && styles.quickChipTextActive]}
              >
                Under $15K
              </Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>

      {/* Filter Bar Button */}
      {results.length > 0 && !loading && (
        <View style={styles.filtersHeaderContainer}>
          <TouchableOpacity
            style={[styles.filtersToggleButton, showFilters && styles.filtersToggleButtonActive]}
            onPress={() => setShowFilters(!showFilters)}
            activeOpacity={0.7}
          >
            <Ionicons
              name={showFilters ? 'funnel' : 'funnel-outline'}
              size={16}
              color={showFilters ? Colors.white : Colors.highlightSoft}
            />
            <Text style={[styles.filtersToggleText, showFilters && styles.filtersToggleTextActive]}>
              {showFilters ? 'Hide Search Filters' : 'Refine / Filter Results'}
            </Text>
            <Ionicons
              name={showFilters ? 'chevron-up' : 'chevron-down'}
              size={14}
              color={showFilters ? Colors.white : Colors.highlightSoft}
            />
          </TouchableOpacity>

          {(damageFilter !== 'All' ||
            locationFilter !== 'All' ||
            minPrice !== '' ||
            maxPrice !== '') && (
            <TouchableOpacity
              style={styles.clearFiltersBtn}
              onPress={() => {
                setDamageFilter('All');
                setLocationFilter('All');
                setMinPrice('');
                setMaxPrice('');
              }}
            >
              <Text style={styles.clearFiltersText}>Reset</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Filters Accordion Panel */}
      {showFilters && results.length > 0 && !loading && (
        <View style={styles.filtersExpandedPanel}>
          <View style={styles.filterGridRow}>
            {/* Location Filter Option */}
            <View style={styles.filterHalfField}>
              <Text style={styles.filterFieldLabel}>Location</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.horizontalChips}
              >
                {uniqueLocations.map((loc) => (
                  <TouchableOpacity
                    key={loc}
                    style={[styles.filterChip, locationFilter === loc && styles.filterChipActive]}
                    onPress={() => setLocationFilter(loc)}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        locationFilter === loc && styles.filterChipTextActive,
                      ]}
                    >
                      {loc === 'All' ? 'All Yards' : loc.split(' - ')[0]}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            {/* Damage Filter Option */}
            <View style={styles.filterHalfField}>
              <Text style={styles.filterFieldLabel}>Primary Damage</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.horizontalChips}
              >
                {uniqueDamages.map((dmg) => (
                  <TouchableOpacity
                    key={dmg}
                    style={[styles.filterChip, damageFilter === dmg && styles.filterChipActive]}
                    onPress={() => setDamageFilter(dmg)}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        damageFilter === dmg && styles.filterChipTextActive,
                      ]}
                    >
                      {dmg}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          </View>

          {/* Pricing Filters */}
          <View style={styles.filterPriceRangeRow}>
            <View style={styles.priceInputFieldWrap}>
              <Text style={styles.filterFieldLabel}>Min Est ($)</Text>
              <TextInput
                style={styles.numericFilterInput}
                keyboardType="numeric"
                placeholder="0"
                placeholderTextColor={Colors.textMuted}
                value={minPrice}
                onChangeText={setMinPrice}
              />
            </View>
            <View style={styles.priceInputFieldWrap}>
              <Text style={styles.filterFieldLabel}>Max Est ($)</Text>
              <TextInput
                style={styles.numericFilterInput}
                keyboardType="numeric"
                placeholder="No max"
                placeholderTextColor={Colors.textMuted}
                value={maxPrice}
                onChangeText={setMaxPrice}
              />
            </View>
          </View>
        </View>
      )}

      {/* Content Rendering */}
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={Colors.highlightSoft} />
          <Text style={styles.loadingText}>Searching global Copart database...</Text>
        </View>
      ) : error ? (
        <View style={styles.centered}>
          <Ionicons name="warning-outline" size={48} color={Colors.danger} />
          <Text style={styles.errorTitle}>Search Failed</Text>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => handleSearch(searchInput)}>
            <Text style={styles.retryButtonText}>Retry Search</Text>
          </TouchableOpacity>
        </View>
      ) : results.length > 0 ? (
        <FlatList
          data={filteredResults}
          keyExtractor={(item) => item.lotNumber}
          renderItem={renderItem}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 80 }]}
          showsVerticalScrollIndicator={false}
          onRefresh={() => handleSearch(activeQuery)}
          refreshing={loading}
        />
      ) : activeQuery ? (
        <View style={styles.centered}>
          <EmptyState
            title={results.length > 0 ? 'No Filters Match' : 'No Results Found'}
            subtitle={
              results.length > 0
                ? 'Try loosening your location, damage type, or value filters to reveal available lots.'
                : `We couldn't find any results matching "${activeQuery}". Please try other search keywords.`
            }
          />
        </View>
      ) : (
        <View style={styles.centered}>
          <Ionicons name="car-sport" size={64} color={Colors.highlightSoftLight} />
          <Text style={styles.welcomeTitle}>Find any Copart Lot</Text>
          <Text style={styles.welcomeSubtitle}>
            Enter keywords or an 8-digit lot number, then add them to your watchlist to monitor
            status.
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  searchBarContainer: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 16,
    gap: 8,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Spacing.cardRadiusSm,
    paddingHorizontal: 12,
    height: Spacing.inputH,
  },
  searchIcon: {
    marginRight: 8,
  },
  clearIcon: {
    padding: 4,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: Colors.textPrimary,
    height: '100%',
  },
  searchButton: {
    backgroundColor: Colors.highlightSoft,
    borderRadius: Spacing.cardRadiusSm,
    paddingHorizontal: 20,
    justifyContent: 'center',
    alignItems: 'center',
    height: Spacing.inputH,
  },
  searchButtonText: {
    ...Typography.label,
    fontSize: 14,
    color: Colors.white,
  },
  filtersHeaderContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 12,
  },
  filtersToggleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.18)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
  },
  filtersToggleButtonActive: {
    backgroundColor: Colors.highlightSoft,
    borderColor: Colors.highlightSoft,
  },
  filtersToggleText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.highlightSoft,
  },
  filtersToggleTextActive: {
    color: Colors.white,
  },
  clearFiltersBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  clearFiltersText: {
    fontSize: 12,
    color: Colors.danger,
    fontWeight: '700',
  },
  filtersExpandedPanel: {
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Spacing.cardRadius,
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 12,
    gap: 12,
    ...Shadows.sm,
  },
  filterGridRow: {
    gap: 12,
  },
  filterHalfField: {
    gap: 6,
  },
  filterFieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  horizontalChips: {
    gap: 8,
    paddingVertical: 2,
  },
  filterChip: {
    backgroundColor: Colors.surfaceRaised,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  filterChipActive: {
    backgroundColor: Colors.highlightSoft,
    borderColor: Colors.highlightSoft,
  },
  filterChipText: {
    ...Typography.label,
    color: Colors.textSecondary,
  },
  filterChipTextActive: {
    color: Colors.white,
    fontWeight: '700',
  },
  filterPriceRangeRow: {
    flexDirection: 'row',
    gap: 12,
  },
  priceInputFieldWrap: {
    flex: 1,
    gap: 6,
  },
  numericFilterInput: {
    height: 38,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 6,
    paddingHorizontal: 10,
    fontSize: 13,
    color: Colors.textPrimary,
  },
  list: {
    paddingHorizontal: 16,
  },
  listItem: {
    flexDirection: 'row',
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Spacing.cardRadius,
    marginBottom: 12,
    padding: 10,
    height: 136,
    gap: 12,
    alignItems: 'center',
    ...Shadows.sm,
  },
  listImage: {
    width: 108,
    height: '100%',
    borderRadius: 8,
    backgroundColor: Colors.surfaceRaised,
    resizeMode: 'cover',
  },
  listContent: {
    flex: 1,
    height: '100%',
    justifyContent: 'space-between',
  },
  listTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  listVehicleName: {
    ...Typography.h5,
    color: Colors.slate,
    flex: 1,
  },
  listHeartBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.surfaceRaised,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listHeartBtnActive: {
    backgroundColor: Colors.highlightSoft,
  },
  listMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  listLotNumber: {
    ...Typography.labelSm,
    color: Colors.textSecondary,
  },
  listLocation: {
    ...Typography.labelSm,
    color: Colors.textMuted,
    flex: 1,
  },
  listSpecsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  listSpecBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: Colors.surfaceRaised,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: Colors.border,
    maxWidth: '48%',
  },
  listDamageBadge: {
    borderColor: 'rgba(239, 68, 68, 0.1)',
    backgroundColor: 'rgba(239, 68, 68, 0.04)',
  },
  listSpecText: {
    fontSize: 10,
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  listDamageText: {
    color: Colors.danger,
    fontWeight: '600',
  },
  listFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  listPrice: {
    ...Typography.h4,
    fontSize: 15,
    fontWeight: '800',
    color: Colors.highlightSoft,
  },
  listSaleInfo: {
    fontSize: 10,
    fontWeight: '600',
    color: Colors.textMuted,
    backgroundColor: Colors.surfaceRaised,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    maxWidth: '55%',
  },
  aiSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    marginTop: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
  },
  aiSummaryReady: {
    backgroundColor: 'rgba(34, 197, 94, 0.06)',
    borderColor: 'rgba(34, 197, 94, 0.18)',
  },
  aiSummaryWarning: {
    backgroundColor: 'rgba(212, 160, 23, 0.08)',
    borderColor: 'rgba(212, 160, 23, 0.2)',
  },
  aiSummaryHigh: {
    backgroundColor: 'rgba(239, 68, 68, 0.06)',
    borderColor: 'rgba(239, 68, 68, 0.18)',
  },
  aiSummaryText: {
    fontSize: 10,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  heartButtonActive: {
    backgroundColor: Colors.highlightSoft,
  },
  cardContent: {
    padding: 14,
    gap: 8,
  },
  vehicleName: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.slate,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  lotNumber: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  platformBadge: {
    fontSize: 9,
    fontWeight: '700',
    color: Colors.highlightSoft,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.18)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  infoLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  infoText: {
    fontSize: 12,
    color: Colors.textSecondary,
    flex: 1,
  },
  dangerText: {
    color: Colors.danger,
    fontWeight: '500',
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingTop: 12,
  },
  valuePill: {
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.18)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  valueText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.highlightSoft,
  },
  watchActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: Colors.highlightSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  watchActionBtnActive: {
    borderColor: Colors.highlightSoft,
    backgroundColor: Colors.highlightSoft,
  },
  watchActionBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.highlightSoft,
  },
  watchActionBtnTextActive: {
    color: Colors.white,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
    gap: 12,
    paddingBottom: 100,
  },
  loadingText: {
    fontSize: 14,
    color: Colors.textSecondary,
    marginTop: 8,
  },
  welcomeTitle: {
    ...Typography.h3,
    color: Colors.slate,
    marginTop: 12,
  },
  welcomeSubtitle: {
    ...Typography.body,
    color: Colors.textMuted,
    textAlign: 'center',
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.slate,
    marginTop: 8,
  },
  errorText: {
    fontSize: 13,
    color: Colors.textMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
  retryButton: {
    backgroundColor: Colors.highlightSoft,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
    marginTop: 8,
  },
  retryButtonText: {
    color: Colors.white,
    fontWeight: '600',
    fontSize: 13,
  },
  quickChipsScroll: {
    maxHeight: 42,
    marginBottom: Spacing.sm,
  },
  quickChipsRow: {
    paddingHorizontal: Spacing.lg,
    gap: 8,
    alignItems: 'center',
  },
  quickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  quickChipActive: {
    backgroundColor: Colors.slate,
    borderColor: Colors.slate,
  },
  quickChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  quickChipTextActive: {
    color: Colors.white,
  },
});
