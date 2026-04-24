import { useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  Image,
  Pressable,
  TouchableOpacity,
} from 'react-native';
import { Link } from 'expo-router';
import { get, ApiError } from '../../lib/api';
import Colors from '../../constants/colors';
import MobileHeader from '../../components/MobileHeader';
import EmptyState from '../../components/EmptyState';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Define the structure of a single auction lot.
// You should adjust this to match the actual data from your backend.
export interface Lot {
  id: string;
  name: string;
  description: string;
  currentBid: number;
  imageUrl?: string;
}

/**
 * A component to render a single item in the auction list.
 * It uses <Link> from expo-router to navigate to a detail screen.
 */
const LotItem = ({ item }: { item: Lot }) => (
  <Link href={`/lot/${item.id}`} asChild>
    <Pressable style={styles.itemContainer}>
      <Image
        source={{ uri: item.imageUrl || 'https://via.placeholder.com/150' }}
        style={styles.itemImage}
      />
      <View style={styles.itemDetails}>
        <Text style={styles.itemName}>{item.name}</Text>
        <Text style={styles.itemBid}>Current Bid: ${item.currentBid.toLocaleString()}</Text>
      </View>
    </Pressable>
  </Link>
);

/**
 * The main screen component for displaying the list of auction lots.
 */
export default function LotsScreen() {
  const insets = useSafeAreaInsets();
  const [lots, setLots] = useState<Lot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLots = async () => {
    setLoading(true);
    setError(null);
    try {
      // Use the 'get' function from your api.ts to fetch lots.
      const fetchedLots = await get<Lot[]>('/lots');
      setLots(fetchedLots);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('An unexpected error occurred.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Fetch data when the component mounts.
  useEffect(() => {
    fetchLots();
  }, []);

  if (loading) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}> 
        <MobileHeader title="Lots" subtitle="Browse the available auction inventory in a cleaner mobile list." />
        <View style={styles.centerContainer}>
          <View style={styles.feedbackCard}>
            <ActivityIndicator size="large" color={Colors.highlightSoft} />
            <Text style={styles.feedbackTitle}>Loading lots</Text>
            <Text style={styles.feedbackText}>Pulling the latest auction inventory for this list.</Text>
          </View>
        </View>
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}> 
        <MobileHeader title="Lots" subtitle="Browse the available auction inventory in a cleaner mobile list." />
        <View style={styles.centerContainer}>
          <EmptyState icon="alert-circle-outline" message="Failed to load lots." subtitle={error} />
          <TouchableOpacity style={styles.retryButton} onPress={fetchLots}>
            <Text style={styles.retryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}> 
      <MobileHeader title="Lots" subtitle="Browse the available auction inventory in a cleaner mobile list." statusText={`${lots.length} available`} />
      <FlatList
        data={lots}
        renderItem={({ item }) => <LotItem item={item} />}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContainer}
        onRefresh={fetchLots}
        refreshing={loading}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    gap: 14,
    backgroundColor: Colors.background,
  },
  listContainer: {
    paddingHorizontal: 16,
    paddingBottom: 110,
    gap: 12,
  },
  itemContainer: {
    flexDirection: 'row',
    padding: 14,
    backgroundColor: Colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: Colors.shadowDark,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 1,
    shadowRadius: 12,
    elevation: 3,
  },
  itemImage: {
    width: 80,
    height: 80,
    borderRadius: 12,
    marginRight: 10,
    backgroundColor: Colors.surfaceRaised,
  },
  itemDetails: {
    flex: 1,
    justifyContent: 'center',
    gap: 4,
  },
  itemName: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  itemBid: {
    fontSize: 14,
    color: Colors.textSecondary,
  },
  feedbackCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: Colors.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 22,
    alignItems: 'center',
    gap: 12,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  feedbackTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  feedbackText: {
    fontSize: 14,
    lineHeight: 20,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  retryButton: {
    backgroundColor: Colors.textPrimary,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  retryButtonText: {
    color: Colors.textInverse,
    fontSize: 14,
    fontWeight: '700',
  },
});