import { useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  Image,
  Pressable,
  Button,
} from 'react-native';
import { Link } from 'expo-router';
import { get, ApiError } from '../../lib/api';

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
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" />
        <Text>Loading Lots...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.errorText}>Error: {error}</Text>
        <Button title="Retry" onPress={fetchLots} />
      </View>
    );
  }

  return (
    <FlatList
      data={lots}
      renderItem={({ item }) => <LotItem item={item} />}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.listContainer}
      onRefresh={fetchLots}
      refreshing={loading}
    />
  );
}

const styles = StyleSheet.create({
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContainer: {
    padding: 10,
  },
  itemContainer: {
    flexDirection: 'row',
    padding: 10,
    marginBottom: 10,
    backgroundColor: '#fff',
    borderRadius: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  itemImage: {
    width: 80,
    height: 80,
    borderRadius: 4,
    marginRight: 10,
  },
  itemDetails: {
    flex: 1,
    justifyContent: 'center',
  },
  itemName: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  itemBid: {
    fontSize: 14,
    color: '#555',
    marginTop: 4,
  },
  errorText: {
    color: 'red',
    marginBottom: 10,
  },
});